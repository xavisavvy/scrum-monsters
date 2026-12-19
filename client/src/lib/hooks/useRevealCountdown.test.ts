import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Lobby } from '@shared/gameEvents';
import { useGameState } from '../stores/useGameState';
import { useRevealCountdown } from './useRevealCountdown';

function setLobby(gamePhase: string, startedAt: number | null) {
  useGameState.setState({
    currentLobby: {
      id: 'l', hostId: 'h', players: [], teams: { developers: [], qa: [], spectators: [] },
      gamePhase, tickets: [], completedTickets: [],
      revealCountdown: startedAt === null ? undefined : { startedAt, durationMs: 3000 },
    } as unknown as Lobby,
  });
}

describe('useRevealCountdown', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(100000); });
  afterEach(() => { vi.useRealTimers(); useGameState.setState({ currentLobby: null }); });

  it('counts 3, 2, 1 then null during battle', () => {
    setLobby('battle', Date.now());
    const { result } = renderHook(() => useRevealCountdown());
    expect(result.current).toBe(3);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current).toBe(2);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current).toBe(1);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current).toBeNull();
  });

  it('is null outside the battle phase', () => {
    setLobby('discussion', Date.now());
    const { result } = renderHook(() => useRevealCountdown());
    expect(result.current).toBeNull();
  });

  it('is null when the countdown already elapsed', () => {
    setLobby('battle', Date.now() - 10000);
    const { result } = renderHook(() => useRevealCountdown());
    expect(result.current).toBeNull();
  });
});
