// Helpers for the discussion-phase results lists: sorting votes so the
// people who need to negotiate stand out (#14), and tallying how many
// players picked each size (#15).
//
// Kept team-agnostic on purpose: they take any list of votes, so custom
// roles (#287) can reuse them per role.

import type { VoteValue } from '@shared/voteValue';

export type Vote = VoteValue;

/** Orders votes low to high, with '?' then 'break' (non-numbers) after every number. */
export function compareVotes(a: Vote, b: Vote): number {
  if (a === b) return 0;
  if (typeof a !== 'number' || typeof b !== 'number') {
    if (typeof a === 'number') return -1;
    if (typeof b === 'number') return 1;
    return a === '?' ? -1 : 1;
  }
  return a - b;
}

/**
 * Returns a copy of `items` sorted by vote, lowest first, '?' last.
 * The sort is stable, so players with the same vote keep their order.
 */
export function sortByVote<T>(items: readonly T[], getVote: (item: T) => Vote): T[] {
  return [...items].sort((a, b) => compareVotes(getVote(a), getVote(b)));
}

export interface VoteCount {
  value: Vote;
  count: number;
}

/** Counts how many times each vote occurs, ordered like `compareVotes`. */
export function countVotes(votes: readonly Vote[]): VoteCount[] {
  const counts = new Map<Vote, number>();
  for (const vote of votes) counts.set(vote, (counts.get(vote) ?? 0) + 1);
  return Array.from(counts, ([value, count]) => ({ value, count })).sort((a, b) =>
    compareVotes(a.value, b.value),
  );
}
