/**
 * handleUpdateGameMode unit tests (Phase 56-04).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { handleUpdateGameMode, GAME_MODE_ERRORS } from './websocket.handlers';
import { SessionManager } from './domains/SessionManager';
import { ScopedEventBus } from './events';
import { makeMockSocket } from './test/makeMockSocket';

describe('handleUpdateGameMode', () => {
  let sm: SessionManager;
  let emitFineGrained: ReturnType<typeof vi.fn>;
  let cleanupLobby: ReturnType<typeof vi.fn>;

  function setup() {
    const lobby = sm.createLobby('Host', 'L');
    const a = sm.joinLobby(lobby.id, 'Alice').player;
    const b = sm.joinLobby(lobby.id, 'Bob').player;
    const { socket, emitted } = makeMockSocket();
    const deps = () => ({
      sessionManager: sm,
      combatManager: { cleanupLobby },
      emitFineGrained,
    });
    const run = (playerId: string | undefined, data: any) => {
      socket.data = playerId ? { playerId, lobbyId: lobby.id } : {};
      handleUpdateGameMode(socket as any, data, deps() as any);
    };
    return { lobby, a, b, emitted, run, hostId: lobby.hostId };
  }

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
    emitFineGrained = vi.fn();
    cleanupLobby = vi.fn();
  });

  it('battle -> simple broadcasts settings, ready clears, and cleans combat', () => {
    const { lobby, a, run, hostId } = setup();
    lobby.players.find((p) => p.id === a.id)!.isReady = true;
    run(hostId, { gameMode: 'simple' });
    expect(emitFineGrained).toHaveBeenNthCalledWith(1, lobby.id, 'session:settings_updated', {
      gameMode: 'simple',
      changedByName: 'Host',
    });
    expect(emitFineGrained).toHaveBeenCalledWith(lobby.id, 'session:player_ready_changed', {
      playerId: a.id,
      isReady: false,
    });
    expect(emitFineGrained).toHaveBeenCalledTimes(2);
    expect(cleanupLobby).toHaveBeenCalledTimes(1);
    expect(cleanupLobby).toHaveBeenCalledWith(lobby.id);
  });

  it('simple -> battle does not clean combat', () => {
    const { lobby, run, hostId } = setup();
    lobby.gameMode = 'simple';
    run(hostId, { gameMode: 'battle' });
    expect(emitFineGrained).toHaveBeenCalledTimes(1);
    expect(cleanupLobby).not.toHaveBeenCalled();
  });

  it('same mode is a silent no-op', () => {
    const { emitted, run, hostId } = setup();
    run(hostId, { gameMode: 'battle' });
    expect(emitFineGrained).not.toHaveBeenCalled();
    expect(cleanupLobby).not.toHaveBeenCalled();
    expect(emitted.find((e) => e.event === 'game_error')).toBeUndefined();
  });

  it('locked outside the lobby phase', () => {
    const { lobby, emitted, run, hostId } = setup();
    lobby.gamePhase = 'battle';
    run(hostId, { gameMode: 'simple' });
    expect(emitFineGrained).not.toHaveBeenCalled();
    expect(emitted.find((e) => e.event === 'game_error')?.data).toMatchObject({
      message: GAME_MODE_ERRORS.locked,
      code: 'game_mode_locked',
    });
  });

  it('forbidden for a plain player', () => {
    const { b, emitted, run } = setup();
    run(b.id, { gameMode: 'simple' });
    expect(emitFineGrained).not.toHaveBeenCalled();
    expect(emitted.find((e) => e.event === 'game_error')?.data).toMatchObject({
      message: 'Only the host or a co-host can change the game mode.',
      code: 'game_mode_forbidden',
    });
  });

  it('fails generically without a player id or on unexpected errors', () => {
    const { emitted, run } = setup();
    run(undefined, { gameMode: 'simple' });
    expect(emitted.find((e) => e.event === 'game_error')?.data).toMatchObject({
      message: "Couldn't change the game mode. Try again.",
      code: 'game_mode_failed',
    });
  });

  it('ignores a playerId in the payload', () => {
    const { lobby, b, run } = setup();
    run(b.id, { gameMode: 'simple', playerId: lobby.hostId });
    expect(lobby.gameMode).toBe('battle');
  });
});
