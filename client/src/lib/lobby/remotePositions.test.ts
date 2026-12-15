import { describe, it, expect } from 'vitest';
import { createRemoteBuffer, pushSample, sampleAt, jumpArcHeight } from './remotePositions';

describe('remotePositions', () => {
  it('returns null on an empty buffer and the only x for one sample', () => {
    const b = createRemoteBuffer();
    expect(sampleAt(b, 1000)).toBeNull();
    pushSample(b, 42, 1000);
    expect(sampleAt(b, 5)).toBe(42);
    expect(sampleAt(b, 99999)).toBe(42);
  });

  it('interpolates and never extrapolates', () => {
    const b = createRemoteBuffer();
    pushSample(b, 0, 1000);
    pushSample(b, 100, 1100);
    expect(sampleAt(b, 1050)).toBe(50);
    expect(sampleAt(b, 900)).toBe(0);
    expect(sampleAt(b, 1300)).toBe(100);
  });

  it('keeps the newest 3 samples and ignores out-of-order ones', () => {
    const b = createRemoteBuffer();
    for (let i = 0; i < 5; i++) pushSample(b, i, 1000 + i * 10);
    expect(b.samples.map((s) => s.x)).toEqual([2, 3, 4]);
    pushSample(b, 99, 1);
    expect(b.samples).toHaveLength(3);
    expect(b.samples[2].x).toBe(4);
  });

  it('jump arc peaks at 50 and is zero outside the window', () => {
    expect(jumpArcHeight(0, 300)).toBeCloseTo(50);
    expect(jumpArcHeight(0, 0)).toBe(0);
    expect(jumpArcHeight(0, 600)).toBe(0);
    expect(jumpArcHeight(0, 700)).toBe(0);
    let prev = 0;
    for (let t = 10; t <= 300; t += 10) {
      const h = jumpArcHeight(0, t);
      expect(h).toBeGreaterThan(prev);
      prev = h;
    }
    for (let t = 310; t < 600; t += 10) {
      const h = jumpArcHeight(0, t);
      expect(h).toBeLessThan(prev);
      prev = h;
    }
  });
});
