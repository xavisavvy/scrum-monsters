import { useGameState } from '@/lib/stores/useGameState';
import type { SimpleHandState } from '../useSimpleHand';
import type { SimpleRound } from '../useSimpleRound';
import './phone-controls.css';

/** The line under the table. Always mounted, so a change of text is read out. */
export function PhoneStatus({
  hand,
  round,
  cardsOpen,
}: {
  hand: SimpleHandState;
  round: SimpleRound;
  cardsOpen: boolean;
}) {
  const revealReason = useGameState((s) => s.currentLobby?.revealReason);

  let text = '';
  if (round.phase === 'discussion') {
    if (round.ticketPick) {
      text = round.canRunRound ? "Pick the ticket's number" : 'Waiting for the host';
    } else if (round.allAgreed) text = 'Everyone agrees';
    else if (round.canRunRound) text = 'Pick a number per team';
    else if (revealReason === 'timeout') text = "Time's up. Cards revealed.";
    else text = 'Votes are in. Discuss.';
  } else if (round.phase === 'battle' && cardsOpen && hand.playing) {
    text = 'Pick a card to vote';
  }

  return (
    <p className="psc-status" data-testid="phone-status" aria-live="polite">
      {text}
    </p>
  );
}
