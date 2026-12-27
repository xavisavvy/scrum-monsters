import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGameState } from '@/lib/stores/useGameState';
import { useVotingTimeLeft, formatTimeLeft } from './useVotingTimeLeft';

const T = new Date('2026-01-01T12:00:00Z').getTime();

function seed({ enabled = true, phase = 'battle', startedAt = T, durationMs = 5000, isActive = true } = {}) {
  useGameState.setState({
    currentLobby: {
      id: 'l1',
      gamePhase: phase,
      timerSettings: { enabled },
      currentTimer: { startedAt, durationMs, isActive },
    } as any,
  });
}

const left = () => renderHook(() => useVotingTimeLeft()).result;

describe('useVotingTimeLeft', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T);
  });
  afterEach(() => {
    vi.useRealTimers();
    useGameState.setState({ currentLobby: null });
  });

  it('ticks down and stops at zero', () => {
    seed();
    const result = left();
    expect(result.current).toBe(5000);
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current).toBe(3000);
    act(() => vi.advanceTimersByTime(10000));
    expect(result.current).toBe(0);
  });

  it('never reads more than the full time while the start is ahead', () => {
    seed({ startedAt: T + 3000 });
    const result = left();
    expect(result.current).toBe(5000);
    act(() => vi.advanceTimersByTime(4000));
    expect(result.current).toBe(4000);
  });

  it.each([
    ['outside battle', { phase: 'discussion' }],
    ['with the timer off', { enabled: false }],
    ['with no running timer', { isActive: false }],
  ])('is null %s', (_name, opts) => {
    seed(opts);
    expect(left().current).toBeNull();
  });

  it('clears the interval on unmount', () => {
    seed();
    const { unmount } = renderHook(() => useVotingTimeLeft());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('formats minutes without a leading zero', () => {
    expect(formatTimeLeft(252000)).toBe('4:12');
    expect(formatTimeLeft(29999)).toBe('0:29');
    expect(formatTimeLeft(0)).toBe('0:00');
  });
});
