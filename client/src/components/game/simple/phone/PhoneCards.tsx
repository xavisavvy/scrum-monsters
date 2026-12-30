import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { RetroButton } from '@/components/ui/retro-button';
import { getScoreDisplayText } from '@/lib/estimationScale';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { BREAK_VOTE, BREAK_VOTE_LABEL } from '@shared/voteValue';
import { BreakGlyph } from '../BreakGlyph';
import { handLabel, type HandOption, type SimpleHandState } from '../useSimpleHand';
import './phone-controls.css';

/** The points under a T-shirt size, left out when too long for the card. */
function pointsOf(option: HandOption, settings: SimpleHandState['settings']): string | null {
  if (option === BREAK_VOTE) return null;
  const points = /\((.+)\)$/.exec(getScoreDisplayText(option, settings))?.[1];
  return points && points.length <= 4 ? points : null;
}

/** The vote cards and the buttons under them. */
export function PhoneCards({
  hand,
  reopened,
  lowest,
  onSent,
  onClose,
}: {
  hand: SimpleHandState;
  /** Opened again by the player: Keep or Results stands beside the main button, and focus goes to the marked card. */
  reopened: boolean;
  lowest: boolean;
  onSent: () => void;
  onClose: () => void;
}) {
  const { options, settings, current, baseline, hasVoted, inDiscussion } = hand;
  const tshirt = settings?.scaleType === 'tshirt';
  const columns = tshirt ? 4 : 6;
  const cards = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!reopened) return;
    const marked = options.findIndex((o) => o === current);
    cards.current[Math.max(0, marked)]?.focus({ preventScroll: true });
    // Only on opening: a later pick must not move the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reopened]);

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const { length } = options;
    let next: number | undefined;
    if (e.key === 'ArrowRight') next = (index + 1) % length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + length) % length;
    else if (e.key === 'ArrowDown') next = index + columns;
    else if (e.key === 'ArrowUp') next = index - columns;
    if (next === undefined) return;
    e.preventDefault();
    cards.current[next]?.focus();
  };

  let keep: string | null = null;
  if (reopened && hasVoted) keep = baseline === null ? 'Keep vote' : `Keep ${handLabel(baseline)}`;
  else if (reopened && inDiscussion) keep = 'Results';

  const label = reopened && hasVoted ? 'Change Vote' : 'Cast Vote';

  return (
    <div className="psc-cards" data-lowest={lowest || undefined}>
      <div
        role="group"
        aria-label="Your cards"
        className="psc-grid"
        data-columns={columns}
        data-hint-target="vote-cards"
      >
        {options.map((option, i) => {
          const isBreak = option === BREAK_VOTE;
          const points = pointsOf(option, settings);
          return (
            <button
              key={String(option)}
              ref={(el) => {
                cards.current[i] = el;
              }}
              type="button"
              className={`psc-card phone-focus phone-tap${String(option).length > 2 && !isBreak ? ' psc-card-long' : ''}`}
              data-testid="vote-button"
              data-option={String(option)}
              aria-pressed={current === option}
              aria-label={isBreak ? BREAK_VOTE_LABEL : undefined}
              onClick={() => hand.pick(option)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {isBreak ? <BreakGlyph /> : option}
              {points && <span className="psc-points">{points}</span>}
            </button>
          );
        })}
      </div>
      <div className="psc-row" data-lowest={lowest || undefined}>
        {keep && (
          <RetroButton
            variant="secondary"
            size="sm"
            className={`psc-btn psc-keep phone-focus${keep === 'Keep vote' ? ' psc-keep-wide' : ''}`}
            data-testid="keep-vote"
            onClick={() => {
              ignoreTapsBriefly();
              hand.clearPick();
              onClose();
            }}
          >
            {keep}
          </RetroButton>
        )}
        <div className="psc-main" style={{ '--chars': label.length } as CSSProperties}>
          <RetroButton
            className="psc-btn psc-fit phone-primary phone-focus"
            data-testid="vote-submit"
            data-hint-target="vote-submit"
            disabled={hand.confirmDisabled}
            onClick={() => {
              if (!hand.confirm()) return;
              ignoreTapsBriefly();
              onSent();
            }}
          >
            {label}
          </RetroButton>
        </div>
      </div>
    </div>
  );
}
