import { renderHook } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useLobbyTheme } from './useLobbyTheme';

const setLobbyMusic = vi.fn();
const playLobbyMusic = vi.fn();
const stopLobbyMusic = vi.fn();

vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (selector: (s: unknown) => unknown) =>
    selector({ setLobbyMusic, playLobbyMusic, stopLobbyMusic }),
}));

const instances: Array<{ src: string; preload: string }> = [];
const OriginalAudio = globalThis.Audio;

beforeEach(() => {
  setLobbyMusic.mockClear();
  playLobbyMusic.mockClear();
  stopLobbyMusic.mockClear();
  instances.length = 0;
  globalThis.Audio = vi.fn(function (this: any, src: string) {
    this.src = src;
    this.preload = '';
    instances.push(this);
  }) as unknown as typeof Audio;
});

afterEach(() => {
  globalThis.Audio = OriginalAudio;
});

describe('useLobbyTheme', () => {
  it('starts the lobby track when active', () => {
    renderHook(() => useLobbyTheme(true));
    expect(instances).toHaveLength(1);
    expect(instances[0].src.endsWith('/sounds/lobby-theme.mp3')).toBe(true);
    expect(instances[0].preload).toBe('auto');
    expect(setLobbyMusic).toHaveBeenCalledWith(instances[0]);
    expect(playLobbyMusic).toHaveBeenCalledTimes(1);
  });

  it('stops when it turns inactive', () => {
    const { rerender } = renderHook(({ a }) => useLobbyTheme(a), { initialProps: { a: true } });
    rerender({ a: false });
    expect(stopLobbyMusic).toHaveBeenCalledTimes(1);
  });

  it('stops on unmount while active', () => {
    const { unmount } = renderHook(() => useLobbyTheme(true));
    unmount();
    expect(stopLobbyMusic).toHaveBeenCalledTimes(1);
  });

  it('does nothing while inactive', () => {
    const { unmount } = renderHook(() => useLobbyTheme(false));
    unmount();
    expect(instances).toHaveLength(0);
    expect(setLobbyMusic).not.toHaveBeenCalled();
    expect(playLobbyMusic).not.toHaveBeenCalled();
    expect(stopLobbyMusic).not.toHaveBeenCalled();
  });

  it('creates a fresh Audio each time it becomes active', () => {
    const { rerender } = renderHook(({ a }) => useLobbyTheme(a), { initialProps: { a: false } });
    rerender({ a: true });
    rerender({ a: false });
    rerender({ a: true });
    expect(instances).toHaveLength(2);
    expect(playLobbyMusic).toHaveBeenCalledTimes(2);
  });
});
