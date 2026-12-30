import { useEffect, useRef } from 'react';
import { ChevronUp } from 'lucide-react';
import { useRevealCountdown } from '@/lib/hooks/useRevealCountdown';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';
import { selectOwnHasSubmitted, useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import type { Lobby } from '@shared/gameEvents';
import { hasVoted } from '../table/throwEligibility';
import { handLabel, type SimpleHandState } from '../useSimpleHand';
import type { SimpleRound } from '../useSimpleRound';
import './phone-controls.css';

/** The reveal is running: its countdown, or the short phases after it. */
export function selectRevealing(s: { currentLobby: Lobby | null }): boolean {
  const lobby = s.currentLobby;
  const phase = lobby?.gamePhase;
  return phase === 'reveal' || phase === 'scoring' || (phase === 'battle' && !!lobby?.revealCountdown);
}

/** The only reader of the countdown, which renders it four times a second. */
function RevealingText() {
  return <>Revealing in {useRevealCountdown() ?? 1}</>;
}

/** Someone else is at the table to throw at: the rule of the desktop's hint. */
function selectThrowTarget(s: ReturnType<typeof useGameState.getState>): boolean {
  const lobby = s.currentLobby;
  if (!lobby || lobby.estimationSettings?.throwingEnabled === false) return false;
  return (lobby.players ?? []).some(
    (p) =>
      p.team !== 'spectators' &&
      p.id !== s.currentPlayer?.id &&
      !lobby.offlinePlayerIds?.includes(p.id) &&
      hasVoted(p),
  );
}

/**
 * What the cards shrink to: what you voted and how many are missing. A tap
 * asks for the cards again.
 */
export function PhoneVotedLine({
  hand,
  round,
  lowest,
  takeFocus,
  onOpenCards,
}: {
  hand: SimpleHandState;
  round: SimpleRound;
  lowest: boolean;
  /** Take the focus when the line appears (after a vote was sent). */
  takeFocus: boolean;
  onOpenCards: () => void;
}) {
  const revealing = useGameState(selectRevealing);
  const counted = useGameState(selectOwnHasSubmitted);
  const throwTarget = useGameState(selectThrowTarget);
  const hintDismissed = useThrowPrefs((s) => s.hintDismissed);
  const button = useRef<HTMLButtonElement>(null);
  const text = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (takeFocus) (button.current ?? text.current)?.focus({ preventScroll: true });
  }, [takeFocus]);

  // Right after Cast Vote the lobby does not have your vote yet.
  const waiting = round.waitingFor - (hand.playing && hand.hasVoted && !counted ? 1 : 0);
  let rest = `waiting for ${waiting}`;
  if (waiting <= 0) {
    rest = round.canRunRound ? 'everyone is in' : 'waiting for the host';
    // Nobody is missing and yet not all have voted: every voter is offline.
    if (!hand.playing && !round.allVoted) rest = 'nobody is online';
  }

  const showHint =
    hand.playing && counted && waiting > 0 && !revealing && !hintDismissed && throwTarget;

  return (
    <div className="psc-voted" data-lowest={lowest || undefined}>
      {showHint && (
        <p className="psc-hint" data-testid="throw-hint">
          Waiting? Tap a player to throw something.
        </p>
      )}
      <div className="psc-row" data-lowest={lowest || undefined}>
        {hand.playing && !revealing ? (
          <button
            ref={button}
            type="button"
            className="psc-line phone-focus phone-tap"
            data-testid="voted-line"
            onClick={() => {
              ignoreTapsBriefly();
              onOpenCards();
            }}
          >
            <span>
              {hand.baseline === null ? (
                'Your vote is in'
              ) : (
                <>
                  You voted <span className="psc-value">{handLabel(hand.baseline)}</span>
                </>
              )}
              , {rest}
            </span>
            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        ) : (
          <p ref={text} tabIndex={-1} className="psc-line phone-focus" data-testid="voted-line">
            <span>{revealing ? <RevealingText /> : `Watching, ${rest}`}</span>
          </p>
        )}
      </div>
    </div>
  );
}
