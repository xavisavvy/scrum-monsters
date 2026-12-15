export interface FpsSamplerOptions {
  onSustainedLow: (fps: number) => void;
  thresholdFps?: number;
  windowMs?: number;
  consecutiveWindows?: number;
  warmupMs?: number;
  cooldownMs?: number;
  raf?: (cb: FrameRequestCallback) => number;
  caf?: (id: number) => void;
  now?: () => number;
  isHidden?: () => boolean;
}

export function createFpsSampler(opts: FpsSamplerOptions): { start(): void; stop(): void } {
  const thresholdFps = opts.thresholdFps ?? 24;
  const windowMs = opts.windowMs ?? 1000;
  const consecutiveWindows = opts.consecutiveWindows ?? 3;
  const warmupMs = opts.warmupMs ?? 5000;
  const cooldownMs = opts.cooldownMs ?? 10000;
  const raf = opts.raf ?? ((cb: FrameRequestCallback) => requestAnimationFrame(cb));
  const caf = opts.caf ?? ((id: number) => cancelAnimationFrame(id));
  const now = opts.now ?? (() => performance.now());
  const isHidden = opts.isHidden ?? (() => typeof document !== 'undefined' && document.visibilityState === 'hidden');

  let rafId: number | null = null;
  let running = false;
  let startedAt = 0;
  let windowStart = 0;
  let frames = 0;
  let windowHidden = false;
  let lowStreak = 0;
  let lastFireAt = -Infinity;

  const tick = () => {
    if (!running) return;
    const t = now();
    if (isHidden()) windowHidden = true;
    frames += 1;
    const elapsed = t - windowStart;
    if (elapsed >= windowMs) {
      const fps = (frames * 1000) / elapsed;
      const inWarmup = t - startedAt < warmupMs;
      if (windowHidden || inWarmup) {
        lowStreak = 0;
      } else if (fps < thresholdFps) {
        lowStreak += 1;
        if (lowStreak >= consecutiveWindows && t - lastFireAt >= cooldownMs) {
          lastFireAt = t;
          lowStreak = 0;
          opts.onSustainedLow(fps);
        }
      } else {
        lowStreak = 0;
      }
      windowStart = t;
      frames = 0;
      windowHidden = false;
    }
    rafId = raf(tick);
  };

  return {
    start() {
      if (running) return;
      running = true;
      startedAt = now();
      windowStart = startedAt;
      frames = 0;
      windowHidden = false;
      lowStreak = 0;
      rafId = raf(tick);
    },
    stop() {
      running = false;
      if (rafId !== null) {
        caf(rafId);
        rafId = null;
      }
    },
  };
}
