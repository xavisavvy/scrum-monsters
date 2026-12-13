import { describe, it, expect } from 'vitest';
import { AVATAR_CLASSES } from '../../shared/gameEvents';
import { mulberry32, deriveSeed } from './rng';
import { SIM_PARTY_SIZES, BALANCED_PARTIES, randomParty, simParties } from './parties';

describe('mulberry32 / deriveSeed (D-17)', () => {
  it('is repeatable, within [0, 1) and seed-sensitive', () => {
    const take = (seed: number) => {
      const r = mulberry32(seed);
      return Array.from({ length: 5 }, () => r());
    };
    expect(take(54)).toEqual(take(54));
    expect(take(54)).not.toEqual(take(55));
    for (const v of take(54)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('deriveSeed is stable and changes with any part', () => {
    const base = deriveSeed('boss', 'bug-hydra', 2, 7);
    expect(deriveSeed('boss', 'bug-hydra', 2, 7)).toBe(base);
    expect(deriveSeed('boss', 'bug-hydra', 2, 8)).not.toBe(base);
    expect(deriveSeed('boss', 'sprint-demon', 2, 7)).not.toBe(base);
    expect(Number.isInteger(base) && base >= 0).toBe(true);
  });
});

describe('sim parties (D-18)', () => {
  it('balanced parties have the right size and valid classes', () => {
    for (const n of SIM_PARTY_SIZES) {
      expect(BALANCED_PARTIES[n]).toHaveLength(n);
      for (const c of BALANCED_PARTIES[n]) expect(AVATAR_CLASSES[c]).toBeDefined();
    }
  });

  it('randomParty is fixed per size with distinct valid classes', () => {
    for (const n of SIM_PARTY_SIZES) {
      const p = randomParty(n);
      expect(p).toHaveLength(n);
      expect(new Set(p).size).toBe(n);
      expect(randomParty(n)).toEqual(p);
      for (const c of p) expect(AVATAR_CLASSES[c]).toBeDefined();
    }
  });

  it('simParties returns balanced then random', () => {
    const parties = simParties(5);
    expect(parties.map((p) => p.label)).toEqual(['balanced', 'random']);
    expect(parties[0].classes).toEqual(BALANCED_PARTIES[5]);
  });
});
