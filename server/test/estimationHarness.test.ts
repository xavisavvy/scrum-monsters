import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createEstimationHarness, type EstimationHarness } from './estimationHarness';
import { handleStartBattle } from '../websocket.handlers';
import { eventBus, sessionManager } from '../domains/index';
import { gameState } from '../gameState';

describe('estimation harness (53-01)', () => {
  let h: EstimationHarness;

  beforeEach(() => {
    vi.useFakeTimers();
    h = createEstimationHarness({
      host: { name: 'Host', team: 'developers' },
      players: [
        { name: 'Dev1', team: 'developers' },
        { name: 'Qa1', team: 'qa' },
      ],
      ticketCount: 2,
    });
  });

  afterEach(() => {
    h.dispose();
    vi.useRealTimers();
  });

  it('builds a SessionManager lobby with the requested players, teams and tickets', () => {
    expect(h.lobby.players).toHaveLength(3);
    expect(h.lobby.tickets).toHaveLength(2);
    const team = (name: string) => h.lobby.players.find((p) => p.id === h.ids[name])?.team;
    expect(team('Host')).toBe('developers');
    expect(team('Dev1')).toBe('developers');
    expect(team('Qa1')).toBe('qa');
    expect(gameState.getLobby(h.lobby.id)).toBe(h.lobby);
  });

  it('drives handleStartBattle and records battle_started on the wire', () => {
    handleStartBattle(h.socketFor(h.hostId).socket as never, h.deps);
    expect(h.lobby.gamePhase).toBe('battle');
    expect(h.wire.some((w) => w.event === 'battle_started' && w.room === h.lobby.id)).toBe(true);
  });

  it('bridges eventBus events through the real ClientEventEmitter to the wire', () => {
    eventBus.emit('session:phase_changed', {
      lobbyId: h.lobby.id,
      oldPhase: 'lobby',
      newPhase: 'battle',
    });
    expect(h.wire.some((w) => w.event === 'session:phase_changed')).toBe(true);
  });

  it('join() adds a developers player that gameState also resolves', () => {
    const id = h.join('Late');
    expect(h.lobby.players.find((p) => p.id === id)?.team).toBe('developers');
    expect(gameState.getLobbyByPlayerId(id)).toBe(h.lobby);
  });

  it('dispose() destroys the lobby', () => {
    const id = h.lobby.id;
    h.dispose();
    expect(sessionManager.getLobby(id)).toBeFalsy();
    expect(h.wire).toHaveLength(0);
  });
});
