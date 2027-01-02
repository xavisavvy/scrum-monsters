/**
 * The cosmetic move each class makes when it blocks a throw (D-19), copied from
 * the table in 58-UI-SPEC.md Surface 5. The user approves it with the art.
 *
 * CLASS_MOVES is a full Record on purpose: a new class fails the type check
 * until it has a move.
 */
import type { AvatarClass } from '@shared/gameEvents';
import type { ThrowableId } from '@shared/throwableTypes';
import type { EffectId } from './throwArt';

/** What happens to the blocked item. */
export type ItemFate =
  | 'bounce'
  | 'burn'
  | 'light'
  | 'slip'
  | 'pin'
  | 'consume'
  | 'puddle'
  /** Held, lifted, then flung up and toward the thrower. */
  | 'toss';

export interface ClassMove {
  /** Zero-based cell of the pose in the class's 4 x 4 sprite sheet. */
  cell: { row: number; col: number };
  /** The way the sheet draws the pose. Front poses are never mirrored. */
  faces: 'left' | 'right' | 'front';
  effect: EffectId;
  /** Draw the effect at a reduced size. */
  effectSmall?: boolean;
  fate: ItemFate;
}

export const CLASS_MOVES: Record<AvatarClass, ClassMove> = {
  warrior: { cell: { row: 3, col: 2 }, faces: 'right', effect: 'shield', fate: 'bounce' },
  paladin: { cell: { row: 2, col: 3 }, faces: 'right', effect: 'holyShield', fate: 'bounce' },
  oathbreaker: { cell: { row: 3, col: 1 }, faces: 'front', effect: 'darkFlame', fate: 'burn' },
  cleric: { cell: { row: 2, col: 3 }, faces: 'left', effect: 'lightRays', fate: 'light' },
  bard: { cell: { row: 3, col: 3 }, faces: 'left', effect: 'notes', fate: 'slip' },
  ranger: { cell: { row: 3, col: 2 }, faces: 'right', effect: 'arrow', fate: 'pin' },
  rogue: { cell: { row: 3, col: 2 }, faces: 'left', effect: 'shadow', fate: 'slip' },
  sorcerer: { cell: { row: 3, col: 1 }, faces: 'front', effect: 'fireball', fate: 'burn' },
  wizard: { cell: { row: 3, col: 2 }, faces: 'left', effect: 'magicPuff', fate: 'light' },
  monk: { cell: { row: 2, col: 2 }, faces: 'right', effect: 'strike', fate: 'bounce' },
  // Standing, not the sheet's claw pose: the claw effect would be a second claw.
  artificer: { cell: { row: 2, col: 0 }, faces: 'right', effect: 'claw', fate: 'toss' },
};

/** The pairs that have their own joke. */
export const SPECIAL_MOVES: Partial<Record<`${AvatarClass}:${ThrowableId}`, ClassMove>> = {
  'monk:mug': { ...CLASS_MOVES.monk, effectSmall: true, fate: 'consume' },
  'bard:pie': { ...CLASS_MOVES.bard, fate: 'consume' },
  'sorcerer:snowball': { ...CLASS_MOVES.sorcerer, effectSmall: true, fate: 'puddle' },
  // Same data as the class move; what draws it splits the tomato on the arrow.
  'ranger:tomato': { ...CLASS_MOVES.ranger },
};

export function resolveClassMove(c: AvatarClass, item: ThrowableId): ClassMove {
  return SPECIAL_MOVES[`${c}:${item}`] ?? CLASS_MOVES[c];
}
