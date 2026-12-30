/* global getComputedStyle, NodeFilter, ParentNode */
import { expect, type Browser, type Page } from "@playwright/test";
import type { EstimationSettings, JiraTicket } from "../../shared/gameEvents";
import { isGameSocket } from "./game-socket";
import { checkLayout, PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "./layout-checks";
import { confirmAvatar } from "./lobby-flow";
import { openPhonePage, resizePhone, type PhoneOptions, type PhonePage } from "./phone";
import { emitFrom, shoot } from "./phone-battle";
import {
  addBots, botSpecs, disconnectAll, startRound, startSimpleTable, type Bot, type BotTeam,
} from "./simple-table";

/**
 * Opening and measuring the phone's Simple screen (67-UI-SPEC "Checks to run on
 * the build"), for e2e/phone-wide/simple*.spec.ts. simple.spec.ts proves the
 * seat checks against planted faults.
 */

const BASE = () => process.env.BASE_URL || "http://localhost:5000";
export const UPRIGHT = PHONE_SIZES[0];
export const SIDEWAYS = PHONE_SIZES[1];
/** Every size of the UI-SPEC. */
export const SIMPLE_SIZES: readonly PhoneSize[] = [
  ...PHONE_SIZES,
  ...SHORT_SIZES,
  { name: "360x640", width: 360, height: 640, notch: "none" },
  { name: "640x360", width: 640, height: 360, notch: "none" },
];

// --- opening ---

export interface Wire {
  /** What the page sent, in order. */
  sent: { event: string; data: unknown }[];
  /** Hands the page an event as if the server had sent it. Game events also need `seq`, as nextSeq() gives it. */
  inject: (event: string, data: unknown) => void;
  nextSeq: () => number;
  /** Keeps back what the server sends, so a short state stays on screen. */
  hold: () => void;
  release: () => void;
  /** Cuts the connection. */
  cut: () => Promise<void>;
}

export interface SimplePhone extends PhonePage {
  wire: Wire;
}

/** A phone whose game connection the test can read, hold and write to. */
export async function openSimplePhone(browser: Browser, name: string, options: PhoneOptions = {}): Promise<SimplePhone> {
  const phone = await openPhonePage(browser, UPRIGHT, { ...options, name });
  const sent: Wire["sent"] = [];
  let toPage: (frame: string | Buffer) => void = () => {};
  let close: () => Promise<void> = async () => {};
  let held: (string | Buffer)[] | null = null;
  let seq = 0;
  await phone.page.routeWebSocket(isGameSocket, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const frame = /^42(\[.*)$/s.exec(String(message));
      if (frame) {
        const [event, data] = JSON.parse(frame[1]) as [string, unknown];
        sent.push({ event, data });
      }
      server.send(message);
    });
    server.onMessage((message) => {
      seq = Math.max(seq, Number(/"seq":(\d+)/.exec(String(message))?.[1] ?? 0));
      if (held) held.push(message);
      else ws.send(message);
    });
    toPage = (frame) => ws.send(frame);
    close = async () => {
      await server.close();
      await ws.close();
    };
  });
  return {
    ...phone,
    wire: {
      sent,
      inject: (event, data) => toPage(`42${JSON.stringify([event, data])}`),
      nextSeq: () => seq + 1,
      hold: () => {
        held = [];
      },
      release: () => {
        const frames = held ?? [];
        held = null;
        frames.forEach((frame) => toPage(frame));
      },
      cut: () => close(),
    },
  };
}

/** Joins as a player. In the lobby it ends on the lobby, else on the Simple screen. */
export async function joinSimple(
  browser: Browser,
  lobbyId: string,
  name: string,
  team: BotTeam,
  { midRound = false, ...options }: PhoneOptions & { midRound?: boolean } = {},
): Promise<SimplePhone> {
  const phone = await openSimplePhone(browser, name, options);
  const { page } = phone;
  await page.goto(`/join/${lobbyId}`);
  if (midRound) {
    // No lobby follows, which confirmAvatar waits for.
    await page.getByRole("button", { name: /^confirm avatar$/i }).click({ timeout: 20_000 });
    await expect(page.getByTestId("simple-screen")).toBeVisible({ timeout: 20_000 });
  } else {
    await confirmAvatar(page);
  }
  if (team !== "developers") await changeTeam(page, team);
  return phone;
}

/** The page's own copy of the game, for waiting on it. */
async function readStore<T>(page: Page, read: "team" | "timer" | "scale" | "tickets"): Promise<T> {
  return (await page.evaluate(async (what) => {
    const path = "/src/lib/stores/useGameState.tsx";
    const { useGameState } = await import(/* @vite-ignore */ path);
    const { currentLobby, currentPlayer } = useGameState.getState();
    if (what === "team") return currentPlayer?.team;
    if (what === "timer") return currentLobby?.timerSettings?.enabled;
    if (what === "scale") return currentLobby?.estimationSettings?.scaleType;
    return currentLobby?.tickets?.length;
  }, read)) as T;
}

export async function changeTeam(page: Page, team: BotTeam): Promise<void> {
  await emitFrom(page, "change_own_team", { team });
  await expect.poll(() => readStore(page, "team"), { timeout: 15_000 }).toBe(team);
}

export interface SimpleGame extends SimplePhone {
  lobbyId: string;
  bots: Bot[];
  /** The bots at the table, Developers first. */
  voters: Bot[];
  /** Closes everything, the phones that joined too. */
  end: () => Promise<void>;
}

/**
 * A host's phone in a started round. `developers` and `qa` count everyone at the
 * table: the host as a Developer unless `hostWatches`, and the phones `joining`.
 */
export async function openSimpleGame(
  browser: Browser,
  {
    developers, qa, watchers = 1, hostWatches = false, minutes, estimation, ticket, tickets = 2, longNames = true, nameOf, joining, ...options
  }: PhoneOptions & {
    developers: number;
    qa: number;
    /** Bots that only watch. */
    watchers?: number;
    hostWatches?: boolean;
    /** The voting timer. */
    minutes?: number;
    estimation?: EstimationSettings;
    ticket?: Partial<JiraTicket>;
    tickets?: number;
    longNames?: boolean;
    /** Names for the bots at the table instead. */
    nameOf?: (index: number) => string;
    /** Opens other phones in the lobby, before the bots take their seats. */
    joining?: (lobbyId: string) => Promise<{ phones: SimplePhone[]; developers: number; qa: number }>;
  },
): Promise<SimpleGame> {
  const phone = await openSimplePhone(browser, "Host", options);
  const { page } = phone;
  const bots: Bot[] = [];
  let phones: SimplePhone[] = [];
  const end = async () => {
    disconnectAll(bots);
    await Promise.all(phones.map((p) => p.close()));
    await phone.close();
  };
  try {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Phone table", tickets: [] });
    if (hostWatches) await changeTeam(page, "spectators");
    await emitFrom(page, "add_tickets", {
      tickets: Array.from({ length: tickets }, (_, i) => ({
        id: `ticket-${i + 1}`, title: `SIMPLE-${i + 1}`, description: "", ...(i === 0 ? ticket : {}),
      })),
    });
    await expect.poll(() => readStore(page, "tickets"), { timeout: 15_000 }).toBe(tickets);
    if (minutes) {
      await emitFrom(page, "update_timer_settings", { timerSettings: { enabled: true, durationMinutes: minutes } });
      await expect.poll(() => readStore(page, "timer"), { timeout: 15_000 }).toBe(true);
    }
    if (estimation) {
      await emitFrom(page, "update_estimation_settings", { estimationSettings: estimation });
      await expect.poll(() => readStore(page, "scale"), { timeout: 15_000 }).toBe(estimation.scaleType);
    }
    const joined = joining ? await joining(lobbyId) : { phones: [], developers: 0, qa: 0 };
    phones = joined.phones;
    // botSpecs leaves out one Developer, its host.
    const devBots = developers - joined.developers + (hostWatches ? 1 : 0);
    const qaBots = qa - joined.qa;
    const specs = botSpecs(devBots + qaBots, false, longNames, { developers: devBots, qa: qaBots });
    if (nameOf) specs.forEach((spec, i) => (spec.name = nameOf(i)));
    for (let i = 0; i < watchers; i++) specs.push({ name: `Watcher${i + 1}`, team: "spectators" });
    bots.push(...(await addBots(BASE(), lobbyId, specs)));
    await startRound(page);
    for (const { page: other } of phones) await expect(other.getByTestId("simple-screen")).toBeVisible({ timeout: 20_000 });
    return { ...phone, lobbyId, bots, voters: bots.filter((b) => b.team !== "spectators"), end };
  } catch (error) {
    await end();
    throw error;
  }
}

// --- measuring ---

/** Resolves when the table and every button (they slide) have kept their boxes for a few frames. Runs in the page. */
async function boxesAtRest(): Promise<void> {
  const until = performance.now() + 1500;
  let last = "";
  for (let same = 0; same < 4 && performance.now() < until; ) {
    await new Promise(requestAnimationFrame);
    const now = [...document.querySelectorAll('[data-testid="table-area"], [data-testid="simple-screen"] button')]
      .map((el) => Object.values(el.getBoundingClientRect().toJSON()).join())
      .join(" ");
    same = now === last ? same + 1 : 0;
    last = now;
  }
}

/** Turns the phone and waits until the seats have their places. */
export async function turnTo(page: Page, size: PhoneSize): Promise<void> {
  await resizePhone(page, size);
  // The stand-in notch lands after the viewport change.
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.evaluate(boxesAtRest);
}

/** What the general checks do not know about this screen. Runs in the page, so it can use nothing from this module. */
function screenProblems(wanted: { seats: number; more: string[] }): string[] {
  const out: string[] = [];
  interface Rect { left: number; top: number; right: number; bottom: number }
  const rect = (el: Element): Rect => el.getBoundingClientRect();
  const find = (id: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const name = (el: Element) => {
    const label = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${el.getAttribute("data-testid") ?? el.tagName.toLowerCase()} "${label}"`;
  };
  const outside = (inner: Rect, outer: Rect) =>
    Math.max(outer.left - inner.left, outer.top - inner.top, inner.right - outer.right, inner.bottom - outer.bottom);
  const shared = (a: Rect, b: Rect) => ({
    w: Math.min(a.right, b.right) - Math.max(a.left, b.left),
    h: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
  });
  const round = (n: number) => Math.round(n * 10) / 10;
  const inside = (el: Element, outer: Rect, where: string) => {
    const by = outside(rect(el), outer);
    if (by > 0.5) out.push(`${name(el)} sticks out of ${where} by ${round(by)}px`);
  };
  const noOverlap = (parts: Element[], where = "") => {
    parts.forEach((a, i) => {
      for (const b of parts.slice(i + 1)) {
        if (a.contains(b) || b.contains(a)) continue;
        const { w, h } = shared(rect(a), rect(b));
        if (w > 0.5 && h > 0.5) out.push(`${where}${name(a)} overlaps ${name(b)} by ${round(w)}x${round(h)}`);
      }
    });
  };
  const visible = (el: Element) => {
    const box = rect(el);
    return box.right - box.left > 1.5 && box.bottom - box.top > 1.5 && el.checkVisibility({ checkVisibilityCSS: true }) &&
      !el.closest(".sr-only") && getComputedStyle(el.parentElement!).clipPath === "none";
  };

  // The page and the phone's screen are one.
  const page = document.documentElement;
  if (page.scrollHeight !== window.innerHeight) out.push(`the page is ${page.scrollHeight}px tall on a screen of ${window.innerHeight}px`);
  if (page.scrollWidth !== window.innerWidth) out.push(`the page is ${page.scrollWidth}px wide on a screen of ${window.innerWidth}px`);

  // Seats: how many, in the table, apart from each other, with everything inside.
  const [area] = find("table-area");
  if (!area) return [...out, "there is no table"];
  const seats = find("phone-seat");
  const more = find("more-seat");
  if (seats.length !== wanted.seats) out.push(`${seats.length} seats, not ${wanted.seats}`);
  const counts = more.map((el) => el.querySelector(".pst-more-count")!.textContent).join();
  if (counts !== wanted.more.join()) out.push(`"${counts}" for who does not fit, not "${wanted.more.join()}"`);
  noOverlap([...seats, ...more]);
  for (const seat of [...seats, ...more]) {
    inside(seat, rect(area), "the table");
    const lines = [...seat.querySelectorAll(".pst-line")];
    for (const line of lines) {
      if (line.scrollWidth > line.clientWidth + 1) out.push(`${name(seat)}: the name line "${line.textContent}" is cut`);
    }
    const parts = seat.matches('[data-testid="phone-seat"]')
      ? [...find("seat-avatar-box", seat), ...lines, ...find("seat-card-slot", seat)]
      : [...seat.querySelectorAll(".pst-more-count, .pst-more-text")];
    if (parts.length < (lines.length ? 3 : 2)) out.push(`${name(seat)} lacks a part`);
    for (const part of parts) inside(part, rect(seat), name(seat));
    for (const mark of find("seat-role", seat)) inside(mark, rect(seat), name(seat));
    noOverlap(parts, `${name(seat)}: `);
  }

  // Cards only scroll on screens lower than any size of the UI-SPEC.
  for (const grid of document.querySelectorAll(".psc-grid")) {
    if (grid.scrollHeight > grid.clientHeight + 1) out.push(`the cards scroll by ${grid.scrollHeight - grid.clientHeight}px`);
  }

  // The number list is invisible over its arrow, so the general checks skip it.
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:var(--safe-top,0px);left:var(--safe-left,0px);right:var(--safe-right,0px);bottom:var(--safe-bottom,0px)";
  document.body.appendChild(probe);
  const safe = { ...rect(probe).toJSON() } as Rect;
  probe.remove();
  for (const select of find("pick-number")) {
    const box = rect(select);
    if (box.right - box.left < 43.95 || box.bottom - box.top < 43.95) out.push(`${name(select)} is under 44x44`);
    inside(select, safe, "the safe area");
    const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
    if (hit !== select) out.push(`${name(select)} is covered`);
  }

  // Text stays inside what holds it, and nothing lies over anything else.
  const screen = find("simple-screen")[0];
  const holders = [
    ...screen.querySelectorAll('button, .psc-line, .ps-status, .psh-timer, .psc-box, .psc-late, .psc-hint, [data-testid="team-label"], [data-testid="break-count"]'),
  ].filter(visible);
  for (const holder of holders) {
    // A colour emoji's font box is taller than its picture; the overlap check below covers this one.
    if (holder.matches('[data-testid="break-count"]')) continue;
    const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement!;
      if (!walker.currentNode.textContent!.trim() || parent.closest(".sr-only, option, .pst-line, .psh-title") || !visible(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      const by = Math.max(...[...range.getClientRects()].map((line) => outside(line, rect(holder))));
      if (by > 0.5) out.push(`the text of ${name(holder)} sticks out by ${round(by)}px`);
    }
  }
  const status = find("phone-status").filter(visible);
  noOverlap([
    area,
    ...holders.filter((el) => !area.contains(el) && !el.matches(".ps-status")),
    ...find("pick-number"),
    ...status,
  ]);
  return out;
}

export interface FitOptions {
  /** People at the table. */
  voters: number;
  sizes?: readonly PhoneSize[];
  /** Seats shown and what stands on "+N", where not everyone has a seat. */
  seats?: (size: PhoneSize) => { seats: number; more: string[] };
}

/** What is wrong with the Simple screen as it is now, one line each. */
export async function simpleProblems(page: Page, state: string, size: PhoneSize, { voters, seats }: FitOptions): Promise<string[]> {
  const label = `${state} ${size.name}, ${voters} voters`;
  // A toast covers the table for a few seconds, and may come at any moment. Where it rests is checked apart.
  const quiet = await page.addStyleTag({ content: "[data-sonner-toaster] { display: none !important; }" });
  try {
    const found = await page.evaluate(screenProblems, seats?.(size) ?? { seats: voters, more: [] });
    return [...(await checkLayout(page, { state: label })), ...found.map((line) => `${label}: ${line}`)];
  } finally {
    await quiet.evaluate((el) => el.parentNode!.removeChild(el));
  }
}

/** Checks one state at every size. A state may take a moment to arrive; what is still wrong after that counts. */
export async function expectFits(page: Page, state: string, options: FitOptions): Promise<void> {
  const problems: string[] = [];
  for (const size of options.sizes ?? SIMPLE_SIZES) {
    await turnTo(page, size);
    let lines = await simpleProblems(page, state, size, options);
    for (const until = Date.now() + 3000; lines.length && Date.now() < until; ) {
      await page.waitForTimeout(200);
      await page.evaluate(boxesAtRest);
      lines = await simpleProblems(page, state, size, options);
    }
    problems.push(...lines);
    await shoot(page, `${state}-${options.voters}-${size.name}`.replace(/[^\w-]+/g, "-"));
  }
  expect.soft(problems, state).toEqual([]);
}

/** An open panel at the two main sizes: the general checks, inside the panel. */
export async function expectPanelFits(page: Page, state: string, sizes: readonly PhoneSize[] = [UPRIGHT, SIDEWAYS]): Promise<void> {
  for (const size of sizes) {
    await resizePhone(page, size);
    await expect(async () => {
      expect(await checkLayout(page, { state: `${state} ${size.name}` })).toEqual([]);
    }).toPass({ timeout: 5_000 });
    await shoot(page, `${state}-${size.name}`.replace(/[^\w-]+/g, "-"));
  }
}

/** The one gold button (D-09), or none. */
export async function expectGold(page: Page, name: RegExp | null): Promise<void> {
  const gold = page.getByTestId("simple-screen").locator(".phone-primary");
  if (!name) {
    await expect(gold).toHaveCount(0);
    return;
  }
  await expect(gold).toHaveText([name]);
  await expect(gold).toHaveCSS("border-top-color", "rgb(255, 215, 0)");
}

/** Where a toast rests: over the table and on nothing you need for voting. */
export async function expectToastOverTable(phone: SimplePhone, size: PhoneSize): Promise<void> {
  const { page, wire } = phone;
  await turnTo(page, size);
  const message = `Test message ${size.name}`;
  wire.inject("game_error", { message });
  const toast = page.locator("[data-sonner-toast]", { hasText: message });
  await expect(toast).toBeVisible();
  // It slides in.
  await expect(async () => {
    const wrong = await page.evaluate((text) => {
      const rest = [...document.querySelectorAll("[data-sonner-toast]")].find((el) => el.textContent!.includes(text))!.getBoundingClientRect();
      const table = document.querySelector(".ps-table")!.getBoundingClientRect();
      const lines: string[] = [];
      if (rest.top < table.top - 1 || rest.bottom > table.bottom + 1 || rest.left < table.left - 1 || rest.right > table.right + 1) {
        lines.push("the toast is not over the table");
      }
      for (const el of document.querySelectorAll('[data-testid="simple-screen"] button, .psc-line')) {
        if (el.closest('[data-testid="table-area"]')) continue;
        const box = el.getBoundingClientRect();
        if (Math.min(rest.right, box.right) - Math.max(rest.left, box.left) > 0.5 && Math.min(rest.bottom, box.bottom) - Math.max(rest.top, box.top) > 0.5) {
          lines.push(`the toast covers ${el.textContent}`);
        }
      }
      return lines;
    }, message);
    expect(wrong, size.name).toEqual([]);
  }).toPass({ timeout: 3_000 });
  await expect(toast).toHaveCount(0, { timeout: 20_000 });
}

/** The box of an element, rounded to a tenth of a pixel. */
export async function boxOf(page: Page, testId: string): Promise<string> {
  return page.getByTestId(testId).evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return [left, top, width, height].map((n) => n.toFixed(1)).join(" ");
  });
}
