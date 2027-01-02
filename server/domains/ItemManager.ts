/**
 * ItemManager Domain
 *
 * Manages server-authoritative item inventory and validation.
 * Session-scoped: items exist only during a game session and are cleared on lobby cleanup.
 *
 * Responsibilities:
 * - Track item inventory per player per lobby
 * - Award items with stack limit enforcement
 * - Hand out Supply Drops (Phase 60 D-03, D-04)
 * - Use an item in one order: check, take, apply (Phase 60 D-14)
 * - Apply item effects through the injected operations and announce them
 * - Reset and cleanup inventories
 */

import { ScopedEventBus } from '../events';
import type { CombatManager, LobbyCombatState } from './CombatManager';
import type { EffectStore } from './EffectStore';
import { AvatarClass } from '../../shared/gameEvents';
import { ITEM_REFUSALS } from '../../shared/itemCopy';
import {
  ItemType,
  ITEM_DEFINITIONS,
  ITEM_ORDER,
  MAX_ITEMS_PER_TYPE,
  selectRandomItemType,
  type ItemEffectAppliedPayload,
} from '../../shared/itemTypes';

/**
 * Dependencies required by ItemManager. An item whose dependency is missing is refused,
 * so it is never taken without doing anything.
 */
export interface ItemManagerDeps {
  eventBus: ScopedEventBus;
  combatManager: {
    getCombatState: (lobbyId: string) => LobbyCombatState | undefined;
  } & Partial<
    Pick<CombatManager, 'isPhasedOut' | 'applyItemDamageToBoss' | 'tokenReviveCandidate' | 'reviveByToken'>
  >;
  getPlayerClass: (lobbyId: string, playerId: string) => AvatarClass | null;
  abilities?: {
    hasActiveCooldown: (lobbyId: string, playerId: string) => boolean;
    finishCooldowns: (lobbyId: string, playerId: string) => number;
  };
  effects?: Pick<EffectStore, 'isSilenced' | 'getDrainPercent' | 'clearDebuffsFor'>;
  /** Everyone but spectators, in lobby order. */
  getParty?: (lobbyId: string) => Array<{ id: string; isConnected: boolean }>;
  /** Rolls random items; returns a number in [0, 1). */
  rng?: () => number;
}

/** What using an item actually did. */
type ItemOutcome = Pick<ItemEffectAppliedPayload, 'value' | 'targetIds' | 'removed'>;

/**
 * ItemManager manages session-scoped item inventory
 */
export class ItemManager {
  // State: Map<lobbyId, Map<playerId, Map<ItemType, number>>>
  private inventories = new Map<string, Map<string, Map<ItemType, number>>>();

  private readonly eventBus: ScopedEventBus;
  private readonly deps: ItemManagerDeps;

  constructor(deps: ItemManagerDeps) {
    this.deps = deps;
    this.eventBus = deps.eventBus;
  }

  /**
   * Award an item to a player
   * @param lobbyId Lobby identifier
   * @param playerId Player identifier
   * @param itemType Item type to award (if omitted, random)
   * @param fromPlayerId Set when another player gave the item
   * @returns Result with awarded flag and itemType
   */
  public awardItem(
    lobbyId: string,
    playerId: string,
    itemType?: ItemType,
    fromPlayerId?: string
  ): { awarded: boolean; itemType: ItemType } {
    const selectedType = itemType || selectRandomItemType(this.deps.rng);

    // Get or create player inventory
    const playerInventory = this.getOrCreateInventory(lobbyId, playerId);
    const currentCount = playerInventory.get(selectedType) || 0;

    // Check stack limit
    if (currentCount >= MAX_ITEMS_PER_TYPE) {
      return { awarded: false, itemType: selectedType };
    }

    // Increment count
    const newCount = currentCount + 1;
    playerInventory.set(selectedType, newCount);

    // Emit event
    this.eventBus.emit('item:awarded', {
      lobbyId,
      playerId,
      itemType: selectedType,
      newCount,
      ...(fromPlayerId !== undefined && { fromPlayerId }),
    });

    return { awarded: true, itemType: selectedType };
  }

  /**
   * Player attempts to use an item. Checked, taken and applied in one synchronous call, so
   * a refused item is kept and two requests can't spend one item twice (D-14).
   * @param lobbyId Lobby identifier
   * @param playerId Player identifier
   * @param itemType Item type to use
   * @returns Result with success flag and, when refused, the sentence for the player
   */
  public useItem(
    lobbyId: string,
    playerId: string,
    itemType: ItemType
  ): { success: boolean; error?: string } {
    const refusal = this.refusalFor(lobbyId, playerId, itemType);
    if (refusal !== null) {
      return { success: false, error: refusal };
    }

    const playerInventory = this.getOrCreateInventory(lobbyId, playerId);
    const newCount = (playerInventory.get(itemType) ?? 0) - 1;
    if (newCount === 0) {
      playerInventory.delete(itemType);
    } else {
      playerInventory.set(itemType, newCount);
    }

    this.eventBus.emit('item:used', {
      lobbyId,
      playerId,
      itemType,
      remainingCount: newCount,
    });

    this.applyItemEffect(lobbyId, playerId, itemType);

    return { success: true };
  }

  /**
   * Why Supply Drop can't be cast now, or null when someone can take an item. Rolls nothing.
   */
  public supplyRefusal(lobbyId: string, casterId: string): string | null {
    const someoneHasRoom =
      this.typesWithRoom(lobbyId, casterId).length > 0 ||
      this.supplyAllies(lobbyId, casterId).length > 0;
    return someoneHasRoom ? null : ITEM_REFUSALS.bagsFull;
  }

  /**
   * Give `total` random items (D-04): one each to total - 1 allies, and the rest to the
   * caster, who loses what they have no room for.
   */
  public supplyDrop(lobbyId: string, casterId: string, total: number): void {
    const allies = this.supplyAllies(lobbyId, casterId).slice(0, Math.max(0, total - 1));
    for (const allyId of allies) {
      this.giveRandomItem(lobbyId, allyId, casterId);
    }
    for (let given = allies.length; given < total; given++) {
      this.giveRandomItem(lobbyId, casterId, casterId);
    }
  }

  /**
   * Raise a player's counts to the given numbers, up to the stack limit. For the local
   * development grant.
   */
  public topUp(lobbyId: string, playerId: string, counts: Partial<Record<ItemType, number>>): void {
    for (const itemType of ITEM_ORDER) {
      const target = Math.min(counts[itemType] ?? 0, MAX_ITEMS_PER_TYPE);
      for (let held = this.countOf(lobbyId, playerId, itemType); held < target; held++) {
        this.awardItem(lobbyId, playerId, itemType);
      }
    }
  }

  /**
   * Get player's inventory (returns copy)
   * @param lobbyId Lobby identifier
   * @param playerId Player identifier
   * @returns Copy of player's item inventory
   */
  public getInventory(lobbyId: string, playerId: string): Map<ItemType, number> {
    const lobbyInventories = this.inventories.get(lobbyId);
    if (!lobbyInventories) {
      return new Map();
    }

    const playerInventory = lobbyInventories.get(playerId);
    if (!playerInventory) {
      return new Map();
    }

    // Return copy to prevent external modification
    return new Map(playerInventory);
  }

  /**
   * Cleanup all state for a lobby
   */
  public cleanupLobby(lobbyId: string): void {
    this.inventories.delete(lobbyId);
  }

  /**
   * Reset all inventories for players in a lobby
   */
  public resetInventories(lobbyId: string): void {
    const lobbyInventories = this.inventories.get(lobbyId);
    if (!lobbyInventories) return;

    lobbyInventories.forEach((playerInventory) => {
      playerInventory.clear();
    });
  }

  // =============================================================================
  // Private Methods
  // =============================================================================

  private countOf(lobbyId: string, playerId: string, itemType: ItemType): number {
    return this.inventories.get(lobbyId)?.get(playerId)?.get(itemType) ?? 0;
  }

  /** The item types this player can take one more of. */
  private typesWithRoom(lobbyId: string, playerId: string): ItemType[] {
    return ITEM_ORDER.filter((type) => this.countOf(lobbyId, playerId, type) < MAX_ITEMS_PER_TYPE);
  }

  /**
   * The connected allies who can take an item, first in line first: fighting, then downed,
   * then out or not in this fight. Within each, the fewest items held, then lobby order.
   */
  private supplyAllies(lobbyId: string, casterId: string): string[] {
    const fighters = this.deps.combatManager.getCombatState(lobbyId)?.players;
    const rank = (playerId: string): number => {
      const state = fighters?.get(playerId)?.combatState;
      if (state === 'fighting') return 0;
      return state === 'downed' ? 1 : 2;
    };
    const held = (playerId: string): number =>
      ITEM_ORDER.reduce((sum, type) => sum + this.countOf(lobbyId, playerId, type), 0);

    return (this.deps.getParty?.(lobbyId) ?? [])
      .filter((p) => p.id !== casterId && p.isConnected)
      .map((p) => p.id)
      .filter((id) => this.typesWithRoom(lobbyId, id).length > 0)
      .sort((a, b) => rank(a) - rank(b) || held(a) - held(b));
  }

  /** One random item the player has room for; nothing when they are full of every type. */
  private giveRandomItem(lobbyId: string, playerId: string, fromPlayerId: string): void {
    const allowed = this.typesWithRoom(lobbyId, playerId);
    if (allowed.length === 0) return;
    this.awardItem(lobbyId, playerId, selectRandomItemType(this.deps.rng, allowed), fromPlayerId);
  }

  /**
   * Why this item can't be used now, or null when it can. Changes nothing.
   */
  private refusalFor(lobbyId: string, playerId: string, itemType: ItemType): string | null {
    const combatState = this.deps.combatManager.getCombatState(lobbyId);
    const player = combatState?.players.get(playerId);
    if (player && player.combatState !== 'fighting') return ITEM_REFUSALS.downed;
    if (!combatState || !player) return ITEM_REFUSALS.notInBattle;
    // Someone who moves to Spectators mid-ticket keeps their place in the combat state.
    if (this.deps.getParty && !this.deps.getParty(lobbyId).some((p) => p.id === playerId)) {
      return ITEM_REFUSALS.notInBattle;
    }
    if (this.countOf(lobbyId, playerId, itemType) === 0) return ITEM_REFUSALS.noneHeld;

    const { combatManager, abilities, effects } = this.deps;
    const bossDefeated = !!combatState.boss && combatState.boss.hp <= 0;
    switch (itemType) {
      case 'heal_potion':
        return player.hp >= player.maxHp ? ITEM_REFUSALS.hpFull : null;
      // A second use restarts the timer. With the boss down there is nothing to hit or block.
      case 'damage_boost':
        return bossDefeated ? ITEM_REFUSALS.boostBossDefeated : null;
      case 'shield':
        return bossDefeated ? ITEM_REFUSALS.shieldBossDefeated : null;
      case 'bomb':
        if (!combatManager.isPhasedOut || !combatManager.applyItemDamageToBoss) {
          return ITEM_REFUSALS.notInBattle;
        }
        if (!combatState.boss || bossDefeated) return ITEM_REFUSALS.bossDefeated;
        return combatManager.isPhasedOut(lobbyId) ? ITEM_REFUSALS.bossPhasedOut : null;
      case 'revive_token': {
        if (!combatManager.tokenReviveCandidate || !combatManager.reviveByToken) {
          return ITEM_REFUSALS.notInBattle;
        }
        const candidate = combatManager.tokenReviveCandidate(lobbyId, playerId);
        if ('targetId' in candidate) return null;
        return candidate.refusal === 'nobody_down'
          ? ITEM_REFUSALS.nobodyDown
          : ITEM_REFUSALS.noneRevivable;
      }
      case 'cold_brew':
        if (!abilities) return ITEM_REFUSALS.notInBattle;
        return abilities.hasActiveCooldown(lobbyId, playerId) ? null : ITEM_REFUSALS.noCooldown;
      case 'cleanse':
        if (!effects) return ITEM_REFUSALS.notInBattle;
        return effects.isSilenced(lobbyId, playerId) || effects.getDrainPercent(lobbyId, playerId) > 0
          ? null
          : ITEM_REFUSALS.nothingToCleanse;
    }
  }

  /**
   * Get or create inventory for a player
   */
  private getOrCreateInventory(lobbyId: string, playerId: string): Map<ItemType, number> {
    if (!this.inventories.has(lobbyId)) {
      this.inventories.set(lobbyId, new Map());
    }
    const lobbyInventories = this.inventories.get(lobbyId)!;

    if (!lobbyInventories.has(playerId)) {
      lobbyInventories.set(playerId, new Map());
    }

    return lobbyInventories.get(playerId)!;
  }

  /**
   * Do what the item does and announce the real result. Heal, buff and shield are applied
   * by the combat effect wiring, which reacts to item:effect_applied.
   */
  private applyItemEffect(lobbyId: string, playerId: string, itemType: ItemType): void {
    const { effectType, durationMs } = ITEM_DEFINITIONS[itemType];
    const outcome = this.performItem(lobbyId, playerId, itemType);

    this.eventBus.emit('item:effect_applied', {
      lobbyId,
      playerId,
      itemType,
      effectType,
      durationMs,
      ...outcome,
    });
  }

  /** refusalFor has already checked that the operations used here exist. */
  private performItem(lobbyId: string, playerId: string, itemType: ItemType): ItemOutcome {
    const { combatManager, abilities, effects } = this.deps;
    const { power } = ITEM_DEFINITIONS[itemType];
    const self: ItemOutcome = { value: power, targetIds: [playerId] };

    switch (itemType) {
      case 'bomb':
        return { ...self, value: combatManager.applyItemDamageToBoss?.(lobbyId, playerId, power) ?? 0 };
      case 'revive_token': {
        const revivedId = combatManager.reviveByToken?.(lobbyId, playerId);
        return { ...self, targetIds: revivedId ? [revivedId] : [] };
      }
      case 'cold_brew':
        abilities?.finishCooldowns(lobbyId, playerId);
        return self;
      case 'cleanse':
        return { ...self, removed: effects?.clearDebuffsFor(lobbyId, playerId) ?? [] };
      default:
        return self;
    }
  }
}
