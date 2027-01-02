import path from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { BOSS_INTRO_TEXT, BOSS_NAMES, BOSS_VICTORY_LINES } from "../shared/bossCopy";
import { BOSS_INTRO_MS } from "../shared/bossTypes";
import { openLobbyTab } from "./helpers/phone";
import { emitFrom } from "./helpers/phone-battle";
import { addBots, disconnectAll, type Bot } from "./helpers/simple-table";
import { seedName, seedTutorialSeen } from "./helpers/solo-battle";

/**
 * Heisenbug and Meeting Lich in a real browser (Phase 59), at five screen sizes.
 *
 * Needs a server started with DEV_FORCE_BOSS, so every test skips itself unless
 * E2E_FORCED_BOSS names that boss. Run it with scripts/e2e/forced-boss.mjs.
 * The fights run in real time.
 */
const FORCED = process.env.E2E_FORCED_BOSS;
const BASE = process.env.BASE_URL || "http://localhost:5000";
const SHOT_DIR = process.env.E2E_SHOT_DIR;

type NewBoss = "heisenbug" | "meeting-lich";
const NEW_BOSS: NewBoss | null = FORCED === "heisenbug" || FORCED === "meeting-lich" ? FORCED : null;
const LAIRS: Record<NewBoss, string> = { heisenbug: "test-lab-lair", "meeting-lich": "boardroom-lair" };

const SIZES = [
  { name: "375x667", width: 375, height: 667 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "667x375", width: 667, height: 375 },
  { name: "844x390", width: 844, height: 390 },
] as const;
type Size = (typeof SIZES)[number];
type Motion = "full" | "reduced";

/** Who gets the phone battle (useIsMobile): a narrow window, or a short one that is touched. */
const isPhoneScreen = (s: Size, touch = false) => s.width < 768 || (touch && s.height <= 600);
/** A short desktop window shows the status strip (UI-SPEC Surface 2). Phones have the warning line. */
const showsStrip = (s: Size) => !isPhoneScreen(s) && s.width > s.height && s.height <= 500;
const isShort = (s: Size) => s.height <= 500;

/** The longest name the server takes (UI-SPEC "Checks that must pass"). */
const LONG_NAME = "Bartholomew Featheringstonehaugh-Smythe the Third!".slice(0, 50);
const TIMER_MINUTES = 3;
const TIMER_FULL = "03:00";

test.skip(!FORCED, "needs a server started with DEV_FORCE_BOSS (scripts/e2e/forced-boss.mjs)");

// ---------------------------------------------------------------------------
// Stand-in art. The real images don't exist yet, and the real ones are drawn at
// up to 400x400, so layout is checked with a shape that size, not with the
// missing-art fallback.

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const BOSS_ART = svg(
  1024,
  1024,
  '<ellipse cx="512" cy="540" rx="430" ry="440" fill="#4f7d5c" stroke="#0b0b0b" stroke-width="28"/>' +
    '<circle cx="380" cy="380" r="80" fill="#e8d44d"/><circle cx="650" cy="380" r="80" fill="#e8d44d"/>' +
    '<path d="M300 700h420" stroke="#0b0b0b" stroke-width="44"/>',
);
const LAIR_ART = svg(
  1408,
  768,
  '<rect width="1408" height="768" fill="#23223a"/><rect y="560" width="1408" height="208" fill="#3a3550"/>' +
    '<rect x="240" y="240" width="250" height="380" fill="#545078"/>',
);

async function standInArt(page: Page, boss: NewBoss) {
  await page.route(`**/images/bosses/${boss}.png`, (r) => r.fulfill({ contentType: "image/svg+xml", body: BOSS_ART }));
  await page.route(`**/images/lairs/${LAIRS[boss]}.png`, (r) => r.fulfill({ contentType: "image/svg+xml", body: LAIR_ART }));
}

/** The art as it is today: not there. */
async function noArt(page: Page, boss: string) {
  const missing = { status: 404, headers: { "cache-control": "no-store" }, body: "" };
  await page.route(`**/images/bosses/${boss}.png`, (r) => r.fulfill(missing));
}

// ---------------------------------------------------------------------------
// Setup

interface Game {
  page: Page;
  bots: Bot[];
  /** It gets the phone battle. */
  phone: boolean;
  /** Names of the socket events the browser sent, in order. */
  sent: string[];
  close: () => Promise<void>;
}

interface OpenOptions {
  motion?: Motion;
  tickets?: string[];
  /** Other voters, so the round stays open after the host votes. */
  botNames?: string[];
  art?: "stand-in" | "missing";
  touch?: boolean;
  /** Voting time. The round reveals when it runs out, and the boss stops attacking. */
  minutes?: number;
  /** Runs before the page loads. */
  before?: (page: Page) => Promise<void>;
}

/** A host in a fresh browser, in the lobby with its tickets, one click from battle. */
async function openLobby(browser: Browser, size: Size, opts: OpenOptions = {}): Promise<Game> {
  const motion = opts.motion ?? "full";
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width: size.width, height: size.height },
    reducedMotion: motion === "reduced" ? "reduce" : "no-preference",
    hasTouch: opts.touch ?? false,
  });
  const page = await context.newPage();
  const sent: string[] = [];
  page.on("websocket", (ws) =>
    ws.on("framesent", (f) => {
      const name = /^42\["([^"]+)"/.exec(String(f.payload))?.[1];
      if (name) sent.push(name);
    }),
  );
  await seedTutorialSeen(page);
  await seedName(page, "Host");
  await page.addInitScript(
    ({ motion, minutes }) => {
      // Headless browsers draw in software, so Auto quality could drop the animations.
      window.localStorage.setItem(
        "scrum-monsters-quality-settings",
        JSON.stringify({ choice: "high", animationsOverride: motion }),
      );
      window.localStorage.setItem(
        "scrum-monsters-lobby-settings",
        JSON.stringify({ timerSettings: { enabled: true, durationMinutes: minutes } }),
      );
    },
    { motion, minutes: opts.minutes ?? TIMER_MINUTES },
  );
  if (NEW_BOSS) {
    if (opts.art === "missing") await noArt(page, NEW_BOSS);
    else await standInArt(page, NEW_BOSS);
  }
  await opts.before?.(page);

  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill("Host");
  await page.locator('input[name="lobbyName"]').fill("Boss check");
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 30_000 });
  const lobbyId = /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];
  await page.getByRole("button", { name: /confirm avatar/i }).click();
  await openLobbyTab(page, "Party");
  await page.getByRole("button", { name: /^Developers/ }).click();
  await openLobbyTab(page, "Tickets");
  const input = page.getByPlaceholder(/add tickets/i).or(page.getByLabel(/add tickets/i)).first();
  for (const ticket of opts.tickets ?? ["BOSS-1"]) {
    await input.fill(ticket);
    await page.getByRole("button", { name: /^Add$/ }).click();
  }
  const bots = await addBots(BASE, lobbyId, (opts.botNames ?? []).map((name) => ({ name, team: "developers" as const })));
  return {
    page,
    bots,
    phone: isPhoneScreen(size, opts.touch),
    sent,
    close: async () => {
      disconnectAll(bots);
      await context.close();
    },
  };
}

const beginButton = (page: Page) => page.getByRole("button", { name: /begin battle/i });
const introCard = (page: Page) => page.getByRole("dialog", { name: BOSS_NAMES[NEW_BOSS!] });
const bossHp = (page: Page) => page.getByRole("progressbar", { name: /HP$/ }).first();
const statusRow = (page: Page) => page.getByTestId("boss-status-row");
const strip = (page: Page) => page.getByTestId("boss-status-strip");

/** Start the battle and let the intro card close itself. */
async function enterBattle(game: Game) {
  await beginButton(game.page).click();
  await expect(introCard(game.page)).toBeVisible({ timeout: 20_000 });
  await expect(introCard(game.page)).toBeHidden({ timeout: 8_000 });
}

async function vote(page: Page, value = "5") {
  await page.getByRole("button", { name: value, exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^Submit(?: Score)?: ${value}`) }).click();
}

// ---------------------------------------------------------------------------
// Measuring

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function shot(page: Page, size: Size, state: string, boss: string = FORCED!) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, `${size.name}-${boss}-${state}.png`) });
}

async function box(locator: Locator): Promise<Box> {
  const found = await locator.boundingBox();
  expect(found, `no box for ${locator}`).not.toBeNull();
  return found!;
}

const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5;

function expectInViewport(found: Box, size: Size, what: string) {
  expect(found.x, `${what}: left edge`).toBeGreaterThanOrEqual(-0.5);
  expect(found.y, `${what}: top edge`).toBeGreaterThanOrEqual(-0.5);
  expect(found.x + found.width, `${what}: right edge`).toBeLessThanOrEqual(size.width + 0.5);
  expect(found.y + found.height, `${what}: bottom edge`).toBeLessThanOrEqual(size.height + 0.5);
}

/** The fullscreen boss card holds the HP bar. */
const bossCard = (page: Page) => bossHp(page).locator("xpath=ancestor::div[contains(@class,'fixed')][1]");

/** Everything the strip must stay clear of, as far as it is on screen. */
async function stripObstacles(page: Page): Promise<Record<string, Box>> {
  return page.evaluate(() => {
    const out: Record<string, { x: number; y: number; width: number; height: number }> = {};
    const add = (name: string, el: Element | null | undefined) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out[name] = { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const hp = document.querySelector('[role="progressbar"][aria-label$="HP"]');
    add("boss card", hp?.closest("div.fixed"));
    add("HP bar", hp);
    add("item bar", document.querySelector('[data-hint-target="item-bar"]'));
    document
      .querySelectorAll('[data-hint-target="ability-bar"] > div:first-child > button')
      .forEach((b, i) => add(`ability button ${i + 1}`, b));
    const panel = document.querySelector(".battle-sidebar");
    add("voting panel", panel);
    add("panel toggle", document.querySelector(".battle-sidebar-toggle"));
    add("timer", document.querySelector('[data-testid="voting-timer"]'));
    return out;
  });
}

async function expectStripClear(page: Page, size: Size) {
  const found = await box(strip(page));
  expectInViewport(found, size, "status strip");
  expect(found.height, "status strip: at most 60px").toBeLessThanOrEqual(60.5);
  const clipped = await strip(page)
    .locator("p")
    .evaluate((p) => Math.max(p.scrollHeight - p.clientHeight, p.scrollWidth - p.clientWidth));
  expect(clipped, "status strip: text cut off").toBeLessThanOrEqual(1);
  // Nothing may be drawn over it either. It lets presses through, so turn them on to ask.
  const coveredBy = await strip(page).evaluate((el) => {
    const node = el as HTMLElement;
    node.style.pointerEvents = "auto";
    const r = node.getBoundingClientRect();
    const hits = [0.1, 0.5, 0.9].flatMap((fx) =>
      [0.3, 0.7].map((fy) => document.elementFromPoint(r.x + r.width * fx, r.y + r.height * fy)),
    );
    node.style.pointerEvents = "";
    return hits.filter((hit) => !node.contains(hit)).map((hit) => `${hit?.tagName} ${hit?.className}`);
  });
  expect(coveredBy, "something is drawn over the status strip").toEqual([]);
  const obstacles = await stripObstacles(page);
  for (const [name, other] of Object.entries(obstacles)) {
    expect(overlap(found, other), `status strip over the ${name}: ${JSON.stringify([found, other])}`).toBe(false);
  }
}

/** Each line of the status row fits inside the boss card. */
async function expectRowFits(page: Page, size: Size) {
  const problems = await statusRow(page).evaluate((row) => {
    const card = row.closest("div.fixed")!.getBoundingClientRect();
    const bar = card.width > 0 ? card : row.getBoundingClientRect();
    return [...row.querySelectorAll("p, span")]
      .filter((el) => !el.classList.contains("sr-only") && el.children.length === 0)
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.left < bar.left - 0.5 || r.right > bar.right + 0.5)
      .map(({ el, r }) => `${el.textContent} (${Math.round(r.width)}px in ${Math.round(bar.width)}px)`);
  });
  expect(problems, "status row lines wider than the boss card").toEqual([]);
  expect((await box(statusRow(page))).height, "status row height").toBe(32);
  expectInViewport(await box(bossCard(page)), size, "boss card");
}

const warningLine = (page: Page) => page.getByTestId("warning-line");
/** The sentence screen readers get, beside the warning line. */
const spoken = (page: Page) => warningLine(page).locator("xpath=following-sibling::span[@role='status']");

/** A phone's one warning line: these words, all of them on screen, and no strip or two-line row. */
async function expectWarningLine(page: Page, size: Size, text: string | RegExp, timeout = 5_000) {
  await expect(warningLine(page)).toHaveText(text, { timeout });
  const found = await box(warningLine(page));
  expectInViewport(found, size, "warning line");
  expect(found.height, "warning line height").toBe(16);
  const clipped = await warningLine(page).evaluate((p) =>
    Math.max(p.scrollHeight - p.clientHeight, p.scrollWidth - p.clientWidth),
  );
  expect(clipped, "warning line: text cut off").toBeLessThanOrEqual(1);
  await expect(strip(page)).toHaveCount(0);
  await expect(statusRow(page)).toHaveCount(0);
}

/**
 * One basic attack: a click on the boss, or the shoot key where the card and the
 * voting panel cover all of the sprite (short landscape phones).
 */
async function basicAttack(game: Game) {
  const { page } = game;
  if (game.phone) return page.getByTestId("sprite-box").click();
  const point = await bossPoint(page);
  if (point) await page.mouse.click(point.x, point.y);
  else await page.keyboard.press("Control");
}

/** A point of the boss sprite that nothing covers, or null. */
async function bossPoint(page: Page): Promise<{ x: number; y: number } | null> {
  return page.evaluate(() => {
    const img = document.querySelector('[data-testid="boss-phase-wrapper"] > img:not([aria-hidden])');
    if (!img) return null;
    const r = img.getBoundingClientRect();
    for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
      for (const fx of [0.5, 0.35, 0.65, 0.25, 0.15, 0.75]) {
        const x = r.left + r.width * fx;
        const y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y) === img) return { x, y };
      }
    }
    return null;
  });
}

const hpNow = async (page: Page) => Number(await bossHp(page).getAttribute("aria-valuenow"));

// ---------------------------------------------------------------------------
// Intro card

test.describe("intro card", () => {
  test.skip(!NEW_BOSS, "new bosses only");
  test.setTimeout(90_000);

  for (const size of SIZES) {
    for (const motion of ["full", "reduced"] as const) {
      test(`fits, holds the timer and ignores an early press at ${size.name}, ${motion} motion`, async ({ browser }) => {
        const boss = NEW_BOSS!;
        const touch = isPhoneScreen(size, true);
        const game = await openLobby(browser, size, { motion, art: "missing", touch });
        const { page } = game;
        try {
          const begin = beginButton(page);
          const at = await box(begin);
          const point = { x: at.x + at.width / 2, y: at.y + at.height / 2 };

          // Every timer text shown from here on.
          await page.evaluate(() => {
            const seen: [string, number][] = [];
            const w = window as unknown as { __timer: [string, number][]; __began?: number };
            w.__timer = seen;
            window.addEventListener("click", () => (w.__began ??= performance.now()), { capture: true });
            setInterval(() => {
              // A phone has the full time left in its menu, not on the battle.
              const row = [...document.querySelectorAll("p.phone-row")].find((p) => p.textContent?.includes("Voting time left"));
              const text = (document.querySelector('[data-testid="voting-timer"]') ?? row)?.textContent;
              const time = text && /\d+:\d\d/.exec(text)?.[0];
              if (time) seen.push([time, performance.now()]);
            }, 50);
          });

          await begin.dblclick();
          const card = introCard(page);
          await expect(card).toBeVisible({ timeout: 20_000 });
          const opened = Date.now();
          const sentBefore = game.sent.length;
          // The second half of a slow double click, now that the card is up.
          await page.mouse.click(point.x, point.y);
          expect(Date.now() - opened, "the early press was sent within 400ms").toBeLessThan(380);

          const animation = await card.evaluate((el) => window.getComputedStyle(el).animationName);
          if (motion === "reduced") expect(animation, "no slide or zoom with reduced motion").toBe("none");
          await expect(card.getByText(BOSS_INTRO_TEXT[boss]!)).toBeVisible();
          await expect(card.getByRole("button", { name: "Close" })).toBeFocused();
          await page.keyboard.press("Tab");
          expect(await card.evaluate((el) => el.contains(document.activeElement)), "focus stays in the card").toBe(true);
          await expect(card, "the early press did not close it").toBeVisible();

          // Fits without scrolling, once any entrance animation has finished.
          await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
          expectInViewport(await box(card), size, "intro card");
          const scrolls = await card.evaluate((el) =>
            [el, ...el.querySelectorAll("*")]
              .filter((e) => /auto|scroll/.test(window.getComputedStyle(e).overflowY))
              .filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
              .map((e) => e.className.toString()),
          );
          expect(scrolls, "nothing in the card scrolls").toEqual([]);

          // The empty art box: a fixed size, and no broken-image icon.
          const art = card.locator("img");
          await expect(art).toHaveCSS("visibility", "hidden");
          const artBox = await box(art);
          const artSize = isShort(size) ? 144 : size.width >= 640 ? 256 : 192;
          expect(Math.round(artBox.width), "art box width").toBe(artSize);
          expect(Math.round(artBox.height), "art box height").toBe(artSize);
          const text = await box(card.getByText(BOSS_INTRO_TEXT[boss]!));
          if (isShort(size)) {
            expect(text.x, "text right of the art").toBeGreaterThanOrEqual(artBox.x + artBox.width);
          } else {
            expect(text.y, "text under the art").toBeGreaterThanOrEqual(artBox.y + artBox.height);
          }
          await shot(page, size, `intro-${motion}`);

          // A tap after 400ms closes it, and does nothing else.
          await page.waitForTimeout(Math.max(0, 600 - (Date.now() - opened)));
          const target = await box(card.getByText(BOSS_INTRO_TEXT[boss]!));
          const tap = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
          if (touch) await page.touchscreen.tap(tap.x, tap.y);
          else await page.mouse.click(tap.x, tap.y);
          if (motion === "reduced") {
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
            expect(await page.getByRole("dialog", { name: BOSS_NAMES[boss] }).count(), "gone at once").toBe(0);
          } else {
            await expect(card).toBeHidden({ timeout: 1500 });
          }
          expect(Date.now() - opened, "closed by the tap, not by its own clock").toBeLessThan(BOSS_INTRO_MS - 100);
          const acted = game.sent.slice(sentBefore).filter((n) => /jump|attack|projectile|score|ability|item|revive|emote/.test(n));
          expect(acted, "the closing press reached the game").toEqual([]);
          expect(game.sent.filter((n) => n === "start_battle"), "a double click starts the battle once").toHaveLength(1);
          await expect(page.getByText("can only be started")).toHaveCount(0);

          // The timer holds at full time for the whole hold, then counts down.
          // The phone menu writes it without the leading zero.
          const full = game.phone ? TIMER_FULL.replace(/^0/, "") : TIMER_FULL;
          if (game.phone) await page.getByRole("button", { name: "Menu" }).click();
          const timer = game.phone ? page.getByText("Voting time left") : page.getByTestId("voting-timer");
          await expect.poll(() => timer.textContent(), { timeout: 8_000 }).not.toContain(full);
          const { seen, began } = await page.evaluate(() => {
            const w = window as unknown as { __timer: [string, number][]; __began: number };
            return { seen: w.__timer, began: w.__began };
          });
          const times = seen.map(([time]) => time);
          expect(times[0]).toBe(full);
          expect(times.filter((t) => t > full), "the timer never reads above its full time").toEqual([]);
          // From the click on Begin: on a busy machine the battle screen appears late, into the hold.
          const counting = seen.find(([time]) => time !== full)!;
          console.log(`[${size.name}] timer shown ${Math.round(seen[0][1] - began)}ms after Begin, counting after ${Math.round(counting[1] - began)}ms`);
          expect(counting[1] - began, "held for the whole intro").toBeGreaterThan(BOSS_INTRO_MS);
        } finally {
          await game.close();
        }
      });
    }

    test(`closes itself after its full time, after a held Enter on Begin, at ${size.name}`, async ({ browser }) => {
      const game = await openLobby(browser, size);
      const { page } = game;
      try {
        await beginButton(page).focus();
        await page.keyboard.down("Enter");
        const card = introCard(page);
        await expect(card).toBeVisible({ timeout: 20_000 });
        const opened = Date.now();
        const sentBefore = game.sent.length;
        // Held: the browser repeats keydown, then lets go after the card has armed.
        for (let i = 0; i < 6; i++) {
          await page.waitForTimeout(100);
          await page.keyboard.down("Enter");
        }
        await page.keyboard.up("Enter");
        await page.waitForTimeout(150);
        await expect(card, "a held Enter did not close it").toBeVisible();
        await shot(page, size, "intro-stand-in-art");
        await expect(card).toBeHidden({ timeout: 5_000 });
        const shown = Date.now() - opened;
        expect(shown, "about BOSS_INTRO_MS").toBeGreaterThan(BOSS_INTRO_MS - 500);
        expect(shown, "about BOSS_INTRO_MS").toBeLessThan(BOSS_INTRO_MS + 1200);
        const acted = game.sent.slice(sentBefore).filter((n) => /jump|attack|projectile|score|ability|item/.test(n));
        expect(acted, "the held key reached the game").toEqual([]);
      } finally {
        await game.close();
      }
    });
  }

  for (const size of [SIZES[2], SIZES[3]]) {
    test(`Escape, Enter and Space each close it at ${size.name}`, async ({ browser }) => {
      for (const key of ["Escape", "Enter", "Space"]) {
        const game = await openLobby(browser, size);
        const { page } = game;
        try {
          await beginButton(page).click();
          const card = introCard(page);
          await expect(card).toBeVisible({ timeout: 20_000 });
          const opened = Date.now();
          const sentBefore = game.sent.length;
          await page.waitForTimeout(600);
          await page.keyboard.press(key);
          await expect(card, `${key} closes it`).toBeHidden({ timeout: 1500 });
          expect(Date.now() - opened, `closed by ${key}`).toBeLessThan(BOSS_INTRO_MS - 100);
          await page.waitForTimeout(300);
          const acted = game.sent.slice(sentBefore).filter((n) => /jump|attack|projectile|score|ability|item|emote/.test(n));
          expect(acted, `${key} reached the game`).toEqual([]);
        } finally {
          await game.close();
        }
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Heisenbug

interface Sample {
  state: string | null;
  card: string;
  bar: string;
  panel: string;
  rest: string;
  wrapperClass: string;
  slices: number;
}

/** Samples the layout and the sprite's look every 50ms until `stopSampling`. */
async function startSampling(page: Page) {
  await page.evaluate(() => {
    const samples: Sample[] = [];
    const rect = (el: Element | null | undefined) => {
      if (!el) return "none";
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((n) => n.toFixed(2)).join(" ");
    };
    const id = setInterval(() => {
      const hp = document.querySelector('[role="progressbar"][aria-label$="HP"]');
      const wrapper = document.querySelector('[data-testid="boss-phase-wrapper"]');
      samples.push({
        state: wrapper?.getAttribute("data-phase-state") ?? null,
        card: rect(hp?.closest("div.fixed, div.pb-header")),
        bar: rect(hp),
        panel: rect(document.querySelector('.battle-sidebar, [data-testid="sprite-box"]')),
        // The phone's other parts; a desktop screen has none of them.
        rest: ['[data-testid="warning-line"]', '[data-testid="hero-line"]', '[data-testid="phone-bar"]']
          .map((part) => rect(document.querySelector(part)))
          .join(", "),
        wrapperClass: wrapper?.className ?? "",
        slices: wrapper?.querySelectorAll(".boss-glitch-slice").length ?? 0,
      });
    }, 50);
    Object.assign(window, { __samples: samples, __stop: () => clearInterval(id) });
  });
}

async function stopSampling(page: Page): Promise<Sample[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __samples: Sample[]; __stop: () => void };
    w.__stop();
    return w.__samples;
  });
}

const phase = (page: Page) => page.getByTestId("boss-phase-wrapper");
const opacity = (page: Page) => phase(page).evaluate((el) => Number(window.getComputedStyle(el).opacity));

test.describe("Heisenbug phase-out", () => {
  test.skip(FORCED !== "heisenbug", "Heisenbug only");

  const RUNS: { size: Size; motion: Motion }[] = [
    ...SIZES.map((size) => ({ size, motion: "full" as const })),
    { size: SIZES[0], motion: "reduced" },
    { size: SIZES[2], motion: "reduced" },
  ];

  for (const { size, motion } of RUNS) {
    test(`warns, fades, misses and returns without moving anything at ${size.name}, ${motion} motion`, async ({ browser }) => {
      test.setTimeout(150_000);
      // A phone also shows a warning before you vote: Sam's vote starts the clock, Alex keeps the round open.
      const botNames = isPhoneScreen(size) ? ["Sam", "Alex"] : ["Sam"];
      const game = await openLobby(browser, size, { motion, botNames });
      const { page } = game;
      const tag = motion === "full" ? "" : "-reduced";
      try {
        await enterBattle(game);
        await shot(page, size, `voting${tag}`);
        if (game.phone) {
          await expectWarningLine(page, size, /^Phase 1 of \d+$/);
          game.bots[0].vote(5);
          await expectWarningLine(page, size, "About to phase out", 25_000);
          await expect(spoken(page), "quiet until you have voted").toHaveText("");
          await shot(page, size, `warning-before-voting${tag}`);
          await expect(phase(page)).toHaveAttribute("data-phase-state", "solid", { timeout: 10_000 });
        } else {
          expectInViewport(await box(bossCard(page)), size, "boss card");
          await expect(statusRow(page)).toHaveText(/^Phase 1 of \d+/);
        }

        // The first vote starts the boss's clock; someone still hasn't voted, so the round stays open.
        await vote(page);
        await page.waitForTimeout(1000);
        await startSampling(page);
        await shot(page, size, `voted${tag}`);

        // Warning.
        await expect(phase(page)).toHaveAttribute("data-phase-state", "warning", { timeout: 25_000 });
        if (game.phone) {
          await expectWarningLine(page, size, "About to phase out");
          await expect(spoken(page)).toHaveText("Heisenbug is about to phase out. Attacks will miss.");
        } else {
          await expect(statusRow(page)).toContainText("About to phase out");
          await expect(statusRow(page)).toContainText("Attacks will miss");
          await expectRowFits(page, size);
          if (showsStrip(size)) {
            await expect(strip(page)).toHaveText("About to phase out");
            await expectStripClear(page, size);
          } else {
            await expect(strip(page)).toHaveCount(0);
          }
        }
        await shot(page, size, `warning${tag}`);

        // Out.
        await expect(phase(page)).toHaveAttribute("data-phase-state", "out", { timeout: 6_000 });
        const outSince = Date.now();
        await shot(page, size, `glitch${tag}`);
        await expect.poll(() => opacity(page), { timeout: 1500 }).toBeCloseTo(0.35, 2);
        const chip = game.phone ? warningLine(page) : page.getByTestId("boss-phased-chip");
        await expect(chip).toContainText(/Phased out [123]s/);
        if (game.phone) {
          await expectWarningLine(page, size, /^Phased out [123]s$/);
        } else {
          await expectRowFits(page, size);
          if (showsStrip(size)) {
            await expect(strip(page)).toContainText(/Phased out [123]s/);
            await expectStripClear(page, size);
          }
        }

        // An attack in the window misses.
        const hp = await hpNow(page);
        await basicAttack(game);
        const miss = page.getByText("MISS", { exact: true }).first();
        await expect(miss).toBeVisible({ timeout: 2000 });
        const missBox = await box(miss);
        expectInViewport(missBox, size, "MISS popup");
        const sprite = await box(phase(page));
        // Battle numbers sit over the middle of what the open voting panel leaves in view.
        const panel = game.phone ? null : await page.locator(".battle-sidebar").boundingBox();
        const right = panel ? Math.min(sprite.x + sprite.width, panel.x) : sprite.x + sprite.width;
        expect(Math.abs(missBox.x + missBox.width / 2 - (sprite.x + right) / 2), "MISS is over the boss").toBeLessThan(80);
        expect(overlap(missBox, await box(bossHp(page))), "MISS is clear of the HP bar").toBe(false);
        expect(missBox.y, "MISS is on the boss").toBeGreaterThan(sprite.y);
        expect(missBox.y + missBox.height, "MISS is on the boss").toBeLessThan(sprite.y + sprite.height);
        await shot(page, size, `miss${tag}`);
        await page.waitForTimeout(400);
        expect(await hpNow(page), "HP unchanged by a miss").toBe(hp);
        await expect(page.locator("img.boss-damaged")).toHaveCount(0);
        expect(Date.now() - outSince, "all of that happened inside the window").toBeLessThan(3000);

        // Return.
        await expect(phase(page)).toHaveAttribute("data-phase-state", "solid", { timeout: 6_000 });
        await expect.poll(() => opacity(page), { timeout: 1500 }).toBe(1);
        if (game.phone) await expect(chip).toHaveText(/^Phase \d+ of \d+$/);
        else await expect(chip).toHaveCount(0);
        await expect(strip(page)).toHaveCount(0);
        await shot(page, size, `returned${tag}`);

        // Sample on until a whole 15s period is covered.
        await page.waitForTimeout(3000);
        const samples = await stopSampling(page);
        expect(samples.length * 50, "a full cycle was sampled").toBeGreaterThan(14_000);
        for (const key of ["card", "bar", "panel", "rest"] as const) {
          expect([...new Set(samples.map((s) => s[key]))], `${key} moved during the cycle`).toHaveLength(1);
        }
        expect(samples[0].bar).not.toBe("none");
        const classes = samples.map((s) => s.wrapperClass).join(" ");
        const slices = Math.max(...samples.map((s) => s.slices));
        if (motion === "full") {
          expect(classes, "jitter during the warning").toContain("boss-phase-jitter");
          expect(classes, "glitch at the start").toContain("boss-phase-glitch");
          expect(slices).toBe(2);
        } else {
          expect(classes, "no jitter or glitch with reduced motion").not.toMatch(/boss-phase-(jitter|glitch)/);
          expect(slices).toBe(0);
        }

        // The next window, with the voting panel closed where it sits beside the fight.
        if (!game.phone) {
          await page.locator(".battle-sidebar-toggle").click();
          await expect(phase(page)).toHaveAttribute("data-phase-state", "warning", { timeout: 20_000 });
          await expectRowFits(page, size);
          if (showsStrip(size)) {
            await expectStripClear(page, size);
            await shot(page, size, `warning-panel-closed${tag}`);
          }
        }
      } finally {
        await game.close();
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Meeting Lich

test.describe("Meeting Lich silence and drain", () => {
  test.skip(FORCED !== "meeting-lich", "Meeting Lich only");

  for (const size of SIZES) {
    const motion: Motion = size.name === "768x1024" ? "reduced" : "full";
    test(`silence locks the abilities and leaves basic attacks at ${size.name}, ${motion} motion`, async ({ browser }) => {
      // Which attack comes and who it picks is random; a minute is typical.
      test.setTimeout(480_000);
      // The round has to outlast the whole wait below. The host has voted, so a 3 minute
      // round reveals on time and no silence can come after it: with one silence picking
      // one of two fighters, about 1 run in 60 never reached the host. Over 7 minutes of
      // attacks it is about 1 in 19,000.
      const game = await openLobby(browser, size, { motion, botNames: [LONG_NAME], minutes: 10 });
      const { page } = game;
      try {
        await enterBattle(game);
        if (!game.phone && !showsStrip(size)) {
          const sprite = await box(phase(page));
          const card = await box(bossCard(page));
          // The picture has 2% of empty space above the calendars.
          expect(sprite.y + sprite.height * 0.02, "the crown is clear of the card").toBeGreaterThanOrEqual(card.y + card.height - 1);
          await shot(page, size, "sprite");
        }
        await vote(page);
        // Novice abilities are locked; raise the class so silence has something to lock.
        // A phone has no dev button, so it sends the same event itself.
        if (game.phone) await emitFrom(page, "dev_grant_class_xp", { tier: "Master" });
        else await page.getByTestId("dev-grant-master").dispatchEvent("click");
        // A phone's group also holds the Special attack, after the two abilities.
        const bar = game.phone
          ? '[data-hint-target="ability-bar"] > button'
          : '[data-hint-target="ability-bar"] > div:first-child > button';
        const abilities = page.locator(bar);
        await expect(abilities).toHaveCount(game.phone ? 3 : 2);
        await expect(abilities.first()).toBeEnabled();
        await expect(abilities.nth(1)).toBeEnabled();
        // The dev buttons aren't in a production build.
        await page.addStyleTag({ content: '[data-testid^="dev-grant"]{visibility:hidden}' });

        const seen = new Set<string>();
        const once = async (state: string, check: () => Promise<void>) => {
          if (seen.has(state)) return;
          await check();
          seen.add(state);
        };
        const silenced = page.locator('[data-hint-target="ability-bar"] button[aria-label*="Silenced"]');
        // Where each screen puts its warnings.
        const warnings = game.phone ? warningLine(page) : statusRow(page);
        const deadline = Date.now() + 420_000;
        while (Date.now() < deadline && !(seen.has("silenced") && seen.has("drain-popup"))) {
          // Drain is only awaited for a while: the silence checks are the required ones.
          if (seen.has("silenced") && Date.now() > deadline - 240_000) break;
          const row = (await warnings.textContent()) ?? "";
          const warned = /Silencing|Draining/.exec(row)?.[0];
          if (warned) {
            await once(`warning-${warned}`, async () => {
              if (game.phone) {
                await expectWarningLine(page, size, /^(Silencing|Draining) /);
                await expect(spoken(page)).toContainText(/ is (silencing|draining) /);
              } else {
                await expectRowFits(page, size);
                if (showsStrip(size)) await expectStripClear(page, size);
              }
              await shot(page, size, `warning-${warned.toLowerCase()}`);
            });
          }
          const drainPopup = page.getByText("DRAINED", { exact: true }).first();
          if (await drainPopup.isVisible()) {
            await once("drain-popup", async () => {
              await shot(page, size, "drained");
              expectInViewport(await box(drainPopup), size, "DRAINED popup");
            });
          }
          if ((await silenced.count()) === 2) {
            await once("silenced", async () => {
              await expect(abilities.first()).toBeDisabled();
              await expect(abilities.nth(1)).toBeDisabled();
              await expect(abilities.first()).toHaveCSS("opacity", "1");
              // A phone says it once, on the warning line.
              const caption = page.getByText(/^Silenced \d+s$/).first();
              await expect(caption).toBeVisible();
              if (game.phone) await expect(page.getByText(/^Silenced \d+s$/)).toHaveCount(1);
              const captionBox = await box(caption);
              expectInViewport(captionBox, size, "silenced caption");
              const captionOnTop = await caption.evaluate((el) => {
                const node = el as HTMLElement;
                node.style.pointerEvents = "auto";
                const r = node.getBoundingClientRect();
                const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                node.style.pointerEvents = "";
                return node.contains(hit);
              });
              expect(captionOnTop, "nothing is drawn over the silenced caption").toBe(true);
              // The desktop item bar is not there while you hold nothing (60 D-17).
              const itemBar = page.locator('[data-hint-target="item-bar"]');
              const items = (await itemBar.count()) ? await box(itemBar) : null;
              if (!game.phone && items) {
                expect(captionBox.y + captionBox.height, "caption sits above the item bar").toBeLessThanOrEqual(items.y + 0.5);
              }
              for (const button of await abilities.all()) {
                const b = await box(button);
                if (!game.phone) {
                  expect(captionBox.y, "caption sits under the buttons").toBeGreaterThanOrEqual(b.y + b.height - 0.5);
                }
                if (items) expect(overlap(b, items), "ability button over the item bar").toBe(false);
                const onTop = await button.evaluate((el) => {
                  const r = el.getBoundingClientRect();
                  return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
                });
                expect(onTop, "ability button is not covered").toBe(true);
              }
              await shot(page, size, "silenced");

              const hp = await hpNow(page);
              await basicAttack(game);
              await expect.poll(() => hpNow(page), { timeout: 3000, message: "a basic attack lands" }).toBeLessThan(hp);
              await shot(page, size, "silenced-attack");
              await expect(silenced).toHaveCount(0, { timeout: 8_000 });
              await expect(abilities.first()).toBeEnabled();
            });
          }
          await page.waitForTimeout(150);
        }
        expect(seen.has("silenced"), `the host was never silenced; saw ${[...seen].join(", ")}`).toBe(true);
        test.info().annotations.push({ type: "seen", description: [...seen].join(", ") });
        console.log(`[${size.name}] saw: ${[...seen].join(", ")}`);
      } finally {
        await game.close();
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Closing a ticket

test.describe("closing a ticket", () => {
  test.skip(!NEW_BOSS, "new bosses only");

  for (const size of SIZES) {
    test(`names the beaten boss and its line, the same after a reload, at ${size.name}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const boss = NEW_BOSS!;
      const nextBossSprites: unknown[] = [];
      // With one boss forced, the next boss is the one just beaten and already loaded.
      // Renaming it on the way in shows that the browser fetches whatever the server names.
      const other: NewBoss = boss === "heisenbug" ? "meeting-lich" : "heisenbug";
      const requested: string[] = [];
      const game = await openLobby(browser, size, {
        tickets: ["BOSS-1", "BOSS-2"],
        before: async (page) => {
          page.on("request", (r) => requested.push(new URL(r.url()).pathname));
          await page.routeWebSocket(
            (url) => url.pathname.startsWith("/socket.io/"),
            (route) => {
              const server = route.connectToServer();
              route.onMessage((m) => server.send(m));
              server.onMessage((m) => {
                const text = typeof m === "string" ? m : null;
                if (text?.startsWith('42["session:phase_changed"') && text.includes("nextBossSprite")) {
                  const [name, data] = JSON.parse(text.slice(2));
                  nextBossSprites.push(data.nextBossSprite);
                  route.send(`42${JSON.stringify([name, { ...data, nextBossSprite: `${other}.png` }])}`);
                } else {
                  route.send(m);
                }
              });
            },
          );
          await noArt(page, other);
        },
      });
      const { page } = game;
      try {
        await enterBattle(game);
        await vote(page);
        const advance = page.getByRole("button", { name: /^Advance Now( \(Host\))?$/ });
        await expect(advance).toBeVisible({ timeout: 20_000 });
        expect(requested.filter((p) => p.includes(`/${other}.png`) || p.includes(`/${LAIRS[other]}`))).toEqual([]);
        await advance.click();
        const next = page.getByRole("button", { name: /next ticket/i });
        await expect(next).toBeVisible({ timeout: 20_000 });

        // The next boss's art is asked for before Next Ticket is pressed.
        expect(nextBossSprites, "the server names the next boss").toEqual([`${boss}.png`]);
        await expect.poll(() => requested).toContain(`/images/bosses/${other}.png`);
        await expect.poll(() => requested).toContain(`/images/lairs/${LAIRS[other]}.png`);

        const lines = BOSS_VICTORY_LINES[boss];
        const lineLocator = page.getByRole("heading", { name: new RegExp(lines.map(escape).join("|")) });
        await expect(lineLocator).toBeVisible();
        const shown = (await lineLocator.textContent())!;
        expect(lines).toContain(shown);
        await expect(page.getByText(BOSS_NAMES[boss], { exact: true })).toBeVisible();
        const picture = page.getByRole("img", { name: `${BOSS_NAMES[boss]} defeated` });
        await expect(picture).toHaveAttribute("src", `/images/bosses/${boss}.png`);
        await expect.poll(() => picture.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        expect(await sideScroll(page), "no sideways scroll").toEqual([]);
        await shot(page, size, "ticket-complete");

        await page.reload();
        await expect(lineLocator).toBeVisible({ timeout: 20_000 });
        expect(await lineLocator.textContent(), "the same line after a reload").toBe(shown);

        // The longest line of all, at the narrowest width, without shrinking or cutting.
        await page.setViewportSize({ width: 320, height: size.height });
        const longest = Object.values(BOSS_VICTORY_LINES)
          .flat()
          .reduce((a, b) => (a.length >= b.length ? a : b));
        const longLine = page.getByRole("heading", { name: longest });
        // Narrowing a desktop window swaps in the phone screen, which draws the line
        // again: put the text in until it stays.
        await expect(async () => {
          await lineLocator.or(longLine).first().evaluate((el, text) => (el.textContent = text), longest);
          await page.waitForTimeout(250);
          await expect(longLine).toBeVisible({ timeout: 250 });
        }).toPass({ timeout: 10_000 });
        expect(await sideScroll(page), "no sideways scroll at 320px").toEqual([]);
        const found = await box(longLine);
        expect(found.x).toBeGreaterThanOrEqual(0);
        expect(found.x + found.width).toBeLessThanOrEqual(320.5);
        await shot(page, size, "ticket-complete-320-longest-line");
        await page.setViewportSize({ width: size.width, height: size.height });
        await lineLocator.or(longLine).first().evaluate((el, text) => (el.textContent = text), shown);

        // The last ticket's line shows on the Victory screen.
        await page.getByRole("button", { name: /next ticket/i }).click();
        const five = page.getByRole("button", { name: "5", exact: true });
        await expect(five).toBeVisible({ timeout: 20_000 });
        await expect(introCard(page), "one intro card per game").toHaveCount(0);
        await vote(page);
        await expect(advance).toBeVisible({ timeout: 20_000 });
        await advance.click();
        await expect(page.getByText("All Objectives Complete!")).toBeVisible({ timeout: 20_000 });
        const last = page.getByText(new RegExp(lines.map(escape).join("|")));
        await expect(last).toBeVisible();
        expect(await sideScroll(page), "no sideways scroll on Victory").toEqual([]);
        await shot(page, size, "victory");
      } finally {
        await game.close();
      }
    });
  }
});

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Elements that can be scrolled sideways, the page included. */
async function sideScroll(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("body *")]
      .filter((e) => e === document.documentElement || /auto|scroll/.test(window.getComputedStyle(e).overflowX))
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => `${e.tagName} ${e.className}`),
  );
}

// ---------------------------------------------------------------------------
// The five existing bosses' card

/**
 * Height in px of the boss card with Bug Hydra, one ticket and one player, measured
 * at commit 68cf8f5c (before Phase 59) at each size. Phones were 228 until their title
 * was shortened to the boss's name, which takes one line instead of three.
 * The phone sizes have no card: their boss header has one warning line instead.
 */
const CARD_HEIGHT: Partial<Record<Size["name"], number>> = {
  "768x1024": 196,
  "1280x720": 196,
  "844x390": 196,
};

test.describe("existing bosses @card-height", () => {
  test.skip(FORCED !== "bug-hydra", "needs DEV_FORCE_BOSS=bug-hydra");

  for (const size of SIZES) {
    test(`the boss card keeps its height at ${size.name} @card-height`, async ({ browser }) => {
      const game = await openLobby(browser, size, { motion: "reduced" });
      const { page } = game;
      try {
        await beginButton(page).click();
        if (game.phone) {
          await expect(page.getByTestId("boss-name")).toHaveText("Bug Hydra", { timeout: 20_000 });
          await expectWarningLine(page, size, /^Phase 1 of \d+$/);
        } else {
          await expect(page.getByRole("heading", { name: /submit your estimate/i })).toBeVisible({ timeout: 20_000 });
          await expect(bossHp(page)).toHaveAttribute("aria-label", /^Bug Hydra of /);
          await expect(statusRow(page)).toHaveText(/^Phase 1 of \d+/);
          await page.waitForTimeout(500);
          expect((await box(bossCard(page))).height).toBeCloseTo(CARD_HEIGHT[size.name]!, 0);
        }
        await shot(page, size, "card", "bug-hydra");
      } finally {
        await game.close();
      }
    });
  }
});
