/**
 * SessionManager game mode tests (Phase 56). Plan 56-04 extends this file.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SessionManager } from './SessionManager';
import { ScopedEventBus } from '../events';
import { PlayerNotFoundError, PlayerNotHostError, SessionError } from '../errors/SessionErrors';

describe('SessionManager - createLobby gameMode', () => {
  let sm: SessionManager;

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
  });

  it('defaults to a battle lobby', () => {
    expect(sm.createLobby('Host', 'L').gameMode).toBe('battle');
  });

  it('creates a simple lobby when asked', () => {
    expect(sm.createLobby('Host', 'L', { gameMode: 'simple' }).gameMode).toBe('simple');
  });
});

describe('SessionManager - updateGameMode', () => {
  let sm: SessionManager;

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
  });

  function setup() {
    const lobby = sm.createLobby('Host', 'L');
    const a = sm.joinLobby(lobby.id, 'Alice').player;
    const b = sm.joinLobby(lobby.id, 'Bob').player;
    return { lobby, hostId: lobby.hostId, a, b };
  }

  it('lets the host switch battle -> simple in the lobby', () => {
    const { lobby, hostId } = setup();
    const r = sm.updateGameMode(hostId, 'simple');
    expect(r.changed).toBe(true);
    expect(r.lobby.gameMode).toBe('simple');
    expect(lobby.gameMode).toBe('simple');
  });

  it('lets a co-host switch', () => {
    const { lobby, hostId, a } = setup();
    sm.addCoHost(lobby.id, hostId, a.id);
    expect(sm.updateGameMode(a.id, 'simple').lobby.gameMode).toBe('simple');
  });

  it('rejects a plain player and leaves the mode unchanged', () => {
    const { lobby, b } = setup();
    expect(() => sm.updateGameMode(b.id, 'simple')).toThrow(PlayerNotHostError);
    expect(lobby.gameMode).toBe('battle');
  });

  it.each(['battle', 'discussion', 'victory'] as const)('locks the mode in phase %s', (phase) => {
    const { lobby, hostId } = setup();
    lobby.gamePhase = phase;
    try {
      sm.updateGameMode(hostId, 'simple');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(SessionError);
      expect((e as SessionError).code).toBe('GAME_MODE_LOCKED');
      expect((e as SessionError).message).toBe('Mode can only be changed in the lobby.');
    }
    expect(lobby.gameMode).toBe('battle');
  });

  it('unlocks again once the lobby is back in the lobby phase', () => {
    const { lobby, hostId } = setup();
    lobby.gamePhase = 'battle';
    expect(() => sm.updateGameMode(hostId, 'simple')).toThrow(SessionError);
    lobby.gamePhase = 'lobby';
    expect(sm.updateGameMode(hostId, 'simple').changed).toBe(true);
  });

  it('is a no-op for the current mode and keeps Ready flags', () => {
    const { lobby, hostId, a } = setup();
    lobby.players.find((p) => p.id === a.id)!.isReady = true;
    const r = sm.updateGameMode(hostId, 'battle');
    expect(r.changed).toBe(false);
    expect(r.clearedReadyIds).toEqual([]);
    expect(lobby.players.find((p) => p.id === a.id)!.isReady).toBe(true);
  });

  it('clears Ready for exactly the ready players on a real switch', () => {
    const { lobby, hostId, a, b } = setup();
    lobby.players.find((p) => p.id === a.id)!.isReady = true;
    lobby.players.find((p) => p.id === b.id)!.isReady = true;
    const r = sm.updateGameMode(hostId, 'simple');
    expect(r.clearedReadyIds.sort()).toEqual([a.id, b.id].sort());
    expect(lobby.players.every((p) => !p.isReady)).toBe(true);
  });

  it('throws PlayerNotFoundError for an unknown player', () => {
    setup();
    expect(() => sm.updateGameMode('nobody', 'simple')).toThrow(PlayerNotFoundError);
  });
});
