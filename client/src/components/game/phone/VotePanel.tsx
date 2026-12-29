import { useReducedMotion } from 'framer-motion';
import { RetroButton } from '@/components/ui/retro-button';
import { formatTimeLeft, useVotingTimeLeft } from '@/lib/hooks/useVotingTimeLeft';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useAudio } from '@/lib/stores/useAudio';
import { useGameState } from '@/lib/stores/useGameState';
import { usePhoneArena, type PhoneVote } from './phoneArena';
import './phone-vote.css';

const COUNTDOWN_MS = 30_000;

/**
 * The ticket, and in the last 30 seconds the countdown. It alone reads the
 * timer, so a tick does not render the vote buttons.
 */
function TicketRow({ vote }: { vote: PhoneVote }) {
  const { openTicketDetails } = usePhoneArena();
  const title = useGameState(s => s.currentLobby?.currentTicket?.title);
  const team = useGameState(s => s.currentPlayer?.team);
  const timeLeft = useVotingTimeLeft();
  const prefersReducedMotion = useReducedMotion();
  const reducedSetting = useQuality(s => s.animations === 'reduced');

  const canVote = !vote.submitted && (team === 'developers' || team === 'qa');
  const countdown = canVote && timeLeft !== null && timeLeft < COUNTDOWN_MS;
  const pulse = !prefersReducedMotion && !reducedSetting;

  return (
    <>
      <button
        type="button"
        className="pv-ticket phone-focus phone-tap"
        data-testid="ticket-row"
        aria-haspopup="dialog"
        onClick={openTicketDetails}
      >
        <span className="pv-title">{title}</span>
        {countdown ? (
          <span
            className={`pv-count pv-countdown${pulse ? ' pv-pulse' : ''}`}
            data-testid="vote-countdown"
            aria-hidden="true"
          >
            {formatTimeLeft(timeLeft)}
          </span>
        ) : (
          <span className="pv-count">{vote.teams.all.voted}/{vote.teams.all.total}</span>
        )}
      </button>
      {/* Always here, so the sentence is read when it appears, and only then. */}
      <span role="status" className="sr-only">
        {countdown ? '30 seconds left to vote' : ''}
      </span>
    </>
  );
}

/** The ticket row, the vote buttons and Submit. */
export function VotePanel({ vote }: { vote: PhoneVote }) {
  const hasTicket = useGameState(s => !!s.currentLobby?.currentTicket);
  if (!hasTicket) return null;

  return (
    <div className="pv-panel">
      <TicketRow vote={vote} />
      <div className="pv-grid" role="group" aria-label="Your estimate" data-hint-target="vote-cards">
        {vote.options.map(option => {
          // A T-shirt label is "M (8pt)": the size and, below it, the points.
          const points = /\((\d+pt)\)$/.exec(option.label)?.[1];
          return (
            <button
              key={option.value}
              type="button"
              className="pv-vote phone-focus phone-tap"
              data-testid="vote-button"
              aria-pressed={vote.selected === option.value}
              aria-label={option.value === '?' ? 'Not sure' : undefined}
              onClick={() => {
                useAudio.getState().playButtonSelect();
                vote.select(option.value);
              }}
            >
              {points ? option.value : option.label}
              {points && <span className="pv-points">{points}</span>}
            </button>
          );
        })}
      </div>
      <RetroButton
        className="pv-submit phone-primary phone-focus"
        data-testid="vote-submit"
        data-hint-target="vote-submit"
        disabled={vote.selected === null}
        onClick={vote.submit}
      >
        {vote.selected === null ? 'Pick a value' : `Submit: ${vote.selected}`}
      </RetroButton>
    </div>
  );
}
