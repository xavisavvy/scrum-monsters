import { describe, it, expect } from 'vitest';
import { AVATAR_CLASSES } from '../../shared/gameEvents';
import { SIM_CLASS_POOL, randomParty } from './parties';

describe('sim random parties are frozen to the original ten classes', () => {
  it('keeps the seeded random party for each size', () => {
    expect(randomParty(2)).toEqual(['cleric', 'warrior']);
    expect(randomParty(5)).toEqual(['sorcerer', 'cleric', 'monk', 'wizard', 'paladin']);
    expect(randomParty(8)).toEqual([
      'sorcerer', 'monk', 'paladin', 'cleric', 'oathbreaker', 'wizard', 'warrior', 'rogue',
    ]);
  });

  it('draws from ten sorted, registered class ids', () => {
    expect(SIM_CLASS_POOL).toHaveLength(10);
    expect([...SIM_CLASS_POOL]).toEqual([...SIM_CLASS_POOL].sort());
    for (const c of SIM_CLASS_POOL) expect(AVATAR_CLASSES[c]).toBeDefined();
  });
});
