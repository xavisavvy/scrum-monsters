/**
 * Builds the one page on which the art of a new class is approved (Phase 60
 * D-21; 60-UI-SPEC "Art checkpoint").
 *
 *   npx tsx scripts/art/class-approval-sheet.ts --portrait <png> --sheet <png> --out <sheet.html>
 *
 * The two files are usually the output of prepare_class_art.py, so they can be
 * shown before they are copied into the repo. Monk and Sorcerer come from the
 * repo and stand beside them at the same sizes. The page is self-contained.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_IMAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/public/images');

const PORTRAIT_SIZES = [160, 53, 32];
const SPRITE_SIZES = [60, 28];
/** What each cell is used for, by row then column (useSpriteAnimation). */
const CELL_USE = [
  ['idle and walk down', 'idle and walk down', 'walk down', 'walk down'],
  ['walk left (mirrored)', 'walk left (mirrored)', 'walk left (mirrored)', 'walk left (mirrored)'],
  ['walk right', 'walk right', 'walk right', 'walk right'],
  ['walk up', 'attack', 'cast and block move', 'down'],
];
/** The game's walk speed per frame is 200ms, four frames a row. */
const WALK_CYCLE_MS = 800;
const WALK_ROWS = [
  { row: 0, label: 'walk down', mirrored: false },
  { row: 1, label: 'walk left', mirrored: true },
  { row: 2, label: 'walk right', mirrored: false },
];

function option(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const value = i === -1 ? undefined : process.argv[i + 1];
  if (!value) {
    console.error('usage: class-approval-sheet.ts --portrait <png> --sheet <png> --out <sheet.html>');
    process.exit(1);
  }
  return path.resolve(value);
}

const out = option('out');
const classes = [
  { name: 'Candidate', portrait: option('portrait'), sheet: option('sheet') },
  ...['monk', 'sorcerer'].map((id) => ({
    name: id === 'monk' ? 'Monk' : 'Sorcerer',
    portrait: path.join(PUBLIC_IMAGES, `avatars/${id}.png`),
    sheet: path.join(PUBLIC_IMAGES, `sprites/${id}.png`),
  })),
];

for (const file of classes.flatMap((c) => [c.portrait, c.sheet])) {
  if (!existsSync(file)) {
    console.error(`not found: ${file}`);
    process.exit(1);
  }
}

/** Each picture is embedded once, as a class. */
const pictureCss = classes
  .flatMap((c, i) => [
    [`portrait-${i}`, c.portrait],
    [`sheet-${i}`, c.sheet],
  ])
  .map(([cls, file]) => `.${cls}{background-image:url(data:image/png;base64,${readFileSync(file).toString('base64')})}`)
  .join('\n');

const sized = (size: number) => `width:${size}px;height:${size}px`;
/** Background position of column or row n in a 4 x 4 sheet. */
const at = (n: number) => `${(n * 100) / 3}%`;

const portraits = classes
  .map(
    (c, i) => `<figure><div class="row">${PORTRAIT_SIZES.map(
      (s) => `<div class="portrait portrait-${i}" style="${sized(s)}" title="${s}px"></div>`,
    ).join('')}</div><figcaption>${c.name}</figcaption></figure>`,
  )
  .join('\n');

const cells = CELL_USE.flatMap((uses, row) =>
  uses.map((use, col) => {
    const group = classes
      .map(
        (c, i) => `<div class="one">${SPRITE_SIZES.map(
          (s) =>
            `<div class="cell sheet-${i}" style="${sized(s)};background-position:${at(col)} ${at(row)}" title="${c.name} ${s}px"></div>`,
        ).join('')}<span>${c.name}</span></div>`,
      )
      .join('');
    return `<tr><th>row ${row}, column ${col}</th><td>${use}</td><td><div class="row">${group}</div></td></tr>`;
  }),
).join('\n');

const walks = WALK_ROWS.map(({ row, label, mirrored }) => {
  const group = classes
    .map(
      (c, i) => `<div class="one">${SPRITE_SIZES.map(
        (s) =>
          `<div class="cell walk sheet-${i}${mirrored ? ' mirrored' : ''}" style="${sized(s)};background-position-y:${at(row)}"></div>`,
      ).join('')}<span>${c.name}</span></div>`,
    )
    .join('');
  return `<tr><th>row ${row}</th><td>${label}</td><td><div class="row">${group}</div></td></tr>`;
}).join('\n');

writeFileSync(
  out,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Class art for approval</title>
<style>
body{background:#16213e;color:#f5f5f5;font:14px/1.5 system-ui,sans-serif;margin:24px}
h2{margin-top:32px;border-bottom:2px solid #333366}
.row{display:flex;flex-wrap:wrap;gap:24px;align-items:flex-end}
figure{margin:0}
figcaption,span{color:#9ca3af;font-size:12px}
.portrait{background-size:contain;background-repeat:no-repeat;image-rendering:pixelated}
.one{display:flex;gap:8px;align-items:flex-end}
.cell{background-size:400% 400%;image-rendering:pixelated}
.walk{animation:walk ${WALK_CYCLE_MS}ms steps(4) infinite}
.mirrored{transform:scaleX(-1)}
@keyframes walk{from{background-position-x:0%}to{background-position-x:${at(4)}}}
table{border-collapse:collapse}
th,td{border:1px solid #333366;padding:8px 16px;text-align:left}
${pictureCss}
</style>
</head>
<body>
<h1>Class art for approval</h1>
<h2>Portrait at ${PORTRAIT_SIZES.join(', ')}px</h2>
<div class="row">
${portraits}
</div>
<h2>Walking</h2>
<table>
${walks}
</table>
<h2>All 16 cells at ${SPRITE_SIZES.join(' and ')}px</h2>
<table>
${cells}
</table>
</body>
</html>
`,
);
console.log(`wrote ${out}`);
