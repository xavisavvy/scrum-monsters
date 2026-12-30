import { memo } from 'react';
import type { SeatTeam } from '../table/tableGeometry';
import type { SeatShape, SeatSide } from './phoneSeatPlan';
import './phone-seats.css';

const TEAM_NOUN: Record<SeatTeam, [one: string, many: string]> = {
  developers: ['Developer', 'Developers'],
  qa: ['QA', 'QA'],
};

export interface MoreSeatProps {
  team: SeatTeam;
  /** People behind this place, and how many of them have voted. */
  hidden: number;
  voted: number;
  revealed: boolean;
  shape: SeatShape;
  side: SeatSide;
  x: number;
  y: number;
  width: number;
  height: number;
  onOpen: (team: SeatTeam) => void;
}

/** The place of everyone who does not fit. It takes counts only, never a vote. */
export const MoreSeat = memo(function MoreSeat({
  team,
  hidden,
  voted,
  revealed,
  shape,
  side,
  x,
  y,
  width,
  height,
  onOpen,
}: MoreSeatProps) {
  const pairs = shape === 'pairs';
  // The label starts with the visible words, so voice control finds the button by them.
  const text = revealed
    ? pairs ? 'votes' : 'see votes'
    : pairs ? `${voted}/${hidden}` : `${voted} voted`;

  return (
    <button
      type="button"
      data-testid="more-seat"
      data-throw-overflow={team}
      data-shape={shape}
      data-side={side}
      className="pst-place pst-more phone-focus phone-tap"
      style={{ width, height, transform: `translate(${x}px, ${y}px)` }}
      aria-label={`+${hidden} ${text}${pairs && !revealed ? ' voted' : ''}, more ${
        TEAM_NOUN[team][hidden === 1 ? 0 : 1]
      }. Show all players`}
      onClick={(e) => {
        // iOS does not focus a tapped button, and the panel gives focus back to what had it.
        e.currentTarget.focus({ preventScroll: true });
        onOpen(team);
      }}
    >
      <span className="pst-more-face">
        <span className="pst-more-count">{`+${hidden}`}</span>
        <span className="pst-more-text">{text}</span>
      </span>
      {/* ThrowLayer draws into this box and takes its sizes from the 28px. */}
      <span className="pst-more-box" data-testid="seat-avatar-box" style={{ width: 28, height: 28 }}>
        <span className="pst-more-content" data-testid="seat-avatar-content" />
      </span>
    </button>
  );
});
