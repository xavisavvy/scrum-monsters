import { describe, it, expect, beforeEach, vi } from 'vitest';

// The store's connect() calls io(); hand it a fake socket that records the
// handlers the store registers, so the real lobby_sync handler can be fired.
const handlers = new Map<string, (data: unknown) => void>();
const fakeSocket = {
  connected: true,
  id: 'fake',
  io: { on: vi.fn(), off: vi.fn() },
  on: vi.fn((event: string, handler: (data: unknown) => void) => {
    handlers.set(event, handler);
  }),
  off: vi.fn(),
  emit: vi.fn(),
  onAny: vi.fn(),
  removeAllListeners: vi.fn(),
  disconnect: vi.fn(),
};

vi.mock('socket.io-client', () => ({ io: vi.fn(() => fakeSocket) }));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), warning: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));

describe('useWebSocket lobby_sync', () => {
  beforeEach(() => {
    localStorage.clear();
    handlers.clear();
    vi.resetModules();
  });

  // Bug #7 (52-UAT.md): a player who joins from /play gets lobby_sync before
  // GamePage has registered its own listener. The global handler must set
  // currentPlayer, or the joiner never knows who they are.
  it('sets the game-state player from yourPlayer, with no GamePage mounted', async () => {
    const { useWebSocket } = await import('@/lib/stores/useWebSocket');
    const { useGameState } = await import('@/lib/stores/useGameState');
    useWebSocket.getState().connect();

    const mira = { id: 'p2', name: 'Mira', team: 'developers', isHost: false, hasSelectedAvatar: false };
    const lobby = { id: 'MKAE97', name: 'Repro host', players: [mira], gamePhase: 'lobby' };

    expect(useGameState.getState().currentPlayer).toBeNull();
    handlers.get('lobby_sync')!({ lobby, yourPlayer: mira, reconnectToken: 'tok' });

    expect(useGameState.getState().currentPlayer).toMatchObject({ id: 'p2', name: 'Mira' });
    expect(useWebSocket.getState().lastLobbySnapshot?.player.name).toBe('Mira');
  });

  // D-20: the server only knows the opt-out because every way into a lobby
  // (create, join, token reconnect) ends in lobby_sync.
  it.each([
    ['nothing is stored', null, true],
    ['an opt-out is stored', { allowThrows: false, hintDismissed: false }, false],
  ])('re-sends the throw preference when %s', async (_label, stored, allowThrows) => {
    if (stored) localStorage.setItem('scrum-monsters-throw-prefs', JSON.stringify(stored));
    fakeSocket.emit.mockClear();
    const { useWebSocket } = await import('@/lib/stores/useWebSocket');
    useWebSocket.getState().connect();

    const mira = { id: 'p2', name: 'Mira', team: 'developers', isHost: false, hasSelectedAvatar: false };
    const lobby = { id: 'MKAE97', name: 'Repro host', players: [mira], gamePhase: 'lobby' };
    handlers.get('lobby_sync')!({ lobby, yourPlayer: mira, reconnectToken: 'tok' });

    const sent = fakeSocket.emit.mock.calls.filter(([event]) => event === 'set_throw_preference');
    expect(sent).toEqual([['set_throw_preference', { allowThrows }]]);
  });
});
