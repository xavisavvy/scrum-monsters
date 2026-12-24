import { SPLAT_SPOTS, splatJitter, type Point } from './throwMotion';

/**
 * A splat's top left corner inside an avatar box. The flight of a hit ends at
 * the centre of the same place, so both come from here.
 */
export function splatPlace(spot: number, throwId: string, avatarPx: number, splatPx: number): Point {
  const free = avatarPx - splatPx;
  const { dx, dy } = splatJitter(throwId);
  return { x: SPLAT_SPOTS[spot].x * free + dx, y: SPLAT_SPOTS[spot].y * free + dy };
}
