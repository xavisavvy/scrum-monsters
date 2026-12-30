import { memo, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BREAK_VOTE_GLYPH } from '@shared/voteValue';
import { BreakGlyph } from '../BreakGlyph';
import './table.css';

export type SeatCardState = 'empty' | 'hidden' | 'revealed';

type SeatCardSize = 'md' | 'sm' | 'fill';

const CARD_DIMS: Record<SeatCardSize, string> = {
  md: 'w-10 h-14 text-xl font-bold',
  sm: 'w-8 h-11 text-xs font-bold',
  fill: 'w-full h-full text-xs font-bold',
};

interface SeatCardProps {
  state: SeatCardState;
  /** Face value. Ignored while the card is hidden (vote secrecy). */
  label?: string;
  flipDelayMs?: number;
  /** `fill` takes its wrapper's size. */
  size: SeatCardSize;
  /** Offset (px) the card slides in from when a fresh vote lands. */
  slideFrom?: { x: number; y: number };
}

/**
 * Seat card: empty slot, face-down back, or face value. Prop-driven only.
 * The preserve-3d element and its faces must not carry opacity, overflow,
 * filter, clip-path or isolation, because those flatten the 3D transform.
 */
export const SeatCard = memo(function SeatCard({
  state,
  label,
  flipDelayMs = 0,
  size,
  slideFrom,
}: SeatCardProps) {
  const reduced = !!useReducedMotion();
  const prevState = useRef<SeatCardState>(state);
  const prevLabel = useRef<string | undefined>(state === 'revealed' ? label : undefined);
  const [slide, setSlide] = useState(false);
  const [flips, setFlips] = useState(state === 'revealed' ? 1 : 0);
  const [animating, setAnimating] = useState(false);

  // Derive state transitions during render-adjacent effect to keep counters in sync.
  useEffect(() => {
    const prev = prevState.current;
    setSlide(prev === 'empty' && state === 'hidden');
    if (state === 'revealed') {
      if (prev !== 'revealed') setFlips((n) => n + 1);
      else if (prevLabel.current !== label) setFlips((n) => n + 1);
      prevLabel.current = label;
    } else {
      prevLabel.current = undefined;
    }
    prevState.current = state;
  }, [state, label]);

  const dims = CARD_DIMS[size];

  if (state === 'empty') {
    return (
      <div
        aria-hidden="true"
        data-state="empty"
        data-flips={flips}
        className={`${dims} border-2 border-dashed border-gray-600 rounded`}
      />
    );
  }

  const firstFlip = flips <= 1;
  // Extra full turns on a re-flip keep the rotation moving forward.
  const rotateY = state === 'revealed' ? 180 + 360 * Math.max(0, flips - 1) : 0;
  const duration = reduced ? 0 : firstFlip ? 0.4 : 0.2;
  const delay = reduced || !firstFlip ? 0 : flipDelayMs / 1000;
  const shown = state === 'revealed' ? label : undefined;

  return (
    <motion.div
      aria-hidden="true"
      data-state={state}
      data-flips={flips}
      className={`${dims} relative`}
      initial={
        slide && slideFrom && !reduced ? { opacity: 0, x: slideFrom.x, y: slideFrom.y } : false
      }
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.25, ease: 'easeOut' }}
    >
      <motion.div
        className="absolute inset-0"
        style={{
          transformStyle: 'preserve-3d',
          transformPerspective: 600,
          willChange: animating && !reduced ? 'transform' : undefined,
        }}
        initial={false}
        animate={{ rotateY }}
        transition={{ duration, ease: 'easeInOut', delay }}
        onAnimationStart={() => setAnimating(true)}
        onAnimationComplete={() => setAnimating(false)}
      >
        <div
          className="seat-card-back absolute inset-0 border-2 border-gray-600 rounded"
          style={{ backfaceVisibility: 'hidden' }}
        />
        <div
          className="absolute inset-0 flex items-center justify-center bg-gray-800 border-2 border-gray-600 rounded text-white"
          style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
        >
          {shown === BREAK_VOTE_GLYPH ? <BreakGlyph /> : shown}
        </div>
      </motion.div>
    </motion.div>
  );
});
