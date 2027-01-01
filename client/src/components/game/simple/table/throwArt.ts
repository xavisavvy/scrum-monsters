/**
 * Pixel art for throwing (Phase 58, UI-SPEC Surface 4 and 6): items, splats,
 * class-move effects and the block and miss marks, as string grids.
 *
 * Every drawing is data under a fixed key, so one the user rejects is replaced
 * here without touching the components that draw it. No React at run time, so
 * a script can load this file.
 */
import type { ThrowableId } from '@shared/throwableTypes';
import type { SeatSize } from './tableGeometry';

export interface PixelGrid {
  /** One string per row, one character per cell; '.' is transparent. */
  rows: readonly string[];
  palette: Readonly<Record<string, string>>;
}

export type EffectId =
  | 'shield'
  | 'holyShield'
  | 'darkFlame'
  | 'lightRays'
  | 'notes'
  | 'arrow'
  | 'shadow'
  | 'fireball'
  | 'magicPuff'
  | 'strike'
  | 'ash'
  | 'puddle'
  | 'claw';

export type MarkId = 'block' | 'miss';

/** The named colours of UI-SPEC Surface 6. Nothing else is used. */
export const PALETTE = {
  outline: '#14101c',
  tomato: '#e63946',
  tomatoDark: '#9d1c2b',
  tomatoShine: '#ff8a80',
  leaf: '#4caf50',
  crust: '#d9a05b',
  crustDark: '#9c6b30',
  cream: '#fff4d6',
  creamShade: '#e8d5a3',
  snow: '#f5f9ff',
  snowShade: '#c5d8f0',
  ice: '#8fb0d9',
  wood: '#8d5a2b',
  woodDark: '#5a3718',
  steel: '#c0c7d1',
  steelDark: '#7a828f',
  ale: '#f2a93b',
  aleDark: '#b8741a',
  gold: '#ffd700',
  holy: '#fff3b0',
  fire: '#ff7b00',
  fireCore: '#ffd166',
  violet: '#7b2cbf',
  shadow: '#2b2140',
  magic: '#4cc9f0',
  ash: '#6c6c74',
  copper: '#c87941',
  teal: '#2dd4bf',
} as const;

/** The grid character for each colour. */
const KEYS: Readonly<Record<string, keyof typeof PALETTE>> = {
  o: 'outline',
  r: 'tomato',
  R: 'tomatoDark',
  s: 'tomatoShine',
  l: 'leaf',
  c: 'crust',
  C: 'crustDark',
  m: 'cream',
  M: 'creamShade',
  w: 'snow',
  W: 'snowShade',
  i: 'ice',
  n: 'wood',
  N: 'woodDark',
  t: 'steel',
  T: 'steelDark',
  a: 'ale',
  A: 'aleDark',
  g: 'gold',
  h: 'holy',
  f: 'fire',
  F: 'fireCore',
  v: 'violet',
  V: 'shadow',
  b: 'magic',
  x: 'ash',
  p: 'copper',
  q: 'teal',
};

/** Builds a grid whose palette holds only the colours its rows use. */
function grid(...rows: string[]): PixelGrid {
  const palette: Record<string, string> = {};
  for (const char of rows.join('')) {
    if (char !== '.') palette[char] = PALETTE[KEYS[char]];
  }
  return { rows, palette };
}

/** Thrown items, 12 x 12: black outline, light from the top left. */
export const ITEM_ART: Record<ThrowableId, PixelGrid> = {
  // Round, with a leafy stalk sticking out of the top.
  tomato: grid(
    '.....oo.....',
    '.oo..ol..oo.',
    '.olo.ol.olo.',
    '.ollollollo.',
    'oorllllllroo',
    'orsrrllrrrRo',
    'orsrrrrrrrRo',
    'orrrrrrrrrRo',
    'orrrrrrrrRRo',
    '.orrrrrrRRo.',
    '..oRRRRRRo..',
    '...oooooo...',
  ),
  // A wedge: thin tip on the left, tall crust on the right.
  pie: grid(
    '............',
    '.........oo.',
    '.......oomco',
    '.....oommmco',
    '...oommmmmco',
    '.oommmmmmmco',
    'ommmmmmmmmco',
    'occccccccCco',
    'oMMMMMMMMCco',
    'oMMMMMMMMCco',
    'oCCCCCCCCCCo',
    'oooooooooooo',
  ),
  // A plain shaded ball, a little smaller than the tomato.
  snowball: grid(
    '............',
    '....oooo....',
    '..oowwwwoo..',
    '.owwwwwwwWo.',
    '.owwwwwwWWo.',
    'owwwwwwwWWio',
    'owwwwwwWWWio',
    'owwwwWWWWiio',
    '.oWWWWWWiio.',
    '.oWWWWiiiio.',
    '..ooiiiioo..',
    '....oooo....',
  ),
  // A tankard: foam head, two bands, handle on the right.
  mug: grid(
    '..oo..oo....',
    '.ommoommoo..',
    'ommmmmmmmmo.',
    'ommmmmmmmmo.',
    'ottttttttooo',
    'onnnnnnNonno',
    'onnnnnnNo.no',
    'onnnnnnNo.no',
    'onnnnnnNonno',
    'ottttttttooo',
    'onnnnnnNo...',
    '.oooooooo...',
  ),
};

/** What each item leaves on an avatar, 16 x 16: no black outline. */
export const SPLAT_ART: Record<ThrowableId, PixelGrid> = {
  // A spiky blot with thrown-off drops.
  tomato: grid(
    '................',
    '.......r......r.',
    '.r.....rr....rR.',
    '.......rr...rR..',
    '...r..rrrr.rR...',
    '....rrsrrrrrR...',
    '....rssrrrrrR.r.',
    '.rrrrsrrrrrrrrrR',
    '..RRrrrrrrrrRRR.',
    '....rrrrrrrrR...',
    '...rrrrrrrrrrR..',
    '..rRR.RrrrR.rRR.',
    '.rR....rrR....R.',
    '.......rR.......',
    '..r....R....rr..',
    '.............R..',
  ),
  // A soft, heaped mound of cream with a swirl on top.
  pie: grid(
    '................',
    '................',
    '................',
    '.......mm.......',
    '......mmmM......',
    '.....mmMM.......',
    '....mmmmmmm.....',
    '...mmmmmmmmMm...',
    '..mmmmmMMMMMmm..',
    '..mmmmmmmmmmmM..',
    '.mmMMmmmmmcmmMM.',
    '.mmmmmMMMMMMmmM.',
    'mmcmmmmmmmmmcmMM',
    'MmmmmMMMmmmmmMMM',
    '.MMMMMMMMMMMMMM.',
    '................',
  ),
  // A burst of loose flecks around a small clump.
  snowball: grid(
    '.......w........',
    '..w....W.....w..',
    '.www.........W..',
    '..W....ww.......',
    '......wwww...ww.',
    '.w...wwwwwW..wWi',
    '....wwwwwwWW....',
    'wW..wwwwwWWi...w',
    '.....wwwWWii..wW',
    '..w...WWWii.....',
    '.wWW....i....w..',
    '..Wi.........W..',
    '......ww...ww...',
    '..w...wW...wWi..',
    '...........i....',
    '.....w..........',
  ),
  // A foam-capped breaking wave with drops.
  mug: grid(
    '................',
    '..........a.....',
    '...a.........a..',
    '...A............',
    '.........a......',
    '.....mmmm.......',
    '...mmaaaamm...a.',
    '..maaaaaaamm....',
    '.maaaAA.maam....',
    '.aaaA....mm.....',
    'aaaaA........a..',
    'aaaaaA......aaa.',
    'aaaaaaaA..aaaaaa',
    'aaaaaaaaaaaaaaaA',
    '.AAAAAAAAAAAAAA.',
    '................',
  ),
};

/**
 * Class-move effects and item fates, 16 x 16. The arrow and claw point right
 * (flip them for the other way). The puddle sits on the bottom rows of its
 * grid, so align the grid's bottom edge with the foot of the avatar.
 */
export const EFFECT_ART: Record<EffectId, PixelGrid> = {
  // Warrior: a round steel shield held out on the right, seen from the side.
  shield: grid(
    '................',
    '.........oo.....',
    '.........owo....',
    '.........oTwo...',
    '.........oTtwo..',
    '.........oTttwo.',
    '.........oTttwo.',
    '.........oTTTTwo',
    '.........oTTTTwo',
    '.........oTttto.',
    '.........oTttto.',
    '.........oTtto..',
    '.........oTto...',
    '.........oTo....',
    '.........oo.....',
    '................',
  ),
  // Paladin: a hollow kite shield of light, with the paladin inside it.
  holyShield: grid(
    '.......gg.......',
    '.gggggghhgggggg.',
    '.gh....hh....hg.',
    '.gh..........hg.',
    '.g............g.',
    '.g............g.',
    '.g............g.',
    '.g............g.',
    '.g............g.',
    '.g............g.',
    '.g............g.',
    '.gh..........hg.',
    '..g..........g..',
    '..hg........gh..',
    '...hgg....ggh...',
    '.....gghhgg.....',
  ),
  // Oathbreaker: violet flames rising from the floor, below the face.
  darkFlame: grid(
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '.......v........',
    '..v...vv....v...',
    '..vv..vVv..vv...',
    '.vVv.vVVv.vVvv..',
    '.vVVvvVVVvvVVv..',
    'vvVVVVvvVVVVVvv.',
    'vVVvVvvvvVvVVVvv',
    'vVvvvvvvvvvvvVVv',
    '.vvvvvvvvvvvvvv.',
  ),
  // Cleric: thin shafts of light falling either side of the face.
  lightRays: grid(
    '....gh.hh.hg....',
    '....gh.hh.hg....',
    '...gh..hh..hg...',
    '...gh..hh..hg...',
    '..gh...gg...hg..',
    '..gh........hg..',
    '.gh..........hg.',
    '.gh..........hg.',
    'gh............hg',
    'gh............hg',
    'g..............g',
    '................',
    '................',
    '................',
    '................',
    '................',
  ),
  // Bard: a quaver on the left and a beamed pair on the right, up high.
  notes: grid(
    '.........ggggggg',
    '.........ggggggg',
    '.........g.....g',
    '..g......g.....g',
    '..gg.....g.....g',
    '..g.g..ggg...ggg',
    '..g....ghg...ghg',
    '..g....ggg...ggg',
    'ggg.............',
    'ghg.............',
    'ggg.............',
    '................',
    '................',
    '................',
    '................',
    '................',
  ),
  // Ranger: an arrow pointing right.
  arrow: grid(
    '................',
    '................',
    '................',
    '................',
    '................',
    '..........o.....',
    '..oo......oo....',
    '..ollooooootto..',
    '...olnnnnnnttTo.',
    '..ollooooootTo..',
    '..oo......oo....',
    '..........o.....',
    '................',
    '................',
    '................',
    '................',
  ),
  // Rogue: a solid shadow of the rogue's own pose, drawn behind them.
  shadow: grid(
    '........vvv.....',
    '.......vVVVv....',
    '......vVVVVVv...',
    '.....vVVVVVVv...',
    '....vvVVVVVVv...',
    '...vVVVVVVVVVv..',
    '..vVVVVVVVVVVv..',
    '...vVVVVVVVVVv..',
    '....vvVVVVVVVv..',
    '......vVVVVVVVv.',
    '......vVVVVVVv..',
    '.....vVVVvVVVv..',
    '.....vVVVv.vVVv.',
    '.....vvvvv.vvvv.',
    '................',
    '................',
  ),
  // Sorcerer: a ball of fire.
  fireball: grid(
    '................',
    '................',
    '................',
    '.......f........',
    '.....f.ff.f.....',
    '.....ffffff.....',
    '....ffFFFFff....',
    '....fFFFFFFf....',
    '....fFFFFFFf....',
    '....ffFFFFfR....',
    '.....ffFFfR.....',
    '......RRRR......',
    '................',
    '................',
    '................',
    '................',
  ),
  // Wizard: a small blue puff of smoke with sparkles.
  magicPuff: grid(
    '................',
    '..w..........w..',
    '.www........www.',
    '..w..........w..',
    '......bbbb......',
    '....bbbwwbbb....',
    '...bbwwbbbbbb...',
    '...bwbbbbbbbb...',
    '...bbbbbbwwbb...',
    '....bbbbbbbb....',
    '.....bb.bbb.....',
    '................',
    '..w..........w..',
    '.www........www.',
    '..w..........w..',
    '................',
  ),
  // Monk: an eight-point impact burst.
  strike: grid(
    '................',
    '................',
    '................',
    '.......gg.......',
    '...g...gg...g...',
    '....gg.gg.gg....',
    '.....ghhhhg.....',
    '...ggghhhhggg...',
    '...ggghhhhggg...',
    '.....ghhhhg.....',
    '....gg.gg.gg....',
    '...g...gg...g...',
    '.......gg.......',
    '................',
    '................',
    '................',
  ),
  // What a burned item leaves: a crumbling heap.
  ash: grid(
    '................',
    '................',
    '................',
    '................',
    '......x.........',
    '.........x......',
    '....x..x........',
    '.......xx...x...',
    '......xxxx......',
    '....x.xxTxx.....',
    '...xxxxTTxxxx...',
    '..xxTxxxxxTTxx..',
    '.xxxxxTTxxxxxxx.',
    '................',
    '................',
    '................',
  ),
  // A melted snowball, flat on the floor.
  puddle: grid(
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '.....iiiiii.....',
    '..iiiWwwWWWiii..',
    '.iWWwwWWWWWWWWi.',
    'iWWWWWWWWwwwWWWi',
    '.iiiWWWWWWWWiii.',
    '....iiiiiiii....',
  ),
  // Artificer: a three-fingered claw on a short arm, open on the right.
  claw: grid(
    '................',
    '................',
    '.....oooooooo...',
    '....ottttttttoo.',
    '....otooooooTto.',
    '....oto.....oTo.',
    '.ooopppo.....o..',
    'oTTTpqqpttoo....',
    'oTTTpqqpTTTo....',
    '.ooopppo.oo..o..',
    '....oTo.....oto.',
    '....oTooooooTto.',
    '....oTTTTTTTToo.',
    '.....oooooooo...',
    '................',
    '................',
  ),
};

/** Outcome marks, 16 x 16. They differ by silhouette, not colour (Surface 4). */
export const MARK_ART: Record<MarkId, PixelGrid> = {
  // A solid, pointed shield with one bar.
  block: grid(
    '................',
    '.oooooooooooooo.',
    '.owwwwwTTwwwwwo.',
    '.owwwwwTTwwwwwo.',
    '.owwwwwTTwwwwwo.',
    '.owwwwwTTwwwwwo.',
    '.owwwwwTTwwwwwo.',
    '.owwwwwTTwwwwwo.',
    '..owwwwTTwwwwo..',
    '..owwwwTTwwwwo..',
    '...owwwTTwwwo...',
    '....owwTTwwo....',
    '.....owTTwo.....',
    '......oTTo......',
    '.......oo.......',
    '................',
  ),
  // Three staggered speed lines.
  miss: grid(
    '................',
    '....oooooooooo..',
    '...owwwwwwwwwwo.',
    '...owwwwwwwwwwo.',
    '....oooooooooo..',
    '.ooooooooo......',
    'owwwwwwwwwo.....',
    'owwwwwwwwwo.....',
    '.ooooooooo......',
    '................',
    '.....oooooooooo.',
    '....owwwwwwwwwwo',
    '....owwwwwwwwwwo',
    '.....oooooooooo.',
    '................',
    '................',
  ),
};

/**
 * Drawn sizes per seat size in CSS px (UI-SPEC "Spacing Scale"). `stopPx` is how
 * far from the avatar centre a blocked item stops. `badge` is the block mark: a
 * third of the avatar, so that it leaves the class move in view.
 */
export const THROW_SIZES: Record<
  SeatSize,
  { item: number; splat: number; effect: number; mark: number; badge: number; stopPx: number }
> = {
  portrait: { item: 18, splat: 16, effect: 32, mark: 16, badge: 12, stopPx: 5 },
  compact: { item: 24, splat: 24, effect: 32, mark: 16, badge: 16, stopPx: 8 },
  wide: { item: 24, splat: 32, effect: 48, mark: 32, badge: 16, stopPx: 12 },
};

/** The seat size whose avatar (28, 40 or 48 px) is nearest to a measured width. */
export function seatSizeFromAvatarPx(px: number): SeatSize {
  if (px < 34) return 'portrait';
  return px < 44 ? 'compact' : 'wide';
}

/** A grid as one rectangle per run of the same colour in a row. */
export function gridToRects(g: PixelGrid): Array<{ x: number; y: number; w: number; fill: string }> {
  const rects: Array<{ x: number; y: number; w: number; fill: string }> = [];
  g.rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      if (row[x] !== '.') rects.push({ x, y, w: end - x, fill: g.palette[row[x]] });
      x = end;
    }
  });
  return rects;
}
