/**
 * Boss max HP (55.1 D-09).
 *
 * The boss is sized so that a normal voting round (players voting and talking,
 * not clicking flat out) takes roughly `targetLossFraction` of its HP:
 *
 *   maxHp = voters x damagePerVoterPerSecond x expectedRoundSeconds / targetLossFraction
 *           x (bossHpMultiplier / referenceHpMultiplier)
 *
 * so the HP bar visibly drops during a round and a longer voting timer gives a
 * proportionally tougher boss. `damagePerVoterPerSecond` is the single
 * calibrated constant (see 55.1-BALANCE.md); the round-end log line
 * 'battle ended: boss hp fraction' is how to re-tune it from a live game.
 *
 * Claude's choice: the ticket (+20% per ticket) and average-level (+8% per
 * level) HP multipliers are dropped from boss HP. Player damage scales with
 * neither, so they would push later tickets and higher-level teams out of the
 * 10-30% remaining band. Boss damage to players still scales with level.
 */
import type { TimerSettings } from '../../shared/gameEvents';
import { getVotingTimeoutMs } from './EstimationManager';

export const BOSS_HP_TUNING = {
  damagePerVoterPerSecond: 27,
  targetLossFraction: 0.8,
  typicalRoundFraction: 0.5,
  minRoundMs: 45_000,
  maxRoundMs: 300_000,
  referenceHpMultiplier: 5.8,
} as const;

/** Expected round length: half the voting timer, clamped to 45-300 s. */
export function expectedRoundMsFor(timerSettings?: TimerSettings): number {
  const ms = getVotingTimeoutMs(timerSettings) * BOSS_HP_TUNING.typicalRoundFraction;
  return Math.min(BOSS_HP_TUNING.maxRoundMs, Math.max(BOSS_HP_TUNING.minRoundMs, ms));
}

export function computeBossMaxHp(input: {
  voters: number;
  expectedRoundMs: number;
  bossHpMultiplier?: number;
}): number {
  const t = BOSS_HP_TUNING;
  const mult = (input.bossHpMultiplier ?? t.referenceHpMultiplier) / t.referenceHpMultiplier;
  const hp =
    (input.voters * t.damagePerVoterPerSecond * (input.expectedRoundMs / 1000)) /
    t.targetLossFraction *
    mult;
  return Math.max(1, Math.floor(hp));
}
