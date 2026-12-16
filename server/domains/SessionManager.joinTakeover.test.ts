/**
 * Same-name join takeover regression tests (55.1-17, D-19, S8).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SessionManager } from './SessionManager';
import { ScopedEventBus } from '../events';

describe('SessionManager.joinLobby - same-name takeover (D-19)', () => {
  let sm: SessionManager;

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
  });

  it('returns the host record to the owning socket (Phase 41 guard)', () => {
    const lobby = sm.createLobby('A', 'L');
    const hostId = lobby.hostId;
    const res = sm.joinLobby(lobby.id, 'A', hostId);
    expect(res.player.id).toBe(hostId);
    expect(res.lobby.players).toHaveLength(1);
  });

  it('gives other sockets a new suffixed player and leaves the host alone', () => {
    const lobby = sm.createLobby('A', 'L');
    const hostId = lobby.hostId;
    const second = sm.joinLobby(lobby.id, 'A');
    expect(second.player.id).not.toBe(hostId);
    expect(second.player.name).toBe('A (2)');
    expect(second.player.isHost).toBe(false);
    const third = sm.joinLobby(lobby.id, 'A', second.player.id + 'x');
    expect(third.player.name).toBe('A (3)');
    expect(lobby.hostId).toBe(hostId);
  });

  // Review WR-02: the owning socket's retry is matched by id, not by name.
  it('returns a suffixed joiner its own record on a duplicate join (no phantom)', () => {
    const lobby = sm.createLobby('A', 'L');
    const second = sm.joinLobby(lobby.id, 'A').player;
    expect(second.name).toBe('A (2)');
    const retry = sm.joinLobby(lobby.id, 'A', second.id);
    expect(retry.player.id).toBe(second.id);
    expect(lobby.players).toHaveLength(2);
  });

  it('truncates the base so the suffix fits the 50-char limit', () => {
    const long = 'x'.repeat(50);
    const lobby = sm.createLobby(long, 'L');
    const res = sm.joinLobby(lobby.id, long);
    expect(res.player.name.length).toBeLessThanOrEqual(50);
    expect(res.player.name.endsWith(' (2)')).toBe(true);
  });

  it('does not let a same-name join become a connected co-host', () => {
    const lobby = sm.createLobby('H', 'L');
    const c = sm.joinLobby(lobby.id, 'C').player;
    sm.addCoHost(lobby.id, lobby.hostId, c.id);
    const imp = sm.joinLobby(lobby.id, 'C').player;
    expect(imp.name).toBe('C (2)');
    expect(lobby.coHostIds).not.toContain(imp.id);
    expect(lobby.coHostIds).toContain(c.id);
  });

  it('keeps a disconnected host intact and restorable only by token', () => {
    const lobby = sm.createLobby('A', 'L');
    const hostId = lobby.hostId;
    sm.joinLobby(lobby.id, 'B');
    const disc = sm.handlePlayerDisconnect(hostId)!;
    const res = sm.joinLobby(lobby.id, 'A');
    expect(res.player.name).toBe('A (2)');
    expect(res.player.isHost).toBe(false);
    expect(lobby.hostId).toBe(hostId);
    expect(lobby.players.some((p) => p.id === hostId)).toBe(true);
    const rec = sm.attemptPlayerReconnect(disc.reconnectToken);
    expect(rec.result).toBe('success');
    expect(lobby.hostId).toBe(hostId);
  });

  it('keeps a disconnected co-host and their role', () => {
    const lobby = sm.createLobby('H', 'L');
    const c = sm.joinLobby(lobby.id, 'C').player;
    sm.addCoHost(lobby.id, lobby.hostId, c.id);
    const disc = sm.handlePlayerDisconnect(c.id)!;
    const res = sm.joinLobby(lobby.id, 'C');
    expect(res.player.name).toBe('C (2)');
    expect(lobby.coHostIds).toContain(c.id);
    expect(lobby.players.some((p) => p.id === c.id)).toBe(true);
    sm.attemptPlayerReconnect(disc.reconnectToken);
    expect(lobby.coHostIds).toContain(c.id);
  });

  it('replaces an ordinary disconnected player only after their grace window, keeping avatar and team', () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') });
    try {
      const lobby = sm.createLobby('H', 'L');
      const p = sm.joinLobby(lobby.id, 'P').player;
      p.avatarClass = 'mage' as any;
      p.team = 'qa' as any;
      sm.handlePlayerDisconnect(p.id);
      // Grace expired, but the sweeper has not removed the record yet.
      vi.setSystemTime(Date.now() + 11 * 60 * 1000);
      const res = sm.joinLobby(lobby.id, 'P');
      expect(res.player.name).toBe('P');
      expect(res.player.id).not.toBe(p.id);
      expect(res.player.avatarClass).toBe('mage');
      expect(lobby.players.filter((x) => x.name === 'P')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  // Review WR-03: inside the grace window a token-less same-name join must not
  // evict the player, take their avatar/team, or revoke their reconnect token.
  it('keeps an ordinary disconnected player inside the grace window; their token still works', () => {
    const lobby = sm.createLobby('H', 'L');
    const p = sm.joinLobby(lobby.id, 'P').player;
    p.avatarClass = 'mage' as any;
    p.team = 'qa' as any;
    const disc = sm.handlePlayerDisconnect(p.id)!;
    const imp = sm.joinLobby(lobby.id, 'P').player;
    expect(imp.name).toBe('P (2)');
    expect(imp.avatarClass).toBe('warrior');
    expect(imp.hasSelectedAvatar).toBe(false);
    expect(lobby.players.some((x) => x.id === p.id)).toBe(true);
    const rec = sm.attemptPlayerReconnect(disc.reconnectToken);
    expect(rec.result).toBe('success');
    expect(lobby.players.find((x) => x.id === p.id)?.name).toBe('P');
  });

  it('does not make a joiner host while the host is in the grace window', () => {
    const lobby = sm.createLobby('A', 'L');
    const hostId = lobby.hostId;
    sm.joinLobby(lobby.id, 'B');
    sm.handlePlayerDisconnect(hostId);
    const res = sm.joinLobby(lobby.id, 'New');
    expect(res.player.isHost).toBe(false);
    expect(lobby.hostId).toBe(hostId);
  });

  it('makes the joiner host when hostId points at a missing record', () => {
    const lobby = sm.createLobby('A', 'L');
    lobby.players.length = 0;
    const res = sm.joinLobby(lobby.id, 'New');
    expect(res.player.isHost).toBe(true);
    expect(lobby.hostId).toBe(res.player.id);
  });
});
