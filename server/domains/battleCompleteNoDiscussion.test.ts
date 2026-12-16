/**
 * Hotfix 2026-12-11: the consensus countdown crashed the server.
 *
 * Since 00a74e8 the live reveal emits estimation:full_consensus_reached, so
 * CombatManager's 10s consensus countdown runs in real games and ends with
 * combat:battle_complete. EstimationManager used to answer that by starting
 * its own discussion: on ticket 1 it threw inside a timer and killed the
 * process (E2E run 48805953005); on later tickets its discussion timer emitted
 * estimation:discussion_ended, which pushed the lobby to next_level.
 *
 * EstimationManager is gone and gameState drives discussion, so
 * battle_complete must never end or start a discussion on its own. Since D-17 (Phase 63) it only
 * releases an auto-advance countdown that a consensus team attack was holding back
 * (EstimationManager.handleTeamAttackResolved, a no-op when nothing is pending).
 */
import { describe, it, expect } from 'vitest';
import { eventBus } from './index.js';

const lobbyId = 'BCND01';

describe('combat:battle_complete does not end or start a discussion', () => {
  it('does not throw', () => {
    expect(() => eventBus.emit('combat:battle_complete', { lobbyId })).not.toThrow();
  });

  it('does not emit estimation:discussion_ended', () => {
    const ended: unknown[] = [];
    const listener = (p: { lobbyId: string }) => {
      if (p.lobbyId === lobbyId) ended.push(p);
    };
    eventBus.on('estimation:discussion_ended', listener);
    try {
      eventBus.emit('combat:battle_complete', { lobbyId });
    } finally {
      eventBus.off('estimation:discussion_ended', listener);
    }
    expect(ended).toEqual([]);
  });
});
