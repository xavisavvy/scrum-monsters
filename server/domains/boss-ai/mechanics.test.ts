import { describe, it, expect } from 'vitest';
import { mulberry32 } from '../../sim/rng';
import { BOSS_BEHAVIORS } from './boss-definitions';
import { applyDrain, landsInWindow, phaseOutAt, pickBoss, pickDebuffTargets } from './mechanics';
import type { BossBehavior, PhaseOutConfig } from './types';

const CFG: PhaseOutConfig = { periodMs: 15_000, warnMs: 2_000, durationMs: 3_000, message: 'gone' };

describe('phaseOutAt', () => {
  it.each([
    [-1, 'solid', 10_001],
    [0, 'solid', 10_000],
    [9_999, 'solid', 1],
    [10_000, 'warning', 2_000],
    [11_999, 'warning', 1],
    [12_000, 'out', 3_000],
    [14_999, 'out', 1],
    [15_000, 'solid', 10_000],
    [27_000, 'out', 3_000],
  ])('at %i ms is %s for another %i ms', (elapsed, state, remainingMs) => {
    expect(phaseOutAt(CFG, elapsed)).toEqual({ state, remainingMs });
  });
});

describe('landsInWindow', () => {
  it.each([
    [11_999, false],
    [12_000, true],
    [14_999, true],
    [15_000, false],
  ])('a hit landing at %i ms is inside the window: %s', (landsAt, expected) => {
    expect(landsInWindow(CFG, landsAt - 1_500, 1_500)).toBe(expected);
  });
});

describe('pickDebuffTargets', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
  const rng = () => mulberry32(7);

  it('can pick a lone fighting player', () => {
    expect(pickDebuffTargets(ids(1), new Set(), 1, rng())).toEqual(['p0']);
  });

  it('returns nobody when 2 are fighting and 1 is already silenced', () => {
    expect(pickDebuffTargets(ids(2), new Set(['p0']), 1, rng())).toEqual([]);
  });

  it('returns 2 different unsilenced players from 5 with 1 silenced', () => {
    const picked = pickDebuffTargets(ids(5), new Set(['p2']), 2, rng());
    expect(picked).toHaveLength(2);
    expect(new Set(picked).size).toBe(2);
    expect(picked).not.toContain('p2');
  });

  it('returns 1 when 3 are fighting, 1 is silenced and 2 are asked for', () => {
    const picked = pickDebuffTargets(ids(3), new Set(['p0']), 2, rng());
    expect(picked).toHaveLength(1);
    expect(picked).not.toContain('p0');
  });

  it('returns nobody for an empty fight and does not change its input', () => {
    const fighting = ids(4);
    pickDebuffTargets(fighting, new Set(), 2, rng());
    expect(fighting).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(pickDebuffTargets([], new Set(), 2, rng())).toEqual([]);
  });

  it('never silences a whole group, over 1000 seeded random inputs', () => {
    const random = mulberry32(1234);
    let groupCases = 0;
    for (let run = 0; run < 1000; run++) {
      const fighting = ids(Math.floor(random() * 9));
      const silenced = new Set(fighting.filter(() => random() < 0.4));
      const count = Math.floor(random() * 10);
      const picked = pickDebuffTargets(fighting, silenced, count, random);

      expect(new Set(picked).size).toBe(picked.length);
      expect(picked.length).toBeLessThanOrEqual(count);
      for (const id of picked) {
        expect(fighting).toContain(id);
        expect(silenced.has(id)).toBe(false);
      }
      const unsilencedBefore = fighting.filter((id) => !silenced.has(id)).length;
      if (fighting.length >= 2 && unsilencedBefore >= 1) {
        groupCases++;
        expect(unsilencedBefore - picked.length).toBeGreaterThanOrEqual(1);
      }
    }
    expect(groupCases).toBeGreaterThan(500);
  });
});

describe('applyDrain', () => {
  it.each([
    [20, 25, 15],
    [21, 25, 15],
    [20, 0, 20],
  ])('%i damage drained by %i percent is %i', (raw, percent, expected) => {
    expect(applyDrain(raw, percent)).toBe(expected);
  });
});

describe('pickBoss', () => {
  const template = BOSS_BEHAVIORS['bug-hydra'];
  const boss = (sprite: string, extra: Partial<BossBehavior> = {}): BossBehavior => ({
    ...template,
    sprite,
    ...extra,
  });
  const registry = {
    a: boss('a.png'),
    b: boss('b.png'),
    late: boss('late.png', { unlockTicket: 3 }),
    hidden: boss('hidden.png', { available: false }),
  };
  const N = 120;
  /** Sprites picked over evenly spaced rng values. */
  const spread = (ticketNumber: number, previousSprite?: string) => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < N; i++) {
      const { sprite } = pickBoss({ ticketNumber, previousSprite, rng: () => (i + 0.5) / N, registry });
      counts[sprite] = (counts[sprite] ?? 0) + 1;
    }
    return counts;
  };

  it.each([1, 2])('never returns a boss with unlockTicket 3 on ticket %i', (ticket) => {
    expect(spread(ticket)).toEqual({ 'a.png': 60, 'b.png': 60 });
  });

  it('can return it from ticket 3, with equal odds and never an unavailable boss', () => {
    expect(spread(3)).toEqual({ 'a.png': 40, 'b.png': 40, 'late.png': 40 });
  });

  it('never returns the previous sprite', () => {
    expect(spread(3, 'a.png')).toEqual({ 'b.png': 60, 'late.png': 60 });
  });

  it('returns the last candidate for an rng value just below 1', () => {
    expect(pickBoss({ ticketNumber: 3, rng: () => 0.9999999999, registry }).sprite).toBe('late.png');
  });

  it('repeats the previous boss rather than returning nothing', () => {
    const only = { a: boss('a.png'), hidden: registry.hidden };
    expect(pickBoss({ ticketNumber: 1, previousSprite: 'a.png', rng: () => 0, registry: only }).sprite).toBe('a.png');
  });

  it('throws when no boss is available at all', () => {
    expect(() => pickBoss({ ticketNumber: 1, rng: () => 0, registry: { hidden: registry.hidden } })).toThrow(
      /no boss/i,
    );
  });

  it('picks from the real registry when none is passed', () => {
    expect(pickBoss({ ticketNumber: 1, rng: () => 0 })).toBe(Object.values(BOSS_BEHAVIORS)[0]);
  });
});
