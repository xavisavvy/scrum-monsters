/** Pure afterimage list operations (plan 55.1-08, D-08). One list, one clock (Date.now). */

export const AFTERIMAGE_LIFETIME_MS = 300;
export const AFTERIMAGE_SPAWN_INTERVAL_MS = 50;
export const AFTERIMAGE_MAX = 10;

export interface Afterimage {
  id: string;
  playerId: string;
  x: number;
  y: number;
  timestamp: number;
  type: 'haste' | 'slow';
}

export function spawnAfterimage(list: Afterimage[], img: Afterimage): Afterimage[] {
  return [...list, img].slice(-AFTERIMAGE_MAX);
}

export function pruneAfterimages(list: Afterimage[], now: number): Afterimage[] {
  const kept = list.filter((a) => now - a.timestamp < AFTERIMAGE_LIFETIME_MS);
  return kept.length === list.length ? list : kept;
}
