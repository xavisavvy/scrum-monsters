import { describe, it, expect } from 'vitest';
import { VOTING_ROUND_BAND, formatReport, isCellInBand, runMatrix, type CellResult } from './report';
import { SIM_BEHAVIOR, VOTING_ROUND_BEHAVIOR } from './simPlayer';

const base: Omit<CellResult, 'inBand'> = {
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

describe('isCellInBand (55.1 D-09)', () => {
  it('accepts a healthy cell', () => expect(isCellInBand(base)).toBe(true));
  it('rejects median HP left below 10%', () =>
    expect(isCellInBand({ ...base, remainingMedian: 0.09 })).toBe(false));
  it('rejects median HP left above 30%', () =>
    expect(isCellInBand({ ...base, remainingMedian: 0.31 })).toBe(false));
  it('rejects an early-kill rate above 10%', () =>
    expect(isCellInBand({ ...base, earlyKillRate: 0.11 })).toBe(false));
  it('rejects a wipe rate above 10%', () =>
    expect(isCellInBand({ ...base, wipeRate: 0.11 })).toBe(false));
  it('exposes the band constants', () =>
    expect(VOTING_ROUND_BAND).toEqual({
      minRemainingFraction: 0.1,
      maxRemainingFraction: 0.3,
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
    expect(md).toContain('HP left at round end 10%-30%');
    expect(md).toContain(`${VOTING_ROUND_BEHAVIOR.basicAttackIntervalMs}ms`);
    expect(md).toContain(VOTING_ROUND_BEHAVIOR.source);
    expect(md).toContain(SIM_BEHAVIOR.source);
    expect(md).toContain('Master');
    expect(md).toContain('paladin, ranger');
    expect(md).toContain('Telegraph avoid chance: 50%');
    expect(md).toContain('Excluded from the simulation');
    expect(md).toContain(
      '| Boss | Size | Party | Runs | Early kill % | Wipe % | HP left median | HP left p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Band |',
    );
    expect(md).toContain('| Bug Hydra | 2 | balanced |');
    expect(md).toMatch(/\d+\/2 cells in band/);
  }, 60_000);
});
