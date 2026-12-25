/**
 * Balance report over the fight simulator (BAL-02, D-18/D-19/D-20).
 * Runs every boss x party size x party mix x N seeds under the voting-round profile and judges
 * each cell against BALANCE_RULE (59 D-25: the original five bosses are pinned where they are, any
 * other boss must land near their median; replaces the 55.1 D-09 10-30% band).
 */
import { BOSS_BEHAVIORS } from '../domains/boss-ai';
import type { BossType } from '../domains/boss-ai/types';
import type { AvatarClass } from '../../shared/gameEvents';
import { SIM_PARTY_SIZES, simParties, type SimPartySize } from './parties';
import { deriveSeed } from './rng';
import { runFight, type FightResult } from './runFight';
import { SIM_BEHAVIOR, VOTING_ROUND_BEHAVIOR } from './simPlayer';

type PartyLabel = 'balanced' | 'random';

/** The seed count the pinned medians were measured with. They do not hold for any other count. */
export const PIN_SEEDS = 30;

/**
 * 59 D-25: median boss HP fraction left at round end for the original five bosses, measured with
 * PIN_SEEDS seeds and one attack loop per fight. Their balance is kept as it is.
 */
export const CORRECTED_MEDIANS: Partial<Record<BossType, Record<SimPartySize, Record<PartyLabel, number>>>> = {
  'bug-hydra': {
    2: { balanced: 0.3300, random: 0.3278 },
    5: { balanced: 0.4785, random: 0.4844 },
    8: { balanced: 0.5507, random: 0.6199 },
  },
  'sprint-demon': {
    2: { balanced: 0.3246, random: 0.3278 },
    5: { balanced: 0.4793, random: 0.4844 },
    8: { balanced: 0.5506, random: 0.6199 },
  },
  'deadline-dragon': {
    2: { balanced: 0.3342, random: 0.3278 },
    5: { balanced: 0.4766, random: 0.4844 },
    8: { balanced: 0.5508, random: 0.6199 },
  },
  'tech-debt-golem': {
    2: { balanced: 0.3330, random: 0.3278 },
    5: { balanced: 0.4775, random: 0.4844 },
    8: { balanced: 0.5513, random: 0.6199 },
  },
  'scope-creep-beast': {
    2: { balanced: 0.3246, random: 0.3278 },
    5: { balanced: 0.4787, random: 0.4844 },
    8: { balanced: 0.5494, random: 0.6199 },
  },
};

export const BALANCE_RULE = {
  /** How far a pinned boss may move from its own pin. */
  pinTolerance: 0.005,
  /** How far any other boss may sit from targetMedian. */
  newBossTolerance: 0.05,
  maxEarlyKillRate: 0.1,
  maxWipeRate: 0.1,
} as const;

/** Median of the pinned values for one size and party mix; new bosses are judged against it. */
export function targetMedian(size: SimPartySize, party: PartyLabel): number {
  const values = Object.values(CORRECTED_MEDIANS)
    .map((bySize) => bySize[size][party])
    .sort((a, b) => a - b);
  return percentile(values, 50) ?? 0;
}

export interface CellResult {
  bossType: BossType;
  bossName: string;
  size: SimPartySize;
  party: PartyLabel;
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
  onTarget: boolean;
}

export interface MatrixResult {
  effects: 'live' | 'inert';
  seedsPerCell: number;
  cells: CellResult[];
  generatedAt: string;
}

export function isCellOnTarget(cell: Omit<CellResult, 'onTarget'>): boolean {
  const pin = CORRECTED_MEDIANS[cell.bossType]?.[cell.size][cell.party];
  if (pin !== undefined) return Math.abs(cell.remainingMedian - pin) <= BALANCE_RULE.pinTolerance;
  return (
    Math.abs(cell.remainingMedian - targetMedian(cell.size, cell.party)) <= BALANCE_RULE.newBossTolerance &&
    cell.earlyKillRate <= BALANCE_RULE.maxEarlyKillRate &&
    cell.wipeRate <= BALANCE_RULE.maxWipeRate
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
        cells.push({ ...base, onTarget: isCellOnTarget(base) });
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
  const points = (x: number): string => `${(x * 100).toFixed(1)} points`;
  lines.push(
    `- Balance rule (59 D-25): a boss with pinned medians must stay within ${points(BALANCE_RULE.pinTolerance)} of its own median HP left (pins hold for ${PIN_SEEDS} seeds only). Any other boss must be within ${points(BALANCE_RULE.newBossTolerance)} of the pinned bosses' median for the same size and party, with early-kill rate <= ${pct(BALANCE_RULE.maxEarlyKillRate)} and wipe rate <= ${pct(BALANCE_RULE.maxWipeRate)}`,
    '',
  );
  lines.push('## Behavior model', '');
  lines.push(
    `- Voting-round profile: round ${VOTING_ROUND_BEHAVIOR.roundMs / 1000}s, basic attack every ${VOTING_ROUND_BEHAVIOR.basicAttackIntervalMs}ms per player. Source: ${VOTING_ROUND_BEHAVIOR.source}`,
  );
  lines.push(`- Flat-out profile (not used for the balance rule): basic attack every ${SIM_BEHAVIOR.basicAttackIntervalMs}ms. Source: ${SIM_BEHAVIOR.source}`);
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
    '| Boss | Size | Party | Runs | Early kill % | Wipe % | HP left median | HP left p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Target |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const c of result.cells) {
    lines.push(
      `| ${c.bossName} | ${c.size} | ${c.party} | ${c.runs} | ${pct(c.earlyKillRate)} | ${pct(c.wipeRate)} | ${pct(c.remainingMedian)} | ${pct(c.remainingP10)}-${pct(c.remainingP90)} | ${c.critsPerFight.toFixed(1)} | ${c.dodgesPerFight.toFixed(1)} | ${c.avoidedHitsPerFight.toFixed(1)} | ${c.onTarget ? 'on target' : 'OFF'} |`,
    );
  }
  const onTarget = result.cells.filter((c) => c.onTarget).length;
  lines.push('', `${onTarget}/${result.cells.length} cells on target`, '');
  return lines.join('\n');
}
