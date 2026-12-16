/**
 * useRemoteAvatarMotion (plan 55.1-10, D-08).
 * Remote players are drawn INTERPOLATION_DELAY_MS in the past, blended between buffered samples,
 * by ONE rAF loop that writes element transforms. React is told only about transitions
 * (moving started/stopped, direction change, jump start/end).
 */

import { useCallback, useEffect, useRef } from 'react';
import type { SpriteDirection } from '@/hooks/useSpriteAnimation';
import { getQualityBudget } from '@/lib/settings/qualitySettings';
import {
  INTERPOLATION_DELAY_MS,
  JUMP_DURATION_MS,
  createRemoteBuffer,
  jumpArcHeight,
  pushSample,
  sampleAt,
  type RemoteBuffer,
} from './remotePositions';

const MOVE_STOP_MS = 300;
const IDLE_STOP_MS = 400;

export interface RemoteFlags {
  isMoving?: boolean;
  isJumping?: boolean;
  direction?: SpriteDirection;
  x?: number;
}

export interface UseRemoteAvatarMotionOptions {
  active: boolean;
  onFlagsChange: (playerId: string, flags: RemoteFlags) => void;
  /**
   * Where a remote avatar stands before any position sample has arrived (its rendered spawn
   * slot). Used to place the element on mount and to animate a jump from a player who has not
   * moved since this client loaded; without it the hook only knows positions from samples.
   */
  getBaseX?: (playerId: string) => number | null;
}

interface FlagState {
  isMoving: boolean;
  direction: SpriteDirection | null;
}

export function useRemoteAvatarMotion(opts: UseRemoteAvatarMotionOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const buffers = useRef(new Map<string, RemoteBuffer>());
  const jumpStart = useRef(new Map<string, number>());
  const els = useRef(new Map<string, HTMLDivElement>());
  const refCallbacks = useRef(new Map<string, (el: HTMLDivElement | null) => void>());
  const lastRecv = useRef(new Map<string, number>());
  const flags = useRef(new Map<string, FlagState>());
  const lastX = useRef(new Map<string, number>());
  const rafId = useRef<number | null>(null);
  const lastWrite = useRef(0);
  const lastActivity = useRef(0);
  const unmounted = useRef(false);

  /** Last known x, or the spawn slot for a player with no samples yet. */
  const resolveX = useCallback((id: string): number | null => {
    return lastX.current.get(id) ?? optsRef.current.getBaseX?.(id) ?? null;
  }, []);

  const write = useCallback((id: string, now: number) => {
    const buf = buffers.current.get(id);
    let x = buf ? sampleAt(buf, now - INTERPOLATION_DELAY_MS) : null;
    if (x !== null) lastX.current.set(id, x);
    else x = resolveX(id);
    const start = jumpStart.current.get(id);
    const h = start !== undefined ? jumpArcHeight(start, now) : 0;
    const el = els.current.get(id);
    if (el && x !== null) el.style.transform = `translate3d(${x}px, ${-h}px, 0)`;
  }, [resolveX]);

  const tick = useCallback(() => {
    rafId.current = null;
    if (unmounted.current) return;
    const now = performance.now();
    const minGap = 1000 / Math.max(1, getQualityBudget().maxHz);
    if (now - lastWrite.current >= minGap - 0.5) {
      lastWrite.current = now;
      // Jumpers with no position samples still need their arc drawn (Review CR-03).
      const ids = new Set([...buffers.current.keys(), ...jumpStart.current.keys()]);
      for (const id of ids) write(id, now);
      for (const [id, t] of lastRecv.current) {
        const f = flags.current.get(id);
        if (f?.isMoving && now - t >= MOVE_STOP_MS) {
          f.isMoving = false;
          optsRef.current.onFlagsChange(id, { isMoving: false, x: lastX.current.get(id) });
        }
      }
      for (const [id, start] of Array.from(jumpStart.current)) {
        if (now - start >= JUMP_DURATION_MS) {
          jumpStart.current.delete(id);
          const el = els.current.get(id);
          const x = resolveX(id);
          if (el && x !== null) el.style.transform = `translate3d(${x}px, 0px, 0)`;
          optsRef.current.onFlagsChange(id, { isJumping: false });
        }
      }
    }
    const jumping = jumpStart.current.size > 0;
    if (jumping || now - lastActivity.current < IDLE_STOP_MS) {
      rafId.current = requestAnimationFrame(tick);
    }
  }, [write, resolveX]);

  const ensureLoop = useCallback(() => {
    lastActivity.current = performance.now();
    if (rafId.current === null && !unmounted.current) {
      rafId.current = requestAnimationFrame(tick);
    }
  }, [tick]);

  const onRemotePos = useCallback(
    (playerId: string, xPx: number, direction: SpriteDirection) => {
      if (!optsRef.current.active) return;
      const now = performance.now();
      let buf = buffers.current.get(playerId);
      if (!buf) {
        buf = createRemoteBuffer();
        buffers.current.set(playerId, buf);
      }
      pushSample(buf, xPx, now);
      if (buf.samples.length === 1) write(playerId, now); // seed lastX before any flag callback
      lastRecv.current.set(playerId, now);
      let f = flags.current.get(playerId);
      if (!f) {
        f = { isMoving: false, direction: null };
        flags.current.set(playerId, f);
      }
      if (!f.isMoving || f.direction !== direction) {
        f.isMoving = true;
        f.direction = direction;
        optsRef.current.onFlagsChange(playerId, { isMoving: true, direction });
      }
      ensureLoop();
    },
    [ensureLoop, write],
  );

  const onRemoteJump = useCallback(
    (playerId: string, isJumping: boolean) => {
      if (!isJumping) return; // the arc ends itself
      if (!optsRef.current.active) return;
      if (jumpStart.current.has(playerId)) return;
      // A player who has not moved since this client loaded has no samples: seed lastX from
      // their spawn slot so the flag update (and getRemoteX) report where they actually stand.
      if (!lastX.current.has(playerId)) {
        const base = optsRef.current.getBaseX?.(playerId);
        if (base !== null && base !== undefined) lastX.current.set(playerId, base);
      }
      jumpStart.current.set(playerId, performance.now());
      optsRef.current.onFlagsChange(playerId, { isJumping: true });
      ensureLoop();
    },
    [ensureLoop],
  );

  const registerRemoteEl = useCallback((playerId: string) => {
    let cb = refCallbacks.current.get(playerId);
    if (!cb) {
      cb = (el: HTMLDivElement | null) => {
        if (el) {
          els.current.set(playerId, el);
          // The loop owns the transform; React never sets it (Review CR-03). Place a new
          // element once, at its last known x or its spawn slot.
          if (!el.style.transform) {
            const x = resolveX(playerId);
            if (x !== null) el.style.transform = `translate3d(${x}px, 0px, 0)`;
          }
        } else els.current.delete(playerId);
      };
      refCallbacks.current.set(playerId, cb);
    }
    return cb;
  }, [resolveX]);

  const getRemoteX = useCallback((playerId: string): number | null => {
    return lastX.current.get(playerId) ?? null;
  }, []);

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
      rafId.current = null;
    };
  }, []);

  return { onRemotePos, onRemoteJump, registerRemoteEl, getRemoteX };
}
