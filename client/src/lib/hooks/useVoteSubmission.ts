import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState, selectOwnHasSubmitted } from '@/lib/stores/useGameState';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';

/** How long an unconfirmed vote may show as cast before the deck comes back. */
export const VOTE_CONFIRM_TIMEOUT_MS = 3000;

/** A deck entry: a number, a T-shirt size or '?'. */
export type VoteOption = number | string;

export interface TeamVoteCount {
  voted: number;
  total: number;
}

/**
 * The voting rules shared by every voting panel. The picked value is local to
 * the caller, so call it once per panel. Teammates' votes are never read here:
 * only who has voted (votes stay secret until the reveal).
 */
export function useVoteSubmission({ toast: withToast = true }: { toast?: boolean } = {}) {
  const [selected, select] = useState<VoteOption | null>(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const emit = useWebSocket(s => s.emit);
  // Narrow selectors: a boss HP update replaces currentLobby but keeps these
  // slices referentially equal, so the caller does not re-render on it.
  const estimationSettings = useGameState(s => s.currentLobby?.estimationSettings);
  const players = useGameState(s => s.currentLobby?.players);
  const offlineIds = useGameState(s => s.currentLobby?.offlinePlayerIds);
  const hasPlayer = useGameState(s => s.currentPlayer !== null);
  const playerHasSubmitted = useGameState(selectOwnHasSubmitted);

  // Reset local hasSubmitted state when server state changes
  useEffect(() => {
    if (hasPlayer && !playerHasSubmitted) {
      setHasSubmitted(false);
      select(null);
    }
    // Only re-run when the submission flag flips, not on every currentPlayer change.
  }, [playerHasSubmitted]);

  // A vote refused, or sent over a line nobody knows is dead yet, never reaches the lobby. Keep
  // the picked value, so one tap sends it again.
  useEffect(() => {
    if (!hasSubmitted || playerHasSubmitted) return;
    const timer = setTimeout(() => {
      setHasSubmitted(false);
      toast.error("Your vote didn't go through. Submit it again.", { id: 'score-submitted' });
    }, VOTE_CONFIRM_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [hasSubmitted, playerHasSubmitted]);

  // The server's flag survives a reload; local state alone came back false and
  // re-showed the deck to a player who had already voted (walkthrough Stop 9).
  const submitted = hasSubmitted || !!playerHasSubmitted;

  const submit = () => {
    if (selected === null) return;

    // Convert T-shirt sizes to numeric points
    const scoreToSubmit = toSubmittedScore(selected, estimationSettings);

    emit('submit_score', { score: scoreToSubmit });
    setHasSubmitted(true);
    if (withToast) {
      toast.success('Estimate Submitted!', {
        description: `You voted ${selected} story points`,
        duration: 2000,
        id: 'score-submitted',
      });
    }
  };

  const options = [...getScoringOptions(estimationSettings), '?'].map(value => ({
    value,
    label: getScoreDisplayText(value, estimationSettings),
  }));

  const count = (inTeam: (team: string) => boolean): TeamVoteCount => {
    const members = players?.filter(p => inTeam(p.team)) ?? [];
    return { voted: members.filter(p => p.hasSubmittedScore).length, total: members.length };
  };
  const teams = {
    dev: count(t => t === 'developers'),
    qa: count(t => t === 'qa'),
    all: count(t => t !== 'spectators'),
  };

  return {
    options,
    selected,
    select,
    submit,
    submitted,
    // Null after a reload: votes stay secret until reveal, even from their owner.
    submittedLabel: submitted && selected !== null ? String(selected) : null,
    teams,
    // Nobody waits for an offline player: the server reveals without them.
    waitingFor: players?.filter(
      p => p.team !== 'spectators' && !p.hasSubmittedScore && !offlineIds?.includes(p.id),
    ).length ?? 0,
  };
}
