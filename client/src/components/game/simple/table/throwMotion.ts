/**
 * Geometry for thrown items (Phase 58: D-10, UI-SPEC Surfaces 3 to 5). Pure:
 * no store, no DOM. All values are px relative to the throw layer, and every
 * point is where the item's centre goes.
 */

export interface Point {
  x: number;
  y: number;
}

export interface LayerSize {
  width: number;
  height: number;
}

export type LayerRect = Point & LayerSize;

const APEX_MIN_PX = 40;
const APEX_MAX_PX = 120;
const APEX_PER_DISTANCE = 0.25;
const MISS_CLEARANCE_PX = 12;
const MISS_DROP_PX = 24;
const JITTER_PX = 2;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The top of the arc, reached halfway through the flight. */
export function flightPath(from: Point, to: Point, _layer: LayerSize, itemPx: number): { apex: Point } {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const lift = clamp(APEX_PER_DISTANCE * distance, APEX_MIN_PX, APEX_MAX_PX);
  return { apex: { x: (from.x + to.x) / 2, y: Math.max(Math.min(from.y, to.y) - lift, itemPx) } };
}

/** A miss sails over the target's avatar and off the nearer side of the layer. */
export function missPath(
  _from: Point,
  targetRect: LayerRect,
  layer: LayerSize,
  itemPx: number,
): { pass: Point; end: Point } {
  const half = itemPx / 2;
  const pass = {
    x: clamp(targetRect.x + targetRect.width / 2, half, layer.width - half),
    y: clamp(targetRect.y - MISS_CLEARANCE_PX - half, half, layer.height - half),
  };
  const endX = pass.x <= layer.width / 2 ? -itemPx : layer.width + itemPx;
  return { pass, end: { x: endX, y: pass.y + MISS_DROP_PX } };
}

/** Where a blocked item stops: stopPx short of the target, on the thrower's side. */
export function stopPoint(targetCentre: Point, from: Point, stopPx: number): Point {
  const dx = from.x - targetCentre.x;
  const dy = from.y - targetCentre.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { x: targetCentre.x, y: targetCentre.y - stopPx };
  return {
    x: targetCentre.x + (dx / distance) * stopPx,
    y: targetCentre.y + (dy / distance) * stopPx,
  };
}

/** Splat positions as fractions of the free space (avatar minus splat). */
export const SPLAT_SPOTS: readonly Readonly<Point>[] = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.3 },
  { x: 0.2, y: 0.85 },
  { x: 0.8, y: 0.9 },
];

export type SplatSpot = 0 | 1 | 2 | 3;

/** FNV-1a, so spot, jitter and mirroring follow from the throwId alone. */
function hashId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/** The throw's own spot, or the next free one; its own again when all are taken. */
export function splatSpot(throwId: string, occupied: number[]): SplatSpot {
  const own = hashId(throwId) % SPLAT_SPOTS.length;
  for (let step = 0; step < SPLAT_SPOTS.length; step++) {
    const spot = (own + step) % SPLAT_SPOTS.length;
    if (!occupied.includes(spot)) return spot as SplatSpot;
  }
  return own as SplatSpot;
}

/** A small offset and a horizontal mirror for the splat art. */
export function splatJitter(throwId: string): { dx: number; dy: number; flip: boolean } {
  const hash = hashId(throwId);
  const range = JITTER_PX * 2 + 1;
  return {
    dx: ((hash >>> 4) % range) - JITTER_PX,
    dy: ((hash >>> 12) % range) - JITTER_PX,
    flip: ((hash >>> 20) & 1) === 1,
  };
}
