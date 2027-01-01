import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { useBossEffect } from './useBossEffectSeconds';

const exposed = (ms: number, durationMs = 8000) => ({
  effectType: 'exposed' as const,
  value: 25,
  durationMs,
  startedAt: Date.now() - (durationMs - ms),
  expiresAt: Date.now() + ms,
});

const apply = (ms: number) =>
  act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [exposed(ms)] } }));
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const boss = (defeated: boolean) =>
  act(() => useGameState.setState({ currentLobby: { id: 'L1', boss: { defeated } } as any }));

beforeEach(() => {
  vi.useFakeTimers();
  useGameState.setState({ activeEffects: {}, currentLobby: null });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useBossEffect', () => {
  it('has no timer and returns null without the effect', () => {
    const { result } = renderHook(() => useBossEffect('exposed'));
    expect(result.current).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('counts down, then returns null and stops ticking', () => {
    const { result } = renderHook(() => useBossEffect('exposed'));
    apply(8000);
    expect(result.current).toEqual({ secondsLeft: 8, durationMs: 8000, value: 25 });
    expect(vi.getTimerCount()).toBe(1);
    pass(2000);
    expect(result.current?.secondsLeft).toBe(6);
    pass(6000);
    expect(result.current).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores another effect type', () => {
    const { result } = renderHook(() => useBossEffect('attack_slow'));
    apply(8000);
    expect(result.current).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns null and does not tick once the boss is defeated', () => {
    const { result } = renderHook(() => useBossEffect('exposed'));
    boss(false);
    apply(8000);
    expect(result.current).not.toBeNull();
    boss(true);
    expect(result.current).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('restarts the count on a recast', () => {
    const { result } = renderHook(() => useBossEffect('exposed'));
    apply(8000);
    pass(5000);
    expect(result.current?.secondsLeft).toBe(3);
    apply(8000);
    expect(result.current?.secondsLeft).toBe(8);
    pass(1000);
    expect(result.current?.secondsLeft).toBe(7);
  });

  it('clears its timer on unmount', () => {
    const { unmount } = renderHook(() => useBossEffect('exposed'));
    apply(8000);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
