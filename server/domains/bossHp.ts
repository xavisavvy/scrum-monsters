/**
 * Boss max HP (55.1 D-09).
 *
 * The boss is sized so that a normal voting round (players voting and talking,
 * not clicking flat out) takes roughly `targetLossFraction` of its HP:
 *
 *   maxHp = sum over voters of CLASS_DPS[class] x sizeFactor(voterCount)
 *           x expectedRoundSeconds / targetLossFraction
 *           x (bossHpMultiplier / referenceHpMultiplier)
 *           x exposedFactor(exposers)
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
 *
 * A class whose worth is mostly in other players' damage (the Artificer's Weak Point) is not covered by
 * its solo CLASS_DPS, so each player who can expose the boss also raises its HP (60-15, measured in
 * 60-BALANCE.md).
 */
import type { AvatarClass, TimerSettings } from '../../shared/gameEvents';
import { CLASS_ABILITY_CONFIGS } from '../../shared/abilityTypes';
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
  artificer: 6.8, // measured solo at 7.96, lowered by 60-15 so two-player parties land on target (60-BALANCE.md)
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

/**
 * What `exposers` players who can expose the boss add to its HP: the ability's extra damage for the share
 * of the time they can keep it up between them. Read from the definition, so retuning the ability moves
 * the boss too.
 */
export function exposedFactor(exposers: number): number {
  const { power, durationMs, cooldownMs } = CLASS_ABILITY_CONFIGS.artificer.ability_1;
  return 1 + (power! / 100) * Math.min(1, (exposers * durationMs!) / cooldownMs);
}

/**
 * `classes` lists the voters only (spectators excluded); null/unknown classes use the median class dps.
 * `exposers` is how many of them have unlocked an ability that exposes the boss.
 */
export function computeBossMaxHp(input: {
  classes: ReadonlyArray<AvatarClass | null | undefined>;
  expectedRoundMs: number;
  bossHpMultiplier?: number;
  exposers?: number;
}): number {
  const t = BOSS_HP_TUNING;
  const mult = (input.bossHpMultiplier ?? t.referenceHpMultiplier) / t.referenceHpMultiplier;
  const dps = input.classes.reduce<number>((sum, c) => sum + ((c && CLASS_DPS[c]) || MEDIAN_DPS), 0);
  const base = (dps * sizeFactor(input.classes.length) * (input.expectedRoundMs / 1000)) / t.targetLossFraction * mult;
  const hp = base * exposedFactor(input.exposers ?? 0);
  return Math.max(1, Math.floor(hp));
}
