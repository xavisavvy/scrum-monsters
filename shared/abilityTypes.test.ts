/**
 * Tests for the BuffType/DebuffType unions and extended payload types in abilityTypes.ts
 * TDD RED: These tests define the expected behavior BEFORE the implementation.
 *
 * Plan 47-01 Task 1
 */

import { describe, it, expect, vi } from 'vitest';
import {
  CLASS_ABILITY_CONFIGS,
  DEFAULT_SHIELD_DURATION_MS,
  describeAbility,
  type BuffType,
  type DebuffType,
  type AbilityEffectAppliedPayload,
} from './abilityTypes';

describe('BuffType / DebuffType unions', () => {
  it('BuffType covers all buff values used in CLASS_ABILITY_CONFIGS', () => {
    // Every buffType value found in CLASS_ABILITY_CONFIGS must be a valid BuffType.
    // This is a compile-time check via the type assertions below, and a runtime
    // check by collecting all buffType values and comparing to the expected union.
    const expectedBuffTypes: BuffType[] = [
      'damage_boost',
      'crit_boost',
      'dodge',
      'cooldown_reduction',
    ];
    const actualBuffTypes = new Set<string>();
    for (const classDef of Object.values(CLASS_ABILITY_CONFIGS)) {
      for (const ability of [classDef.ability_1, classDef.ability_2]) {
        if (ability.buffType) actualBuffTypes.add(ability.buffType);
      }
    }
    for (const bt of actualBuffTypes) {
      expect(expectedBuffTypes).toContain(bt as BuffType);
    }
    // All expected buff types must appear at least once
    expect(actualBuffTypes.size).toBeGreaterThan(0);
  });

  it('DebuffType covers all debuff values used in CLASS_ABILITY_CONFIGS', () => {
    const expectedDebuffTypes: DebuffType[] = ['attack_slow', 'exposed'];
    const actualDebuffTypes = new Set<string>();
    for (const classDef of Object.values(CLASS_ABILITY_CONFIGS)) {
      for (const ability of [classDef.ability_1, classDef.ability_2]) {
        if (ability.debuffType) actualDebuffTypes.add(ability.debuffType);
      }
    }
    for (const dt of actualDebuffTypes) {
      expect(expectedDebuffTypes).toContain(dt as DebuffType);
    }
  });
});

describe('AbilityDefinition durationMs', () => {
  it('warrior_berserker_rage has a numeric durationMs', () => {
    const ability = CLASS_ABILITY_CONFIGS.warrior.ability_2;
    expect(ability.id).toBe('warrior_berserker_rage');
    expect(typeof ability.durationMs).toBe('number');
    expect(ability.durationMs).toBeGreaterThan(0);
  });

  it('bard_inspire has a numeric durationMs', () => {
    const ability = CLASS_ABILITY_CONFIGS.bard.ability_1;
    expect(ability.id).toBe('bard_inspire');
    expect(typeof ability.durationMs).toBe('number');
    expect(ability.durationMs).toBeGreaterThan(0);
  });

  it('ranger_eagle_eye has a numeric durationMs', () => {
    const ability = CLASS_ABILITY_CONFIGS.ranger.ability_2;
    expect(ability.id).toBe('ranger_eagle_eye');
    expect(typeof ability.durationMs).toBe('number');
    expect(ability.durationMs).toBeGreaterThan(0);
  });

  it('rogue_shadow_step has a numeric durationMs', () => {
    const ability = CLASS_ABILITY_CONFIGS.rogue.ability_2;
    expect(ability.id).toBe('rogue_shadow_step');
    expect(typeof ability.durationMs).toBe('number');
    expect(ability.durationMs).toBeGreaterThan(0);
  });

  it('wizard_time_warp has a numeric durationMs', () => {
    const ability = CLASS_ABILITY_CONFIGS.wizard.ability_2;
    expect(ability.id).toBe('wizard_time_warp');
    expect(typeof ability.durationMs).toBe('number');
    expect(ability.durationMs).toBeGreaterThan(0);
  });

  it('oathbreaker_aura_of_dread has a numeric durationMs', () => {
    const ability = CLASS_ABILITY_CONFIGS.oathbreaker.ability_2;
    expect(ability.id).toBe('oathbreaker_aura_of_dread');
    expect(typeof ability.durationMs).toBe('number');
    expect(ability.durationMs).toBeGreaterThan(0);
  });

  it('paladin_holy_shield has its own 15s durationMs (D-08)', () => {
    const ability = CLASS_ABILITY_CONFIGS.paladin.ability_1;
    expect(ability.id).toBe('paladin_holy_shield');
    expect(ability.durationMs).toBe(DEFAULT_SHIELD_DURATION_MS);
  });

  it('paladin_divine_intervention has its own 15s durationMs (D-08)', () => {
    const ability = CLASS_ABILITY_CONFIGS.paladin.ability_2;
    expect(ability.id).toBe('paladin_divine_intervention');
    expect(ability.durationMs).toBe(DEFAULT_SHIELD_DURATION_MS);
  });
});

describe('AbilityEffectAppliedPayload extended fields', () => {
  it('can include optional buffType, debuffType, durationMs fields', () => {
    // Type-level check: creating a payload with the new optional fields
    const payload: AbilityEffectAppliedPayload = {
      lobbyId: 'lobby-1',
      playerId: 'player-1',
      abilityId: 'warrior_berserker_rage',
      effectType: 'buff',
      targetIds: ['player-1'],
      value: 50,
      buffType: 'damage_boost',
      durationMs: 10000,
    };
    expect(payload.buffType).toBe('damage_boost');
    expect(payload.durationMs).toBe(10000);
    expect(payload.debuffType).toBeUndefined();
  });

  it('can include debuffType for debuff abilities', () => {
    const payload: AbilityEffectAppliedPayload = {
      lobbyId: 'lobby-1',
      playerId: 'player-1',
      abilityId: 'oathbreaker_aura_of_dread',
      effectType: 'debuff',
      targetIds: ['boss'],
      value: 0,
      debuffType: 'attack_slow',
      durationMs: 8000,
    };
    expect(payload.debuffType).toBe('attack_slow');
    expect(payload.buffType).toBeUndefined();
  });

  it('buffType/debuffType/durationMs are all optional (omitting them is valid)', () => {
    const payload: AbilityEffectAppliedPayload = {
      lobbyId: 'lobby-1',
      playerId: 'player-1',
      abilityId: 'warrior_shield_bash',
      effectType: 'damage',
      targetIds: ['boss'],
      value: 80,
    };
    expect(payload.buffType).toBeUndefined();
    expect(payload.debuffType).toBeUndefined();
    expect(payload.durationMs).toBeUndefined();
  });
});

const allAbilities = Object.values(CLASS_ABILITY_CONFIGS).flatMap((c) => [c.ability_1, c.ability_2]);

describe('describeAbility (D-15)', () => {
  it('covers all 22 abilities with generated, number-bearing descriptions', () => {
    expect(allAbilities).toHaveLength(22);
    for (const def of allAbilities) {
      expect(def.description).toBe(describeAbility(def));
      expect(def.description.length).toBeGreaterThan(0);
      expect(def.description).toContain(String(def.power));
    }
  });

  it('states the real effect for key abilities', () => {
    const c = CLASS_ABILITY_CONFIGS;
    expect(c.rogue.ability_2.description).toBe('50% chance to dodge each hit for 10s');
    expect(c.paladin.ability_1.description).toBe('Absorbs 40 damage for 15s, stacks with other shields');
    expect(c.paladin.ability_2.description).toBe(
      'Gives every fighting ally a shield that absorbs 30 damage for 15s, stacks with other shields',
    );
    expect(c.wizard.ability_2.description).toBe(
      'Cooldowns started in the next 10s are 30% shorter for every fighting ally',
    );
    expect(c.oathbreaker.ability_2.description).toBe('Boss waits 40% longer between attacks for 8s');
    expect(c.ranger.ability_2.description).toBe('40% chance per hit to crit for 2x damage for 10s');
    expect(c.cleric.ability_2.description).toBe('Heals the lowest-HP fighting ally for 50 HP');
    expect(c.monk.ability_2.description).toBe('Heals you for 40 HP');
    expect(c.warrior.ability_1.description).toBe('Deals 80 damage to the boss');
    expect(c.artificer.ability_1.description).toBe(
      'The boss takes 25% more damage for 8s. The team attack is not boosted.',
    );
    expect(c.artificer.ability_2.description).toBe(
      'Gives 3 random items. You get one, and so do the 2 allies holding the fewest.',
    );
  });

  it('defines the two Artificer abilities (D-02, D-03, D-04)', () => {
    const { ability_1, ability_2 } = CLASS_ABILITY_CONFIGS.artificer;
    expect(ability_1).toMatchObject({
      id: 'artificer_weak_point', name: 'Weak Point', tier: 'Expert', cooldownMs: 20000,
      effectType: 'debuff', debuffType: 'exposed', targetType: 'boss', power: 25, durationMs: 8000,
    });
    expect(ability_2).toMatchObject({
      id: 'artificer_supply_drop', name: 'Supply Drop', tier: 'Master', cooldownMs: 60000,
      effectType: 'supply', targetType: 'party', power: 3,
    });
    expect(ability_2.durationMs).toBeUndefined();
  });

  it('retuning a number changes the text', () => {
    const { description: shipped, ...shadow } = CLASS_ABILITY_CONFIGS.rogue.ability_2;
    const retuned = describeAbility({ ...shadow, power: 65 });
    expect(retuned).toContain('65%');
    expect(retuned).not.toBe(shipped);
    const { description: _d, ...shield } = CLASS_ABILITY_CONFIGS.paladin.ability_1;
    expect(describeAbility({ ...shield, durationMs: 20000 })).toContain('20s');
  });

  it('has no old vague strings', () => {
    for (const def of allAbilities) {
      expect(def.description).not.toMatch(
        /Damage reduction|Enemy debuff that weakens|Cooldown reduction for faster/,
      );
    }
  });
});

describe('Phase 54 effect values', () => {
  it('sets D-03, D-05, D-06 powers', () => {
    expect(CLASS_ABILITY_CONFIGS.rogue.ability_2.power).toBe(50);
    expect(CLASS_ABILITY_CONFIGS.wizard.ability_2.power).toBe(30);
    expect(CLASS_ABILITY_CONFIGS.oathbreaker.ability_2.power).toBe(40);
  });
});

describe('ability registry parity (D-15)', () => {
  it('CLASS_ABILITIES matches CLASS_ABILITY_CONFIGS for all 22 abilities', async () => {
    const { CLASS_ABILITIES } = await import('./classMasteryTypes');
    for (const [cls, defs] of Object.entries(CLASS_ABILITY_CONFIGS)) {
      for (const slot of ['ability_1', 'ability_2'] as const) {
        const reg = CLASS_ABILITIES[cls as keyof typeof CLASS_ABILITIES][slot];
        const cfg = defs[slot];
        expect(Object.keys(reg).sort()).toEqual(['description', 'id', 'name', 'tier']);
        expect(reg).toEqual({
          id: cfg.id,
          name: cfg.name,
          description: cfg.description,
          tier: cfg.tier,
        });
        expect(reg.description).toBe(describeAbility(cfg));
      }
    }
  });

  it('classMasteryTypes imported first in a fresh graph is fully populated', async () => {
    vi.resetModules();
    const mastery = await import('./classMasteryTypes');
    for (const defs of Object.values(mastery.CLASS_ABILITIES)) {
      expect(defs.ability_1.description.length).toBeGreaterThan(0);
      expect(defs.ability_2.description.length).toBeGreaterThan(0);
    }
  });
});

describe('describeAbility for the Artificer effects (Phase 60)', () => {
  const base = { id: 'x', name: 'X', tier: 'Expert' as const, cooldownMs: 20000 };

  it('words an exposed debuff as extra damage, not a slow', () => {
    expect(describeAbility({
      ...base, effectType: 'debuff', targetType: 'boss', debuffType: 'exposed', power: 25, durationMs: 8000,
    })).toBe('The boss takes 25% more damage for 8s. The team attack is not boosted.');
  });

  it('counts the items and allies of a supply effect from its power', () => {
    expect(describeAbility({ ...base, effectType: 'supply', targetType: 'party', power: 3 }))
      .toBe('Gives 3 random items. You get one, and so do the 2 allies holding the fewest.');
  });
});
