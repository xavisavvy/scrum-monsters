import { PixelArt } from './PixelArt';
import { MARK_ART, type MarkId } from './throwArt';

/**
 * The block or miss mark at the top of an avatar box. No words. A block sits in
 * the corner behind the character, so it never covers the move.
 */
export function OutcomeMark({
  mark,
  size,
  corner,
}: {
  mark: MarkId;
  size: number;
  /** Centred without one. */
  corner?: 'left' | 'right';
}) {
  return (
    <div
      data-testid="throw-mark"
      data-mark={mark}
      className="absolute top-0 block"
      style={{
        ...(corner ? { [corner]: 0 } : { left: `calc(50% - ${size / 2}px)` }),
        zIndex: 3,
        pointerEvents: 'none',
      }}
    >
      <PixelArt grid={MARK_ART[mark]} size={size} />
    </div>
  );
}
