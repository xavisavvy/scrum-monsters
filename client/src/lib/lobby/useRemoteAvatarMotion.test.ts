/**
 * useRemoteAvatarMotion.test.ts — plan 55.1-10 (D-08).
 */

import { renderHook } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useRemoteAvatarMotion } from './useRemoteAvatarMotion';

const quality = vi.hoisted(() => ({ maxHz: 60 }));
vi.mock('@/lib/settings/qualitySettings', () => ({
  getQualityBudget: () => ({ maxHz: quality.maxHz }),
}));

let queue: Array<FrameRequestCallback> = [];
let now = 1000;

function frame(advance = 16) {
  now += advance;
  const cbs = queue;
  queue = [];
  cbs.forEach((cb) => cb(now));
}

function run(ms: number, step = 16) {
  for (let t = 0; t < ms; t += step) frame(step);
}

function tx(el: HTMLElement): { x: number; y: number } {
  const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(el.style.transform);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: NaN, y: NaN };
}

beforeEach(() => {
  queue = [];
  now = 1000;
  quality.maxHz = 60;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.push(cb);
    return queue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    queue = [];
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup() {
  const onFlagsChange = vi.fn();
  const hook = renderHook(() => useRemoteAvatarMotion({ active: true, onFlagsChange }));
  const el = document.createElement('div');
  hook.result.current.registerRemoteEl('a')(el);
  return { onFlagsChange, hook, el, api: hook.result.current };
}

describe('useRemoteAvatarMotion', () => {
  it('interpolates 100 ms behind the newest sample', () => {
    const { api, el } = setup();
    api.onRemotePos('a', 0, 'right');
    now += 100;
    api.onRemotePos('a', 100, 'right');
    run(50);
    const x = tx(el).x;
    expect(x).toBeGreaterThan(30);
    expect(x).toBeLessThan(70);
  });

  it('emits flags only on transitions and a stop after 300 ms', () => {
    const { api, onFlagsChange } = setup();
    for (let i = 0; i < 20; i++) {
      api.onRemotePos('a', i, 'right');
      now += 16;
    }
    expect(onFlagsChange).toHaveBeenCalledTimes(1);
    expect(onFlagsChange).toHaveBeenCalledWith('a', { isMoving: true, direction: 'right' });
    run(400);
    expect(onFlagsChange).toHaveBeenCalledTimes(2);
    expect(onFlagsChange.mock.calls[1][1]).toMatchObject({ isMoving: false, x: 19 });
  });

  it('does not restart a jump arc on duplicates and ends it once', () => {
    const { api, onFlagsChange, el } = setup();
    api.onRemotePos('a', 50, 'right');
    onFlagsChange.mockClear();
    api.onRemoteJump('a', true);
    run(64);
    api.onRemoteJump('a', true);
    expect(onFlagsChange).toHaveBeenCalledTimes(1);
    run(240); // ~300 ms after first call
    const y = tx(el).y;
    expect(y).toBeLessThan(-40);
    run(400);
    const jumpEnds = onFlagsChange.mock.calls.filter((c) => c[1].isJumping === false);
    expect(jumpEnds).toHaveLength(1);
    expect(tx(el).y).toBe(0);
  });

  it('stops scheduling frames when idle and restarts on a new message', () => {
    const { api } = setup();
    api.onRemotePos('a', 10, 'left');
    run(800);
    expect(queue.length).toBe(0);
    api.onRemotePos('a', 20, 'left');
    expect(queue.length).toBe(1);
  });

  it('caps transform writes by maxHz', () => {
    quality.maxHz = 30;
    const { api, hook } = setup();
    let writes = 0;
    const fake = {
      style: {
        set transform(_v: string) {
          writes++;
        },
        get transform() {
          return '';
        },
      },
    } as unknown as HTMLDivElement;
    hook.result.current.registerRemoteEl('a')(fake);
    for (let i = 0; i < 60; i++) {
      api.onRemotePos('a', i, 'right');
      frame(16.67);
    }
    expect(writes).toBeLessThanOrEqual(32);
    expect(writes).toBeGreaterThan(15);
  });

  // Review CR-03: right after a reload every idle remote player has no samples.
  it('a jump before any movement arcs in place at the spawn slot, not x=0', () => {
    const onFlagsChange = vi.fn();
    const getBaseX = (id: string) => (id === 'a' ? 440 : null);
    const hook = renderHook(() => useRemoteAvatarMotion({ active: true, onFlagsChange, getBaseX }));
    const el = document.createElement('div');
    hook.result.current.registerRemoteEl('a')(el);
    expect(tx(el)).toEqual({ x: 440, y: 0 }); // placed on mount

    let xSeenByFlags: number | null = null;
    onFlagsChange.mockImplementation((id: string) => {
      xSeenByFlags = hook.result.current.getRemoteX(id);
    });
    hook.result.current.onRemoteJump('a', true);
    expect(onFlagsChange).toHaveBeenCalledWith('a', { isJumping: true });
    expect(xSeenByFlags).toBe(440);

    run(300);
    const mid = tx(el);
    expect(mid.x).toBe(440);
    expect(mid.y).toBeLessThan(-40);
    run(400);
    expect(tx(el)).toEqual({ x: 440, y: 0 });
    expect(onFlagsChange.mock.calls.filter((c) => c[1].isJumping === false)).toHaveLength(1);
  });

  it('does not overwrite a transform the element already has when it registers', () => {
    const hook = renderHook(() =>
      useRemoteAvatarMotion({ active: true, onFlagsChange: vi.fn(), getBaseX: () => 440 }),
    );
    const el = document.createElement('div');
    el.style.transform = 'translate3d(90px, 0px, 0)';
    hook.result.current.registerRemoteEl('a')(el);
    expect(tx(el).x).toBe(90);
  });

  it('unmount cancels the loop', () => {
    const { api, hook } = setup();
    api.onRemotePos('a', 1, 'right');
    expect(queue.length).toBe(1);
    hook.unmount();
    expect(queue.length).toBe(0);
  });
});
