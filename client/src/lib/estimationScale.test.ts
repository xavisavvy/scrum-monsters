import { describe, it, expect } from 'vitest';
import { FIBONACCI_NUMBERS } from '@/lib/gameTypes';
import type { EstimationSettings } from '@/lib/gameTypes';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from './estimationScale';

const tshirt = { scaleType: 'tshirt' } as EstimationSettings;
const customTshirt = {
  scaleType: 'tshirt',
  customTshirtMapping: { XS: 1, S: 3, M: 8, L: 13, XL: 21 },
} as EstimationSettings;
const doubling = { scaleType: 'doubling' } as EstimationSettings;

describe('estimationScale', () => {
  it('getScoringOptions defaults to Fibonacci, follows the scale otherwise', () => {
    expect(getScoringOptions(undefined)).toEqual(FIBONACCI_NUMBERS);
    expect(getScoringOptions(doubling)).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256]);
    expect(getScoringOptions(tshirt)).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    expect(getScoringOptions(customTshirt)).toEqual(['XS', 'S', 'M', 'L', 'XL']);
  });

  it('getScoreDisplayText shows points for T-shirt sizes and plain numbers otherwise', () => {
    expect(getScoreDisplayText('M', tshirt)).toBe('M (5pt)');
    expect(getScoreDisplayText('M', customTshirt)).toBe('M (8pt)');
    expect(getScoreDisplayText(8, doubling)).toBe('8');
  });

  it('toSubmittedScore maps sizes to points and passes numbers and ? through', () => {
    expect(toSubmittedScore('M', tshirt)).toBe(5);
    expect(toSubmittedScore('M', customTshirt)).toBe(8);
    expect(toSubmittedScore(16, doubling)).toBe(16);
    expect(toSubmittedScore('?', tshirt)).toBe('?');
  });
});
