import { SpriteRenderer } from '@/components/game/SpriteRenderer';
import type { AvatarClass } from '@/lib/gameTypes';
import './table.css';

/** SpriteRenderer always draws at this size and ignores its `size` prop. */
const SPRITE_NATIVE_PX = 60;

export interface SeatAvatarProps {
  avatarClass: AvatarClass;
  px: number;
  bobPaused?: boolean;
  dimmed?: boolean;
  isSelf?: boolean;
  /** Offset of the own-seat outline. Default 2, as on desktop. */
  outlineOffset?: number;
  onClick?: () => void;
}

/**
 * A player's hero at any size. ThrowLayer and ClassMoveFx find these elements
 * by test id and as direct children, so the nesting must stay as it is.
 */
export function SeatAvatar({
  avatarClass,
  px,
  bobPaused = false,
  dimmed = false,
  isSelf = false,
  outlineOffset = 2,
  onClick,
}: SeatAvatarProps) {
  return (
    <span
      className={`seat-bob block rounded ${bobPaused ? 'seat-bob-off' : ''} ${
        dimmed ? 'opacity-50' : ''
      }`}
      style={isSelf ? { outline: '2px solid #ffd700', outlineOffset } : undefined}
      data-testid="seat-avatar"
      onClick={onClick}
    >
      <span
        className="relative block overflow-hidden"
        style={{ width: px, height: px }}
        data-testid="seat-avatar-box"
      >
        {/* A hit wobbles this, not the box: a turning box would dip into the
            nameplate. Throws are drawn in here too, so they turn with it. */}
        <span className="relative block h-full w-full" data-testid="seat-avatar-content">
          <span
            className="block"
            data-testid="seat-avatar-sprite"
            style={{
              width: SPRITE_NATIVE_PX,
              height: SPRITE_NATIVE_PX,
              transform: `scale(${px / SPRITE_NATIVE_PX})`,
              transformOrigin: 'top left',
            }}
          >
            <SpriteRenderer avatarClass={avatarClass} animation="idle" direction="down" />
          </span>
        </span>
      </span>
    </span>
  );
}
