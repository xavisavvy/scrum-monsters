/**
 * Regression: App's connect effect cleanup must not forget the stored lobby
 * session.
 *
 * The cleanup used to call disconnect(), which clears the reconnect token,
 * snapshot and last-lobby keys. It runs whenever React Fast Refresh re-runs
 * App's effects (an edit to App.tsx or to a module only App imports, such as
 * lib/socket/eventHandlers.ts) and whenever the root errorElement replaces
 * App. The next page load then had no token, sent a bare join_lobby, and the
 * server's same-name rule turned the host into a new "Alice (2)".
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { LobbySnapshot } from '@shared/gameEvents';
import {
  saveSession,
  LAST_LOBBY_KEY,
  LOBBY_SNAPSHOT_KEY,
  RECONNECT_TOKEN_KEY,
} from '@/lib/utils/sessionStorage';

interface FakeSocket {
  connected: boolean;
  id: string;
  handlers: Map<string, (...args: unknown[]) => void>;
  io: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
  on: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  onAny: ReturnType<typeof vi.fn>;
  offAny: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  removeAllListeners: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

const sockets: FakeSocket[] = [];

function makeFakeSocket(): FakeSocket {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const sock: FakeSocket = {
    connected: false,
    id: `fake-${sockets.length + 1}`,
    handlers,
    io: { on: vi.fn(), off: vi.fn() },
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      handlers.set(event, handler);
    }),
    off: vi.fn(),
    onAny: vi.fn(),
    offAny: vi.fn(),
    emit: vi.fn(),
    removeAllListeners: vi.fn(() => handlers.clear()),
    // Like socket.io-client, a client-side close fires 'disconnect' synchronously.
    disconnect: vi.fn(() => {
      sock.connected = false;
      handlers.get('disconnect')?.('io client disconnect');
    }),
  };
  sockets.push(sock);
  return sock;
}

vi.mock('socket.io-client', () => ({ io: vi.fn(() => makeFakeSocket()) }));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), warning: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock('@/lib/csrfToken', () => ({ fetchCsrfToken: vi.fn(async () => 'csrf') }));
vi.mock('@/lib/stores/useAuth', () => ({ useAuth: () => ({ checkAuth: vi.fn() }) }));
// The connected layout's chrome is irrelevant here; stub it so the test only
// exercises App's socket lifecycle.
vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));
vi.mock('@/components/ui/DeveloperMenu', () => ({ DeveloperMenu: () => null }));
vi.mock('@/components/auth/UserMenu', () => ({ UserMenu: () => null }));
vi.mock('@/components/ui/SettingsPopover', () => ({ SettingsPopover: () => null }));
vi.mock('@/components/ui/CheatMenu', () => ({ CheatMenu: () => null }));
vi.mock('@/components/utils/CharacterTools', () => ({ CharacterTools: () => null }));
vi.mock('@/components/utils/BossTools', () => ({ BossTools: () => null }));
vi.mock('@/components/ui/ReconnectionStatus', () => ({ ReconnectionStatus: () => null }));
vi.mock('@/components/ui/ConnectionIndicator', () => ({ ConnectionIndicator: () => null }));
vi.mock('@/components/ui/ReconnectionDialog', () => ({ ReconnectionDialog: () => null }));

const LOBBY_ID = 'ABCDEF';

const makeToken = (): string =>
  btoa(
    JSON.stringify({
      playerId: 'p1',
      lobbyId: LOBBY_ID,
      playerName: 'Alice',
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
      signature: 'sig-fake',
    }),
  );

const snapshot: LobbySnapshot = {
  lobby: { id: LOBBY_ID, name: 'Sprint 12', players: [], gamePhase: 'lobby' } as never,
  player: { id: 'p1', name: 'Alice', isHost: true } as never,
  timestamp: Date.now(),
  reconnectToken: 'unused',
};

async function renderApp() {
  const { default: App } = await import('@/App');
  const router = createMemoryRouter(
    [{ path: '/', element: <App />, children: [{ path: 'game/:lobbyId', element: null }] }],
    { initialEntries: [`/game/${LOBBY_ID}`] },
  );
  return render(<RouterProvider router={router} />);
}

describe('App socket teardown keeps the stored lobby session', () => {
  let token: string;

  beforeEach(() => {
    vi.resetModules();
    sockets.length = 0;
    localStorage.clear();
    // shouldAutoReconnect reads window.location, not the memory router.
    window.history.replaceState(null, '', `/game/${LOBBY_ID}`);
    token = makeToken();
    saveSession({ lobbyId: LOBBY_ID, lobbyName: 'Sprint 12', playerName: 'Alice', snapshot, token });
  });

  it('keeps the reconnect token when App unmounts, and the next mount rejoins with it', async () => {
    const first = await renderApp();
    expect(sockets).toHaveLength(1);

    // Fast Refresh or the root errorElement runs App's effect cleanup.
    first.unmount();

    expect(localStorage.getItem(RECONNECT_TOKEN_KEY)).toBe(token);
    expect(localStorage.getItem(LOBBY_SNAPSHOT_KEY)).not.toBeNull();
    expect(localStorage.getItem(LAST_LOBBY_KEY)).not.toBeNull();

    // App mounts again (Fast Refresh re-runs the effect; a reload re-imports
    // everything). The new socket must rejoin by token, not as a stranger.
    await renderApp();
    const next = sockets[sockets.length - 1];
    expect(next).not.toBe(sockets[0]);

    act(() => {
      next.connected = true;
      next.handlers.get('connect')!();
    });

    expect(next.emit).toHaveBeenCalledWith('reconnect_with_token', { reconnectToken: token });
  });

  it('does not schedule a stray auto-reconnect after a deliberate teardown', async () => {
    vi.useFakeTimers();
    try {
      const first = await renderApp();
      act(() => {
        sockets[0].connected = true;
        sockets[0].handlers.get('connect')!();
      });

      first.unmount();
      vi.advanceTimersByTime(60_000);

      // Only the socket App created; no timer-driven connect() after unmount.
      expect(sockets).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
