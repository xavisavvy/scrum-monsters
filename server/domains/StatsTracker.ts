/**
 * StatsTracker Domain
 *
 * Tracks lifetime statistics and session summaries via event-driven architecture.
 * Subscribes to estimation and combat events, updates per-lobby session summaries,
 * and persists stats to storage with fire-and-forget pattern.
 *
 * Responsibilities:
 * - Track per-session stats (votes, consensus, damage, revives, deaths)
 * - Calculate derived stats (consensus rate, average voting speed)
 * - Emit session_complete event at game over/victory
 * - Fire-and-forget persistence to storage
 */

import type { ScopedEventBus } from '../events';
import type { IStorage } from '../storage';
import type { SessionSummary, StatsSessionCompletePayload } from '../../shared/statsTypes';
import { createEmptySessionSummary } from '../../shared/statsTypes';
import { dbLogger } from '../logger.js';
import type {
  EstimationVoteCastPayload,
  EstimationFullConsensusReachedPayload,
  CombatBossDamagedPayload,
  CombatBossDefeatedPayload,
  CombatPlayerRevivedPayload,
  CombatPlayerPermanentlyDownedPayload,
  SessionPhaseChangedPayload,
  SessionLobbyDestroyedPayload,
} from '../events/eventTypes';

/**
 * Dependencies required by StatsTracker
 */
export interface StatsTrackerDeps {
  eventBus: ScopedEventBus;
  storage: IStorage | null; // Nullable for in-memory mode
  getUserId: (lobbyId: string, playerId: string) => number | undefined;
  /**
   * Players still downed (not yet ghosts) in the lobby's battle. Read when the
   * battle ends in game_over: the party wipe ends the battle before any down
   * timer runs out, so those players never reach player_permanently_downed.
   */
  getDownedPlayerIds?: (lobbyId: string) => string[];
}

/**
 * StatsTracker manages lifetime statistics and session summaries
 */
export class StatsTracker {
  private readonly eventBus: ScopedEventBus;
  private readonly storage: IStorage | null;
  private readonly getUserId: (lobbyId: string, playerId: string) => number | undefined;
  private readonly getDownedPlayerIds: (lobbyId: string) => string[];

  // State: Map<lobbyId, Map<playerId, SessionSummary>>
  private sessionStats = new Map<string, Map<string, SessionSummary>>();

  // Track voters per lobby for consensus events
  private lobbyVoters = new Map<string, Set<string>>();

  // D-24: per-player voting speed samples (lobbyId -> playerId -> sum and count of ms)
  private votingSpeedSamples = new Map<string, Map<string, { totalMs: number; count: number }>>();

  // WR-03: lifetime voting-speed average and vote count as they stood before
  // this session's first persist, so a later persist in the same session
  // (several victories) blends against the same baseline instead of double-counting.
  private speedBaselines = new Map<string, Map<string, { avgMs: number; votes: number }>>();

  // Players whose death was counted when their battle ended in game_over, so
  // the down timer that may still fire afterwards does not count it again.
  private deathsCountedAtGameOver = new Map<string, Set<string>>();

  constructor(deps: StatsTrackerDeps) {
    this.eventBus = deps.eventBus;
    this.storage = deps.storage ?? null;
    this.getUserId = deps.getUserId;
    this.getDownedPlayerIds = deps.getDownedPlayerIds ?? (() => []);

    // Subscribe to events
    this.setupEventSubscriptions();
  }

  /**
   * Setup event subscriptions for stats tracking
   */
  private setupEventSubscriptions(): void {
    // Estimation events
    this.eventBus.on('estimation:vote_cast', this.handleVoteCast.bind(this));
    this.eventBus.on('estimation:full_consensus_reached', this.handleConsensus.bind(this));

    // Combat events
    this.eventBus.on('combat:boss_damaged', this.handleBossDamage.bind(this));
    this.eventBus.on('combat:boss_defeated', this.handleBossDefeated.bind(this));
    this.eventBus.on('combat:player_revived', this.handleRevival.bind(this));
    this.eventBus.on('combat:player_permanently_downed', this.handleDeath.bind(this));

    // Session events
    this.eventBus.on('session:phase_changed', this.handlePhaseChange.bind(this));
    this.eventBus.on('session:lobby_destroyed', this.handleLobbyDestroyed.bind(this));
  }

  /**
   * Handle vote cast event - increment totalVotes
   */
  private handleVoteCast(payload: EstimationVoteCastPayload): void {
    const { lobbyId, playerId } = payload;

    // Get or create session summary
    const summary = this.getOrCreateSessionSummary(lobbyId, playerId);

    // Increment totalVotes
    summary.totalVotes++;

    // D-24: one speed sample per player per round (vote_cast fires on the
    // first vote only). Timestamps are optional, so older emitters add none.
    const { votingStartedAt, votedAt } = payload;
    if (
      typeof votingStartedAt === 'number' &&
      typeof votedAt === 'number' &&
      votedAt >= votingStartedAt
    ) {
      let lobbySamples = this.votingSpeedSamples.get(lobbyId);
      if (!lobbySamples) {
        lobbySamples = new Map();
        this.votingSpeedSamples.set(lobbyId, lobbySamples);
      }
      const sample = lobbySamples.get(playerId) ?? { totalMs: 0, count: 0 };
      sample.totalMs += votedAt - votingStartedAt;
      sample.count++;
      lobbySamples.set(playerId, sample);
      summary.averageVotingSpeedMs = Math.round(sample.totalMs / sample.count);
    }

    // Track voter for consensus events
    let voters = this.lobbyVoters.get(lobbyId);
    if (!voters) {
      voters = new Set();
      this.lobbyVoters.set(lobbyId, voters);
    }
    voters.add(playerId);

    // Fire-and-forget: persist totalVotes increment
    this.persistStat(lobbyId, playerId, 'totalVotes', 1).catch(() => {
      // Error already logged in persistStat
    });
  }

  /**
   * Handle consensus reached event - increment consensusCount for all voters
   */
  private handleConsensus(payload: EstimationFullConsensusReachedPayload): void {
    const { lobbyId } = payload;

    // This round's voters when the emitter sends them (the live reveal does);
    // lobbyVoters spans the whole session, so it would also credit players who
    // voted only on earlier tickets.
    const voters = payload.voterIds ?? [...(this.lobbyVoters.get(lobbyId) ?? [])];
    if (voters.length === 0) {
      return;
    }

    // Increment consensusCount for each voter
    for (const playerId of voters) {
      const summary = this.getOrCreateSessionSummary(lobbyId, playerId);
      summary.consensusCount++;
    }
  }

  /**
   * Handle boss damage event - increment totalDamageDealt
   */
  private handleBossDamage(payload: CombatBossDamagedPayload): void {
    const { lobbyId, playerId, damage } = payload;
    // Combo damage is credited to a 'combo:<id>' source, not a player.
    if (playerId.startsWith('combo:')) return;

    const summary = this.getOrCreateSessionSummary(lobbyId, playerId);
    summary.totalDamageDealt += damage;

    // Fire-and-forget: persist damage
    this.persistStat(lobbyId, playerId, 'totalDamageDealt', damage).catch(() => {
      // Error already logged
    });
  }

  /**
   * Handle boss defeated event - increment bossesDefeated for all session players
   */
  private handleBossDefeated(payload: CombatBossDefeatedPayload): void {
    const { lobbyId } = payload;

    const lobbyStats = this.sessionStats.get(lobbyId);
    if (!lobbyStats) {
      return;
    }

    // Increment bossesDefeated for all players in this lobby session
    for (const [playerId, summary] of lobbyStats.entries()) {
      summary.bossesDefeated++;

      // Fire-and-forget: persist boss defeat
      this.persistStat(lobbyId, playerId, 'bossesDefeated', 1).catch(() => {
        // Error already logged
      });
    }
  }

  /**
   * Handle revival event - increment revives for the reviver
   */
  private handleRevival(payload: CombatPlayerRevivedPayload): void {
    const { lobbyId, reviverId } = payload;

    const summary = this.getOrCreateSessionSummary(lobbyId, reviverId);
    summary.revives++;

    // Fire-and-forget: persist revival
    this.persistStat(lobbyId, reviverId, 'revivesPerformed', 1).catch(() => {
      // Error already logged
    });
  }

  /**
   * Handle death event - increment deaths for the downed player
   */
  private handleDeath(payload: CombatPlayerPermanentlyDownedPayload): void {
    const { lobbyId, playerId } = payload;

    const counted = this.deathsCountedAtGameOver.get(lobbyId);
    if (counted?.delete(playerId)) {
      return; // Already counted when the battle ended in game_over
    }
    this.recordDeath(lobbyId, playerId);
  }

  private recordDeath(lobbyId: string, playerId: string): void {
    const summary = this.getOrCreateSessionSummary(lobbyId, playerId);
    summary.deaths++;

    // Fire-and-forget: persist death
    this.persistStat(lobbyId, playerId, 'totalDeaths', 1).catch(() => {
      // Error already logged
    });
  }

  /**
   * Handle phase change event - emit session_complete at game_over or victory
   */
  private handlePhaseChange(payload: SessionPhaseChangedPayload): void {
    const { lobbyId, newPhase } = payload;

    // Only emit session complete at game_over or victory
    if (newPhase !== 'game_over' && newPhase !== 'victory') {
      return;
    }

    // A party wipe ends the battle while the last players are still downed:
    // count those deaths now, before the summary goes out.
    if (newPhase === 'game_over') {
      const downed = this.getDownedPlayerIds(lobbyId);
      if (downed.length > 0) {
        let counted = this.deathsCountedAtGameOver.get(lobbyId);
        if (!counted) {
          counted = new Set();
          this.deathsCountedAtGameOver.set(lobbyId, counted);
        }
        for (const playerId of downed) {
          this.recordDeath(lobbyId, playerId);
          counted.add(playerId);
        }
      }
    }

    const lobbyStats = this.sessionStats.get(lobbyId);
    if (!lobbyStats) {
      return;
    }

    // For each player, compute final consensusRate. averageVotingSpeedMs is the
    // running average kept in handleVoteCast (D-24); it is persisted only when
    // the player has timed votes, so a stored value is never overwritten with 0.
    for (const [playerId, summary] of lobbyStats.entries()) {
      // Calculate consensus rate
      let consensusRate = 0;
      if (summary.totalVotes > 0) {
        consensusRate = (summary.consensusCount / summary.totalVotes) * 100;
      }

      // Fire-and-forget: persist computed stats
      if (this.storage) {
        const userId = this.getUserId(lobbyId, playerId);
        if (userId) {
          const sampleCount = this.votingSpeedSamples.get(lobbyId)?.get(playerId)?.count ?? 0;
          this.persistComputedStats(lobbyId, playerId, userId, summary, consensusRate, sampleCount).catch(
            (err) => {
              dbLogger.error({ err, playerId }, 'Failed to persist computed stats');
            },
          );
        }
      }
    }

    // Emit session_complete event with all player summaries
    const summaries: Record<string, SessionSummary> = {};
    for (const [playerId, summary] of lobbyStats.entries()) {
      summaries[playerId] = summary;
    }

    const sessionCompletePayload: StatsSessionCompletePayload = {
      lobbyId,
      summaries,
    };

    this.eventBus.emit('stats:session_complete', sessionCompletePayload);
  }

  /**
   * Handle lobby destroyed event - cleanup session data
   */
  private handleLobbyDestroyed(payload: SessionLobbyDestroyedPayload): void {
    this.cleanupLobby(payload.lobbyId);
  }

  /**
   * Get session summary for a specific player in a lobby
   */
  getSessionSummary(lobbyId: string, playerId: string): SessionSummary | null {
    const lobbyStats = this.sessionStats.get(lobbyId);
    if (!lobbyStats) {
      return null;
    }
    return lobbyStats.get(playerId) ?? null;
  }

  /**
   * Get all session summaries for a lobby
   */
  getAllSessionSummaries(lobbyId: string): Record<string, SessionSummary> {
    const lobbyStats = this.sessionStats.get(lobbyId);
    if (!lobbyStats) {
      return {};
    }

    const summaries: Record<string, SessionSummary> = {};
    for (const [playerId, summary] of lobbyStats.entries()) {
      summaries[playerId] = summary;
    }
    return summaries;
  }

  /**
   * Start a fresh session summary for a lobby. Called when a new game starts
   * from the lobby, so the end screens show this game's stats only, not the
   * sum of every game played in the lobby. Lifetime stats in storage are
   * unaffected.
   */
  resetSession(lobbyId: string): void {
    this.sessionStats.delete(lobbyId);
    this.lobbyVoters.delete(lobbyId);
    this.votingSpeedSamples.delete(lobbyId);
    this.speedBaselines.delete(lobbyId);
    this.deathsCountedAtGameOver.delete(lobbyId);
  }

  /**
   * Clean up all session data for a lobby
   */
  cleanupLobby(lobbyId: string): void {
    this.resetSession(lobbyId);
  }

  /**
   * Get or create session summary for a player
   */
  private getOrCreateSessionSummary(lobbyId: string, playerId: string): SessionSummary {
    let lobbyStats = this.sessionStats.get(lobbyId);
    if (!lobbyStats) {
      lobbyStats = new Map();
      this.sessionStats.set(lobbyId, lobbyStats);
    }

    let summary = lobbyStats.get(playerId);
    if (!summary) {
      summary = createEmptySessionSummary();
      lobbyStats.set(playerId, summary);
    }

    return summary;
  }

  /**
   * Persist consensusRate and the lifetime voting-speed average (WR-03).
   * `averageVotingSpeedMs` is a lifetime column, so the session average is
   * blended in weighted by vote counts rather than overwriting it. No schema
   * change: the weight for the stored value is the player's vote count from
   * before this session. totalVotes is incremented per vote while the session
   * runs, so the stored count already includes this session's votes and they
   * are subtracted back out to get the prior count.
   */
  private async persistComputedStats(
    lobbyId: string,
    playerId: string,
    userId: number,
    summary: SessionSummary,
    consensusRate: number,
    sampleCount: number,
  ): Promise<void> {
    const sessionVotes = summary.totalVotes;
    const update: { consensusRate: number; averageVotingSpeedMs?: number } = { consensusRate };

    if (summary.averageVotingSpeedMs > 0 && sampleCount > 0) {
      let lobbyBaselines = this.speedBaselines.get(lobbyId);
      if (!lobbyBaselines) {
        lobbyBaselines = new Map();
        this.speedBaselines.set(lobbyId, lobbyBaselines);
      }
      let baseline = lobbyBaselines.get(playerId);
      if (!baseline) {
        const stored = await this.storage!.getUserStats(userId);
        baseline = {
          avgMs: stored?.averageVotingSpeedMs ?? 0,
          votes: Math.max(0, (stored?.totalVotes ?? 0) - sessionVotes),
        };
        lobbyBaselines.set(playerId, baseline);
      }
      update.averageVotingSpeedMs =
        baseline.avgMs > 0 && baseline.votes > 0
          ? Math.round(
              (baseline.avgMs * baseline.votes + summary.averageVotingSpeedMs * sampleCount) /
                (baseline.votes + sampleCount),
            )
          : summary.averageVotingSpeedMs;
    }

    await this.storage!.updateUserStats(userId, update);
  }

  /**
   * Persist stat to storage (fire-and-forget, best-effort)
   */
  private async persistStat(
    lobbyId: string,
    playerId: string,
    stat: string,
    increment: number
  ): Promise<void> {
    try {
      if (!this.storage) return;

      const userId = this.getUserId(lobbyId, playerId);
      if (!userId) return; // Guest player, no persistence

      await this.storage.incrementUserStat(userId, stat as Parameters<typeof this.storage.incrementUserStat>[1], increment);
    } catch (err) {
      // Log but don't fail — persistence is best-effort
      dbLogger.error({ err, playerId, stat }, 'Failed to persist stat');
    }
  }
}
