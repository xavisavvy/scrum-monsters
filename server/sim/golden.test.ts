/**
 * Golden table of the five original bosses (Phase 59, D-23).
 *
 * Recorded before the Phase 59 refactor, on the one-attack-loop simulator clock. Every row is a
 * seed-1 fight fought to the kill. A failing row means the boss no longer plays the same: do not
 * re-record this table to make a refactor pass.
 *
 * It does not cover combos, team attacks, items or ring attacks.
 *
 * The values are literals on purpose (no Vitest snapshots), so `-u` cannot accept a change. The
 * bosses are named here instead of read from the registry, so new bosses do not join by accident.
 */
import { describe, it, expect } from 'vitest';
import type { BossType } from '../domains/boss-ai/types';
import { BALANCED_PARTIES, type SimPartySize } from './parties';
import { runFight, type FightResult } from './runFight';

type GoldenRow = Pick<
  FightResult,
  'bossType' | 'spectators' | 'outcome' | 'eventLogHash' | 'durationMs' | 'damageTaken' | 'abilityCasts'
> & { bossType: BossType; size: SimPartySize };

const GOLDEN: readonly GoldenRow[] = [
  { bossType: 'bug-hydra', size: 2, spectators: 0, outcome: 'win', eventLogHash: '1b2b50de', durationMs: 51800, damageTaken: 19, abilityCasts: 14 },
  { bossType: 'bug-hydra', size: 2, spectators: 3, outcome: 'win', eventLogHash: '3fb0d742', durationMs: 55600, damageTaken: 78, abilityCasts: 14 },
  { bossType: 'bug-hydra', size: 5, spectators: 0, outcome: 'win', eventLogHash: '5283fa3e', durationMs: 77600, damageTaken: 125, abilityCasts: 63 },
  { bossType: 'bug-hydra', size: 5, spectators: 3, outcome: 'win', eventLogHash: 'a76acafb', durationMs: 79500, damageTaken: 336, abilityCasts: 66 },
  { bossType: 'bug-hydra', size: 8, spectators: 0, outcome: 'win', eventLogHash: '03b6bec3', durationMs: 85800, damageTaken: 55, abilityCasts: 99 },
  { bossType: 'bug-hydra', size: 8, spectators: 3, outcome: 'win', eventLogHash: 'fd4c7c99', durationMs: 86700, damageTaken: 188, abilityCasts: 100 },
  { bossType: 'sprint-demon', size: 2, spectators: 0, outcome: 'win', eventLogHash: '750b2cc7', durationMs: 51800, damageTaken: 20, abilityCasts: 14 },
  { bossType: 'sprint-demon', size: 2, spectators: 3, outcome: 'win', eventLogHash: '72ef4610', durationMs: 56500, damageTaken: 55, abilityCasts: 14 },
  { bossType: 'sprint-demon', size: 5, spectators: 0, outcome: 'win', eventLogHash: '7cf96b5b', durationMs: 77700, damageTaken: 73, abilityCasts: 63 },
  { bossType: 'sprint-demon', size: 5, spectators: 3, outcome: 'win', eventLogHash: '20a14b52', durationMs: 79500, damageTaken: 294, abilityCasts: 66 },
  { bossType: 'sprint-demon', size: 8, spectators: 0, outcome: 'win', eventLogHash: '3b977ed5', durationMs: 86700, damageTaken: 57, abilityCasts: 100 },
  { bossType: 'sprint-demon', size: 8, spectators: 3, outcome: 'win', eventLogHash: 'd55feee1', durationMs: 87100, damageTaken: 196, abilityCasts: 104 },
  { bossType: 'deadline-dragon', size: 2, spectators: 0, outcome: 'win', eventLogHash: 'afaf5a8e', durationMs: 52600, damageTaken: 23, abilityCasts: 14 },
  { bossType: 'deadline-dragon', size: 2, spectators: 3, outcome: 'win', eventLogHash: '3d5a49eb', durationMs: 55600, damageTaken: 58, abilityCasts: 14 },
  { bossType: 'deadline-dragon', size: 5, spectators: 0, outcome: 'win', eventLogHash: '8af2df5c', durationMs: 77700, damageTaken: 78, abilityCasts: 63 },
  { bossType: 'deadline-dragon', size: 5, spectators: 3, outcome: 'win', eventLogHash: 'b5466d40', durationMs: 78700, damageTaken: 308, abilityCasts: 64 },
  { bossType: 'deadline-dragon', size: 8, spectators: 0, outcome: 'win', eventLogHash: '4bd7048c', durationMs: 86700, damageTaken: 96, abilityCasts: 100 },
  { bossType: 'deadline-dragon', size: 8, spectators: 3, outcome: 'win', eventLogHash: 'bd657190', durationMs: 87500, damageTaken: 189, abilityCasts: 106 },
  { bossType: 'tech-debt-golem', size: 2, spectators: 0, outcome: 'win', eventLogHash: '10fc71d5', durationMs: 51800, damageTaken: 21, abilityCasts: 14 },
  { bossType: 'tech-debt-golem', size: 2, spectators: 3, outcome: 'win', eventLogHash: 'c806c8ec', durationMs: 56600, damageTaken: 65, abilityCasts: 14 },
  { bossType: 'tech-debt-golem', size: 5, spectators: 0, outcome: 'win', eventLogHash: 'aa57faee', durationMs: 77600, damageTaken: 84, abilityCasts: 63 },
  { bossType: 'tech-debt-golem', size: 5, spectators: 3, outcome: 'win', eventLogHash: '1d9ad1d8', durationMs: 79600, damageTaken: 340, abilityCasts: 66 },
  { bossType: 'tech-debt-golem', size: 8, spectators: 0, outcome: 'win', eventLogHash: '04217252', durationMs: 85700, damageTaken: 88, abilityCasts: 99 },
  { bossType: 'tech-debt-golem', size: 8, spectators: 3, outcome: 'win', eventLogHash: 'ba24419e', durationMs: 87100, damageTaken: 222, abilityCasts: 104 },
  { bossType: 'scope-creep-beast', size: 2, spectators: 0, outcome: 'win', eventLogHash: 'cf4d3387', durationMs: 51800, damageTaken: 24, abilityCasts: 14 },
  { bossType: 'scope-creep-beast', size: 2, spectators: 3, outcome: 'win', eventLogHash: '909a0b8d', durationMs: 56600, damageTaken: 76, abilityCasts: 14 },
  { bossType: 'scope-creep-beast', size: 5, spectators: 0, outcome: 'win', eventLogHash: '6bc09a2a', durationMs: 77700, damageTaken: 109, abilityCasts: 63 },
  { bossType: 'scope-creep-beast', size: 5, spectators: 3, outcome: 'win', eventLogHash: '30369191', durationMs: 79600, damageTaken: 330, abilityCasts: 66 },
  { bossType: 'scope-creep-beast', size: 8, spectators: 0, outcome: 'win', eventLogHash: '67157e28', durationMs: 85800, damageTaken: 98, abilityCasts: 99 },
  { bossType: 'scope-creep-beast', size: 8, spectators: 3, outcome: 'win', eventLogHash: 'e3b93b92', durationMs: 87100, damageTaken: 205, abilityCasts: 104 },
];

describe('golden fights of the five original bosses', () => {
  it('has a row for 5 bosses x 3 sizes x 2 spectator counts', () => {
    expect(new Set(GOLDEN.map((r) => `${r.bossType}/${r.size}/${r.spectators}`)).size).toBe(30);
  });

  it.each(GOLDEN)('$bossType, $size players, $spectators spectators', (row) => {
    const { size, ...expected } = row;
    const result = runFight({
      bossType: row.bossType,
      classes: BALANCED_PARTIES[size],
      spectators: row.spectators,
      seed: 1,
    });
    expect({
      bossType: result.bossType,
      spectators: result.spectators,
      outcome: result.outcome,
      eventLogHash: result.eventLogHash,
      durationMs: result.durationMs,
      damageTaken: result.damageTaken,
      abilityCasts: result.abilityCasts,
    }).toEqual(expected);
  }, 60_000);
});
