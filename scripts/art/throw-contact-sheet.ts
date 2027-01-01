/**
 * The approval page for throwing (Phase 58, plan 09; UI-SPEC Surface 6): every
 * item, splat, effect, mark and class pose, the swapped ranger and rogue, and
 * the splat sound.
 *
 * It draws from the same registries the game uses, so a changed grid or move
 * shows up on the next run. Images and sound are embedded, so the page is one
 * file that can be opened on another device.
 *
 * Run: npx tsx scripts/art/throw-contact-sheet.ts --out <page.html> [--screenshots <dir>]
 * Not type-checked by `npm run check`.
 */
import { Buffer } from "node:buffer";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import {
  CLASS_MOVES,
  SPECIAL_MOVES,
  type ClassMove,
  type ItemFate,
} from "../../client/src/components/game/simple/table/classMoves";
import {
  EFFECT_ART,
  ITEM_ART,
  MARK_ART,
  SPLAT_ART,
  THROW_SIZES,
  gridToRects,
  type EffectId,
  type PixelGrid,
} from "../../client/src/components/game/simple/table/throwArt";
import { DEFAULT_MASTER_VOLUME } from "../../client/src/lib/audio/masterVolume";
import type { AvatarClass } from "../../shared/gameEvents";
import type { ThrowableId } from "../../shared/throwableTypes";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PUBLIC = join(ROOT, "client/public");

const HELP = `Usage: npx tsx scripts/art/throw-contact-sheet.ts --out <page.html> [--screenshots <dir>]
  --out <path>          the HTML page to write (required)
  --screenshots <dir>   also embed lobby.png, table.png and battle.png from this
                        folder, plus <name>-closeup.png for each one that exists`;

// --- arguments ---------------------------------------------------------------

function parseArgs(argv: string[]): { out: string; screenshots?: string } {
  let out: string | undefined;
  let screenshots: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case "--out": out = argv[++i]; break;
      case "--screenshots": screenshots = argv[++i]; break;
      case "--help": case "-h": console.log(HELP); process.exit(0); break;
      default: throw new Error(`Unknown argument ${argv[i]}\n${HELP}`);
    }
  }
  if (!out) throw new Error(`--out is required\n${HELP}`);
  return { out, screenshots };
}

// --- PNG (8-bit RGBA only, which every class image is) -----------------------

interface Image {
  width: number;
  height: number;
  data: Buffer;
}

function decodePng(file: string): Image {
  const bytes = readFileSync(file);
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  for (let at = 8; at < bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("ascii", at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) {
        throw new Error(`${file}: expected a non-interlaced 8-bit RGBA PNG`);
      }
    }
    if (type === "IDAT") idat.push(body);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? data[y * stride + x - 4] : 0;
      const up = y > 0 ? data[(y - 1) * stride + x] : 0;
      const corner = x >= 4 && y > 0 ? data[(y - 1) * stride + x - 4] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        predicted = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      data[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + predicted) & 0xff;
    }
  }
  return { width, height, data };
}

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body, crc32(head.subarray(4))) >>> 0, 0);
  return Buffer.concat([head, body, tail]);
}

function encodePng({ width, height, data }: Image): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 2; // "up" filter
    for (let x = 0; x < stride; x++) {
      const up = y > 0 ? data[(y - 1) * stride + x] : 0;
      raw[y * (stride + 1) + 1 + x] = (data[y * stride + x] - up) & 0xff;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** One cell of a 4 x 4 sheet, pixel for pixel. */
function cropCell(sheet: Image, row: number, col: number): Image {
  const width = sheet.width / 4;
  const height = sheet.height / 4;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((row * height + y) * sheet.width + col * width) * 4;
    sheet.data.copy(data, y * width * 4, from, from + width * 4);
  }
  return { width, height, data };
}

/** Half size by nearest pixel, for the large display-only pictures. */
function half(image: Image): Image {
  const width = image.width / 2;
  const height = image.height / 2;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * 2 * image.width + x * 2) * 4;
      image.data.copy(data, (y * width + x) * 4, from, from + 4);
    }
  }
  return { width, height, data };
}

const pngUri = (bytes: Buffer) => `data:image/png;base64,${bytes.toString("base64")}`;

// --- embedded pictures: each is written once, as a CSS class -----------------

const sheets = new Map<AvatarClass, Image>();
const rules = new Map<string, string>();

function sheet(c: AvatarClass): Image {
  let image = sheets.get(c);
  if (!image) {
    image = decodePng(join(PUBLIC, `images/sprites/${c}.png`));
    sheets.set(c, image);
  }
  return image;
}

function pictureClass(name: string, image: () => Image): string {
  if (!rules.has(name)) {
    rules.set(name, `.${name}{background-image:url(${pngUri(encodePng(image()))})}`);
  }
  return name;
}

const cellClass = (c: AvatarClass, row: number, col: number) =>
  pictureClass(`cell-${c}-${row}-${col}`, () => cropCell(sheet(c), row, col));

// --- drawing -----------------------------------------------------------------

/** The same rectangles PixelArt draws, as a string. */
function svg(grid: PixelGrid, size: number, style = ""): string {
  const rects = gridToRects(grid)
    .map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="1" fill="${r.fill}"/>`)
    .join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${grid.rows[0].length} ${grid.rows.length}" shape-rendering="crispEdges" aria-hidden="true" style="${style}">${rects}</svg>`;
}

const figure = (body: string, caption: string) =>
  `<figure>${body}<figcaption>${caption}</figcaption></figure>`;

/** One grid at the three seat sizes, then 8 times its own size. */
function sizes(grid: PixelGrid, kind: "item" | "splat" | "effect" | "mark"): string {
  const seats = [
    ["portrait", "Phone"],
    ["compact", "Small screen"],
    ["wide", "Big screen"],
  ] as const;
  return `<div class="row">${seats
    .map(([seat, label]) => figure(svg(grid, THROW_SIZES[seat][kind]), label))
    .join("")}</div><div class="row">${figure(svg(grid, grid.rows.length * 8), "Enlarged 8 times")}</div>`;
}

/** A splat sitting on a player, at the three avatar sizes. */
function onPlayer(splat: PixelGrid): string {
  const face = cellClass("rogue", 0, 0);
  const avatars = [
    ["portrait", 28],
    ["compact", 40],
    ["wide", 48],
  ] as const;
  return `<div class="row">${avatars
    .map(([seat, px]) => {
      const s = THROW_SIZES[seat].splat;
      const at = (px - s) / 2;
      return `<span class="box ${face}" style="width:${px}px;height:${px}px">${svg(splat, s, `left:${at}px;top:${at}px`)}</span>`;
    })
    .join("")}<span class="note">on a player</span></div>`;
}

// --- class moves -------------------------------------------------------------

interface Layer {
  grid: PixelGrid;
  size: number;
  /** Offset from the avatar centre, in game px. */
  dx?: number;
  dy?: number;
  flip?: boolean;
  turn?: number;
}

interface Scene {
  cls: AvatarClass;
  move: ClassMove;
  /** Avatar size in game px. */
  px: 28 | 48;
  zoom?: number;
  mirrored?: boolean;
  poseDx?: number;
  /** Drawn under the pose, so the character is never covered. */
  behind?: Layer[];
  layers: Layer[];
}

/** An avatar box as the game clips it: the pose, then what sits on top. */
function scene({ cls, move, px, zoom = 1, mirrored = false, poseDx = 0, behind = [], layers }: Scene): string {
  const side = px * zoom;
  const pose = cellClass(cls, move.cell.row, move.cell.col);
  const draw = (list: Layer[]) => list
    .map(({ grid, size, dx = 0, dy = 0, flip, turn }) => {
      const left = (px / 2 + dx - size / 2) * zoom;
      const top = (px / 2 + dy - size / 2) * zoom;
      const transform = [flip ? "scaleX(-1)" : "", turn ? `rotate(${turn}deg)` : ""].join(" ");
      return svg(grid, size * zoom, `left:${left}px;top:${top}px;transform:${transform}`);
    })
    .join("");
  return `<span class="box" style="width:${side}px;height:${side}px">${draw(behind)}<span class="pose ${pose}" style="left:${poseDx * zoom}px;${mirrored ? "transform:scaleX(-1)" : ""}"></span>${draw(layers)}</span>`;
}

const seatFor = (px: 28 | 48) => THROW_SIZES[px === 28 ? "portrait" : "wide"];

/** The registry says "small" without a number; two thirds stands in for it. */
const effectSize = (move: ClassMove, px: 28 | 48) =>
  move.effectSmall ? Math.round((seatFor(px).effect * 2) / 3) : seatFor(px).effect;

/** How far the rogue steps away from the item, in game px. */
const SLIDE_PX = 8;

/** These are drawn for a thrower on the right; the shadow follows its pose instead. */
const flipsEffect = (move: ClassMove, throwerOnLeft: boolean) =>
  (move.effect === "arrow" || move.effect === "shield" || move.effect === "claw") && throwerOnLeft;

const FATE_WORDS: Record<ItemFate, string> = {
  bounce: "bounces back and drops",
  burn: "turns to ash, drops and fades",
  light: "turns white, floats up and fades",
  slip: "sails past them and fades",
  pin: "is pinned by the arrow, and both drop",
  consume: "is taken to the mouth and disappears",
  puddle: "melts into a puddle at their feet",
  toss: "is held, lifted and flung back at the thrower",
};

const FACES_WORDS = {
  left: "faces left",
  right: "faces right",
  front: "faces front, so it is never mirrored",
} as const;

const CLASS_WORDS: Record<AvatarClass, string> = {
  warrior: "Bashes it away with a shield.",
  paladin: "A holy shield flashes and the item bounces off.",
  oathbreaker: "A dark smite burns it to ash.",
  cleric: "Prays, and the item fades into light.",
  bard: "Plays a chord, and the item dances past.",
  ranger: "Shoots it out of the air.",
  rogue: "Shadow-steps aside.",
  sorcerer: "A fireball burns it up.",
  wizard: "Blinks it away with magic.",
  monk: "Strikes it aside with an open palm.",
  artificer: "A mechanical claw grabs it and tosses it away.",
};

const PAIR_WORDS: Record<string, string> = {
  "monk:mug": "Catches it and drinks it.",
  "bard:pie": "Catches it and takes a bite.",
  "sorcerer:snowball": "Melts it into a puddle.",
  "ranger:tomato": "Pins it with an arrow.",
};

const title = (word: string) => word[0].toUpperCase() + word.slice(1);

/** The blocked item where it stops, and what is left of it afterwards. */
function withItem(cls: AvatarClass, item: ThrowableId, move: ClassMove): string {
  const px = 48;
  const zoom = 3;
  const side = move.faces === "left" ? -1 : 1; // the thrower's side
  const seat = seatFor(px);
  const stop = side * seat.stopPx;
  const itemLayer: Layer = { grid: ITEM_ART[item], size: seat.item, dx: stop };
  const atItem = move.effect === "fireball" || move.effect === "magicPuff" || move.effect === "claw";
  const effect: Layer = {
    grid: EFFECT_ART[move.effect],
    size: effectSize(move, px),
    dx: atItem ? stop : 0,
    flip: flipsEffect(move, side < 0),
  };
  const shadow = move.effect === "shadow";
  const base = {
    cls, move, px, zoom,
    poseDx: shadow ? -side * SLIDE_PX : 0,
    behind: shadow ? [effect] : [],
  } as const;

  // An effect aimed at the item has to cover it, or the item hides it.
  const arriving = shadow ? [itemLayer] : atItem ? [itemLayer, effect] : [effect, itemLayer];
  const frames = [figure(scene({ ...base, layers: arriving }), "The item arrives")];
  const after = (layers: Layer[], caption: string) =>
    frames.push(figure(scene({ ...base, layers }), caption));

  if (move.fate === "bounce") {
    const back = { ...itemLayer, dx: stop + side * 0.3 * px, dy: 0.2 * px };
    after([effect, back], "Then: bounces off");
  }
  if (move.fate === "burn") after([{ grid: EFFECT_ART.ash, size: seat.effect, dx: stop }], "Then: ash");
  if (move.fate === "puddle") {
    after([{ grid: EFFECT_ART.puddle, size: seat.effect, dy: (px - seat.effect) / 2 }], "Then: a puddle");
  }
  if (move.fate === "pin") after([itemLayer, { ...effect, dx: stop }], "Then: pinned");
  if (move.fate === "consume") {
    // The mouth: centred, 40% down from the top of the avatar.
    after(
      [{ ...itemLayer, dx: 0, dy: -0.1 * px, turn: item === "mug" ? side * -90 : 0 }],
      item === "mug" ? "Then: drinks" : "Then: bites",
    );
  }
  return `<div class="row">${frames.join("")}</div>`;
}

/** Pose and effect at true size, as drawn and mirrored. */
function trueSize(cls: AvatarClass, move: ClassMove): string {
  const shadow = move.effect === "shadow";
  const one = (px: 28 | 48, mirrored: boolean) => {
    const throwerOnLeft = mirrored !== (move.faces === "left");
    const effect: Layer = {
      grid: EFFECT_ART[move.effect],
      size: effectSize(move, px),
      flip: shadow ? mirrored : flipsEffect(move, throwerOnLeft),
    };
    return figure(
      scene({
        cls,
        move,
        px,
        mirrored,
        poseDx: shadow ? (throwerOnLeft ? SLIDE_PX : -SLIDE_PX) : 0,
        behind: shadow ? [effect] : [],
        layers: shadow ? [] : [effect],
      }),
      `${px}px${mirrored ? " mirrored" : ""}`,
    );
  };
  const shots = [one(48, false), one(28, false)];
  if (move.faces !== "front") shots.push(one(48, true), one(28, true));
  return `<p class="note">Real size, without the item:</p><div class="row">${shots.join("")}</div>`;
}

function moveCard(
  cls: AvatarClass,
  item: ThrowableId,
  move: ClassMove,
  heading: string,
  words: string,
  extra = "",
): string {
  return `<article><h3>${heading}</h3><p>${words}</p>${withItem(cls, item, move)}<p class="note">The item ${FATE_WORDS[move.fate]}.${extra}</p>${trueSize(cls, move)}<p class="tech">class ${cls} · move: ${move.effect}${move.effectSmall ? " (small)" : ""} · cell row ${move.cell.row}, column ${move.cell.col} · ${FACES_WORDS[move.faces]} · item fate: ${move.fate}</p></article>`;
}

function classMoves(): string {
  return (Object.keys(CLASS_MOVES) as AvatarClass[])
    .map((c) => {
      const extra =
        c === "rogue" ? " The rogue also slides 8px aside, leaving the shadow behind."
        : c === "wizard" ? " The wizard also blinks out of sight for a moment."
        : "";
      return moveCard(c, "tomato", CLASS_MOVES[c], title(c), CLASS_WORDS[c], extra);
    })
    .join("");
}

function specialMoves(): string {
  return Object.entries(SPECIAL_MOVES)
    .map(([key, move]) => {
      const [c, item] = key.split(":") as [AvatarClass, ThrowableId];
      const extra =
        key === "ranger:tomato" ? " The tomato will also split in two on the arrow. That is not drawn yet." : "";
      return moveCard(c, item, move!, `${title(c)} + ${item}`, PAIR_WORDS[key] ?? "", extra);
    })
    .join("");
}

// --- ranger and rogue --------------------------------------------------------

/** D-28 exchanged the files, so "before" for one class is the other's file now. */
function swap(cls: "ranger" | "rogue", other: "ranger" | "rogue"): string {
  const column = (file: "ranger" | "rogue", label: string) => {
    const portrait = pictureClass(`portrait-${file}`, () =>
      half(decodePng(join(PUBLIC, `images/avatars/${file}.png`))),
    );
    const full = pictureClass(`sheet-${file}`, () => half(sheet(file)));
    return `<div><h4>${label}</h4><span class="square ${portrait}" role="img" aria-label="${cls} portrait, ${label}"></span><p class="note">Portrait</p><span class="square ${full}" role="img" aria-label="${cls} sprite sheet, ${label}"></span><p class="note">All 16 poses</p></div>`;
  };
  return `<article><h3>${title(cls)}</h3><div class="pair">${column(other, "Before")}${column(cls, "After")}</div></article>`;
}

function screenshots(dir: string | undefined): string {
  if (!dir) return `<p class="note">Screenshots were not included on this page.</p>`;
  const shots = [
    ["lobby", "In the lobby"],
    ["table", "At the Simple table"],
    ["battle", "In a Battle round"],
  ] as const;
  return shots
    .map(([name, label]) => {
      const file = join(dir, `${name}.png`);
      if (!existsSync(file)) throw new Error(`Missing screenshot ${file}`);
      const closeup = join(dir, `${name}-closeup.png`);
      const near = existsSync(closeup)
        ? `<img class="shot closeup" src="${pngUri(readFileSync(closeup))}" alt="${label}, close up">`
        : "";
      return `<article><h3>${label}</h3>${near}<img class="shot" src="${pngUri(readFileSync(file))}" alt="${label}"><p class="note">The hooded archer is the ranger. The blond swordsman is the rogue.</p></article>`;
    })
    .join("");
}

// --- sound -------------------------------------------------------------------

/**
 * splat.wav at the loudness the game plays it with a new player's settings. The
 * samples are scaled, because phones ignore an audio element's volume.
 */
function splatSound(): string {
  const source = readFileSync(join(ROOT, "client/src/lib/stores/useAudio.tsx"), "utf8");
  const base = /const SFX_SPLAT = ([\d.]+);/.exec(source)?.[1];
  if (!base) throw new Error("SFX_SPLAT not found in useAudio.tsx");
  const volume = Number(base) * DEFAULT_MASTER_VOLUME;

  const wav = Buffer.from(readFileSync(join(PUBLIC, "sounds/splat.wav")));
  if (wav.readUInt16LE(34) !== 16) throw new Error("splat.wav is not 16-bit");
  let at = 12;
  while (wav.toString("ascii", at, at + 4) !== "data") at += 8 + wav.readUInt32LE(at + 4);
  const end = at + 8 + wav.readUInt32LE(at + 4);
  for (let i = at + 8; i < end; i += 2) {
    wav.writeInt16LE(Math.round(wav.readInt16LE(i) * volume), i);
  }
  return `<audio controls preload="auto" src="data:audio/wav;base64,${wav.toString("base64")}"></audio><p class="note">As loud as in the game at the starting volume. Set your device to the volume you normally play at. It lasts a quarter of a second.</p>`;
}

// --- page --------------------------------------------------------------------

const ITEM_WORDS: Record<ThrowableId, [string, string]> = {
  tomato: ["Tomato", "Red splat"],
  pie: ["Pie", "Cream splat"],
  snowball: ["Snowball", "Snow puff"],
  mug: ["Mug of ale", "Ale splash"],
};

const EFFECT_WORDS: Record<EffectId, string> = {
  shield: "Warrior's shield",
  holyShield: "Paladin's holy shield",
  darkFlame: "Oathbreaker's dark flame",
  lightRays: "Cleric's light rays",
  notes: "Bard's music notes",
  arrow: "Ranger's arrow",
  shadow: "Rogue's shadow",
  fireball: "Sorcerer's fireball",
  magicPuff: "Wizard's magic puff",
  strike: "Monk's palm strike",
  ash: "Ash (a burned item)",
  puddle: "Puddle (a melted snowball)",
  claw: "Artificer's mechanical claw",
};

const STYLE = `
*{box-sizing:border-box}
body{margin:0 auto;max-width:900px;padding:12px;background:#16213e;color:#eef1fb;font:16px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}
h1{font-size:22px}h2{font-size:20px;margin-top:36px;border-bottom:2px solid #ffd700;padding-bottom:4px}
h3{font-size:17px;margin:0 0 6px}h4{font-size:15px;margin:8px 0 4px}p{margin:6px 0}
a{color:#4cc9f0}
article{border:1px solid #3a4a75;border-radius:8px;padding:10px;margin:12px 0}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin:8px 0}
figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:4px}
figure>svg{display:block}
figcaption,.note{font-size:13px;color:#b9c2e0}
.tech{font-size:11px;color:#8b95b8}
.box{position:relative;display:block;overflow:hidden;outline:1px dashed #56679a;flex:none;background-size:100% 100%;image-rendering:pixelated}
.box svg{position:absolute;display:block}
.pose{position:absolute;top:0;width:100%;height:100%;background-size:100% 100%;image-rendering:pixelated}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.square{display:block;width:100%;aspect-ratio:1;background-size:100% 100%;image-rendering:pixelated}
.shot{display:block;max-width:100%;height:auto;margin:8px auto;border:1px solid #3a4a75}
.closeup{image-rendering:pixelated}
audio{width:100%;max-width:420px}
`;

function page(screenshotDir: string | undefined): string {
  const items = (Object.keys(ITEM_ART) as ThrowableId[])
    .map((id) => {
      const [name, splat] = ITEM_WORDS[id];
      return `<article><h3>${name}</h3>${sizes(ITEM_ART[id], "item")}<h4>${splat} (what it leaves)</h4>${sizes(SPLAT_ART[id], "splat")}${onPlayer(SPLAT_ART[id])}</article>`;
    })
    .join("");
  const marks = [
    ["block", "Blocked (shield)", "Shown when a player blocks a throw."],
    ["miss", "Missed (speed lines)", "Shown only to the thrower, when animations are reduced."],
  ] as const;
  const markCards = marks
    .map(([id, name, when]) => `<article><h3>${name}</h3><p class="note">${when}</p>${sizes(MARK_ART[id], "mark")}</article>`)
    .join("");
  const effects = (Object.keys(EFFECT_ART) as EffectId[])
    .map((id) => `<article><h3>${EFFECT_WORDS[id]}</h3>${sizes(EFFECT_ART[id], "effect")}</article>`)
    .join("");

  const body = `
<h1>Throwing: art and sound for your approval</h1>
<p>Nothing here has been merged or published. These are still pictures; the movement is built after you approve them.</p>
<p><b>What to answer:</b></p>
<ol>
<li>Do the four items look right when small, and do their splats match?</li>
<li>Can you tell the blocked mark from the missed mark at their smallest?</li>
<li>Is each class joke clear? Is anyone facing the wrong way?</li>
<li>Do the poses look right? Is any glow or background around a character unwanted?</li>
<li>Do you accept the swapped ranger and rogue?</li>
<li>Is the splat sound right?</li>
</ol>
<p><a href="#items">1. Items and splats</a> · <a href="#moves">2. Class moves</a> · <a href="#swap">3. Ranger and rogue</a> · <a href="#sound">4. Sound</a></p>
<h2 id="items">1. Items and splats</h2>
${items}
<h2>Blocked and missed marks</h2>
${markCards}
<h2 id="moves">2. Class moves</h2>
<p>The dashed square is the player's avatar; anything outside it is cut off, as in the game. The large frames are 3 times real size. A tomato is used unless the move is for one item.</p>
${classMoves()}
<h2>The four special pairs</h2>
${specialMoves()}
<h2>Effect drawings on their own</h2>
${effects}
<h2 id="swap">3. Ranger and rogue swapped</h2>
<p>The two classes exchanged pictures. Names and stats are unchanged.</p>
${swap("ranger", "rogue")}
${swap("rogue", "ranger")}
${screenshots(screenshotDir)}
<h2 id="sound">4. Splat sound</h2>
${splatSound()}
`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Throwing: approval sheet</title>
<style>${STYLE}${[...rules.values()].join("\n")}</style></head><body>${body}</body></html>
`;
}

const args = parseArgs(process.argv.slice(2));
const html = page(args.screenshots);
mkdirSync(dirname(args.out), { recursive: true });
writeFileSync(args.out, html);
console.log(`Wrote ${args.out} (${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB)`);
