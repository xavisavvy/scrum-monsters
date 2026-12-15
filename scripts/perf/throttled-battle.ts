/**
 * Throttled-CPU measurement harness (phase 55.1, plan 04).
 *
 * One Chromium observer page (the host) runs under CDP CPU throttling while N
 * socket.io-client bots walk, jump and fire projectiles in the same lobby and
 * battle. Reports FPS, long tasks and main-thread time per scene.
 *
 * Run: npx tsx scripts/perf/throttled-battle.ts --cpu 4 --out <file.md>
 * Not part of the Playwright suite and not type-checked by `npm run check`.
 */
import { chromium, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const AVATARS = [
  "ranger", "rogue", "bard", "sorcerer", "wizard",
  "warrior", "paladin", "cleric", "oathbreaker", "monk",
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
  --help                 this text
Never point --base-url at the production site.`;

function parseArgs(argv: string[]): Args {
  const a: Args = {
    cpu: 4, players: 10, quality: "none", label: "run",
    lobbySeconds: 15, battleSeconds: 30, out: "perf-results.md",
    baseUrl: "http://localhost:5000", headed: false,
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

async function measureScene(page: Page, cdp: any, scene: string, cpu: number, seconds: number): Promise<SceneResult> {
  await page.evaluate(() => {
    (window as any).__perfFrames.length = 0;
    (window as any).__perfLongTasks.count = 0;
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  const before = await readMetrics(cdp);
  await sleep(seconds * 1000);
  const after = await readMetrics(cdp);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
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
      const r = await measureScene(page, cdp, "battle", a.cpu, a.battleSeconds);
      stopActivity();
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
