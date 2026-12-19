/**
 * The break card (Phase 57: D-12).
 *
 * The break card is a vote literal, not a separate flag, so there is exactly
 * one value to redact before reveal and to show after it (research Pattern 3;
 * no separate `wantsBreak` field). It is ignored by every estimate calculation,
 * the same way '?' is.
 */

export const BREAK_VOTE = 'break' as const;

export type BreakVote = typeof BREAK_VOTE;

/** Everything a player can put on the table. */
export type VoteValue = number | '?' | BreakVote;

export function isBreakVote(v: unknown): v is BreakVote {
  return v === BREAK_VOTE;
}

export const BREAK_VOTE_GLYPH = '☕';

export const BREAK_VOTE_LABEL = 'Need a break';
