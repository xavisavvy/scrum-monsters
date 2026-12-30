import type { CSSProperties } from 'react';
import { RetroButton } from '@/components/ui/retro-button';
import { useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { NudgeButton } from '../../Nudge';
import type { SimpleHandState } from '../useSimpleHand';
import type { SimpleRound } from '../useSimpleRound';
import { selectRevealing } from './PhoneVotedLine';
import './phone-controls.css';

/** The host's next step in discussion. Never both Advance Now and Finalize. */
function MainButton({ round, ticketValue }: { round: SimpleRound; ticketValue: number | null }) {
  let label = 'Finalize';
  let run: (() => void) | null = null;
  if (round.allAgreed) {
    label = 'Advance Now';
    run = round.advance;
  } else if (round.ticketPick) {
    if (ticketValue !== null) {
      label = `Finalize ${ticketValue}`;
      run = () => round.finalize(ticketValue);
    }
  } else if (round.canFinalize) {
    // The total is partial until every team has its number.
    label = `Finalize ${round.total}`;
    run = () => round.finalize();
  }

  return (
    <div className="psc-main" style={{ '--chars': label.length } as CSSProperties}>
      <RetroButton
        className="psc-btn psc-fit phone-primary phone-focus"
        data-testid="round-main"
        disabled={!run}
        onClick={() => {
          // The next ticket's buttons take this place.
          ignoreTapsBriefly();
          run?.();
        }}
      >
        {label}
      </RetroButton>
    </div>
  );
}

/** The lowest row: only the next step of the round, and Change Vote. */
export function PhoneRoundButtons({
  hand,
  round,
  cardsOpen,
  ticketValue,
  onOpenCards,
}: {
  hand: SimpleHandState;
  round: SimpleRound;
  cardsOpen: boolean;
  ticketValue: number | null;
  onOpenCards: () => void;
}) {
  const revealing = useGameState(selectRevealing);
  const { canRunRound, allVoted } = round;

  if (round.phase === 'discussion') {
    if (cardsOpen || (!canRunRound && !hand.playing)) return null;
    return (
      // Keys, or Reveal Cards would turn into Change Vote and keep the focus.
      <div key="discussion" className="psc-row psc-round psc-discussion" data-lowest="true">
        {hand.playing &&
          (hand.joinedLate ? (
            <p className="psc-late" data-with-main={canRunRound || undefined}>
              Vote from next ticket
            </p>
          ) : (
            <RetroButton
              variant="secondary"
              size="sm"
              className={`psc-btn phone-focus ${canRunRound ? 'psc-change' : 'psc-grow phone-primary'}`}
              data-testid="change-vote"
              onClick={() => {
                ignoreTapsBriefly();
                onOpenCards();
              }}
            >
              {hand.hasVoted ? 'Change Vote' : 'Cast Vote'}
            </RetroButton>
          ))}
        {canRunRound && <MainButton round={round} ticketValue={ticketValue} />}
      </div>
    );
  }

  if (!canRunRound || (round.phase !== 'battle' && !revealing)) return null;

  // Gold once it is the next step; for a host without cards it is the one main button.
  const gold = !cardsOpen && !revealing && (allVoted || !hand.playing);
  // With auto-reveal the countdown takes over, so nothing asks for a tap.
  const pulse = gold && allVoted && !round.autoReveal;

  return (
    <div key="battle" className="psc-row psc-round" data-lowest="true">
      <RetroButton
        className={`psc-btn psc-reveal psc-grow phone-focus${gold ? ' phone-primary' : ''}`}
        data-testid="reveal-cards"
        data-pulse={pulse}
        disabled={revealing || round.submitted === 0}
        onClick={() => {
          ignoreTapsBriefly();
          round.reveal();
        }}
      >
        Reveal Cards
        {pulse && <span className="psc-ring" aria-hidden="true" />}
      </RetroButton>
      {!revealing && <NudgeButton compact className="psc-btn" />}
    </div>
  );
}
