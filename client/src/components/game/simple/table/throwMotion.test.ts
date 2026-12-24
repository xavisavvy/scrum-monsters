import { describe, it, expect } from 'vitest';
import { flightPath, missPath, stopPoint, SPLAT_SPOTS, splatSpot, splatJitter } from './throwMotion';

const layer = { width: 600, height: 400 };
const ITEM = 24;

describe('flightPath', () => {
  it('lifts the apex a quarter of the distance above the higher end, halfway across', () => {
    const { apex } = flightPath({ x: 100, y: 300 }, { x: 420, y: 300 }, layer, ITEM);
    expect(apex).toEqual({ x: 260, y: 300 - 80 });
  });

  it('measures from the higher of the two ends', () => {
    const { apex } = flightPath({ x: 0, y: 350 }, { x: 0, y: 250 }, layer, ITEM);
    expect(apex.y).toBe(250 - 40);
  });

  it('lifts at least 40px', () => {
    const { apex } = flightPath({ x: 100, y: 200 }, { x: 110, y: 200 }, layer, ITEM);
    expect(apex.y).toBe(160);
  });

  it('lifts at most 120px', () => {
    const { apex } = flightPath({ x: 0, y: 380 }, { x: 600, y: 380 }, layer, ITEM);
    expect(apex.y).toBe(260);
  });

  it('never goes above the layer top plus the item size', () => {
    const { apex } = flightPath({ x: 100, y: 40 }, { x: 500, y: 60 }, layer, ITEM);
    expect(apex.y).toBe(ITEM);
  });
});

describe('missPath', () => {
  const from = { x: 100, y: 350 };

  it('passes with its bottom edge 12px above the avatar, at the target centre', () => {
    const { pass } = missPath(from, { x: 120, y: 100, width: 48, height: 48 }, layer, ITEM);
    expect(pass).toEqual({ x: 144, y: 100 - 12 - ITEM / 2 });
  });

  it('ends just past the nearer side edge, 24px lower', () => {
    const left = missPath(from, { x: 120, y: 100, width: 48, height: 48 }, layer, ITEM);
    expect(left.end.x).toBeLessThan(0);
    expect(left.end.y).toBe(left.pass.y + 24);

    const right = missPath(from, { x: 480, y: 100, width: 48, height: 48 }, layer, ITEM);
    expect(right.end.x).toBeGreaterThan(layer.width);
    expect(right.end.y).toBe(right.pass.y + 24);
  });

  it('keeps the pass point inside the layer for a target at the top', () => {
    const { pass } = missPath(from, { x: 120, y: 4, width: 48, height: 48 }, layer, ITEM);
    expect(pass.y).toBe(ITEM / 2);
  });
});

describe('stopPoint', () => {
  it('is stopPx from the target centre toward the thrower', () => {
    expect(stopPoint({ x: 100, y: 100 }, { x: 400, y: 500 }, 50)).toEqual({ x: 130, y: 140 });
  });

  it('stays exactly stopPx away even when the thrower is closer than that', () => {
    expect(stopPoint({ x: 100, y: 100 }, { x: 105, y: 100 }, 20)).toEqual({ x: 120, y: 100 });
  });

  it('has no NaN when the two points are the same', () => {
    const p = stopPoint({ x: 100, y: 100 }, { x: 100, y: 100 }, 20);
    expect(p).toEqual({ x: 100, y: 80 });
  });
});

describe('splat spots and jitter', () => {
  const ids = Array.from({ length: 200 }, (_, i) => `throw-${i}`);

  it('has the four spots as fractions of the free space', () => {
    expect(SPLAT_SPOTS).toEqual([
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.3 },
      { x: 0.2, y: 0.85 },
      { x: 0.8, y: 0.9 },
    ]);
  });

  it('gives the same spot for the same throwId and occupied list, and uses all four', () => {
    for (const id of ids) expect(splatSpot(id, [1])).toBe(splatSpot(id, [1]));
    expect(new Set(ids.map((id) => splatSpot(id, [])))).toEqual(new Set([0, 1, 2, 3]));
  });

  it('takes the next free spot when its own is taken', () => {
    const own = splatSpot('abc', []);
    expect(splatSpot('abc', [own])).toBe((own + 1) % 4);
    expect(splatSpot('abc', [own, (own + 1) % 4])).toBe((own + 2) % 4);
  });

  it('returns its own spot when all four are taken', () => {
    expect(splatSpot('abc', [0, 1, 2, 3])).toBe(splatSpot('abc', []));
  });

  it('jitters by at most 2px, the same way every time, mirroring about half', () => {
    for (const id of ids) {
      const j = splatJitter(id);
      expect(splatJitter(id)).toEqual(j);
      expect(Math.abs(j.dx)).toBeLessThanOrEqual(2);
      expect(Math.abs(j.dy)).toBeLessThanOrEqual(2);
    }
    const flips = ids.filter((id) => splatJitter(id).flip).length;
    expect(flips).toBeGreaterThan(50);
    expect(flips).toBeLessThan(150);
  });
});
