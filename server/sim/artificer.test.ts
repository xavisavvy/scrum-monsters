/**
 * Balance of parties with an Artificer (Phase 60, D-02): a boss fought with one should end a voting
 * round with about as much HP left as it does for any party of that size.
 *
 * The parties are the balanced ones with one class swapped for the Artificer. They are measured here,
 * not in parties.ts, so the pinned medians of the original ten classes stay as they are. Measured
 * numbers and what is not modelled: .planning/phases/60-new-class-combat-items/60-BALANCE.md.
 */
import { describe, it, expect } from 'vitest';
import type { AvatarClass } from '../../shared/gameEvents';
import { BOSS_BEHAVIORS } from '../domains/boss-ai';
import type { BossType } from '../domains/boss-ai/types';
import { BALANCED_PARTIES, type SimPartySize } from './parties';
import { BALANCE_RULE, PIN_SEEDS, targetMedian } from './report';
import { deriveSeed } from './rng';
import { runFight } from './runFight';
import { VOTING_ROUND_BEHAVIOR } from './simPlayer';

const swap = (size: SimPartySize, out: AvatarClass): AvatarClass[] =>
  BALANCED_PARTIES[size].map((c) => (c === out ? 'artificer' : c));

const PARTIES: ReadonlyArray<{ size: SimPartySize; classes: AvatarClass[] }> = [
  { size: 2, classes: ['paladin', 'artificer'] },
  { size: 5, classes: swap(5, 'rogue') },
  { size: 8, classes: swap(8, 'sorcerer') },
];

const CELLS = (Object.keys(BOSS_BEHAVIORS) as BossType[]).flatMap((bossType) =>
  PARTIES.map((party) => ({ bossType, ...party })),
);

describe('a party with an Artificer', () => {
  it('each has its full size and one Artificer', () => {
    for (const { size, classes } of PARTIES) {
      expect(classes).toHaveLength(size);
      expect(classes.filter((c) => c === 'artificer')).toHaveLength(1);
    }
  });

  it.each(CELLS)('is in the band: $bossType, $size players', ({ bossType, size, classes }) => {
    const fights = Array.from({ length: PIN_SEEDS }, (_, i) =>
      runFight({
        bossType,
        classes,
        seed: deriveSeed('fight', bossType, size, 'artificer', i),
        roundMs: VOTING_ROUND_BEHAVIOR.roundMs,
      }),
    );
    const remaining = fights.map((f) => f.remainingFraction).sort((a, b) => a - b);
    const median = remaining[Math.ceil(remaining.length / 2) - 1];
    const wipeRate = fights.filter((f) => f.outcome === 'wipe').length / fights.length;
    const earlyKillRate = fights.filter((f) => f.outcome === 'win').length / fights.length;
    const numbers = `${bossType}, ${size} players: median ${(median * 100).toFixed(1)}% HP left (target ${(
      targetMedian(size, 'balanced') * 100
    ).toFixed(1)}%), wipes ${(wipeRate * 100).toFixed(0)}%, early kills ${(earlyKillRate * 100).toFixed(0)}%`;

    expect(Math.abs(median - targetMedian(size, 'balanced')), numbers).toBeLessThanOrEqual(
      BALANCE_RULE.newBossTolerance,
    );
    expect(wipeRate, numbers).toBeLessThanOrEqual(BALANCE_RULE.maxWipeRate);
    expect(earlyKillRate, numbers).toBeLessThanOrEqual(BALANCE_RULE.maxEarlyKillRate);
  }, 60_000);
});
