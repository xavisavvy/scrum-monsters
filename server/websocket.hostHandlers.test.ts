/**
 * Host handoff / co-host socket handlers (55.1-22, D-15..D-17).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { SessionManager } from './domains/SessionManager';
import { ScopedEventBus } from './events';
import { handleTransferHost, handleAddCoHost, handleRemoveCoHost, handleRemovePlayer } from './websocket.hostHandlers';
import { socketLogger } from './logger';
import { makeMockSocket } from './test/makeMockSocket';
import { ClientEventSchemas } from '../shared/socket-schemas';

const NOT_HOST = 'Only the host can do that. Ask the host to do this.';

describe('host handlers', () => {
  let sm: SessionManager;
  let lobbyId: string;
  let hostId: string;
  let a: { id: string };
  let b: { id: string };

  const socketFor = (playerId?: string) => {
    const m = makeMockSocket();
    if (playerId) m.socket.data.playerId = playerId;
    if (playerId) m.socket.data.lobbyId = lobbyId;
    return m;
  };
  const errors = (m: ReturnType<typeof makeMockSocket>) =>
    m.emitted.filter((e) => e.event === 'game_error').map((e) => e.data as { message: string });

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
    const lobby = sm.createLobby('Host', 'L');
    lobbyId = lobby.id;
    hostId = lobby.hostId;
    a = sm.joinLobby(lobbyId, 'Alice').player;
    b = sm.joinLobby(lobbyId, 'Bob').player;
  });

  const deps = () => ({ sessionManager: sm });

  it('host transfers host and emits no error', () => {
    const m = socketFor(hostId);
    handleTransferHost(m.socket as any, { targetPlayerId: a.id }, deps());
    expect(errors(m)).toHaveLength(0);
    expect(sm.getLobby(lobbyId)!.hostId).toBe(a.id);
  });

  it('host adds and removes a co-host', () => {
    const m = socketFor(hostId);
    handleAddCoHost(m.socket as any, { targetPlayerId: a.id }, deps());
    expect(sm.getLobby(lobbyId)!.coHostIds).toContain(a.id);
    handleRemoveCoHost(m.socket as any, { targetPlayerId: a.id }, deps());
    expect(sm.getLobby(lobbyId)!.coHostIds).not.toContain(a.id);
    expect(errors(m)).toHaveLength(0);
  });

  it('ordinary player cannot promote self or transfer host', () => {
    const m = socketFor(a.id);
    handleAddCoHost(m.socket as any, { targetPlayerId: a.id }, deps());
    handleTransferHost(m.socket as any, { targetPlayerId: a.id }, deps());
    expect(errors(m).map((e) => e.message)).toEqual([NOT_HOST, NOT_HOST]);
    expect(sm.getLobby(lobbyId)!.hostId).toBe(hostId);
    expect(sm.getLobby(lobbyId)!.coHostIds ?? []).not.toContain(a.id);
  });

  it('co-host cannot promote anyone or take over host', () => {
    sm.addCoHost(lobbyId, hostId, a.id);
    const m = socketFor(a.id);
    handleAddCoHost(m.socket as any, { targetPlayerId: b.id }, deps());
    handleTransferHost(m.socket as any, { targetPlayerId: a.id }, deps());
    handleRemoveCoHost(m.socket as any, { targetPlayerId: a.id }, deps());
    expect(errors(m).map((e) => e.message)).toEqual([NOT_HOST, NOT_HOST, NOT_HOST]);
    expect(sm.getLobby(lobbyId)!.hostId).toBe(hostId);
    expect(sm.getLobby(lobbyId)!.coHostIds).toEqual([a.id]);
  });

  it('socket without identity gets not_in_lobby', () => {
    const m = socketFor();
    handleAddCoHost(m.socket as any, { targetPlayerId: a.id }, deps());
    expect(errors(m)).toHaveLength(1);
  });

  it('unknown target and failures use UI-SPEC copy', () => {
    const m = socketFor(hostId);
    handleTransferHost(m.socket as any, { targetPlayerId: 'nobody' }, deps());
    handleTransferHost(m.socket as any, { targetPlayerId: hostId }, deps());
    handleAddCoHost(m.socket as any, { targetPlayerId: 'nobody' }, deps());
    expect(errors(m).map((e) => e.message)).toEqual([
      "Couldn't change the host. Try again.",
      "Couldn't change the host. Try again.",
      "Couldn't update co-hosts. Try again.",
    ]);
  });

  it('actor is always socket.data.playerId, never a payload playerId', () => {
    const m = socketFor(a.id);
    // Bypass the schema: forged playerId pretending to be the host.
    handleAddCoHost(m.socket as any, { targetPlayerId: a.id, playerId: hostId } as any, deps());
    expect(errors(m)[0].message).toBe(NOT_HOST);
    expect(sm.getLobby(lobbyId)!.coHostIds ?? []).not.toContain(a.id);
  });

  it('schema rejects a forged playerId in the payload', () => {
    expect(ClientEventSchemas.add_co_host.safeParse({ targetPlayerId: a.id, playerId: hostId }).success).toBe(false);
  });
});

describe('websocket.ts wiring (55.1-22 task 2)', () => {
  const src = readFileSync(resolve(process.cwd(), 'server/websocket.ts'), 'utf-8');

  it('rate limits the three events at capacity 5, refill 0.5/s', () => {
    for (const e of ['transfer_host', 'add_co_host', 'remove_co_host']) {
      expect(src).toContain(`${e}: { capacity: 5, refillPerSec: 0.5 }`);
    }
  });

  it('registers the three handlers', () => {
    for (const e of ['transfer_host', 'add_co_host', 'remove_co_host']) {
      expect(src).toContain(`on('${e}'`);
    }
  });

  it.each([
    ['add_tickets', 'manage_tickets'],
    ['remove_ticket', 'manage_tickets'],
    ['update_lobby_name', 'lobby_settings'],
    ['youtube_play', 'youtube'],
    ['youtube_stop', 'youtube'],
    ['advancePhaseNow', 'run_round'],
  ])('%s block uses canPerform with %s', (event, action) => {
    const start = src.indexOf(`on('${event}'`);
    expect(start).toBeGreaterThan(-1);
    const next = src.indexOf('\n    on(', start + 10);
    const block = src.slice(start, next === -1 ? undefined : next);
    expect(block).toContain(`canPerform(`);
    expect(block).toContain(`'${action}'`);
  });
});

describe('handleRemovePlayer (64-02)', () => {
  let sm: SessionManager;
  let lobbyId: string;
  let hostId: string;
  let sam: string;
  let co: string;
  let other: string;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
    const lobby = sm.createLobby('Host', 'L');
    lobbyId = lobby.id;
    hostId = lobby.hostId;
    sam = sm.joinLobby(lobbyId, 'Sam').player.id;
    co = sm.joinLobby(lobbyId, 'Cleo').player.id;
    other = sm.joinLobby(lobbyId, 'Olive').player.id;
    sm.addCoHost(lobbyId, hostId, co);
    warn = vi.spyOn(socketLogger, 'warn');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const socketFor = (playerId?: string, lobby = lobbyId) => {
    const m = makeMockSocket();
    if (playerId) {
      m.socket.data.playerId = playerId;
      m.socket.data.lobbyId = lobby;
    }
    return m;
  };
  const remove = (m: ReturnType<typeof makeMockSocket>, data: object, deps = { sessionManager: sm }) =>
    handleRemovePlayer(m.socket as any, data as { targetPlayerId: string }, deps);
  const errors = (m: ReturnType<typeof makeMockSocket>) =>
    m.emitted.filter((e) => e.event === 'game_error').map((e) => e.data);
  const reasons = () => warn.mock.calls.map((c: unknown[]) => (c[0] as unknown as { reason: string }).reason);
  const has = (id: string) => sm.getLobby(lobbyId)!.players.some((p) => p.id === id);
  const offline = (id: string) => sm.handlePlayerDisconnect(id);

  it('removes an offline player without an error, and a second request is harmless', () => {
    offline(sam);
    const m = socketFor(hostId);
    remove(m, { targetPlayerId: sam });
    expect(has(sam)).toBe(false);
    remove(m, { targetPlayerId: sam });
    expect(errors(m)).toEqual([]);
  });

  it('a co-host removes an offline player', () => {
    offline(sam);
    const m = socketFor(co);
    remove(m, { targetPlayerId: sam });
    expect(errors(m)).toEqual([]);
    expect(has(sam)).toBe(false);
  });

  it('refuses an ordinary player', () => {
    offline(sam);
    const m = socketFor(other);
    remove(m, { targetPlayerId: sam });
    expect(errors(m)).toEqual([{ message: 'Only the host or a co-host can do that.' }]);
    expect(reasons()).toEqual(['not_host']);
    expect(has(sam)).toBe(true);
  });

  it('refuses a co-host who targets a co-host', () => {
    sm.addCoHost(lobbyId, hostId, sam);
    offline(sam);
    const m = socketFor(co);
    remove(m, { targetPlayerId: sam });
    expect(errors(m)).toEqual([{ message: 'Only the host can remove a co-host.' }]);
    expect(reasons()).toEqual(['not_host']);
    expect(has(sam)).toBe(true);
  });

  it('refuses to remove the host', () => {
    offline(hostId);
    const m = socketFor(co);
    remove(m, { targetPlayerId: hostId });
    expect(errors(m)).toEqual([{ message: "The host can't be removed." }]);
    expect(reasons()).toEqual(['rejected']);
    expect(has(hostId)).toBe(true);
  });

  it('says the player is back online, with code target_online', () => {
    const m = socketFor(hostId);
    remove(m, { targetPlayerId: sam });
    expect(errors(m)).toEqual([{ message: 'Sam is back online.', code: 'target_online' }]);
    expect(reasons()).toEqual(['rejected']);
    expect(has(sam)).toBe(true);
  });

  it('refuses during the fight with reason wrong_phase', () => {
    offline(sam);
    sm.getLobby(lobbyId)!.gamePhase = 'battle';
    const m = socketFor(hostId);
    remove(m, { targetPlayerId: sam });
    expect(errors(m)).toEqual([{ message: "Couldn't remove Sam. Try again." }]);
    expect(reasons()).toEqual(['wrong_phase']);
    expect(has(sam)).toBe(true);
  });

  it('a co-host naming themselves gets the general sentence', () => {
    const m = socketFor(co);
    remove(m, { targetPlayerId: co });
    expect(errors(m)).toEqual([{ message: "Couldn't remove Cleo. Try again." }]);
    expect(reasons()).toEqual(['rejected']);
    expect(has(co)).toBe(true);
  });

  it('a missing lobby or actor gets the general sentence with "that player"', () => {
    const m = socketFor(hostId, 'NOPE00');
    remove(m, { targetPlayerId: sam });
    const stranger = socketFor('nobody');
    remove(stranger, { targetPlayerId: 'nobody-else' });
    const message = "Couldn't remove that player. Try again.";
    expect(errors(m)).toEqual([{ message }]);
    expect(errors(stranger)).toEqual([{ message }]);
    expect(reasons()).toEqual(['not_in_lobby', 'not_in_lobby']);
  });

  it('a socket without identity gets not_in_lobby', () => {
    const m = socketFor();
    remove(m, { targetPlayerId: sam });
    expect(errors(m)).toEqual([{ message: "Couldn't remove that player. Try again." }]);
    expect(reasons()).toEqual(['not_in_lobby']);
  });

  it('an unexpected failure gets the general sentence', () => {
    const m = socketFor(hostId);
    remove(m, { targetPlayerId: sam }, {
      sessionManager: {
        getLobby: (id: string) => sm.getLobby(id),
        removeOfflinePlayer: () => {
          throw new Error('boom');
        },
      } as unknown as SessionManager,
    });
    expect(errors(m)).toEqual([{ message: "Couldn't remove Sam. Try again." }]);
    expect(reasons()).toEqual(['rejected']);
  });

  it('never names a player of another lobby', () => {
    const away = sm.createLobby('Zed', 'M');
    const m = socketFor(co);
    remove(m, { targetPlayerId: away.hostId });
    expect(errors(m)).toEqual([]);
    expect(sm.getLobby(away.id)!.players).toHaveLength(1);
  });

  it('ignores a forged playerId and lobbyId in the payload', () => {
    offline(sam);
    const away = sm.createLobby('Zed', 'M');
    const m = socketFor(other);
    remove(m, { targetPlayerId: sam, playerId: hostId, lobbyId: away.id });
    expect(errors(m)).toEqual([{ message: 'Only the host or a co-host can do that.' }]);
    expect(has(sam)).toBe(true);
    expect(ClientEventSchemas.remove_player.safeParse({ targetPlayerId: sam, playerId: hostId }).success).toBe(false);
  });
});

describe('websocket.ts wiring (64-02)', () => {
  const src = readFileSync(resolve(process.cwd(), 'server/websocket.ts'), 'utf-8');

  it('registers remove_player with its handler', () => {
    expect(src).toContain("on('remove_player', (d) => handleRemovePlayer(socket, d, hostDeps))");
  });

  it('rate limits remove_player at capacity 10, refill 1/s', () => {
    expect(src).toContain('remove_player: { capacity: 10, refillPerSec: 1 }');
  });

  it('join_lobby passes the signed-in account to joinLobby', () => {
    expect(src).toContain('joinLobby(lobbyId, playerName, socket.data.playerId, socket.data.userId)');
  });
});
