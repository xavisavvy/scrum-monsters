import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Player } from '@shared/gameEvents';
import type { VoteValue } from '@shared/voteValue';
import {
  computeTeamStatuses,
  allParticipatingAgreed,
  needsTicketPick,
  type FinalizePicks,
} from '@shared/teamConsensus';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';
import { countVotes, sortByVote } from '@/lib/utils/voteSummary';

export type PlayerWithScore = Player & { score: VoteValue };

export interface DiscussionOption {
  /** The deck entry: a number, a T-shirt size or '?'. Unique, so use it as the key. */
  option: number | string;
  /** The same pick in story points, the unit of `selected` and of votes. */
  value: VoteValue;
  label: string;
}

const NO_PLAYERS: Player[] = [];
const NO_IDS: string[] = [];

// Players with votes, sorted by vote (lowest first, '?' last) so the people
// at either end who need to negotiate stand out (#14).
const withVotes = (players: Player[]): PlayerWithScore[] =>
  sortByVote(
    players
      .filter((p) => p.currentScore !== undefined)
      .map((p) => ({ ...p, score: p.currentScore! })),
    (p) => p.score,
  );

/**
 * The discussion rules shared by every discussion panel. Null without a lobby,
 * player or ticket. The picked value is local to the caller, so call it once
 * per panel.
 */
export function useDiscussion() {
  // Narrow, shallow-compared reads: a boss HP update re-renders nothing here.
  const lobbyId = useGameState((s) => s.currentLobby?.id);
  const gamePhase = useGameState((s) => s.currentLobby?.gamePhase);
  const ticket = useGameState((s) => s.currentLobby?.currentTicket);
  const developers = useGameState(useShallow((s) => s.currentLobby?.teams.developers ?? NO_PLAYERS));
  const qa = useGameState(useShallow((s) => s.currentLobby?.teams.qa ?? NO_PLAYERS));
  const offlineIds = useGameState(useShallow((s) => s.currentLobby?.offlinePlayerIds ?? NO_IDS));
  const published = useGameState((s) => s.currentLobby?.discussionStatus);
  const estimationSettings = useGameState((s) => s.currentLobby?.estimationSettings);
  const playerId = useGameState((s) => s.currentPlayer?.id);
  const team = useGameState((s) => s.currentPlayer?.team);
  // From the lobby, which forgets votes at every new ticket; currentPlayer does not.
  const ownVote = useGameState((s) => s.currentLobby?.players.find((p) => p.id === s.currentPlayer?.id)?.currentScore);
  const { emit, socket } = useWebSocket(useShallow((s) => ({ emit: s.emit, socket: s.socket })));
  const canRunRound = useCanPerform('run_round');
  const [selected, select] = useState<VoteValue | null>(ownVote ?? null);
  // The row whose remove question is open.
  const [askingAbout, setAskingAbout] = useState<string | null>(null);

  // Follow your own vote when the server changes it.
  useEffect(() => {
    if (ownVote !== undefined) select(ownVote);
  }, [ownVote]);

  if (!lobbyId || !playerId || !ticket) return null;

  // Same rule the server uses (D-04), fed from the same rosters the panels list.
  // WR-01: the server publishes statuses from the reveal roster; the local computation only
  // covers the moment before the first estimation:discussion_status arrives.
  const statuses = published && published.ticketId === ticket.id
    ? published.teamStatuses
    : computeTeamStatuses([...developers, ...qa]);
  const allAgreed = allParticipatingAgreed(statuses);
  const votes = { developers: withVotes(developers), qa: withVotes(qa) };
  const canVote = team === 'developers' || team === 'qa';
  // Offline players who never voted are listed so they can be seen and removed.
  // A row with an open question stays when its player returns, so the menu can
  // close the question and say why.
  const offlineNoVote = (players: Player[]) =>
    players.filter(
      (p) => p.currentScore === undefined && (offlineIds.includes(p.id) || p.id === askingAbout),
    );

  // Only voters get a deck; a spectator host picks in the finalize panel.
  const options: DiscussionOption[] = !canVote ? [] : [...getScoringOptions(estimationSettings), '?'].map((option) => ({
    option,
    value: toSubmittedScore(option, estimationSettings),
    label: getScoreDisplayText(option, estimationSettings),
  }));

  return {
    ticket,
    statuses,
    allAgreed,
    noTeamTakesPart: needsTicketPick(statuses),
    autoAdvance: estimationSettings?.autoAdvance === true,
    votes,
    // Rows only: these players count in no tally or status.
    offlineWithoutVote: { developers: offlineNoVote(developers), qa: offlineNoVote(qa) },
    offlineIds,
    onRemoveConfirmChange: (id: string, open: boolean) =>
      setAskingAbout((current) => (open ? id : current === id ? null : current)),
    tallies: {
      developers: countVotes(votes.developers.map((p) => p.score)),
      qa: countVotes(votes.qa.map((p) => p.score)),
    },
    options,
    selected,
    select,
    canVote,
    ownVote,
    hasChange: selected !== null && selected !== ownVote,
    canRunRound,
    updateVote: () => {
      if (selected === null || !canVote) return;
      emit('update_discussion_vote', { score: selected });
    },
    advance: () => {
      if (!allAgreed || gamePhase !== 'discussion') return;
      socket?.emit('advancePhaseNow', { lobbyId, playerId });
    },
    finalize: (picks: FinalizePicks) => {
      socket?.emit('finalize_estimate', picks);
    },
  };
}
