/**
 * Hotfix 2026-12-11: the consensus countdown crashed the server.
 *
 * Since 00a74e8 the live reveal emits estimation:full_consensus_reached, so
 * CombatManager's 10s consensus countdown runs in real games. When it ends,
 * CombatManager emits combat:battle_complete. EstimationManager (the unused
 * parallel estimation model) answered that by starting its own discussion:
 * - on ticket 1 it has no estimation, so startDiscussionPhase threw inside a
 *   timer and the uncaught exception killed the process (E2E run 48805953005);
 * - on later tickets it started a 2-minute discussion timer whose expiry emits
 *   estimation:discussion_ended, which websocket.ts treats as "ticket done"
 *   and pushes the lobby to next_level/victory behind the host's back.
 *
 * Live discussion is driven by gameState, so EstimationManager must ignore
 * combat:battle_complete.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { eventBus, estimationManager } from './index.js';

const lobbyId = 'BCND01';

afterEach(() => {
  estimationManager.cleanupLobby(lobbyId);
});

describe('combat:battle_complete does not start an EstimationManager discussion', () => {
  it('does not throw when the lobby has no estimation (ticket 1)', () => {
    expect(() => eventBus.emit('combat:battle_complete', { lobbyId })).not.toThrow();
  });

  it('does not start a discussion timer when an estimation exists (ticket 2+)', () => {
    estimationManager.startEstimation(lobbyId, 't2');
    const started: unknown[] = [];
    const listener = (p: { lobbyId: string }) => {
      if (p.lobbyId === lobbyId) started.push(p);
    };
    eventBus.on('estimation:discussion_timer_started', listener);
    try {
      eventBus.emit('combat:battle_complete', { lobbyId });
    } finally {
      eventBus.off('estimation:discussion_timer_started', listener);
    }
    expect(started).toEqual([]);
  });
});
