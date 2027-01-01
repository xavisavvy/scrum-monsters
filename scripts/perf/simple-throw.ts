/**
 * Throttled-CPU throwing measurement (phase 58, plan 15).
 *
 * One Chromium observer page (the host, 375x812) stays on an open Simple table
 * under CDP CPU throttling. socket.io-client bots fill the other seats and have
 * all voted. Four windows are measured: idle, throwing, idle, throwing.
 *
 * Run: npx tsx scripts/perf/simple-throw.ts --players 12 --quality high --out <file.md>
 * See scripts/perf/README.md. Not part of the Playwright suite and not
 * type-checked by `npm run check`.
 */
import { chromium, type CDPSession, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { closeSync, fstatSync, mkdirSync, openSync, writeFileSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { startRound, startSimpleTable } from "../../e2e/helpers/simple-table";
import { THROWABLE_IDS } from "../../shared/throwableTypes";

const CLASSES = [
  "ranger", "rogue", "bard", "sorcerer", "wizard",
  "warrior", "paladin", "cleric", "oathbreaker", "monk", "artificer",
];
const QUALITY_KEY = "scrum-monsters-quality-settings";
/** Everyone the phone's table has a seat for. The rest are behind "+N", with no hero to throw at. */
const MAX_PLAYERS = 16;
const THROW_EVERY_MS = 2000;
/** Splats live 4 s, so this is enough for a throwing window to start in steady state. */
const WARMUP_MS = 6000;
const SETTLE_MIN_MS = 5000;
const SETTLE_MAX_MS = 15000;
/** The bar: throwing's slowest-5% fps is at least this share of idle's. */
const BAR = 0.9;

const HELP = `Usage: npx tsx scripts/perf/simple-throw.ts [flags]
  --players <n>            seats at the table, host included (2 to ${MAX_PLAYERS}, default 12)
  --throwers <n>           how many of the other players throw (default all)
  --quality <high|low>     quality level, always with Full animations (default high)
  --cpu <n>                CPU throttle rate (default 4)
  --window-seconds <n>     length of each of the four windows (default 12)
  --label <text>           label column (default "run")
  --out <path>             markdown file the row is appended to (default perf-results.md)
  --base-url <url>         local server under test (default http://localhost:5013)
  --slow-throwing-ms <n>   self-test: block the page this long per frame in the
                           throwing windows only; the run must then miss the bar
  --screenshot <path>      save a picture of the table just before throwing 1 is measured
  --profile <prefix>       write CPU profiles of idle 1 and throwing 1 to
                           <prefix>-idle.cpuprofile and <prefix>-throwing.cpuprofile,
                           and print where the main thread's time went
  --help                   this text`;

interface Args {
  players: number;
  quality: "high" | "low";
  cpu: number;
  windowSeconds: number;
  label: string;
  out: string;
  baseUrl: string;
  slowMs: number;
  throwers?: number;
  screenshot?: string;
  profile?: string;
}

function parseArgs(argv: string[]): Args {
  const a: Args = {
    players: 12, quality: "high", cpu: 4, windowSeconds: 12, label: "run",
    out: "perf-results.md", baseUrl: "http://localhost:5013", slowMs: 0,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    switch (k) {
      case "--help": case "-h": console.log(HELP); process.exit(0); break;
      case "--players": a.players = Number(v()); break;
      case "--throwers": a.throwers = Number(v()); break;
      case "--quality": a.quality = v() as Args["quality"]; break;
      case "--cpu": a.cpu = Number(v()); break;
      case "--window-seconds": a.windowSeconds = Math.round(Number(v())); break;
      case "--label": a.label = v(); break;
      case "--out": a.out = v(); break;
      case "--base-url": a.baseUrl = v().replace(/\/$/, ""); break;
      case "--slow-throwing-ms": a.slowMs = Number(v()); break;
      case "--screenshot": a.screenshot = v(); break;
      case "--profile": a.profile = v(); break;
      default: console.error(`Unknown flag ${k}\n${HELP}`); process.exit(2);
    }
  }
  if (a.quality !== "high" && a.quality !== "low") {
    console.error(`--quality must be high or low\n${HELP}`);
    process.exit(2);
  }
  if (!Number.isInteger(a.players) || a.players < 2 || a.players > MAX_PLAYERS) {
    console.error(
      `--players must be 2 to ${MAX_PLAYERS}: the phone's table has ${MAX_PLAYERS} seats, and everyone else is behind "+N".`,
    );
    process.exit(2);
  }
  // T-58-35: this generates load, so it only ever talks to this machine.
  const host = new URL(a.baseUrl).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    console.error(`Refusing ${a.baseUrl}: only localhost or 127.0.0.1 may be measured.`);
    process.exit(2);
  }
  return a;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Returns the bundle path, or throws when the server isn't serving a production build. */
async function productionBundle(baseUrl: string): Promise<string> {
  const html = await (await fetch(`${baseUrl}/play`)).text();
  const asset = /\/assets\/[^"']+\.js/.exec(html)?.[0];
  if (html.includes("/@vite/client") || !asset) {
    throw new Error("The server is not serving the production bundle (run `npm run build` and start dist/index.js).");
  }
  return asset;
}

interface Bot {
  socket: Socket;
  id: string;
  errors: string[];
}

/** Joins as a developer or QA voter and becomes Expert, so class moves can happen. */
async function connectBot(baseUrl: string, lobbyId: string, idx: number): Promise<Bot> {
  const name = `Bot ${String(idx + 1).padStart(2, "0")}`;
  const team = idx % 2 === 0 ? "qa" : "developers";
  const socket = io(baseUrl, { transports: ["websocket"], forceNew: true, reconnection: false });
  const bot: Bot = { socket, id: "", errors: [] };
  socket.on("game_error", (e: unknown) => bot.errors.push(`${name}: ${JSON.stringify(e)}`));
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${name}: timed out joining`)), 30000);
    socket.once("connect_error", (e) => reject(new Error(`${name}: ${e.message}`)));
    socket.once("connect", () => socket.emit("join_lobby", { lobbyId, playerName: name }));
    socket.once("lobby_joined", (payload: { player: { id: string } }) => {
      clearTimeout(timer);
      bot.id = payload.player.id;
      socket.emit("select_avatar", { avatarClass: CLASSES[idx % CLASSES.length] });
      socket.emit("change_own_team", { team });
      socket.emit("dev_grant_class_xp", { tier: "Expert" });
      resolve();
    });
  });
  return bot;
}

/** Every bot throws once per THROW_EVERY_MS, spread evenly, at a random voted player. */
function startThrowing(bots: Bot[], playerIds: string[]): () => void {
  const timers: NodeJS.Timeout[] = [];
  bots.forEach((bot, i) => {
    const targets = playerIds.filter((id) => id !== bot.id);
    const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
    const fire = () =>
      bot.socket.emit("throw_item", { targetId: pick(targets), throwableId: pick(THROWABLE_IDS) });
    timers.push(
      setTimeout(() => {
        fire();
        timers.push(setInterval(fire, THROW_EVERY_MS));
      }, (i * THROW_EVERY_MS) / bots.length),
    );
  });
  return () => timers.forEach(clearTimeout); // clears intervals too
}

// A string on purpose: tsx/esbuild adds a helper to serialized functions that
// the page doesn't have. Everything is timed in the page, because CDP calls
// answer late when the main thread is throttled.
const RECORDER = `(() => {
  var w = window;
  var KINDS = ["throw-item", "throw-splat", "throw-mark", "throw-move"];
  function count() {
    var out = {};
    KINDS.forEach(function (k) { out[k] = document.querySelectorAll('[data-testid="' + k + '"]').length; });
    return out;
  }
  var win = null;
  var perf = w.__perf = {
    count: count,
    result: null,
    arm: function (seconds, slowMs) {
      var start = performance.now();
      perf.result = null;
      win = { start: start, end: start + seconds * 1000, slowMs: slowMs, frames: [], longTasks: 0,
              atStart: count(), max: count(), splatIds: {} };
    },
  };
  function tick(t) {
    if (win) {
      if (t >= win.end) {
        perf.result = { start: win.start, frames: win.frames, longTasks: win.longTasks, atStart: win.atStart,
                        atEnd: count(), max: win.max, splats: Object.keys(win.splatIds).length };
        win = null;
      } else if (t >= win.start) {
        win.frames.push(t);
        if (win.slowMs) { var until = performance.now() + win.slowMs; while (performance.now() < until) {} }
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  setInterval(function () {
    if (!win) return;
    var now = count();
    KINDS.forEach(function (k) { if (now[k] > win.max[k]) win.max[k] = now[k]; });
    document.querySelectorAll('[data-testid="throw-splat"]').forEach(function (el) {
      win.splatIds[el.getAttribute("data-throw-id")] = 1;
    });
  }, 100);
  new PerformanceObserver(function (list) {
    if (!win) return;
    list.getEntries().forEach(function (e) { if (e.startTime >= win.start && e.startTime < win.end) win.longTasks++; });
  }).observe({ type: "longtask" });
})();`;

type Counts = Record<string, number>;

interface Window_ {
  name: string;
  /** Frames painted in each whole second of the window. */
  fps: number[];
  slowFrames: number;
  longTasks: number;
  atStart: Counts;
  atEnd: Counts;
  max: Counts;
  splats: number;
}

/** Nearest rank, rounded down: the same definition as throttled-battle.ts. */
function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.floor(p * (sorted.length - 1))] ?? 0;
}
const median = (v: number[]) => percentile(v, 0.5);
const slowest5 = (v: number[]) => percentile(v, 0.05);

async function measureWindow(page: Page, name: string, seconds: number, slowMs: number): Promise<Window_> {
  await page.evaluate(`window.__perf.arm(${seconds}, ${slowMs})`);
  await sleep(seconds * 1000);
  await page.waitForFunction("window.__perf.result !== null", undefined, { timeout: 60000, polling: 250 });
  const r = await page.evaluate<{
    start: number; frames: number[]; longTasks: number; atStart: Counts; atEnd: Counts; max: Counts; splats: number;
  }>("window.__perf.result");
  const fps = new Array<number>(seconds).fill(0);
  for (const t of r.frames) fps[Math.min(seconds - 1, Math.floor((t - r.start) / 1000))]++;
  let slowFrames = 0;
  for (let i = 1; i < r.frames.length; i++) if (r.frames[i] - r.frames[i - 1] > 50) slowFrames++;
  return { name, fps, slowFrames, longTasks: r.longTasks, atStart: r.atStart, atEnd: r.atEnd, max: r.max, splats: r.splats };
}

const total = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0);
const show = (c: Counts) =>
  `items ${c["throw-item"]}, splats ${c["throw-splat"]}, marks ${c["throw-mark"]}, moves ${c["throw-move"]}`;

/** Records a CPU profile and main-thread times around one window. */
async function profiled<T>(cdp: CDPSession, path: string, run: () => Promise<T>): Promise<T> {
  const metrics = async () =>
    Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  await cdp.send("Performance.enable");
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
  const before = await metrics();
  await cdp.send("Profiler.start");
  const result = await run();
  const after = await metrics();
  const { profile } = await cdp.send("Profiler.stop");
  writeFileSync(path, JSON.stringify(profile));
  const spent = (k: string) => (after[k] - before[k]).toFixed(1);
  console.log(
    `  main thread, seconds over ${spent("Timestamp")} s: tasks ${spent("TaskDuration")}, script ${spent("ScriptDuration")}, ` +
    `style ${spent("RecalcStyleDuration")}, layout ${spent("LayoutDuration")}`,
  );

  const self = new Map<number, number>();
  profile.samples?.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas?.[i] ?? 0)));
  const byFunction = new Map<string, number>();
  let all = 0;
  for (const node of profile.nodes) {
    const { functionName, url, lineNumber } = node.callFrame;
    const key = `${functionName || "(anonymous)"}${url ? ` ${url.split("/").pop()}:${lineNumber + 1}` : ""}`;
    const us = self.get(node.id) ?? 0;
    all += us;
    byFunction.set(key, (byFunction.get(key) ?? 0) + us);
  }
  const top = [...byFunction].sort((x, y) => y[1] - x[1]).slice(0, 25);
  console.log(`  CPU profile ${path}, self time:`);
  for (const [key, us] of top) console.log(`    ${((us / all) * 100).toFixed(1).padStart(5)}%  ${key}`);
  return result;
}

/** Waits at least SETTLE_MIN_MS and until nothing thrown is left on the page. */
async function settle(page: Page): Promise<void> {
  const started = Date.now();
  await sleep(SETTLE_MIN_MS);
  for (;;) {
    const left = await page.evaluate<Counts>("window.__perf.count()");
    const waited = Date.now() - started;
    if (total(left) === 0) {
      console.log(`  waited ${(waited / 1000).toFixed(1)} s; page now has ${show(left)}`);
      return;
    }
    if (waited > SETTLE_MAX_MS) throw new Error(`Still on the page after ${SETTLE_MAX_MS / 1000} s: ${show(left)}`);
    await sleep(500);
  }
}

const HEADER = `| label | players | quality | cpu | window s | idle median | idle p5 | throwing median | throwing p5 | noise | ratio | verdict | max items | max splats | max marks | max moves | splats landed | frames >50ms idle/throw | long tasks idle/throw |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
`;

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const bundle = await productionBundle(a.baseUrl);
  console.log(`Page comes from the production bundle: ${bundle}`);
  if (a.slowMs) console.log(`SELF-TEST: blocking ${a.slowMs} ms per frame in the throwing windows.`);

  const browser = await chromium.launch();
  const bots: Bot[] = [];
  let stopThrowing = () => {};
  try {
    const context = await browser.newContext({ baseURL: a.baseUrl, viewport: { width: 375, height: 812 } });
    context.setDefaultTimeout(60000);
    await context.addInitScript(
      ([key, choice]) => window.localStorage.setItem(key, JSON.stringify({ choice, animationsOverride: "full" })),
      [QUALITY_KEY, a.quality],
    );
    await context.addInitScript(RECORDER);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: a.cpu });

    // Auto-reveal is off by default, so the round stays open.
    const { lobbyId } = await startSimpleTable(page, { hostName: "Perf Host", lobbyName: "Throw Perf" });
    for (let i = 0; i < a.players - 1; i++) bots.push(await connectBot(a.baseUrl, lobbyId, i));
    await sleep(2000);
    await startRound(page);
    bots.forEach((b) => b.socket.emit("submit_score", { score: 5 }));
    await page.getByRole("group", { name: "Your cards" }).locator('[data-option="5"]').click();
    await page.getByRole("button", { name: "Cast Vote" }).click();
    await page.getByTestId("voted-line").waitFor();
    // Everyone must have voted, or throws at them are ignored.
    await page.waitForFunction(
      `document.querySelectorAll('[data-testid="seat-card-slot"] [data-state="hidden"]').length === ${a.players}`,
    );
    await sleep(3000);

    const seats = await page.evaluate<{ ids: string[]; inView: number }>(`(() => {
      var seats = Array.from(document.querySelectorAll('[data-testid="phone-seat"]'));
      var inView = seats.map(function (s) { return s.querySelector('[data-testid="seat-avatar-box"]'); }).filter(function (s) {
        var r = s.getBoundingClientRect();
        return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      }).length;
      return { ids: seats.map(function (s) { return s.getAttribute('data-player-id'); }), inView: inView };
    })()`);
    const playerIds = [...new Set(seats.ids)];
    if (playerIds.length !== a.players) throw new Error(`Expected ${a.players} seats, found ${playerIds.length}`);
    console.log(`Seats: ${playerIds.length}, ${seats.inView} at least partly inside the 375x812 viewport`);

    const windows: Window_[] = [];
    for (const name of ["idle 1", "throwing 1", "idle 2", "throwing 2"]) {
      const throwing = name.startsWith("throwing");
      console.log(`${name}:`);
      if (throwing) {
        stopThrowing = startThrowing(bots.slice(0, a.throwers ?? bots.length), playerIds);
        await sleep(WARMUP_MS);
        if (a.screenshot && name === "throwing 1") await page.screenshot({ path: a.screenshot });
      } else if (!windows.length) {
        await settle(page);
      }
      const measure = () => measureWindow(page, name, a.windowSeconds, throwing ? a.slowMs : 0);
      const w = a.profile && name.endsWith(" 1")
        ? await profiled(cdp, `${a.profile}-${name.split(" ")[0]}.cpuprofile`, measure)
        : await measure();
      windows.push(w);
      console.log(
        `  fps per second ${w.fps.join(" ")} | median ${median(w.fps)}, p5 ${slowest5(w.fps)}, >50ms ${w.slowFrames}, long tasks ${w.longTasks}\n` +
        `  start: ${show(w.atStart)}\n  end: ${show(w.atEnd)}\n  max: ${show(w.max)}; splats landed ${w.splats}`,
      );
      if (throwing) {
        stopThrowing();
        await settle(page);
      } else if (total(w.atStart) || total(w.atEnd) || total(w.max)) {
        throw new Error(`${name} was not idle`);
      }
    }

    const errors = bots.flatMap((b) => b.errors);
    if (errors.length) throw new Error(`Server refused a bot:\n${errors.slice(0, 5).join("\n")}`);
    const offline = bots.filter((b) => !b.socket.connected).length;
    if (offline) throw new Error(`${offline} bots disconnected during the run`);
    if (!(await page.getByTestId("simple-screen").isVisible())) throw new Error("The Simple table is gone");

    const [i1, t1, i2, t2] = windows;
    const idle = [...i1.fps, ...i2.fps];
    const busy = [...t1.fps, ...t2.fps];
    const maxOf = (k: string) => Math.max(t1.max[k], t2.max[k]);
    if (maxOf("throw-item") === 0) throw new Error("No item was ever seen in flight");

    const noise = Math.abs(slowest5(i2.fps) - slowest5(i1.fps)) / slowest5(i1.fps);
    const ratio = slowest5(busy) / slowest5(idle);
    const verdict = noise > 0.1 ? "NOISY, rerun" : ratio >= BAR ? "MET" : "MISSED";
    const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
    console.log(
      `\nNoise (idle 2 against idle 1, slowest-5% fps): ${pct(noise)}\n` +
      `Throwing / idle slowest-5% fps: ${pct(ratio)} (bar ${pct(BAR)}) -> ${verdict}\n` +
      `Most items in flight: ${maxOf("throw-item")}`,
    );
    const row =
      `| ${a.label} | ${a.players} | ${a.quality} | ${a.cpu}x | ${a.windowSeconds} | ${median(idle)} | ${slowest5(idle)} | ${median(busy)} | ${slowest5(busy)} | ${pct(noise)} | ${pct(ratio)} | ${verdict} | ${maxOf("throw-item")} | ${maxOf("throw-splat")} | ${maxOf("throw-mark")} | ${maxOf("throw-move")} | ${t1.splats + t2.splats} | ${i1.slowFrames + i2.slowFrames}/${t1.slowFrames + t2.slowFrames} | ${i1.longTasks + i2.longTasks}/${t1.longTasks + t2.longTasks} |`;
    mkdirSync(dirname(a.out) || ".", { recursive: true });
    // One open file for the check and the write, so nothing can change in between.
    const out = openSync(a.out, "a");
    try {
      if (fstatSync(out).size === 0) writeSync(out, `# Throwing measurements\n\n${HEADER}`);
      writeSync(out, row + "\n");
    } finally {
      closeSync(out);
    }
    console.log(HEADER + row);
  } finally {
    stopThrowing();
    bots.forEach((b) => b.socket.disconnect());
    await browser.close().catch(() => {});
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`Run failed: ${(err as Error).stack ?? err}`);
    process.exit(1);
  },
);
