import { describe, expect, it } from 'vitest';
import { compareVotes, countVotes, sortByVote, type Vote } from './voteSummary';

describe('compareVotes', () => {
  it('orders numbers ascending and puts ? last', () => {
    const votes: Vote[] = ['?', 13, 1, 5, '?', 3];
    expect([...votes].sort(compareVotes)).toEqual([1, 3, 5, 13, '?', '?']);
  });
});

describe('sortByVote', () => {
  const players = [
    { name: 'Ann', score: 8 as Vote },
    { name: 'Bob', score: '?' as Vote },
    { name: 'Cy', score: 2 as Vote },
    { name: 'Di', score: 8 as Vote },
    { name: 'Ed', score: 21 as Vote },
  ];

  it('sorts players by vote, lowest first, ? last', () => {
    expect(sortByVote(players, (p) => p.score).map((p) => p.name)).toEqual([
      'Cy',
      'Ann',
      'Di',
      'Ed',
      'Bob',
    ]);
  });

  it('keeps the original order for equal votes', () => {
    const sorted = sortByVote(players, (p) => p.score);
    expect(sorted.filter((p) => p.score === 8).map((p) => p.name)).toEqual(['Ann', 'Di']);
  });

  it('does not mutate the input', () => {
    const before = players.map((p) => p.name);
    sortByVote(players, (p) => p.score);
    expect(players.map((p) => p.name)).toEqual(before);
  });
});

describe('countVotes', () => {
  it('tallies each size, ordered by size with ? last', () => {
    expect(countVotes([5, '?', 8, 5, 3, 5, 8])).toEqual([
      { value: 3, count: 1 },
      { value: 5, count: 3 },
      { value: 8, count: 2 },
      { value: '?', count: 1 },
    ]);
  });

  it('returns an empty list when nobody has voted', () => {
    expect(countVotes([])).toEqual([]);
  });
});
