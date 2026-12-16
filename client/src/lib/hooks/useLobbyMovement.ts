/**
 * useLobbyMovement — one requestAnimationFrame loop (plan 55.1-08, D-08).
 *
 * Walking, the jump arc, afterimages and screen shake all run in ONE rAF loop whose state lives
 * in refs. The old design had a 16ms interval tick plus a jump effect that restarted on every
 * myPositionX change (stacking rAF loops, no cleanup) and side effects inside a setState updater.
 *
 * Rules:
 *   - lobby_player_pos is emitted at most once per loop step while moving (never above 60/s).
 *   - On Low quality the loop steps at most 30x/s; movement is scaled by elapsed time (dt/16).
 *   - Exactly one landing emit per jump; the jump START stays in Lobby.tsx.
 *   - Animations 'reduced': no afterimages, no screen shake.
 *   - The loop keeps running until every afterimage is older than 300ms and pruned.
 */

import React, { useEffect, useRef } from 'react';
import type { SpriteDirection } from '@/hooks/useSpriteAnimation';
import { getQualityBudget, useQuality } from '@/lib/settings/qualitySettings';
import { jumpArcHeight, JUMP_DURATION_MS } from '@/lib/lobby/remotePositions';
import {
  AFTERIMAGE_LIFETIME_MS,
  AFTERIMAGE_SPAWN_INTERVAL_MS,
  pruneAfterimages,
  spawnAfterimage,
} from '@/lib/lobby/afterimages';

// ─── Props interface ────────────────────────────────────────────────────────

export interface UseLobbyMovementProps {
  // Movement trigger & phase gate
  keys: Set<string>;
  gamePhase: string | undefined;
  // Stable hook reference from useWebSocket
  emit: (event: string, data?: unknown) => void;
  // Current player for buff/freeze/id checks
  currentPlayerId: string | undefined;
  // Movement geometry
  characterSize: number;
  moveSpeed: number;
  movementAreaRef: React.MutableRefObject<HTMLDivElement | null>;
  // Buff refs (MAINT-11 — stable, not deps)
  jumpHeightRef: React.MutableRefObject<number>;
  frozenPlayersRef: React.MutableRefObject<Set<string>>;
  petrifiedPlayersRef: React.MutableRefObject<Set<string>>;
  flyingPlayersRef: React.MutableRefObject<Set<string>>;
  speedBuffsRef: React.MutableRefObject<Record<string, { type: 'haste' | 'slow'; stacks: number }>>;
  sizeBuffsRef: React.MutableRefObject<Record<string, { type: 'enlarge' | 'reduce'; stacks: number }>>;
  deadPlayersRef: React.MutableRefObject<Set<string>>;
  // Setters consumed by movement + jump effects
  setMyPosition: React.Dispatch<React.SetStateAction<{ x: number; direction: SpriteDirection }>>;
  setFlyHeight: React.Dispatch<React.SetStateAction<number>>;
  setAfterimages: React.Dispatch<React.SetStateAction<Array<{
    id: string;
    playerId: string;
    x: number;
    y: number;
    timestamp: number;
    type: 'haste' | 'slow';
  }>>>;
  setScreenShake: React.Dispatch<React.SetStateAction<number>>;
  // Jump state — isJumping drives the jump animation effect dep; jumpHeight is a ref
  jumpState: { isJumping: boolean; jumpHeight: number };
  setJumpState: React.Dispatch<React.SetStateAction<{ isJumping: boolean; jumpHeight: number }>>;
  // Speed buffs + myPosition for jump-arc afterimage (dep values — not refs)
  speedBuffs: Record<string, { type: 'haste' | 'slow'; stacks: number }>;
  myPositionX: number;
  /** Optional (plan 10): when set, the loop writes the avatar transform directly and throttles setMyPosition. */
  localAvatarElRef?: React.MutableRefObject<HTMLDivElement | null>;
  /** Optional: current fly height, mirrored into a ref so afterimages get the right y while flying. */
  flyHeight?: number;
  /**
   * Optional: whether the local player is flying right now (the render-time value of
   * flyingPlayers.has(id)). Fly height only lifts the avatar while flying; when this or
   * flyHeight changes while the loop is idle, the hook rewrites the avatar transform so an
   * earthbind or dispel lands the avatar without waiting for a key press. Flight ending
   * also resets the fly height, so the next flight starts from the floor.
   */
  isFlying?: boolean;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useLobbyMovement(props: UseLobbyMovementProps): void {
  const {
    keys,
    gamePhase,
    jumpHeightRef,
    jumpState,
    myPositionX,
    flyHeight,
    isFlying,
  } = props;
  const isLobby = gamePhase === 'lobby';
  const isJumping = jumpState.isJumping;

  // Everything the loop reads is read through this ref, so the loop never restarts on prop churn.
  const latest = useRef(props);
  latest.current = props;

  const loop = useRef({
    raf: null as number | null,
    running: false,
    lastStep: 0,
    posX: myPositionX,
    direction: 'right' as SpriteDirection,
    lastDirection: 'right' as SpriteDirection,
    jumpStartedAt: null as number | null,
    prevJumping: false,
    lastSpawn: 0,
    liveUntil: 0,
    shakeUntil: 0,
    wasMoving: false,
    lastPosSync: 0,
    flyHeight: flyHeight ?? 0,
  });

  useEffect(() => {
    if (flyHeight !== undefined) loop.current.flyHeight = flyHeight;
  }, [flyHeight]);

  // Review CR-02: a flight that ends (remote earthbind/dispel, expiry) must land the avatar even
  // when no key is held, and a stale fly height must not lift a grounded player.
  useEffect(() => {
    const l = loop.current;
    if (isFlying === false && l.flyHeight !== 0) {
      l.flyHeight = 0;
      latest.current.setFlyHeight(0);
    }
    if (l.running) return; // the next loop step writes the transform
    if (Math.abs(latest.current.myPositionX - l.posX) > 1.5) l.posX = latest.current.myPositionX;
    writeTransform(0);
  }, [flyHeight, isFlying]);

  // Jump edges: the arc itself is computed from jumpStartedAt inside the loop.
  useEffect(() => {
    const l = loop.current;
    if (isJumping && !l.prevJumping) {
      l.jumpStartedAt = performance.now();
    } else if (!isJumping && l.prevJumping && l.jumpStartedAt !== null) {
      l.jumpStartedAt = null;
      jumpHeightRef.current = 0;
    }
    l.prevJumping = isJumping;
  }, [isJumping, jumpHeightRef]);

  const wantsKeys = keys.size > 0;
  useEffect(() => {
    if (!isLobby || !(wantsKeys || isJumping)) return;
    startLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLobby, wantsKeys, isJumping]);

  useEffect(() => {
    if (!isLobby) stopLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLobby]);
  useEffect(() => () => stopLoop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Fly height counts only while the local player is in flyingPlayers. */
  function liftFor(jumpHeight: number): number {
    const p = latest.current;
    const flying = !!p.currentPlayerId && p.flyingPlayersRef.current.has(p.currentPlayerId);
    return jumpHeight + (flying ? loop.current.flyHeight : 0);
  }

  function writeTransform(jumpHeight: number) {
    const el = latest.current.localAvatarElRef?.current;
    if (!el) return;
    el.style.transform = `translate3d(${loop.current.posX}px, ${-liftFor(jumpHeight)}px, 0)`;
  }

  function stopLoop() {
    const l = loop.current;
    if (l.raf !== null) cancelAnimationFrame(l.raf);
    l.raf = null;
    l.running = false;
  }

  function startLoop() {
    const l = loop.current;
    if (l.running) return;
    l.running = true;
    l.lastStep = performance.now();
    // Seed from state unless the loop already tracks (almost) the same position.
    if (Math.abs(latest.current.myPositionX - l.posX) > 1.5) l.posX = latest.current.myPositionX;
    l.raf = requestAnimationFrame(frame);
  }

  function frame() {
    const l = loop.current;
    if (!l.running) return;
    const now = performance.now();
    if (now - l.lastStep >= 1000 / getQualityBudget().maxHz - 1) {
      if (!step(now)) {
        l.running = false;
        l.raf = null;
        return;
      }
    }
    l.raf = requestAnimationFrame(frame);
  }

  /** One loop step. Returns false when there is nothing left to animate. */
  function step(now: number): boolean {
    const l = loop.current;
    const p = latest.current;
    const dt = Math.min(now - l.lastStep, 100);
    l.lastStep = now;
    const playerId = p.currentPlayerId;
    const animationsFull = useQuality.getState().animations === 'full';
    const elMode = !!p.localAvatarElRef?.current;
    const heldKeys = p.keys;

    let moved = false;
    let positionChanged = false;
    const blocked =
      !!playerId && (p.frozenPlayersRef.current.has(playerId) || p.petrifiedPlayersRef.current.has(playerId));
    const movementArea = p.movementAreaRef.current;
    const speedBuff = playerId ? p.speedBuffsRef.current[playerId] : undefined;

    if (!blocked && heldKeys.size > 0 && movementArea && movementArea.clientWidth > p.characterSize) {
      const maxX = movementArea.clientWidth - p.characterSize;
      const isDead = playerId ? p.deadPlayersRef.current.has(playerId) : false;
      let speedMultiplier = 1;
      if (isDead) speedMultiplier = 0.25;
      else if (speedBuff?.type === 'haste') speedMultiplier = 1 + speedBuff.stacks * 0.5;
      else if (speedBuff?.type === 'slow') speedMultiplier = 0.5;
      const effectiveSpeed = p.moveSpeed * speedMultiplier;
      const stepPx = (effectiveSpeed * dt) / 16;

      let newX = l.posX;
      if (heldKeys.has('ArrowLeft') || heldKeys.has('KeyA')) {
        newX = Math.max(0, newX - stepPx);
        l.direction = 'left';
        moved = true;
      }
      if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) {
        newX = Math.min(maxX, newX + stepPx);
        l.direction = 'right';
        moved = true;
      }
      if (newX !== l.posX) positionChanged = true;
      l.posX = newX;

      const isFlying = playerId ? p.flyingPlayersRef.current.has(playerId) : false;
      if (isFlying) {
        const flyStep = (effectiveSpeed * 2 * dt) / 16;
        let fh = l.flyHeight;
        if (heldKeys.has('ArrowUp') || heldKeys.has('KeyW')) {
          fh = Math.min(fh + flyStep, 150);
          moved = true;
        }
        if (heldKeys.has('ArrowDown') || heldKeys.has('KeyS')) {
          fh = Math.max(fh - flyStep, 0);
          moved = true;
        }
        if (fh !== l.flyHeight) {
          l.flyHeight = fh;
          p.setFlyHeight(fh);
        }
      }

      if (moved) {
        p.emit('lobby_player_pos', { x: (l.posX / maxX) * 100, y: 85, direction: l.direction });
        const sizeBuff = playerId ? p.sizeBuffsRef.current[playerId] : undefined;
        if (animationsFull && sizeBuff?.type === 'enlarge') {
          p.setScreenShake(sizeBuff.stacks);
          l.shakeUntil = now + 100;
        }
      }
    }
    if (l.shakeUntil && now >= l.shakeUntil) {
      l.shakeUntil = 0;
      p.setScreenShake(0);
    }

    // Jump arc
    let height = 0;
    let airborne = false;
    if (l.jumpStartedAt !== null) {
      if (now - l.jumpStartedAt >= JUMP_DURATION_MS) {
        l.jumpStartedAt = null;
        p.jumpHeightRef.current = 0;
        p.setJumpState({ isJumping: false, jumpHeight: 0 });
        p.emit('lobby_player_jump', { isJumping: false });
      } else {
        height = jumpArcHeight(l.jumpStartedAt, now);
        airborne = true;
        p.jumpHeightRef.current = height;
        if (!elMode) p.setJumpState((s) => ({ ...s, jumpHeight: height }));
      }
    }

    // Afterimages: one list, one Date.now clock
    const wall = Date.now();
    const buff = playerId ? p.speedBuffs[playerId] ?? speedBuff : undefined;
    if (
      animationsFull &&
      buff &&
      playerId &&
      (moved || airborne) &&
      wall - l.lastSpawn >= AFTERIMAGE_SPAWN_INTERVAL_MS
    ) {
      l.lastSpawn = wall;
      l.liveUntil = wall + AFTERIMAGE_LIFETIME_MS + 50;
      const img = {
        id: `${playerId}-${wall}`,
        playerId,
        x: l.posX,
        y: liftFor(height),
        timestamp: wall,
        type: buff.type,
      };
      p.setAfterimages((prev) => spawnAfterimage(prev, img));
    }
    if (l.liveUntil !== 0) {
      p.setAfterimages((prev) => pruneAfterimages(prev, Date.now()));
      if (l.liveUntil <= wall) l.liveUntil = 0; // final prune done
    }

    // Rendering output
    if (elMode) {
      writeTransform(height);
      const directionChanged = l.direction !== l.lastDirection;
      const stopped = l.wasMoving && !moved;
      if (
        (positionChanged || directionChanged || stopped) &&
        (now - l.lastPosSync >= 100 || directionChanged || stopped)
      ) {
        l.lastPosSync = now;
        l.lastDirection = l.direction;
        p.setMyPosition({ x: l.posX, direction: l.direction });
      }
    } else if (positionChanged || l.direction !== l.lastDirection) {
      l.lastDirection = l.direction;
      p.setMyPosition({ x: l.posX, direction: l.direction });
    }
    l.wasMoving = moved;

    return heldKeys.size > 0 || l.jumpStartedAt !== null || l.liveUntil > 0 || l.shakeUntil > 0;
  }
}
