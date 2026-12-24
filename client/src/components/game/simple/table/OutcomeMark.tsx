import { PixelArt } from './PixelArt';
import { MARK_ART, type MarkId } from './throwArt';

/** The block or miss mark, at the top centre of an avatar box. No words. */
export function OutcomeMark({ mark, size }: { mark: MarkId; size: number }) {
  return (
    <div
      data-testid="throw-mark"
      data-mark={mark}
      className="absolute top-0 block"
      style={{ left: `calc(50% - ${size / 2}px)`, zIndex: 3, pointerEvents: 'none' }}
    >
      <PixelArt grid={MARK_ART[mark]} size={size} />
    </div>
  );
}
