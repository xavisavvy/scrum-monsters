import { describe, it, expect } from 'vitest';
import { isBuffRelevantEmote, TIMED_EFFECT_DURATIONS_MS, VISUAL_ONLY_EFFECTS } from './lobbySpells';

describe('isBuffRelevantEmote', () => {
  it('is true for buff spells', () => {
    expect(isBuffRelevantEmote('haste @bob')).toBe(true);
    expect(isBuffRelevantEmote('hold person sam and fire')).toBe(true);
  });
  it('is false for visual-only, dragon and plain text', () => {
    expect(isBuffRelevantEmote('fire!')).toBe(false);
    expect(isBuffRelevantEmote('dragon')).toBe(false);
    expect(isBuffRelevantEmote('hello there')).toBe(false);
  });
  it('exposes the visual-only list and timed durations', () => {
    expect(VISUAL_ONLY_EFFECTS).toHaveLength(10);
    expect(TIMED_EFFECT_DURATIONS_MS.massacre).toBe(15000);
  });
});
