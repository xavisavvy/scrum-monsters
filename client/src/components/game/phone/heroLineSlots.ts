/*
 * Who fits in the phone's hero line (66-UI-SPEC "Which heroes show").
 */

export type HeroState = 'standing' | 'downed' | 'out';

export interface HeroLinePlayer {
  id: string;
  state: HeroState;
}

export interface HeroPlaceSize {
  id: string;
  width: number;
}

export interface HeroLineLayout {
  mode: 'named' | 'slots';
  /** Left to right as drawn. */
  places: HeroPlaceSize[];
  /** How many the `+N` button stands for. The button takes one more slot. */
  hidden: number;
}

export const NAMED_WIDTH = 88;
export const SLOT_WIDTH = 44;
const MAX_SLOTS = 8;
const MAX_DOWNED_WHEN_FULL = 3;

/** You in the middle; the others go right, then left, in lobby order. */
function youInTheMiddle(shown: HeroLinePlayer[], ownId: string): HeroLinePlayer[] {
  const own = shown.filter(p => p.id === ownId);
  const others = shown.filter(p => p.id !== ownId);
  const right = others.filter((_, i) => i % 2 === 0);
  const left = others.filter((_, i) => i % 2 === 1).reverse();
  return [...left, ...own, ...right];
}

/** `players` are in lobby order; `width` is the line's own width. */
export function layoutHeroLine({ players, ownId, width, compact }: {
  players: HeroLinePlayer[];
  ownId: string;
  width: number;
  compact: boolean;
}): HeroLineLayout {
  if (!compact && players.length * NAMED_WIDTH <= width) {
    return {
      mode: 'named',
      places: youInTheMiddle(players, ownId).map(p => ({ id: p.id, width: NAMED_WIDTH })),
      hidden: 0,
    };
  }

  const slots = Math.min(MAX_SLOTS, Math.floor(width / SLOT_WIDTH));
  // A downed teammate needs room for its tag; you never do.
  const cost = (p: HeroLinePlayer) => (p.state === 'downed' && p.id !== ownId ? 2 : 1);
  let shown = players;

  if (players.reduce((sum, p) => sum + cost(p), 0) > slots) {
    const picked = new Set<string>();
    let free = slots - 1; // the `+N` button
    if (players.some(p => p.id === ownId)) {
      picked.add(ownId);
      free -= 1;
    }
    let downed = 0;
    for (const p of players) {
      if (p.id === ownId || p.state !== 'downed') continue;
      if (downed === MAX_DOWNED_WHEN_FULL || free < 2) break;
      picked.add(p.id);
      downed += 1;
      free -= 2;
    }
    for (const p of players) {
      if (free < 1) break;
      if (p.id === ownId || p.state === 'downed') continue;
      picked.add(p.id);
      free -= 1;
    }
    shown = players.filter(p => picked.has(p.id));
  }

  return {
    mode: 'slots',
    places: youInTheMiddle(shown, ownId).map(p => ({ id: p.id, width: cost(p) * SLOT_WIDTH })),
    hidden: players.length - shown.length,
  };
}
