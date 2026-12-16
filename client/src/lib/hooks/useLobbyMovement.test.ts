/**
 * useLobbyMovement.test.ts — plan 55.1-08 (D-08 / D-03 / D-02).
 * One rAF loop drives walking, the jump arc and afterimages. A manual rAF queue plus fake
 * timers (which fake performance.now and Date.now) lets the tests step frame by frame.
 */

import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useLobbyMovement } from './useLobbyMovement';
import type { UseLobbyMovementProps } from './useLobbyMovement';
import type { Afterimage } from '@/lib/lobby/afterimages';

const quality = vi.hoisted(() => ({ maxHz: 60, animations: 'full' as 'full' | 'reduced' }));
vi.mock('@/lib/settings/qualitySettings', () => ({
  getQualityBudget: () => ({ maxHz: quality.maxHz }),
  useQuality: { getState: () => ({ animations: quality.animations }) },
}));

function makeRef<T>(initial: T): React.MutableRefObject<T> {
  return { current: initial };
}

type Harness = {
  props: UseLobbyMovementProps;
  images: { list: Afterimage[]; maxLen: number };
  positions: Array<{ x: number; direction: string }>;
  jumpHeights: number[];
};

function makeHarness(overrides: Partial<UseLobbyMovementProps> = {}): Harness {
  const area = document.createElement('div');
  Object.defineProperty(area, 'clientWidth', { value: 4064 });
  const images = { list: [] as Afterimage[], maxLen: 0 };
  const positions: Array<{ x: number; direction: string }> = [];
  const props: UseLobbyMovementProps = {
    keys: new Set<string>(['ArrowRight']),
    gamePhase: 'lobby',
    emit: vi.fn(),
    currentPlayerId: 'p1',
    characterSize: 64,
    moveSpeed: 3,
    movementAreaRef: makeRef<HTMLDivElement | null>(area),
    jumpHeightRef: makeRef(0),
    frozenPlayersRef: makeRef(new Set<string>()),
    petrifiedPlayersRef: makeRef(new Set<string>()),
    flyingPlayersRef: makeRef(new Set<string>()),
    speedBuffsRef: makeRef<Record<string, { type: 'haste' | 'slow'; stacks: number }>>({}),
    sizeBuffsRef: makeRef<Record<string, { type: 'enlarge' | 'reduce'; stacks: number }>>({}),
    deadPlayersRef: makeRef(new Set<string>()),
    setMyPosition: vi.fn((v) => {
      if (typeof v === 'object') positions.push(v as { x: number; direction: string });
    }) as never,
    setFlyHeight: vi.fn(),
    setAfterimages: vi.fn((u) => {
      images.list = typeof u === 'function' ? u(images.list) : u;
      images.maxLen = Math.max(images.maxLen, images.list.length);
    }) as never,
    setScreenShake: vi.fn(),
    jumpState: { isJumping: false, jumpHeight: 0 },
    setJumpState: vi.fn(),
    speedBuffs: {},
    myPositionX: 0,
    ...overrides,
  };
  return { props, images, positions, jumpHeights: [] };
}

let queue: Array<{ id: number; cb: () => void }> = [];
let nextId = 1;

/** Run the rAF loop for `ms` simulated milliseconds at `frameMs` per frame. */
function run(ms: number, frameMs = 1000 / 60, onFrame?: () => void) {
  const frames = Math.round(ms / frameMs);
  for (let i = 0; i < frames; i++) {
    act(() => {
      vi.advanceTimersByTime(frameMs);
      const q = queue;
      queue = [];
      for (const item of q) item.cb();
    });
    onFrame?.();
  }
}

const emitCount = (h: Harness, ev: string) =>
  (h.props.emit as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0] === ev);

beforeEach(() => {
  vi.useFakeTimers();
  queue = [];
  quality.maxHz = 60;
  quality.animations = 'full';
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
    const id = nextId++;
    queue.push({ id, cb });
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue = queue.filter((q) => q.id !== id);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useLobbyMovement — single rAF loop', () => {
  it('walks at moveSpeed*1000/16 px per second regardless of step rate', () => {
    const a = makeHarness();
    renderHook(() => useLobbyMovement(a.props));
    run(1000, 1000 / 60);
    const x60 = a.positions[a.positions.length - 1].x;

    quality.maxHz = 30;
    const b = makeHarness();
    renderHook(() => useLobbyMovement(b.props));
    run(1000, 1000 / 60);
    const x30 = b.positions[b.positions.length - 1].x;

    const expected = (3 * 1000) / 16;
    expect(Math.abs(x60 - expected) / expected).toBeLessThan(0.05);
    expect(Math.abs(x30 - expected) / expected).toBeLessThan(0.05);
  });

  it('emits lobby_player_pos at most once per step (60 Hz and 30 Hz)', () => {
    const a = makeHarness();
    renderHook(() => useLobbyMovement(a.props));
    run(1000);
    const n60 = emitCount(a, 'lobby_player_pos').length;
    expect(n60).toBeGreaterThanOrEqual(55);
    expect(n60).toBeLessThanOrEqual(63);

    quality.maxHz = 30;
    const b = makeHarness();
    renderHook(() => useLobbyMovement(b.props));
    run(1000);
    const n30 = emitCount(b, 'lobby_player_pos').length;
    expect(n30).toBeGreaterThanOrEqual(27);
    expect(n30).toBeLessThanOrEqual(32);
  });

  it('walking during a jump yields one arc and exactly one landing emit', () => {
    const h = makeHarness();
    const { rerender } = renderHook(() => useLobbyMovement(h.props));
    h.props.jumpState = { isJumping: true, jumpHeight: 0 };
    rerender();
    const heights: number[] = [];
    run(700, 1000 / 60, () => {
      heights.push(h.props.jumpHeightRef.current);
      // churn that used to restart the jump effect
      h.props.myPositionX += 5;
      h.props.speedBuffs = {};
      rerender();
    });
    expect(emitCount(h, 'lobby_player_jump')).toHaveLength(1);
    expect(emitCount(h, 'lobby_player_jump')[0][1]).toEqual({ isJumping: false });
    const landings = (h.props.setJumpState as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c) => typeof c[0] === 'object' && c[0].isJumping === false && c[0].jumpHeight === 0,
    );
    expect(landings).toHaveLength(1);
    const peak = Math.max(...heights);
    expect(peak).toBeGreaterThan(45);
    expect(peak).toBeLessThanOrEqual(50);
    const peakIdx = heights.indexOf(peak);
    for (let i = 1; i <= peakIdx; i++) expect(heights[i]).toBeGreaterThanOrEqual(heights[i - 1]);
    for (let i = peakIdx + 1; i < heights.length; i++) expect(heights[i]).toBeLessThanOrEqual(heights[i - 1]);
    expect(heights[heights.length - 1]).toBe(0);
  });

  it('spawns afterimages at most every 50ms and prunes them after release', () => {
    const h = makeHarness({ speedBuffs: { p1: { type: 'haste', stacks: 1 } } });
    h.props.speedBuffsRef.current = { p1: { type: 'haste', stacks: 1 } };
    const { rerender } = renderHook(() => useLobbyMovement(h.props));
    run(500);
    const spawns = (h.props.setAfterimages as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(h.images.list.length).toBeGreaterThan(0);
    expect(h.images.maxLen).toBeLessThanOrEqual(10);
    expect(spawns).toBeGreaterThan(0);
    h.props.keys = new Set();
    rerender();
    run(350);
    expect(h.images.list).toHaveLength(0);
  });

  it('uses fly height plus jump height for the afterimage y', () => {
    const h = makeHarness({ flyHeight: 100, isFlying: true, speedBuffs: { p1: { type: 'haste', stacks: 1 } } });
    h.props.speedBuffsRef.current = { p1: { type: 'haste', stacks: 1 } };
    h.props.flyingPlayersRef.current = new Set(['p1']);
    renderHook(() => useLobbyMovement(h.props));
    run(100);
    expect(h.images.list.length).toBeGreaterThan(0);
    expect(h.images.list[0].y).toBe(100);
  });

  // Review CR-02: fly height lifts the avatar only while the player is flying.
  it('ignores a stale fly height once the player is no longer flying', () => {
    const el = document.createElement('div');
    const h = makeHarness({
      flyHeight: 150,
      speedBuffs: { p1: { type: 'haste', stacks: 1 } },
      localAvatarElRef: makeRef<HTMLDivElement | null>(el),
    });
    h.props.speedBuffsRef.current = { p1: { type: 'haste', stacks: 1 } };
    renderHook(() => useLobbyMovement(h.props));
    run(100);
    expect(el.style.transform).toMatch(/translate3d\([\d.]+px, -?0px, 0(px)?\)/);
    expect(h.images.list.length).toBeGreaterThan(0);
    expect(h.images.list.every((img) => img.y === 0)).toBe(true);
  });

  it('lands an idle flying avatar when a remote earthbind ends the flight (no key held)', () => {
    const el = document.createElement('div');
    const h = makeHarness({
      keys: new Set<string>(),
      flyHeight: 150,
      isFlying: true,
      myPositionX: 300,
      localAvatarElRef: makeRef<HTMLDivElement | null>(el),
    });
    h.props.flyingPlayersRef.current = new Set(['p1']);
    const { rerender } = renderHook(() => useLobbyMovement(h.props));
    expect(el.style.transform).toMatch(/translate3d\(300px, -150px, 0(px)?\)/);

    // Remote earthbind: leaves flyingPlayers but the remote path never calls setFlyHeight(0).
    h.props.flyingPlayersRef.current = new Set();
    h.props.isFlying = false;
    rerender();
    expect(queue).toHaveLength(0); // no loop needed to land
    expect(el.style.transform).toMatch(/translate3d\(300px, -?0px, 0(px)?\)/);
    expect(h.props.setFlyHeight).toHaveBeenCalledWith(0);
  });

  it('lands an idle avatar when a local earthbind sets the fly height to 0', () => {
    const el = document.createElement('div');
    const h = makeHarness({
      keys: new Set<string>(),
      flyHeight: 120,
      isFlying: true,
      myPositionX: 200,
      localAvatarElRef: makeRef<HTMLDivElement | null>(el),
    });
    h.props.flyingPlayersRef.current = new Set(['p1']);
    const { rerender } = renderHook(() => useLobbyMovement(h.props));
    expect(el.style.transform).toMatch(/translate3d\(200px, -120px, 0(px)?\)/);
    h.props.flyHeight = 0; // local path: setFlyHeight(0) while still flagged as flying this render
    rerender();
    expect(el.style.transform).toMatch(/translate3d\(200px, -?0px, 0(px)?\)/);
  });

  it('reduced animations: no afterimages and no screen shake', () => {
    quality.animations = 'reduced';
    const h = makeHarness({ speedBuffs: { p1: { type: 'haste', stacks: 1 } } });
    h.props.speedBuffsRef.current = { p1: { type: 'haste', stacks: 1 } };
    h.props.sizeBuffsRef.current = { p1: { type: 'enlarge', stacks: 2 } };
    renderHook(() => useLobbyMovement(h.props));
    run(300);
    expect(h.images.maxLen).toBe(0);
    const shakes = (h.props.setScreenShake as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0] !== 0);
    expect(shakes).toHaveLength(0);
  });

  it('frozen player does not move or emit', () => {
    const h = makeHarness();
    h.props.frozenPlayersRef.current = new Set(['p1']);
    renderHook(() => useLobbyMovement(h.props));
    run(300);
    expect(emitCount(h, 'lobby_player_pos')).toHaveLength(0);
    expect(h.positions).toHaveLength(0);
  });

  it('writes the avatar transform and throttles setMyPosition when localAvatarElRef is set', () => {
    const el = document.createElement('div');
    const h = makeHarness({ localAvatarElRef: makeRef<HTMLDivElement | null>(el) });
    const { rerender } = renderHook(() => useLobbyMovement(h.props));
    run(1000);
    expect(el.style.transform).toContain('translate3d');
    const during = (h.props.setMyPosition as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(during).toBeLessThanOrEqual(11);
    h.props.keys = new Set();
    rerender();
    run(100);
    expect((h.props.setMyPosition as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(during - 1);
    expect((h.props.setMyPosition as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(during + 1);
  });

  it('does not run outside the lobby phase or with no keys', () => {
    const a = makeHarness({ gamePhase: 'battle' });
    renderHook(() => useLobbyMovement(a.props));
    run(100);
    expect(emitCount(a, 'lobby_player_pos')).toHaveLength(0);
    const b = makeHarness({ keys: new Set<string>() });
    renderHook(() => useLobbyMovement(b.props));
    run(100);
    expect(emitCount(b, 'lobby_player_pos')).toHaveLength(0);
    expect(queue).toHaveLength(0);
  });

  it('unmount cancels the loop', () => {
    const h = makeHarness();
    const { unmount } = renderHook(() => useLobbyMovement(h.props));
    run(100);
    const before = emitCount(h, 'lobby_player_pos').length;
    unmount();
    run(200);
    expect(emitCount(h, 'lobby_player_pos').length).toBe(before);
  });
});
