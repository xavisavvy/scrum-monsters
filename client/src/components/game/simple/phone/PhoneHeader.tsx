import { useReducedMotion } from 'framer-motion';
import { formatTimeLeft, useVotingTimeLeft } from '@/lib/hooks/useVotingTimeLeft';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useGameState } from '@/lib/stores/useGameState';
import { useTicketPosition } from '../SimpleTicketCard';
import './phone-header.css';

const LAST_CALL_MS = 30_000;

function TicketButton({ onOpen }: { onOpen: () => void }) {
  const title = useGameState((s) => s.currentLobby?.currentTicket?.title);
  const position = useTicketPosition();
  if (!position) return null;
  const { n, total } = position;

  return (
    <button
      type="button"
      className="psh-ticket phone-focus phone-tap"
      data-testid="ticket-row"
      aria-haspopup="dialog"
      // Starts with the text on the button, so voice control finds it by that.
      aria-label={`${title} ${n}/${total}. Show the ticket`}
      onClick={(e) => {
        // iOS does not focus a tapped button; the panel returns focus to it.
        e.currentTarget.focus({ preventScroll: true });
        onOpen();
      }}
    >
      <span className="psh-title">{title}</span>{' '}
      <span className="psh-number">{n}/{total}</span>
    </button>
  );
}

/** Its own component, so a tick renders nothing else. */
function VoteTimer() {
  const left = useVotingTimeLeft();
  const prefersReducedMotion = useReducedMotion();
  const reducedSetting = useQuality((s) => s.animations === 'reduced');

  const lastCall = left !== null && left < LAST_CALL_MS;
  const text = left === null ? '' : formatTimeLeft(left);
  const classes = ['psh-timer'];
  if (text.length > 4) classes.push('psh-timer-wide');
  if (lastCall) classes.push('psh-timer-last');
  if (lastCall && !prefersReducedMotion && !reducedSetting) classes.push('psh-pulse');

  return (
    <>
      {left !== null && (
        <span role="timer" className={classes.join(' ')} data-testid="phone-timer">
          {text}
        </span>
      )}
      {/* Always here, so the sentence is read when it appears, and only then. */}
      <span role="status" className="sr-only">
        {lastCall ? '30 seconds left to vote' : ''}
      </span>
    </>
  );
}

/** The ticket on one line and the voting time, at the top of the phone screen. */
export function PhoneHeader({ onOpenTicket }: { onOpenTicket: () => void }) {
  const hasTicket = useGameState((s) => !!s.currentLobby?.currentTicket);
  if (!hasTicket) return null;

  return (
    <header className="psh-header" data-testid="phone-header">
      <TicketButton onOpen={onOpenTicket} />
      <VoteTimer />
    </header>
  );
}
