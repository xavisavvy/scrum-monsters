import { memo } from 'react';
import { motion } from 'framer-motion';
import { PixelArt } from './PixelArt';
import { SPLAT_ART } from './throwArt';
import { splatJitter } from './throwMotion';
import { splatPlace } from './splatPlace';
import { THROW_TIMING, type ThrowEntry } from './throwStore';

interface SplatProps {
  entry: ThrowEntry;
  avatarPx: number;
  size: number;
  /** Reduced motion: no pop and no fade. */
  still: boolean;
}

/** One splat on a target's avatar: it pops in and, on the store's say, fades. */
export const Splat = memo(function Splat({ entry, avatarPx, size, still }: SplatProps) {
  const { x, y } = splatPlace(entry.spot, entry.throwId, avatarPx, size);
  const props = {
    'data-testid': 'throw-splat',
    'data-throw-id': entry.throwId,
    className: 'absolute block',
    style: { left: x, top: y, width: size, height: size, zIndex: 1, pointerEvents: 'none' as const },
  };
  const art = (
    <PixelArt
      grid={SPLAT_ART[entry.throwableId]}
      size={size}
      flip={splatJitter(entry.throwId).flip}
    />
  );

  if (still) return <div {...props}>{art}</div>;
  return (
    <motion.div
      {...props}
      initial={{ scale: 0.5, opacity: 1 }}
      animate={{ scale: 1, opacity: entry.fading ? 0 : 1 }}
      transition={{
        scale: { duration: 0.08 },
        opacity: { duration: THROW_TIMING.splatFadeMs / 1000, ease: 'linear' },
      }}
    >
      {art}
    </motion.div>
  );
});
