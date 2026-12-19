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
export const SEAT_AVATAR_PX = { portrait: 28, wide: 48 } as const;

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
  canManage,
  bobPaused,
}: TableSeatProps) {
  const portrait = layout === 'portrait';
  const avatarPx = SEAT_AVATAR_PX[layout];
  const d = portrait ? 28 : 36;
  const rad = (position.angle * Math.PI) / 180;
  const dx = Math.round(Math.cos(rad) * d);
  const dy = Math.round(Math.sin(rad) * d);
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
            size={portrait ? 'sm' : 'md'}
            slideFrom={{ x: -dx, y: -dy }}
          />
        </div>
      </div>
      <div className="flex items-center">
        <PlayerNameplate
          playerId={playerId}
          name={name}
          isOffline={isOffline}
          maxWidthClass={nameWidth}
        />
        {canManage && (
          // Keeps the 44px tap target without making the seat 44px taller,
          // so rim seats on a phone don't stack on each other.
          <span className="flex -my-[13px]" data-testid="seat-actions">
            <PlayerActionsMenu player={{ id: playerId, name }} />
          </span>
        )}
      </div>
    </div>
  );
});
