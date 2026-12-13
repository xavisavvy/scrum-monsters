import { describe, it, expect } from 'vitest';
import { BALANCE_BAND, formatReport, isCellInBand, runMatrix, type CellResult } from './report';
import { SIM_BEHAVIOR } from './simPlayer';

const base: Omit<CellResult, 'inBand'> = {
  bossType: 'bug-hydra',
  bossName: 'Bug Hydra',
  size: 2,
  party: 'balanced',
  classes: ['paladin', 'ranger'],
  runs: 20,
  wins: 19,
  wipes: 1,
  timeouts: 0,
  wipeRate: 0.05,
  ttkMedianMs: 90_000,
  ttkP10Ms: 80_000,
  ttkP90Ms: 100_000,
  critsPerFight: 3,
  dodgesPerFight: 1,
  shieldAbsorbedPerFight: 0,
  avoidedHitsPerFight: 2,
};

describe('isCellInBand (D-19)', () => {
  it('accepts a healthy cell', () => expect(isCellInBand(base)).toBe(true));
  it('rejects median below 60s', () =>
    expect(isCellInBand({ ...base, ttkMedianMs: 59_000 })).toBe(false));
  it('rejects median above 150s', () =>
    expect(isCellInBand({ ...base, ttkMedianMs: 151_000 })).toBe(false));
  it('requires wipe rate strictly under 10%', () =>
    expect(isCellInBand({ ...base, wipeRate: 0.1 })).toBe(false));
  it('rejects any timeout', () => expect(isCellInBand({ ...base, timeouts: 1 })).toBe(false));
  it('rejects a cell with no wins', () =>
    expect(isCellInBand({ ...base, ttkMedianMs: null })).toBe(false));
  it('exposes the band constants', () =>
    expect(BALANCE_BAND).toEqual({ minTtkMs: 60_000, maxTtkMs: 150_000, maxWipeRate: 0.1 }));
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
    expect(md).toContain('60-150s, wipe < 10%');
    expect(md).toContain(`${SIM_BEHAVIOR.basicAttackIntervalMs}ms`);
    expect(md).toContain(SIM_BEHAVIOR.source);
    expect(md).toContain('Master');
    expect(md).toContain('paladin, ranger');
    expect(md).toContain('Telegraph avoid chance: 50%');
    expect(md).toContain('Excluded from the simulation');
    expect(md).toContain(
      '| Boss | Size | Party | Runs | Win | Wipe % | Timeouts | TTK median | TTK p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Band |',
    );
    expect(md).toContain('| Bug Hydra | 2 | balanced |');
    expect(md).toMatch(/\d+\/2 cells in band/);
  }, 60_000);
});
