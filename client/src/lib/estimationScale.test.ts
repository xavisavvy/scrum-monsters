import { describe, it, expect } from 'vitest';
import { isValidEstimationScore } from '@shared/gameEvents';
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
    expect(getScoringOptions(undefined)).toEqual([1, 2, 3, 5, 8, 13, 21, 34, 55]);
    expect(getScoringOptions({ throwingEnabled: false } as EstimationSettings)).toEqual([1, 2, 3, 5, 8, 13, 21, 34, 55]);
    expect(getScoringOptions({ scaleType: 'fibonacci' } as EstimationSettings)).toEqual([1, 2, 3, 5, 8, 13, 21, 34, 55]);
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
    expect(toSubmittedScore('break', tshirt)).toBe('break');
    expect(toSubmittedScore('break', customTshirt)).toBe('break');
  });

  // A lobby with no estimation settings used to get a 0..89 deck; the server
  // refused 0 and 89, so those votes and re-votes were silently dropped.
  it.each([
    ['no settings', undefined],
    ['fibonacci', { scaleType: 'fibonacci' } as EstimationSettings],
    ['doubling', doubling],
    ['tshirt', tshirt],
    ['custom tshirt', customTshirt],
  ])('every %s option is a score the server accepts', (_name, settings) => {
    const refused = getScoringOptions(settings)
      .map((option) => toSubmittedScore(option, settings))
      .filter((score) => !isValidEstimationScore(score, settings));
    expect(refused).toEqual([]);
  });
});
