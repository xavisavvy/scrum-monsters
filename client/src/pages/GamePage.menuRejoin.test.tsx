import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { PlayerNameStorage } from '@/lib/utils/playerNameStorage';
import { clearSession, loadSession, saveSession } from '@/lib/utils/sessionStorage';
import GamePage from './GamePage';
import MenuPage from './MenuPage';

// Every way into a game, with the real store: exactly one reconnect_with_token
// or join_lobby per arrival, and none for a socket that is in the lobby already.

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
      disconnect: () => {},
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
  const api = {
    fadeOutMenuMusic: () => {},
    playButtonSelect: () => {},
    switchToNextTrack: () => {},
    musicTracks: [],
    currentTrackIndex: 0,
  };
  const useAudio: any = (selector?: (s: typeof api) => unknown) => (selector ? selector(api) : api);
  useAudio.getState = () => api;
  return { useAudio };
});
vi.mock('@/lib/hooks/useLobbyTheme', () => ({ useLobbyTheme: () => {} }));
vi.mock('@/components/ui/CinematicBackground', () => ({ CinematicBackground: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/game/BossIntroCard', () => ({ BossIntroCard: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/components/game/Lobby', () => ({ Lobby: () => <div data-testid="lobby" /> }));
vi.mock('@/components/game/AvatarSelection', () => ({ AvatarSelection: () => <div data-testid="avatar" /> }));

const socket = () => server.sockets[server.sockets.length - 1];
const fire = (event: string, data?: unknown) =>
  [...(socket().listeners.get(event) ?? [])].forEach((fn: any) => fn(data));
const receive = (event: string, data?: unknown) => act(async () => fire(event, data));
const sent = (event: string): any[] =>
  server.sockets.flatMap((s) => s.emit.mock.calls.filter((c: unknown[]) => c[0] === event).map((c: unknown[]) => c[1]));
const expectSent = (reconnects: number, joins: number) => {
  expect(sent('reconnect_with_token')).toHaveLength(reconnects);
  expect(sent('join_lobby')).toHaveLength(joins);
};
const toasts = () =>
  [toastMock, toastMock.success, toastMock.info, toastMock.error, toastMock.warning].flatMap((f) => f.mock.calls);
const reconnectedToasts = () => toasts().filter((c) => c[0] === 'Reconnected!');

const token = Buffer.from(
  JSON.stringify({ playerId: 'p1', lobbyId: 'ABC123', playerName: 'Sam', expiresAt: Date.now() + 60_000 }),
).toString('base64');

const me = { id: 'p1', name: 'Sam', isHost: false, hasSelectedAvatar: true, team: 'developers' };
const lobby = {
  id: 'ABC123',
  name: 'Sprint',
  gamePhase: 'lobby',
  players: [me],
  teams: { developers: [me], qa: [], spectators: [] },
  tickets: [],
  completedTickets: [],
};
const sync = { lobby, yourPlayer: me, reconnectToken: token };

/** A session left in the browser by an earlier visit, hydrated as on a page load. */
function storeSession() {
  saveSession({
    lobbyId: 'ABC123',
    lobbyName: 'Sprint',
    playerName: 'Sam',
    snapshot: { lobby, player: me, timestamp: Date.now(), reconnectToken: token } as any,
    token,
  });
  useWebSocket.setState({ lastLobbySnapshot: loadSession().snapshot });
}

function open(path = '/play', strict = false) {
  const router = createMemoryRouter(
    [
      { path: '/', element: null },
      { path: '/play', element: <MenuPage /> },
      { path: '/game/:lobbyId', element: <GamePage /> },
    ],
    { initialEntries: [path] },
  );
  const tree = <RouterProvider router={router} />;
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  return { router, at: () => router.state.location.pathname };
}

const tap = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const menuRejoin = () => tap('🔄 Rejoin: Sprint');
const type = (placeholder: string, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });

describe('ways into a game', () => {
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
    useWebSocket.getState().disconnect();
    window.history.pushState({}, '', '/');
  });

  describe.each([
    ['', false],
    [' (StrictMode)', true],
  ])('the menu Rejoin button%s', (_label, strict) => {
    it('asks the server once on a fresh /play', async () => {
      storeSession();
      open('/play', strict);

      await menuRejoin();

      expectSent(1, 0);
      // StrictMode's second effect run finds the socket bound and may show the copy.
      if (!strict) {
        expect(screen.getByText('Connecting to Lobby...')).toBeInTheDocument();
        expect(screen.queryByTestId('lobby')).not.toBeInTheDocument();
      }
    });

    it("leads to the removed screen on 'removed', without a toast", async () => {
      storeSession();
      open('/play', strict);
      await menuRejoin();

      await receive('reconnect_response', { result: 'removed' });

      expect(screen.getByRole('heading', { name: 'You were removed' })).toBeInTheDocument();
      expect(toasts()).toEqual([]);
      expectSent(1, 0);
    });

    it("leads to the game on 'success', with one Reconnected!", async () => {
      storeSession();
      open('/play', strict);
      await menuRejoin();

      await receive('reconnect_response', { result: 'success' });
      await receive('lobby_sync', sync);

      expect(await screen.findByTestId('lobby')).toBeInTheDocument();
      expect(reconnectedToasts()).toHaveLength(1);
      expectSent(1, 0);
    });

    it('asks once when a dead lobby is still in the store and the socket is new', async () => {
      storeSession();
      useGameState.setState({ currentLobby: lobby as any, currentPlayer: me as any });
      useWebSocket.setState({ boundLobbyId: 'ABC123' });
      act(() => useWebSocket.getState().connect());
      open('/play', strict);

      await menuRejoin();

      expectSent(1, 0);
    });
  });

  it('sends no join on the way out when the session has expired', async () => {
    storeSession();
    const page = open();
    await menuRejoin();

    await receive('reconnect_response', { result: 'invalid_token' });

    expect(page.at()).toBe('/play');
    expectSent(1, 0);
  });

  describe.each([
    ['lobby_sync arrives in the same run', false],
    ['GamePage mounts before lobby_sync', true],
  ])('when %s', (_label, apart) => {
    const answer = async (first: 'lobby_created' | 'lobby_joined') => {
      const data = first === 'lobby_created' ? { lobby, inviteLink: 'x' } : { lobby, player: me };
      if (apart) {
        await receive(first, data);
        await receive('lobby_sync', sync);
      } else {
        await act(async () => {
          fire(first, data);
          fire('lobby_sync', sync);
        });
      }
    };
    const expectArrived = async () => {
      expect(await screen.findByTestId('lobby')).toBeInTheDocument();
      expect(reconnectedToasts()).toEqual([]);
    };

    // An old token for the same lobby must not be sent by a socket already in it.
    it('creating a lobby sends nothing more', async () => {
      storeSession();
      open();
      await tap('Create Battle Lobby');
      type('Enter lobby name...', 'Sprint');
      await tap('Create Battle Lobby');
      expect(sent('create_lobby')).toHaveLength(1);

      await answer('lobby_created');

      await expectArrived();
      expectSent(0, 0);
    });

    it('joining by code sends one join and nothing more', async () => {
      storeSession();
      open();
      await tap('Join Battle');
      type('Enter lobby code...', 'ABC123');
      await tap('Join Battle');

      await answer('lobby_joined');

      await expectArrived();
      expectSent(0, 1);
    });
  });

  it('a reload of the game page asks once and says Reconnected! once', async () => {
    storeSession();
    window.history.pushState({}, '', '/game/ABC123');
    await receive('connect');
    open('/game/ABC123');

    await receive('reconnect_response', { result: 'success' });
    await receive('lobby_sync', sync);

    expectSent(1, 0);
    expect(reconnectedToasts()).toHaveLength(1);
  });

  it('going back to the menu on a live socket and rejoining sends nothing', async () => {
    const page = open('/game/ABC123');
    await receive('lobby_joined', { lobby, player: me });
    await receive('lobby_sync', sync);
    server.sockets.forEach((s) => s.emit.mockClear());

    await act(() => page.router.navigate('/play'));
    await menuRejoin();

    expect(screen.getByTestId('lobby')).toBeInTheDocument();
    expectSent(0, 0);
  });

  it('after leave_lobby the same socket joins the lobby as new', async () => {
    const page = open('/game/ABC123');
    await receive('lobby_joined', { lobby, player: me });
    await receive('lobby_sync', sync);
    server.sockets.forEach((s) => s.emit.mockClear());

    // What useLeaveGame does.
    await act(async () => {
      useGameState.getState().setLeavingLobby(true);
      useWebSocket.getState().emit('leave_lobby');
      clearSession();
      useWebSocket.setState({ lastLobbySnapshot: null });
      await page.router.navigate('/', { replace: true });
    });
    await act(() => page.router.navigate('/game/ABC123'));

    expectSent(0, 1);
  });
});
