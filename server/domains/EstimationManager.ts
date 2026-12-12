/**
 * EstimationManager Domain (Phase 53, D-01)
 *
 * Owns the reveal of an estimation round. `revealRound` is the single function
 * that computes team scores, records round consensus, emits
 * `estimation:full_consensus_reached` and moves the lobby battle -> discussion,
 * whichever path asked for it (all votes in, voting timeout, host force).
 *
 * D-02: votes live on the shared lobby object (`player.currentScore` /
 * `player.hasSubmittedScore`). This manager has no votes map or mirror.
 * D-03: constructed in domains/index.ts with injected deps, never a singleton.
 *
 * Never import ../gameState from here: GameState imports this manager (cycle).
 */

import { ScopedEventBus } from '../events';
import type {
  Lobby,
  GamePhase,
  ServerToClientEvents,
  TeamScores,
  TeamConsensus,
  TimerSettings,
} from '../../shared/gameEvents';
import { TIMER_DURATION_MINUTES, DEFAULT_VOTING_TIMEOUT_MINUTES } from '../../shared/socket-schemas';
import { recordRoundConsensus } from '../metrics';
import { gameLogger } from '../logger';

/** Why a round was revealed; logged on every reveal (ESTM-06 diagnostics). */
export type RevealReason = 'votes_complete' | 'timeout' | 'host_force';

export interface EstimationManagerDeps {
  eventBus: ScopedEventBus;
  getLobby: (lobbyId: string) => Lobby | null;
  getPlayerLobby: (playerId: string) => Lobby | null;
  emitToLobby: (lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>) => void;
  combat: { stopAttackLoops: (lobbyId: string) => void };
  now?: () => number;
}

/**
 * D-10 / D-12: the voting timeout length. Host minutes when the timer is
 * enabled and the value is an allowed dropdown value, otherwise 3 minutes.
 * Defensive clamp for lobbies whose settings did not pass the zod gateway.
 */
export function getVotingTimeoutMs(timerSettings?: TimerSettings): number {
  const allowed = (TIMER_DURATION_MINUTES as readonly number[]).includes(timerSettings?.durationMinutes as number);
  const minutes =
    timerSettings?.enabled && allowed ? (timerSettings.durationMinutes as number) : DEFAULT_VOTING_TIMEOUT_MINUTES;
  return minutes * 60_000;
}

/** Per-lobby round state. The token (roundId + ticketId + phase 'battle') guards every timer callback. */
interface RoundState {
  roundId: number;
  ticketId: string | undefined;
  votingTimeout?: ReturnType<typeof setTimeout>;
}

export interface TeamScoresResult {
  teamScores: TeamScores;
  teamConsensus: TeamConsensus;
  voterIds: string[];
  roundConsensus: boolean;
}

export type ForceRevealResult =
  | { ok: true }
  | { ok: false; reason: 'not_in_lobby' | 'not_in_battle' | 'not_host' | 'no_votes' };

/**
 * Pure team score and consensus math. Exact port of the former
 * GameState.revealScores calculation: "?" votes are voters but never count
 * toward a team's agreement, and a team with no number votes is skipped.
 */
export function computeTeamScores(lobby: Lobby): TeamScoresResult {
  const teamScores: TeamScores = { developers: {}, qa: {} };

  const developerPlayers = lobby.players.filter(p => p.team === 'developers' && p.currentScore !== undefined);
  const qaPlayers = lobby.players.filter(p => p.team === 'qa' && p.currentScore !== undefined);

  developerPlayers.forEach(p => {
    if (p.currentScore !== undefined) teamScores.developers[p.id] = p.currentScore;
  });
  qaPlayers.forEach(p => {
    if (p.currentScore !== undefined) teamScores.qa[p.id] = p.currentScore;
  });

  const devScoreValues = Object.values(teamScores.developers).filter((s): s is number => typeof s === 'number');
  const qaScoreValues = Object.values(teamScores.qa).filter((s): s is number => typeof s === 'number');

  const devConsensus = devScoreValues.length > 0 && devScoreValues.every(s => s === devScoreValues[0]);
  const qaConsensus = qaScoreValues.length > 0 && qaScoreValues.every(s => s === qaScoreValues[0]);

  const teamConsensus: TeamConsensus = {
    developers: { hasConsensus: devConsensus, score: devConsensus ? devScoreValues[0] : undefined },
    qa: { hasConsensus: qaConsensus, score: qaConsensus ? qaScoreValues[0] : undefined },
  };

  const devVoted = devScoreValues.length > 0;
  const qaVoted = qaScoreValues.length > 0;
  const roundConsensus =
    (devVoted || qaVoted) && (!devVoted || devConsensus) && (!qaVoted || qaConsensus);

  return {
    teamScores,
    teamConsensus,
    voterIds: [...developerPlayers, ...qaPlayers].map(p => p.id),
    roundConsensus,
  };
}

export class EstimationManager {
  private readonly deps: EstimationManagerDeps;
  private readonly rounds = new Map<string, RoundState>();

  constructor(deps: EstimationManagerDeps) {
    this.deps = deps;
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  /**
   * D-07: the single round entry point for start_battle and proceed_next_level.
   * Resets votes, stamps votingStartedAt and arms the guarded voting timeout.
   */
  beginRound(lobbyId: string, ticketIndex: number): boolean {
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby || lobby.gamePhase !== 'battle' || !lobby.currentTicket) return false;

    const state = this.rounds.get(lobbyId) ?? { roundId: 0, ticketId: undefined };
    if (state.votingTimeout) clearTimeout(state.votingTimeout);
    state.votingTimeout = undefined;
    state.roundId += 1;
    state.ticketId = lobby.currentTicket.id;
    this.rounds.set(lobbyId, state);

    for (const player of lobby.players) {
      if (player.team === 'spectators') continue;
      player.currentScore = undefined;
      player.hasSubmittedScore = false;
    }
    lobby.votingStartedAt = this.now();
    lobby.consensusCountdown = undefined;

    const timeoutMs = this.armVotingTimeout(lobby, state);
    gameLogger.info(
      { lobbyId, ticketIndex, ticketId: state.ticketId, roundId: state.roundId, timeoutMs },
      'Round begun',
    );
    return true;
  }

  /** Arms the timeout; the length is read here only (D-13). Returns the length in ms. */
  private armVotingTimeout(lobby: Lobby, state: RoundState): number {
    const ms = getVotingTimeoutMs(lobby.timerSettings);
    const { roundId, ticketId } = state;
    state.votingTimeout = setTimeout(() => this.onVotingTimeout(lobby.id, roundId, ticketId), ms);
    // D-11: the countdown is shown only when the host enabled the timer.
    lobby.currentTimer = lobby.timerSettings?.enabled
      ? { startedAt: this.now(), durationMs: ms, isActive: true }
      : undefined;
    return ms;
  }

  private onVotingTimeout(lobbyId: string, roundId: number, ticketId: string | undefined): void {
    const state = this.rounds.get(lobbyId);
    const lobby = this.deps.getLobby(lobbyId);
    if (!state || state.roundId !== roundId) return;
    state.votingTimeout = undefined;
    if (!lobby || lobby.gamePhase !== 'battle' || lobby.currentTicket?.id !== ticketId) return;

    const anyVote = lobby.players.some(p => p.team !== 'spectators' && p.hasSubmittedScore);
    if (!anyVote) {
      // D-14: nobody voted; give the room another full period.
      this.armVotingTimeout(lobby, state);
      if (lobby.currentTimer) {
        try {
          this.deps.emitToLobby(lobbyId, 'estimation:timer_updated', { currentTimer: lobby.currentTimer });
        } catch (err) {
          gameLogger.error({ err, lobbyId }, 'Failed to emit timer_updated');
        }
      }
      gameLogger.info({ lobbyId, roundId }, 'Voting timeout re-armed: no votes yet');
      return;
    }
    this.revealRound(lobbyId, 'timeout');
  }

  private clearVotingTimeout(lobbyId: string): void {
    const state = this.rounds.get(lobbyId);
    if (state?.votingTimeout) clearTimeout(state.votingTimeout);
    if (state) state.votingTimeout = undefined;
  }

  /** Leaving 'battle' ends the round's timer. */
  handlePhaseChanged(payload: { lobbyId: string; newPhase: GamePhase }): void {
    if (payload.newPhase === 'battle') return;
    this.clearVotingTimeout(payload.lobbyId);
    const lobby = this.deps.getLobby(payload.lobbyId);
    if (lobby) lobby.currentTimer = undefined;
  }

  /** Clears every handle and drops the lobby's round state. */
  cleanupLobby(lobbyId: string): void {
    this.clearVotingTimeout(lobbyId);
    this.rounds.delete(lobbyId);
  }

  /**
   * Single reveal. Accepts lobbies in 'battle' or 'reveal'; returns null for
   * anything else so a second call never re-emits.
   */
  revealRound(
    lobbyId: string,
    reason: RevealReason,
  ): { lobby: Lobby; teamScores: TeamScores; teamConsensus: TeamConsensus } | null {
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby || (lobby.gamePhase !== 'battle' && lobby.gamePhase !== 'reveal')) return null;

    this.clearVotingTimeout(lobbyId);
    lobby.currentTimer = undefined;

    // D-21: nothing hurts the party once the votes are open.
    try {
      this.deps.combat.stopAttackLoops(lobbyId);
    } catch (err) {
      gameLogger.error({ err, lobbyId }, 'stopAttackLoops failed during reveal');
    }

    const { teamScores, teamConsensus, voterIds, roundConsensus } = computeTeamScores(lobby);
    recordRoundConsensus(roundConsensus);

    // Phase moves before any wire emit so a throwing emitter can never leave
    // the lobby stuck in battle/reveal.
    lobby.gamePhase = 'discussion';

    if (roundConsensus && lobby.currentTicket) {
      this.deps.eventBus.emit('estimation:full_consensus_reached', {
        lobbyId,
        ticketId: lobby.currentTicket.id,
        voterIds,
        ...(lobby.votingStartedAt ? { votingStartedAt: lobby.votingStartedAt } : {}),
      });
    }

    const emitTeam = (team: 'developers' | 'qa') => {
      if (lobby.teams[team].length === 0) return;
      try {
        this.deps.emitToLobby(lobbyId, 'estimation:votes_revealed', {
          votes: teamScores[team],
          team,
        });
      } catch (err) {
        gameLogger.error({ err, lobbyId, team }, 'Failed to emit votes_revealed');
      }
    };
    emitTeam('developers');
    emitTeam('qa');

    this.deps.eventBus.emit('session:phase_changed', {
      lobbyId,
      oldPhase: 'battle',
      newPhase: 'discussion',
    });

    const total = lobby.players.filter(p => p.team !== 'spectators').length;
    gameLogger.info(
      { lobbyId, ticketId: lobby.currentTicket?.id, reason, voted: voterIds.length, total },
      'Round revealed',
    );

    return { lobby, teamScores, teamConsensus };
  }

  /** Host force reveal (D-23): host only, phase 'battle', at least one non-spectator vote. */
  forceReveal(playerId: string): ForceRevealResult {
    const lobby = this.deps.getPlayerLobby(playerId);
    if (!lobby) return { ok: false, reason: 'not_in_lobby' };
    if (lobby.gamePhase !== 'battle') return { ok: false, reason: 'not_in_battle' };

    const player = lobby.players.find(p => p.id === playerId);
    if (!player?.isHost) return { ok: false, reason: 'not_host' };

    const anyVote = lobby.players.some(p => p.team !== 'spectators' && p.hasSubmittedScore);
    if (!anyVote) return { ok: false, reason: 'no_votes' };

    this.revealRound(lobby.id, 'host_force');
    return { ok: true };
  }
}
