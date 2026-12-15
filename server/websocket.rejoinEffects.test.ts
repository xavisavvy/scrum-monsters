/**
 * S4 (55.1-25): rejoining sockets receive the lobby spell snapshot; others do not.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ClientEventEmitter } from './events/ClientEventEmitter';
import { ScopedEventBus } from './events/ScopedEventBus';
import { LobbyEventSequencer } from './events/LobbyEventSequencer';
import { LobbySpellLog } from './domains/LobbySpellLog';
import { SessionManager } from './domains/SessionManager';

describe('lobby:spell_snapshot on rejoin', () => {
  let emitted: Array<{ room: string; event: string; data: any }>;
  let bus: ScopedEventBus;
  let log: LobbySpellLog;
  let emitter: ClientEventEmitter;
  let t: number;

  beforeEach(() => {
    emitted = [];
    t = 10_000;
    bus = new ScopedEventBus();
    log = new LobbySpellLog({ eventBus: bus, now: () => t });
    const io: any = {
      to: (room: string) => ({ emit: (event: string, data: any) => emitted.push({ room, event, data }) }),
    };
    emitter = new ClientEventEmitter({
      io,
      eventBus: bus,
      sequencer: new LobbyEventSequencer(),
      getLobbySpellSnapshot: (id) => log.snapshot(id),
    });
  });

  const lobby = (gamePhase: string): any => ({ id: 'L1', players: [], gamePhase });

  it('sends the snapshot to the rejoining socket only, after full_state', () => {
    log.record('L1', 'p1', 'haste @bob');
    t = 12_000;
    emitter.sendFullState('L1', lobby('lobby'), 'sock-1');
    expect(emitted.map((e) => [e.room, e.event])).toEqual([
      ['sock-1', 'system:full_state'],
      ['sock-1', 'lobby:spell_snapshot'],
    ]);
    expect(emitted[1].data).toEqual({ entries: [{ playerId: 'p1', message: 'haste @bob', ageMs: 2000 }] });
  });

  it('does not send it on a lobby-wide sync', () => {
    log.record('L1', 'p1', 'haste');
    emitter.sendFullState('L1', lobby('lobby'));
    expect(emitted.some((e) => e.event === 'lobby:spell_snapshot')).toBe(false);
  });

  it('sends an empty list in the lobby phase so stale client state is cleared', () => {
    emitter.sendFullState('L1', lobby('lobby'), 'sock-1');
    expect(emitted[1]).toMatchObject({ room: 'sock-1', event: 'lobby:spell_snapshot', data: { entries: [] } });
  });

  it('sends nothing outside the lobby phase', () => {
    log.record('L1', 'p1', 'haste');
    emitter.sendFullState('L1', lobby('battle'), 'sock-1');
    expect(emitted.some((e) => e.event === 'lobby:spell_snapshot')).toBe(false);
  });

  it('does not leak another lobby spells', () => {
    log.record('OTHER', 'p9', 'haste');
    emitter.sendFullState('L1', lobby('lobby'), 'sock-1');
    expect(emitted[1].data).toEqual({ entries: [] });
  });
});

describe('reconnect_with_token keeps the player id', () => {
  it('reuses the playerId so observers buff state stays valid and no new identity appears', () => {
    const bus = new ScopedEventBus();
    const sm = new SessionManager({ eventBus: bus });
    const log = new LobbySpellLog({ eventBus: bus });
    const lobby = sm.createLobby('Host', 'L');
    const joiner = sm.joinLobby(lobby.id, 'Bob').player;
    log.record(lobby.id, joiner.id, 'haste');

    const disc = sm.handlePlayerDisconnect(joiner.id);
    const res = sm.attemptPlayerReconnect(disc!.reconnectToken);

    expect(res.result).toBe('success');
    expect((res as any).lobbySync.yourPlayer.id).toBe(joiner.id);
    // Same id: the log still holds the player's entry for replay to that socket.
    expect(log.snapshot(lobby.id).map((e) => e.playerId)).toEqual([joiner.id]);
  });
});

describe('websocket wiring', () => {
  const src = readFileSync(resolve(process.cwd(), 'server/websocket.ts'), 'utf-8');

  it('records the emote before relaying it', () => {
    const rec = src.indexOf('lobbySpellLog.record(');
    const relay = src.indexOf("socket.to(lobbyId).emit('lobby_emote'");
    expect(rec).toBeGreaterThan(-1);
    expect(relay).toBeGreaterThan(rec);
  });
});
