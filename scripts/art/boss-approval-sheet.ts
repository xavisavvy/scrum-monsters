/**
 * Builds the one page on which the new art and every line of boss text are
 * approved (Phase 59 D-20, D-22; 59-UI-SPEC Surface 8).
 *
 *   npx tsx scripts/art/boss-approval-sheet.ts --images <folder> --out <sheet.html>
 *
 * <folder> holds heisenbug.png, meeting-lich.png, test-lab-lair.png and
 * boardroom-lair.png, so candidates can be shown before they are copied into the
 * repo. A missing file is shown as a gap. The two reference pictures come from
 * the repo. The page is self-contained.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOSS_INTRO_TEXT, BOSS_NAMES, BOSS_VICTORY_LINES } from '../../shared/bossCopy';
import type { BossType } from '../../shared/bossTypes';

const PUBLIC_IMAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/public/images');

const NEW_BOSSES: { type: BossType; image: string; lair: string; lairName: string }[] = [
  { type: 'heisenbug', image: 'heisenbug.png', lair: 'test-lab-lair.png', lairName: 'Test lab' },
  { type: 'meeting-lich', image: 'meeting-lich.png', lair: 'boardroom-lair.png', lairName: 'Crypt boardroom' },
];

const LAIR = { width: 1408, height: 768 };
const CROPS = [
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
];
/** What the UI covers, in lair image pixels (59-UI-SPEC Surface 7). */
const ZONES = [
  { label: 'boss card', x: 520, y: 0, w: 370, h: 230, color: '#60a5fa' },
  { label: 'boss', x: 490, y: 170, w: 430, h: 430, color: '#f87171' },
  { label: 'voting panel (desktop)', x: 704, y: 220, w: 704, h: 470, color: '#c084fc' },
  { label: 'player bar', x: 0, y: 670, w: 1408, h: 98, color: '#fbbf24' },
  { label: 'buttons', x: 0, y: 20, w: 230, h: 380, color: '#34d399' },
  { label: 'main clue', x: 240, y: 240, w: 250, h: 380, color: '#ffffff' },
];

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function option(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const value = i === -1 ? undefined : process.argv[i + 1];
  if (!value) {
    console.error('usage: boss-approval-sheet.ts --images <folder> --out <sheet.html>');
    process.exit(1);
  }
  return path.resolve(value);
}

const images = option('images');
const out = option('out');

/** Each picture is embedded once, as a class. */
const pictures = new Map<string, string | null>();
const missing: string[] = [];
function picture(file: string): string | null {
  if (!pictures.has(file)) {
    if (existsSync(file)) {
      pictures.set(file, `pic-${pictures.size}`);
    } else {
      pictures.set(file, null);
      missing.push(file);
    }
  }
  return pictures.get(file)!;
}

const sized = (width: number, height: number) => `width:${width}px;height:${height}px`;

/** A figure drawn on its lair, as the battle screen layers them. */
function onLair(boss: string, lair: string, size: number, opacity: number, caption: string): string {
  const bossClass = picture(boss);
  const lairClass = picture(lair);
  const frame = size + 40;
  return `<figure>
  <div class="stage ${lairClass ?? 'gap'}" style="${sized(frame, frame)};background-size:cover;background-position:center">
    <div class="shade"></div>
    <div class="figure ${bossClass ?? 'gap'}" style="${sized(size, size)};opacity:${opacity}"></div>
  </div>
  <figcaption>${escapeHtml(caption)}</figcaption>
</figure>`;
}

/** The part of a lair a screen shows (object-cover, centred), with the UI zones on it. */
function crop(lair: string, screen: { width: number; height: number }): string {
  const lairClass = picture(lair);
  const cover = Math.max(screen.width / LAIR.width, screen.height / LAIR.height);
  const shown = 320 / Math.max(screen.width, screen.height);
  const scale = cover * shown;
  const left = (screen.width * shown - LAIR.width * scale) / 2;
  const top = (screen.height * shown - LAIR.height * scale) / 2;
  const zones = ZONES.map(
    (z) =>
      `<div class="zone" style="left:${left + z.x * scale}px;top:${top + z.y * scale}px;${sized(z.w * scale, z.h * scale)};border-color:${z.color};color:${z.color}">${escapeHtml(z.label)}</div>`,
  ).join('');
  return `<figure>
  <div class="stage ${lairClass ?? 'gap'}" style="${sized(screen.width * shown, screen.height * shown)};background-size:${LAIR.width * scale}px ${LAIR.height * scale}px;background-position:${left}px ${top}px">
    <div class="shade"></div>${zones}
  </div>
  <figcaption>${screen.width}x${screen.height}</figcaption>
</figure>`;
}

function single(file: string, width: number, height: number, caption: string): string {
  const cls = picture(file);
  return `<figure>
  <div class="stage checker"><div class="${cls ?? 'gap'}" style="${sized(width, height)};background-size:contain;background-repeat:no-repeat;background-position:center"></div></div>
  <figcaption>${escapeHtml(caption)}</figcaption>
</figure>`;
}

const golem = path.join(PUBLIC_IMAGES, 'bosses/technical-debt-golem.png');
const clocktower = path.join(PUBLIC_IMAGES, 'lairs/clocktower-lair.png');

const sections = NEW_BOSSES.map(({ type, image, lair, lairName }) => {
  const name = BOSS_NAMES[type];
  const boss = path.join(images, image);
  const room = path.join(images, lair);
  const sizes = [400, 256, 144];
  return `<section>
<h2>${escapeHtml(name)}</h2>
<h3>On its lair</h3>
<div class="row">${sizes.map((s) => onLair(boss, room, s, 1, `${s}px`)).join('')}</div>
<h3>Phased or faded, at 35%</h3>
<div class="row">${sizes.map((s) => onLair(boss, room, s, 0.35, `${s}px at 35%`)).join('')}</div>
<h3>Beside the style reference</h3>
<div class="row">${single(boss, 360, 360, name)}${single(golem, 360, 360, BOSS_NAMES['tech-debt-golem'])}</div>
<h3>${escapeHtml(lairName)} on each screen</h3>
<div class="row">${CROPS.map((c) => crop(room, c)).join('')}</div>
<h3>Beside the clocktower lair</h3>
<div class="row">${single(room, 528, 288, lairName)}${single(clocktower, 528, 288, 'Clocktower')}</div>
<h3>Intro card</h3>
<div class="card">
  <div class="card-title">${escapeHtml(name)}</div>
  <div class="${picture(boss) ?? 'gap'}" style="${sized(256, 256)};margin:0 auto;background-size:contain;background-repeat:no-repeat;background-position:center"></div>
  <p>${escapeHtml(BOSS_INTRO_TEXT[type] ?? '')}</p>
</div>
</section>`;
}).join('\n');

const lines = (Object.keys(BOSS_VICTORY_LINES) as BossType[])
  .map(
    (type) =>
      `<tr><th>${escapeHtml(BOSS_NAMES[type])}</th><td>${BOSS_VICTORY_LINES[type].map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</td></tr>`,
  )
  .join('\n');

const pictureCss = [...pictures]
  .filter((entry): entry is [string, string] => entry[1] !== null)
  .map(([file, cls]) => `.${cls}{background-image:url(data:image/png;base64,${readFileSync(file).toString('base64')})}`)
  .join('\n');

const notFound = missing.length
  ? `<p class="warn">Not found: ${missing.map((f) => escapeHtml(path.basename(f))).join(', ')}</p>`
  : '';

writeFileSync(
  out,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Boss art and text for approval</title>
<style>
body{background:#14141f;color:#f5f5f5;font:14px/1.5 system-ui,sans-serif;margin:24px}
h2{margin-top:40px;border-bottom:2px solid #333366}
.row{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end}
figure{margin:0}
figcaption{color:#9ca3af}
.stage{position:relative;overflow:hidden;background-repeat:no-repeat}
.shade{position:absolute;inset:0;background:rgba(0,0,0,.2)}
.figure{position:absolute;left:20px;top:20px;background-size:contain;background-repeat:no-repeat;background-position:center}
.checker{background:repeating-conic-gradient(#3a3a4a 0 25%,#55556a 0 50%) 0 0/24px 24px}
.gap{background-color:#4a1d1d;outline:2px dashed #f87171}
.zone{position:absolute;border:1px dashed;box-sizing:border-box;font-size:9px;line-height:1.2;overflow:hidden;text-shadow:0 0 2px #000}
.card{width:448px;background:#16213e;border:2px solid #333366;padding:16px}
.card-title{color:#ffd700;font-size:20px;font-weight:700}
table{border-collapse:collapse}
th,td{border:1px solid #333366;padding:8px 16px;text-align:left;vertical-align:top}
td p{margin:0;color:#4ade80}
.warn{color:#f87171}
${pictureCss}
</style>
</head>
<body>
<h1>Boss art and text for approval</h1>
${notFound}
${sections}
<section>
<h2>Victory lines</h2>
<table>${lines}</table>
</section>
</body>
</html>
`,
);
console.log(`wrote ${out}`);
if (missing.length) console.log(`missing: ${missing.map((f) => path.basename(f)).join(', ')}`);
