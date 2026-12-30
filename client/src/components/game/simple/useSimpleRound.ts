import type { EstimationSettings, GamePhase } from '@shared/gameEvents';
import {
  allParticipatingAgreed,
  finalizeStoryPoints,
  isFinalizeReady,
  needsTicketPick,
  type TeamPicks,
  type TeamStatuses,
} from '@shared/teamConsensus';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { everyOnlineVoterVoted } from './useSimpleHand';
import {
  buildDeck,
  buildFinalizePayload,
  getValidPicks,
  selectTeamStatuses,
  useFinalizePicks,
  type DeckCard,
} from './table/finalizePicksStore';

export interface SimpleRound {
  phase: GamePhase;
  canRunRound: boolean;
  canEndGame: boolean;
  /** Voters who have voted, offline ones included. */
  submitted: number;
  /** Online Developers and QA who have not voted. */
  waitingFor: number;
  allVoted: boolean;
  autoReveal: boolean;
  ticketId: string | null;
  settings: EstimationSettings | undefined;
  statuses: TeamStatuses;
  allAgreed: boolean;
  /** No team is taking part: one number for the ticket. */
  ticketPick: boolean;
  deck: DeckCard[];
  validPicks: TeamPicks;
  /** Every team that needs a number has one. */
  canFinalize: boolean;
  /** Agreed values plus valid picks, in points. */
  total: number | undefined;
  reveal: () => void;
  advance: () => void;
  /** Pass the ticket's number only when ticketPick is true. */
  finalize: (storyPoints?: number) => void;
}

/**
 * The host's rules of a Simple round: counts, picks and the three sends
 * (Phase 57 D-21/D-22/D-28, Phase 67 D-08/D-09). null while there is no lobby.
 * The rights here decide what is shown; the server checks them again.
 * It leaves the reveal countdown to its callers: reading that renders them
 * four times a second.
 */
export function useSimpleRound(): SimpleRound | null {
  const canRunRound = useCanPerform('run_round');
  const canEndGame = useCanPerform('end_game');
  const lobby = useGameState((s) => s.currentLobby);
  const playerId = useGameState((s) => s.currentPlayer?.id);
  const emit = useWebSocket((s) => s.emit);
  const stagedTicketId = useFinalizePicks((s) => s.ticketId);
  const stagedPicks = useFinalizePicks((s) => s.picks);

  if (!lobby) return null;

  const phase = lobby.gamePhase;
  const voters = (lobby.players ?? []).filter((p) => p.team !== 'spectators');
  const settings = lobby.estimationSettings;
  const ticketId = lobby.currentTicket?.id ?? null;
  const statuses = selectTeamStatuses(lobby);
  const allAgreed = allParticipatingAgreed(statuses);
  const ticketPick = needsTicketPick(statuses);
  const deck = buildDeck(settings);
  const validPicks = getValidPicks(statuses, stagedTicketId === ticketId ? stagedPicks : {}, deck);
  const canFinalize = isFinalizeReady(statuses, validPicks);
  const discussing = canRunRound && phase === 'discussion';

  return {
    phase,
    canRunRound,
    canEndGame,
    submitted: voters.filter((p) => p.hasSubmittedScore).length,
    waitingFor: voters.filter(
      (p) => !p.hasSubmittedScore && !lobby.offlinePlayerIds?.includes(p.id),
    ).length,
    allVoted: everyOnlineVoterVoted(lobby),
    autoReveal: !!settings?.autoReveal,
    ticketId,
    settings,
    statuses,
    allAgreed,
    ticketPick,
    deck,
    validPicks,
    canFinalize,
    total: finalizeStoryPoints(statuses, validPicks),
    reveal: () => {
      if (canRunRound && phase === 'battle') emit('force_reveal');
    },
    advance: () => {
      if (!discussing || !allAgreed || !playerId) return;
      emit('advancePhaseNow', { lobbyId: lobby.id, playerId });
    },
    finalize: (storyPoints) => {
      if (!discussing) return;
      if (ticketPick) {
        if (deck.some((d) => d.estimate === storyPoints)) emit('finalize_estimate', { storyPoints });
      } else if (canFinalize) {
        emit('finalize_estimate', buildFinalizePayload(statuses, validPicks));
      }
    },
  };
}
