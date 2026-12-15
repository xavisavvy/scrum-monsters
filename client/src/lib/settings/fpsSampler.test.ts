import { describe, it, expect, vi } from 'vitest';
import { createFpsSampler } from './fpsSampler';

/** Fake clock + raf; advance() runs one frame every `frameMs` for `totalMs`. */
function harness(isHidden: () => boolean = () => false) {
  let time = 0;
  let pending: FrameRequestCallback | null = null;
  let nextId = 1;
  const caf = vi.fn();
  const onSustainedLow = vi.fn();
  const sampler = createFpsSampler({
    onSustainedLow,
    raf: (cb) => {
      pending = cb;
      return nextId++;
    },
    caf,
    now: () => time,
    isHidden,
  });
  const run = (frameMs: number, totalMs: number) => {
    const end = time + totalMs;
    while (time < end) {
      time += frameMs;
      const cb = pending;
      pending = null;
      cb?.(time);
    }
  };
  return { sampler, run, onSustainedLow, caf, setTime: (t: number) => (time = t) };
}

describe('createFpsSampler', () => {
  it('never fires at 60 fps', () => {
    const h = harness();
    h.sampler.start();
    h.run(16, 10000);
    expect(h.onSustainedLow).not.toHaveBeenCalled();
  });

  it('fires once after warmup + 3 low windows, then respects cooldown', () => {
    const h = harness();
    h.sampler.start();
    h.run(50, 5000);
    expect(h.onSustainedLow).not.toHaveBeenCalled();
    h.run(50, 3000);
    expect(h.onSustainedLow).toHaveBeenCalledTimes(1);
    h.run(50, 6000);
    expect(h.onSustainedLow).toHaveBeenCalledTimes(1);
    h.run(50, 6000);
    expect(h.onSustainedLow.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('a good window resets the streak', () => {
    const h = harness();
    h.sampler.start();
    h.run(16, 5100); // warmup, good frames
    h.run(50, 2000); // two low windows
    h.run(16, 1000); // good window
    h.run(50, 2000); // two more low windows
    expect(h.onSustainedLow).not.toHaveBeenCalled();
  });

  it('discards windows while hidden', () => {
    let hidden = true;
    const h = harness(() => hidden);
    h.sampler.start();
    h.run(50, 12000);
    expect(h.onSustainedLow).not.toHaveBeenCalled();
    hidden = false;
    h.run(50, 5000);
    expect(h.onSustainedLow).toHaveBeenCalledTimes(1);
  });

  it('stop cancels the pending frame', () => {
    const h = harness();
    h.sampler.start();
    h.sampler.stop();
    expect(h.caf).toHaveBeenCalled();
  });
});
