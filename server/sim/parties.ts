/**
 * Fixed, seeded party mixes for the fight simulator (D-18). A size always gets the
 * same two parties: one hand-picked balanced mix and one seeded random mix.
 */
import type { AvatarClass } from '../../shared/gameEvents';
import { mulberry32, deriveSeed } from './rng';

export const SIM_PARTY_SIZES = [2, 5, 8] as const;
export type SimPartySize = (typeof SIM_PARTY_SIZES)[number];

/** Sizes 5 and 8 include every Phase 54 effect source (crit, dodge, cooldown, slow, shields, heals). */
export const BALANCED_PARTIES: Record<SimPartySize, AvatarClass[]> = {
  2: ['paladin', 'ranger'],
  5: ['oathbreaker', 'cleric', 'ranger', 'rogue', 'wizard'],
  8: ['paladin', 'oathbreaker', 'cleric', 'bard', 'ranger', 'rogue', 'wizard', 'sorcerer'],
};

/**
 * The original ten classes, sorted. Frozen on purpose: the pinned medians were measured with these ten,
 * and an extra id would reshuffle every seeded party. Newer classes are measured in a test of their own.
 */
export const SIM_CLASS_POOL: ReadonlyArray<AvatarClass> = [
  'bard', 'cleric', 'monk', 'oathbreaker', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warrior', 'wizard',
];

/** Fisher-Yates over SIM_CLASS_POOL, seeded by size only (a fixed mix per size). */
export function randomParty(size: SimPartySize): AvatarClass[] {
  const ids = [...SIM_CLASS_POOL];
  const rng = mulberry32(deriveSeed('party', size));
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, size);
}

export function simParties(
  size: SimPartySize,
): Array<{ label: 'balanced' | 'random'; classes: AvatarClass[] }> {
  return [
    { label: 'balanced', classes: [...BALANCED_PARTIES[size]] },
    { label: 'random', classes: randomParty(size) },
  ];
}
