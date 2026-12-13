/**
 * AbilityEffectHandler Integration Tests
 *
 * Regression suite for the ability:effect_applied handler in server/domains/index.ts.
 * Tests that all 8 affected abilities correctly apply their effect via the handler:
 *   - warrior_berserker_rage (buff, damage_boost)
 *   - bard_inspire (buff, damage_boost)
 *   - ranger_eagle_eye (buff, crit_boost)
 *   - rogue_shadow_step (buff, dodge)
 *   - wizard_time_warp (buff, cooldown_reduction)
 *   - paladin_holy_shield (shield)
 *   - paladin_divine_intervention (shield)
 *   - oathbreaker_aura_of_dread (debuff, attack_slow)
 *
 * Also verifies heal dedup: a single-target heal emits exactly ONE combat:player_healed.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { eventBus, combatManager } from './index';
import { TeamType } from '../../shared/gameEvents';

// -------------------------------------------------------------------------
// Shared setup helpers
// -------------------------------------------------------------------------

const LOBBY = 'test-ability-handler-lobby';

function setupFightingPlayer(playerId: string, hp = 100, maxHp = 100) {
  combatManager.initializeCombat(
    LOBBY,
    [{ id: playerId, team: 'developers' as TeamType }],
    0,
  );
  // Directly patch the player's HP into the combat state so we can test heal clamping
  const state = combatManager.getCombatState(LOBBY);
  if (state) {
    const ps = state.players.get(playerId);
    if (ps) {
      ps.hp = hp;
      ps.maxHp = maxHp;
      ps.combatState = 'fighting';
    }
  }
}

// -------------------------------------------------------------------------
// Task 1: applyHealEffect helper — heal dedup
// -------------------------------------------------------------------------

describe('AbilityEffectHandler — heal dedup (applyHealEffect)', () => {
  let emitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    emitSpy = vi.spyOn(eventBus, 'emit');
    setupFightingPlayer('healer-player', 50, 100);
  });

  afterEach(() => {
    emitSpy.mockRestore();
    // Clean up combat state between tests
    eventBus.emit('session:lobby_destroyed', { lobbyId: LOBBY });
  });

  it('ability heal on a single target emits exactly one combat:player_healed', () => {
    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'healer-player',
      abilityId: 'cleric_greater_heal',
      effectType: 'heal',
      targetIds: ['healer-player'],
      value: 30,
    });

    const healEmits = (emitSpy.mock.calls as unknown[]).filter(
      (c) => (c as [string, unknown])[0] === 'combat:player_healed',
    ) as [string, Record<string, unknown>][];
    expect(healEmits).toHaveLength(1);
    expect(healEmits[0][1]).toMatchObject({
      lobbyId: LOBBY,
      playerId: 'healer-player',
      healerId: 'healer-player',
      healAmount: 30,
      newHealth: 80, // 50 + 30
    });
  });

  it('ability heal is HP-clamped to maxHp (no over-heal)', () => {
    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'healer-player',
      abilityId: 'cleric_greater_heal',
      effectType: 'heal',
      targetIds: ['healer-player'],
      value: 999, // massive over-heal
    });

    const healEmit = (emitSpy.mock.calls as unknown[]).find(
      (c) => (c as [string, unknown])[0] === 'combat:player_healed',
    ) as [string, Record<string, unknown>] | undefined;
    expect(healEmit?.[1]).toMatchObject({
      newHealth: 100, // clamped to maxHp
    });
  });
});

// -------------------------------------------------------------------------
// Task 2: buff / shield / debuff branches
// -------------------------------------------------------------------------

describe('AbilityEffectHandler — buff branch (warrior_berserker_rage)', () => {
  beforeEach(() => {
    setupFightingPlayer('warrior-player');
  });

  afterEach(() => {
    eventBus.emit('session:lobby_destroyed', { lobbyId: LOBBY });
  });

  it('warrior_berserker_rage buff raises getDamageMultiplier above 1.0', () => {
    // Spy on the downstream bonus-damage path as evidence the multiplier was stored
    const bonusDamageSpy = vi.spyOn(combatManager, 'applyAbilityDamageToBoss');

    // Apply the buff
    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'warrior-player',
      abilityId: 'warrior_berserker_rage',
      effectType: 'buff',
      targetIds: ['warrior-player'],
      value: 50, // ability power: +50% damage (what AbilityManager really sends)
      buffType: 'damage_boost',
      durationMs: 10000,
    });

    // Trigger the boss_damaged handler that reads getDamageMultiplier
    eventBus.emit('combat:boss_damaged', {
      lobbyId: LOBBY,
      playerId: 'warrior-player',
      damage: 100,
      bossHealth: 900,
    });

    // The bonus-damage call verifies the multiplier was >1.0
    expect(bonusDamageSpy).toHaveBeenCalledWith(
      LOBBY,
      'warrior-player',
      expect.any(Number),
    );
    // +50% of a 100-damage hit, applied once: the bonus hit is not boosted again
    expect(bonusDamageSpy).toHaveBeenCalledTimes(1);
    expect(bonusDamageSpy.mock.calls[0][2]).toBe(50);

    bonusDamageSpy.mockRestore();
  });
});

describe('AbilityEffectHandler — buff branch (bard_inspire)', () => {
  beforeEach(() => {
    setupFightingPlayer('bard-player');
  });

  afterEach(() => {
    eventBus.emit('session:lobby_destroyed', { lobbyId: LOBBY });
  });

  it('bard_inspire buff raises getDamageMultiplier above 1.0', () => {
    const bonusDamageSpy = vi.spyOn(combatManager, 'applyAbilityDamageToBoss');

    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'bard-player',
      abilityId: 'bard_inspire',
      effectType: 'buff',
      targetIds: ['bard-player'],
      value: 30, // ability power: +30% damage
      buffType: 'damage_boost',
      durationMs: 10000,
    });

    eventBus.emit('combat:boss_damaged', {
      lobbyId: LOBBY,
      playerId: 'bard-player',
      damage: 100,
      bossHealth: 900,
    });

    expect(bonusDamageSpy).toHaveBeenCalledTimes(1);
    expect(bonusDamageSpy.mock.calls[0][2]).toBe(30);

    bonusDamageSpy.mockRestore();
  });

  it('bard_inspire boosts every party member it targets', () => {
    const bonusDamageSpy = vi.spyOn(combatManager, 'applyAbilityDamageToBoss');

    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'bard-player',
      abilityId: 'bard_inspire',
      effectType: 'buff',
      targetIds: ['bard-player', 'ally-player'],
      value: 30,
      buffType: 'damage_boost',
      durationMs: 10000,
    });

    eventBus.emit('combat:boss_damaged', {
      lobbyId: LOBBY,
      playerId: 'ally-player',
      damage: 20,
      bossHealth: 900,
    });

    expect(bonusDamageSpy).toHaveBeenCalledWith(LOBBY, 'ally-player', 6);

    bonusDamageSpy.mockRestore();
  });

  // UAT Phase 52, Test 7 re-run: a large boost recursed (each bonus hit re-triggered the
  // boost) until "Maximum call stack size exceeded" in attack_boss.
  it('does not recurse on its own bonus hit', () => {
    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'bard-player',
      abilityId: 'bard_inspire',
      effectType: 'buff',
      targetIds: ['bard-player'],
      value: 3000,
      buffType: 'damage_boost',
      durationMs: 10000,
    });

    const before = combatManager.getCombatState(LOBBY)!.boss!.hp;
    expect(() => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: LOBBY,
        playerId: 'bard-player',
        damage: 1,
        bossHealth: 900,
      });
    }).not.toThrow();
    // one bonus hit of floor(1 * 30) = 30, nothing more
    expect(before - combatManager.getCombatState(LOBBY)!.boss!.hp).toBe(30);
  });
});

describe('AbilityEffectHandler — buff branch (non-consumed buffs: no-crash)', () => {
  beforeEach(() => {
    setupFightingPlayer('ranger-player');
  });

  afterEach(() => {
    eventBus.emit('session:lobby_destroyed', { lobbyId: LOBBY });
  });

  it('ranger_eagle_eye crit_boost buff runs without throwing', () => {
    expect(() => {
      eventBus.emit('ability:effect_applied', {
        lobbyId: LOBBY,
        playerId: 'ranger-player',
        abilityId: 'ranger_eagle_eye',
        effectType: 'buff',
        targetIds: ['ranger-player'],
        value: 0.4,
        buffType: 'crit_boost',
        durationMs: 10000,
      });
    }).not.toThrow();
  });

  it('rogue_shadow_step dodge buff runs without throwing', () => {
    expect(() => {
      eventBus.emit('ability:effect_applied', {
        lobbyId: LOBBY,
        playerId: 'ranger-player',
        abilityId: 'rogue_shadow_step',
        effectType: 'buff',
        targetIds: ['ranger-player'],
        value: 0,
        buffType: 'dodge',
        durationMs: 10000,
      });
    }).not.toThrow();
  });

  it('wizard_time_warp cooldown_reduction buff runs without throwing', () => {
    expect(() => {
      eventBus.emit('ability:effect_applied', {
        lobbyId: LOBBY,
        playerId: 'ranger-player',
        abilityId: 'wizard_time_warp',
        effectType: 'buff',
        targetIds: ['ranger-player'],
        value: 0,
        buffType: 'cooldown_reduction',
        durationMs: 10000,
      });
    }).not.toThrow();
  });
});

describe('AbilityEffectHandler — shield branch', () => {
  beforeEach(() => {
    setupFightingPlayer('paladin-player');
  });

  afterEach(() => {
    eventBus.emit('session:lobby_destroyed', { lobbyId: LOBBY });
  });

  it('paladin_holy_shield raises shield absorption above 0', () => {
    const emitSpy = vi.spyOn(eventBus, 'emit');

    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'paladin-player',
      abilityId: 'paladin_holy_shield',
      effectType: 'shield',
      targetIds: ['paladin-player'],
      value: 40,
    });

    // Trigger damage to verify shield absorbs it (shield_absorbed event is evidence)
    combatManager.applyDamageToPlayer(LOBBY, 'paladin-player', 20);

    const shieldEmits = (emitSpy.mock.calls as unknown[]).filter(
      (c) => (c as [string, unknown])[0] === 'combat:shield_absorbed',
    ) as [string, Record<string, unknown>][];
    expect(shieldEmits.length).toBeGreaterThan(0);
    expect(shieldEmits[0][1]).toMatchObject({
      lobbyId: LOBBY,
      playerId: 'paladin-player',
      absorbed: 20,
    });

    emitSpy.mockRestore();
  });

  // UAT Phase 52, Test 7 re-run: the party shield only reached the caster.
  it('paladin_divine_intervention shields every party member it targets', () => {
    combatManager.initializeCombat(
      LOBBY,
      [
        { id: 'paladin-player', team: 'developers' as TeamType },
        { id: 'ally-player', team: 'qa' as TeamType },
      ],
      0,
    );
    const emitSpy = vi.spyOn(eventBus, 'emit');

    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'paladin-player',
      abilityId: 'paladin_divine_intervention',
      effectType: 'shield',
      targetIds: ['paladin-player', 'ally-player'],
      value: 30,
    });

    combatManager.applyDamageToPlayer(LOBBY, 'ally-player', 15);

    const absorbed = (emitSpy.mock.calls as unknown[]).filter(
      (c) => (c as [string, unknown])[0] === 'combat:shield_absorbed',
    ) as [string, Record<string, unknown>][];
    expect(absorbed[0]?.[1]).toMatchObject({ playerId: 'ally-player', absorbed: 15 });

    emitSpy.mockRestore();
  });

  // A refreshed shield must not be removed by the replaced shield's expiry timer.
  it('a refreshed shield outlives the expiry of the one it replaced', () => {
    vi.useFakeTimers();
    try {
      eventBus.emit('ability:effect_applied', {
        lobbyId: LOBBY,
        playerId: 'paladin-player',
        abilityId: 'paladin_divine_intervention',
        effectType: 'shield',
        targetIds: ['paladin-player'],
        value: 30,
      });
      vi.advanceTimersByTime(10000);
      eventBus.emit('ability:effect_applied', {
        lobbyId: LOBBY,
        playerId: 'paladin-player',
        abilityId: 'paladin_holy_shield',
        effectType: 'shield',
        targetIds: ['paladin-player'],
        value: 40,
      });
      // 6s later the first shield's 15s timer has fired; the refresh has 9s left
      vi.advanceTimersByTime(6000);

      const emitSpy = vi.spyOn(eventBus, 'emit');
      combatManager.applyDamageToPlayer(LOBBY, 'paladin-player', 10);
      const absorbed = (emitSpy.mock.calls as unknown[]).some(
        (c) => (c as [string, unknown])[0] === 'combat:shield_absorbed',
      );
      expect(absorbed).toBe(true);
      emitSpy.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  // D-08: shields stack as layers; the layer expiring first drains first.
  function castShield(abilityId: string, value: number) {
    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'paladin-player',
      abilityId,
      effectType: 'shield',
      targetIds: ['paladin-player'],
      value,
    });
  }

  function absorbedBy(hit: number): Record<string, unknown>[] {
    const emitSpy = vi.spyOn(eventBus, 'emit');
    combatManager.applyDamageToPlayer(LOBBY, 'paladin-player', hit);
    const absorbed = (emitSpy.mock.calls as unknown[])
      .filter((c) => (c as [string, unknown])[0] === 'combat:shield_absorbed')
      .map((c) => (c as [string, Record<string, unknown>])[1]);
    emitSpy.mockRestore();
    return absorbed;
  }

  it('shields stack as layers (D-08): Holy 40 then Divine 30 absorbs 38 leaving 32', () => {
    castShield('paladin_holy_shield', 40);
    castShield('paladin_divine_intervention', 30);
    expect(absorbedBy(38)).toEqual([
      expect.objectContaining({ absorbed: 38, shieldRemaining: 32 }),
    ]);
  });

  it('shields stack as layers (D-08): Divine 30 then Holy 40 gives the same total', () => {
    castShield('paladin_divine_intervention', 30);
    castShield('paladin_holy_shield', 40);
    expect(absorbedBy(38)).toEqual([
      expect.objectContaining({ absorbed: 38, shieldRemaining: 32 }),
    ]);
  });

  it('a fresh layer adds to a worn-down one (D-08)', () => {
    castShield('paladin_holy_shield', 40);
    absorbedBy(25); // 15 left
    castShield('paladin_divine_intervention', 30);
    expect(absorbedBy(28)).toEqual([
      expect.objectContaining({ absorbed: 28, shieldRemaining: 17 }),
    ]);
  });

  it('a hit larger than all layers passes the rest through (D-08)', () => {
    castShield('paladin_holy_shield', 40);
    castShield('paladin_divine_intervention', 30);
    const emitSpy = vi.spyOn(eventBus, 'emit');
    combatManager.applyDamageToPlayer(LOBBY, 'paladin-player', 100);
    const calls = emitSpy.mock.calls as unknown as [string, Record<string, unknown>][];
    emitSpy.mockRestore();
    expect(calls.find((c) => c[0] === 'combat:shield_absorbed')?.[1]).toMatchObject({
      absorbed: 70,
      shieldRemaining: 0,
    });
    expect(calls.find((c) => c[0] === 'combat:player_damaged')?.[1]).toMatchObject({ damage: 30 });
  });

  it('paladin_divine_intervention raises shield absorption above 0', () => {
    const emitSpy = vi.spyOn(eventBus, 'emit');

    eventBus.emit('ability:effect_applied', {
      lobbyId: LOBBY,
      playerId: 'paladin-player',
      abilityId: 'paladin_divine_intervention',
      effectType: 'shield',
      targetIds: ['paladin-player'],
      value: 30,
    });

    combatManager.applyDamageToPlayer(LOBBY, 'paladin-player', 15);

    const shieldEmits = (emitSpy.mock.calls as unknown[]).filter(
      (c) => (c as [string, unknown])[0] === 'combat:shield_absorbed',
    ) as [string, Record<string, unknown>][];
    expect(shieldEmits.length).toBeGreaterThan(0);

    emitSpy.mockRestore();
  });
});

describe('AbilityEffectHandler — debuff branch (oathbreaker_aura_of_dread)', () => {
  beforeEach(() => {
    setupFightingPlayer('oathbreaker-player');
  });

  afterEach(() => {
    eventBus.emit('session:lobby_destroyed', { lobbyId: LOBBY });
  });

  it('oathbreaker_aura_of_dread debuff runs without throwing', () => {
    expect(() => {
      eventBus.emit('ability:effect_applied', {
        lobbyId: LOBBY,
        playerId: 'oathbreaker-player',
        abilityId: 'oathbreaker_aura_of_dread',
        effectType: 'debuff',
        targetIds: ['boss'],
        value: 0,
        debuffType: 'attack_slow',
        durationMs: 8000,
      });
    }).not.toThrow();
  });
});
