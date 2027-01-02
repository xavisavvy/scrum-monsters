import { useEffect, useState } from 'react';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { useAbilities } from '@/lib/stores/useAbilities';
import { useItemStore } from '@/lib/stores/useItemStore';
import { ITEM_ORDER, type ItemType } from '@shared/itemTypes';
import { ITEM_REFUSALS } from '@shared/itemCopy';

/**
 * For each item, the sentence that would refuse it right now, or null (D-14).
 * A hint for greying out only: it never blocks on something this client can't
 * see, and the server repeats every check.
 */
export function useItemRefusals(): Record<ItemType, string | null> {
  const lobby = useGameState(s => s.currentLobby);
  const playerId = useGameState(s => s.currentPlayer?.id);
  const activeEffects = useGameState(s => s.activeEffects);
  const cooldowns = useAbilities(s => s.cooldowns);
  const inventory = useItemStore(s => s.inventory);
  const [tick, setTick] = useState(0);

  const now = Date.now();
  /** The next moment time alone can change an answer. */
  let next = Infinity;
  const running = (until: number | undefined) => {
    if (until === undefined || until <= now) return false;
    next = Math.min(next, until);
    return true;
  };

  const states = lobby?.playerCombatStates;
  const own = playerId ? states?.[playerId] : undefined;
  const ownEffects = (playerId ? activeEffects[playerId] : undefined) ?? [];
  const phasedOut = running(
    activeEffects[BOSS_EFFECT_KEY]?.find(e => e.effectType === 'phased_out')?.expiresAt,
  );
  const debuffed = ownEffects.filter(
    e => (e.effectType === 'silenced' || e.effectType === 'drained') && running(e.expiresAt),
  ).length > 0;
  const cooling = Array.from(cooldowns.values()).filter(c => running(c.expiresAt)).length > 0;

  // Downed allies: whether any is down, and whether any can still be revived.
  let anyDown = false;
  let anyRevivable = false;
  for (const player of lobby?.players ?? []) {
    const state = player.id === playerId ? undefined : states?.[player.id];
    if (!state?.isDowned || player.team === 'spectators') continue;
    anyDown = true;
    // No end time means the server's down timer is still unknown here, not over.
    const out = state.reviveEndsAt !== undefined && !running(state.reviveEndsAt);
    if (!state.revivedBy && !out) anyRevivable = true;
  }

  const itemReason = (itemType: ItemType): string | null => {
    switch (itemType) {
      case 'heal_potion':
        return own && own.hp >= own.maxHp ? ITEM_REFUSALS.hpFull : null;
      case 'damage_boost':
        return lobby?.boss?.defeated ? ITEM_REFUSALS.boostBossDefeated : null;
      case 'shield':
        return lobby?.boss?.defeated ? ITEM_REFUSALS.shieldBossDefeated : null;
      case 'bomb':
        if (lobby?.boss?.defeated) return ITEM_REFUSALS.bossDefeated;
        return phasedOut ? ITEM_REFUSALS.bossPhasedOut : null;
      case 'revive_token':
        if (!states) return null;
        if (!anyDown) return ITEM_REFUSALS.nobodyDown;
        return anyRevivable ? null : ITEM_REFUSALS.noneRevivable;
      case 'cold_brew':
        return cooling ? null : ITEM_REFUSALS.noCooldown;
      case 'cleanse':
        return debuffed ? null : ITEM_REFUSALS.nothingToCleanse;
    }
  };

  const refusal = (itemType: ItemType): string | null => {
    if (!lobby || !playerId) return null;
    if (own?.isDowned) return ITEM_REFUSALS.downed;
    if (lobby.gamePhase !== 'battle') return ITEM_REFUSALS.notInBattle;
    if (!inventory.get(itemType)) return ITEM_REFUSALS.noneHeld;
    return itemReason(itemType);
  };

  const refusals = Object.fromEntries(
    ITEM_ORDER.map(itemType => [itemType, refusal(itemType)]),
  ) as Record<ItemType, string | null>;

  // One timer for that moment, not a constant tick.
  useEffect(() => {
    if (next === Infinity) return;
    const id = setTimeout(() => setTick(t => t + 1), Math.max(0, next - Date.now()));
    return () => clearTimeout(id);
  }, [next, tick]);

  return refusals;
}
