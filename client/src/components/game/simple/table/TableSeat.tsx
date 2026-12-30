import { memo, useState } from 'react';
import { PlayerActionsMenu } from '@/components/game/PlayerActionsMenu';
import type { AvatarClass } from '@/lib/gameTypes';
import { PlayerNameplate } from './PlayerNameplate';
import { SeatAvatar } from './SeatAvatar';
import { SeatCard, type SeatCardState } from './SeatCard';
import { ThrowPicker } from './ThrowPicker';
import { SEAT_METRICS, getSeatSize, type SeatPosition, type TableLayout } from './tableGeometry';
import './table.css';

/** Avatar size at the table: small enough that rim seats never stack. */
export const SEAT_AVATAR_PX = {
  portrait: SEAT_METRICS.portrait.avatarPx,
  wide: SEAT_METRICS.wide.avatarPx,
  compact: SEAT_METRICS.compact.avatarPx,
} as const;
/** Phone card offset: half the 72px nameplate plus half the 32px card plus 2px. */
export const PORTRAIT_CARD_OFFSET_PX = SEAT_METRICS.portrait.cardDx;
/** Wide card offset: half the avatar plus half the card plus 6px. */
export const WIDE_CARD_OFFSET_PX = {
  wide: SEAT_METRICS.wide.cardDx,
  compact: SEAT_METRICS.compact.cardDx,
} as const;
/** Wide card lift: keeps the card's bottom edge above the name row. */
export const WIDE_CARD_LIFT_PX = {
  wide: -SEAT_METRICS.wide.cardDy,
  compact: -SEAT_METRICS.compact.cardDy,
} as const;

export interface TableSeatProps {
  playerId: string;
  name: string;
  avatarClass: AvatarClass;
  isSelf: boolean;
  isOffline: boolean;
  dimmed: boolean;
  cardState: SeatCardState;
  cardLabel?: string;
  flipDelayMs: number;
  position: SeatPosition;
  layout: TableLayout;
  /** Compact wide table (under 800px): smaller avatar and card. */
  compact?: boolean;
  bobPaused: boolean;
}

/** Props-only seat (no store reads) so React.memo keeps 32 seats cheap. */
export const TableSeat = memo(function TableSeat({
  playerId,
  name,
  avatarClass,
  isSelf,
  isOffline,
  dimmed,
  cardState,
  cardLabel,
  flipDelayMs,
  position,
  layout,
  compact = false,
  bobPaused,
}: TableSeatProps) {
  const portrait = layout === 'portrait';
  const seatSize = getSeatSize(layout, compact);
  const metrics = SEAT_METRICS[seatSize];
  const avatarPx = metrics.avatarPx;
  const rad = (position.angle * Math.PI) / 180;
  // The card goes straight across toward the centre line, beside the avatar.
  // Phone: past the nameplate's half-width, and the host actions button sits on
  // the outer side of the avatar. Wide: lifted clear of the name row, and the
  // actions button sits at the outer end of the name row, away from the card.
  const towardRight = Math.cos(rad) >= 0;
  const side = towardRight ? 1 : -1;
  const dx = side * metrics.cardDx;
  const dy = metrics.cardDy;
  const nameWidth = portrait
    ? 'max-w-[72px] max-[360px]:max-w-[64px]'
    : compact
      ? 'max-w-[56px]'
      : 'max-w-[72px]';
  const actionsAtAvatar = metrics.actionsAt === 'avatar-side';
  // Tapping the avatar opens the nameplate's popover too.
  const [nameOpen, setNameOpen] = useState(false);

  return (
    <div
      data-testid="table-seat"
      aria-label={isSelf ? `${name}, your seat` : name}
      className="pointer-events-auto absolute flex flex-col items-center min-h-[44px] min-w-[44px]"
      style={{
        left: `${position.x}%`,
        top: `${position.y}%`,
        transform: 'translate(-50%, -50%)',
      }}
    >
      <div className="relative flex">
        {seatSize !== 'wide' && (
          // Small avatars get a 44px tap area, from the outer edge inward so it
          // never reaches the actions button. First child, so the card, the
          // actions button and the name row all paint above it.
          <span
            aria-hidden="true"
            data-testid="seat-avatar-hit"
            className="absolute top-0 cursor-pointer"
            style={{ width: 44, height: 44, [towardRight ? 'left' : 'right']: 0 }}
            onClick={() => setNameOpen(true)}
          />
        )}
        <SeatAvatar
          avatarClass={avatarClass}
          px={avatarPx}
          bobPaused={bobPaused}
          dimmed={dimmed}
          isSelf={isSelf}
          onClick={() => setNameOpen(true)}
        />
        <div
          className="absolute"
          style={{
            left: '50%',
            top: '50%',
            transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`,
          }}
          data-testid="seat-card-slot"
        >
          <SeatCard
            state={cardState}
            label={cardLabel}
            flipDelayMs={flipDelayMs}
            size={portrait || compact ? 'sm' : 'md'}
            slideFrom={{ x: -dx, y: -dy }}
          />
        </div>
        {actionsAtAvatar && (
          <span
            className="absolute top-1/2 -translate-y-1/2 flex"
            style={towardRight ? { right: '100%' } : { left: '100%' }}
            data-testid="seat-actions"
          >
            <PlayerActionsMenu player={{ id: playerId, name }} />
          </span>
        )}
      </div>
      <div className={`relative flex items-center ${towardRight ? 'flex-row-reverse' : ''}`}>
        <PlayerNameplate
          playerId={playerId}
          name={name}
          isOffline={isOffline}
          maxWidthClass={nameWidth}
          open={nameOpen}
          onOpenChange={setNameOpen}
          actions={
            isSelf ? undefined : (
              <ThrowPicker targetId={playerId} onThrown={() => setNameOpen(false)} />
            )
          }
        />
        {!actionsAtAvatar && (
          // Keeps the 44px tap target without making the seat 44px taller.
          <span className="flex -my-[13px]" data-testid="seat-actions">
            <PlayerActionsMenu player={{ id: playerId, name }} />
          </span>
        )}
      </div>
    </div>
  );
});
