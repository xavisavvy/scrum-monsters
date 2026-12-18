/**
 * StatsTracker Unit Tests (TDD)
 *
 * Tests event-driven stats tracking and session summary aggregation.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StatsTracker } from './StatsTracker';
import { ScopedEventBus } from '../events';
import type { IStorage } from '../storage';

describe('StatsTracker', () => {
  let tracker: StatsTracker;
  let eventBus: ScopedEventBus;
  let storage: IStorage;
  let getUserId: (lobbyId: string, playerId: string) => number | undefined;
  let emittedEvents: Record<string, any[]>;

  beforeEach(() => {
    eventBus = new ScopedEventBus();
    emittedEvents = {};

    // Spy on event emissions
    const originalEmit = eventBus.emit.bind(eventBus);
    eventBus.emit = ((event: any, payload: any) => {
      if (!emittedEvents[event]) {
        emittedEvents[event] = [];
      }
      emittedEvents[event].push(payload);
      return originalEmit(event, payload);
    }) as typeof eventBus.emit;

    // Mock storage
    storage = {
      incrementUserStat: vi.fn().mockResolvedValue(undefined),
      updateUserStats: vi.fn().mockResolvedValue(undefined),
      getUserStats: vi.fn().mockResolvedValue(undefined),
    } as any;

    // Mock getUserId
    getUserId = vi.fn((lobbyId: string, playerId: string) => {
      // Return userId as hash of playerId for testing
      return parseInt(playerId.replace(/\D/g, '')) || 1;
    });

    tracker = new StatsTracker({
      eventBus,
      storage,
      getUserId,
    });
  });

  // =============================================================================
  // Vote Tracking (4 tests)
  // =============================================================================

  describe('Vote Tracking', () => {
    it('handleVoteCast increments totalVotes in session summary', () => {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });

      const summary = tracker.getSessionSummary('lobby1', 'player1');
      expect(summary).toBeDefined();
      expect(summary!.totalVotes).toBe(1);
    });

    it('handleVoteCast calls persistStat for totalVotes', () => {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });

      expect(storage.incrementUserStat).toHaveBeenCalledWith(
        expect.any(Number),
        'totalVotes',
        1
      );
    });

    it('multiple votes accumulate correctly', () => {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 8,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 3,
        team: 'developers',
      });

      const summary = tracker.getSessionSummary('lobby1', 'player1');
      expect(summary!.totalVotes).toBe(3);
    });
  });

  // =============================================================================
  // Consensus Tracking (2 tests)
  // =============================================================================

  describe('Consensus Tracking', () => {
    it('handleConsensus increments consensusCount for each voter', () => {
      // First cast votes
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player2',
        vote: 5,
        team: 'developers',
      });

      // Then trigger consensus
      eventBus.emit('estimation:full_consensus_reached', {
        lobbyId: 'lobby1',
        ticketId: 'ticket1',
      });

      const summary1 = tracker.getSessionSummary('lobby1', 'player1');
      const summary2 = tracker.getSessionSummary('lobby1', 'player2');

      expect(summary1!.consensusCount).toBe(1);
      expect(summary2!.consensusCount).toBe(1);
    });

    it('credits only the payload voterIds, not voters from earlier tickets', () => {
      eventBus.emit('estimation:vote_cast', { lobbyId: 'lobby1', playerId: 'player1', vote: 5, team: 'developers' });
      eventBus.emit('estimation:vote_cast', { lobbyId: 'lobby1', playerId: 'player2', vote: 5, team: 'developers' });

      eventBus.emit('estimation:full_consensus_reached', {
        lobbyId: 'lobby1',
        ticketId: 'ticket2',
        voterIds: ['player2'],
      });

      expect(tracker.getSessionSummary('lobby1', 'player1')!.consensusCount).toBe(0);
      expect(tracker.getSessionSummary('lobby1', 'player2')!.consensusCount).toBe(1);
    });

    it('consensusRate computed correctly at session end', () => {
      // Cast 3 votes for player1, 2 in consensus
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:full_consensus_reached', {
        lobbyId: 'lobby1',
        ticketId: 'ticket1',
      });

      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 8,
        team: 'developers',
      });
      eventBus.emit('estimation:full_consensus_reached', {
        lobbyId: 'lobby1',
        ticketId: 'ticket2',
      });

      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 3,
        team: 'developers',
      });
      // No consensus on third vote

      // Trigger phase change to game_over
      eventBus.emit('session:phase_changed', {
        lobbyId: 'lobby1',
        oldPhase: 'battle',
        newPhase: 'game_over',
      });

      // Should have called updateUserStats with consensusRate = 2/3 * 100 = 66.66...
      expect(storage.updateUserStats).toHaveBeenCalledWith(
        expect.any(Number),
        expect.objectContaining({
          consensusRate: expect.any(Number),
        })
      );

      // Verify the rate is close to 66.67
      const calls = (storage.updateUserStats as any).mock.calls;
      const rateCall = calls.find((c: any) => c[1].consensusRate !== undefined);
      expect(rateCall).toBeDefined();
      expect(rateCall[1].consensusRate).toBeGreaterThan(66);
      expect(rateCall[1].consensusRate).toBeLessThan(67);
    });
  });

  // =============================================================================
  // Combat Tracking (5 tests)
  // =============================================================================

  describe('Combat Tracking', () => {
    it('ignores combo damage credited to a combo: source', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'lobby1',
        playerId: 'combo:consensus_ultimate',
        damage: 750,
        bossHealth: 250,
      });

      expect(tracker.getSessionSummary('lobby1', 'combo:consensus_ultimate')).toBeFalsy();
    });

    it('handleBossDamage increments totalDamageDealt by damage amount', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        damage: 25,
        bossHealth: 475,
      });

      const summary = tracker.getSessionSummary('lobby1', 'player1');
      expect(summary!.totalDamageDealt).toBe(25);
    });

    it('handleBossDefeated increments bossesDefeated for all session players', () => {
      // First, make sure some players have session data
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player2',
        vote: 5,
        team: 'developers',
      });

      // Now defeat boss
      eventBus.emit('combat:boss_defeated', {
        lobbyId: 'lobby1',
        bossId: 'bug-hydra',
      });

      const summary1 = tracker.getSessionSummary('lobby1', 'player1');
      const summary2 = tracker.getSessionSummary('lobby1', 'player2');

      expect(summary1!.bossesDefeated).toBe(1);
      expect(summary2!.bossesDefeated).toBe(1);
    });

    it('handleRevival increments revives for the reviver player', () => {
      eventBus.emit('combat:player_revived', {
        lobbyId: 'lobby1',
        playerId: 'player2', // The downed player
        reviverId: 'player1', // The reviver
        newHp: 50,
      });

      const summary = tracker.getSessionSummary('lobby1', 'player1');
      expect(summary!.revives).toBe(1);
    });

    it('handleDeath increments deaths for downed player', () => {
      eventBus.emit('combat:player_permanently_downed', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        message: 'Player1 has been defeated',
      });

      const summary = tracker.getSessionSummary('lobby1', 'player1');
      expect(summary!.deaths).toBe(1);
    });

    it('fire-and-forget persistence called for each combat stat', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        damage: 25,
        bossHealth: 475,
      });

      expect(storage.incrementUserStat).toHaveBeenCalledWith(
        expect.any(Number),
        'totalDamageDealt',
        25
      );

      eventBus.emit('combat:player_revived', {
        lobbyId: 'lobby1',
        playerId: 'player2',
        reviverId: 'player1',
        newHp: 50,
      });

      expect(storage.incrementUserStat).toHaveBeenCalledWith(
        expect.any(Number),
        'revivesPerformed',
        1
      );

      eventBus.emit('combat:player_permanently_downed', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        message: 'Defeated',
      });

      expect(storage.incrementUserStat).toHaveBeenCalledWith(
        expect.any(Number),
        'totalDeaths',
        1
      );
    });
  });

  // =============================================================================
  // Session Summary (3 tests)
  // =============================================================================

  describe('Session Summary', () => {
    it('handlePhaseChange emits stats:session_complete at game_over', () => {
      // Create some session data
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });

      // Clear emitted events
      emittedEvents = {};

      // Trigger phase change to game_over
      eventBus.emit('session:phase_changed', {
        lobbyId: 'lobby1',
        oldPhase: 'battle',
        newPhase: 'game_over',
      });

      expect(emittedEvents['stats:session_complete']).toBeDefined();
      expect(emittedEvents['stats:session_complete'].length).toBe(1);
      expect(emittedEvents['stats:session_complete'][0].lobbyId).toBe('lobby1');
      expect(emittedEvents['stats:session_complete'][0].summaries).toBeDefined();
    });

    it('handlePhaseChange emits stats:session_complete at victory', () => {
      // Create some session data
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });

      // Clear emitted events
      emittedEvents = {};

      // Trigger phase change to victory
      eventBus.emit('session:phase_changed', {
        lobbyId: 'lobby1',
        oldPhase: 'battle',
        newPhase: 'victory',
      });

      expect(emittedEvents['stats:session_complete']).toBeDefined();
      expect(emittedEvents['stats:session_complete'][0].lobbyId).toBe('lobby1');
    });

    it('session summary contains correct aggregated values', () => {
      // Create diverse session data
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 8,
        team: 'developers',
      });

      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        damage: 50,
        bossHealth: 450,
      });

      eventBus.emit('combat:player_revived', {
        lobbyId: 'lobby1',
        playerId: 'player2',
        reviverId: 'player1',
        newHp: 50,
      });

      eventBus.emit('combat:player_permanently_downed', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        message: 'Defeated',
      });

      const summary = tracker.getSessionSummary('lobby1', 'player1');
      expect(summary).toBeDefined();
      expect(summary!.totalVotes).toBe(2);
      expect(summary!.totalDamageDealt).toBe(50);
      expect(summary!.revives).toBe(1);
      expect(summary!.deaths).toBe(1);
    });
  });

  // =============================================================================
  // Cleanup (2 tests)
  // =============================================================================

  describe('Cleanup', () => {
    it('cleanupLobby removes all session data', () => {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });

      tracker.cleanupLobby('lobby1');

      const summary = tracker.getSessionSummary('lobby1', 'player1');
      expect(summary).toBeNull();
    });

    it("cleanupLobby doesn't affect other lobbies", () => {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby2',
        playerId: 'player1',
        vote: 8,
        team: 'developers',
      });

      tracker.cleanupLobby('lobby1');

      const summary1 = tracker.getSessionSummary('lobby1', 'player1');
      const summary2 = tracker.getSessionSummary('lobby2', 'player1');

      expect(summary1).toBeNull();
      expect(summary2).toBeDefined();
      expect(summary2!.totalVotes).toBe(1);
    });
  });

  // =============================================================================
  // Party wipe deaths and per-game reset (Phase 55 walkthrough, stop 6)
  // =============================================================================

  describe('Party wipe deaths', () => {
    function buildWith(downed: string[]) {
      const bus = new ScopedEventBus();
      const summaries: any[] = [];
      bus.on('stats:session_complete', (p: any) => { summaries.push(p.summaries); });
      const t = new StatsTracker({ eventBus: bus, storage, getUserId, getDownedPlayerIds: () => downed });
      return { bus, t, summaries };
    }

    it('counts a death for each player still downed when the battle ends in game_over', () => {
      const { bus, t, summaries } = buildWith(['player1', 'player2']);
      bus.emit('session:phase_changed', { lobbyId: 'lobby1', oldPhase: 'battle', newPhase: 'game_over' });

      expect(t.getSessionSummary('lobby1', 'player1')!.deaths).toBe(1);
      expect(t.getSessionSummary('lobby1', 'player2')!.deaths).toBe(1);
      // The summary sent with the phase change already carries the deaths.
      expect(summaries[0].player1.deaths).toBe(1);
      expect(storage.incrementUserStat).toHaveBeenCalledWith(1, 'totalDeaths', 1);
    });

    it('does not count the death again when the down timer fires after game_over', () => {
      const { bus, t } = buildWith(['player1']);
      bus.emit('session:phase_changed', { lobbyId: 'lobby1', oldPhase: 'battle', newPhase: 'game_over' });
      bus.emit('combat:player_permanently_downed', { lobbyId: 'lobby1', playerId: 'player1', message: 'ghost' });

      expect(t.getSessionSummary('lobby1', 'player1')!.deaths).toBe(1);
    });

    it('does not count downed players on victory', () => {
      const { bus, t } = buildWith(['player1']);
      bus.emit('estimation:vote_cast', { lobbyId: 'lobby1', playerId: 'player1', vote: 5, team: 'developers' });
      bus.emit('session:phase_changed', { lobbyId: 'lobby1', oldPhase: 'discussion', newPhase: 'victory' });

      expect(t.getSessionSummary('lobby1', 'player1')!.deaths).toBe(0);
    });
  });

  describe('resetSession', () => {
    it('starts the next game in the lobby from zero', () => {
      eventBus.emit('estimation:vote_cast', { lobbyId: 'lobby1', playerId: 'player1', vote: 5, team: 'developers' });
      tracker.resetSession('lobby1');
      eventBus.emit('estimation:vote_cast', { lobbyId: 'lobby1', playerId: 'player1', vote: 3, team: 'developers' });

      expect(tracker.getSessionSummary('lobby1', 'player1')!.totalVotes).toBe(1);
    });

    it('leaves other lobbies alone', () => {
      eventBus.emit('estimation:vote_cast', { lobbyId: 'lobby2', playerId: 'player1', vote: 5, team: 'developers' });
      tracker.resetSession('lobby1');

      expect(tracker.getSessionSummary('lobby2', 'player1')!.totalVotes).toBe(1);
    });
  });

  // =============================================================================
  // Additional: getVoters tracking
  // =============================================================================

  describe('Consensus voter tracking', () => {
    it('tracks voters correctly for consensus event', () => {
      // Setup: need to track who has voted
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player1',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player2',
        vote: 5,
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId: 'player3',
        vote: 5,
        team: 'developers',
      });

      // Emit consensus - this should increment consensusCount for all voters
      eventBus.emit('estimation:full_consensus_reached', {
        lobbyId: 'lobby1',
        ticketId: 'ticket1',
      });

      const summary1 = tracker.getSessionSummary('lobby1', 'player1');
      const summary2 = tracker.getSessionSummary('lobby1', 'player2');
      const summary3 = tracker.getSessionSummary('lobby1', 'player3');

      expect(summary1!.consensusCount).toBe(1);
      expect(summary2!.consensusCount).toBe(1);
      expect(summary3!.consensusCount).toBe(1);
    });
  });

  // ===========================================================================
  // D-24: voting speed
  // ===========================================================================

  describe('D-24: voting speed', () => {
    const cast = (playerId: string, extra: Record<string, number> = {}) =>
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'lobby1',
        playerId,
        vote: 5,
        team: 'developers',
        ...extra,
      });

    it('averages (votedAt - votingStartedAt) across rounds', () => {
      cast('p1', { votingStartedAt: 0, votedAt: 2000 });
      cast('p1', { votingStartedAt: 10_000, votedAt: 14_000 });
      const s = tracker.getSessionSummary('lobby1', 'p1');
      expect(s!.averageVotingSpeedMs).toBe(3000);
      expect(s!.totalVotes).toBe(2);
    });

    it('keeps speeds per player', () => {
      cast('p1', { votingStartedAt: 0, votedAt: 2000 });
      cast('p2', { votingStartedAt: 0, votedAt: 1000 });
      expect(tracker.getSessionSummary('lobby1', 'p1')!.averageVotingSpeedMs).toBe(2000);
      expect(tracker.getSessionSummary('lobby1', 'p2')!.averageVotingSpeedMs).toBe(1000);
    });

    it('counts a vote without timestamps but adds no speed sample', () => {
      cast('p1');
      const s = tracker.getSessionSummary('lobby1', 'p1');
      expect(s!.totalVotes).toBe(1);
      expect(s!.averageVotingSpeedMs).toBe(0);
    });

    it('ignores a sample where votedAt < votingStartedAt', () => {
      cast('p1', { votingStartedAt: 5000, votedAt: 4000 });
      expect(tracker.getSessionSummary('lobby1', 'p1')!.averageVotingSpeedMs).toBe(0);
    });

    it('rounds the average to whole milliseconds', () => {
      cast('p1', { votingStartedAt: 0, votedAt: 1 });
      cast('p1', { votingStartedAt: 0, votedAt: 2 });
      expect(tracker.getSessionSummary('lobby1', 'p1')!.averageVotingSpeedMs).toBe(2);
    });

    it('resetSession clears old samples', () => {
      cast('p1', { votingStartedAt: 0, votedAt: 9000 });
      tracker.resetSession('lobby1');
      cast('p1', { votingStartedAt: 0, votedAt: 500 });
      expect(tracker.getSessionSummary('lobby1', 'p1')!.averageVotingSpeedMs).toBe(500);
    });

    it('persists the average on victory only for players with samples', async () => {
      cast('p1', { votingStartedAt: 0, votedAt: 2000 });
      cast('p2');
      eventBus.emit('session:phase_changed', { lobbyId: 'lobby1', oldPhase: 'discussion', newPhase: 'victory' });
      await vi.waitFor(() => expect(storage.updateUserStats).toHaveBeenCalledTimes(2));
      const calls = (storage.updateUserStats as any).mock.calls;
      const p1 = calls.find((c: any[]) => c[0] === 1)![1];
      const p2 = calls.find((c: any[]) => c[0] === 2)![1];
      expect(p1.averageVotingSpeedMs).toBe(2000);
      expect('averageVotingSpeedMs' in p2).toBe(false);
    });

    it('carries the average in stats:session_complete', () => {
      cast('p1', { votingStartedAt: 0, votedAt: 2000 });
      eventBus.emit('session:phase_changed', { lobbyId: 'lobby1', oldPhase: 'discussion', newPhase: 'victory' });
      expect(emittedEvents['stats:session_complete'][0].summaries['p1'].averageVotingSpeedMs).toBe(2000);
    });

    // WR-03: the stored column is lifetime, so the session average is blended in.
    describe('lifetime blending (WR-03)', () => {
      const victory = () =>
        eventBus.emit('session:phase_changed', { lobbyId: 'lobby1', oldPhase: 'discussion', newPhase: 'victory' });
      const persisted = (userId: number) =>
        (storage.updateUserStats as any).mock.calls.filter((c: any[]) => c[0] === userId).map((c: any[]) => c[1]);

      it('weights the stored average by the vote count from before this session', async () => {
        // 50 earlier votes at 4000ms; this session adds 1 vote at 30000ms.
        // totalVotes already includes the session vote by the time the phase changes.
        (storage.getUserStats as any).mockResolvedValue({ averageVotingSpeedMs: 4000, totalVotes: 51 });
        cast('p1', { votingStartedAt: 0, votedAt: 30_000 });
        victory();
        await vi.waitFor(() => expect(persisted(1)).toHaveLength(1));
        // (4000 * 50 + 30000 * 1) / 51 = 4509.8
        expect(persisted(1)[0].averageVotingSpeedMs).toBe(4510);
      });

      it('uses the session value when there is no previous average', async () => {
        (storage.getUserStats as any).mockResolvedValue({ averageVotingSpeedMs: 0, totalVotes: 2 });
        cast('p1', { votingStartedAt: 0, votedAt: 2000 });
        cast('p1', { votingStartedAt: 0, votedAt: 4000 });
        victory();
        await vi.waitFor(() => expect(persisted(1)).toHaveLength(1));
        expect(persisted(1)[0].averageVotingSpeedMs).toBe(3000);
      });

      it('uses the session value when the player had no previous votes', async () => {
        (storage.getUserStats as any).mockResolvedValue({ averageVotingSpeedMs: 9999, totalVotes: 1 });
        cast('p1', { votingStartedAt: 0, votedAt: 2000 });
        victory();
        await vi.waitFor(() => expect(persisted(1)).toHaveLength(1));
        expect(persisted(1)[0].averageVotingSpeedMs).toBe(2000);
      });

      it('does not double-count when the same session persists twice', async () => {
        (storage.getUserStats as any).mockResolvedValue({ averageVotingSpeedMs: 4000, totalVotes: 51 });
        cast('p1', { votingStartedAt: 0, votedAt: 30_000 });
        victory();
        await vi.waitFor(() => expect(persisted(1)).toHaveLength(1));
        // Storage now holds the blended value; a second victory must reuse the baseline.
        (storage.getUserStats as any).mockResolvedValue({ averageVotingSpeedMs: 4510, totalVotes: 51 });
        victory();
        await vi.waitFor(() => expect(persisted(1)).toHaveLength(2));
        expect(persisted(1)[1].averageVotingSpeedMs).toBe(4510);
      });
    });
  });
});
