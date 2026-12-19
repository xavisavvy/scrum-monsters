import { memo } from 'react';
import { SpriteRenderer } from '@/components/game/SpriteRenderer';
import { PlayerActionsMenu } from '@/components/game/PlayerActionsMenu';
import type { AvatarClass } from '@/lib/gameTypes';
import { PlayerNameplate } from './PlayerNameplate';
import { SeatCard, type SeatCardState } from './SeatCard';
import type { SeatPosition, TableLayout } from './tableGeometry';
import './table.css';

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
  const d = portrait ? 28 : 36;
  const rad = (position.angle * Math.PI) / 180;
  const dx = Math.round(Math.cos(rad) * d);
  const dy = Math.round(Math.sin(rad) * d);
  const nameWidth = portrait
    ? 'max-w-[56px] max-[360px]:max-w-[48px]'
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
      <div className="relative">
        <span
          className={`seat-bob block rounded ${bobPaused ? 'seat-bob-off' : ''} ${
            dimmed ? 'opacity-50' : ''
          }`}
          style={isSelf ? { outline: '2px solid #ffd700', outlineOffset: 2 } : undefined}
          data-testid="seat-avatar"
        >
          <SpriteRenderer
            avatarClass={avatarClass}
            animation="idle"
            direction="down"
            size={portrait ? 1.67 : 2}
          />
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
        {canManage && <PlayerActionsMenu player={{ id: playerId, name }} />}
      </div>
    </div>
  );
});
