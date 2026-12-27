import { useEffect, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import { selectOwnHasSubmitted, useGameState } from '@/lib/stores/useGameState';
import { usePhoneArena, type PhoneVote } from './phoneArena';
import './phone-vote.css';

/**
 * The line the vote panel shrinks to: what you voted and how many are
 * missing. It opens the ticket details.
 */
export function VotedLine({ vote }: { vote: PhoneVote }) {
  const { openTicketDetails } = usePhoneArena();
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const spectator = useGameState(s => s.currentPlayer?.team === 'spectators');
  const counted = useGameState(selectOwnHasSubmitted);

  // Right after Submit the lobby does not have your vote yet.
  const ownUncounted = !spectator && vote.submitted && !counted ? 1 : 0;
  const waiting = vote.waitingFor - ownUncounted;
  const rest = waiting > 0 ? `waiting for ${waiting}` : 'revealing';
  const value = spectator ? null : vote.submittedLabel;
  const lead = spectator ? 'Spectating' : value === null ? 'Your vote is in' : 'You voted ';

  // Read out once, when the line appears, not on every change of the number.
  const [spoken] = useState(() => (spectator ? '' : `${lead}${value ?? ''}, ${rest}`));
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => setAnnouncement(spoken), [spoken]);

  if (gamePhase === 'reveal' || gamePhase === 'scoring') {
    return (
      <div className="pv-line" data-testid="voted-line">
        <span className="pv-line-text">Revealing estimates</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        className="pv-line phone-focus phone-tap"
        data-testid="voted-line"
        aria-haspopup="dialog"
        onClick={openTicketDetails}
      >
        <span className="pv-line-text">
          {lead}
          {value !== null && <span className="pv-line-value">{value}</span>}
          , {rest}
        </span>
        <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
      <span role="status" className="sr-only">{announcement}</span>
    </>
  );
}
