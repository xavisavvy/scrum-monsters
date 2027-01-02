import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const state = vi.hoisted(() => ({ animations: 'full' as 'full' | 'reduced', maxHz: 60 }));
vi.mock('@/lib/settings/qualitySettings', () => ({
  getQualityBudget: () => ({ maxHz: state.maxHz }),
  useQuality: (sel: (s: { animations: string }) => unknown) => sel({ animations: state.animations }),
}));
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (sel: (s: Record<string, unknown>) => unknown) =>
    sel({ startWalkingSound: () => {}, stopWalkingSound: () => {} }),
}));

import { useSpriteAnimation } from './useSpriteAnimation';
import { spriteClockSubscriberCount, resetSpriteClockForTests } from '@/lib/animation/spriteClock';

let queue: FrameRequestCallback[];
let t0: number;

function runFrame(t: number) {
  const cbs = queue;
  queue = [];
  act(() => cbs.forEach((cb) => cb(t0 + t)));
}

beforeEach(() => {
  queue = [];
  t0 = 1000;
  state.animations = 'full';
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.push(cb);
    return queue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    queue = [];
  });
  vi.spyOn(performance, 'now').mockReturnValue(t0);
  resetSpriteClockForTests();
});

afterEach(() => {
  resetSpriteClockForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const props = (over = {}) => ({ avatarClass: 'warrior' as never, animation: 'idle' as const, ...over });

describe('useSpriteAnimation', () => {
  it('advances walk frames 0,1,2,3,0 at 200ms', () => {
    const { result } = renderHook(() => useSpriteAnimation(props({ animation: 'walk', isMoving: true })));
    const seen: number[] = [result.current.spriteFrame.x / 64];
    for (const t of [200, 400, 600, 800]) {
      runFrame(t);
      seen.push(result.current.spriteFrame.x / 64);
    }
    expect(seen).toEqual([0, 1, 2, 3, 0]);
  });

  it.each([
    ['artificer', 'left', true],
    ['warrior', 'left', true],
    // Their side row is drawn facing left.
    ['bard', 'left', false],
    ['rogue', 'left', false],
    ['wizard', 'left', false],
    ['artificer', 'right', false],
    ['bard', 'right', true],
    ['rogue', 'right', true],
    ['wizard', 'right', true],
    ['warrior', 'right', false],
  ] as const)('%s walking %s is mirrored: %s', (avatarClass, direction, mirrored) => {
    const { result } = renderHook(() =>
      useSpriteAnimation(props({ avatarClass, animation: 'walk', isMoving: true, direction })),
    );
    expect(result.current.shouldFlip).toBe(mirrored);
    expect(result.current.spriteFrame.y / 64).toBe(1);
  });

  it('never shows a column past the sheet when a shorter walk takes over', () => {
    const columns: number[] = [];
    const { rerender } = renderHook(
      (over: object) => {
        const sprite = useSpriteAnimation(props({ avatarClass: 'oathbreaker', animation: 'walk', isMoving: true, ...over }));
        columns.push(sprite.spriteFrame.x / 64);
      },
      { initialProps: { direction: 'down' } },
    );
    for (const t of [200, 400, 600]) runFrame(t);
    expect(columns.at(-1)).toBe(3);
    rerender({ direction: 'left' });
    expect(Math.max(...columns)).toBe(3);
  });

  it('does not mirror a standing or attacking bard who last walked right', () => {
    for (const over of [{ animation: 'idle' as const }, { animation: 'attack' as const }]) {
      const { result } = renderHook(() =>
        useSpriteAnimation(props({ avatarClass: 'bard', direction: 'right', ...over })),
      );
      expect(result.current.shouldFlip).toBe(false);
    }
  });

  it.each([
    ['oathbreaker', [2, 3, 2]],
    ['monk', [1, 2, 3]],
  ] as const)('%s skips the side frames that face the wrong way', (avatarClass, frames) => {
    const { result } = renderHook(() =>
      useSpriteAnimation(props({ avatarClass, animation: 'walk', isMoving: true, direction: 'left' })),
    );
    const seen = [result.current.spriteFrame.x / 64];
    for (const t of [200, 400]) {
      runFrame(t);
      seen.push(result.current.spriteFrame.x / 64);
    }
    expect(seen).toEqual(frames);
  });

  it('completes non-loop attack and unsubscribes', () => {
    const { result } = renderHook(() => useSpriteAnimation(props({ animation: 'attack' })));
    expect(spriteClockSubscriberCount()).toBe(1);
    runFrame(200);
    expect(result.current.isAnimationComplete).toBe(true);
    expect(spriteClockSubscriberCount()).toBe(0);
  });

  it('freezes idle under reduced animations but still walks', () => {
    state.animations = 'reduced';
    const idle = renderHook(() => useSpriteAnimation(props()));
    expect(spriteClockSubscriberCount()).toBe(0);
    runFrame(5000);
    expect(idle.result.current.spriteFrame.x).toBe(0);
    const walk = renderHook(() => useSpriteAnimation(props({ animation: 'walk', isMoving: true })));
    runFrame(200);
    expect(walk.result.current.spriteFrame.x).toBe(64);
  });

  it('does not re-subscribe on identical re-render', () => {
    const { rerender } = renderHook(() => useSpriteAnimation(props({ animation: 'walk', isMoving: true })));
    const before = queue.length;
    rerender();
    rerender();
    expect(spriteClockSubscriberCount()).toBe(1);
    expect(queue.length).toBe(before);
  });

  it('re-renders only on frame changes for idle at 60Hz', () => {
    let renders = 0;
    renderHook(() => {
      renders++;
      return useSpriteAnimation(props());
    });
    const base = renders;
    for (let t = 0; t <= 1000; t += 1000 / 60) runFrame(t);
    expect(renders - base).toBeLessThanOrEqual(3);
  });
});
