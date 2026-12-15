/**
 * SessionManager co-host and host-handoff tests (55.1-14, D-15..D-18).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SessionManager } from './SessionManager';
import { ScopedEventBus } from '../events';
import {
  PlayerNotFoundError,
  PlayerNotHostError,
  SessionError,
} from '../errors/SessionErrors';

describe('SessionManager - co-hosts and host handoff', () => {
  let sm: SessionManager;
  let bus: ScopedEventBus;
  let events: Array<{ name: string; payload: any }>;

  const names = [
    'session:host_changed',
    'session:host_transferred',
    'session:co_hosts_changed',
    'session:player_connection_changed',
  ] as const;

  function setup() {
    const lobby = sm.createLobby('Host', 'L');
    const hostId = lobby.hostId;
    const a = sm.joinLobby(lobby.id, 'Alice').player;
    const b = sm.joinLobby(lobby.id, 'Bob').player;
    const c = sm.joinLobby(lobby.id, 'Cara').player;
    return { lobby, hostId, a, b, c };
  }

  beforeEach(() => {
    bus = new ScopedEventBus();
    sm = new SessionManager({ eventBus: bus });
    events = [];
    for (const name of names) {
      bus.on(name, ((payload: any) => events.push({ name, payload })) as any);
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const eventsNamed = (n: string) => events.filter((e) => e.name === n);

  describe('transferHost (D-15)', () => {
    it('moves host to a connected spectator, demotes the old host, drops target from coHostIds', () => {
      const { lobby, hostId, a } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      events.length = 0;
      a.team = 'spectators';

      const res = sm.transferHost(lobby.id, hostId, a.id);

      expect(res.newHostName).toBe('Alice');
      expect(lobby.hostId).toBe(a.id);
      expect(a.isHost).toBe(true);
      expect(lobby.players.find((p) => p.id === hostId)!.isHost).toBe(false);
      expect(lobby.coHostIds).not.toContain(a.id);
      expect(eventsNamed('session:host_changed')[0].payload).toMatchObject({
        newHostId: a.id,
        newHostName: 'Alice',
      });
      expect(eventsNamed('session:host_transferred')[0].payload.reason).toBe('Host handed off');
    });

    it('rejects co-hosts and ordinary players without changes', () => {
      const { lobby, hostId, a, b } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      expect(() => sm.transferHost(lobby.id, a.id, b.id)).toThrow(PlayerNotHostError);
      expect(() => sm.transferHost(lobby.id, b.id, a.id)).toThrow(PlayerNotHostError);
      expect(lobby.hostId).toBe(hostId);
    });

    it('rejects self, offline and cross-lobby targets', () => {
      const { lobby, hostId, a } = setup();
      const other = sm.createLobby('Other', 'O');
      expect(() => sm.transferHost(lobby.id, hostId, hostId)).toThrow(SessionError);
      expect(() => sm.transferHost(lobby.id, hostId, other.hostId)).toThrow(PlayerNotFoundError);
      sm.handlePlayerDisconnect(a.id);
      expect(() => sm.transferHost(lobby.id, hostId, a.id)).toThrow(/offline/i);
      expect(lobby.hostId).toBe(hostId);
    });
  });

  describe('addCoHost / removeCoHost (D-16)', () => {
    it('adds once, idempotently, with one event', () => {
      const { lobby, hostId, a } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      sm.addCoHost(lobby.id, hostId, a.id);
      expect(lobby.coHostIds).toEqual([a.id]);
      const ev = eventsNamed('session:co_hosts_changed');
      expect(ev).toHaveLength(1);
      expect(ev[0].payload).toMatchObject({ added: true, changedPlayerId: a.id, coHostIds: [a.id] });
    });

    it('is host-only and the host cannot be a co-host', () => {
      const { lobby, hostId, a, b } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      expect(() => sm.addCoHost(lobby.id, a.id, b.id)).toThrow(PlayerNotHostError);
      expect(() => sm.addCoHost(lobby.id, b.id, b.id)).toThrow(PlayerNotHostError);
      expect(() => sm.removeCoHost(lobby.id, a.id, a.id)).toThrow(PlayerNotHostError);
      expect(() => sm.addCoHost(lobby.id, hostId, hostId)).toThrow(/host cannot be a co-host/i);
    });

    it('removes and emits, and no-ops for non co-hosts', () => {
      const { lobby, hostId, a, b } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      events.length = 0;
      sm.removeCoHost(lobby.id, hostId, b.id);
      expect(events).toHaveLength(0);
      sm.removeCoHost(lobby.id, hostId, a.id);
      expect(lobby.coHostIds).toEqual([]);
      expect(eventsNamed('session:co_hosts_changed')[0].payload).toMatchObject({ added: false });
    });
  });

  describe('co-host capable checks (D-17)', () => {
    it('lets a co-host assign teams and change settings; ordinary players still fail', () => {
      const { lobby, hostId, a, b } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      expect(() => sm.assignTeam(a.id, b.id, 'qa')).not.toThrow();
      expect(() => sm.updateTimerSettings(a.id, { enabled: true, durationMinutes: 3 })).not.toThrow();
      expect(() => sm.updateJiraSettings(a.id, { baseUrl: 'https://x/' })).not.toThrow();
      expect(() => sm.updateEstimationSettings(a.id, { scaleType: 'fibonacci' } as any)).not.toThrow();
      expect(() => sm.assignTeam(b.id, a.id, 'qa')).toThrow(PlayerNotHostError);
      expect(() => sm.updateTimerSettings(b.id, { enabled: true, durationMinutes: 3 })).toThrow(PlayerNotHostError);
    });

    it('manualHostTransfer still rejects a co-host', () => {
      const { lobby, hostId, a, b } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      expect(() => sm.manualHostTransfer(a.id, b.id)).toThrow(PlayerNotHostError);
    });
  });

  describe('succession (D-18)', () => {
    it('removePlayer: first connected co-host wins over a disconnected earlier one', () => {
      const { lobby, hostId, a, b, c } = setup();
      sm.addCoHost(lobby.id, hostId, b.id); // c2
      sm.addCoHost(lobby.id, hostId, c.id); // c1
      sm.handlePlayerDisconnect(b.id);
      sm.removePlayer(hostId);
      expect(lobby.hostId).toBe(c.id);
      expect(lobby.coHostIds).toEqual([b.id]);
      expect(a.isHost).toBe(false);
    });

    it('removePlayer: falls back to the first connected player when no co-host is connected', () => {
      const { lobby, hostId, a } = setup();
      sm.removePlayer(hostId);
      expect(lobby.hostId).toBe(a.id);
    });

    it('promoteNewHost prefers a connected co-host over activity order', () => {
      const { lobby, hostId, a, b } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      sm.recordPlayerActivity(b.id);
      const res = sm.promoteNewHost(lobby.id, hostId);
      expect(res?.newHostId).toBe(a.id);
      expect(lobby.coHostIds).toEqual([]);
    });

    it('grace expiry of a disconnected host picks the first connected co-host', () => {
      vi.useFakeTimers();
      const { lobby, hostId, b } = setup();
      sm.addCoHost(lobby.id, hostId, b.id);
      sm.handlePlayerDisconnect(hostId);
      vi.advanceTimersByTime(11 * 60 * 1000);
      const transfers = sm.processDisconnectedPlayers();
      expect(transfers[0].newHostId).toBe(b.id);
      expect(lobby.hostId).toBe(b.id);
    });
  });

  describe('offline tracking', () => {
    it('keeps a disconnected co-host listed, marks offline, restores on reconnect', () => {
      const { lobby, hostId, a } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      events.length = 0;
      const { reconnectToken } = sm.handlePlayerDisconnect(a.id)!;
      expect(lobby.coHostIds).toEqual([a.id]);
      expect(lobby.offlinePlayerIds).toEqual([a.id]);
      expect(eventsNamed('session:player_connection_changed')[0].payload).toMatchObject({
        playerId: a.id,
        connected: false,
      });

      const res = sm.attemptPlayerReconnect(reconnectToken);
      expect(res.result).toBe('success');
      expect(lobby.offlinePlayerIds).toEqual([]);
      expect(lobby.coHostIds).toEqual([a.id]);
      expect(eventsNamed('session:player_connection_changed')[1].payload).toMatchObject({
        playerId: a.id,
        connected: true,
      });
    });

    it('drops a co-host whose grace expires, with an event', () => {
      vi.useFakeTimers();
      const { lobby, hostId, a } = setup();
      sm.addCoHost(lobby.id, hostId, a.id);
      sm.handlePlayerDisconnect(a.id);
      events.length = 0;
      vi.advanceTimersByTime(11 * 60 * 1000);
      sm.processDisconnectedPlayers();
      expect(lobby.coHostIds).toEqual([]);
      expect(lobby.offlinePlayerIds).toEqual([]);
      expect(eventsNamed('session:co_hosts_changed')[0].payload).toMatchObject({
        added: false,
        changedPlayerId: a.id,
      });
    });
  });
});
