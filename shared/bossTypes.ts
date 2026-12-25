/**
 * Boss identity shared by server and client. Records keyed by BossType make a
 * boss with a missing entry fail `npm run check` (Phase 59 D-23).
 */

export type BossType =
  | 'bug-hydra'
  | 'sprint-demon'
  | 'deadline-dragon'
  | 'tech-debt-golem'
  | 'scope-creep-beast'
  | 'heisenbug'
  | 'meeting-lich';

/** Sprite filename per boss, as sent over the wire in `Boss.sprite`. */
export const BOSS_SPRITES: Record<BossType, string> = {
  'bug-hydra': 'bug-hydra.png',
  'sprint-demon': 'sprint-demon.png',
  'deadline-dragon': 'deadline-dragon.png',
  'tech-debt-golem': 'technical-debt-golem.png',
  'scope-creep-beast': 'scope-creep-beast.png',
  'heisenbug': 'heisenbug.png',
  'meeting-lich': 'meeting-lich.png',
};

const TYPE_BY_SPRITE: Record<string, BossType> = Object.fromEntries(
  (Object.keys(BOSS_SPRITES) as BossType[]).map((type) => [BOSS_SPRITES[type], type]),
);

/** The sprite arrives over the wire, so only own keys count (T-59-03). */
export function bossTypeFromSprite(sprite?: string): BossType | null {
  if (sprite && Object.prototype.hasOwnProperty.call(TYPE_BY_SPRITE, sprite)) {
    return TYPE_BY_SPRITE[sprite];
  }
  return null;
}

/** A boss's signature mechanic, as named on its warnings. */
export type BossMechanicKind = 'phase_out' | 'silence' | 'drain';

/** How long the intro card shows before the round timer starts (D-15). */
export const BOSS_INTRO_MS = 3000;
