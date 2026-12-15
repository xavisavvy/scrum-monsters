import { getQualityBudget } from '@/lib/settings/qualitySettings';

type Subscriber = (now: number) => void;

const subscribers = new Set<Subscriber>();
let rafId: number | null = null;
let lastTick = -Infinity;

function frame(now: number): void {
  rafId = null;
  if (subscribers.size === 0) return;
  const minInterval = 1000 / getQualityBudget().maxHz - 1;
  if (now - lastTick >= minInterval) {
    lastTick = now;
    // Copy so subscribers can unsubscribe during the tick.
    for (const cb of Array.from(subscribers)) cb(now);
  }
  if (subscribers.size > 0) rafId = requestAnimationFrame(frame);
}

/** Subscribe to the single shared sprite rAF clock. Returns an unsubscribe fn. */
export function subscribeSpriteClock(cb: Subscriber): () => void {
  subscribers.add(cb);
  if (rafId === null) rafId = requestAnimationFrame(frame);
  return () => {
    subscribers.delete(cb);
    if (subscribers.size === 0 && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
      lastTick = -Infinity;
    }
  };
}

export function spriteClockSubscriberCount(): number {
  return subscribers.size;
}

export function resetSpriteClockForTests(): void {
  subscribers.clear();
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = null;
  lastTick = -Infinity;
}
