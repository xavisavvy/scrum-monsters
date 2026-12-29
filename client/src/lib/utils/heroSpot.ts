/* Left edges of the hero places, in percent of the shared world. The first is on the
   left third, the rest fan out around it, all left of the vote panel. From the seventh
   player on, heroes stand in the gaps. */
const PLACES = [31, 25, 37, 19, 43, 13, 28, 34, 22, 40, 16, 10];
const BOTTOM = 18;

/** Where a hero starts each battle on desktop screens. `index` is the player's place in lobby.players. */
export function heroSpot(index: number): { x: number; y: number } {
  return { x: PLACES[Math.max(0, index) % PLACES.length], y: BOTTOM };
}
