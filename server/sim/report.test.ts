import { describe, it, expect } from 'vitest';
import {
  BALANCE_RULE,
  CORRECTED_MEDIANS,
  formatReport,
  isCellOnTarget,
  runMatrix,
  targetMedian,
  type CellResult,
} from './report';
import type { BossType } from '../domains/boss-ai/types';
import { SIM_BEHAVIOR, VOTING_ROUND_BEHAVIOR } from './simPlayer';

const base: Omit<CellResult, 'onTarget'> = {
  bossType: 'bug-hydra',
  bossName: 'Bug Hydra',
  size: 2,
  party: 'balanced',
  classes: ['paladin', 'ranger'],
  runs: 20,
  wins: 1,
  wipes: 1,
  timeouts: 0,
  wipeRate: 0.05,
  earlyKillRate: 0.05,
  remainingMedian: 0.2,
  remainingP10: 0.1,
  remainingP90: 0.3,
  critsPerFight: 3,
  dodgesPerFight: 1,
  shieldAbsorbedPerFight: 0,
  avoidedHitsPerFight: 2,
};

const PIN = CORRECTED_MEDIANS['bug-hydra']![2].balanced;
const pinned = { ...base, remainingMedian: PIN };
// A boss with no pins. Not in BossType yet; the rule only looks it up in CORRECTED_MEDIANS.
const unpinned = {
  ...base,
  bossType: 'unpinned-boss' as BossType,
  remainingMedian: targetMedian(2, 'balanced'),
};

describe('targetMedian (59 D-25)', () => {
  it('pins five bosses', () => expect(Object.keys(CORRECTED_MEDIANS)).toHaveLength(5));
  it('is the middle pinned value for the size and party', () => {
    const values = Object.values(CORRECTED_MEDIANS)
      .map((m) => m[8].balanced)
      .sort((a, b) => a - b);
    expect(targetMedian(8, 'balanced')).toBe(values[2]);
  });
});

describe('isCellOnTarget: a boss with pins', () => {
  it.each([-0.0049, 0, 0.0049])('accepts its pin %d', (d) =>
    expect(isCellOnTarget({ ...pinned, remainingMedian: PIN + d })).toBe(true));
  it.each([-0.0051, 0.0051])('rejects its pin %d', (d) =>
    expect(isCellOnTarget({ ...pinned, remainingMedian: PIN + d })).toBe(false));
  it('is judged against its own pin, not the five-boss median', () => {
    const own = CORRECTED_MEDIANS['deadline-dragon']![2].balanced;
    expect(Math.abs(own - targetMedian(2, 'balanced'))).toBeGreaterThan(0);
    expect(isCellOnTarget({ ...pinned, bossType: 'deadline-dragon', remainingMedian: own })).toBe(true);
  });
});

describe('isCellOnTarget: any other boss', () => {
  const target = targetMedian(2, 'balanced');
  it.each([-0.0499, 0, 0.0499])('accepts the target %d', (d) =>
    expect(isCellOnTarget({ ...unpinned, remainingMedian: target + d })).toBe(true));
  it.each([-0.0501, 0.0501])('rejects the target %d', (d) =>
    expect(isCellOnTarget({ ...unpinned, remainingMedian: target + d })).toBe(false));
  it('accepts early kills and wipes at the maximum', () =>
    expect(isCellOnTarget({ ...unpinned, earlyKillRate: 0.1, wipeRate: 0.1 })).toBe(true));
  it('rejects an early-kill rate above 10%', () =>
    expect(isCellOnTarget({ ...unpinned, earlyKillRate: 0.11 })).toBe(false));
  it('rejects a wipe rate above 10%', () =>
    expect(isCellOnTarget({ ...unpinned, wipeRate: 0.11 })).toBe(false));
  it('exposes the rule', () =>
    expect(BALANCE_RULE).toEqual({
      pinTolerance: 0.005,
      newBossTolerance: 0.05,
      maxEarlyKillRate: 0.1,
      maxWipeRate: 0.1,
    }));
});

describe('runMatrix and formatReport', () => {
  const opts = {
    seedsPerCell: 2,
    effects: 'live' as const,
    bosses: ['bug-hydra' as const],
    sizes: [2 as const],
  };

  it('is deterministic and covers balanced + random', () => {
    const a = runMatrix(opts);
    const b = runMatrix(opts);
    expect(a.cells).toHaveLength(2);
    expect(a.cells.map((c) => c.party)).toEqual(['balanced', 'random']);
    expect(a.cells.every((c) => c.runs === 2)).toBe(true);
    expect({ ...a, generatedAt: '' }).toEqual({ ...b, generatedAt: '' });
  }, 60_000);

  it('renders the documented sections', () => {
    const md = formatReport(runMatrix(opts));
    expect(md).toContain('# Fight Simulator Balance Report');
    expect(md).toContain('Effects mode: live');
    expect(md).toContain('Seeds per cell: 2');
    expect(md).toContain('within 0.5 points of its own median HP left');
    expect(md).toContain('within 5.0 points of the pinned');
    expect(md).toContain(`${VOTING_ROUND_BEHAVIOR.basicAttackIntervalMs}ms`);
    expect(md).toContain(VOTING_ROUND_BEHAVIOR.source);
    expect(md).toContain(SIM_BEHAVIOR.source);
    expect(md).toContain('Master');
    expect(md).toContain('paladin, ranger');
    expect(md).toContain('Telegraph avoid chance: 50%');
    expect(md).toContain('Excluded from the simulation');
    expect(md).toContain(
      '| Boss | Size | Party | Runs | Early kill % | Wipe % | HP left median | HP left p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Target |',
    );
    expect(md).toContain('| Bug Hydra | 2 | balanced |');
    expect(md).toMatch(/\d+\/2 cells on target/);
  }, 60_000);
});
