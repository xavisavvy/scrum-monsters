import { describe, it, expect } from 'vitest';
import {
  voteLabel,
  formatVoteSpread,
  computeNearestCard,
  describeTeamResult,
  countBreakVotes,
} from './nearestCard';
import { BREAK_VOTE } from './voteValue';
import type { EstimationSettings } from './gameEvents';

const tshirt: EstimationSettings = { scaleType: 'tshirt' };
const doubling: EstimationSettings = { scaleType: 'doubling' };
const fib: EstimationSettings = { scaleType: 'fibonacci' };

describe('voteLabel', () => {
  it('labels numbers, ? and break', () => {
    expect(voteLabel(8)).toBe('8');
    expect(voteLabel('?')).toBe('?');
    expect(voteLabel(BREAK_VOTE)).toBe('☕');
  });
  it('maps tshirt points to sizes', () => {
    expect(voteLabel(5, tshirt)).toBe('M');
    expect(voteLabel(4, tshirt)).toBe('4');
  });
  it('first size wins on duplicate custom points', () => {
    const custom: EstimationSettings = { scaleType: 'tshirt', customTshirtMapping: { XS: 1, S: 2, M: 2, L: 5, XL: 8 } };
    expect(voteLabel(2, custom)).toBe('S');
  });
});

describe('formatVoteSpread', () => {
  it('groups ascending', () => {
    expect(formatVoteSpread([5, 5, 8, 5], fib)).toBe('5 ×3, 8 ×1');
  });
  it('lists ? and break after numbers', () => {
    expect(formatVoteSpread([8, '?', BREAK_VOTE, BREAK_VOTE, 3], fib)).toBe('3 ×1, 8 ×1, ? ×1, ☕ ×2');
  });
  it('handles empty', () => {
    expect(formatVoteSpread([])).toBe('No votes');
    expect(formatVoteSpread([undefined, undefined])).toBe('No votes');
  });
  it('orders tshirt by size', () => {
    expect(formatVoteSpread([8, 3, 8], tshirt)).toBe('S ×1, L ×2');
  });
});

describe('computeNearestCard', () => {
  it('rounds the median up (D-18)', () => {
    expect(computeNearestCard([3, 5, 8, 8], fib)).toEqual({ points: 8, label: '8' });
    expect(computeNearestCard([2, 8], fib)).toEqual({ points: 5, label: '5' });
  });
  it('ignores ? and break', () => {
    expect(computeNearestCard([5, '?', BREAK_VOTE], fib)).toEqual({ points: 5, label: '5' });
    expect(computeNearestCard(['?', BREAK_VOTE], fib)).toBeUndefined();
    expect(computeNearestCard([], fib)).toBeUndefined();
  });
  it('caps at the largest card', () => {
    expect(computeNearestCard([55, 55, 89], fib)?.points).toBe(55);
  });
  it('works on doubling and defaults to fibonacci', () => {
    expect(computeNearestCard([3, 5], doubling)).toEqual({ points: 4, label: '4' });
    expect(computeNearestCard([3, 5, 8, 8], undefined)).toEqual({ points: 8, label: '8' });
  });
  it('uses the larger middle size on tshirt (D-19)', () => {
    expect(computeNearestCard([3, 5, 8, 8], tshirt)).toEqual({ label: 'L', points: 8 });
    expect(computeNearestCard([1, 13], tshirt)).toEqual({ label: 'XL', points: 13 });
    expect(computeNearestCard([3, 5, 8], tshirt)).toEqual({ label: 'M', points: 5 });
  });
  it('works on size order for non-monotonic custom mapping', () => {
    const custom: EstimationSettings = { scaleType: 'tshirt', customTshirtMapping: { XS: 1, S: 8, M: 3, L: 13, XL: 21 } };
    expect(computeNearestCard([8, 3], custom)).toEqual({ label: 'M', points: 3 });
  });
});

describe('describeTeamResult', () => {
  it('single vote is consensus (D-30)', () => {
    expect(describeTeamResult({ status: 'agreed', value: 8, votedValues: [8] }, [8], fib)).toEqual({
      kind: 'consensus',
      points: 8,
      label: '8',
    });
  });
  it('split gives nearest', () => {
    expect(describeTeamResult({ status: 'split', votedValues: [3, 5, 8] }, [3, 5, 8, 8], fib)).toEqual({
      kind: 'nearest',
      points: 8,
      label: '8',
    });
  });
  it('other statuses give none', () => {
    for (const status of ['unsure', 'skipped', 'absent'] as const) {
      expect(describeTeamResult({ status, votedValues: [] }, [], fib)).toEqual({ kind: 'none' });
    }
  });
  it('labels tshirt consensus', () => {
    expect(describeTeamResult({ status: 'agreed', value: 5, votedValues: [5] }, [5], tshirt)).toEqual({
      kind: 'consensus',
      points: 5,
      label: 'M',
    });
  });
});

describe('countBreakVotes', () => {
  it('counts break votes', () => {
    expect(countBreakVotes([BREAK_VOTE, 3, BREAK_VOTE, '?', undefined])).toBe(2);
  });
});
