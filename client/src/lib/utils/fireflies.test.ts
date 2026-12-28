import { describe, expect, it } from 'vitest';
import { makeFireflies, placeFireflies } from './fireflies';

/** Where each light lands on screen, -1 to 1. */
function onScreen(aspect: number, seconds = 0) {
  const flies = makeFireflies(400);
  const out = new Float32Array(400 * 3);
  placeFireflies(flies, out, { fov: 120, aspect }, seconds);
  const slope = Math.tan(Math.PI / 3);
  return flies.map((_, i) => ({
    x: out[i * 3] / (-out[i * 3 + 2] * slope * aspect),
    y: out[i * 3 + 1] / (-out[i * 3 + 2] * slope),
  }));
}

describe('fireflies', () => {
  it.each([0.6, 1.6, 3])('fill the whole scene at aspect %s', (aspect) => {
    const points = onScreen(aspect);
    for (const axis of ['x', 'y'] as const) {
      // Every fifth of the scene has its share: none crowd the middle.
      for (let fifth = 0; fifth < 5; fifth++) {
        const from = -1 + fifth * 0.4;
        const share = points.filter((p) => p[axis] >= from && p[axis] < from + 0.4).length / points.length;
        expect(share).toBeGreaterThan(0.08);
        expect(share).toBeLessThan(0.34);
      }
    }
  });

  it('drift gently around their own spot', () => {
    const flies = makeFireflies(20);
    const [a, b] = [new Float32Array(60), new Float32Array(60)];
    placeFireflies(flies, a, { fov: 120, aspect: 2 }, 0);
    placeFireflies(flies, b, { fov: 120, aspect: 2 }, 1000);
    expect(b).not.toEqual(a);
    a.forEach((value, i) => expect(Math.abs(value - b[i])).toBeLessThanOrEqual(1.21));
  });
});
