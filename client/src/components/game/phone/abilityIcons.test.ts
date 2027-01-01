import { describe, expect, it } from 'vitest';
import { CLASS_ABILITY_CONFIGS } from '@shared/abilityTypes';
import { ABILITY_ICONS, type AbilityId } from './abilityIcons';

describe('ABILITY_ICONS', () => {
  const classes = Object.entries(CLASS_ABILITY_CONFIGS);
  const icon = (id: string) => ABILITY_ICONS[id as AbilityId];

  it('has an icon for every ability of the eleven classes and none besides', () => {
    expect(classes).toHaveLength(11);
    const ids = classes.flatMap(([, c]) => [c.ability_1.id, c.ability_2.id]);
    for (const id of ids) expect(icon(id), id).toBeDefined();
    expect(Object.keys(ABILITY_ICONS).sort()).toEqual([...ids].sort());
  });

  it('gives the two abilities of a class different icons', () => {
    for (const [name, c] of classes) {
      expect(icon(c.ability_1.id), name).not.toBe(icon(c.ability_2.id));
    }
  });
});
