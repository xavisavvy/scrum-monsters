import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGameState } from '@/lib/stores/useGameState';
import { useCanPerform, useIsCoHost, canPerformForCurrentPlayer } from './permissions';
import type { Lobby, Player } from '@shared/gameEvents';

const lobby = (extra: Partial<Lobby> = {}) => ({ id: 'l', hostId: 'p1', players: [], ...extra }) as unknown as Lobby;
const player = (id: string, isHost = false) => ({ id, isHost }) as unknown as Player;
const initial = useGameState.getState();

afterEach(() => useGameState.setState({ currentLobby: initial.currentLobby, currentPlayer: initial.currentPlayer }));

describe('useCanPerform', () => {
  it('uses lobby.hostId, not isHost', () => {
    useGameState.setState({ currentLobby: lobby(), currentPlayer: player('p1', false) });
    expect(renderHook(() => useCanPerform('transfer_host')).result.current).toBe(true);
  });
  it('stale isHost does not grant', () => {
    useGameState.setState({ currentLobby: lobby(), currentPlayer: player('p2', true) });
    expect(renderHook(() => useCanPerform('run_round')).result.current).toBe(false);
  });
  it('reacts to a lobby-only promotion', () => {
    useGameState.setState({ currentLobby: lobby(), currentPlayer: player('p2') });
    const run = renderHook(() => useCanPerform('run_round'));
    const xfer = renderHook(() => useCanPerform('transfer_host'));
    expect(run.result.current).toBe(false);
    act(() => useGameState.setState({ currentLobby: lobby({ coHostIds: ['p2'] }) }));
    expect(run.result.current).toBe(true);
    expect(xfer.result.current).toBe(false);
  });
  it('null lobby or player is false', () => {
    useGameState.setState({ currentLobby: null, currentPlayer: player('p1') });
    expect(renderHook(() => useCanPerform('run_round')).result.current).toBe(false);
    useGameState.setState({ currentLobby: lobby(), currentPlayer: null });
    expect(renderHook(() => useCanPerform('run_round')).result.current).toBe(false);
  });
  it('non-React accessor matches', () => {
    useGameState.setState({ currentLobby: lobby({ coHostIds: ['p2'] }), currentPlayer: player('p2') });
    expect(canPerformForCurrentPlayer('run_round')).toBe(true);
    expect(canPerformForCurrentPlayer('youtube')).toBe(false);
  });
  it('useIsCoHost', () => {
    useGameState.setState({ currentLobby: lobby({ coHostIds: ['p2'] }), currentPlayer: player('p2') });
    expect(renderHook(() => useIsCoHost()).result.current).toBe(true);
    useGameState.setState({ currentPlayer: player('p1') });
    expect(renderHook(() => useIsCoHost()).result.current).toBe(false);
  });
});
