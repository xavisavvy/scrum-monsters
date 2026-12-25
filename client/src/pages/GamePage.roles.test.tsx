import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerNameStorage } from '@/lib/utils/playerNameStorage';
import GamePage from './GamePage';

// Plan 55.1-20: role-change toasts (D-15/D-18).
vi.mock('sonner', () => ({ toast: toastMock }));

const { mockEmit, mockReconnect, mockSocket, handlers, offCalls, listeners, toastMock } = vi.hoisted(() => {
  const handlers = new Map<string, (data: any) => void>();
  const offCalls: string[] = [];
  // Every registered listener per event, with socket.io-client's off()
  // semantics: off(event) with no handler removes ALL listeners for it.
  const listeners = new Map<string, Set<(data: any) => void>>();
  return {
    mockEmit: vi.fn(),
    mockReconnect: vi.fn(() => true),
    handlers,
    offCalls,
    listeners,
    mockSocket: {
      on: (e: string, h: (d: any) => void) => {
        handlers.set(e, h);
        if (!listeners.has(e)) listeners.set(e, new Set());
        listeners.get(e)!.add(h);
      },
      off: (e: string, h?: (d: any) => void) => {
        offCalls.push(e);
        if (h) listeners.get(e)?.delete(h);
        else listeners.delete(e);
      },
      connected: true,
    },
    toastMock: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), error: vi.fn() }),
  };
});

vi.mock('@/lib/stores/useWebSocket', () => {
  const api = {
    socket: mockSocket,
    emit: mockEmit,
    reconnectToLobby: mockReconnect,
    getReconnectToken: () => null,
    clearReconnectionState: vi.fn(),
  };
  const useWebSocket: any = (selector?: (s: typeof api) => unknown) => (selector ? selector(api) : api);
  useWebSocket.getState = () => ({ ...api, lastLobbySnapshot: null });
  useWebSocket.setState = vi.fn();
  return { useWebSocket };
});
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (selector?: (s: any) => unknown) => { const api = { fadeOutMenuMusic: vi.fn() }; return selector ? selector(api) : api; },
}));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/game/BattleScreen', () => ({ BattleScreen: () => <div data-testid="battle-screen" /> }));
vi.mock('@/components/game/Lobby', () => ({ Lobby: () => <div data-testid="lobby" /> }));
vi.mock('@/components/game/AvatarSelection', () => ({ AvatarSelection: () => <div data-testid="avatar" /> }));
vi.mock('@/components/game/endScreens/battleSlots', () => ({
  BattleTicketArt: () => null,
  BattleTicketHeadline: () => null,
  BattleVictoryArt: () => null,
  BattleVictoryHeadline: () => null,
  BattleVictorySubhead: () => null,
  BattleReport: () => null,
  BattleDefeatArt: () => null,
  BattleDefeatHeadline: () => null,
}));
vi.mock('@/components/game/endScreens/TicketCompleteScreen', () => ({ TicketCompleteScreen: () => null }));
vi.mock('@/components/game/endScreens/GameOverScreen', () => ({ GameOverScreen: () => null }));
vi.mock('@/components/game/endScreens/VictoryScreen', async () => {
  const { useLeaveGame } = await import('@/components/game/endScreens/useLeaveGame');
  return {
    VictoryScreen: () => {
      const { leave } = useLeaveGame();
      return (
        <button data-testid="victory-screen" onClick={leave}>
          Leave Game
        </button>
      );
    },
  };
});


function renderPage() {
  const router = createMemoryRouter([{ path: '/game/:lobbyId', element: <GamePage /> }], { initialEntries: ['/game/ABC123'] });
  return render(<RouterProvider router={router} />);
}

const setViewer = (isHost: boolean) =>
  useGameState.setState({
    currentLobby: { id: 'ABC123', gamePhase: 'lobby', tickets: [], completedTickets: [], players: [
      { id: 'p1', name: 'Alice', isHost }, { id: 'p2', name: 'Bob', isHost: false },
    ] } as any,
    currentPlayer: { id: 'p1', hasSelectedAvatar: true, isHost } as any,
  });

describe('GamePage role toasts', () => {
  beforeEach(() => {
    handlers.clear();
    offCalls.length = 0;
    listeners.clear();
    Object.values(toastMock).forEach((f) => (f as any).mockClear?.());
    PlayerNameStorage.saveName('Alice');
  });
  afterEach(() => {
    localStorage.clear();
    useGameState.getState().clearAll();
  });

  it('host_transferred: you vs someone else', async () => {
    setViewer(false);
    renderPage();
    await vi.waitFor(() => expect(handlers.has('host_transferred')).toBe(true));
    handlers.get('host_transferred')!({ oldHostId: 'p2', newHostId: 'p1', newHostName: 'Alice', reason: 'x' });
    expect(toastMock.success).toHaveBeenCalledWith('You are now the host', expect.objectContaining({ duration: 5000 }));
    handlers.get('host_transferred')!({ oldHostId: 'p1', newHostId: 'p2', newHostName: 'Bob', reason: 'x' });
    expect(toastMock.info).toHaveBeenCalledWith('Bob is now the host', expect.objectContaining({ duration: 5000 }));
  });

  it('co_hosts_changed: own role, host confirmation, other viewers silent', async () => {
    setViewer(false);
    renderPage();
    await vi.waitFor(() => expect(handlers.has('session:co_hosts_changed')).toBe(true));
    const fire = handlers.get('session:co_hosts_changed')!;
    fire({ coHostIds: ['p1'], changedPlayerId: 'p1', added: true });
    expect(toastMock.info).toHaveBeenCalledWith('You are now a co-host', expect.objectContaining({ duration: 5000 }));
    fire({ coHostIds: [], changedPlayerId: 'p1', added: false });
    expect(toastMock.info).toHaveBeenCalledWith('You are no longer a co-host', expect.objectContaining({ duration: 5000 }));
    toastMock.info.mockClear(); toastMock.success.mockClear();
    fire({ coHostIds: ['p2'], changedPlayerId: 'p2', added: true });
    expect(toastMock.info).not.toHaveBeenCalled();
    expect(toastMock.success).not.toHaveBeenCalled();
    act(() => setViewer(true));
    fire({ coHostIds: ['p2'], changedPlayerId: 'p2', added: true });
    expect(toastMock.success).toHaveBeenCalledWith('Bob is now a co-host', expect.objectContaining({ duration: 5000 }));
  });

  it('unmount removes the co_hosts listener', async () => {
    setViewer(false);
    const { unmount } = renderPage();
    await vi.waitFor(() => expect(handlers.has('session:co_hosts_changed')).toBe(true));
    unmount();
    expect(offCalls).toContain('session:co_hosts_changed');
    expect(offCalls).toContain('host_transferred');
  });

  // Review CR-01: the socket is owned by App and outlives GamePage. Unmounting
  // GamePage must not strip listeners other modules registered on the same
  // events (App's synced co_hosts_changed state handler, useWebSocket's
  // lobby_sync, the game_error listeners in useAbilities and friends).
  it('unmount keeps listeners that other modules registered on the same events', async () => {
    setViewer(false);
    const shared = ['session:co_hosts_changed', 'lobby_sync', 'game_error', 'host_transferred'];
    const foreign = new Map(shared.map((e) => [e, vi.fn()] as const));
    foreign.forEach((h, e) => mockSocket.on(e, h));
    const { unmount } = renderPage();
    await vi.waitFor(() => expect(listeners.get('session:co_hosts_changed')?.size).toBe(2));
    unmount();
    for (const [e, h] of foreign) {
      expect(listeners.get(e)?.has(h), `${e} listener survived`).toBe(true);
      expect(listeners.get(e)?.size, `${e} only GamePage's listener removed`).toBe(1);
    }
  });
});
