/**
 * Boss max HP (55.1 D-09).
 *
 * The boss is sized so that a normal voting round (players voting and talking,
 * not clicking flat out) takes roughly `targetLossFraction` of its HP:
 *
 *   maxHp = sum over voters of CLASS_DPS[class] x sizeFactor(voterCount)
 *           x expectedRoundSeconds / targetLossFraction
 *           x (bossHpMultiplier / referenceHpMultiplier)
 *
 * so the HP bar visibly drops during a round and a longer voting timer gives a
 * proportionally tougher boss. CLASS_DPS and SIZE_FACTORS are the
 * calibrated constants (see 55.1-BALANCE.md); the round-end log line
 * 'battle ended: boss hp fraction' is how to re-tune it from a live game.
 *
 * SIZE_FACTORS was fitted while the fight simulator ran one boss attack loop per
 * voter. With one loop, as in the live game, the five original bosses end a voting
 * round with about 32-62% HP left. They keep these values by the user's decision
 * (59 D-25); any later retune belongs in this file.
 *
 * Claude's choice: the ticket (+20% per ticket) and average-level (+8% per
 * level) HP multipliers are dropped from boss HP. Player damage scales with
 * neither, so they would leave more HP on later tickets and for higher-level
 * teams. Boss damage to players still scales with level.
 */
import type { AvatarClass, TimerSettings } from '../../shared/gameEvents';
import { getVotingTimeoutMs } from './EstimationManager';

/**
 * Per-class damage per second in the voting-round profile (VOTING_ROUND_BEHAVIOR: a basic attack every
 * 4 s, abilities when ready), measured solo with the fight simulator (server/sim, 55.1 plan 13): mean
 * boss damage per second over a 90 s round across three bosses x four seeds, Master mastery tier.
 */
export const CLASS_DPS: Record<AvatarClass, number> = {
  ranger: 18.79,
  rogue: 24.22,
  bard: 5.33,
  sorcerer: 29.29,
  wizard: 22.68,
  warrior: 12.36,
  paladin: 6.13,
  cleric: 4.76,
  oathbreaker: 12.36,
  monk: 19.22,
  artificer: 8.0, // prototype value; plan 60-15 measures it
};

/**
 * Party damage grows faster than the sum of solo damage (shared buffs, heals keeping people up and
 * attacking). Ratio of simulated party damage to the sum of CLASS_DPS: 2p about 1.19, 5p 1.64, 8p 2.24
 * (the 8p mixes measured 2.04-2.45). Index = voter count; linear in between; clamped above 8.
 * These ratios were measured with one boss attack loop per voter (see the header); kept per 59 D-25.
 */
export const SIZE_FACTORS: readonly number[] = [1, 1, 1.19, 1.34, 1.49, 1.64, 1.84, 2.04, 2.24];

export const BOSS_HP_TUNING = {
  targetLossFraction: 0.8,
  typicalRoundFraction: 0.5,
  minRoundMs: 45_000,
  maxRoundMs: 300_000,
  referenceHpMultiplier: 5.8,
} as const;

/**
 * The median stands for a player with no known class. It covers only the original ten classes, so that a
 * later support class with low damage can't pull it down and shrink the boss.
 */
const MEDIAN_CLASS_IDS: ReadonlyArray<AvatarClass> = [
  'bard', 'cleric', 'monk', 'oathbreaker', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warrior', 'wizard',
];

/** Median dps of the original ten; any other entry in `dps` is ignored. */
export function medianClassDps(dps: Readonly<Record<AvatarClass, number>>): number {
  const sorted = MEDIAN_CLASS_IDS.map((id) => dps[id]).sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;
}

const MEDIAN_DPS = medianClassDps(CLASS_DPS);

export function sizeFactor(voterCount: number): number {
  const n = Math.min(Math.max(Math.round(voterCount), 0), SIZE_FACTORS.length - 1);
  return SIZE_FACTORS[n];
}

/** Expected round length: half the voting timer, clamped to 45-300 s. */
export function expectedRoundMsFor(timerSettings?: TimerSettings): number {
  const ms = getVotingTimeoutMs(timerSettings) * BOSS_HP_TUNING.typicalRoundFraction;
  return Math.min(BOSS_HP_TUNING.maxRoundMs, Math.max(BOSS_HP_TUNING.minRoundMs, ms));
}

/** `classes` lists the voters only (spectators excluded); null/unknown classes use the median class dps. */
export function computeBossMaxHp(input: {
  classes: ReadonlyArray<AvatarClass | null | undefined>;
  expectedRoundMs: number;
  bossHpMultiplier?: number;
}): number {
  const t = BOSS_HP_TUNING;
  const mult = (input.bossHpMultiplier ?? t.referenceHpMultiplier) / t.referenceHpMultiplier;
  const dps = input.classes.reduce<number>((sum, c) => sum + ((c && CLASS_DPS[c]) || MEDIAN_DPS), 0);
  const hp = (dps * sizeFactor(input.classes.length) * (input.expectedRoundMs / 1000)) / t.targetLossFraction * mult;
  return Math.max(1, Math.floor(hp));
}
