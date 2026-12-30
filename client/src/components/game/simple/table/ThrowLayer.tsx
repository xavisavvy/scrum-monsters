/**
 * Draws what the throw store says at the Simple table (Phase 58). Only this
 * file and its children read the store's entries, so a throw never re-renders a
 * seat. Seats are found in the DOM, and what lands on a player is portalled
 * into their avatar box, which clips it away from the card and the name.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion, type Transition } from 'framer-motion';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useGameState } from '@/lib/stores/useGameState';
import { ClassMoveFx } from './ClassMoveFx';
import { OutcomeMark } from './OutcomeMark';
import { PixelArt } from './PixelArt';
import { resolveMove } from './resolveMove';
import { Splat } from './Splat';
import { splatPlace } from './splatPlace';
import { ITEM_ART, THROW_SIZES, seatSizeFromAvatarPx } from './throwArt';
import {
  flightPath,
  missPath,
  stopPoint,
  type LayerRect,
  type LayerSize,
  type Point,
} from './throwMotion';
import type { SeatSize } from './tableGeometry';
import { THROW_TIMING, useThrowStore, type ThrowEntry } from './throwStore';

/** An element's rectangle relative to the layer. */
export type MeasureRect = (el: Element, layer: Element) => LayerRect;

const measureRect: MeasureRect = (el, layer) => {
  const rect = el.getBoundingClientRect();
  const origin = layer.getBoundingClientRect();
  return {
    x: rect.x - origin.x,
    y: rect.y - origin.y,
    width: rect.width,
    height: rect.height,
  };
};

/** What was measured when an entry appeared, or when the table last changed size. */
interface Scene {
  /** The target's avatar box, or the "+N" box of their team. */
  box: HTMLElement;
  /** The box is a "+N" button's, which stands for several people. */
  overflow: boolean;
  /** Fixed for a "+N" box: a key that changed when an entry ends would restart the other splats. */
  portalKey: string;
  avatarPx: number;
  size: SeatSize;
  /** Centres of the thrower's and the target's avatar, relative to the layer. */
  from: Point;
  centre: Point;
  layer: LayerSize;
  /** Where the thrower is: 1 right of the target, -1 left of it. */
  side: 1 | -1;
  /** Where a blocked flight ends, in the avatar box. */
  stop: Point;
}

/** What has landed in one box, oldest first. */
interface Target {
  scene: Scene;
  splats: ThrowEntry[];
  marks: ThrowEntry[];
}

/** What a hit wobbles and throws are drawn in. The box around it stays put and clips it. */
const contentOf = (box: HTMLElement) =>
  box.querySelector<HTMLElement>(':scope > [data-testid="seat-avatar-content"]');

/** A box without its content child has nowhere to draw, so it counts as not found. */
function usableBox(holder: Element): HTMLElement | null {
  const box = holder.querySelector<HTMLElement>('[data-testid="seat-avatar-box"]');
  return box && contentOf(box) ? box : null;
}

/** Ids are compared as data, never put into a selector (T-58-28). */
function findAvatarBox(root: Element, playerId: string): HTMLElement | null {
  for (const seat of root.querySelectorAll<HTMLElement>('[data-player-id]')) {
    if (seat.dataset.playerId !== playerId) continue;
    const box = usableBox(seat);
    if (box) return box;
  }
  return null;
}

/** The "+N" button of a team on a phone. Without a team the player has left the lobby. */
function findOverflowBox(root: Element, team: string | undefined): HTMLElement | null {
  if (!team) return null;
  for (const button of root.querySelectorAll<HTMLElement>('[data-throw-overflow]')) {
    if (button.dataset.throwOverflow !== team) continue;
    const box = usableBox(button);
    if (box) return box;
  }
  return null;
}

const findAnchor = (root: Element, name: string) =>
  Array.from(root.querySelectorAll<HTMLElement>('[data-throw-anchor]')).find(
    (anchor) => anchor.dataset.throwAnchor === name,
  );

const centreOf = (r: LayerRect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/**
 * The thrower's own avatar or bench sprite, else what stands for them on a
 * phone ("+N" or the watching button), else the bottom of the layer.
 */
function findStart(
  root: Element,
  playerId: string,
  team: string | undefined,
  layer: Element,
  measure: MeasureRect,
  itemPx: number,
): Point {
  const el =
    findAvatarBox(root, playerId) ??
    findAnchor(root, playerId) ??
    findOverflowBox(root, team) ??
    (team === 'spectators' ? findAnchor(root, 'spectators') : undefined);
  if (el) return centreOf(measure(el, layer));
  const { width, height } = measure(layer, layer);
  return { x: width / 2, y: height - itemPx / 2 };
}

/**
 * A thrower almost straight above or below counts as being on the card's side,
 * which is towards the centre: right for Developers, left for QA.
 */
function throwerSide(dx: number, avatarPx: number, team: string | undefined): 1 | -1 {
  if (Math.abs(dx) >= avatarPx / 2) return dx > 0 ? 1 : -1;
  return team === 'qa' ? -1 : 1;
}

/** Where a blocked flight ends, in the target's avatar box. */
function stopInBox({ from, centre, avatarPx, size }: Omit<Scene, 'stop'>): Point {
  const stop = stopPoint(centre, from, THROW_SIZES[size].stopPx);
  return { x: stop.x - centre.x + avatarPx / 2, y: stop.y - centre.y + avatarPx / 2 };
}

/** The block mark goes behind the character: away from the item, or from where the rogue steps to. */
function markCorner(entry: ThrowEntry, side: 1 | -1): 'left' | 'right' {
  const dodges = resolveMove(entry.blockerClass, entry.throwableId)?.effect === 'shadow';
  return side > 0 !== dodges ? 'left' : 'right';
}

/** The bard's music makes the item dance: two 6px bobs on its way in. */
function bardBob(entry: ThrowEntry) {
  if (entry.kind !== 'blocked') return undefined;
  if (resolveMove(entry.blockerClass, entry.throwableId)?.effect !== 'notes') return undefined;
  return {
    animate: { y: [0, -6, 0, -6, 0] },
    transition: { duration: THROW_TIMING.blockFlightMs / 1000, ease: 'easeInOut' } as Transition,
  };
}

/** One turn in four 90-degree steps. */
const quarterSteps = (t: number) => Math.floor(t * 4) / 4;

/** Keyframes for an item's top left corner; transforms and opacity only. */
function buildFlight(entry: ThrowEntry, scene: Scene, spins: boolean) {
  const { from, centre, layer, avatarPx, size } = scene;
  const { item, splat, stopPx } = THROW_SIZES[size];
  const half = item / 2;
  const turn = (to: Point, duration: number) =>
    spins
      ? {
          animate: { rotate: [0, to.x < from.x ? -360 : 360] },
          transition: { rotate: { duration, ease: quarterSteps } },
        }
      : { animate: {}, transition: {} };
  const initial = { x: from.x - half, y: from.y - half };

  if (entry.kind === 'missed') {
    const rect = {
      x: centre.x - avatarPx / 2,
      y: centre.y - avatarPx / 2,
      width: avatarPx,
      height: avatarPx,
    };
    const { pass, end } = missPath(from, rect, layer, item);
    const duration = THROW_TIMING.missMs / 1000;
    const times = [0, 0.7, 1];
    const spin = turn(end, duration);
    return {
      bob: undefined,
      initial: { ...initial, opacity: 1 },
      animate: {
        x: [from.x, pass.x, end.x].map((x) => x - half),
        y: [from.y, pass.y, end.y].map((y) => y - half),
        // Fades over the last 200 ms.
        opacity: [1, 1, 0],
        ...spin.animate,
      },
      transition: {
        x: { duration, times, ease: 'linear' },
        y: { duration, times, ease: ['easeOut', 'easeIn'] },
        opacity: { duration, times: [0, 1 - 200 / THROW_TIMING.missMs, 1] },
        ...spin.transition,
      } as Transition,
    };
  }

  let to: Point;
  if (entry.kind === 'blocked') {
    to = stopPoint(centre, from, stopPx);
  } else {
    const place = splatPlace(entry.spot, entry.throwId, avatarPx, splat);
    to = {
      x: centre.x - avatarPx / 2 + place.x + splat / 2,
      y: centre.y - avatarPx / 2 + place.y + splat / 2,
    };
  }
  const { apex } = flightPath(from, to, layer, item);
  const duration =
    (entry.kind === 'hit' ? THROW_TIMING.flightMs : THROW_TIMING.blockFlightMs) / 1000;
  const spin = turn(to, duration);
  return {
    // The music is part of the class move, which "+N" doesn't show.
    bob: scene.overflow ? undefined : bardBob(entry),
    initial,
    animate: {
      x: [from.x - half, to.x - half],
      y: [from.y, apex.y, to.y].map((y) => y - half),
      ...spin.animate,
    },
    transition: {
      x: { duration, ease: 'linear' },
      y: { duration, times: [0, 0.5, 1], ease: ['easeOut', 'easeIn'] },
      ...spin.transition,
    } as Transition,
  };
}

/** One item in the air. Its path is fixed when it appears; the store ends it. */
const Flight = memo(function Flight({
  entry,
  scene,
  spins,
}: {
  entry: ThrowEntry;
  scene: Scene;
  spins: boolean;
}) {
  const [{ bob, ...path }] = useState(() => buildFlight(entry, scene, spins));
  const item = (
    <motion.div data-testid="throw-item" className="absolute left-0 top-0 block" {...path}>
      <PixelArt grid={ITEM_ART[entry.throwableId]} size={THROW_SIZES[scene.size].item} />
    </motion.div>
  );
  // A wrapper of its own, so the bob adds to the arc and doesn't turn with it.
  return bob ? (
    <motion.div data-testid="throw-bob" className="absolute left-0 top-0" {...bob}>
      {item}
    </motion.div>
  ) : (
    item
  );
});

const WOBBLE_DEG = [0, -6, 5, -3, 0];
/** The card is only 2px from a compact avatar. */
const WOBBLE_COMPACT_DEG = [0, -3, 2, -1, 0];
const WOBBLE_MS = 300;
/** The store limits splats per player, but several share a "+N" box. */
const MAX_OVERFLOW_SPLATS = 3;

export function ThrowLayer({
  measure = measureRect,
  layoutKey,
}: {
  measure?: MeasureRect;
  /** Changes when seats change size or place while the parent keeps its size. */
  layoutKey?: string;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const entries = useThrowStore((s) => s.entries);
  const players = useGameState((s) => s.currentLobby?.players);
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  const prefersReduced = useReducedMotion();
  const animations = useQuality((s) => s.animations);
  const reduced = !!prefersReduced || animations === 'reduced';
  const lowQuality = useQuality((s) => s.effectiveLevel) === 'low';
  const [scenes, setScenes] = useState<ReadonlyMap<string, Scene>>(() => new Map());

  useEffect(() => {
    useThrowStore.getState().setActive(true);
    return () => useThrowStore.getState().reset();
  }, []);

  useEffect(() => {
    useThrowStore.getState().setReducedMotion(reduced);
  }, [reduced]);

  // D-05: throwing closes while the cards flip. Only a change seen while the
  // table is up counts, so joining a running discussion locks nothing.
  const lastPhase = useRef(phase);
  useLayoutEffect(() => {
    const previous = lastPhase.current;
    lastPhase.current = phase;
    if (phase === 'discussion' && previous && previous !== 'discussion') {
      useThrowStore.getState().lockForFlip();
    }
  }, [phase]);

  // Turning a phone resizes the avatars but keeps their elements, so what is on
  // screen has to be measured again. Items in the air keep their path.
  const [resizes, setResizes] = useState(0);
  useEffect(() => {
    const root = layerRef.current?.parentElement;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (useThrowStore.getState().entries.length > 0) setResizes((n) => n + 1);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // Measure each entry when it appears and after a resize or a new layout, and drop any whose
  // target has left the table. Seats come before this layer, so they are in the
  // DOM by now.
  const measuredAt = useRef({ resizes, layoutKey });
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const root = layer?.parentElement;
    if (!layer || !root) return;
    const last = measuredAt.current;
    const resized = last.resizes !== resizes || last.layoutKey !== layoutKey;
    measuredAt.current = { resizes, layoutKey };
    const teamOf = (id: string) => players?.find((p) => p.id === id)?.team;
    const next = new Map<string, Scene>();
    let changed = false;
    for (const entry of entries) {
      const team = teamOf(entry.targetId);
      const seat = findAvatarBox(root, entry.targetId);
      const box = seat ?? findOverflowBox(root, team);
      if (!box) {
        useThrowStore.getState().drop(entry.throwId);
        continue;
      }
      let scene = scenes.get(entry.throwId);
      if (resized || scene?.box !== box) {
        // offsetWidth ignores a wobble in progress; a rotated rectangle doesn't.
        const rect = measure(box, layer);
        const avatarPx = box.offsetWidth || rect.width;
        const size = seatSizeFromAvatarPx(avatarPx);
        const { width, height } = measure(layer, layer);
        const from = findStart(
          root,
          entry.fromId,
          teamOf(entry.fromId),
          layer,
          measure,
          THROW_SIZES[size].item,
        );
        const centre = centreOf(rect);
        const measured = {
          box,
          overflow: !seat,
          portalKey: seat ? entry.targetId : `more-${team}`,
          avatarPx,
          size,
          from,
          centre,
          layer: { width, height },
          side: throwerSide(from.x - centre.x, avatarPx, team),
        };
        scene = { ...measured, stop: stopInBox(measured) };
        changed = true;
      }
      next.set(entry.throwId, scene);
    }
    if (changed || next.size !== scenes.size) setScenes(next);
  }, [entries, players, scenes, measure, resizes, layoutKey]);

  // D-14: only the avatar moves. A new hit on it restarts the wobble.
  const wobbled = useRef(new Set<string>());
  const wobbles = useRef(new WeakMap<Element, ReturnType<Element['animate']> | undefined>());
  useLayoutEffect(() => {
    for (const entry of entries) {
      const scene = scenes.get(entry.throwId);
      if (!scene || entry.kind !== 'hit' || entry.stage !== 'result') continue;
      if (wobbled.current.has(entry.throwId)) continue;
      wobbled.current.add(entry.throwId);
      // "+N" is a button for several people, so it stays still.
      if (reduced || lowQuality || scene.overflow) continue;
      const { box, size } = scene;
      const content = contentOf(box);
      if (!content) continue;
      wobbles.current.get(box)?.cancel();
      content.style.transformOrigin = '50% 100%';
      const angles = size === 'compact' ? WOBBLE_COMPACT_DEG : WOBBLE_DEG;
      wobbles.current.set(
        box,
        content.animate?.(
          angles.map((deg) => ({ transform: `rotate(${deg}deg)` })),
          { duration: WOBBLE_MS },
        ),
      );
    }
  }, [entries, scenes, reduced, lowQuality]);

  const targets = new Map<HTMLElement, Target>();
  for (const entry of entries) {
    const scene = scenes.get(entry.throwId);
    if (!scene || entry.stage !== 'result') continue;
    const target = targets.get(scene.box) ?? { scene, splats: [], marks: [] };
    (entry.kind === 'hit' ? target.splats : target.marks).push(entry);
    targets.set(scene.box, target);
  }

  return (
    <div
      ref={layerRef}
      data-testid="throw-layer"
      aria-hidden="true"
      className="absolute inset-0 !mt-0 z-10 overflow-hidden pointer-events-none"
    >
      {entries.map((entry) => {
        const scene = scenes.get(entry.throwId);
        return scene && entry.stage === 'flight' ? (
          <Flight key={entry.throwId} entry={entry} scene={scene} spins={!lowQuality} />
        ) : null;
      })}
      {Array.from(targets, ([box, { scene, splats, marks }]) => {
        const content = contentOf(box);
        if (!content) return null;
        const shown = scene.overflow ? splats.slice(-MAX_OVERFLOW_SPLATS) : splats;
        return createPortal(
          <>
            {shown.map((entry) => (
              <Splat
                key={entry.throwId}
                entry={entry}
                avatarPx={scene.avatarPx}
                size={THROW_SIZES[scene.size].splat}
                still={reduced}
              />
            ))}
            {marks.map((entry) =>
              entry.kind === 'blocked' && !scene.overflow ? (
                <ClassMoveFx
                  key={`move-${entry.throwId}`}
                  entry={entry}
                  avatarPx={scene.avatarPx}
                  size={scene.size}
                  side={scene.side}
                  stop={scene.stop}
                  reduced={reduced}
                  lowQuality={lowQuality}
                />
              ) : null,
            )}
            {marks.map((entry) =>
              entry.kind === 'blocked' ? (
                <OutcomeMark
                  key={entry.throwId}
                  mark="block"
                  size={THROW_SIZES[scene.size].badge}
                  corner={markCorner(entry, scene.side)}
                />
              ) : (
                <OutcomeMark
                  key={entry.throwId}
                  mark="miss"
                  size={THROW_SIZES[scene.size].mark}
                />
              ),
            )}
          </>,
          content,
          scene.portalKey,
        );
      })}
    </div>
  );
}
