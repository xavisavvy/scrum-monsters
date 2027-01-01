import { describe, it, expect } from 'vitest';
import {
  ITEM_DEFINITIONS,
  ITEM_ORDER,
  selectRandomItemType,
  type ItemType,
} from './itemTypes';

const REGISTERED = Object.keys(ITEM_DEFINITIONS) as ItemType[];
const TOTAL_WEIGHT = REGISTERED.reduce((sum, t) => sum + ITEM_DEFINITIONS[t].dropWeight, 0);

/** One roll in the middle of each slice of the weight range. */
function steppedRolls(): ItemType[] {
  return Array.from({ length: TOTAL_WEIGHT }, (_, i) =>
    selectRandomItemType(() => (i + 0.5) / TOTAL_WEIGHT),
  );
}

describe('item registry', () => {
  it('lists every registered item once, in the fixed order', () => {
    expect(ITEM_ORDER).toEqual([
      'heal_potion', 'damage_boost', 'shield', 'bomb', 'revive_token', 'cold_brew', 'cleanse',
    ]);
    expect(new Set(ITEM_ORDER)).toEqual(new Set(REGISTERED));
    expect(ITEM_ORDER).toHaveLength(REGISTERED.length);
  });

  it('keys each definition by its own id', () => {
    for (const type of REGISTERED) expect(ITEM_DEFINITIONS[type].id).toBe(type);
  });

  it('has the UI-SPEC names', () => {
    expect(ITEM_ORDER.map((t) => ITEM_DEFINITIONS[t].name)).toEqual([
      'Heal Potion', 'Damage Boost', 'Shield Charm', 'Bomb', 'Revive token', 'Cold brew', 'Cleanse',
    ]);
  });

  it('has the UI-SPEC short effects', () => {
    expect(ITEM_ORDER.map((t) => ITEM_DEFINITIONS[t].description)).toEqual([
      'Restores 30 HP',
      '+50% damage for 10s',
      'Blocks 50 damage for 15s',
      'Hits the boss for 100',
      'Revives a downed ally',
      'Resets ability cooldowns',
      'Ends silence and Drained',
    ]);
  });

  it('keeps every description to 25 characters', () => {
    for (const type of REGISTERED) {
      expect(ITEM_DEFINITIONS[type].description.length).toBeLessThanOrEqual(25);
    }
  });

  it('states the numbers of the definition in the description', () => {
    const { heal_potion, damage_boost, shield, bomb } = ITEM_DEFINITIONS;
    expect(heal_potion.description).toContain(String(heal_potion.power));
    expect(damage_boost.description).toContain(`${Math.round((damage_boost.power - 1) * 100)}%`);
    expect(damage_boost.description).toContain(`${damage_boost.durationMs! / 1000}s`);
    expect(shield.description).toContain(String(shield.power));
    expect(shield.description).toContain(`${shield.durationMs! / 1000}s`);
    expect(bomb.description).toContain(String(bomb.power));
  });

  it('has the D-09 effects, powers and durations', () => {
    const { damage_boost, bomb, revive_token, cold_brew, cleanse } = ITEM_DEFINITIONS;
    expect(damage_boost.power).toBe(1.5);
    expect(bomb).toMatchObject({ effectType: 'damage', power: 100, durationMs: null });
    expect(revive_token).toMatchObject({ effectType: 'revive', power: 50, durationMs: null });
    expect(cold_brew).toMatchObject({ effectType: 'cooldown_reset', power: 0, durationMs: null });
    expect(cleanse).toMatchObject({ effectType: 'cleanse', power: 0, durationMs: null });
  });
});

describe('selectRandomItemType (D-15)', () => {
  it('can drop every registered item', () => {
    const rolled = new Set(steppedRolls());
    for (const type of Object.keys(ITEM_DEFINITIONS) as ItemType[]) {
      expect(rolled.has(type)).toBe(true);
    }
  });

  it('makes Revive token and Cleanse half as likely as the other five', () => {
    const rolls = steppedRolls();
    expect(TOTAL_WEIGHT).toBe(12);
    expect(ITEM_ORDER.map((t) => rolls.filter((r) => r === t).length)).toEqual([2, 2, 2, 2, 1, 2, 1]);
  });

  it('gives a registered item at both ends of the range', () => {
    expect(ITEM_ORDER).toContain(selectRandomItemType(() => 0));
    expect(ITEM_ORDER).toContain(selectRandomItemType(() => 0.999999));
  });

  it('rolls only among the allowed items', () => {
    for (const roll of [0, 0.5, 0.999999]) {
      expect(selectRandomItemType(() => roll, ['cleanse'])).toBe('cleanse');
    }
    expect(selectRandomItemType(() => 0, ['bomb', 'cleanse'])).toBe('bomb');
    expect(selectRandomItemType(() => 0.9, ['bomb', 'cleanse'])).toBe('cleanse');
  });

  it('falls back to the last allowed item when rounding overshoots', () => {
    expect(selectRandomItemType(() => 1, ['bomb', 'shield'])).toBe('shield');
  });

  it('defaults to Math.random', () => {
    expect(ITEM_ORDER).toContain(selectRandomItemType());
  });
});
