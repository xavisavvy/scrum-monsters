import { describe, it, expect } from 'vitest';
import { BOSS_BEHAVIORS } from '../domains/boss-ai';
import type { BossType } from '../domains/boss-ai/types';
import { BALANCED_PARTIES } from './parties';
import { runFight } from './runFight';
import { VOTING_ROUND_BEHAVIOR } from './simPlayer';
import { deriveSeed } from './rng';

/** Plan 55.1-16 (D-10, D-11): spectator minions must not overwhelm voters or undo their progress. */
const BOSSES = Object.keys(BOSS_BEHAVIORS) as BossType[];
const SEEDS = Number(process.env.SIM_CI_SEEDS) > 0 ? Number(process.env.SIM_CI_SEEDS) : 10;
const T = 120_000;
const classes = BALANCED_PARTIES[8];

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const run = (bossType: BossType, seed: number, spectators: number) =>
  runFight({ bossType, classes, seed, spectators, roundMs: VOTING_ROUND_BEHAVIOR.roundMs });

describe('spectator pressure (D-10, D-11)', () => {
  it.each(BOSSES)('6 spectators add at most one downed voter per round: %s', (bossType) => {
    const seeds = Array.from({ length: SEEDS }, (_, i) => deriveSeed('spectators', bossType, 8, 'balanced', i));
    const without = seeds.map((s) => run(bossType, s, 0));
    const withSpec = seeds.map((s) => run(bossType, s, 6));
    expect(mean(withSpec.map((f) => f.playersDowned)) - mean(without.map((f) => f.playersDowned))).toBeLessThanOrEqual(1);
    expect(median(withSpec.map((f) => f.remainingFraction))).toBeLessThanOrEqual(
      median(without.map((f) => f.remainingFraction)) + 0.15,
    );
  }, T);

  it('is deterministic per seed with spectators', () => {
    const a = run(BOSSES[0], 7, 6);
    const b = run(BOSSES[0], 7, 6);
    expect(b.eventLogHash).toBe(a.eventLogHash);
  }, T);
});
