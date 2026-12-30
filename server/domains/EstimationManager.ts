import type { VoteValue } from '../../shared/voteValue';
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
  TeamType,
  CompletedTicket,
} from '../../shared/gameEvents';
import { canPerform } from '../../shared/permissions';
import { isSimpleMode } from '../../shared/gameMode';
import { isValidEstimationScore } from '../../shared/gameEvents';
import { isBreakVote } from '../../shared/voteValue';
import { TIMER_DURATION_MINUTES, DEFAULT_VOTING_TIMEOUT_MINUTES } from '../../shared/socket-schemas';
import type { EstimationRules } from './modes/estimationRules';
import { recordRoundConsensus, recordVote, recordVotingComplete } from '../metrics';
import { gameLogger } from '../logger';
import {
  CONSENSUS_TEAMS,
  computeTeamStatuses,
  allParticipatingAgreed,
  getPickKind,
  resolveTeamValues,
  missingPicks,
  sumTeamValues,
  needsTicketPick,
  finalizeStoryPoints,
  isFinalizeReady,
} from '../../shared/teamConsensus';
import type { FinalizePicks, TeamStatuses } from '../../shared/teamConsensus';

/** Why a round was revealed; logged on every reveal (ESTM-06 diagnostics). */
export type RevealReason =
  | 'all_voted'
  | 'all_connected_voted'
  | 'majority'
  | 'timeout'
  | 'host_force'
  | 'recheck';

/** D-20: minimum voting time before the 75% majority rule applies, and the threshold. */
const MAJORITY_MIN_VOTING_MS = 30_000;
const MAJORITY_THRESHOLD = 0.75;

export interface EstimationManagerDeps {
  eventBus: ScopedEventBus;
  getLobby: (lobbyId: string) => Lobby | null;
  getPlayerLobby: (playerId: string) => Lobby | null;
  emitToLobby: (lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>) => void;
  combat: { stopAttackLoops: (lobbyId: string) => void };
  /** D-24: real connection state (SessionManager grace period). */
  isPlayerDisconnected: (playerId: string) => boolean;
  /** Phase 57: per-mode reveal policy (mode profile seam). */
  getEstimationRules: (lobby: Lobby) => EstimationRules;
  /**
   * Combat-side seam (Phase 56 mode-profile hook point).
   * onRoundBegin: boss creation + combat init at round start.
   * onTicketClosed: boss mutation when a ticket closes.
   */
  battle: {
    onRoundBegin: (lobby: Lobby, ticketIndex: number) => { introMs: number } | void;
    onTicketClosed: (lobby: Lobby, info: { hasNext: boolean }) => void;
  };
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
  /** D-18: one queued completion recheck per lobby (T-53-22). */
  recheckQueued?: boolean;
  /** Discussion consensus countdown tick (auto-advance). Guarded by roundId. */
  consensusCountdown?: ReturnType<typeof setInterval>;
  /** D-23: Simple auto-reveal countdown handle. Guarded by roundId + ticketId. */
  revealCountdown?: ReturnType<typeof setTimeout>;
  /** D-24: one-shot grace rechecks, one per disconnect. Guarded by roundId + ticketId. */
  graceRechecks?: Set<ReturnType<typeof setTimeout>>;
  /** D-16: ids of non-spectator players present at reveal (membership only, not votes, D-02). */
  revealRoster?: Set<string>;
  /** D-17: the consensus team attack started at reveal has not landed yet; the discussion auto-advance countdown waits for it. */
  awaitingTeamAttack?: boolean;
  /** D-17: releases awaitingTeamAttack if combat:battle_complete never arrives. Guarded by roundId. */
  teamAttackSafety?: ReturnType<typeof setTimeout>;
  /** Phase 59 D-15: removes lobby.bossIntro when the boss introduction ends. Guarded by roundId. */
  introTimer?: ReturnType<typeof setTimeout>;
}

/** D-17 safety net: longer than CombatManager's 10 s team-attack countdown plus its 0.5 s attack delay. */
const TEAM_ATTACK_SAFETY_MS = 20_000;

export type DiscussionVoteResult =
  | { ok: true; lobby: Lobby }
  | { ok: false; reason: 'not_in_discussion' | 'spectator' | 'invalid_score' | 'unchanged' | 'joined_mid_ticket' };

export type HostFinalizeResult =
  | { ok: true }
  | { ok: false; reason: 'not_in_discussion' | 'not_host' | 'pick_required' | 'team_locked' | 'invalid_estimate' | 'not_on_deck' | 'ticket_pick_required' | 'ticket_pick_not_allowed' };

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

export interface DiscussionAgreement {
  teamScores: TeamScores;
  teamConsensus: TeamConsensus;
  /** Phase 63 D-04: per-team status derived from the roster-filtered players. */
  teamStatuses: TeamStatuses;
  teamsAgree: boolean;
  /** The summed ticket value when every participating team agrees (Phase 63 D-01/D-04). */
  agreedScore?: number;
}

/**
 * Pure discussion agreement (no countdown side effects). Phase 63 D-04: agreement
 * is per team, so teams may agree on different numbers (Dev 5 + QA 3 agrees) and
 * the ticket value is the sum of the team values (D-01). "?" votes never count
 * toward a team's agreement; a team with members but no votes is skipped (D-12).
 * Presence comes from players[].team, never lobby.teams.
 */
export function computeDiscussionAgreement(lobby: Lobby, roster?: ReadonlySet<string>): DiscussionAgreement {
  // D-16: with a roster, players who joined after the reveal neither vote nor make a team exist.
  const players = roster ? lobby.players.filter(p => roster.has(p.id)) : lobby.players;
  const { teamScores, teamConsensus } = computeTeamScores(roster ? { ...lobby, players } : lobby);
  const teamStatuses = computeTeamStatuses(players);
  const teamsAgree = allParticipatingAgreed(teamStatuses);
  const agreedScore = teamsAgree ? sumTeamValues(resolveTeamValues(teamStatuses)) : undefined;

  return { teamScores, teamConsensus, teamStatuses, teamsAgree, agreedScore };
}

export class EstimationManager {
  private readonly deps: EstimationManagerDeps;
  private readonly rounds = new Map<string, RoundState>();
  /** D-24: when each player's disconnect was seen (playerId -> epoch ms). */
  private readonly disconnectedAt = new Map<string, number>();

  constructor(deps: EstimationManagerDeps) {
    this.deps = deps;
  }

  private rules(lobby: Lobby): EstimationRules {
    return this.deps.getEstimationRules(lobby);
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
    this.clearCountdownHandle(state);
    this.cancelRevealCountdown(lobbyId, false);
    this.clearGraceRechecks(lobbyId);
    state.awaitingTeamAttack = false;
    this.clearTeamAttackSafety(state);
    this.clearIntro(lobby, state);
    state.revealRoster = undefined;
    state.roundId += 1;
    state.ticketId = lobby.currentTicket.id;
    this.rounds.set(lobbyId, state);

    // Reset every player, spectators included: a player who moved to Spectators
    // during discussion keeps their vote, and must not carry it into this ticket.
    for (const player of lobby.players) {
      player.currentScore = undefined;
      player.hasSubmittedScore = false;
    }
    lobby.votingStartedAt = this.now();
    lobby.consensusCountdown = undefined;
    lobby.discussionStatus = undefined;
    lobby.revealReason = undefined;

    const timeoutMs = this.armVotingTimeout(lobby, state);
    this.rearmGraceRechecks(lobby);
    gameLogger.info(
      { lobbyId, ticketIndex, ticketId: state.ticketId, roundId: state.roundId, timeoutMs },
      'Round begun',
    );

    // In Simple lobbies gamePhase 'battle' means 'round in progress'; the mode profile behind deps.battle creates no boss (Phase 56).
    // D-07: boss creation and combat init come last (reset votes -> clocks -> arm -> seam).
    const intro = this.deps.battle.onRoundBegin(lobby, ticketIndex);
    if (intro && intro.introMs > 0) this.holdForIntro(lobby, state, intro.introMs);
    return true;
  }

  /**
   * D-15: offsets the round while a new boss is introduced. Everything is already set
   * up; the voting clock starts `introMs` later, so nobody loses voting time and
   * early votes and reconnects work as usual. The server alone decides how long:
   * dismissing the card is local to a client (T-59-30).
   */
  private holdForIntro(lobby: Lobby, state: RoundState, introMs: number): void {
    if (state.votingTimeout) clearTimeout(state.votingTimeout);
    this.armVotingTimeout(lobby, state, introMs);
    lobby.votingStartedAt = (lobby.votingStartedAt ?? this.now()) + introMs;
    if (lobby.boss) lobby.bossIntro = { bossId: lobby.boss.id, sprite: lobby.boss.sprite };

    const { roundId } = state;
    state.introTimer = setTimeout(
      () => this.guard(lobby.id, 'boss introduction', () => {
        const current = this.rounds.get(lobby.id);
        if (!current || current.roundId !== roundId) return;
        this.clearIntro(this.deps.getLobby(lobby.id), current);
      }),
      introMs,
    );
  }

  /** Ends the boss introduction, if one is showing. */
  private clearIntro(lobby: Lobby | null | undefined, state: RoundState | undefined): void {
    if (state?.introTimer) clearTimeout(state.introTimer);
    if (state) state.introTimer = undefined;
    if (lobby) delete lobby.bossIntro;
  }

  /**
   * Closes the ticket in 'discussion' (ported from GameState.completeConsensus).
   * Phase 63 D-01: storyPoints is the sum of the team values. Agreed teams
   * contribute their agreed number; split and all-"?" teams need a host pick in
   * `picks`. Refuses (false, no state change) while a team still needs a value.
   * Boss-agnostic: boss changes happen behind deps.battle.onTicketClosed.
   */
  closeTicket(lobbyId: string, picks?: FinalizePicks): boolean {
    const lobby = this.deps.getLobby(lobbyId);
    // A Battle lobby without a boss never closes (Phase 53 characterization).
    // Simple lobbies have no boss by design (Phase 56).
    if (!lobby || (!lobby.boss && !isSimpleMode(lobby)) || !lobby.currentTicket || lobby.gamePhase !== 'discussion') return false;

    const { teamStatuses } = computeDiscussionAgreement(lobby, this.rounds.get(lobbyId)?.revealRoster);

    if (!isFinalizeReady(teamStatuses, picks ?? {})) {
      gameLogger.warn({ lobbyId }, 'closeTicket skipped: a team still needs a value');
      return false;
    }
    // D-16: when nobody takes part there are no team values; the host's one ticket pick is the total.
    const ticketPick = needsTicketPick(teamStatuses);
    const values = ticketPick ? {} : resolveTeamValues(teamStatuses, picks);
    // Never close a ticket without points: CompletedTicket.storyPoints feeds the victory totals.
    const storyPoints = finalizeStoryPoints(teamStatuses, picks ?? {});
    if (storyPoints === undefined) {
      gameLogger.warn({ lobbyId }, 'closeTicket skipped: no agreed or host-picked estimate');
      return false;
    }

    this.clearCountdown(lobbyId);

    const teamEntry = (team: 'developers' | 'qa') => ({
      participated: values[team] !== undefined,
      present: teamStatuses[team].status !== 'absent',
      consensusScore: values[team],
    });
    const completedTicket: CompletedTicket = {
      id: lobby.currentTicket.id,
      title: lobby.currentTicket.title,
      description: lobby.currentTicket.description,
      storyPoints,
      completedAt: new Date().toISOString(),
      // The boss that was fought: onTicketClosed below puts the next one in its place.
      ...(lobby.boss?.sprite ? { bossSprite: lobby.boss.sprite } : {}),
      teamBreakdown: {
        developers: teamEntry('developers'),
        qa: teamEntry('qa'),
      },
    };
    const ticketId = completedTicket.id;
    lobby.completedTickets.push(completedTicket);

    // Commit the phase before any side effect: if a listener or the battle seam throws,
    // a retry hits the 'discussion' guard instead of pushing a duplicate ticket and
    // re-awarding rewards (exactly-once close).
    const hasNext = lobby.completedTickets.length < lobby.tickets.length;
    if (hasNext) {
      lobby.gamePhase = 'next_level';
      lobby.currentTicket = lobby.tickets[lobby.completedTickets.length];
    } else {
      lobby.gamePhase = 'victory';
    }

    const hostPicked = ticketPick || CONSENSUS_TEAMS.some(t => {
      const kind = getPickKind(teamStatuses, t);
      return (kind === 'voted' || kind === 'deck') && picks?.[t] !== undefined;
    });
    const reason = hostPicked ? 'host_finalized' : 'consensus';
    // Listeners run synchronously: one that throws must not stop the ticket closing.
    try {
      this.deps.eventBus.emit('estimation:discussion_ended', { lobbyId, reason, finalEstimate: storyPoints });
    } catch (err) {
      gameLogger.error({ err, lobbyId }, 'ticket-close reward listener failed');
    }

    try {
      this.deps.battle.onTicketClosed(lobby, { hasNext });
    } catch (err) {
      gameLogger.error({ err, lobbyId, ticketId }, 'onTicketClosed failed; ticket stays closed');
    }

    try {
      this.deps.eventBus.emit('session:phase_changed', {
        lobbyId,
        oldPhase: 'discussion',
        newPhase: lobby.gamePhase,
        completedTickets: lobby.completedTickets,
        // onTicketClosed has already put the next boss in place.
        ...(hasNext && lobby.boss?.sprite ? { nextBossSprite: lobby.boss.sprite } : {}),
      });
    } catch (err) {
      gameLogger.error({ err, lobbyId }, 'phase_changed listener failed after ticket close');
    }
    gameLogger.info({ lobbyId, ticketId, storyPoints, reason }, 'Ticket closed');
    return true;
  }


  /**
   * Timer/interval/microtask entry points run outside any caller, and server/index.ts exits
   * on uncaught exceptions: one lobby's failure must not take every lobby down.
   */
  private guard(lobbyId: string, what: string, fn: () => void): void {
    try {
      fn();
    } catch (err) {
      gameLogger.error({ err, lobbyId }, `${what} failed`);
    }
  }

  private clearCountdownHandle(state: RoundState): void {
    if (state.consensusCountdown) clearInterval(state.consensusCountdown);
    state.consensusCountdown = undefined;
  }

  private clearTeamAttackSafety(state: RoundState): void {
    if (state.teamAttackSafety) clearTimeout(state.teamAttackSafety);
    state.teamAttackSafety = undefined;
  }

  /**
   * D-17: combat:countdown_started fires synchronously inside revealRound's
   * estimation:full_consensus_reached emit, after gamePhase is already 'discussion'.
   * Guarded, and backed by a TEAM_ATTACK_SAFETY_MS timer in case combat:battle_complete never arrives.
   */
  handleTeamAttackStarted(payload: { lobbyId: string }): void {
    const lobbyId = payload.lobbyId;
    this.guard(lobbyId, 'team attack started', () => {
      const lobby = this.deps.getLobby(lobbyId);
      if (lobby?.gamePhase !== 'discussion') return;
      const state = this.rounds.get(lobbyId) ?? { roundId: 0, ticketId: lobby.currentTicket?.id };
      this.rounds.set(lobbyId, state);
      state.awaitingTeamAttack = true;
      this.clearTeamAttackSafety(state);
      const roundId = state.roundId;
      state.teamAttackSafety = setTimeout(
        () => this.guard(lobbyId, 'team attack safety timer', () => this.onTeamAttackSafety(lobbyId, roundId)),
        TEAM_ATTACK_SAFETY_MS,
      );
    });
  }

  private onTeamAttackSafety(lobbyId: string, roundId: number): void {
    const current = this.rounds.get(lobbyId);
    if (!current || current.roundId !== roundId || !current.awaitingTeamAttack) return;
    current.teamAttackSafety = undefined;
    current.awaitingTeamAttack = false;
    gameLogger.warn({ lobbyId }, 'Team attack did not resolve; releasing auto-advance');
    this.evaluateDiscussion(lobbyId);
  }

  /**
   * D-17: combat:battle_complete (emitted only after applyTeamAttack) releases the waiting
   * auto-advance countdown. A no-op unless a team attack is pending, so battle_complete never
   * ends or starts a discussion on its own (hotfix 2026-12-11).
   */
  handleTeamAttackResolved(payload: { lobbyId: string }): void {
    const state = this.rounds.get(payload.lobbyId);
    if (!state?.awaitingTeamAttack) return;
    this.clearTeamAttackSafety(state);
    state.awaitingTeamAttack = false;
    this.guard(payload.lobbyId, 'team attack resolved', () => {
      this.evaluateDiscussion(payload.lobbyId);
    });
  }

  /** Stops the auto-advance tick and drops lobby.consensusCountdown. */
  private clearCountdown(lobbyId: string): void {
    const state = this.rounds.get(lobbyId);
    if (state) this.clearCountdownHandle(state);
    const lobby = this.deps.getLobby(lobbyId);
    if (lobby) lobby.consensusCountdown = undefined;
  }

  /**
   * Discussion re-vote (ported from GameState.updateDiscussionVote). Writes only
   * player.currentScore / hasSubmittedScore (D-02). D-16: a player who is not on
   * the reveal roster cannot vote until the next ticket.
   */
  updateDiscussionVote(playerId: string, score: VoteValue): DiscussionVoteResult {
    const lobby = this.deps.getPlayerLobby(playerId);
    if (!lobby || lobby.gamePhase !== 'discussion') return { ok: false, reason: 'not_in_discussion' };

    const player = lobby.players.find(p => p.id === playerId);
    if (!player || player.team === 'spectators') return { ok: false, reason: 'spectator' };

    const roster = this.rounds.get(lobby.id)?.revealRoster;
    if (roster && !roster.has(playerId)) return { ok: false, reason: 'joined_mid_ticket' };

    // D-12/D-13: 'break' counts like '?' (agreement ignores non-numbers) but only in Simple.
    if (isBreakVote(score)) {
      if (!this.rules(lobby).allowsBreakVote) {
        gameLogger.warn({ playerId, lobbyId: lobby.id }, 'Rejected break vote outside Simple');
        return { ok: false, reason: 'invalid_score' };
      }
    } else if (!isValidEstimationScore(score, lobby.estimationSettings)) {
      gameLogger.warn({ playerId, lobbyId: lobby.id, score }, 'Rejected out-of-scale update_discussion_vote');
      return { ok: false, reason: 'invalid_score' };
    }
    if (player.currentScore === score) return { ok: false, reason: 'unchanged' };

    player.currentScore = score;
    player.hasSubmittedScore = true;
    return { ok: true, lobby };
  }

  /**
   * Re-evaluates agreement after a discussion vote (side effects of the former
   * checkDiscussionConsensus): starts the auto-advance countdown when the teams
   * agree and autoAdvance is on (D-20 gate), clears it when consensus is lost.
   */
  evaluateDiscussion(lobbyId: string): DiscussionAgreement | null {
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby || lobby.gamePhase !== 'discussion') return null;
    const state = this.rounds.get(lobbyId);
    const agreement = computeDiscussionAgreement(lobby, state?.revealRoster);

    // WR-01: publish the roster-based statuses so the client renders what the server uses.
    if (lobby.currentTicket) {
      const ticketId = lobby.currentTicket.id;
      const status = {
        ticketId,
        teamStatuses: agreement.teamStatuses,
        ...(state?.revealRoster ? { voterIds: [...state.revealRoster] } : {}),
      };
      lobby.discussionStatus = status;
      try {
        this.deps.eventBus.emit('estimation:discussion_status', { lobbyId, ...status });
      } catch (err) {
        gameLogger.error({ err, lobbyId }, 'discussion_status listener failed');
      }
    }

    if (agreement.teamsAgree && (lobby.boss || isSimpleMode(lobby)) && lobby.currentTicket && lobby.estimationSettings?.autoAdvance) {
      // D-17: wait for the consensus team attack to land before auto-advancing; Advance Now is
      // unaffected (it only needs the returned agreement).
      if (!lobby.consensusCountdown?.isActive && !state?.awaitingTeamAttack) {
        const countdownSeconds = lobby.consensusSettings?.countdownSeconds || 5;
        lobby.consensusCountdown = { isActive: true, remainingSeconds: countdownSeconds, startedAt: this.now() };
        this.startCountdown(lobbyId);
      }
      return agreement;
    }

    if (lobby.consensusCountdown?.isActive && !agreement.teamsAgree) {
      this.clearCountdown(lobbyId);
    }
    return agreement;
  }

  private startCountdown(lobbyId: string): void {
    const state = this.rounds.get(lobbyId) ?? { roundId: 0, ticketId: undefined };
    this.rounds.set(lobbyId, state);
    this.clearCountdownHandle(state);
    const { roundId } = state;

    state.consensusCountdown = setInterval(() => this.guard(lobbyId, 'consensus countdown tick', () => {
      const current = this.rounds.get(lobbyId);
      const lobby = this.deps.getLobby(lobbyId);
      if (!current || current.roundId !== roundId || !lobby || lobby.gamePhase !== 'discussion'
        || !lobby.consensusCountdown?.isActive) {
        if (current && current.roundId === roundId) this.clearCountdownHandle(current);
        return;
      }
      const totalMs = (lobby.consensusSettings?.countdownSeconds || 5) * 1000;
      const remainingMs = totalMs - (this.now() - lobby.consensusCountdown.startedAt);
      lobby.consensusCountdown.remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
      if (remainingMs <= 0) {
        this.clearCountdownHandle(current);
        // Agreement may have been lost between ticks; drop the dead countdown so
        // evaluateDiscussion can start a fresh one.
        if (!this.closeTicket(lobbyId)) this.clearCountdown(lobbyId);
      }
    }), 100);
  }

  /** Advance Now (ported from GameState.manualAdvancePhase): only with an agreed estimate. */
  advanceNow(lobbyId: string): boolean {
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby || lobby.gamePhase !== 'discussion') return false;
    const agreement = this.evaluateDiscussion(lobbyId);
    if (agreement?.agreedScore === undefined) return false;
    this.clearCountdown(lobbyId);
    return this.closeTicket(lobbyId);
  }

  /**
   * Host override (ported from GameState.hostFinalizeEstimate, T-53-26). Phase 63
   * D-07..D-09: picks are per team. An agreed team is locked (a different pick is
   * refused; an equal one is tolerated as a stale-UI race); a split team's pick
   * must be one of the numbers it voted (D-08); an all-"?" team picks from the
   * estimation deck (D-09); skipped and absent teams take no pick (D-12/D-15),
   * and when no team takes part the host picks one ticket value (D-16).
   */
  hostFinalize(lobbyId: string, playerId: string, picks: FinalizePicks): HostFinalizeResult {
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby || lobby.gamePhase !== 'discussion') return { ok: false, reason: 'not_in_discussion' };
    if (!canPerform(lobby, playerId, 'run_round')) return { ok: false, reason: 'not_host' };

    const { teamStatuses } = computeDiscussionAgreement(lobby, this.rounds.get(lobbyId)?.revealRoster);
    if (needsTicketPick(teamStatuses)) {
      // D-16: nobody is taking part (every team skipped or absent, e.g. all voters
      // left after the reveal); the host picks one value for the whole ticket.
      if (picks?.developers !== undefined || picks?.qa !== undefined) return { ok: false, reason: 'team_locked' };
      const ticketPick = picks?.storyPoints;
      if (ticketPick === undefined) return { ok: false, reason: 'ticket_pick_required' };
      if (typeof ticketPick !== 'number' || !isValidEstimationScore(ticketPick, lobby.estimationSettings)) {
        return { ok: false, reason: 'not_on_deck' };
      }
      this.clearCountdown(lobbyId);
      if (!this.closeTicket(lobbyId, { storyPoints: ticketPick })) return { ok: false, reason: 'not_in_discussion' };
      return { ok: true };
    }
    if (picks?.storyPoints !== undefined) return { ok: false, reason: 'ticket_pick_not_allowed' };

    for (const team of CONSENSUS_TEAMS) {
      const pick = picks?.[team];
      const kind = getPickKind(teamStatuses, team);
      if (kind === 'locked') {
        if (pick !== undefined && pick !== teamStatuses[team].value) return { ok: false, reason: 'team_locked' };
      } else if (kind === 'none') {
        if (pick !== undefined) return { ok: false, reason: 'team_locked' };
      } else if (kind === 'voted') {
        if (pick === undefined) return { ok: false, reason: 'pick_required' };
        if (this.rules(lobby).finalizeSplitToAnyDeckValue) {
          // D-29: Simple lets the host take any on-deck card, so the nearest-card prefill is valid.
          if (typeof pick !== 'number' || !isValidEstimationScore(pick, lobby.estimationSettings)) {
            return { ok: false, reason: 'not_on_deck' };
          }
        } else if (typeof pick !== 'number' || !teamStatuses[team].votedValues.includes(pick)) {
          return { ok: false, reason: 'invalid_estimate' };
        }
      } else {
        if (pick === undefined) return { ok: false, reason: 'pick_required' };
        if (typeof pick !== 'number' || !isValidEstimationScore(pick, lobby.estimationSettings)) {
          return { ok: false, reason: 'not_on_deck' };
        }
      }
    }

    this.clearCountdown(lobbyId);
    if (!this.closeTicket(lobbyId, { developers: picks?.developers, qa: picks?.qa })) return { ok: false, reason: 'not_in_discussion' };
    return { ok: true };
  }

  /**
   * Arms the timeout; the length is read here only (D-13). Returns the length in ms.
   * `holdMs` starts the clock that much later without changing its length (D-15).
   */
  private armVotingTimeout(lobby: Lobby, state: RoundState, holdMs = 0): number {
    const ms = getVotingTimeoutMs(lobby.timerSettings);
    const { roundId, ticketId } = state;
    state.votingTimeout = setTimeout(
      () => this.guard(lobby.id, 'voting timeout', () => this.onVotingTimeout(lobby.id, roundId, ticketId)),
      holdMs + ms,
    );
    // D-11: the countdown is shown only when the host enabled the timer.
    lobby.currentTimer = lobby.timerSettings?.enabled
      ? { startedAt: this.now() + holdMs, durationMs: ms, isActive: true }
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
    // D-27: with the timer off, a Simple round never reveals on its own.
    if (!lobby.timerSettings?.enabled && !this.rules(lobby).timeoutRevealsWhenTimerOff) {
      this.armVotingTimeout(lobby, state);
      gameLogger.info({ lobbyId, roundId }, 'Voting timeout re-armed: timer off (Simple, D-27)');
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
    if (payload.newPhase !== 'discussion') {
      this.clearCountdown(payload.lobbyId);
      const leaving = this.deps.getLobby(payload.lobbyId);
      if (leaving) leaving.discussionStatus = undefined;
      const s = this.rounds.get(payload.lobbyId);
      if (s) {
        s.awaitingTeamAttack = false;
        this.clearTeamAttackSafety(s);
      }
    }
    if (payload.newPhase === 'battle') return;
    this.cancelRevealCountdown(payload.lobbyId, false);
    this.clearGraceRechecks(payload.lobbyId);
    this.clearVotingTimeout(payload.lobbyId);
    const lobby = this.deps.getLobby(payload.lobbyId);
    this.clearIntro(lobby, this.rounds.get(payload.lobbyId));
    if (lobby) lobby.currentTimer = undefined;
  }

  /** Clears every player's vote (abandon / return to lobby). The only non-round vote reset. */
  resetVotes(lobbyId: string): void {
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby) return;
    for (const p of lobby.players) {
      p.hasSubmittedScore = false;
      p.currentScore = undefined;
    }
  }

  /** Clears every handle and drops the lobby's round state. */
  cleanupLobby(lobbyId: string): void {
    this.clearVotingTimeout(lobbyId);
    this.cancelRevealCountdown(lobbyId, false);
    this.clearGraceRechecks(lobbyId);
    this.clearCountdown(lobbyId);
    const roundState = this.rounds.get(lobbyId);
    if (roundState) this.clearTeamAttackSafety(roundState);
    this.clearIntro(this.deps.getLobby(lobbyId), roundState);
    this.rounds.delete(lobbyId);
  }

  /**
   * Single reveal. Accepts lobbies in 'battle' only; returns null for
   * anything else so a second call never re-emits.
   */
  revealRound(
    lobbyId: string,
    reason: RevealReason,
  ): { lobby: Lobby; teamScores: TeamScores; teamConsensus: TeamConsensus } | null {
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby || lobby.gamePhase !== 'battle') return null;

    this.clearVotingTimeout(lobbyId);
    // force_reveal during the countdown reveals at once; the countdown must never fire afterwards.
    this.cancelRevealCountdown(lobbyId, false);
    this.clearGraceRechecks(lobbyId);
    this.clearIntro(lobby, this.rounds.get(lobbyId));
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
    lobby.revealReason = reason;
    const revealState = this.rounds.get(lobbyId) ?? { roundId: 0, ticketId: lobby.currentTicket?.id };
    revealState.revealRoster = new Set(lobby.players.filter(p => p.team !== 'spectators').map(p => p.id));
    this.rounds.set(lobbyId, revealState);

    if (roundConsensus && lobby.currentTicket) {
      try {
        this.deps.eventBus.emit('estimation:full_consensus_reached', {
          lobbyId,
          ticketId: lobby.currentTicket.id,
          voterIds,
          // A round revealed during the boss introduction took no time, not a negative one.
          ...(lobby.votingStartedAt
            ? { votingStartedAt: lobby.votingStartedAt > this.now() ? this.now() - 1 : lobby.votingStartedAt }
            : {}),
        });
      } catch (err) {
        gameLogger.error({ err, lobbyId }, 'full_consensus_reached listener failed');
      }
    }

    const emitTeam = (team: 'developers' | 'qa') => {
      if (lobby.teams[team].length === 0) return;
      try {
        this.deps.emitToLobby(lobbyId, 'estimation:votes_revealed', {
          votes: teamScores[team],
          team,
          reason,
        });
      } catch (err) {
        gameLogger.error({ err, lobbyId, team }, 'Failed to emit votes_revealed');
      }
    };
    emitTeam('developers');
    emitTeam('qa');

    try {
      this.deps.eventBus.emit('session:phase_changed', {
        lobbyId,
        oldPhase: 'battle',
        newPhase: 'discussion',
      });
    } catch (err) {
      gameLogger.error({ err, lobbyId }, 'phase_changed listener failed after reveal');
    }

    // SC-1 (D-04): agreement present at reveal starts the auto-advance countdown, or (D-17) waits
    // for the consensus team attack when one started; evaluateDiscussion grants no rewards (ESTM-03).
    this.guard(lobbyId, 'reveal agreement check', () => {
      this.evaluateDiscussion(lobbyId);
    });

    const total = lobby.players.filter(p => p.team !== 'spectators').length;
    gameLogger.info(
      { lobbyId, ticketId: lobby.currentTicket?.id, reason, voted: voterIds.length, total },
      'Round revealed',
    );

    return { lobby, teamScores, teamConsensus };
  }

  /**
   * Vote submission (ported from GameState.submitScore). Writes only
   * player.currentScore / hasSubmittedScore (D-02). Returns the lobby, or null
   * when the vote is rejected.
   */
  castVote(playerId: string, score: VoteValue): Lobby | null {
    const lobby = this.deps.getPlayerLobby(playerId);
    if (!lobby || lobby.gamePhase !== 'battle') return null;

    const player = lobby.players.find(p => p.id === playerId);
    if (!player || player.team === 'spectators') return null;

    // Security M-1 / T-53-19: reject values outside the configured scale.
    // D-12/D-13: 'break' is accepted only when the mode's rules allow it (Simple).
    if (isBreakVote(score)) {
      if (!this.rules(lobby).allowsBreakVote) {
        gameLogger.warn({ playerId, lobbyId: lobby.id }, 'Rejected break vote outside Simple');
        return null;
      }
    } else if (!isValidEstimationScore(score, lobby.estimationSettings)) {
      gameLogger.warn({ playerId, lobbyId: lobby.id, score }, 'Rejected out-of-scale submit_score');
      return null;
    }

    // A resubmission in the same round changes the vote; only the first counts.
    const isFirstVote = !player.hasSubmittedScore;
    if (isFirstVote) {
      recordVote(player.team, score);
    }
    player.currentScore = score;
    player.hasSubmittedScore = true;

    // UAT bug #8: announce the first vote on the server eventBus. Listeners run
    // synchronously; one that throws must not stop the round advancing.
    if (isFirstVote) {
      try {
        this.deps.eventBus.emit('estimation:vote_cast', {
          lobbyId: lobby.id,
          playerId,
          vote: score,
          team: player.team,
          // D-24: only the first vote of a round emits, so a changed vote never adds a speed sample.
          // A vote during the boss introduction counts from the round's start: StatsTracker drops earlier ones.
          ...(lobby.votingStartedAt
            ? { votingStartedAt: lobby.votingStartedAt, votedAt: Math.max(this.now(), lobby.votingStartedAt) }
            : {}),
        });
      } catch (err) {
        gameLogger.error({ err, playerId, lobbyId: lobby.id }, 'estimation:vote_cast listener failed');
      }
    }

    const reason = this.checkCompletion(lobby);
    if (reason) this.onCompletion(lobby, reason);
    return lobby;
  }

  /**
   * Completion reached. The mode's rules decide: reveal now (Battle), start the
   * guarded countdown (Simple auto-reveal, D-23) or wait for the host (D-22).
   */
  private onCompletion(lobby: Lobby, reason: RevealReason): void {
    const mode = this.rules(lobby).revealOnCompletion;
    if (mode === 'never') return;
    if (mode === 'countdown') {
      this.startRevealCountdown(lobby);
      return;
    }
    if (lobby.votingStartedAt) {
      recordVotingComplete(Math.max(0, this.now() - lobby.votingStartedAt));
    }
    this.revealRound(lobby.id, reason);
  }

  /** D-23: idempotent, so a vote change during the countdown does not restart it. */
  private startRevealCountdown(lobby: Lobby): void {
    const state = this.rounds.get(lobby.id);
    if (!state || state.revealCountdown) return;
    const { roundId, ticketId } = state;
    const ms = this.rules(lobby).revealCountdownMs;
    lobby.revealCountdown = { startedAt: this.now(), durationMs: ms };
    try {
      this.deps.emitToLobby(lobby.id, 'estimation:reveal_countdown', { remainingMs: ms });
    } catch (err) {
      gameLogger.error({ err, lobbyId: lobby.id }, 'Failed to emit reveal_countdown');
    }
    state.revealCountdown = setTimeout(
      () => this.guard(lobby.id, 'reveal countdown', () => this.onRevealCountdown(lobby.id, roundId, ticketId)),
      ms,
    );
  }

  private onRevealCountdown(lobbyId: string, roundId: number, ticketId: string | undefined): void {
    const state = this.rounds.get(lobbyId);
    const lobby = this.deps.getLobby(lobbyId);
    if (!state || state.roundId !== roundId) return;
    state.revealCountdown = undefined;
    if (!lobby || lobby.gamePhase !== 'battle' || lobby.currentTicket?.id !== ticketId) return;
    if (this.checkCompletion(lobby)) {
      if (lobby.votingStartedAt) recordVotingComplete(this.now() - lobby.votingStartedAt);
      this.revealRound(lobbyId, 'all_voted');
    } else {
      this.cancelRevealCountdown(lobbyId, true);
    }
  }

  private clearGraceRechecks(lobbyId: string): void {
    const state = this.rounds.get(lobbyId);
    if (!state?.graceRechecks) return;
    for (const h of state.graceRechecks) clearTimeout(h);
    state.graceRechecks.clear();
  }

  private cancelRevealCountdown(lobbyId: string, announce: boolean): void {
    const state = this.rounds.get(lobbyId);
    if (state?.revealCountdown) clearTimeout(state.revealCountdown);
    if (state) state.revealCountdown = undefined;
    const lobby = this.deps.getLobby(lobbyId);
    if (!lobby) return;
    const had = lobby.revealCountdown !== undefined;
    lobby.revealCountdown = undefined;
    if (announce && had) {
      try {
        this.deps.emitToLobby(lobbyId, 'estimation:reveal_countdown', { remainingMs: null });
      } catch (err) {
        gameLogger.error({ err, lobbyId }, 'Failed to emit reveal_countdown cancel');
      }
    }
  }

  /**
   * D-24 / Pitfall 4: isPlayerDisconnected is true for the whole 10-minute
   * session grace. Battle keeps that as is; Simple only counts a voter as
   * absent once they have been gone for reconnectGraceMs, so a reload never
   * completes the round.
   */
  private isAbsent(lobby: Lobby, playerId: string): boolean {
    if (!this.deps.isPlayerDisconnected(playerId)) return false;
    const grace = this.rules(lobby).reconnectGraceMs;
    if (grace === 0) return true;
    const now = this.now();
    return now - (this.disconnectedAt.get(playerId) ?? now) >= grace;
  }

  /**
   * Completion rules (D-20, unchanged): everyone voted, every connected voter
   * voted, or 75% of connected voters after 30 s with at least 2 connected.
   */
  checkCompletion(lobby: Lobby): Exclude<RevealReason, 'timeout' | 'host_force' | 'recheck'> | null {
    const voters = lobby.players.filter(p => p.team !== 'spectators');
    const connected = voters.filter(p => !this.isAbsent(lobby, p.id));
    const submitted = voters.filter(p => p.hasSubmittedScore);
    const connectedSubmitted = connected.filter(p => p.hasSubmittedScore);

    if (voters.length > 0 && submitted.length === voters.length) {
      gameLogger.info({ playerCount: voters.length }, 'All players voted - advancing to reveal');
      return 'all_voted';
    }

    if (connected.length > 0 && connectedSubmitted.length === connected.length) {
      gameLogger.info(
        { connectedCount: connected.length, disconnectedCount: voters.length - connected.length },
        'All connected players voted - advancing to reveal',
      );
      return 'all_connected_voted';
    }

    const elapsed = this.now() - (lobby.votingStartedAt || 0);
    // Pitfall 6: the majority rule never applies in Simple.
    if (this.rules(lobby).majorityRule && elapsed >= MAJORITY_MIN_VOTING_MS && connected.length >= 2) {
      const pct = connectedSubmitted.length / connected.length;
      if (pct >= MAJORITY_THRESHOLD) {
        gameLogger.info(
          { voted: connectedSubmitted.length, total: connected.length, percentage: Math.round(pct * 100), seconds: Math.round(elapsed / 1000) },
          'Majority vote reached',
        );
        return 'majority';
      }
    }
    return null;
  }

  /**
   * D-18: re-check completion after the triggering operation has returned.
   * Deferred on a microtask so a stale-name rejoin (player_left fires before
   * the rejoiner is added) is judged on the final roster (ESTM-06).
   */
  scheduleCompletionRecheck(lobbyId: string): void {
    const state = this.rounds.get(lobbyId);
    if (!state || state.recheckQueued) return;
    state.recheckQueued = true;
    queueMicrotask(() => this.guard(lobbyId, 'completion recheck', () => {
      const current = this.rounds.get(lobbyId);
      if (!current) return;
      current.recheckQueued = false;
      const lobby = this.deps.getLobby(lobbyId);
      if (!lobby || lobby.gamePhase !== 'battle') return;
      const anyVote = lobby.players.some(p => p.team !== 'spectators' && p.hasSubmittedScore);
      const rule = anyVote ? this.checkCompletion(lobby) : null;
      if (!rule) {
        // WR-02: completion no longer holds, so a running countdown is dead.
        if (current.revealCountdown || lobby.revealCountdown) this.cancelRevealCountdown(lobbyId, true);
        return;
      }
      gameLogger.info({ lobbyId, rule }, 'Completion recheck satisfied');
      this.onCompletion(lobby, 'recheck');
    }));
  }

  /** SC-1: roster changes during discussion re-check agreement (guarded; never escapes into the emitter). */
  private recheckDiscussion(lobbyId: string): void {
    if (this.deps.getLobby(lobbyId)?.gamePhase !== 'discussion') return;
    this.guard(lobbyId, 'discussion re-check', () => {
      this.evaluateDiscussion(lobbyId);
    });
  }

  handlePlayerLeft(payload: { lobbyId: string; playerId: string }): void {
    this.disconnectedAt.delete(payload.playerId);
    this.recheckDiscussion(payload.lobbyId);
    this.scheduleCompletionRecheck(payload.lobbyId);
  }

  handlePlayerDisconnected(payload: { lobbyId: string; playerId: string; disconnectedAt?: number }): void {
    this.disconnectedAt.set(payload.playerId, payload.disconnectedAt ?? this.now());
    this.recheckDiscussion(payload.lobbyId);
    this.scheduleCompletionRecheck(payload.lobbyId);
    this.scheduleGraceRecheck(payload.lobbyId);
  }

  /** WR-02: a joining voter can break completion during the countdown. */
  handlePlayerJoined(payload: { lobbyId: string; playerId: string }): void {
    this.scheduleCompletionRecheck(payload.lobbyId);
  }

  /** WR-02: a reconnect can break completion (past-grace voter is present again). */
  handlePlayerConnectionChanged(payload: { lobbyId: string; playerId: string; connected: boolean }): void {
    if (!payload.connected) return;
    this.disconnectedAt.delete(payload.playerId);
    this.scheduleCompletionRecheck(payload.lobbyId);
  }

  /** WR-01 (T-57-48): at round start, re-arm one recheck per still-disconnected voter for the remaining grace. */
  private rearmGraceRechecks(lobby: Lobby): void {
    const grace = this.rules(lobby).reconnectGraceMs;
    if (grace <= 0) return;
    const now = this.now();
    for (const p of lobby.players) {
      if (p.team === 'spectators' || !this.deps.isPlayerDisconnected(p.id)) continue;
      const since = this.disconnectedAt.get(p.id) ?? now;
      const remaining = since + grace - now;
      if (remaining > 0) this.scheduleGraceRecheck(lobby.id, remaining + 1);
    }
  }

  /** D-24: one-shot recheck once the reconnect grace has elapsed (T-57-18: one per disconnect, cleared at round boundaries). */
  private scheduleGraceRecheck(lobbyId: string, delayMs?: number): void {
    const lobby = this.deps.getLobby(lobbyId);
    const state = this.rounds.get(lobbyId);
    if (!lobby || !state || lobby.gamePhase !== 'battle') return;
    const grace = this.rules(lobby).reconnectGraceMs;
    if (grace <= 0) return;
    const { roundId, ticketId } = state;
    const set = (state.graceRechecks ??= new Set());
    const handle: ReturnType<typeof setTimeout> = setTimeout(() => {
      set.delete(handle);
      this.guard(lobbyId, 'grace recheck', () => {
        const current = this.rounds.get(lobbyId);
        const l = this.deps.getLobby(lobbyId);
        if (!current || current.roundId !== roundId || !l) return;
        if (l.gamePhase !== 'battle' || l.currentTicket?.id !== ticketId) return;
        this.scheduleCompletionRecheck(lobbyId);
      });
    }, delayMs ?? grace + 1);
    set.add(handle);
  }

  /** D-18/D-19: a move to Spectators mid-round drops that vote and rechecks. */
  handleTeamChanged(payload: { lobbyId: string; playerId: string; oldTeam: TeamType; newTeam: TeamType }): void {
    const lobby = this.deps.getLobby(payload.lobbyId);
    if (lobby?.gamePhase === 'discussion') {
      // SC-1: the reveal roster plus players[].team decide who counts; the vote stays.
      this.recheckDiscussion(payload.lobbyId);
      return;
    }
    // D-31: Simple clears the vote on any mid-round team change, not just a move to Spectators.
    const clearsOnSwitch = !!lobby && this.rules(lobby).clearVoteOnTeamSwitch && payload.oldTeam !== payload.newTeam;
    if (payload.newTeam !== 'spectators' && !clearsOnSwitch) return;
    if (!lobby || lobby.gamePhase !== 'battle') return;
    const player = lobby.players.find(p => p.id === payload.playerId);
    if (player) {
      player.currentScore = undefined;
      player.hasSubmittedScore = false;
    }
    this.scheduleCompletionRecheck(payload.lobbyId);
  }

  /** Host force reveal (D-23): host only, phase 'battle', at least one non-spectator vote. */
  forceReveal(playerId: string): ForceRevealResult {
    const lobby = this.deps.getPlayerLobby(playerId);
    if (!lobby) return { ok: false, reason: 'not_in_lobby' };
    if (lobby.gamePhase !== 'battle') return { ok: false, reason: 'not_in_battle' };

    if (!canPerform(lobby, playerId, 'run_round')) return { ok: false, reason: 'not_host' };

    const anyVote = lobby.players.some(p => p.team !== 'spectators' && p.hasSubmittedScore);
    if (!anyVote) return { ok: false, reason: 'no_votes' };

    this.revealRound(lobby.id, 'host_force');
    return { ok: true };
  }
}
