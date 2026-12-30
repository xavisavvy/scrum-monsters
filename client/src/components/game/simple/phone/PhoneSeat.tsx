import { memo } from 'react';
import { BREAK_VOTE_GLYPH } from '@shared/voteValue';
import type { AvatarClass } from '@/lib/gameTypes';
import { SeatAvatar } from '../table/SeatAvatar';
import { SeatCard, type SeatCardState } from '../table/SeatCard';
import type { SeatTeam } from '../table/tableGeometry';
import { fitName, seatParts, type SeatShape, type SeatSide } from './phoneSeatPlan';
import './phone-seats.css';

const TEAM_NOUN: Record<SeatTeam, string> = { developers: 'Developer', qa: 'QA' };

/** A played card comes from its hero. Constants, so SeatCard's memo holds. */
const SLIDE_FROM = { left: { x: -32, y: 0 }, right: { x: 32, y: 0 } } as const;

export interface PhoneSeatProps {
  playerId: string;
  name: string;
  team: SeatTeam;
  avatarClass: AvatarClass;
  isSelf: boolean;
  role?: 'host' | 'co-host';
  isOffline: boolean;
  dimmed: boolean;
  revealed: boolean;
  hasVoted: boolean;
  /** Only given after the reveal. */
  voteLabel?: string;
  /** The scale has values like 256. */
  wideCard: boolean;
  flipDelayMs: number;
  shape: SeatShape;
  side: SeatSide;
  x: number;
  y: number;
  width: number;
  height: number;
  bobPaused: boolean;
  onOpen: (playerId: string) => void;
}

function describeVote(revealed: boolean, hasVoted: boolean, label: string | undefined): string {
  if (!revealed) return hasVoted ? 'has voted' : 'has not voted';
  if (label === undefined) return 'no vote';
  return label === BREAK_VOTE_GLYPH ? 'needs a break' : `voted ${label}`;
}

/** One player at the table, one button. Plain props only, so memo keeps 32 seats cheap. */
export const PhoneSeat = memo(function PhoneSeat({
  playerId,
  name,
  team,
  avatarClass,
  isSelf,
  role,
  isOffline,
  dimmed,
  revealed,
  hasVoted,
  voteLabel,
  wideCard,
  flipDelayMs,
  shape,
  side,
  x,
  y,
  width,
  height,
  bobPaused,
  onOpen,
}: PhoneSeatProps) {
  const parts = seatParts({ shape, width, height }, wideCard);
  const label = revealed ? voteLabel : undefined;
  const cardState: SeatCardState = revealed
    ? label === undefined ? 'empty' : 'revealed'
    : hasVoted ? 'hidden' : 'empty';
  const nameHeight = parts.nameLines * 16;

  return (
    <button
      type="button"
      data-testid="phone-seat"
      data-player-id={playerId}
      data-shape={shape}
      data-side={side}
      className={`pst-place pst-seat phone-focus phone-tap ${isSelf ? 'pst-own' : ''} ${
        isOffline ? 'pst-offline' : ''
      }`}
      style={{
        width,
        height,
        transform: `translate(${x}px, ${y}px)`,
        gridTemplateRows: shape === 'pairs' ? `${height - nameHeight}px ${nameHeight}px` : undefined,
      }}
      aria-label={[
        name,
        TEAM_NOUN[team],
        describeVote(revealed, hasVoted, label),
        isOffline && 'offline',
        role,
        isSelf && 'your seat',
      ].filter(Boolean).join(', ')}
      onClick={(e) => {
        // iOS does not focus a tapped button, and the panel gives focus back to what had it.
        e.currentTarget.focus({ preventScroll: true });
        onOpen(playerId);
      }}
    >
      {/* The same elements in the same order in both shapes: a remounted card loses its flip. */}
      <span className="pst-hero" style={{ width: parts.heroPx, height: parts.heroPx }}>
        <SeatAvatar
          avatarClass={avatarClass}
          px={parts.heroPx}
          bobPaused={bobPaused || !parts.bob}
          dimmed={dimmed}
          isSelf={isSelf}
          outlineOffset={-2}
        />
        {role && (
          <span aria-hidden="true" className="pst-role" data-testid="seat-role">
            {role === 'host' ? '*' : '+'}
          </span>
        )}
      </span>
      <span className="pst-name" data-testid="seat-name">
        {fitName(name, parts.charsPerLine, parts.nameLines).map((line, i) => (
          <span key={i} className="pst-line">{line}</span>
        ))}
      </span>
      <span
        className="pst-card"
        data-testid="seat-card-slot"
        style={{ width: parts.cardWidth, height: parts.cardHeight }}
      >
        <SeatCard
          state={cardState}
          label={label}
          flipDelayMs={flipDelayMs}
          size="fill"
          slideFrom={SLIDE_FROM[side]}
        />
      </span>
    </button>
  );
});
