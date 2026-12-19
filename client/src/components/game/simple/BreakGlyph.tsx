import { BREAK_VOTE_GLYPH } from '@shared/voteValue';

/**
 * The break card's coffee cup. The pixel font has no glyph for it, so the browser fell
 * back to a small monochrome symbol in the card's grey; an explicit emoji font stack
 * renders it in colour at full strength.
 */
export function BreakGlyph({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid="break-glyph"
      className={className}
      style={{
        fontFamily: '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif',
        fontSize: '1.25em',
        lineHeight: 1,
        opacity: 1,
      }}
    >
      {BREAK_VOTE_GLYPH}
    </span>
  );
}
