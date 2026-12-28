import { describe, expect, it } from 'vitest';
import { heroSpot } from './heroSpot';

const spots = Array.from({ length: 12 }, (_, i) => heroSpot(i));

describe('heroSpot', () => {
  it('starts on the left third and gives twelve players a place each', () => {
    expect(spots[0]).toEqual({ x: 31, y: 18 });
    expect(new Set(spots.map(s => s.x)).size).toBe(12);
    expect(heroSpot(12)).toEqual(spots[0]);
  });

  it('keeps the whole line left of the vote panel, on one level', () => {
    // A hero is 5% wide on a 1280px window and the panel takes the right half.
    for (const { x, y } of spots) {
      expect(x + 5).toBeLessThan(50);
      expect(y).toBe(18);
    }
  });

  it('leaves room between the first six', () => {
    const xs = spots.slice(0, 6).map(s => s.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(6);
  });

  it('treats an unknown player as the first', () => {
    expect(heroSpot(-1)).toEqual(spots[0]);
  });
});
