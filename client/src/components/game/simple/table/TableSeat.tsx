import { memo } from 'react';
import { SpriteRenderer } from '@/components/game/SpriteRenderer';
import { PlayerActionsMenu } from '@/components/game/PlayerActionsMenu';
import type { AvatarClass } from '@/lib/gameTypes';
import { PlayerNameplate } from './PlayerNameplate';
import { SeatCard, type SeatCardState } from './SeatCard';
import type { SeatPosition, TableLayout } from './tableGeometry';
import './table.css';

/** SpriteRenderer always draws at this size and ignores its `size` prop. */
const SPRITE_NATIVE_PX = 60;
/** Avatar size at the table: small enough that rim seats never stack. */
export const SEAT_AVATAR_PX = { portrait: 28, wide: 48, compact: 40 } as const;
/** Phone card offset: half the 72px nameplate plus half the 32px card plus 2px. */
export const PORTRAIT_CARD_OFFSET_PX = 54;
/** Wide card offset: half the avatar plus half the card plus 6px. */
export const WIDE_CARD_OFFSET_PX = { wide: 50, compact: 42 } as const;
/** Wide card lift: keeps the card's bottom edge above the name row. */
export const WIDE_CARD_LIFT_PX = { wide: 6, compact: 4 } as const;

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
  canManage: boolean;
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
  canManage,
  bobPaused,
}: TableSeatProps) {
  const portrait = layout === 'portrait';
  const wideSize = compact ? 'compact' : 'wide';
  const avatarPx = SEAT_AVATAR_PX[portrait ? 'portrait' : wideSize];
  const rad = (position.angle * Math.PI) / 180;
  // The card goes straight across toward the centre line, beside the avatar.
  // Phone: past the nameplate's half-width, and the host actions button sits on
  // the outer side of the avatar. Wide: lifted clear of the name row, and the
  // actions button sits at the outer end of the name row, away from the card.
  const towardRight = Math.cos(rad) >= 0;
  const side = towardRight ? 1 : -1;
  const dx = side * (portrait ? PORTRAIT_CARD_OFFSET_PX : WIDE_CARD_OFFSET_PX[wideSize]);
  const dy = portrait ? 0 : -WIDE_CARD_LIFT_PX[wideSize];
  const nameWidth = portrait
    ? 'max-w-[72px] max-[360px]:max-w-[64px]'
    : 'max-w-[72px]';

  return (
    <div
      data-testid="table-seat"
      aria-label={isSelf ? `${name}, your seat` : name}
      className="absolute flex flex-col items-center min-h-[44px] min-w-[44px]"
      style={{
        left: `${position.x}%`,
        top: `${position.y}%`,
        transform: 'translate(-50%, -50%)',
      }}
    >
      <div className="relative flex">
        <span
          className={`seat-bob block rounded ${bobPaused ? 'seat-bob-off' : ''} ${
            dimmed ? 'opacity-50' : ''
          }`}
          style={isSelf ? { outline: '2px solid #ffd700', outlineOffset: 2 } : undefined}
          data-testid="seat-avatar"
        >
          <span
            className="block overflow-hidden"
            style={{ width: avatarPx, height: avatarPx }}
            data-testid="seat-avatar-box"
          >
            <span
              className="block"
              style={{
                width: SPRITE_NATIVE_PX,
                height: SPRITE_NATIVE_PX,
                transform: `scale(${avatarPx / SPRITE_NATIVE_PX})`,
                transformOrigin: 'top left',
              }}
            >
              <SpriteRenderer avatarClass={avatarClass} animation="idle" direction="down" />
            </span>
          </span>
        </span>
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
        {canManage && portrait && (
          <span
            className="absolute top-1/2 -translate-y-1/2 flex"
            style={towardRight ? { right: '100%' } : { left: '100%' }}
            data-testid="seat-actions"
          >
            <PlayerActionsMenu player={{ id: playerId, name }} />
          </span>
        )}
      </div>
      <div className={`flex items-center ${towardRight ? 'flex-row-reverse' : ''}`}>
        <PlayerNameplate
          playerId={playerId}
          name={name}
          isOffline={isOffline}
          maxWidthClass={nameWidth}
        />
        {canManage && !portrait && (
          // Keeps the 44px tap target without making the seat 44px taller.
          <span className="flex -my-[13px]" data-testid="seat-actions">
            <PlayerActionsMenu player={{ id: playerId, name }} />
          </span>
        )}
      </div>
    </div>
  );
});
