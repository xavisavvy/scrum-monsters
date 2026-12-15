/**
 * Host handoff / co-host socket handlers (55.1-22, D-15..D-17).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { SessionManager } from './domains/SessionManager';
import { ScopedEventBus } from './events';
import { handleTransferHost, handleAddCoHost, handleRemoveCoHost } from './websocket.hostHandlers';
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
