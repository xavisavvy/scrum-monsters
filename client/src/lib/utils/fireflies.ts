/** One light: where it sits in the view (-1 to 1 each way), how far off, and where its drift starts. */
export interface Firefly {
  u: number;
  v: number;
  depth: number;
  phase: number;
}

const NEAR = 3;
const FAR = 9;
/** How far a light wanders, in scene units. */
const DRIFT = 0.6;

export function makeFireflies(count: number, random: () => number = Math.random): Firefly[] {
  return Array.from({ length: count }, () => ({
    u: random() * 2 - 1,
    v: random() * 2 - 1,
    depth: NEAR + random() * (FAR - NEAR),
    phase: random() * Math.PI * 2,
  }));
}

/**
 * Writes x, y, z as the camera sees them (it looks down -z). The view is wider
 * on a wide screen and further off, so each light is placed by its share of the
 * view: they fill any shape of scene instead of a box in the middle.
 */
export function placeFireflies(flies: Firefly[], out: Float32Array, view: { fov: number; aspect: number }, seconds: number): void {
  const slope = Math.tan((view.fov * Math.PI) / 360);
  flies.forEach(({ u, v, depth, phase }, i) => {
    const halfHeight = depth * slope;
    out[i * 3] = u * halfHeight * view.aspect + Math.sin(seconds * 0.35 + phase) * DRIFT;
    out[i * 3 + 1] = v * halfHeight + Math.sin(seconds * 0.8 + phase * 3) * DRIFT;
    out[i * 3 + 2] = -depth;
  });
}
