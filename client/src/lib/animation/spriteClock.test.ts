import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const budget = vi.hoisted(() => ({ maxHz: 60 }));
vi.mock('@/lib/settings/qualitySettings', () => ({
  getQualityBudget: () => ({ maxHz: budget.maxHz }),
}));

import {
  subscribeSpriteClock,
  spriteClockSubscriberCount,
  resetSpriteClockForTests,
} from './spriteClock';

let queue: Map<number, FrameRequestCallback>;
let nextId: number;
let rafSpy: ReturnType<typeof vi.fn>;
let cancelSpy: ReturnType<typeof vi.fn>;

function runFrame(t: number) {
  const entries = Array.from(queue.entries());
  queue.clear();
  for (const [, cb] of entries) cb(t);
}

beforeEach(() => {
  queue = new Map();
  nextId = 1;
  budget.maxHz = 60;
  rafSpy = vi.fn((cb: FrameRequestCallback) => {
    const id = nextId++;
    queue.set(id, cb);
    return id;
  });
  cancelSpy = vi.fn((id: number) => {
    queue.delete(id);
  });
  vi.stubGlobal('requestAnimationFrame', rafSpy);
  vi.stubGlobal('cancelAnimationFrame', cancelSpy);
  resetSpriteClockForTests();
});

afterEach(() => {
  resetSpriteClockForTests();
  vi.unstubAllGlobals();
});

describe('spriteClock', () => {
  it('uses one rAF per frame for 12 subscribers', () => {
    const cbs = Array.from({ length: 12 }, () => vi.fn());
    cbs.forEach((cb) => subscribeSpriteClock(cb));
    expect(rafSpy).toHaveBeenCalledTimes(1);
    runFrame(16);
    runFrame(33);
    runFrame(50);
    expect(rafSpy).toHaveBeenCalledTimes(4);
    expect(cbs[0]).toHaveBeenCalledTimes(3);
    expect(cbs[11]).toHaveBeenCalledTimes(3);
  });

  it('caps ticks at 30 Hz when maxHz is 30', () => {
    budget.maxHz = 30;
    const cb = vi.fn();
    subscribeSpriteClock(cb);
    for (let t = 0; t <= 1000; t += 1000 / 60) runFrame(t);
    expect(cb.mock.calls.length).toBeLessThanOrEqual(31);
    expect(cb.mock.calls.length).toBeGreaterThanOrEqual(28);
  });

  it('allows up to 60 Hz when maxHz is 60', () => {
    const cb = vi.fn();
    subscribeSpriteClock(cb);
    for (let i = 0; i < 60; i++) runFrame(i * (1000 / 60));
    expect(cb.mock.calls.length).toBe(60);
  });

  it('cancels the pending rAF on last unsubscribe', () => {
    const a = subscribeSpriteClock(vi.fn());
    const b = subscribeSpriteClock(vi.fn());
    expect(spriteClockSubscriberCount()).toBe(2);
    a();
    expect(cancelSpy).not.toHaveBeenCalled();
    b();
    expect(spriteClockSubscriberCount()).toBe(0);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
  });
});
