import type { MasteryTier } from './classMasteryTypes';

/**
 * Throwing contract (Phase 58). Items, limits and outcomes shared by client and
 * server. Cosmetic only: throwing has no effect on the game.
 */

/** The four throwables, in the order they are offered (D-09). */
export const THROWABLE_IDS = ['tomato', 'pie', 'snowball', 'mug'] as const;
export type ThrowableId = (typeof THROWABLE_IDS)[number];

/** Display names. */
export const THROWABLE_NAMES: Record<ThrowableId, string> = {
  tomato: 'Tomato',
  pie: 'Pie',
  snowball: 'Snowball',
  mug: 'Mug',
};

/** Whether a throw landed or a class move stopped it (D-16). */
export type ThrowOutcome = 'hit' | 'blocked';

/** The session summary's most-hit title; tied players share it (D-23). */
export type ThrowTitle = { names: string[]; count: number };

/** Every tunable number. These are tuning values to revisit after a playtest. */
export const THROW_RULES = Object.freeze({
  /** D-06: per-thrower cooldown the client shows. */
  cooldownMs: 2000,
  /** D-06: slightly shorter so network jitter never eats a legitimate throw. */
  serverCooldownMs: 1800,
  /** D-07: most hits one player takes per window, across all throwers. */
  hitLimit: 5,
  /** D-07: length of the hit-limit window. */
  hitWindowMs: 10_000,
  /** D-05: throwing stays closed until the cards have flipped (at most about 1.3 s). */
  flipLockMs: 1500,
  /** D-17: tickets voted this session before class moves unlock. */
  unlockTickets: 3,
  /** D-18: chance an unlocked player blocks a throw, by mastery tier. */
  blockChance: Object.freeze({
    Novice: 0.25,
    Expert: 0.3,
    Master: 0.35,
  } satisfies Record<MasteryTier, number>),
  /** D-07: lobby-wide flood cap, throws allowed at once. */
  lobbyBurst: 16,
  /** D-07: lobby-wide flood cap, sustained throws per second. */
  lobbyPerSecond: 8,
} as const);
