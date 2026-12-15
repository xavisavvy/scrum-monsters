/**
 * Balance report over the fight simulator (BAL-02, D-18/D-19/D-20).
 * Runs every boss x party size x party mix x N seeds under the voting-round profile and judges
 * each cell against VOTING_ROUND_BAND (55.1 D-09, replaces the Phase 54 TTK band).
 */
import { BOSS_BEHAVIORS } from '../domains/boss-ai';
import type { BossType } from '../domains/boss-ai/types';
import type { AvatarClass } from '../../shared/gameEvents';
import { SIM_PARTY_SIZES, simParties, type SimPartySize } from './parties';
import { deriveSeed } from './rng';
import { runFight, type FightResult } from './runFight';
import { SIM_BEHAVIOR, VOTING_ROUND_BEHAVIOR } from './simPlayer';

/**
 * 55.1 D-09: a voting round ends with 10-30% boss HP left (median), few early kills and few wipes.
 * Deliberately replaces the Phase 54 60-150 s time-to-kill band.
 */
export const VOTING_ROUND_BAND = {
  minRemainingFraction: 0.1,
  maxRemainingFraction: 0.3,
  maxEarlyKillRate: 0.1,
  maxWipeRate: 0.1,
} as const;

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
  /** Share of fights where the boss died before round end. */
  earlyKillRate: number;
  /** Median boss HP fraction left at round end (0 for early kills). */
  remainingMedian: number;
  remainingP10: number;
  remainingP90: number;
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
  return (
    cell.remainingMedian >= VOTING_ROUND_BAND.minRemainingFraction &&
    cell.remainingMedian <= VOTING_ROUND_BAND.maxRemainingFraction &&
    cell.earlyKillRate <= VOTING_ROUND_BAND.maxEarlyKillRate &&
    cell.wipeRate <= VOTING_ROUND_BAND.maxWipeRate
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
              roundMs: VOTING_ROUND_BEHAVIOR.roundMs,
            }),
          );
        }
        const wins = fights.filter((f) => f.outcome === 'win').length;
        const remaining = fights.map((f) => f.remainingFraction).sort((a, b) => a - b);
        const wipes = fights.filter((f) => f.outcome === 'wipe').length;
        const base = {
          bossType,
          bossName: BOSS_BEHAVIORS[bossType].name,
          size,
          party: party.label,
          classes: [...party.classes],
          runs: fights.length,
          wins,
          wipes,
          timeouts: fights.filter((f) => f.outcome === 'timeout').length,
          wipeRate: fights.length ? wipes / fights.length : 0,
          earlyKillRate: fights.length ? wins / fights.length : 0,
          remainingMedian: percentile(remaining, 50) ?? 0,
          remainingP10: percentile(remaining, 10) ?? 0,
          remainingP90: percentile(remaining, 90) ?? 0,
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

const pct = (x: number): string => `${(x * 100).toFixed(0)}%`;

export function formatReport(result: MatrixResult): string {
  const lines: string[] = [];
  lines.push('# Fight Simulator Balance Report', '');
  lines.push(`- Effects mode: ${result.effects}`);
  lines.push(`- Seeds per cell: ${result.seedsPerCell}`);
  lines.push(`- Generated: ${result.generatedAt}`);
  lines.push(
    `- Band (55.1 D-09): median boss HP left at round end ${pct(VOTING_ROUND_BAND.minRemainingFraction)}-${pct(VOTING_ROUND_BAND.maxRemainingFraction)}, early-kill rate <= ${pct(VOTING_ROUND_BAND.maxEarlyKillRate)}, wipe rate <= ${pct(VOTING_ROUND_BAND.maxWipeRate)}`,
    '',
  );
  lines.push('## Behavior model', '');
  lines.push(
    `- Voting-round profile: round ${VOTING_ROUND_BEHAVIOR.roundMs / 1000}s, basic attack every ${VOTING_ROUND_BEHAVIOR.basicAttackIntervalMs}ms per player. Source: ${VOTING_ROUND_BEHAVIOR.source}`,
  );
  lines.push(`- Flat-out profile (not used for the band): basic attack every ${SIM_BEHAVIOR.basicAttackIntervalMs}ms. Source: ${SIM_BEHAVIOR.source}`);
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
    '- Spectators and minions (the simulator can add them via the spectators option)',
    '- Items',
    '- Combos',
    '- Consensus team attack and countdown',
    '- Estimation flow',
    '- Progression and levels',
    '- Revives',
    '- Client-reported projectile and ring damage (incoming damage is therefore understated)',
    '',
  );
  lines.push('## Results', '');
  lines.push(
    '| Boss | Size | Party | Runs | Early kill % | Wipe % | HP left median | HP left p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Band |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const c of result.cells) {
    lines.push(
      `| ${c.bossName} | ${c.size} | ${c.party} | ${c.runs} | ${pct(c.earlyKillRate)} | ${pct(c.wipeRate)} | ${pct(c.remainingMedian)} | ${pct(c.remainingP10)}-${pct(c.remainingP90)} | ${c.critsPerFight.toFixed(1)} | ${c.dodgesPerFight.toFixed(1)} | ${c.avoidedHitsPerFight.toFixed(1)} | ${c.inBand ? 'in' : 'OUT'} |`,
    );
  }
  const inBand = result.cells.filter((c) => c.inBand).length;
  lines.push('', `${inBand}/${result.cells.length} cells in band`, '');
  return lines.join('\n');
}
