/**
 * Combat effect hooks and the damage interceptor, extracted from server/domains/index.ts in
 * Phase 54 so the fight simulator can reuse them without importing production singletons (D-16).
 */

import type { ScopedEventBus, DomainEventMap } from '../events';
import type { BossMechanicDeps, CombatManager, CombatManagerDeps } from './CombatManager';
import type { AbilityManagerDeps } from './AbilityManager';
import type { LandingEffect } from './boss-ai/types';
import type { EffectStore } from './EffectStore';
import {
  DEFAULT_BUFF_DURATION_MS,
  DEFAULT_SHIELD_DURATION_MS,
  ITEM_SHIELD_SOURCE,
  ITEM_BUFF_SOURCE,
} from '../../shared/abilityTypes';

// =============================================================================
// Damage interceptor (D-04, D-08)
// =============================================================================

export interface DamageInterceptorDeps {
  eventBus: ScopedEventBus;
  /** Defaults to Math.random (D-17). */
  rng?: () => number;
  /** Percent; the simulator passes () => 0 in baseline mode. */
  getDodgeChance: (lobbyId: string, playerId: string) => number;
  shields: Pick<EffectStore, 'absorbShield'>;
}

/**
 * Every damage source funnels through here. Order: dodge -> shield layers -> HP (D-04, D-08).
 */
export function createDamageInterceptor(
  deps: DamageInterceptorDeps,
): NonNullable<CombatManagerDeps['damageInterceptor']> {
  const rng = deps.rng ?? (() => Math.random());
  return (lobbyId, playerId, damage, applyFn) => {
    // D-04: dodge is rolled first; a dodged hit leaves HP and shields untouched.
    if (damage > 0) {
      const chance = deps.getDodgeChance(lobbyId, playerId);
      if (chance > 0 && rng() * 100 < chance) {
        deps.eventBus.emit('combat:player_dodged', { lobbyId, playerId });
        return;
      }
    }

    const { absorbed, remaining, shieldRemaining } = deps.shields.absorbShield(lobbyId, playerId, damage);
    if (absorbed > 0) {
      deps.eventBus.emit('combat:shield_absorbed', { lobbyId, playerId, absorbed, shieldRemaining });
    }
    if (remaining <= 0) return;
    applyFn(lobbyId, playerId, remaining);
  };
}

// =============================================================================
// Boss debuffs on players (Phase 59 D-07 to D-10)
// =============================================================================

export interface DebuffApplierDeps {
  eventBus: ScopedEventBus;
  /** Defaults to Math.random. */
  rng?: () => number;
  /** Percent, as for damage. */
  getDodgeChance: (lobbyId: string, playerId: string) => number;
  effectStore: Pick<EffectStore, 'addPlayerDebuff'>;
}

/**
 * Puts a pattern's landing effects on one player. Dodge is rolled once for the whole hit
 * (D-10). Who may be targeted is CombatManager's call, made before this.
 */
export function createDebuffApplier(deps: DebuffApplierDeps): BossMechanicDeps['applyLanding'] {
  const rng = deps.rng ?? (() => Math.random());
  const apply = (lobbyId: string, playerId: string, effect: LandingEffect): void => {
    switch (effect.kind) {
      case 'silence':
        deps.effectStore.addPlayerDebuff(lobbyId, playerId, 'silenced', 1, effect.durationMs);
        return;
      case 'drain':
        deps.effectStore.addPlayerDebuff(lobbyId, playerId, 'drained', effect.percent, effect.durationMs);
        return;
      default: {
        // A new kind of landing effect fails the type check here until it has a case.
        const unhandled: never = effect;
        return unhandled;
      }
    }
  };

  return (lobbyId, playerId, effects) => {
    if (effects.length === 0) return;
    const chance = deps.getDodgeChance(lobbyId, playerId);
    if (chance > 0 && rng() * 100 < chance) {
      deps.eventBus.emit('combat:player_dodged', { lobbyId, playerId });
      return;
    }
    for (const effect of effects) apply(lobbyId, playerId, effect);
  };
}

// =============================================================================
// Effect wiring (D-23)
// =============================================================================

export interface CombatEffectDepsOptions {
  eventBus: ScopedEventBus;
  effectStore: EffectStore;
  /** Gameplay rolls; left undefined in production, so each consumer defaults to Math.random. */
  rng?: () => number;
  /**
   * 'inert' reads every stat buff and boss debuff as 0 (the simulator's baseline). Debuffs a
   * boss puts on players still apply: they belong to the boss.
   */
  effects?: 'live' | 'inert';
}

export interface CombatEffectDeps {
  combat: Pick<CombatManagerDeps, 'rng'> &
    Required<Pick<CombatManagerDeps, 'damageInterceptor' | 'getCritChance' | 'getAttackSlowPercent' | 'getExposedPercent'>> & {
      mechanics: BossMechanicDeps;
    };
  abilities: Required<Pick<AbilityManagerDeps, 'getCooldownReductionPercent' | 'isSilenced'>>;
}

/**
 * The one place effects are wired into CombatManager and AbilityManager. The live game and
 * the simulator both build their dependencies here, so a mechanic can't be missing from one.
 */
export function createCombatEffectDeps({
  eventBus,
  effectStore,
  rng,
  effects = 'live',
}: CombatEffectDepsOptions): CombatEffectDeps {
  const live = effects === 'live';
  const getCritChance = (lobbyId: string, playerId: string) =>
    live ? effectStore.getCritChance(lobbyId, playerId) : 0;
  const getDodgeChance = (lobbyId: string, playerId: string) =>
    live ? effectStore.getDodgeChance(lobbyId, playerId) : 0;
  const getAttackSlowPercent = (lobbyId: string) =>
    live ? effectStore.getAttackSlowPercent(lobbyId) : 0;
  const getExposedPercent = (lobbyId: string) =>
    live ? effectStore.getExposedPercent(lobbyId) : 0;
  const getCooldownReductionPercent = (lobbyId: string, playerId: string) =>
    live ? effectStore.getCooldownReductionPercent(lobbyId, playerId) : 0;

  const isSilenced = (lobbyId: string, playerId: string) => effectStore.isSilenced(lobbyId, playerId);

  return {
    combat: {
      rng,
      // Dodge -> layered shields -> HP (D-04, D-08). Shields absorb in both modes.
      damageInterceptor: createDamageInterceptor({ eventBus, rng, getDodgeChance, shields: effectStore }),
      getCritChance,
      getAttackSlowPercent,
      getExposedPercent,
      // Boss mechanics are part of the fight, so they stay on when effects are 'inert'.
      mechanics: {
        setPhasedOut: (lobbyId, remainingMs, durationMs) =>
          effectStore.setPhasedOut(lobbyId, remainingMs, durationMs),
        clearPhasedOut: (lobbyId) => effectStore.clearPhasedOut(lobbyId),
        applyLanding: createDebuffApplier({ eventBus, rng, getDodgeChance, effectStore }),
        isSilenced,
        getDrainPercent: (lobbyId, playerId) => effectStore.getDrainPercent(lobbyId, playerId),
        clearDebuffs: (lobbyId) => effectStore.clearPlayerDebuffs(lobbyId),
      },
    },
    abilities: { getCooldownReductionPercent, isSilenced },
  };
}

// =============================================================================
// Combat effect hooks
// =============================================================================

export interface CombatEffectsContext {
  eventBus: ScopedEventBus;
  combatManager: Pick<CombatManager, 'applyAbilityDamageToBoss' | 'getCombatState' | 'getBossAI'>;
  effectStore: EffectStore;
}

/**
 * Shared heal loop: applies HP-clamped healing to each target and emits
 * combat:player_healed for targets with actualHeal > 0.
 */
export function applyHealEffect(
  ctx: Pick<CombatEffectsContext, 'eventBus' | 'combatManager'>,
  lobbyId: string,
  targetIds: string[],
  value: number,
  healerId: string,
): void {
  for (const targetId of targetIds) {
    const combatState = ctx.combatManager.getCombatState(lobbyId);
    if (!combatState) break;
    const targetState = combatState.players.get(targetId);
    if (targetState && targetState.combatState === 'fighting') {
      const oldHp = targetState.hp;
      targetState.hp = Math.min(targetState.maxHp, targetState.hp + value);
      const actualHeal = targetState.hp - oldHp;
      if (actualHeal > 0) {
        ctx.eventBus.emit('combat:player_healed', {
          lobbyId,
          playerId: targetId,
          healerId,
          healAmount: actualHeal,
          newHealth: targetState.hp,
        });
      }
    }
  }
}

/** Registers hooks #7 (item effects), #8 (damage-boost bonus), #9 (ability effects). */
export function wireCombatEffects(ctx: CombatEffectsContext): { dispose(): void } {
  const bus = ctx.eventBus;
  const store = ctx.effectStore;

  // 7. Apply item effects (mirrors ability:effect_applied pattern)
  const onItemEffectApplied = (payload: DomainEventMap['item:effect_applied']) => {
    if (payload.effectType === 'heal') {
      applyHealEffect(ctx, payload.lobbyId, payload.targetIds, payload.value, payload.playerId);
    } else if (payload.effectType === 'buff') {
      // Items currently only grant damage_boost; value is already a multiplier (1.5x).
      store.addBuff(
        payload.lobbyId,
        payload.playerId,
        'damage_boost',
        payload.value,
        payload.durationMs ?? DEFAULT_BUFF_DURATION_MS,
        ITEM_BUFF_SOURCE,
      );
    } else if (payload.effectType === 'shield') {
      // Item shield is its own layer (D-09).
      store.addShield(
        payload.lobbyId,
        payload.playerId,
        ITEM_SHIELD_SOURCE,
        payload.value,
        payload.durationMs ?? DEFAULT_SHIELD_DURATION_MS,
      );
    }
  };
  bus.on('item:effect_applied', onItemEffectApplied);

  // 8. Hook damage_boost into boss damage (apply bonus damage on hit).
  // The bonus hit itself emits combat:boss_damaged (synchronously), so guard against
  // boosting the bonus: without it a x1.5 buff compounded and a large multiplier recursed.
  let applyingBuffBonus = false;
  const onBossDamagedBuff = (payload: DomainEventMap['combat:boss_damaged']) => {
    if (applyingBuffBonus) return;
    // Skip combo damage (prefixed with 'combo:')
    if (payload.playerId.startsWith('combo:')) return;
    // An item does the number its text promises, so it gets no bonus hit (Phase 60).
    if (payload.source === 'item') return;
    const multiplier = store.getDamageMultiplier(payload.lobbyId, payload.playerId);
    if (multiplier > 1.0) {
      const bonusDamage = Math.floor(payload.damage * (multiplier - 1.0));
      if (bonusDamage > 0) {
        applyingBuffBonus = true;
        try {
          ctx.combatManager.applyAbilityDamageToBoss(payload.lobbyId, payload.playerId, bonusDamage);
        } finally {
          applyingBuffBonus = false;
        }
      }
    }
  };
  bus.on('combat:boss_damaged', onBossDamagedBuff);

  // 9. Apply effects from abilities
  const onAbilityEffectApplied = (payload: DomainEventMap['ability:effect_applied']) => {
    if (payload.effectType === 'damage') {
      // D-02: an ability's own hit can crit; the damage-boost bonus (hook #8) never does.
      ctx.combatManager.applyAbilityDamageToBoss(payload.lobbyId, payload.playerId, payload.value, { canCrit: true });
    }

    if (payload.effectType === 'heal') {
      applyHealEffect(ctx, payload.lobbyId, payload.targetIds, payload.value, payload.playerId);
    }

    if (payload.effectType === 'buff') {
      // Consumers: damage_boost -> hook #8 above; crit_boost -> CombatManager.rollCrit;
      // dodge -> createDamageInterceptor; cooldown_reduction -> AbilityManager.
      //
      // An ability's power is a percentage (Inspire: 30 = +30% damage), but a damage_boost
      // buff stores a multiplier (items send 1.5), so convert. Party buffs go to every target.
      const buffType = payload.buffType ?? 'damage_boost';
      const value = buffType === 'damage_boost' ? 1 + payload.value / 100 : payload.value;
      const buffTargets = payload.targetIds?.length ? payload.targetIds : [payload.playerId];
      for (const targetId of buffTargets) {
        store.addBuff(
          payload.lobbyId,
          targetId,
          buffType,
          value,
          payload.durationMs ?? DEFAULT_BUFF_DURATION_MS,
          payload.abilityId, // one entry per ability; the strongest live one applies (WR-04)
        );
      }
    }

    if (payload.effectType === 'shield') {
      // One layer per ability (D-09); party shields go to every target.
      const shieldTargets = payload.targetIds?.length ? payload.targetIds : [payload.playerId];
      for (const targetId of shieldTargets) {
        store.addShield(
          payload.lobbyId,
          targetId,
          payload.abilityId,
          payload.value,
          payload.durationMs ?? DEFAULT_SHIELD_DURATION_MS,
        );
      }
    }

    if (payload.effectType === 'debuff') {
      // Consumers: attack_slow -> CombatManager.scheduleNextAttack; exposed -> CombatManager's hits.
      store.addDebuff(
        payload.lobbyId,
        payload.playerId,
        payload.debuffType ?? 'attack_slow',
        payload.value,
        payload.durationMs ?? DEFAULT_BUFF_DURATION_MS,
      );
    }

    if (payload.effectType === 'taunt') {
      // Massive threat boost (use 'damage' type for threat calculation)
      const bossAI = ctx.combatManager.getBossAI(payload.lobbyId);
      const combatState = ctx.combatManager.getCombatState(payload.lobbyId);
      if (bossAI && combatState?.boss?.threatTable) {
        bossAI.recordThreat(combatState.boss.threatTable, payload.playerId, 'damage', 500);
      }
    }
  };
  bus.on('ability:effect_applied', onAbilityEffectApplied);

  // 10. Effects never cross fight boundaries (review WR-03): a new ticket's combat starts with
  // no buffs, shields or boss debuffs, and a player who leaves takes theirs along. Both emit
  // effect_expired so clients drop the icons.
  const onBattleInitializedEffects = (payload: DomainEventMap['combat:battle_initialized']) => {
    store.clearLobbyEffects(payload.lobbyId);
  };
  bus.on('combat:battle_initialized', onBattleInitializedEffects);
  const onPlayerLeftEffects = (payload: DomainEventMap['session:player_left']) => {
    store.clearPlayerEffects(payload.lobbyId, payload.playerId);
  };
  bus.on('session:player_left', onPlayerLeftEffects);

  return {
    dispose() {
      bus.off('item:effect_applied', onItemEffectApplied);
      bus.off('combat:boss_damaged', onBossDamagedBuff);
      bus.off('ability:effect_applied', onAbilityEffectApplied);
      bus.off('combat:battle_initialized', onBattleInitializedEffects);
      bus.off('session:player_left', onPlayerLeftEffects);
    },
  };
}
