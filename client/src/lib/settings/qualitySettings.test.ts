import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  useQuality,
  QUALITY_BUDGETS,
  QUALITY_SETTINGS_KEY,
  getQualityBudget,
  loadQualitySettings,
} from './qualitySettings';

beforeEach(() => {
  localStorage.clear();
  useQuality.setState(useQuality.getInitialState(), true);
});

describe('quality store', () => {
  it('starts on auto/high/full with nothing stored', () => {
    const s = useQuality.getState();
    expect(s.choice).toBe('auto');
    expect(s.autoLevel).toBe('high');
    expect(s.effectiveLevel).toBe('high');
    expect(s.animations).toBe('full');
    expect(s.animationsOverride).toBeNull();
  });

  it('setChoice(low) reduces animations and persists', () => {
    useQuality.getState().setChoice('low');
    const s = useQuality.getState();
    expect(s.effectiveLevel).toBe('low');
    expect(s.animations).toBe('reduced');
    expect(JSON.parse(localStorage.getItem(QUALITY_SETTINGS_KEY)!)).toEqual({
      choice: 'low',
      animationsOverride: null,
    });
  });

  it('a manual animations pick survives later choice changes', () => {
    const st = useQuality.getState();
    st.setChoice('low');
    useQuality.getState().setAnimations('full');
    expect(useQuality.getState().animations).toBe('full');
    useQuality.getState().setChoice('medium');
    useQuality.getState().setChoice('low');
    expect(useQuality.getState().animations).toBe('full');
  });

  it('applyAutoGuess affects effective level only while auto', () => {
    useQuality.getState().applyAutoGuess('low');
    expect(useQuality.getState().effectiveLevel).toBe('low');
    expect(useQuality.getState().animations).toBe('reduced');
    expect(useQuality.getState().autoGuessApplied).toBe(true);

    useQuality.getState().setChoice('medium');
    useQuality.getState().applyAutoGuess('high');
    expect(useQuality.getState().autoLevel).toBe('high');
    expect(useQuality.getState().effectiveLevel).toBe('medium');
  });

  it('stepDownAuto steps down one notch and never raises', () => {
    expect(useQuality.getState().stepDownAuto()).toBe('medium');
    expect(useQuality.getState().stepDownAuto()).toBe('low');
    expect(useQuality.getState().stepDownAuto()).toBeNull();
    expect(useQuality.getState().effectiveLevel).toBe('low');
    useQuality.getState().setChoice('high');
    expect(useQuality.getState().stepDownAuto()).toBeNull();
    expect(useQuality.getState().effectiveLevel).toBe('high');
  });

  it('forceLowReduced persists low + reduced', () => {
    useQuality.getState().forceLowReduced();
    const s = useQuality.getState();
    expect(s.choice).toBe('low');
    expect(s.animations).toBe('reduced');
    expect(JSON.parse(localStorage.getItem(QUALITY_SETTINGS_KEY)!)).toEqual({
      choice: 'low',
      animationsOverride: 'reduced',
    });
  });

  it('loadQualitySettings tolerates corrupt or unknown values', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(QUALITY_SETTINGS_KEY, '{nope');
    expect(loadQualitySettings()).toEqual({ choice: 'auto', animationsOverride: null });
    localStorage.setItem(
      QUALITY_SETTINGS_KEY,
      JSON.stringify({ choice: 'ultra', animationsOverride: 'wild' }),
    );
    expect(loadQualitySettings()).toEqual({ choice: 'auto', animationsOverride: null });
    localStorage.setItem(
      QUALITY_SETTINGS_KEY,
      JSON.stringify({ choice: 'medium', animationsOverride: 'reduced' }),
    );
    expect(loadQualitySettings()).toEqual({ choice: 'medium', animationsOverride: 'reduced' });
    warn.mockRestore();
  });

  it('setChoice does not throw when storage throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => useQuality.getState().setChoice('low')).not.toThrow();
    expect(useQuality.getState().effectiveLevel).toBe('low');
    spy.mockRestore();
    warn.mockRestore();
  });

  it('getQualityBudget follows the effective level', () => {
    useQuality.getState().setChoice('medium');
    expect(getQualityBudget()).toBe(QUALITY_BUDGETS.medium);
  });
});

describe('throw caps per level', () => {
  it.each([
    ['low', 4, 8, 2],
    ['medium', 8, 16, 3],
    ['high', 12, 24, 3],
  ] as const)('%s: %i in flight, %i splats, %i per avatar', (level, flights, splats, perAvatar) => {
    expect(QUALITY_BUDGETS[level]).toMatchObject({
      maxThrowsInFlight: flights,
      maxSplats: splats,
      maxSplatsPerAvatar: perAvatar,
    });
  });
});
