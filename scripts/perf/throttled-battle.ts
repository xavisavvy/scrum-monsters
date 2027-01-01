/**
 * Throttled-CPU measurement harness (phase 55.1, plan 04).
 *
 * One Chromium observer page (the host) runs under CDP CPU throttling while N
 * socket.io-client bots walk, jump and fire projectiles in the same lobby and
 * battle. Reports FPS, long tasks and main-thread time per scene.
 *
 * Run: npx tsx scripts/perf/throttled-battle.ts --cpu 4 --out <file.md>
 * Diagnose: add --profile <file.cpuprofile> (CPU profile of the battle window,
 * opens in DevTools > Performance) and/or --snapshot (see --help).
 * Not part of the Playwright suite and not type-checked by `npm run check`.
 */
import { chromium, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const AVATARS = [
  "ranger", "rogue", "bard", "sorcerer", "wizard",
  "warrior", "paladin", "cleric", "oathbreaker", "monk", "artificer",
];
const EMOJIS = ["🗡️", "🏹", "🔥", "❄️"];
const QUALITY_KEY = "scrum-monsters-quality-settings";

interface Args {
  cpu: number;
  players: number;
  quality: string;
  label: string;
  lobbySeconds: number;
  battleSeconds: number;
  out: string;
  baseUrl: string;
  build?: string;
  headed: boolean;
  profile?: string;
  snapshot: boolean;
}

const HELP = `Usage: npx tsx scripts/perf/throttled-battle.ts [flags]
  --cpu <4|6>            CPU throttle rate (default 4)
  --players <n>          number of bot players (default 10)
  --quality <q>          none|auto|low|medium|high (default none = leave localStorage alone)
  --label <text>         label column (default "run")
  --lobby-seconds <n>    lobby scene length (default 15)
  --battle-seconds <n>   battle scene length (default 30)
  --out <path>           markdown file the rows are appended to (default perf-results.md)
  --base-url <url>       server under test (default http://localhost:5000)
  --build <dev|prod>     override build detection
  --headed               show the browser
  --profile <path>       also record a CDP CPU profile (.cpuprofile, 1 ms sampling)
                         over the battle measurement window; implies --snapshot
  --snapshot             print a DOM/rendering snapshot of the battle window, taken
                         in-page: DOM nodes, running animations, canvases, React
                         commits, WebSocket messages, per-component renders and
                         update origins (last 5 s), WebGL console messages
  --help                 this text
Never point --base-url at the production site.`;

function parseArgs(argv: string[]): Args {
  const a: Args = {
    cpu: 4, players: 10, quality: "none", label: "run",
    lobbySeconds: 15, battleSeconds: 30, out: "perf-results.md",
    baseUrl: "http://localhost:5000", headed: false, snapshot: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    switch (k) {
      case "--help": case "-h": console.log(HELP); process.exit(0); break;
      case "--cpu": a.cpu = Number(v()); break;
      case "--players": a.players = Number(v()); break;
      case "--quality": a.quality = v(); break;
      case "--label": a.label = v(); break;
      case "--lobby-seconds": a.lobbySeconds = Number(v()); break;
      case "--battle-seconds": a.battleSeconds = Number(v()); break;
      case "--out": a.out = v(); break;
      case "--base-url": a.baseUrl = v().replace(/\/$/, ""); break;
      case "--build": a.build = v(); break;
      case "--headed": a.headed = true; break;
      case "--profile": a.profile = v(); a.snapshot = true; break;
      case "--snapshot": a.snapshot = true; break;
      default: console.error(`Unknown flag ${k}\n${HELP}`); process.exit(2);
    }
  }
  return a;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let currentStep = "init";
async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  currentStep = name;
  return fn();
}

interface Bot { socket: Socket; name: string; timers: NodeJS.Timeout[]; }

async function connectBot(a: Args, lobbyId: string, idx: number): Promise<Bot> {
  const name = `Bot ${String(idx + 1).padStart(2, "0")}`;
  const socket = io(a.baseUrl, {
    transports: ["websocket", "polling"],
    path: "/socket.io/",
    reconnection: false,
    extraHeaders: { Origin: a.baseUrl },
  });
  await new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${name} connect timeout`)), 20000);
    socket.once("connect", () => { clearTimeout(t); res(); });
    socket.once("connect_error", (e) => { clearTimeout(t); rej(e); });
  });
  const joined = new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${name} lobby_joined timeout`)), 15000);
    socket.once("lobby_joined", () => { clearTimeout(t); res(); });
  });
  socket.emit("join_lobby", { lobbyId, playerName: name });
  await joined;
  socket.emit("select_avatar", { avatarClass: AVATARS[idx % AVATARS.length] });
  await sleep(150);
  socket.emit("change_own_team", { team: "developers" });
  return { socket, name, timers: [] };
}

function startLobbyActivity(bots: Bot[]): () => void {
  const stops: Array<() => void> = [];
  bots.forEach((bot, i) => {
    let cancelled = false;
    (async () => {
      await sleep(i * 120);
      while (!cancelled) {
        const burstStart = Date.now();
        while (!cancelled && Date.now() - burstStart < 1500) {
          const p = (Date.now() - burstStart) / 1500;
          bot.socket.emit("lobby_player_pos", { x: 10 + 80 * p, y: 50 + (i % 5) * 4, direction: "right" });
          await sleep(16);
        }
        await sleep(1000);
      }
    })();
    const jump = setInterval(() => {
      bot.socket.emit("lobby_player_jump", { isJumping: true });
      setTimeout(() => bot.socket.emit("lobby_player_jump", { isJumping: false }), 600);
    }, 3000);
    stops.push(() => { cancelled = true; clearInterval(jump); });
  });
  return () => stops.forEach((s) => s());
}

function startBattleActivity(bots: Bot[]): () => void {
  const timers: NodeJS.Timeout[] = [];
  for (const bot of bots) {
    timers.push(setInterval(() => {
      bot.socket.emit("player_projectile", {
        startX: Math.random() * 100, startY: Math.random() * 100,
        targetX: Math.random() * 100, targetY: Math.random() * 100,
        emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)],
      });
    }, 333));
    timers.push(setInterval(() => bot.socket.emit("attack_boss", { damage: 1 }), 1000));
  }
  return () => timers.forEach(clearInterval);
}

interface Metrics { ScriptDuration: number; RecalcStyleDuration: number; LayoutDuration: number; }
interface SceneResult {
  scene: string; medianFps: number; p5Fps: number; slowFrames: number;
  longTasks: number; scriptMs: number; styleMs: number; layoutMs: number;
}

async function readMetrics(cdp: any): Promise<Metrics> {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const m: Record<string, number> = {};
  for (const x of metrics) m[x.name] = x.value;
  return {
    ScriptDuration: m.ScriptDuration ?? 0,
    RecalcStyleDuration: m.RecalcStyleDuration ?? 0,
    LayoutDuration: m.LayoutDuration ?? 0,
  };
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
}

interface MeasureOpts { profilePath?: string; probes?: boolean; timing?: CdpTiming; }

async function measureScene(
  page: Page, cdp: any, scene: string, cpu: number, seconds: number, opts: MeasureOpts = {},
): Promise<SceneResult> {
  const { profilePath } = opts;
  await page.evaluate(() => {
    (window as any).__perfFrames.length = 0;
    (window as any).__perfLongTasks.count = 0;
  });
  if (opts.probes) await armProbes(page, seconds);
  if (profilePath) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
    await cdp.send("Profiler.start");
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  const before = await readMetrics(cdp);
  const t0 = Date.now();
  await sleep(seconds * 1000);
  const t1 = Date.now();
  const after = await readMetrics(cdp);
  const t2 = Date.now();
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  if (opts.timing) {
    opts.timing.windowWallMs = t2 - t0;
    opts.timing.metricsLagMs = t2 - t1;
  }
  if (profilePath) {
    const t3 = Date.now();
    const { profile } = await cdp.send("Profiler.stop");
    if (opts.timing) opts.timing.stopLagMs = Date.now() - t3;
    await cdp.send("Profiler.disable");
    mkdirSync(dirname(profilePath) || ".", { recursive: true });
    writeFileSync(profilePath, JSON.stringify(profile));
    console.log(`CPU profile (${scene}, ${seconds}s at ${cpu}x) written to ${profilePath}`);
  }
  const { frames, longTasks } = await page.evaluate(() => ({
    frames: (window as any).__perfFrames.slice() as number[],
    longTasks: (window as any).__perfLongTasks.count as number,
  }));

  // FPS per 1 s window from frame timestamps.
  const fps: number[] = [];
  if (frames.length > 1) {
    const t0 = frames[0];
    const buckets = new Map<number, number>();
    for (const t of frames) {
      const w = Math.floor((t - t0) / 1000);
      buckets.set(w, (buckets.get(w) ?? 0) + 1);
    }
    const lastWindow = Math.floor((frames[frames.length - 1] - t0) / 1000);
    for (let w = 0; w < lastWindow; w++) fps.push(buckets.get(w) ?? 0); // drop trailing partial window
  }
  fps.sort((x, y) => x - y);
  let slowFrames = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i] - frames[i - 1] > 50) slowFrames++;

  return {
    scene,
    medianFps: percentile(fps, 0.5),
    p5Fps: percentile(fps, 0.05),
    slowFrames,
    longTasks,
    scriptMs: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000),
    styleMs: Math.round((after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000),
    layoutMs: Math.round((after.LayoutDuration - before.LayoutDuration) * 1000),
  };
}

// Installed before any page script when --snapshot is on. Everything is
// recorded in the page and gated on performance.now(), because under CPU
// throttle the renderer main thread can be so backlogged that CDP calls
// (page.evaluate, Performance.getMetrics) are served tens of seconds late.
//  - counts React commits (a __REACT_DEVTOOLS_GLOBAL_HOOK__ stub; the dev
//    build's react-refresh wraps it instead of replacing it)
//  - during the last ATTRIBUTION window it tallies which components rendered
//    per commit (React DevTools' "fiber performed work" rule) and which were
//    the update origin (rendered while no ancestor component did)
//  - counts WebSocket messages handled
//  - takes the DOM snapshot from a rAF callback at the window end
const ATTRIBUTION_SECONDS = 5;
const PAGE_PROBES = `(() => {
  var w = window;
  var st = w.__perfReact = { commits: 0, attrFrom: Infinity, attrTo: -Infinity, attrCommits: 0, renders: {}, origins: {} };
  function nameOf(f) {
    var t = f.type;
    if (!t || typeof t === "string") return null;
    if (f.tag === 11) t = t.render || t;
    if (f.tag === 14) t = t.type || t;
    return (t && (t.displayName || t.name)) || "Anonymous";
  }
  function isComp(tag) { return tag === 0 || tag === 1 || tag === 11 || tag === 14 || tag === 15; }
  function walk(next, prev, ancestorRendered) {
    var rendered = ancestorRendered;
    if (isComp(next.tag)) {
      rendered = prev === null || (next.flags & 1) === 1;
      if (rendered) {
        var n = nameOf(next);
        if (n) {
          st.renders[n] = (st.renders[n] || 0) + 1;
          if (!ancestorRendered) st.origins[n] = (st.origins[n] || 0) + 1;
        }
      }
    }
    if (prev !== null && next.child === prev.child) return;
    var c = next.child;
    while (c) { walk(c, c.alternate || null, rendered); c = c.sibling; }
  }
  var nextId = 1;
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map(),
    supportsFiber: true,
    isDisabled: false,
    inject: function (r) { var id = nextId++; this.renderers.set(id, r); return id; },
    checkDCE: function () {},
    onScheduleFiberRoot: function () {},
    onCommitFiberUnmount: function () {},
    onPostCommitFiberRoot: function () {},
    onCommitFiberRoot: function (id, root) {
      st.commits++;
      var now = performance.now();
      if (now < st.attrFrom || now > st.attrTo) return;
      st.attrCommits++;
      try {
        var cur = root.current;
        var alt = cur.alternate;
        if (!alt) { walk(cur, null, false); return; }
        if (alt.child === cur.child) return;
        var c = cur.child;
        while (c) { walk(c, c.alternate || null, false); c = c.sibling; }
      } catch (e) {}
    },
  };

  var ws = w.__perfWs = { messages: 0 };
  var NativeWS = w.WebSocket;
  function CountingWS(url, protocols) {
    var s = protocols === undefined ? new NativeWS(url) : new NativeWS(url, protocols);
    s.addEventListener("message", function () { ws.messages++; });
    return s;
  }
  CountingWS.prototype = NativeWS.prototype;
  ["CONNECTING", "OPEN", "CLOSING", "CLOSED"].forEach(function (k) { CountingWS[k] = NativeWS[k]; });
  w.WebSocket = CountingWS;

  var snap = w.__perfSnap = { at: Infinity, taken: null };
  function takeSnapshot() {
    var anims = document.getAnimations();
    var byName = {}, byTarget = {};
    for (var i = 0; i < anims.length; i++) {
      var a = anims[i];
      var n = a.animationName || a.transitionProperty || (a.constructor && a.constructor.name) || "anim";
      byName[n] = (byName[n] || 0) + 1;
      var t = a.effect && a.effect.target;
      var cls = t ? (t.className && t.className.baseVal !== undefined ? t.className.baseVal : t.className) : "";
      var key = t ? (t.tagName.toLowerCase() + (cls ? "." + String(cls).trim().split(/\\s+/).slice(0, 3).join(".") : "")) : "?";
      byTarget[key] = (byTarget[key] || 0) + 1;
    }
    function top(o) { return Object.entries(o).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 12); }
    return {
      t: performance.now(),
      domNodes: document.getElementsByTagName("*").length,
      animations: anims.length,
      animationsByName: top(byName),
      animationTargets: top(byTarget),
      canvases: Array.prototype.map.call(document.getElementsByTagName("canvas"), function (c) {
        return { w: c.width, h: c.height, inDom: document.body.contains(c), cls: String(c.className || "") };
      }),
      commits: st.commits,
      wsMessages: ws.messages,
    };
  }
  function tick() {
    if (!snap.taken && performance.now() >= snap.at) {
      try { snap.taken = takeSnapshot(); } catch (e) { snap.taken = { error: String(e) }; }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();`;

/** Arms the in-page probes for a window of `seconds` starting now (call before throttling). */
async function armProbes(page: Page, seconds: number): Promise<void> {
  await page.evaluate(`(() => {
    var now = performance.now(), end = now + ${seconds * 1000};
    var r = window.__perfReact;
    r.commits = 0; r.attrCommits = 0; r.renders = {}; r.origins = {};
    r.attrFrom = end - ${ATTRIBUTION_SECONDS * 1000}; r.attrTo = end;
    window.__perfWs.messages = 0;
    window.__perfSnap.at = end; window.__perfSnap.taken = null;
    window.__perfSnap.start = now;
  })()`);
}

interface Snapshot {
  windowMs: number;
  domNodes: number;
  animations: number;
  animationsByName: Array<[string, number]>;
  animationTargets: Array<[string, number]>;
  canvases: Array<{ w: number; h: number; inDom: boolean; cls: string }>;
  commits: number;
  wsMessages: number;
  attrCommits: number;
  renders: Array<[string, number]>;
  origins: Array<[string, number]>;
  error?: string;
}

async function readProbes(page: Page): Promise<Snapshot | undefined> {
  return await page.evaluate(`(() => {
    var s = window.__perfSnap, r = window.__perfReact;
    if (!s || !s.taken) return undefined;
    function top(o, n) { return Object.entries(o).sort(function (x, y) { return y[1] - x[1]; }).slice(0, n); }
    var t = s.taken;
    return Object.assign({}, t, {
      windowMs: t.t - s.start,
      attrCommits: r.attrCommits,
      renders: top(r.renders, 60),
      origins: top(r.origins, 15),
    });
  })()`) as Snapshot | undefined;
}

interface CdpTiming { windowWallMs: number; metricsLagMs: number; stopLagMs: number; }

function printSnapshot(s: Snapshot | undefined, timing: CdpTiming | undefined, consoleHits: string[]): void {
  const lines = ["", "## Battle DOM/rendering snapshot (taken in-page at the end of the battle window)"];
  if (!s) lines.push("- snapshot not taken (no rAF reached the window end)");
  else if (s.error) lines.push(`- snapshot failed: ${s.error}`);
  else {
    const sec = s.windowMs / 1000;
    lines.push(
      `- in-page window: ${sec.toFixed(1)} s`,
      `- DOM nodes: ${s.domNodes}`,
      `- running animations (document.getAnimations): ${s.animations}`,
      `  by name: ${s.animationsByName.map(([n, c]) => `${n}=${c}`).join(", ") || "none"}`,
      `  by target: ${s.animationTargets.map(([n, c]) => `${n}=${c}`).join(", ") || "none"}`,
      `- canvases: ${s.canvases.length}${s.canvases.length ? " (" + s.canvases.map((c) => `${c.w}x${c.h}${c.inDom ? "" : " detached"}${c.cls ? " ." + c.cls : ""}`).join("; ") + ")" : ""}`,
      `- React commits: ${s.commits} (${(s.commits / sec).toFixed(1)}/s)`,
      `- WebSocket messages handled: ${s.wsMessages} (${(s.wsMessages / sec).toFixed(1)}/s)`,
      `- last ${ATTRIBUTION_SECONDS}s: ${s.attrCommits} commits; update origins: ${s.origins.map(([n, c]) => `${n}=${c}`).join(", ") || "none"}`,
      `  component renders: ${s.renders.map(([n, c]) => `${n}=${c}`).join(", ") || "none"}`,
    );
  }
  if (timing) {
    lines.push(`- CDP: window ${(timing.windowWallMs / 1000).toFixed(1)} s wall; Performance.getMetrics answered ${(timing.metricsLagMs / 1000).toFixed(1)} s late; Profiler.stop took ${(timing.stopLagMs / 1000).toFixed(1)} s (main-thread backlog)`);
  }
  lines.push(`- WebGL/context console messages: ${consoleHits.length ? "" : "none"}`, ...consoleHits.map((m) => `  ${m}`));
  console.log(lines.join("\n"));
}

async function detectBuild(a: Args): Promise<string> {
  if (a.build) return a.build;
  try {
    const html = await (await fetch(`${a.baseUrl}/`)).text();
    if (html.includes("/@vite/client")) return "dev";
    if (/\/assets\/[^"']+\.js/.test(html)) return "prod";
  } catch { /* fall through */ }
  return "unknown";
}

const HEADER = `| label | build | cpu | quality | players | scene | median fps | p5 fps | frames >50ms | long tasks | script ms | style ms | layout ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
`;
const HOW = `## How measured

\`scripts/perf/throttled-battle.ts\`: one headless Chromium observer page (the host) with CDP \`Emulation.setCPUThrottlingRate\` applied only during each measured scene, plus N socket.io-client bots in the same lobby. Lobby scene: bots walk in 1.5 s bursts and jump every 3 s. Battle scene: each bot fires 3 projectiles/s and one boss attack/s. FPS comes from requestAnimationFrame timestamps in 1 s windows (median and 5th percentile); frames >50 ms are rAF gaps over 50 ms; long tasks come from a PerformanceObserver; script/style/layout are CDP Performance.getMetrics deltas (CPU time as measured under the throttle).

`;

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const build = await step("detect build", () => detectBuild(a));
  const browser = await step("launch chromium", () => chromium.launch({ headless: !a.headed }));
  const bots: Bot[] = [];
  let debugPage: Page | undefined;
  let stopActivity: () => void = () => {};
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    debugPage = page;
    await page.addInitScript(() => {
      window.localStorage.setItem("scrum-monsters-tutorial", JSON.stringify({
        state: { completedTutorials: { "walkthrough:lobby": true, "walkthrough:avatar_selection": true, "walkthrough:battle": true }, completedHints: {}, version: 1 },
        version: 1,
      }));
    });
    if (a.quality !== "none") {
      await page.addInitScript(([key, q]) => {
        window.localStorage.setItem(key, JSON.stringify({ choice: q, animationsOverride: null }));
      }, [QUALITY_KEY, a.quality]);
    }
    const consoleHits: string[] = [];
    if (a.snapshot) {
      await page.addInitScript(PAGE_PROBES);
      page.on("console", (m) => {
        const t = m.text();
        if (/webgl|context lost|context not restored|WebGLRenderer/i.test(t)) {
          consoleHits.push(`[${currentStep}] ${m.type()}: ${t.slice(0, 200)}`);
        }
      });
    }
    // String script on purpose: tsx/esbuild injects a `__name` helper into
    // serialized functions, which does not exist in the page.
    await page.addInitScript(`(() => {
      var w = window;
      w.__perfFrames = [];
      w.__perfLongTasks = { count: 0 };
      function tick(t) { w.__perfFrames.push(t); requestAnimationFrame(tick); }
      requestAnimationFrame(tick);
      try {
        new PerformanceObserver(function (list) { w.__perfLongTasks.count += list.getEntries().length; })
          .observe({ type: "longtask", buffered: true });
      } catch (e) {}
    })();`);

    await step("host: create lobby", async () => {
      await page.goto(`${a.baseUrl}/play`);
      await page.getByRole("button", { name: "Create Battle Lobby" }).click();
      await page.locator('input[name="hostName"]').fill("Perf Host");
      await page.locator('input[name="lobbyName"]').fill("Perf Lobby");
      await page.getByRole("button", { name: /create battle lobby/i }).click();
      await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });
    });
    const lobbyId = page.url().match(/\/game\/([A-Z0-9]{6})/)![1];

    await step("host: confirm avatar + team", async () => {
      await page.getByRole("button", { name: /confirm avatar/i }).click();
      const dev = page.getByRole("button", { name: /^Developers/ });
      await dev.waitFor({ timeout: 15000 });
      await dev.click();
    });

    await step("bots: connect and join", async () => {
      for (let i = 0; i < a.players; i++) bots.push(await connectBot(a, lobbyId, i));
      await sleep(1500);
    });

    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const results: SceneResult[] = [];
    let snapshot: Snapshot | undefined;
    const timing: CdpTiming = { windowWallMs: 0, metricsLagMs: 0, stopLagMs: 0 };

    results.push(await step("measure lobby scene", async () => {
      stopActivity = startLobbyActivity(bots);
      await sleep(1000);
      const r = await measureScene(page, cdp, "lobby", a.cpu, a.lobbySeconds);
      stopActivity();
      return r;
    }));

    await step("host: add ticket and begin battle", async () => {
      await page.getByPlaceholder(/add tickets/i).fill("PERF-1");
      await page.getByRole("button", { name: /^Add$/ }).click();
      await page.getByRole("button", { name: /begin battle/i }).click();
      await page.getByRole("heading", { name: /submit your estimate/i }).waitFor({ timeout: 30000 });
    });

    results.push(await step("measure battle scene", async () => {
      stopActivity = startBattleActivity(bots);
      await sleep(1000);
      const r = await measureScene(page, cdp, "battle", a.cpu, a.battleSeconds, {
        profilePath: a.profile, probes: a.snapshot, timing: a.snapshot ? timing : undefined,
      });
      stopActivity();
      if (a.snapshot) snapshot = await readProbes(page);
      return r;
    }));

    await step("write results", async () => {
      mkdirSync(dirname(a.out) || ".", { recursive: true });
      if (!existsSync(a.out)) writeFileSync(a.out, `# Performance measurements\n\n${HOW}${HEADER}`);
      const rows = results.map((r) =>
        `| ${a.label} | ${build} | ${a.cpu}x | ${a.quality} | ${a.players} | ${r.scene} | ${r.medianFps} | ${r.p5Fps} | ${r.slowFrames} | ${r.longTasks} | ${r.scriptMs} | ${r.styleMs} | ${r.layoutMs} |`
      );
      appendFileSync(a.out, rows.join("\n") + "\n");
      console.log(HEADER + rows.join("\n"));
      if (a.snapshot) printSnapshot(snapshot, timing, consoleHits);
    });
  } catch (err) {
    if (process.env.PERF_DEBUG_SHOT && debugPage) {
      await debugPage.screenshot({ path: process.env.PERF_DEBUG_SHOT }).catch(() => {});
    }
    console.error(`Run failed at step: ${currentStep}\n${(err as Error).stack ?? err}`);
    process.exitCode = 1;
  } finally {
    stopActivity();
    for (const b of bots) b.socket.disconnect();
    await browser.close().catch(() => {});
  }
  process.exit(process.exitCode ?? 0);
}

main();
