import { useEffect, useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { describeTeamResult } from '@shared/nearestCard';
import { selectTeamStatuses } from './table/finalizePicksStore';

const TEAM_LABEL = { developers: 'Developers', qa: 'QA' } as const;

/**
 * The text for the Simple screen's sr-only live region: how many have voted,
 * then the results. Counts only before the reveal, never a vote (T-57-41).
 */
export function useSimpleAnnouncements(): string {
  const lobby = useGameState((s) => s.currentLobby);
  const phase = lobby?.gamePhase;
  const voting = phase === 'battle' || phase === 'scoring';
  const voters = (lobby?.players ?? []).filter((p) => p.team !== 'spectators');
  const votedCount = voters.filter((p) => p.hasSubmittedScore).length;
  const total = voters.length;

  const [announcement, setAnnouncement] = useState('');
  const lastBucket = useRef(-1);
  useEffect(() => {
    if (!voting) {
      lastBucket.current = -1;
      return;
    }
    if (total === 0) return;
    const bucket = Math.floor((4 * votedCount) / total);
    if (bucket !== lastBucket.current || votedCount === total) {
      setAnnouncement(`${votedCount} of ${total} voted`);
      lastBucket.current = bucket;
    }
  }, [voting, votedCount, total]);

  useEffect(() => {
    if (phase !== 'discussion' || !lobby) return;
    const statuses = selectTeamStatuses(lobby);
    const parts: string[] = [];
    for (const t of ['developers', 'qa'] as const) {
      const agreement = statuses[t];
      if (!agreement) continue;
      // Every vote, as the table's TeamHalfResult gets them: votedValues is the
      // de-duplicated set, which skews the nearest card.
      const votes = (lobby.players ?? []).filter((p) => p.team === t).map((p) => p.currentScore);
      const result = describeTeamResult(agreement, votes, lobby.estimationSettings);
      if (result.kind === 'none') continue;
      parts.push(
        `${TEAM_LABEL[t]}: ${result.kind === 'consensus' ? 'Consensus' : 'Nearest'} ${result.label}`,
      );
    }
    setAnnouncement(`Cards revealed.${parts.length ? ` ${parts.join('. ')}.` : ''}`);
    // Announce once on entering discussion, so not again as the lobby changes.
  }, [phase]);

  return announcement;
}
