import React, { useEffect } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router';
import { useGameState } from '@/lib/stores/useGameState';
import {
  RECONNECT_TOKEN_KEY,
  LOBBY_SNAPSHOT_KEY,
  LAST_LOBBY_KEY,
} from '@/lib/utils/sessionStorage';
import { useLeaveGame, LEAVE_GAME_DESTINATION } from './useLeaveGame';

const { mockEmit, mockSetState, mockSocket } = vi.hoisted(() => ({
  mockEmit: vi.fn(),
  mockSetState: vi.fn(),
  mockSocket: { connected: true },
}));

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: Object.assign(() => ({ emit: mockEmit }), {
    setState: mockSetState,
    getState: () => ({ socket: mockSocket }),
  }),
}));

function GameRoute() {
  const { leave, leaving } = useLeaveGame();
  const currentLobby = useGameState((s) => s.currentLobby);
  // Mimics GamePage's auto-join effect, including its WR-01 leaving guard.
  useEffect(() => {
    if (useGameState.getState().isLeavingLobby) return;
    if (!currentLobby) mockEmit('join_lobby');
  }, [currentLobby]);
  return (
    <button onClick={leave} data-leaving={leaving}>
      Leave
    </button>
  );
}

function renderHarness() {
  return render(
    <MemoryRouter initialEntries={['/game/L1']}>
      <Routes>
        <Route path="/game/:lobbyId" element={<GameRoute />} />
        <Route path="/" element={<div>home</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('useLeaveGame', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    mockSetState.mockClear();
    mockSocket.connected = true;
    localStorage.setItem(RECONNECT_TOKEN_KEY, 'tok');
    localStorage.setItem(LOBBY_SNAPSHOT_KEY, '{}');
    localStorage.setItem(LAST_LOBBY_KEY, 'L1');
    useGameState.setState({
      currentLobby: { id: 'L1' } as any,
      currentPlayer: { id: 'p1', isHost: false } as any,
    });
  });

  afterEach(() => {
    localStorage.clear();
    useGameState.getState().clearAll();
  });

  it('exposes home as the destination', () => {
    expect(LEAVE_GAME_DESTINATION).toBe('/');
  });

  it('emits leave_lobby once even when called twice, and sets leaving', () => {
    renderHarness();
    const btn = screen.getByText('Leave');
    act(() => {
      fireEvent.click(btn);
      fireEvent.click(btn);
    });
    expect(mockEmit.mock.calls.filter((c) => c[0] === 'leave_lobby')).toHaveLength(1);
  });

  it('clears session storage and the in-memory snapshot', () => {
    renderHarness();
    fireEvent.click(screen.getByText('Leave'));
    expect(localStorage.getItem(RECONNECT_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(LOBBY_SNAPSHOT_KEY)).toBeNull();
    expect(localStorage.getItem(LAST_LOBBY_KEY)).toBeNull();
    expect(mockSetState).toHaveBeenCalledWith({ lastLobbySnapshot: null });
  });

  it('navigates home, flags the store as leaving, and never re-joins', () => {
    renderHarness();
    fireEvent.click(screen.getByText('Leave'));
    expect(screen.getByText('home')).toBeTruthy();
    expect(useGameState.getState().isLeavingLobby).toBe(true);
    expect(mockEmit).not.toHaveBeenCalledWith('join_lobby');
  });

  it('sets the leaving flag before emitting, so a store reset mid-leave cannot re-join', () => {
    let flagAtEmit: boolean | undefined;
    mockEmit.mockImplementation((event: string) => {
      if (event === 'leave_lobby') flagAtEmit = useGameState.getState().isLeavingLobby;
    });
    renderHarness();
    fireEvent.click(screen.getByText('Leave'));
    expect(flagAtEmit).toBe(true);
    mockEmit.mockImplementation(() => {});
  });

  it('leaves the store alone on unmount without leave()', () => {
    const { unmount } = renderHarness();
    unmount();
    expect(useGameState.getState().currentLobby).not.toBeNull();
    expect(useGameState.getState().isLeavingLobby).toBe(false);
  });

  describe('while the socket is disconnected (WR-06)', () => {
    beforeEach(() => {
      mockSocket.connected = false;
    });

    it('does not emit a leave_lobby that would be dropped', () => {
      renderHarness();
      fireEvent.click(screen.getByText('Leave'));
      expect(mockEmit).not.toHaveBeenCalledWith('leave_lobby');
    });

    it('keeps the stored session so the server grace period still applies and the player can rejoin', () => {
      renderHarness();
      fireEvent.click(screen.getByText('Leave'));
      expect(localStorage.getItem(RECONNECT_TOKEN_KEY)).toBe('tok');
      expect(localStorage.getItem(LOBBY_SNAPSHOT_KEY)).toBe('{}');
      expect(localStorage.getItem(LAST_LOBBY_KEY)).toBe('L1');
    });

    it('still navigates home, flags the leave and drops the in-memory snapshot', () => {
      renderHarness();
      fireEvent.click(screen.getByText('Leave'));
      expect(screen.getByText('home')).toBeTruthy();
      expect(useGameState.getState().isLeavingLobby).toBe(true);
      expect(mockSetState).toHaveBeenCalledWith({ lastLobbySnapshot: null });
      expect(mockEmit).not.toHaveBeenCalledWith('join_lobby');
    });
  });
});
