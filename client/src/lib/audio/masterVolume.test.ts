import { describe, it, expect } from 'vitest';
import {
  scaled,
  toYoutubeVolume,
  loadAudioSettings,
  saveAudioSettings,
  clampVolume,
  MASTER_VOLUME_STORAGE_KEY,
} from './masterVolume';

function fakeStorage(initial?: string): typeof localStorage {
  let v = initial ?? null;
  return {
    getItem: () => v,
    setItem: (_k: string, val: string) => {
      v = val;
    },
  } as unknown as typeof localStorage;
}

describe('masterVolume helpers', () => {
  it('scales and clamps', () => {
    expect(scaled(0.4, 0.75)).toBeCloseTo(0.3);
    expect(scaled(0.6, 0)).toBe(0);
    expect(scaled(0.7, 2)).toBeCloseTo(0.7);
    expect(clampVolume(NaN)).toBe(0.75);
  });
  it('maps to YouTube volume', () => {
    expect(toYoutubeVolume(0.75)).toBe(75);
    expect(toYoutubeVolume(-1)).toBe(0);
  });
  it('loads defaults and migrates the old mute flag', () => {
    expect(loadAudioSettings(fakeStorage())).toEqual({ masterVolume: 0.75 });
    expect(
      loadAudioSettings(fakeStorage(JSON.stringify({ isMuted: true, ['isBossMusic' + 'Muted']: true }))),
    ).toEqual({ masterVolume: 0 });
    expect(loadAudioSettings(fakeStorage(JSON.stringify({ isMuted: false })))).toEqual({
      masterVolume: 0.75,
    });
    expect(
      loadAudioSettings(fakeStorage(JSON.stringify({ masterVolume: 0.4, isMuted: true }))),
    ).toEqual({ masterVolume: 0.4 });
  });
  it('falls back on malformed data and throwing storage', () => {
    expect(loadAudioSettings(fakeStorage('{nope'))).toEqual({ masterVolume: 0.75 });
    expect(loadAudioSettings(fakeStorage(JSON.stringify({ masterVolume: 'x' })))).toEqual({
      masterVolume: 0.75,
    });
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as typeof localStorage;
    expect(loadAudioSettings(throwing)).toEqual({ masterVolume: 0.75 });
    expect(() => saveAudioSettings({ masterVolume: 0.5 }, throwing)).not.toThrow();
  });
  it('saves masterVolume only', () => {
    const s = fakeStorage();
    saveAudioSettings({ masterVolume: 0.3 }, s);
    const parsed = JSON.parse(s.getItem(MASTER_VOLUME_STORAGE_KEY)!);
    expect(parsed).toEqual({ masterVolume: 0.3 });
  });
});
