/**
 * ComboManager Domain
 *
 * Manages team combo detection and cooldown tracking.
 * Subscribes to ability:used events.
 *
 * Responsibilities:
 * - Detect class-pair combos when abilities used within timing window
 * - Track per-combo cooldowns to prevent spam
 * - Emit combo events for downstream consumers
 */

import { ScopedEventBus } from '../events';
import { AvatarClass } from '../../shared/gameEvents';
import {
  CLASS_COMBOS,
  ComboDefinition,
  ComboTrigger,
} from '../../shared/comboTypes';
import { AbilityUsedPayload } from '../events/eventTypes';

/**
 * Dependencies required by ComboManager
 */
export interface ComboManagerDeps {
  eventBus: ScopedEventBus;
  combatManager: {
    applyComboMultiplier: (lobbyId: string, comboId: string, damage: number) => void;
  };
  getPlayerClass: (lobbyId: string, playerId: string) => AvatarClass | null;
}

/**
 * Ability usage timestamp for combo detection
 */
interface AbilityTimestamp {
  playerId: string;
  playerClass: AvatarClass;
  timestamp: number;
}

/**
 * Cooldown state for a combo
 */
interface ComboCooldown {
  expiresAt: number;
}

/**
 * ComboManager manages combo detection and cooldowns
 */
export class ComboManager {
  // State: Map<lobbyId, AbilityTimestamp[]>
  private recentAbilities = new Map<string, AbilityTimestamp[]>();

  // State: Map<lobbyId, Map<comboId, ComboCooldown>>
  private comboCooldowns = new Map<string, Map<string, ComboCooldown>>();

  private readonly ABILITY_WINDOW_MS = 3000; // 3 second window for combos

  private readonly eventBus: ScopedEventBus;
  private readonly deps: ComboManagerDeps;

  constructor(deps: ComboManagerDeps) {
    this.deps = deps;
    this.eventBus = deps.eventBus;

    // Subscribe to events
    this.eventBus.on('ability:used', this.handleAbilityUsed.bind(this));
  }

  /**
   * Handle ability usage - check for combo triggers
   */
  private handleAbilityUsed(payload: AbilityUsedPayload): void {
    const { lobbyId, playerId } = payload;

    // Get player class
    const playerClass = this.deps.getPlayerClass(lobbyId, playerId);
    if (!playerClass) return;

    // Record ability timestamp
    const timestamp: AbilityTimestamp = {
      playerId,
      playerClass,
      timestamp: Date.now(),
    };

    if (!this.recentAbilities.has(lobbyId)) {
      this.recentAbilities.set(lobbyId, []);
    }
    const recentList = this.recentAbilities.get(lobbyId)!;
    recentList.push(timestamp);

    // Clean old timestamps (outside window)
    this.cleanOldTimestamps(lobbyId);

    // Check for combo triggers
    this.checkComboTriggers(lobbyId, timestamp);
  }

  /**
   * Check if recent ability usage triggers any combos
   */
  private checkComboTriggers(lobbyId: string, newAbility: AbilityTimestamp): void {
    const recentList = this.recentAbilities.get(lobbyId) || [];

    // Check each combo definition
    for (const combo of CLASS_COMBOS) {
      // Skip if combo on cooldown
      if (this.isComboOnCooldown(lobbyId, combo.id)) continue;

      // Check if combo conditions met
      if (this.isComboTriggered(combo, newAbility, recentList)) {
        this.triggerCombo(lobbyId, combo, newAbility.playerId, recentList);
        break; // First match wins
      }
    }
  }

  /**
   * Check if combo conditions are met
   */
  private isComboTriggered(
    combo: ComboDefinition,
    newAbility: AbilityTimestamp,
    recentList: AbilityTimestamp[]
  ): boolean {
    const now = Date.now();

    // Filter abilities within window
    const validAbilities = recentList.filter(
      (a) => now - a.timestamp <= this.ABILITY_WINDOW_MS
    );

    // Check trigger conditions
    for (const trigger of combo.triggers) {
      if (this.checkTrigger(trigger, validAbilities)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Check if a single trigger condition is met
   */
  private checkTrigger(
    trigger: ComboTrigger,
    validAbilities: AbilityTimestamp[]
  ): boolean {
    const { classA, classB, requireBothClasses } = trigger;

    // Count abilities from each class (from different players)
    const classAPlayers = new Set(
      validAbilities
        .filter((a) => a.playerClass === classA)
        .map((a) => a.playerId)
    );
    const classBPlayers = new Set(
      validAbilities
        .filter((a) => a.playerClass === classB)
        .map((a) => a.playerId)
    );

    if (requireBothClasses) {
      // Both classes must have used abilities within window (from different players)
      return classAPlayers.size > 0 && classBPlayers.size > 0;
    } else {
      // Either class can trigger (for single-class ultimates)
      return classAPlayers.size > 0 || classBPlayers.size > 0;
    }
  }

  /**
   * Trigger combo effect
   */
  private triggerCombo(
    lobbyId: string,
    combo: ComboDefinition,
    triggeringPlayerId: string,
    recentList: AbilityTimestamp[]
  ): void {
    // Start cooldown
    this.startComboCooldown(lobbyId, combo.id, combo.cooldownMs);

    // Calculate damage: baseDamage * damageMultiplier
    const damage = Math.floor(combo.baseDamage * combo.damageMultiplier);

    // Get participant player IDs
    const now = Date.now();
    const validAbilities = recentList.filter(
      (a) => now - a.timestamp <= this.ABILITY_WINDOW_MS
    );
    const participantPlayerIds = Array.from(
      new Set(validAbilities.map((a) => a.playerId))
    );

    // Apply damage via CombatManager
    this.deps.combatManager.applyComboMultiplier(lobbyId, combo.id, damage);

    // Emit combo event
    this.eventBus.emit('combo:triggered', {
      lobbyId,
      comboId: combo.id,
      comboName: combo.name,
      triggeringPlayerId,
      participantPlayerIds,
      damage,
      damageMultiplier: combo.damageMultiplier,
      visualEffect: combo.visualEffect,
    });
  }

  /**
   * Check if combo is on cooldown
   */
  private isComboOnCooldown(lobbyId: string, comboId: string): boolean {
    const lobbyCooldowns = this.comboCooldowns.get(lobbyId);
    if (!lobbyCooldowns) return false;

    const cooldown = lobbyCooldowns.get(comboId);
    if (!cooldown) return false;

    // Cooldown is active through the full duration (inclusive)
    return Date.now() <= cooldown.expiresAt;
  }

  /**
   * Start combo cooldown
   */
  private startComboCooldown(
    lobbyId: string,
    comboId: string,
    durationMs: number
  ): void {
    if (!this.comboCooldowns.has(lobbyId)) {
      this.comboCooldowns.set(lobbyId, new Map());
    }
    const lobbyCooldowns = this.comboCooldowns.get(lobbyId)!;

    lobbyCooldowns.set(comboId, {
      expiresAt: Date.now() + durationMs,
    });
  }

  /**
   * Clean old timestamps outside combo window
   */
  private cleanOldTimestamps(lobbyId: string): void {
    const recentList = this.recentAbilities.get(lobbyId);
    if (!recentList) return;

    const now = Date.now();
    const filtered = recentList.filter(
      (a) => now - a.timestamp <= this.ABILITY_WINDOW_MS
    );

    this.recentAbilities.set(lobbyId, filtered);
  }

  /**
   * Reset combo state for lobby (for new ticket)
   */
  public resetCombos(lobbyId: string): void {
    this.recentAbilities.delete(lobbyId);
    this.comboCooldowns.delete(lobbyId);
  }

  /**
   * Cleanup all state for a lobby
   */
  public cleanupLobby(lobbyId: string): void {
    this.resetCombos(lobbyId);
  }
}
