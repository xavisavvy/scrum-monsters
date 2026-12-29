import { describe, it, expect } from 'vitest';
import { MAX_PLAYER_NAME, isNumberedVersionOf, numberedName } from './playerNames';

describe('numberedName', () => {
  it('appends a space and the number in brackets', () => {
    expect(numberedName('Sam', 2)).toBe('Sam (2)');
    expect(numberedName('Sam', 12)).toBe('Sam (12)');
  });

  it('cuts the base so the whole stays within the limit', () => {
    const long = 'x'.repeat(MAX_PLAYER_NAME);
    const second = numberedName(long, 2);
    expect(MAX_PLAYER_NAME).toBe(50);
    expect(second).toHaveLength(50);
    expect(second.endsWith(' (2)')).toBe(true);
    expect(isNumberedVersionOf(second, long)).toBe(true);
  });
});

describe('isNumberedVersionOf', () => {
  it.each(['Sam (2)', 'Sam (12)'])('%s is a numbered Sam', (name) => {
    expect(isNumberedVersionOf(name, 'Sam')).toBe(true);
  });

  it.each(['Sam', 'Samuel (2)', 'Sam(2)', 'Sam (1)', 'Sam (0)', 'Sam (02)', 'Sam (2) x'])(
    '%s is not',
    (name) => expect(isNumberedVersionOf(name, 'Sam')).toBe(false),
  );
});
