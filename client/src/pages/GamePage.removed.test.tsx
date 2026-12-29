import { act, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LobbyJoin } from '@/components/game/LobbyJoin';
import { RoomJoin } from '@/components/game/RoomJoin';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { PlayerNameStorage } from '@/lib/utils/playerNameStorage';
import { rememberRejoinName } from '@/lib/utils/rejoinNameStorage';
import { saveSession } from '@/lib/utils/sessionStorage';
import GamePage from './GamePage';

// The removed player's screen (D-05, D-06) and the note for everyone (D-08),
// with the real store and a fake socket.io-client.

const server = vi.hoisted(() => {
  const sockets: any[] = [];
  const makeSocket = () => {
    const listeners = new Map<string, Set<(data?: unknown) => void>>();
    const socket = {
      connected: true,
      listeners,
      on: (event: string, fn: (data?: unknown) => void) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(fn);
      },
      off: (event: string, fn?: (data?: unknown) => void) => {
        if (fn) listeners.get(event)?.delete(fn);
        else listeners.delete(event);
      },
      emit: vi.fn(),
      removeAllListeners: () => listeners.clear(),
      disconnect: vi.fn(),
    };
    sockets.push(socket);
    return socket;
  };
  return { sockets, makeSocket };
});
const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), error: vi.fn(), warning: vi.fn() }),
);

vi.mock('socket.io-client', () => ({ io: () => server.makeSocket() }));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('@/lib/stores/useAudio', () => {
  const api = { fadeOutMenuMusic: () => {}, playButtonSelect: () => {} };
  const useAudio: any = (selector?: (s: typeof api) => unknown) => (selector ? selector(api) : api);
  useAudio.getState = () => api;
  return { useAudio };
});
vi.mock('@/lib/hooks/useLobbyTheme', () => ({ useLobbyTheme: () => {} }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => <div data-testid="tutorial" /> }));
vi.mock('@/components/game/BossIntroCard', () => ({ BossIntroCard: () => <div data-testid="boss-card" /> }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => <div data-testid="youtube" /> }));
vi.mock('@/components/game/Lobby', () => ({ Lobby: () => <div data-testid="lobby" /> }));
vi.mock('@/components/game/BattleScreen', () => ({ BattleScreen: () => <div data-testid="battle" /> }));
vi.mock('@/components/game/AvatarSelection', () => ({ AvatarSelection: () => <div data-testid="avatar" /> }));

const socket = () => server.sockets[server.sockets.length - 1];
const receive = (event: string, data?: unknown) =>
  act(async () => {
    [...(socket().listeners.get(event) ?? [])].forEach((fn: any) => fn(data));
  });
const sent = (event: string): any[] =>
  server.sockets.flatMap((s) => s.emit.mock.calls.filter((c: unknown[]) => c[0] === event).map((c: unknown[]) => c[1]));
const toasts = () =>
  [toastMock, toastMock.success, toastMock.info, toastMock.error, toastMock.warning].flatMap((f) => f.mock.calls);

const token = (playerName: string) =>
  Buffer.from(
    JSON.stringify({ playerId: 'p1', lobbyId: 'ABC123', playerName, expiresAt: Date.now() + 60_000 }),
  ).toString('base64');

const me = { id: 'p1', name: 'Sam', isHost: false, hasSelectedAvatar: true, team: 'developers' };
const lobbyIn = (gamePhase: string) => ({
  id: 'ABC123',
  name: 'Sprint',
  gamePhase,
  players: [me],
  teams: { developers: [me], qa: [], spectators: [] },
  tickets: [],
  completedTickets: [],
});

function openPage(path = '/game/abc123') {
  const router = createMemoryRouter(
    [
      { path: '/play', element: <div data-testid="menu" /> },
      { path: '/game/:lobbyId', element: <GamePage /> },
      { path: '/join', element: <LobbyJoin lobbyId="ABC123" onLobbyJoined={() => {}} /> },
      { path: '/room/:roomId', element: <RoomJoin roomId="abc123" onLobbyCreatedOrJoined={() => {}} /> },
    ],
    { initialEntries: [path] },
  );
  const view = render(<RouterProvider router={router} />);
  return { ...view, router, at: () => router.state.location.pathname };
}

const rejoinButton = () => screen.getByRole('button', { name: /^Rejoin/ });
const tap = (element: Element) => act(async () => void fireEvent.click(element));

/** Open the page of a player whose removal the store already knows about. */
function openRemoved(path?: string) {
  useWebSocket.setState({ removal: { lobbyId: 'ABC123', playerName: 'Sam (2)' } });
  return openPage(path);
}

describe('GamePage: a removed player', () => {
  beforeEach(() => {
    localStorage.clear();
    server.sockets.length = 0;
    vi.clearAllMocks();
    useGameState.getState().clearAll();
    useWebSocket.setState({ removal: null, boundLobbyId: null, lastLobbySnapshot: null });
    useWebSocket.getState().connect();
    PlayerNameStorage.saveName('Sam');
  });
  afterEach(() => {
    vi.useRealTimers();
    useWebSocket.getState().disconnect();
  });

  it('shows only the screen, whatever the case of the lobby code', async () => {
    openRemoved('/game/abc123');

    expect(screen.getByRole('heading', { level: 1, name: 'You were removed' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByText('You were offline, so the host removed you from the game.')).toBeInTheDocument();
    for (const id of ['lobby', 'tutorial', 'boss-card', 'youtube']) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
    expect(sent('join_lobby')).toEqual([]);
    expect(sent('reconnect_with_token')).toEqual([]);
  });

  it("answers the server's 'removed' with the screen and nothing else: no toast, no navigation, no join", async () => {
    saveSession({
      lobbyId: 'ABC123',
      lobbyName: 'Sprint',
      playerName: 'Sam (2)',
      snapshot: { lobby: lobbyIn('lobby'), player: me } as any,
      token: token('Sam (2)'),
    });
    const page = openPage('/game/ABC123');
    expect(sent('reconnect_with_token')).toHaveLength(1);

    // The attempt ends here, which runs the auto-join effect again.
    await receive('reconnect_response', { result: 'removed' });

    expect(screen.getByRole('heading', { name: 'You were removed' })).toBeInTheDocument();
    expect(toasts()).toEqual([]);
    expect(page.at()).toBe('/game/ABC123');

    await act(() => page.router.navigate('/game/ABC123', { replace: true }));
    page.unmount();
    openPage('/game/ABC123');

    expect(screen.getByRole('heading', { name: 'You were removed' })).toBeInTheDocument();
    expect(sent('reconnect_with_token')).toHaveLength(1);
    expect(sent('join_lobby')).toEqual([]);
  });

  it('stays quiet when the old answer arrives after another tab has rejoined', async () => {
    const save = (value: string) =>
      saveSession({
        lobbyId: 'ABC123',
        lobbyName: 'Sprint',
        playerName: 'Sam',
        snapshot: { lobby: lobbyIn('lobby'), player: me } as any,
        token: value,
      });
    save(token('Sam'));
    const page = openPage('/game/ABC123');
    const newer = token('Sam (2)');
    save(newer);

    await receive('reconnect_response', { result: 'removed' });

    expect(toasts()).toEqual([]);
    expect(page.at()).toBe('/game/ABC123');
    expect(screen.queryByText('You were removed')).not.toBeInTheDocument();
    expect(sent('reconnect_with_token')).toHaveLength(2);
    expect(sent('join_lobby')).toEqual([]);

    await receive('lobby_sync', { lobby: lobbyIn('lobby'), yourPlayer: me, reconnectToken: newer });
    expect(await screen.findByTestId('lobby')).toBeInTheDocument();
  });

  it('joins nothing after the connection drops and comes back', async () => {
    const page = openRemoved();
    // App shows "Connecting to Server..." instead of the page meanwhile.
    page.unmount();
    act(() => useWebSocket.getState().connect());
    await receive('connect');
    openPage();

    expect(screen.getByRole('heading', { name: 'You were removed' })).toBeInTheDocument();
    expect(sent('join_lobby')).toEqual([]);
    expect(sent('reconnect_with_token')).toEqual([]);
  });

  it('focuses Rejoin and describes it with the title and the text', () => {
    openRemoved();

    expect(rejoinButton()).toHaveFocus();
    expect(rejoinButton()).toHaveAccessibleDescription(
      'You were removed You were offline, so the host removed you from the game.',
    );
    expect(rejoinButton()).toHaveClass('phone-primary', 'h-12', 'w-full');
  });

  it('sends one join with the removed name and locks only Rejoin while waiting', async () => {
    const page = openRemoved();

    await tap(rejoinButton());
    await tap(rejoinButton());

    expect(sent('join_lobby')).toEqual([{ lobbyId: 'ABC123', playerName: 'Sam (2)' }]);
    expect(rejoinButton()).toHaveTextContent('Rejoining...');
    expect(rejoinButton()).toBeDisabled();
    expect(rejoinButton()).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Back to menu' })).toBeEnabled();
    await tap(screen.getByRole('button', { name: 'Back to menu' }));
    expect(page.at()).toBe('/play');
  });

  it.each([
    ['lobby', 'lobby'],
    ['battle', 'battle'],
  ])('goes back into the game in the %s phase', async (phase, testId) => {
    openRemoved();
    await tap(rejoinButton());

    await receive('lobby_joined', { lobby: lobbyIn(phase), player: me });
    await receive('lobby_sync', { lobby: lobbyIn(phase), yourPlayer: me, reconnectToken: token('Sam (2)') });

    expect(await screen.findByTestId(testId)).toBeInTheDocument();
    expect(screen.queryByText('You were removed')).not.toBeInTheDocument();
    expect(sent('join_lobby')).toHaveLength(1);
    expect(sent('reconnect_with_token')).toEqual([]);
  });

  const COULD_NOT = "Couldn't rejoin. Check your connection and try again.";
  const expectFailed = () => {
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT);
    expect(rejoinButton()).toHaveTextContent(/^Rejoin$/);
    expect(rejoinButton()).toBeEnabled();
    expect(toasts()).toEqual([]);
  };

  it('says so when there is no connection at the tap', async () => {
    openRemoved();
    socket().connected = false;

    await tap(rejoinButton());

    expectFailed();
    expect(sent('join_lobby')).toEqual([]);
  });

  it('says so when there is no answer within 10 seconds', async () => {
    vi.useFakeTimers();
    openRemoved();
    await tap(rejoinButton());

    await act(() => vi.advanceTimersByTimeAsync(9_999));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1));

    expectFailed();
  });

  it('says so on a game_error, without a toast', async () => {
    openRemoved();
    await tap(rejoinButton());

    await receive('game_error', { message: 'Too many requests', code: 'rate_limited' });

    expectFailed();
  });

  it('goes to the menu with one toast when the lobby has closed', async () => {
    const page = openRemoved();
    await tap(rejoinButton());

    await receive('game_error', { message: 'Lobby not found' });

    expect(page.at()).toBe('/play');
    expect(toasts()).toEqual([['Lobby no longer exists']]);
    expect(sent('join_lobby')).toHaveLength(1);
  });

  it('goes to the menu on Back to menu without joining on the way', async () => {
    const page = openRemoved();

    await tap(screen.getByRole('button', { name: 'Back to menu' }));

    expect(page.at()).toBe('/play');
    expect(sent('join_lobby')).toEqual([]);
    expect(sent('leave_lobby')).toEqual([]);
    expect(server.sockets).toHaveLength(1);
    expect(useWebSocket.getState().removal).not.toBeNull();
  });

  describe('Back to menu after Rejoin was pressed', () => {
    const backToMenu = () => tap(screen.getByRole('button', { name: 'Back to menu' }));
    const emitted = (s: any) => s.emit.mock.calls.map((c: unknown[]) => c[0]);
    /** The server's answer to the join, arriving on the socket that asked. */
    const answerLate = (asked: any) =>
      act(async () => {
        const answer = [
          ['lobby_joined', { lobby: lobbyIn('lobby'), player: me }],
          ['lobby_sync', { lobby: lobbyIn('lobby'), yourPlayer: me, reconnectToken: token('Sam (2)') }],
        ] as const;
        for (const [event, data] of answer) {
          [...(asked.listeners.get(event) ?? [])].forEach((fn: any) => fn(data));
        }
      });
    const expectStayedOut = () => {
      expect(useWebSocket.getState().boundLobbyId).toBeNull();
      expect(useGameState.getState().currentLobby).toBeNull();
      expect(useGameState.getState().currentPlayer).toBeNull();
      expect(useGameState.getState().isLeavingLobby).toBe(false);
      for (const key of ['reconnect-token', 'lobby-snapshot', 'last-lobby']) {
        expect(localStorage.getItem(`scrum-monsters-${key}`)).toBeNull();
      }
    };

    it('takes the join back, and the late answer changes nothing', async () => {
      vi.useFakeTimers();
      const page = openRemoved();
      const asked = socket();
      await tap(rejoinButton());

      await backToMenu();
      await answerLate(asked);

      expect(page.at()).toBe('/play');
      expect(emitted(asked)).toEqual(['join_lobby', 'leave_lobby']);
      expect(socket()).not.toBe(asked);
      expectStayedOut();
      // Closed only later: the server drops what arrives together with a close.
      expect(asked.disconnect).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(asked.disconnect).toHaveBeenCalled();
    });

    it('is gone once lobby_joined has arrived: the player is in the game', async () => {
      openRemoved();
      const asked = socket();
      await tap(rejoinButton());
      await receive('lobby_joined', { lobby: lobbyIn('lobby'), player: me });

      expect(screen.queryByRole('button', { name: 'Back to menu' })).toBeNull();
      expect(await screen.findByTestId('lobby')).toBeInTheDocument();
      expect(emitted(asked)).toEqual(['join_lobby']);
      expect(useWebSocket.getState().boundLobbyId).toBe('ABC123');
    });

    it('takes it back after the 10 seconds are over too', async () => {
      vi.useFakeTimers();
      openRemoved();
      const asked = socket();
      await tap(rejoinButton());
      await act(() => vi.advanceTimersByTimeAsync(10_000));

      await backToMenu();
      await answerLate(asked);

      expect(emitted(asked)).toEqual(['join_lobby', 'leave_lobby']);
      expectStayedOut();
    });

    it('lets a later join go through as usual', async () => {
      const page = openRemoved();
      const asked = socket();
      await tap(rejoinButton());
      await backToMenu();
      await receive('connect');

      await act(() => page.router.navigate('/join'));
      await tap(screen.getByRole('button', { name: 'Join Battle' }));
      await receive('lobby_joined', { lobby: lobbyIn('lobby'), player: me });
      await receive('lobby_sync', { lobby: lobbyIn('lobby'), yourPlayer: me, reconnectToken: token('Sam') });

      expect(await screen.findByTestId('lobby')).toBeInTheDocument();
      expect(emitted(asked)).toEqual(['join_lobby', 'leave_lobby']);
      expect(useWebSocket.getState().boundLobbyId).toBe('ABC123');
      expect(useWebSocket.getState().removal).toBeNull();
    });
  });

  describe('the note for everyone', () => {
    const openGame = () => {
      useWebSocket.setState({ boundLobbyId: 'ABC123' });
      useGameState.setState({ currentLobby: lobbyIn('lobby') as any, currentPlayer: me as any });
      return openPage('/game/ABC123');
    };

    it('names the removed player, under one id however often it arrives', async () => {
      openGame();
      const event = { playerId: 'p2', removedName: '<b>Sam</b>', seq: 1, timestamp: 1 };

      await receive('session:player_left', event);
      await receive('session:player_left', event);

      const note = [
        '<b>Sam</b> was offline and has been removed.',
        { id: 'player-removed-p2', duration: 5000 },
      ];
      expect(toastMock.info.mock.calls).toEqual([note, note]);
      expect(toasts()).toHaveLength(2);
    });

    it('says nothing when somebody just leaves', async () => {
      openGame();

      await receive('session:player_left', { playerId: 'p2', seq: 1, timestamp: 1 });

      expect(toasts()).toEqual([]);
    });

    it('is not shown to a removed player', async () => {
      openRemoved();

      await receive('session:player_left', { playerId: 'p2', removedName: 'Bob', seq: 1, timestamp: 1 });

      expect(toasts()).toEqual([]);
    });

    it('shows a refused removal of a returned player as news, not as an error', async () => {
      openGame();

      await receive('game_error', { message: 'Bea is back online.', code: 'target_online' });

      expect(toastMock.info.mock.calls).toEqual([['Bea is back online.', { id: 'game-error-target_online' }]]);
      expect(toastMock.error).not.toHaveBeenCalled();
    });

    it('takes only its own listener off when the page goes', () => {
      const other = vi.fn();
      socket().on('session:player_left', other);
      const before = socket().listeners.get('session:player_left').size;
      const page = openGame();
      expect(socket().listeners.get('session:player_left').size).toBe(before + 1);

      page.unmount();

      expect(socket().listeners.get('session:player_left').size).toBe(before);
      expect(socket().listeners.get('session:player_left').has(other)).toBe(true);
    });
  });

  describe('joining again under the in-game name', () => {
    beforeEach(() => rememberRejoinName('ABC123', 'Sam (2)'));

    const expectJoinedAsSecondSam = () => {
      expect(sent('join_lobby')).toEqual([{ lobbyId: 'ABC123', playerName: 'Sam (2)' }]);
      expect(PlayerNameStorage.loadName()).toBe('Sam');
    };

    it('by opening the link again', () => {
      openPage('/game/ABC123');
      expectJoinedAsSecondSam();
    });

    it('by the join form', async () => {
      openPage('/join');
      await tap(screen.getByRole('button', { name: 'Join Battle' }));
      expectJoinedAsSecondSam();
    });

    it("by the room's page", async () => {
      openPage('/room/abc123');
      await tap(screen.getByRole('button', { name: 'Join Existing' }));
      await tap(screen.getByRole('button', { name: 'Join Recurring Room' }));
      expectJoinedAsSecondSam();
    });
  });
});
