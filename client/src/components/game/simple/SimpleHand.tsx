import React, { useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { RetroButton } from '@/components/ui/retro-button';
import { useGameState } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { VOTE_CONFIRM_TIMEOUT_MS } from '@/lib/hooks/useVoteSubmission';
import { useRevealCountdown } from '@/lib/hooks/useRevealCountdown';
import { getScoreDisplayText } from '@/lib/estimationScale';
import { BREAK_VOTE, BREAK_VOTE_LABEL } from '@shared/voteValue';
import { BreakGlyph } from './BreakGlyph';
import { everyOnlineVoterVoted, useSimpleHand, type SimpleHandState } from './useSimpleHand';

export { everyOnlineVoterVoted, VOTE_CONFIRM_TIMEOUT_MS };

const JOINED_LATE_NOTE = 'You joined during this ticket. You can vote on the next one.';

/**
 * Simple mode's deck (Phase 57 D-15): a hand of cards under the table. Fanned on wide
 * screens, a 4-column grid on phones. Stays open after voting so a vote can be changed
 * quietly (D-11), includes the break card (D-12) and re-votes after reveal (D-20).
 * Pass `hand` when the vote state lives further up; alone it keeps its own.
 */
export function SimpleHand({ hand }: { hand?: SimpleHandState }) {
  return hand ? <HandCards hand={hand} /> : <OwnHand />;
}

function OwnHand() {
  return <HandCards hand={useSimpleHand()} />;
}

function HandCards({ hand }: { hand: SimpleHandState }) {
  const prefersReducedMotion = useReducedMotion();
  const isMobile = useIsMobile();
  const canRunRound = useCanPerform('run_round');
  const gamePhase = useGameState((s) => s.currentLobby?.gamePhase);
  const allVoted = useGameState((s) => everyOnlineVoterVoted(s.currentLobby));
  const countdown = useRevealCountdown();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  if (!hand.playing) return null;

  if (hand.joinedLate) {
    return (
      <p className="text-center text-sm text-muted-foreground" data-hint-target="vote-cards">
        {JOINED_LATE_NOTE}
      </p>
    );
  }

  const { ticketId, settings, options, active, inDiscussion, current, baseline } = hand;
  const confirmLabel = hand.hasVoted ? 'Change vote' : 'Cast vote';

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    if (next >= 0) {
      e.preventDefault();
      refs.current[next]?.focus();
    }
  };

  const mid = (options.length - 1) / 2;
  // D-22: the gold border moves to the host's next step (in the host bar) once
  // there is one.
  const hostsStep =
    canRunRound && (inDiscussion || (gamePhase === 'battle' && allVoted && countdown === null));

  return (
    <div className="space-y-3" data-hint-target="vote-cards" data-reduced-motion={prefersReducedMotion ? 'true' : undefined}>
      <div role="group" aria-label="Your cards" className="score-hand" key={ticketId}>
        {options.map((option, i) => {
          const isBreak = option === BREAK_VOTE;
          const isSelected = current === option;
          const isVoted = baseline === option;
          const rotate = Math.max(-12, Math.min(12, (i - mid) * 2));
          return (
            <button
              key={String(option)}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              className="score-hand-card"
              aria-pressed={isSelected}
              aria-disabled={!active ? 'true' : undefined}
              aria-label={isBreak ? BREAK_VOTE_LABEL : undefined}
              title={isBreak ? BREAK_VOTE_LABEL : undefined}
              data-option={String(option)}
              data-voted={isVoted ? 'true' : undefined}
              onClick={() => hand.pick(option)}
              onKeyDown={(e) => onKeyDown(e, i)}
              style={{ ['--fan-rotate' as string]: `${rotate}deg` }}
            >
              {isBreak ? <BreakGlyph /> : getScoreDisplayText(option, settings)}
            </button>
          );
        })}
      </div>
      <div className="text-center" data-hint-target="vote-submit">
        <RetroButton
          onClick={hand.confirm}
          disabled={hand.confirmDisabled}
          variant="accent"
          className={`px-8 min-h-[44px] ${isMobile && !hostsStep ? 'phone-primary' : ''}`}
        >
          {confirmLabel}
        </RetroButton>
      </div>
    </div>
  );
}
