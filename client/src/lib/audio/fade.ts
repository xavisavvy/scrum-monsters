import { scaled } from './masterVolume';

/**
 * Fades for music elements. Progress is kept here and timed by the clock,
 * never read back from `element.volume`: iPhones ignore volume writes and
 * always report 1, so a fade that waits for the volume to reach 0 never ends.
 */

const TICK_MS = 50;

interface Fade {
  timer: ReturnType<typeof setInterval>;
  stopsTrack: boolean;
}

// How far each element is faded in (0 silent, 1 full). Not listed means full.
const levels = new WeakMap<HTMLAudioElement, number>();
const fades = new WeakMap<HTMLAudioElement, Fade>();

/** Write the element's volume from its base volume, fade level and the master volume. */
export function applyVolume(el: HTMLAudioElement, base: number, master: number): void {
  el.volume = scaled(base * (levels.get(el) ?? 1), master);
}

/** Stop any fade on this element and leave it at `level`. */
export function cancelFade(el: HTMLAudioElement, level = 1): void {
  const running = fades.get(el);
  if (running) clearInterval(running.timer);
  fades.delete(el);
  levels.set(el, level);
}

/** True while a fade that ends by stopping the track is running. */
export function isFadingOut(el: HTMLAudioElement): boolean {
  return fades.get(el)?.stopsTrack ?? false;
}

export function startFade(
  el: HTMLAudioElement,
  opts: {
    base: number;
    /** Read on every tick, so a slider move applies in the middle of a fade. */
    master: () => number;
    to: 0 | 1;
    durationMs: number;
    /** Marks a fade-out after which the track should stay stopped. */
    stopsTrack?: boolean;
    onDone?: () => void;
  },
): void {
  const from = levels.get(el) ?? 1;
  cancelFade(el, from);
  applyVolume(el, opts.base, opts.master());

  const startedAt = Date.now();
  const timer = setInterval(() => {
    const progress = Math.min(1, (Date.now() - startedAt) / opts.durationMs);
    levels.set(el, from + (opts.to - from) * progress);
    applyVolume(el, opts.base, opts.master());
    if (progress === 1) {
      cancelFade(el, opts.to);
      opts.onDone?.();
    }
  }, TICK_MS);
  fades.set(el, { timer, stopsTrack: opts.stopsTrack ?? false });
}
