/**
 * The move a target makes when it blocks a throw (D-16, D-19; UI-SPEC Surface
 * 5, as the approved contact sheet drew it). Portalled into the target's avatar
 * box, which clips it away from the card and the name. All positions are px in
 * that box.
 *
 * The pieces only straddle the splats and the mark while `throw-move` itself
 * has no z-index and no transform.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, type Easing, type Transition } from 'framer-motion';
import { PixelArt } from './PixelArt';
import { SpriteCell } from './SpriteCell';
import { resolveMove } from './resolveMove';
import { EFFECT_ART, THROW_SIZES, type EffectId, type PixelGrid } from './throwArt';
import type { ClassMove } from './classMoves';
import type { Point } from './throwMotion';
import type { SeatSize } from './tableGeometry';
import { THROW_TIMING, type ThrowEntry } from './throwStore';

const MOVE_MS = THROW_TIMING.blockMoveMs;

/** A value at a time, in ms from the start of the move. */
type Key = readonly [ms: number, value: number];

type Tracks = Partial<Record<'x' | 'y' | 'opacity' | 'scale' | 'rotate' | 'zIndex', Key[]>>;

/** Holds `before`, then swaps to `after` in one frame. */
const step = (ms: number, before: number, after: number): Key[] => [
  [0, before],
  [ms, before],
  [ms, after],
];

/** On until `ms`, then gone. */
const shownUntil = (ms: number) => step(ms, 1, 0);

/** Framer keyframes over the whole move; x and y are offsets from the piece's place. */
function animation(tracks: Tracks, ease: Partial<Record<keyof Tracks, Easing[]>> = {}) {
  const initial: Record<string, number> = {};
  const animate: Record<string, number[]> = {};
  const transition: Record<string, object> = {};
  for (const [name, keys] of Object.entries(tracks) as [keyof Tracks, Key[]][]) {
    const [lastMs, lastValue] = keys[keys.length - 1];
    const whole: Key[] = lastMs < MOVE_MS ? [...keys, [MOVE_MS, lastValue]] : keys;
    initial[name] = whole[0][1];
    animate[name] = whole.map(([, value]) => value);
    transition[name] = {
      duration: MOVE_MS / 1000,
      times: whole.map(([ms]) => ms / MOVE_MS),
      ease: ease[name] ?? 'linear',
    };
  }
  return { initial, animate, transition: transition as Transition };
}

/** One drawing in the box. */
interface Piece {
  part: string;
  grid: PixelGrid;
  size: number;
  /** Where its centre starts. */
  at: Point;
  flip?: boolean;
  tracks?: Tracks;
  ease?: Partial<Record<keyof Tracks, Easing[]>>;
  /** Static styling of the drawing: a half, or the white tint. */
  look?: CSSProperties;
}

/** How each effect moves or blinks, in full motion. */
const EFFECT_TRACKS: Partial<
  Record<EffectId, (c: { px: number; side: 1 | -1; small: boolean }) => Tracks>
> = {
  shield: ({ side }) => ({
    x: [
      [0, 0],
      [100, side * 4],
      [200, side * 4],
      [300, 0],
    ],
  }),
  holyShield: () => ({
    opacity: [...step(200, 1, 0), [300, 0], [300, 1], [500, 1], [500, 0]],
  }),
  darkFlame: () => ({ opacity: shownUntil(500) }),
  notes: ({ px }) => ({
    y: [
      [0, 0],
      [MOVE_MS, -0.1 * px],
    ],
  }),
  fireball: ({ small }) => ({ opacity: shownUntil(small ? 200 : 400) }),
  magicPuff: () => ({ opacity: shownUntil(400) }),
  strike: ({ small }) => ({ opacity: shownUntil(small ? 150 : 250) }),
};

/** These are aimed at the item, so they are drawn at it and over it. */
const atItem = (effect: EffectId) => effect === 'fireball' || effect === 'magicPuff';

/** The rogue steps out of the way, faint while moving, and comes back. */
const rogueTracks = (dx: number): Tracks => ({
  x: [
    [0, 0],
    [200, dx],
    [400, dx],
    [600, 0],
  ],
  opacity: step(200, 0.4, 1),
});

/** The wizard blinks out once. */
const BLINK: Tracks = { opacity: [...step(300, 1, 0), [400, 0], [400, 1]] };

function PieceView({ piece, z, still }: { piece: Piece; z: number; still: boolean }) {
  const { part, grid, size, at, flip, tracks, ease, look } = piece;
  const props = {
    'data-part': part,
    className: 'absolute block',
    style: {
      left: at.x - size / 2,
      top: at.y - size / 2,
      width: size,
      height: size,
      zIndex: z,
      pointerEvents: 'none' as const,
    },
  };
  const art = (
    <span className="block" style={look}>
      <PixelArt grid={grid} size={size} flip={flip} />
    </span>
  );
  if (still || !tracks) return <div {...props}>{art}</div>;
  return (
    <motion.div {...props} {...animation(tracks, ease)}>
      {art}
    </motion.div>
  );
}

export interface ClassMoveFxProps {
  entry: ThrowEntry;
  avatarPx: number;
  size: SeatSize;
  /** 1 when the thrower is on the right, -1 on the left. */
  side: 1 | -1;
  /** Where the flight ended, in the avatar box. */
  stop: Point;
  reduced: boolean;
  lowQuality: boolean;
}

/**
 * One block, from the moment the item arrives. Key it by throwId, so that a
 * second block starts again.
 */
export const ClassMoveFx = memo(function ClassMoveFx(props: ClassMoveFxProps) {
  const move = resolveMove(props.entry.blockerClass, props.entry.throwableId);
  // An unknown or missing class leaves the sprite alone; the mark still shows.
  return move ? <Move {...props} move={move} /> : null;
});

function Move({
  entry,
  move,
  avatarPx: px,
  size,
  side,
  stop,
  reduced,
  lowQuality,
}: ClassMoveFxProps & { move: ClassMove }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);

  // Reduced motion holds its still until the store removes the entry.
  useEffect(() => {
    if (reduced) return;
    const timer = setTimeout(() => setOver(true), MOVE_MS);
    return () => clearTimeout(timer);
  }, [reduced]);

  // Only the sprite wrapper is hidden: the box holds this move.
  useLayoutEffect(() => {
    const sprite = rootRef.current?.parentElement?.querySelector<HTMLElement>(
      ':scope > [data-testid="seat-avatar-sprite"]',
    );
    if (!sprite) return;
    sprite.style.visibility = 'hidden';
    return () => {
      sprite.style.visibility = '';
    };
  }, [over]);

  if (over) return null;

  const sizes = THROW_SIZES[size];
  const behind = move.effect === 'shadow';
  const mirrored = move.faces !== 'front' && (move.faces === 'right' ? side < 0 : side > 0);
  const slide = behind ? (-side * px) / 6 : 0;
  const poseTracks = behind ? rogueTracks(slide) : entry.blockerClass === 'wizard' ? BLINK : null;
  // The rogue's shadow, item and pose are one layer, stacked in that order.
  const top = behind ? 0 : 2;

  const poseProps = {
    'data-part': 'pose',
    'data-mirrored': mirrored,
    className: 'absolute top-0 block',
    style: { left: reduced ? slide : 0, zIndex: 0, pointerEvents: 'none' as const },
  };
  const cell = (
    <SpriteCell
      avatarClass={entry.blockerClass!}
      row={move.cell.row}
      col={move.cell.col}
      size={px}
      mirrored={mirrored}
    />
  );
  const pose =
    reduced || !poseTracks ? (
      <div {...poseProps}>{cell}</div>
    ) : (
      <motion.div {...poseProps} {...animation(poseTracks)}>
        {cell}
      </motion.div>
    );

  let effect: Piece | null = null;
  if (reduced || !lowQuality) {
    const small = !!move.effectSmall;
    effect = {
      part: 'effect',
      grid: EFFECT_ART[move.effect],
      size: small ? Math.round((sizes.effect * 2) / 3) : sizes.effect,
      at: atItem(move.effect) ? stop : { x: px / 2, y: px / 2 },
      // The arrow and shield are drawn for a thrower on the right; the shadow
      // follows its pose.
      flip: behind ? mirrored : (move.effect === 'arrow' || move.effect === 'shield') && side < 0,
      tracks: EFFECT_TRACKS[move.effect]?.({ px, side, small }),
    };
  }
  const effectView = effect && <PieceView piece={effect} z={top} still={reduced} />;

  return (
    <div ref={rootRef} data-testid="throw-move" data-effect={move.effect} data-fate={move.fate}>
      {behind ? (
        <>
          {effectView}
          {pose}
        </>
      ) : (
        <>
          {pose}
          {effectView}
        </>
      )}
    </div>
  );
}
