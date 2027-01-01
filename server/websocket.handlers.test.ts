/**
 * Handler unit tests (MAINT-03b/c/d)
 *
 * Uses makeMockSocket to exercise handleCreateLobby, handleDisconnect, and
 * handleReconnectWithToken without a live Socket.IO server.
 *
 * Test isolation approach for reconnect_with_token (Pitfall 4):
 *   - The success path calls getClientEventEmitter().sendFullState(...) which
 *     throws if the ClientEventEmitter singleton is not initialized.
 *   - We vi.mock the domains/index module to stub getClientEventEmitter so the
 *     test never touches the real singleton.
 *   - gameState.syncPlayerToLobby is vi.spyOn'd to assert it is called with
 *     the reconnected player's details without leaving lobby state behind.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeMockSocket } from './test/makeMockSocket';
import { handleCreateLobby, handleDisconnect, handleReconnectWithToken, handleReviveStart, handleStartBattle, handleSubmitScore, handleProceedNextLevel, handleForceReveal, type HandlerDeps, type EstimationHandlerDeps } from './websocket.handlers';
import type { Lobby } from '../shared/gameEvents';
import { RevivalNotAllowedError, CombatError } from './errors/CombatErrors';
import { createCombatRejectionNotifier } from './combatRejection';

// ---------------------------------------------------------------------------
// Mock getClientEventEmitter from domains/index so reconnect tests don't throw
// ---------------------------------------------------------------------------
vi.mock('./domains/index.js', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return {
    ...actual,
    getClientEventEmitter: vi.fn(() => ({
      sendFullState: vi.fn(),
      getCurrentSeq: vi.fn(() => 1),
    })),
  };
});

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function makeMockDeps(overrides: Partial<HandlerDeps> = {}): HandlerDeps {
  return {
    gameState: {
      syncPlayerToLobby: vi.fn(),
    } as unknown as HandlerDeps['gameState'],
    io: {
      to: vi.fn().mockReturnValue({ emit: vi.fn() }),
      // updateWebsocketMetrics iterates io.sockets.sockets — provide an empty map;
      // handleDisconnect reads lobby rooms from io.sockets.adapter.rooms
      sockets: {
        sockets: new Map(),
        adapter: { rooms: new Map() },
      },
    } as unknown as HandlerDeps['io'],
    sessionManager: {
      createLobby: vi.fn(),
      generateReconnectToken: vi.fn(() => 'mock-token'),
      getLobby: vi.fn(() => null),
      attemptPlayerReconnect: vi.fn(),
      handlePlayerDisconnect: vi.fn(() => null),
      removePlayer: vi.fn(),
    } as unknown as HandlerDeps['sessionManager'],
    progressionManager: {
      loadPlayerXP: vi.fn(),
      getPlayerXP: vi.fn(() => 0),
      getPlayerLevel: vi.fn(() => 1),
    } as unknown as HandlerDeps['progressionManager'],
    classMasteryManager: {
      loadAllClassMastery: vi.fn(),
      getAllMasteryData: vi.fn(() => ({})),
    } as unknown as HandlerDeps['classMasteryManager'],
    registerPlayerUserId: vi.fn(),
    itemManager: { getInventory: vi.fn(() => new Map()) },
    abilityManager: { getActiveCooldowns: vi.fn(() => []) },
    activeConnections: { value: 5 },
    disconnectReasons: new Map(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// create_lobby handler tests (MAINT-03b)
// ---------------------------------------------------------------------------

describe('handleCreateLobby', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emits lobby_created and joins the lobby room', async () => {
    const { socket, emitted, joinedRooms } = makeMockSocket();
    const fakeLobbyId = 'LOBBY1';
    const fakeHostId = 'host-player-id';
    const fakeLobby = {
      id: fakeLobbyId,
      hostId: fakeHostId,
      players: [{ id: fakeHostId, name: 'Alice' }],
    };
    const deps = makeMockDeps();
    vi.mocked(deps.sessionManager.createLobby).mockReturnValue(fakeLobby as ReturnType<typeof deps.sessionManager.createLobby>);

    await handleCreateLobby(socket as unknown as Parameters<typeof handleCreateLobby>[0], {
      lobbyName: 'Sprint 42',
      hostName: 'Alice',
    }, deps);

    // socket.join called with lobby ID
    expect(joinedRooms).toContain(fakeLobbyId);

    // lobby_created emitted
    const lobbyCreated = emitted.find(e => e.event === 'lobby_created');
    expect(lobbyCreated).toBeDefined();
    expect((lobbyCreated!.data as { lobby: typeof fakeLobby }).lobby.id).toBe(fakeLobbyId);

    // lobby_sync emitted
    const lobbySync = emitted.find(e => e.event === 'lobby_sync');
    expect(lobbySync).toBeDefined();
  });

  it.each([['X7K2M9', false, '/join/X7K2M9'], ['SPRINT', true, '/room/sprint']])(
    'invites people to %s (recurring: %s) through %s',
    async (id, isRecurringRoom, path) => {
      const { socket, emitted } = makeMockSocket();
      const deps = makeMockDeps();
      vi.mocked(deps.sessionManager.createLobby).mockReturnValue(
        { id, isRecurringRoom, hostId: 'host', players: [{ id: 'host', name: 'Ann' }] } as ReturnType<typeof deps.sessionManager.createLobby>,
      );

      await handleCreateLobby(socket as unknown as Parameters<typeof handleCreateLobby>[0], {
        lobbyName: 'Standup',
        hostName: 'Ann',
      }, deps);

      const created = emitted.find(e => e.event === 'lobby_created')!.data as { inviteLink: string };
      expect(new URL(created.inviteLink).pathname).toBe(path);
    },
  );

  it('sets socket.data.playerId and socket.data.lobbyId', async () => {
    const { socket } = makeMockSocket();
    const fakeLobbyId = 'LOBBY2';
    const fakeHostId = 'host-id-2';
    const fakeLobby = {
      id: fakeLobbyId,
      hostId: fakeHostId,
      players: [{ id: fakeHostId, name: 'Bob' }],
    };
    const deps = makeMockDeps();
    vi.mocked(deps.sessionManager.createLobby).mockReturnValue(fakeLobby as ReturnType<typeof deps.sessionManager.createLobby>);

    await handleCreateLobby(socket as unknown as Parameters<typeof handleCreateLobby>[0], {
      lobbyName: 'My Lobby',
      hostName: 'Bob',
    }, deps);

    expect(socket.data.playerId).toBe(fakeHostId);
    expect(socket.data.lobbyId).toBe(fakeLobbyId);
  });

  it('calls gameState.syncPlayerToLobby with hostId and lobby', async () => {
    const { socket } = makeMockSocket();
    const fakeLobbyId = 'LOBBY3';
    const fakeHostId = 'host-id-3';
    const fakeLobby = {
      id: fakeLobbyId,
      hostId: fakeHostId,
      players: [{ id: fakeHostId, name: 'Carol' }],
    };
    const deps = makeMockDeps();
    vi.mocked(deps.sessionManager.createLobby).mockReturnValue(fakeLobby as ReturnType<typeof deps.sessionManager.createLobby>);

    await handleCreateLobby(socket as unknown as Parameters<typeof handleCreateLobby>[0], {
      lobbyName: 'Test',
      hostName: 'Carol',
    }, deps);

    expect(deps.gameState.syncPlayerToLobby).toHaveBeenCalledWith(fakeHostId, fakeLobby);
  });

  it('creates a Simple lobby when initialSettings.gameMode is simple', async () => {
    const { socket, emitted } = makeMockSocket();
    const fakeLobby = {
      id: 'LOBBY4',
      hostId: 'host-id-4',
      gameMode: 'simple',
      players: [{ id: 'host-id-4', name: 'Eve' }],
    };
    const deps = makeMockDeps();
    vi.mocked(deps.sessionManager.createLobby).mockReturnValue(fakeLobby as unknown as ReturnType<typeof deps.sessionManager.createLobby>);

    await handleCreateLobby(socket as unknown as Parameters<typeof handleCreateLobby>[0], {
      lobbyName: 'Simple',
      hostName: 'Eve',
      initialSettings: { gameMode: 'simple' },
    }, deps);

    expect(deps.sessionManager.createLobby).toHaveBeenCalledWith('Eve', 'Simple', { gameMode: 'simple' });
    const created = emitted.find(e => e.event === 'lobby_created');
    expect((created!.data as { lobby: { gameMode: string } }).lobby.gameMode).toBe('simple');
  });

  it('creates a Battle lobby when no initialSettings are sent', async () => {
    const { socket } = makeMockSocket();
    const fakeLobby = {
      id: 'LOBBY5',
      hostId: 'host-id-5',
      gameMode: 'battle',
      players: [{ id: 'host-id-5', name: 'Fay' }],
    };
    const deps = makeMockDeps();
    vi.mocked(deps.sessionManager.createLobby).mockReturnValue(fakeLobby as unknown as ReturnType<typeof deps.sessionManager.createLobby>);

    await handleCreateLobby(socket as unknown as Parameters<typeof handleCreateLobby>[0], {
      lobbyName: 'Default',
      hostName: 'Fay',
    }, deps);

    expect(deps.sessionManager.createLobby).toHaveBeenCalledWith('Fay', 'Default', undefined);
  });

  it('emits game_error when sessionManager.createLobby throws', async () => {
    const { socket, emitted } = makeMockSocket();
    const deps = makeMockDeps();
    vi.mocked(deps.sessionManager.createLobby).mockImplementation(() => {
      throw new Error('Lobby creation failed');
    });

    await handleCreateLobby(socket as unknown as Parameters<typeof handleCreateLobby>[0], {
      lobbyName: 'Bad Lobby',
      hostName: 'Dave',
    }, deps);

    const errorEmit = emitted.find(e => e.event === 'game_error');
    expect(errorEmit).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// handleDisconnect handler tests (MAINT-03c)
// ---------------------------------------------------------------------------

describe('handleDisconnect', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('decrements activeConnections.value', () => {
    const { socket } = makeMockSocket();
    socket.data.playerId = undefined; // no player — simplest path
    const deps = makeMockDeps();
    deps.activeConnections.value = 3;

    handleDisconnect(socket as unknown as Parameters<typeof handleDisconnect>[0], 'transport close', deps);

    expect(deps.activeConnections.value).toBe(2);
  });

  it('emits host_transferred to the lobby room when hostTransfer is returned', () => {
    const { socket } = makeMockSocket();
    const lobbyId = 'LOBBY-DISCONNECT';
    const playerId = 'host-player';
    socket.data.playerId = playerId;
    socket.data.lobbyId = lobbyId;

    const hostTransfer = {
      oldHostId: playerId,
      newHostId: 'new-host-id',
      newHostName: 'New Host',
    };
    const disconnectResult = {
      disconnectedPlayer: {
        playerName: 'OldHost',
        graceExpiresAt: Date.now() + 600000,
      },
      hostTransfer,
    };

    // Mock io.to() return
    const emitMock = vi.fn();
    const deps = makeMockDeps({
      io: {
        to: vi.fn().mockReturnValue({ emit: emitMock }),
        sockets: { sockets: new Map(), adapter: { rooms: new Map() } },
      } as unknown as HandlerDeps['io'],
      sessionManager: {
        getLobby: vi.fn().mockReturnValue({ id: lobbyId, hostId: playerId }),
        handlePlayerDisconnect: vi.fn().mockReturnValue(disconnectResult),
        removePlayer: vi.fn(),
      } as unknown as HandlerDeps['sessionManager'],
    });

    handleDisconnect(socket as unknown as Parameters<typeof handleDisconnect>[0], 'transport close', deps);

    expect(deps.io.to).toHaveBeenCalledWith(lobbyId);
    expect(emitMock).toHaveBeenCalledWith('host_transferred', expect.objectContaining({
      oldHostId: playerId,
      newHostId: 'new-host-id',
      newHostName: 'New Host',
    }));
  });

  it('calls sessionManager.removePlayer as fallback when handlePlayerDisconnect returns null', () => {
    const { socket } = makeMockSocket();
    const playerId = 'player-no-reconnect';
    socket.data.playerId = playerId;
    socket.data.lobbyId = 'some-lobby';

    const deps = makeMockDeps({
      sessionManager: {
        getLobby: vi.fn().mockReturnValue(null),
        handlePlayerDisconnect: vi.fn().mockReturnValue(null),
        removePlayer: vi.fn().mockReturnValue(null),
      } as unknown as HandlerDeps['sessionManager'],
    });

    handleDisconnect(socket as unknown as Parameters<typeof handleDisconnect>[0], 'io server disconnect', deps);

    expect(deps.sessionManager.removePlayer).toHaveBeenCalledWith(playerId);
  });

  // UAT bug #10 follow-on: the server can notice a dead socket only after its
  // client is back on a new one. That late close must not start the grace
  // period, or the player is evicted (and loses host) while playing.
  describe('when the player is back on another socket', () => {
    function depsWithRoom(lobbyId: string, others: Array<{ id: string; playerId: string }>) {
      const sockets = new Map(others.map((o) => [o.id, { data: { playerId: o.playerId } }]));
      const rooms = new Map([[lobbyId, new Set(['mock-socket-id', ...others.map((o) => o.id)])]]);
      return makeMockDeps({
        io: {
          to: vi.fn().mockReturnValue({ emit: vi.fn() }),
          sockets: { sockets, adapter: { rooms } },
        } as unknown as HandlerDeps['io'],
        sessionManager: {
          getLobby: vi.fn().mockReturnValue({ id: lobbyId, hostId: 'mira' }),
          handlePlayerDisconnect: vi.fn().mockReturnValue(null),
          removePlayer: vi.fn(),
        } as unknown as HandlerDeps['sessionManager'],
      });
    }

    it('ignores the old socket closing', () => {
      const { socket } = makeMockSocket();
      socket.data.playerId = 'mira';
      socket.data.lobbyId = 'LOBBY';
      const deps = depsWithRoom('LOBBY', [{ id: 'new-socket', playerId: 'mira' }]);

      handleDisconnect(socket as unknown as Parameters<typeof handleDisconnect>[0], 'ping timeout', deps);

      expect(deps.sessionManager.handlePlayerDisconnect).not.toHaveBeenCalled();
      expect(deps.sessionManager.removePlayer).not.toHaveBeenCalled();
    });

    it('still starts the grace period when other players, not this one, are connected', () => {
      const { socket } = makeMockSocket();
      socket.data.playerId = 'mira';
      socket.data.lobbyId = 'LOBBY';
      const deps = depsWithRoom('LOBBY', [{ id: 'preston-socket', playerId: 'preston' }]);

      handleDisconnect(socket as unknown as Parameters<typeof handleDisconnect>[0], 'transport close', deps);

      expect(deps.sessionManager.handlePlayerDisconnect).toHaveBeenCalledWith('mira');
    });
  });
});

// ---------------------------------------------------------------------------
// handleReconnectWithToken handler tests (MAINT-03d)
// ---------------------------------------------------------------------------

describe('handleReconnectWithToken', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emits reconnect_response with failure when token is invalid', async () => {
    const { socket, emitted } = makeMockSocket();
    const failResponse = { result: 'failed' as const, message: 'Token expired' };
    const deps = makeMockDeps({
      sessionManager: {
        attemptPlayerReconnect: vi.fn().mockReturnValue(failResponse),
        getLobby: vi.fn(),
        handlePlayerDisconnect: vi.fn(),
        removePlayer: vi.fn(),
        generateReconnectToken: vi.fn(),
        createLobby: vi.fn(),
      } as unknown as HandlerDeps['sessionManager'],
    });

    await handleReconnectWithToken(socket as unknown as Parameters<typeof handleReconnectWithToken>[0], {
      reconnectToken: 'expired-token',
    }, deps);

    const response = emitted.find(e => e.event === 'reconnect_response');
    expect(response).toBeDefined();
    expect((response!.data as typeof failResponse).result).toBe('failed');
  });

  it('calls gameState.syncPlayerToLobby and joins the lobby room on success', async () => {
    const { socket, emitted, joinedRooms } = makeMockSocket();
    const playerId = 'reconnect-player';
    const lobbyId = 'LOBBY-RECONNECT';
    const fakeLobby = { id: lobbyId, hostId: 'some-host' };
    const successResponse = {
      result: 'success' as const,
      lobbySync: {
        lobby: fakeLobby,
        yourPlayer: { id: playerId, name: 'Alice' },
        reconnectToken: 'new-token',
        pendingActions: {},
        stateChanges: {},
      },
    };
    const deps = makeMockDeps({
      sessionManager: {
        attemptPlayerReconnect: vi.fn().mockReturnValue(successResponse),
        getLobby: vi.fn(),
        handlePlayerDisconnect: vi.fn(),
        removePlayer: vi.fn(),
        generateReconnectToken: vi.fn(),
        createLobby: vi.fn(),
      } as unknown as HandlerDeps['sessionManager'],
    });

    await handleReconnectWithToken(socket as unknown as Parameters<typeof handleReconnectWithToken>[0], {
      reconnectToken: 'valid-token',
    }, deps);

    // gameState.syncPlayerToLobby called with reconnected player
    expect(deps.gameState.syncPlayerToLobby).toHaveBeenCalledWith(playerId, fakeLobby);

    // socket joined the lobby room
    expect(joinedRooms).toContain(lobbyId);

    // reconnect_response emitted
    const response = emitted.find(e => e.event === 'reconnect_response');
    expect(response).toBeDefined();
    expect((response!.data as { result: string }).result).toBe('success');
  });

  it.each([
    ['battle', [{ playerId: 'p-1', counts: { bomb: 2 } }]],
    ['simple', []],
  ])('in a %s lobby sends the item counts of the session player (Phase 60)', async (gameMode, expected) => {
    const { socket, emitted } = makeMockSocket();
    const getInventory = vi.fn(() => new Map([['bomb', 2]]));
    const deps = makeMockDeps({
      itemManager: { getInventory } as unknown as HandlerDeps['itemManager'],
      sessionManager: {
        attemptPlayerReconnect: vi.fn().mockReturnValue({
          result: 'success',
          lobbySync: {
            lobby: { id: 'L-9', hostId: 'h', gameMode },
            yourPlayer: { id: 'p-1', name: 'Alice' },
          },
        }),
      } as unknown as HandlerDeps['sessionManager'],
    });

    await handleReconnectWithToken(
      socket as unknown as Parameters<typeof handleReconnectWithToken>[0],
      { reconnectToken: 't', playerId: 'someone-else' } as { reconnectToken: string },
      deps,
    );

    expect(emitted.filter(e => e.event === 'item:inventory').map(e => e.data)).toEqual(expected);
  });

  it('emits reconnect_response server_error when an exception occurs', async () => {
    const { socket, emitted } = makeMockSocket();
    const deps = makeMockDeps({
      sessionManager: {
        attemptPlayerReconnect: vi.fn().mockImplementation(() => {
          throw new Error('DB error');
        }),
        getLobby: vi.fn(),
        handlePlayerDisconnect: vi.fn(),
        removePlayer: vi.fn(),
        generateReconnectToken: vi.fn(),
        createLobby: vi.fn(),
      } as unknown as HandlerDeps['sessionManager'],
    });

    await handleReconnectWithToken(socket as unknown as Parameters<typeof handleReconnectWithToken>[0], {
      reconnectToken: 'bad-token',
    }, deps);

    const response = emitted.find(e => e.event === 'reconnect_response');
    expect(response).toBeDefined();
    expect((response!.data as { result: string }).result).toBe('server_error');
  });
});

describe('revive_start (UAT gap: raw RevivalNotAllowedError message)', () => {
  const lobby = { id: 'lobby-1' };
  const sessionManager = { getPlayerLobby: vi.fn(() => lobby) } as never;

  it('lets the CombatError propagate without the socket emitting anything', () => {
    const { socket, emitted } = makeMockSocket();
    socket.data.playerId = 'abc123';
    const err = new RevivalNotAllowedError('Player abc123 with class warrior cannot revive (must be healer)');
    const combatManager = { startRevival: vi.fn(() => { throw err; }) } as never;

    expect(() =>
      handleReviveStart(socket as never, { targetId: 't1' }, { sessionManager, combatManager }),
    ).toThrow(CombatError);
    expect(emitted).toHaveLength(0);

    const notice = createCombatRejectionNotifier()(err, 'abc123');
    expect(notice).toEqual({ code: 'REVIVAL_NOT_ALLOWED', message: 'Only healer classes can do that.' });
    expect(notice!.message).not.toContain('abc123');
  });

  it('emits game_error when startRevival returns false', () => {
    const { socket, emitted } = makeMockSocket();
    socket.data.playerId = 'p1';
    const combatManager = { startRevival: vi.fn(() => false) } as never;
    handleReviveStart(socket as never, { targetId: 't1' }, { sessionManager, combatManager });
    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Cannot start revival' } }]);
  });

  it('emits nothing when startRevival returns true', () => {
    const { socket, emitted } = makeMockSocket();
    socket.data.playerId = 'p1';
    const startRevival = vi.fn(() => true);
    handleReviveStart(socket as never, { targetId: 't1' }, { sessionManager, combatManager: { startRevival } as never });
    expect(startRevival).toHaveBeenCalledWith('lobby-1', 'p1', 't1');
    expect(emitted).toHaveLength(0);
  });

  it('does nothing without a playerId or lobby', () => {
    const startRevival = vi.fn(() => true);
    const combatManager = { startRevival } as never;
    const a = makeMockSocket();
    handleReviveStart(a.socket as never, { targetId: 't1' }, { sessionManager, combatManager });
    const b = makeMockSocket();
    b.socket.data.playerId = 'p1';
    handleReviveStart(b.socket as never, { targetId: 't1' }, {
      sessionManager: { getPlayerLobby: vi.fn(() => null) } as never,
      combatManager,
    });
    expect(startRevival).not.toHaveBeenCalled();
    expect(a.emitted).toHaveLength(0);
    expect(b.emitted).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Estimation round handlers (53-01): start_battle, submit_score,
// proceed_next_level, force_reveal
// ---------------------------------------------------------------------------

describe('estimation round handlers (53-01)', () => {
  type Stubs = {
    deps: EstimationHandlerDeps;
    gs: Record<string, ReturnType<typeof vi.fn>>;
    em: Record<string, ReturnType<typeof vi.fn>>;
    sm: Record<string, ReturnType<typeof vi.fn>>;
    bus: ReturnType<typeof vi.fn>;
    fine: ReturnType<typeof vi.fn>;
    roomEmit: ReturnType<typeof vi.fn>;
  };

  function makeDeps(lobby: unknown): Stubs {
    const roomEmit = vi.fn();
    const gs = {
      startBattle: vi.fn(),
    };
    const em = {
      revealRound: vi.fn(),
      forceReveal: vi.fn(() => ({ ok: true })),
      beginRound: vi.fn(() => true),
      handlePhaseChanged: vi.fn(),
      castVote: vi.fn(),
    };
    const sm = {
      getPlayerLobby: vi.fn(() => lobby),
      getLobby: vi.fn(() => lobby),
      recordPlayerActivity: vi.fn(),
    };
    const bus = vi.fn();
    const fine = vi.fn();
    const deps = {
      gameState: gs,
      estimationManager: em,
      sessionManager: sm,
      eventBus: { emit: bus },
      emitFineGrained: fine,
      io: { to: vi.fn(() => ({ emit: roomEmit })) },
    } as unknown as EstimationHandlerDeps;
    return { deps, gs, em, sm, bus, fine, roomEmit };
  }

  function makeLobby(over: Record<string, unknown> = {}): Lobby {
    return {
      id: 'L1',
      hostId: 'host',
      gamePhase: 'battle',
      tickets: [{ id: 't1', title: 'T1', description: '' }, { id: 't2', title: 'T2', description: '' }],
      completedTickets: [],
      players: [
        { id: 'host', isHost: true, team: 'developers', hasSubmittedScore: true, currentScore: 3 },
        { id: 'p2', isHost: false, team: 'qa', hasSubmittedScore: true, currentScore: 5 },
      ],
      teams: { developers: ['host'], qa: ['p2'], spectators: [] },
      ...over,
    } as unknown as Lobby;
  }

  function sockFor(playerId?: string, lobbyId?: string) {
    const m = makeMockSocket();
    if (playerId) m.socket.data.playerId = playerId;
    if (lobbyId) m.socket.data.lobbyId = lobbyId;
    return m;
  }

  const order = (f: ReturnType<typeof vi.fn>) => f.mock.invocationCallOrder[0];

  describe('handleStartBattle', () => {
    it('does nothing without a playerId', () => {
      const s = makeDeps(makeLobby());
      const m = sockFor();
      handleStartBattle(m.socket as never, s.deps);
      expect(s.sm.getPlayerLobby).not.toHaveBeenCalled();
      expect(m.emitted).toHaveLength(0);
    });

    it('rejects a non-host', () => {
      const s = makeDeps(makeLobby());
      const m = sockFor('p2');
      handleStartBattle(m.socket as never, s.deps);
      expect(m.emitted).toContainEqual({ event: 'game_error', data: { message: 'Only the host can start the battle' } });
      expect(s.gs.startBattle).not.toHaveBeenCalled();
    });

    it('rejects a lobby with no tickets', () => {
      const s = makeDeps(makeLobby({ tickets: [] }));
      const m = sockFor('host');
      handleStartBattle(m.socket as never, s.deps);
      expect(m.emitted).toContainEqual({ event: 'game_error', data: { message: 'Add at least one ticket before starting' } });
    });

    it('rejects when everybody is a spectator', () => {
      const lobby = makeLobby();
      lobby.players.forEach(p => { p.team = 'spectators'; });
      const s = makeDeps(lobby);
      const m = sockFor('host');
      handleStartBattle(m.socket as never, s.deps);
      expect(m.emitted).toContainEqual({ event: 'game_error', data: { message: 'At least one player must be on a voting team' } });
    });

    it('forwards a startBattle error to the host', () => {
      const s = makeDeps(makeLobby());
      s.gs.startBattle.mockReturnValue({ error: 'nope' });
      const m = sockFor('host');
      handleStartBattle(m.socket as never, s.deps);
      expect(m.emitted).toContainEqual({ event: 'game_error', data: { message: 'nope' } });
      expect(s.roomEmit).not.toHaveBeenCalled();
    });

    it('starts the battle, begins round 0 (boss + combat via the seam), then emits battle_started', () => {
      const lobby = makeLobby();
      const s = makeDeps(lobby);
      const boss = { name: 'B' };
      (lobby as { boss?: unknown }).boss = boss;
      s.gs.startBattle.mockReturnValue({ lobby });
      const m = sockFor('host');
      handleStartBattle(m.socket as never, s.deps);
      expect(s.gs.startBattle).toHaveBeenCalledWith('host', lobby.tickets);
      expect(s.em.beginRound).toHaveBeenCalledWith('L1', 0);
      expect(s.roomEmit).toHaveBeenCalledWith('battle_started', {
        lobby: expect.objectContaining({ id: 'L1', gamePhase: 'battle' }),
        boss,
      });
      // T-57-05: redacted even if a vote survived (beginRound is mocked here).
      const sent = s.roomEmit.mock.calls.find((c: unknown[]) => c[0] === 'battle_started')![1] as {
        lobby: Lobby;
      };
      expect(sent.lobby.players.map((p) => p.currentScore)).toEqual([undefined, undefined]);
      expect(sent.lobby.players.map((p) => p.hasSubmittedScore)).toEqual([true, true]);
      expect(order(s.gs.startBattle)).toBeLessThan(order(s.em.beginRound));
      expect(order(s.em.beginRound)).toBeLessThan(order(s.roomEmit));
    });
  });

  describe('beginRound failure (WR-04)', () => {
    it('start_battle: no armed round puts the lobby back and sends game_error, no battle_started', () => {
      const lobby = makeLobby();
      const s = makeDeps(lobby);
      s.em.beginRound.mockReturnValue(false);
      s.gs.startBattle.mockReturnValue({ lobby });
      const m = sockFor('host');
      handleStartBattle(m.socket as never, s.deps);
      expect(lobby.gamePhase).toBe('lobby');
      expect(s.em.handlePhaseChanged).toHaveBeenCalledWith({ lobbyId: 'L1', newPhase: 'lobby' });
      expect(m.emitted.map(e => e.event)).toContain('game_error');
      expect(s.roomEmit).not.toHaveBeenCalled();
    });

    it('proceed_next_level: a throwing beginRound reverts to next_level and announces nothing', () => {
      const lobby = makeLobby({ gamePhase: 'next_level', completedTickets: [{ id: 't1' }] });
      const s = makeDeps(lobby);
      s.em.beginRound.mockImplementation(() => { throw new Error('seam'); });
      const m = sockFor('host', 'L1');
      handleProceedNextLevel(m.socket as never, s.deps);
      expect(lobby.gamePhase).toBe('next_level');
      expect(s.em.handlePhaseChanged).toHaveBeenCalledWith({ lobbyId: 'L1', newPhase: 'next_level' });
      expect(m.emitted.map(e => e.event)).toContain('game_error');
      expect(s.bus).not.toHaveBeenCalled();
      expect(s.fine).not.toHaveBeenCalled();
    });
  });

  describe('handleProceedNextLevel', () => {
    it('rejects a non-host', () => {
      const s = makeDeps(makeLobby({ gamePhase: 'next_level' }));
      const m = sockFor('p2', 'L1');
      handleProceedNextLevel(m.socket as never, s.deps);
      expect(m.emitted).toContainEqual({ event: 'game_error', data: { message: 'Only host can proceed to next level' } });
    });

    it('rejects outside the next_level phase', () => {
      const s = makeDeps(makeLobby({ gamePhase: 'battle' }));
      const m = sockFor('host', 'L1');
      handleProceedNextLevel(m.socket as never, s.deps);
      expect(m.emitted).toContainEqual({ event: 'game_error', data: { message: 'Can only proceed from next_level phase' } });
    });

    it('resets the round and announces the next ticket', () => {
      const lobby = makeLobby({ gamePhase: 'next_level', completedTickets: [{ id: 't1' }] });
      const s = makeDeps(lobby);
      const m = sockFor('host', 'L1');
      handleProceedNextLevel(m.socket as never, s.deps);
      expect(lobby.gamePhase).toBe('battle');
      expect(lobby.currentTicket?.id).toBe('t2');
      // beginRound (mocked here) owns the vote reset and votingStartedAt (D-07)
      expect(s.em.beginRound).toHaveBeenCalledWith('L1', 1);
      expect(s.bus).toHaveBeenCalledWith('session:phase_changed', { lobbyId: 'L1', oldPhase: 'next_level', newPhase: 'battle' });
      const events = s.fine.mock.calls.map(c => c[1]);
      expect(events).toEqual(['session:game_reset', 'session:ticket_advanced']);
      expect(order(s.bus)).toBeLessThan(order(s.fine));
    });
  });

  describe('handleForceReveal', () => {
    it('does nothing without a playerId', () => {
      const s = makeDeps(makeLobby());
      handleForceReveal(sockFor().socket as never, s.deps);
      expect(s.em.forceReveal).not.toHaveBeenCalled();
    });

    it('asks the manager with the socket player and emits nothing on success', () => {
      const m = sockFor('host');
      const s = makeDeps(makeLobby());
      handleForceReveal(m.socket as never, s.deps);
      expect(s.em.forceReveal).toHaveBeenCalledWith('host');
      expect(m.emitted).toEqual([]);
      expect(s.fine).not.toHaveBeenCalled();
      expect(s.bus).not.toHaveBeenCalled();
    });

    it.each([
      ['not_in_lobby', 'Not in a lobby'],
      ['not_in_battle', 'Votes can only be revealed during voting.'],
      ['not_host', 'Only the host can reveal the votes.'],
      ['no_votes', 'Nobody has voted yet. Wait for at least one vote.'],
    ])('answers a %s rejection with a game_error', (reason, message) => {
      const m = sockFor('host');
      const s = makeDeps(makeLobby());
      s.em.forceReveal.mockReturnValue({ ok: false, reason });
      handleForceReveal(m.socket as never, s.deps);
      expect(m.emitted).toEqual([{ event: 'game_error', data: { message } }]);
    });
  });

  describe('handleSubmitScore', () => {
    it('records activity and casts the vote through the manager', () => {
      const lobby = makeLobby({ gamePhase: 'battle' });
      const s = makeDeps(lobby);
      handleSubmitScore(sockFor('p2').socket as never, { score: 5 }, s.deps);
      expect(s.sm.recordPlayerActivity).toHaveBeenCalledWith('p2');
      expect(s.em.castVote).toHaveBeenCalledWith('p2', 5);
      expect(s.em.revealRound).not.toHaveBeenCalled();
      expect(s.fine).not.toHaveBeenCalled();
      expect(s.bus).not.toHaveBeenCalled();
    });

    it('does nothing without a playerId', () => {
      const s = makeDeps(makeLobby());
      handleSubmitScore(sockFor().socket as never, { score: 5 }, s.deps);
      expect(s.em.castVote).not.toHaveBeenCalled();
    });
  });
});
