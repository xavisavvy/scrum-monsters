/**
 * Balance report over the fight simulator (BAL-02, D-18/D-19/D-20).
 * Runs every boss x party size x party mix x N seeds and judges each cell against the band.
 */
import { BOSS_BEHAVIORS } from '../domains/boss-ai';
import type { BossType } from '../domains/boss-ai/types';
import type { AvatarClass } from '../../shared/gameEvents';
import { SIM_PARTY_SIZES, simParties, type SimPartySize } from './parties';
import { deriveSeed } from './rng';
import { runFight, type FightResult } from './runFight';
import { SIM_BEHAVIOR } from './simPlayer';

/** D-19: median time to kill 60-150s and team wipe rate under 10%. */
export const BALANCE_BAND = { minTtkMs: 60_000, maxTtkMs: 150_000, maxWipeRate: 0.10 } as const;

export interface CellResult {
  bossType: BossType;
  bossName: string;
  size: SimPartySize;
  party: 'balanced' | 'random';
  classes: AvatarClass[];
  runs: number;
  wins: number;
  wipes: number;
  timeouts: number;
  wipeRate: number;
  ttkMedianMs: number | null;
  ttkP10Ms: number | null;
  ttkP90Ms: number | null;
  critsPerFight: number;
  dodgesPerFight: number;
  shieldAbsorbedPerFight: number;
  avoidedHitsPerFight: number;
  inBand: boolean;
}

export interface MatrixResult {
  effects: 'live' | 'inert';
  seedsPerCell: number;
  cells: CellResult[];
  generatedAt: string;
}

export function isCellInBand(cell: Omit<CellResult, 'inBand'>): boolean {
  if (cell.ttkMedianMs === null) return false;
  return (
    cell.wipeRate < BALANCE_BAND.maxWipeRate &&
    cell.timeouts === 0 &&
    cell.ttkMedianMs >= BALANCE_BAND.minTtkMs &&
    cell.ttkMedianMs <= BALANCE_BAND.maxTtkMs
  );
}

/** Nearest-rank percentile over an ascending-sorted array. */
function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function runMatrix(opts: {
  seedsPerCell: number;
  effects: 'live' | 'inert';
  bosses?: BossType[];
  sizes?: SimPartySize[];
}): MatrixResult {
  const bosses = opts.bosses ?? (Object.keys(BOSS_BEHAVIORS) as BossType[]);
  const sizes = opts.sizes ?? [...SIM_PARTY_SIZES];
  const cells: CellResult[] = [];
  for (const bossType of bosses) {
    for (const size of sizes) {
      for (const party of simParties(size)) {
        const fights: FightResult[] = [];
        for (let i = 0; i < opts.seedsPerCell; i++) {
          fights.push(
            runFight({
              bossType,
              classes: party.classes,
              seed: deriveSeed('fight', bossType, size, party.label, i),
              effects: opts.effects,
            }),
          );
        }
        const winDurations = fights
          .filter((f) => f.outcome === 'win')
          .map((f) => f.durationMs)
          .sort((a, b) => a - b);
        const wipes = fights.filter((f) => f.outcome === 'wipe').length;
        const base = {
          bossType,
          bossName: BOSS_BEHAVIORS[bossType].name,
          size,
          party: party.label,
          classes: [...party.classes],
          runs: fights.length,
          wins: winDurations.length,
          wipes,
          timeouts: fights.filter((f) => f.outcome === 'timeout').length,
          wipeRate: fights.length ? wipes / fights.length : 0,
          ttkMedianMs: percentile(winDurations, 50),
          ttkP10Ms: percentile(winDurations, 10),
          ttkP90Ms: percentile(winDurations, 90),
          critsPerFight: mean(fights.map((f) => f.crits)),
          dodgesPerFight: mean(fights.map((f) => f.dodges)),
          shieldAbsorbedPerFight: mean(fights.map((f) => f.shieldAbsorbed)),
          avoidedHitsPerFight: mean(fights.map((f) => f.avoidedHits)),
        };
        cells.push({ ...base, inBand: isCellInBand(base) });
      }
    }
  }
  return {
    effects: opts.effects,
    seedsPerCell: opts.seedsPerCell,
    cells,
    generatedAt: new Date().toISOString(),
  };
}

const sec = (ms: number | null): string => (ms === null ? '-' : `${(ms / 1000).toFixed(1)}s`);

export function formatReport(result: MatrixResult): string {
  const lines: string[] = [];
  lines.push('# Fight Simulator Balance Report', '');
  lines.push(`- Effects mode: ${result.effects}`);
  lines.push(`- Seeds per cell: ${result.seedsPerCell}`);
  lines.push(`- Generated: ${result.generatedAt}`);
  lines.push(
    '- Band: median time to kill 60-150s, wipe < 10% (timeouts count against the cell)',
    '',
  );
  lines.push('## Behavior model', '');
  lines.push(
    `- Basic attack every ${SIM_BEHAVIOR.basicAttackIntervalMs}ms per player. Source: ${SIM_BEHAVIOR.source}`,
  );
  lines.push(
    `- Ability policy: both class abilities fire as soon as they are off cooldown (checked every ${SIM_BEHAVIOR.abilityCheckIntervalMs}ms), first action after ${SIM_BEHAVIOR.firstActionDelayMs}ms.`,
  );
  lines.push(`- Mastery tier: ${SIM_BEHAVIOR.masteryTier} for every player.`);
  lines.push(
    `- Telegraph avoid chance: ${Math.round(SIM_BEHAVIOR.telegraphAvoidChance * 100)}% per targeted player per telegraphed hit (untelegraphed hits are never avoided).`,
  );
  lines.push('- Party mixes:');
  const sizes = [...new Set(result.cells.map((c) => c.size))];
  for (const size of sizes) {
    for (const label of ['balanced', 'random'] as const) {
      const cell = result.cells.find((c) => c.size === size && c.party === label);
      if (cell) lines.push(`  - ${size} players, ${label}: ${cell.classes.join(', ')}`);
    }
  }
  lines.push('', '## Excluded from the simulation', '');
  lines.push(
    '- Spectators and minions',
    '- Items',
    '- Combos',
    '- Consensus team attack and countdown',
    '- Estimation flow',
    '- Progression and levels (all level 1, ticket 1)',
    '- Revives',
    '- Client-reported projectile and ring damage (incoming damage is therefore understated)',
    '',
  );
  lines.push('## Results', '');
  lines.push(
    '| Boss | Size | Party | Runs | Win | Wipe % | Timeouts | TTK median | TTK p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Band |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const c of result.cells) {
    lines.push(
      `| ${c.bossName} | ${c.size} | ${c.party} | ${c.runs} | ${c.wins} | ${(c.wipeRate * 100).toFixed(0)}% | ${c.timeouts} | ${sec(c.ttkMedianMs)} | ${c.ttkP10Ms === null || c.ttkP90Ms === null ? '-' : `${sec(c.ttkP10Ms)}-${sec(c.ttkP90Ms)}`} | ${c.critsPerFight.toFixed(1)} | ${c.dodgesPerFight.toFixed(1)} | ${c.avoidedHitsPerFight.toFixed(1)} | ${c.inBand ? 'in' : 'OUT'} |`,
    );
  }
  const inBand = result.cells.filter((c) => c.inBand).length;
  lines.push('', `${inBand}/${result.cells.length} cells in band`, '');
  return lines.join('\n');
}
