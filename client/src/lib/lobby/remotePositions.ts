/**
 * Pure remote-position interpolation buffer and the shared jump arc (plan 55.1-08, D-08).
 * Remote players are rendered INTERPOLATION_DELAY_MS in the past, blending between buffered samples.
 */

export const INTERPOLATION_DELAY_MS = 100;
export const JUMP_DURATION_MS = 600;
export const JUMP_MAX_HEIGHT_PX = 50;
const MAX_SAMPLES = 3;

export interface RemoteBuffer {
  /** Newest last, at most MAX_SAMPLES. */
  samples: Array<{ x: number; t: number }>;
}

export function createRemoteBuffer(): RemoteBuffer {
  return { samples: [] };
}

export function pushSample(buf: RemoteBuffer, x: number, t: number): void {
  const newest = buf.samples[buf.samples.length - 1];
  if (newest && t < newest.t) return;
  buf.samples.push({ x, t });
  if (buf.samples.length > MAX_SAMPLES) buf.samples.splice(0, buf.samples.length - MAX_SAMPLES);
}

export function sampleAt(buf: RemoteBuffer, renderTime: number): number | null {
  const s = buf.samples;
  if (s.length === 0) return null;
  if (renderTime <= s[0].t) return s[0].x;
  const last = s[s.length - 1];
  if (renderTime >= last.t) return last.x;
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i];
    const b = s[i + 1];
    if (renderTime >= a.t && renderTime <= b.t) {
      const span = b.t - a.t;
      if (span <= 0) return b.x;
      return a.x + ((b.x - a.x) * (renderTime - a.t)) / span;
    }
  }
  return last.x;
}

export function jumpArcHeight(startedAt: number, now: number): number {
  const elapsed = now - startedAt;
  if (elapsed <= 0 || elapsed >= JUMP_DURATION_MS) return 0;
  return Math.sin((elapsed / JUMP_DURATION_MS) * Math.PI) * JUMP_MAX_HEIGHT_PX;
}
