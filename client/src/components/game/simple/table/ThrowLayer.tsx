/**
 * Draws what the throw store says at the Simple table (Phase 58). Only this
 * file and its children read the store's entries, so a throw never re-renders a
 * seat. Seats are found in the DOM, and what lands on a player is portalled
 * into their avatar box, which clips it away from the card and the name.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from 'framer-motion';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useGameState } from '@/lib/stores/useGameState';
import { OutcomeMark } from './OutcomeMark';
import { Splat } from './Splat';
import { THROW_SIZES, seatSizeFromAvatarPx } from './throwArt';
import type { LayerRect } from './throwMotion';
import type { SeatSize } from './tableGeometry';
import { useThrowStore, type ThrowEntry } from './throwStore';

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

/** What was measured when an entry appeared. */
interface Scene {
  /** The target's avatar box. */
  box: HTMLElement;
  avatarPx: number;
  size: SeatSize;
}

/** What has landed on one avatar, oldest first. */
interface Target {
  id: string;
  scene: Scene;
  splats: ThrowEntry[];
  marks: ThrowEntry[];
}

/** Ids are compared as data, never put into a selector (T-58-28). */
function findAvatarBox(root: Element, playerId: string): HTMLElement | null {
  for (const seat of root.querySelectorAll<HTMLElement>('[data-player-id]')) {
    if (seat.dataset.playerId !== playerId) continue;
    const box = seat.querySelector<HTMLElement>('[data-testid="seat-avatar-box"]');
    if (box) return box;
  }
  return null;
}

export function ThrowLayer({ measure = measureRect }: { measure?: MeasureRect }) {
  const layerRef = useRef<HTMLDivElement>(null);
  const entries = useThrowStore((s) => s.entries);
  const players = useGameState((s) => s.currentLobby?.players);
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  const prefersReduced = useReducedMotion();
  const animations = useQuality((s) => s.animations);
  const reduced = !!prefersReduced || animations === 'reduced';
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

  // Measure each new entry once, and drop any whose target has left the table.
  // Seats come before this layer, so they are in the DOM by now.
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const root = layer?.parentElement;
    if (!layer || !root) return;
    const next = new Map<string, Scene>();
    let changed = false;
    for (const entry of entries) {
      const box = findAvatarBox(root, entry.targetId);
      if (!box) {
        useThrowStore.getState().drop(entry.throwId);
        continue;
      }
      let scene = scenes.get(entry.throwId);
      if (scene?.box !== box) {
        // offsetWidth ignores a wobble in progress; a rotated rectangle doesn't.
        const avatarPx = box.offsetWidth || measure(box, layer).width;
        scene = { box, avatarPx, size: seatSizeFromAvatarPx(avatarPx) };
        changed = true;
      }
      next.set(entry.throwId, scene);
    }
    if (changed || next.size !== scenes.size) setScenes(next);
  }, [entries, players, scenes, measure]);

  const targets = new Map<HTMLElement, Target>();
  for (const entry of entries) {
    const scene = scenes.get(entry.throwId);
    if (!scene || entry.stage !== 'result') continue;
    const target = targets.get(scene.box) ?? { id: entry.targetId, scene, splats: [], marks: [] };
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
      {Array.from(targets, ([box, { id, scene, splats, marks }]) =>
        createPortal(
          <>
            {splats.map((entry) => (
              <Splat
                key={entry.throwId}
                entry={entry}
                avatarPx={scene.avatarPx}
                size={THROW_SIZES[scene.size].splat}
                still={reduced}
              />
            ))}
            {marks.map((entry) => (
              <OutcomeMark
                key={entry.throwId}
                mark={entry.kind === 'blocked' ? 'block' : 'miss'}
                size={THROW_SIZES[scene.size].mark}
              />
            ))}
          </>,
          box,
          id,
        ),
      )}
    </div>
  );
}
