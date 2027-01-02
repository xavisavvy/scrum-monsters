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
import { EFFECT_ART, ITEM_ART, THROW_SIZES, type EffectId, type PixelGrid } from './throwArt';
import type { ClassMove, ItemFate } from './classMoves';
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

/** Fades out between the two times. */
const fade = (from: number, to: number): Key[] => [
  [0, 1],
  [from, 1],
  [to, 0],
];

/** Appears at `at`, then fades between `from` and the end of the move. */
const appearThenFade = (at: number, from: number): Key[] => [
  ...step(at, 0, 1),
  [from, 1],
  [MOVE_MS, 0],
];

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

/** One drawing in the box: the item, an effect or what a fate leaves behind. */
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

interface FateContext {
  px: number;
  /** 1 when the thrower is on the right, -1 on the left. */
  side: 1 | -1;
  stop: Point;
  item: Piece;
  effectPx: number;
  /** The ranger's tomato comes apart on the arrow. */
  split: boolean;
}

/** How far a half moves along the arrow, as a share of the item. */
const HALF_GAP = 0.2;

/** How far the claw lifts the item, as a share of the avatar; both move by it. */
const TOSS_LIFT = 0.1;

/** When the claw closes on the item and comes in front of the sprite. */
const CLAW_GRIPS_MS = 200;

/** How much higher than its grip the item is flung, as a share of the avatar. */
const TOSS_FLING = 0.6;

/** Where the claw grips: out in front and at the waist, so the face stays clear. */
const gripPoint = (px: number, side: 1 | -1): Point => ({
  x: px / 2 + side * 0.32 * px,
  y: 0.66 * px,
});

/** What happens to the blocked item (UI-SPEC "Item fates"). */
const FATES: Record<ItemFate, (c: FateContext) => Piece[]> = {
  bounce: ({ px, side, item }) => [
    {
      ...item,
      tracks: {
        x: [
          [0, 0],
          [400, side * 0.3 * px],
        ],
        y: [
          [0, 0],
          [200, -0.1 * px],
          [400, 0.2 * px],
        ],
        opacity: fade(250, 400),
      },
      ease: { y: ['easeOut', 'easeIn', 'linear'] },
    },
  ],

  burn: ({ px, stop, item, effectPx }) => [
    { ...item, tracks: { opacity: shownUntil(200) } },
    {
      part: 'ash',
      grid: EFFECT_ART.ash,
      size: effectPx,
      at: stop,
      tracks: {
        y: [
          [0, 0],
          [200, 0],
          [500, 0.3 * px],
        ],
        opacity: appearThenFade(200, 500),
      },
    },
  ],

  light: ({ px, item }) => {
    const y: Key[] = [
      [0, 0],
      [500, -0.3 * px],
    ];
    return [
      { ...item, tracks: { y, opacity: shownUntil(200) } },
      {
        ...item,
        part: 'item-white',
        look: { filter: 'brightness(0) invert(1)' },
        tracks: { y, opacity: appearThenFade(200, 500) },
      },
    ];
  },

  // On past the target, to the edge away from the thrower.
  slip: ({ px, side, stop, item }) => [
    {
      ...item,
      tracks: {
        x: [
          [0, 0],
          [500, (side > 0 ? 0 : px) - stop.x],
        ],
        opacity: fade(300, 500),
      },
    },
  ],

  // The arrow leaves the archer in the middle of the box and takes the item.
  pin: ({ px, side, stop, item, effectPx, split }) => {
    const drop: Key[] = [
      [0, 0],
      [200, 0],
      [350, 0.3 * px],
    ];
    const opacity = fade(500, 700);
    const dx = stop.x - px / 2;
    const dy = stop.y - px / 2;
    const items: Piece[] = split
      ? ([-1, 1] as const).map((half) => ({
          ...item,
          part: 'item-half',
          look: { clipPath: half < 0 ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)' },
          tracks: { x: step(200, 0, half * HALF_GAP * item.size), y: drop, opacity },
        }))
      : [{ ...item, tracks: { y: drop, opacity } }];
    return [
      ...items,
      {
        part: 'arrow',
        grid: EFFECT_ART.arrow,
        size: effectPx,
        at: { x: px / 2, y: px / 2 },
        flip: side < 0,
        tracks: {
          x: [
            [0, 0],
            [200, dx],
          ],
          y: [
            [0, 0],
            [200, dy],
            [350, dy + 0.3 * px],
          ],
          opacity,
          // Under the item until it strikes, then through it.
          zIndex: step(200, 1, 3),
        },
      },
    ];
  },

  // To the mouth, then two bites. The mug tips towards the face.
  consume: ({ px, side, stop, item }) => [
    {
      ...item,
      tracks: {
        x: [
          [0, 0],
          [150, px / 2 - stop.x],
        ],
        y: [
          [0, 0],
          [150, 0.4 * px - stop.y],
        ],
        scale: [...step(250, 1, 0.6), [450, 0.6], [450, 0]],
        ...(item.grid === ITEM_ART.mug && {
          rotate: [
            [0, 0],
            [150, -90 * side],
          ] as Key[],
        }),
      },
    },
  ],

  // Drops into the grip while the claw arrives, held as it closes, lifted with
  // it, then flung up and back. The claw is the class effect (EFFECT_TRACKS.claw).
  toss: ({ px, side, stop, item }) => {
    const grip = gripPoint(px, side);
    const dx = grip.x - stop.x;
    const dy = grip.y - stop.y;
    return [
      {
        ...item,
        tracks: {
          x: [
            [0, 0],
            [200, dx],
            [500, dx],
            [700, dx + side * 0.3 * px],
          ],
          y: [
            [0, 0],
            [200, dy],
            [300, dy],
            [500, dy - TOSS_LIFT * px],
            [700, dy - TOSS_FLING * px],
          ],
          opacity: fade(550, 700),
        },
      },
    ];
  },

  puddle: ({ px, item, effectPx }) => [
    { ...item, tracks: { opacity: shownUntil(200) } },
    {
      part: 'puddle',
      grid: EFFECT_ART.puddle,
      size: effectPx,
      at: { x: px / 2, y: px - effectPx / 2 },
      tracks: { opacity: appearThenFade(200, 500) },
    },
  ],
};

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
  // Offsets from the grip: in from behind the sprite in two steps, a hold, the
  // lift it shares with the item, then back the way it came.
  claw: ({ px, side }) => {
    const far = -side * 0.5 * px;
    const near = -side * 0.25 * px;
    return {
      x: [
        [0, far],
        [100, far],
        [100, near],
        [200, near],
        [200, 0],
        [500, 0],
        [700, -side * 0.3 * px],
      ],
      y: [
        [0, 0],
        [300, 0],
        [500, -TOSS_LIFT * px],
      ],
      opacity: fade(500, 700),
    };
  },
};

/** These are aimed at the item, so they are drawn at it and over it. */
const atItem = (effect: EffectId) =>
  effect === 'fireball' || effect === 'magicPuff' || effect === 'claw';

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
  const [gripped, setGripped] = useState(false);

  // Reduced motion holds its still until the store removes the entry.
  useEffect(() => {
    if (reduced) return;
    const timer = setTimeout(() => setOver(true), MOVE_MS);
    // A timer, because Framer Motion jumps a zIndex track straight to its end.
    const grip = setTimeout(() => setGripped(true), CLAW_GRIPS_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(grip);
    };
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

  // A full-motion pin draws the arrow itself, and Low quality keeps that one.
  const drawnByFate = !reduced && move.fate === 'pin' && move.effect === 'arrow';
  let effect: Piece | null = null;
  // The toss needs its claw, so Low quality keeps it.
  if (!drawnByFate && (reduced || !lowQuality || move.fate === 'toss')) {
    const claw = move.effect === 'claw';
    const small = claw || !!move.effectSmall;
    effect = {
      part: 'effect',
      grid: EFFECT_ART[move.effect],
      size: small ? Math.round((sizes.effect * 2) / 3) : sizes.effect,
      at: claw
        ? gripPoint(px, side)
        : atItem(move.effect)
          ? stop
          : { x: px / 2, y: px / 2 },
      // The arrow, shield and claw are drawn for a thrower on the right; the
      // shadow follows its pose.
      flip: behind ? mirrored : ['arrow', 'shield', 'claw'].includes(move.effect) && side < 0,
      tracks: EFFECT_TRACKS[move.effect]?.({ px, side, small }),
    };
  }
  // The claw springs from behind the sprite, so it comes before the pose, and
  // covers the item once it grips.
  const fromBehind = !reduced && move.effect === 'claw';
  const effectZ = fromBehind ? (gripped ? 3 : 0) : top;
  const effectView = effect && <PieceView piece={effect} z={effectZ} still={reduced} />;

  const items = reduced
    ? []
    : FATES[move.fate]({
        px,
        side,
        stop,
        item: { part: 'item', grid: ITEM_ART[entry.throwableId], size: sizes.item, at: stop },
        effectPx: sizes.effect,
        split: entry.blockerClass === 'ranger' && entry.throwableId === 'tomato',
      });
  const itemViews = items.map((piece, i) => (
    <PieceView key={`${piece.part}-${i}`} piece={piece} z={top} still={false} />
  ));

  return (
    <div ref={rootRef} data-testid="throw-move" data-effect={move.effect} data-fate={move.fate}>
      {behind ? (
        <>
          {effectView}
          {itemViews}
          {pose}
        </>
      ) : (
        <>
          {fromBehind && effectView}
          {pose}
          {atItem(move.effect) ? itemViews : effectView}
          {!fromBehind && (atItem(move.effect) ? effectView : itemViews)}
        </>
      )}
    </div>
  );
}
