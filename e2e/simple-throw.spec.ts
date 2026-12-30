import type { Browser, Locator, Page } from "@playwright/test";
import { test, expect } from "./helpers/a11y-fixture";
import { filterBlockingViolations, formatViolation } from "./helpers/a11y-helpers";
import { seedName, seedTutorialSeen } from "./helpers/solo-battle";
import { SIDEWAYS, turnTo, UPRIGHT } from "./helpers/simple-measure";
import type { PhoneSize } from "./helpers/layout-checks";
import {
  addBots,
  botSpecs,
  botsVote,
  castVote,
  disconnectAll,
  startRound,
  startSimpleTable,
  tapsCount,
  type Bot,
  type BotSpec,
  toastsGone,
} from "./helpers/simple-table";
import type { AvatarClass } from "../shared/gameEvents";
import type { ThrowableId } from "../shared/throwableTypes";

/**
 * Throwing at the Simple round table (Phase 58), in real browsers over real
 * sockets. Separate from simple-table.spec.ts so that file stays readable.
 */
const BASE = process.env.BASE_URL || "http://localhost:5000";

const seat = (page: Page, playerId: string) => page.locator(`[data-player-id="${playerId}"]`);
const avatarBox = (page: Page, playerId: string) => seat(page, playerId).getByTestId("seat-avatar-box");
const popover = (page: Page, name: string) => page.getByRole("dialog", { name: `Throw at ${name}` });
const items = (dialog: Locator) => dialog.getByRole("button", { name: /^Throw / });
const reason = (dialog: Locator) => dialog.locator("p");
const announcement = (page: Page) => page.getByTestId("throw-announcement");
const splats = (page: Page) => page.getByTestId("throw-splat");

/** Open another player's seat popover by their nameplate. */
async function openThrow(page: Page, target: Bot): Promise<Locator> {
  await seat(page, target.playerId).getByTestId("seat-nameplate").click();
  const dialog = popover(page, target.name);
  await expect(dialog).toBeVisible();
  return dialog;
}

async function closePopover(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/**
 * A raw mouse click on a point of a seat. Unlike a locator's click it does not wait
 * for the point to be free, and hits whatever lies there. On a busy computer that can
 * be the game's own message "Quality lowered to keep the game smooth".
 */
async function clickPoint(page: Page, x: number, y: number): Promise<void> {
  await toastsGone(page);
  await page.mouse.click(x, y);
}

async function throwFromPopover(page: Page, target: Bot, item: string): Promise<void> {
  const dialog = await openThrow(page, target);
  await dialog.getByRole("button", { name: `Throw ${item} at ${target.name}` }).click();
  await expect(dialog).toBeHidden();
}

async function expectReady(dialog: Locator, timeout = 5000): Promise<void> {
  await expect(reason(dialog)).toHaveText("", { timeout });
  await expect(items(dialog)).toHaveCount(4);
  for (const button of await items(dialog).all()) {
    await expect(button).not.toHaveAttribute("aria-disabled", "true");
  }
}

async function expectGreyed(dialog: Locator, why: string): Promise<void> {
  await expect(reason(dialog)).toHaveText(why);
  await expect(items(dialog)).toHaveCount(4);
  for (const button of await items(dialog).all()) {
    await expect(button).toHaveAttribute("aria-disabled", "true");
  }
}

/** Cast the host's own vote from the hand. */
async function hostVotes(page: Page, option = "5"): Promise<void> {
  await page.locator(`.score-hand-card[data-option="${option}"]`).click();
  await toastsGone(page);
  await page.getByRole("button", { name: "Cast vote" }).click();
  await expect(page.getByText("Pick a card to vote.")).toHaveCount(0);
}

/** The button pulses, so it never counts as "stable". */
async function reveal(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Reveal cards" }).click({ force: true });
  await expect(page.getByTestId("team-result-developers")).toBeVisible({ timeout: 10000 });
}

/**
 * Headless browsers draw in software, so Auto quality can pick Low, which turns
 * flights off. Call before the page loads.
 */
async function withMotion(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "scrum-monsters-quality-settings",
      JSON.stringify({ choice: "high", animationsOverride: "full" }),
    );
  });
}

/** Developers and QA bots alternately, so the table fills both sides. */
function voterSpecs(count: number): BotSpec[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `Bot${i + 1}`,
    team: i % 2 === 0 ? ("qa" as const) : ("developers" as const),
  }));
}

/** A second person in their own browser context, who joins as a spectator. */
async function joinAsSpectator(browser: Browser, lobbyId: string, name: string) {
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  const frames: string[] = [];
  page.on("websocket", (ws) => ws.on("framereceived", (f) => frames.push(String(f.payload))));
  await seedTutorialSeen(page);
  await seedName(page, name);
  await page.goto(`/join/${lobbyId}`);
  await page.getByRole("button", { name: /confirm avatar/i }).click();
  const spectators = page.getByRole("button", { name: /^Spectators/ });
  await spectators.click();
  await expect(spectators).toContainText("1 player");
  return { context, page, frames };
}

/** Phones have a screen of their own; see "on a phone" at the end. */
const VIEWPORTS = [{ w: 1280, h: 800 }];
/** The host and eleven bots: the twelve voters of the layout checks. */
const TWELVE = voterSpecs(11);

/** How far the page, or the screen element that scrolls, is wider than it shows. */
async function sideScroll(page: Page): Promise<number> {
  return page.evaluate(() => {
    const screen = document.querySelector('[data-testid="simple-screen"]')!;
    const root = document.documentElement;
    return Math.max(root.scrollWidth - root.clientWidth, screen.scrollWidth - screen.clientWidth);
  });
}

/** Passes socket traffic through and lets the test add server events. Call before the page loads. */
async function injectable(page: Page) {
  let socket: { send(message: string): void } | undefined;
  await page.routeWebSocket((url) => url.pathname.startsWith("/socket.io/"), (route) => {
    const server = route.connectToServer();
    route.onMessage((message) => server.send(message));
    server.onMessage((message) => route.send(message));
    socket = route;
  });
  return (event: "simple:item_thrown" | "simple:throw_missed", data: object) =>
    socket!.send(`42${JSON.stringify([event, data])}`);
}

/** Every class move, then the four item and class pairs that have their own. */
const BLOCKS: ReadonlyArray<readonly [AvatarClass, ThrowableId]> = [
  ["warrior", "pie"],
  ["paladin", "pie"],
  ["oathbreaker", "pie"],
  ["cleric", "pie"],
  ["bard", "tomato"],
  ["ranger", "pie"],
  ["rogue", "pie"],
  ["sorcerer", "pie"],
  ["wizard", "pie"],
  ["monk", "pie"],
  ["monk", "mug"],
  ["bard", "pie"],
  ["sorcerer", "snowball"],
  ["ranger", "tomato"],
];
const ITEM_IDS: readonly ThrowableId[] = ["tomato", "pie", "snowball", "mug"];

interface Watched {
  /** Avatar boxes found over a card or a name row. */
  overlaps: string[];
  sideScroll: number;
  /** Pieces drawn on a target outside an avatar box, which is what clips them. */
  unclipped: number;
  /**
   * How many of each piece were seen. Not how many at once: on a busy computer
   * the first can be gone before the last appears.
   */
  items: number;
  moves: number;
  splats: number;
  marks: number;
  /** Reduced motion only: what moved, turned or faded. */
  motion: string[];
}

/** Looks at the table on every animation frame while `during` runs and until the table is clear. */
async function watchTable(page: Page, still: boolean, during: () => unknown): Promise<Watched> {
  await page.evaluate((still) => {
    const seen = {
      overlaps: new Set<string>(),
      sideScroll: 0,
      unclipped: 0,
      items: 0,
      moves: 0,
      splats: 0,
      marks: 0,
      motion: new Set<string>(),
    };
    const first = new WeakMap<Element, string>();
    const pieces = { items: "throw-item", moves: "throw-move", splats: "throw-splat", marks: "throw-mark" } as const;
    const counted = new WeakSet<Element>();
    const table = document.querySelector('[data-testid="simple-table"], [data-testid="phone-table"]')!;
    const screen = document.querySelector('[data-testid="simple-screen"]')!;
    let running = true;
    const look = () => {
      const seats = [...table.querySelectorAll('[data-testid="table-seat"], [data-testid="phone-seat"]')];
      const solids = seats.flatMap((s) => {
        const name = s.getAttribute("aria-label");
        const card = s.querySelector('[data-testid="seat-card-slot"]')?.firstElementChild;
        return [
          { what: `card of ${name}`, r: card?.getBoundingClientRect() },
          { what: `name of ${name}`, r: (s.querySelector('[data-testid="seat-name"]') ?? s.children[1]).getBoundingClientRect() },
        ];
      });
      for (const s of seats) {
        const box = s.querySelector('[data-testid="seat-avatar-box"]')!;
        const a = box.getBoundingClientRect();
        for (const { what, r } of solids) {
          if (!r) continue;
          const x = Math.min(a.right, r.right) - Math.max(a.left, r.left);
          const y = Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top);
          if (x > 0.5 && y > 0.5) {
            seen.overlaps.add(`${s.getAttribute("aria-label")} avatar over ${what}: ${Math.min(x, y).toFixed(1)}px`);
          }
        }
        if (still && window.getComputedStyle(box).transform !== "none") seen.motion.add("avatar box transform");
      }
      const root = document.documentElement;
      seen.sideScroll = Math.max(
        seen.sideScroll,
        root.scrollWidth - root.clientWidth,
        screen.scrollWidth - screen.clientWidth,
      );
      const landed = document.querySelectorAll(
        '[data-testid="throw-move"], [data-testid="throw-splat"], [data-testid="throw-mark"]',
      );
      for (const piece of landed) {
        const box = piece.closest('[data-testid="seat-avatar-box"]');
        if (!box || window.getComputedStyle(box).overflow !== "hidden") seen.unclipped++;
        if (!still) continue;
        for (const el of [piece, ...piece.querySelectorAll("*")]) {
          const style = window.getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const b = box!.getBoundingClientRect();
          const now = [style.transform, style.opacity, Math.round(r.x - b.x), Math.round(r.y - b.y), Math.round(r.width)].join(" ");
          const before = first.get(el);
          if (before === undefined) first.set(el, now);
          else if (before !== now) seen.motion.add(`${piece.getAttribute("data-testid")}: ${before} -> ${now}`);
        }
      }
      if (still) {
        for (const animation of document.getAnimations()) {
          const target = (animation.effect as { target?: Element | null } | null)?.target;
          if (animation.playState === "running" && target && table.contains(target)) {
            seen.motion.add(`running animation on ${target.getAttribute("data-testid") ?? target.className}`);
          }
        }
      }
      for (const kind of ["items", "moves", "splats", "marks"] as const) {
        for (const el of document.querySelectorAll(`[data-testid="${pieces[kind]}"]`)) {
          if (counted.has(el)) continue;
          counted.add(el);
          seen[kind]++;
        }
      }
    };
    const tick = () => {
      if (!running) return;
      look();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as unknown as { stopWatching: () => unknown }).stopWatching = () => {
      running = false;
      return { ...seen, overlaps: [...seen.overlaps], motion: [...seen.motion] };
    };
  }, still);

  await during();
  const drawn = page.locator(
    '[data-testid="throw-item"], [data-testid="throw-move"], [data-testid="throw-splat"], [data-testid="throw-mark"]',
  );
  await expect(drawn.first()).toBeAttached();
  await expect(drawn).toHaveCount(0, { timeout: 8000 });
  return page.evaluate(() => (window as unknown as { stopWatching: () => Watched }).stopWatching());
}

/** Every class move, then a hit on the rest, then misses, on a table of twelve. */
function throwsAtTwelve(send: Awaited<ReturnType<typeof injectable>>, seatIds: string[]) {
  let n = 0;
  /** Thrown from across the table, so throws come from both sides. */
  const thrown = (target: number, outcome: "hit" | "blocked", throwableId: ThrowableId, blockerClass?: AvatarClass) =>
    send("simple:item_thrown", {
      throwId: `e2e-${n++}`,
      fromId: seatIds[(target + 6) % 12],
      targetId: seatIds[target % 12],
      throwableId,
      outcome,
      blockerClass,
    });
  return {
    /** One block on every seat. */
    blocks: () => BLOCKS.slice(0, 12).forEach(([cls, item], i) => thrown(i, "blocked", item, cls)),
    /** The other two blocks, and a hit on each of the other ten seats. */
    rest: () => {
      BLOCKS.slice(12).forEach(([cls, item], i) => thrown(i, "blocked", item, cls));
      for (let i = 2; i < 12; i++) thrown(i, "hit", ITEM_IDS[i % 4]);
    },
    misses: () =>
      seatIds.forEach((targetId, i) => send("simple:throw_missed", { targetId, throwableId: ITEM_IDS[i % 4] })),
  };
}

/** A settled popover box: it zooms in as it opens. */
async function settledBox(el: Locator) {
  await el.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
  return (await el.boundingBox())!;
}

/** Page-absolute rectangles, so a scroll between two readings doesn't count as movement. */
async function rects(page: Page, selectors: string[]): Promise<number[][]> {
  return page.evaluate(
    (list) =>
      list.map((selector) => {
        const r = document.querySelector(selector)!.getBoundingClientRect();
        return [r.x + window.scrollX, r.y + window.scrollY, r.width, r.height].map(Math.round);
      }),
    selectors,
  );
}

test.describe("Simple table throwing", () => {
  let bots: Bot[] = [];
  test.afterEach(() => disconnectAll(bots));

  /** A started round: the host in the browser and `count` voting bots, none voted yet. */
  async function table(
    page: Page,
    lobbyName: string,
    specs: BotSpec[] = voterSpecs(3),
    beforeStart?: (lobbyId: string) => Promise<void>,
  ): Promise<{ lobbyId: string }> {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName });
    bots = await addBots(BASE, lobbyId, specs);
    await beforeStart?.(lobbyId);
    await startRound(page);
    await expect(page.getByTestId("table-seat")).toHaveCount(specs.length + 1, { timeout: 15000 });
    return { lobbyId };
  }

  test("a thrown tomato flies, splats on the target and goes", async ({ page }) => {
    test.setTimeout(120_000);
    await withMotion(page);
    await table(page, "Flight");
    const [target, other] = bots;
    target.vote(5);
    other.vote(5);
    await hostVotes(page);

    const dialog = await openThrow(page, target);
    await expectReady(dialog);
    // Watch for the item before the click: it is only in the air for 650 ms.
    const inFlight = page.getByTestId("throw-layer").getByTestId("throw-item").waitFor({ state: "attached" });
    await dialog.getByRole("button", { name: `Throw tomato at ${target.name}` }).click();
    await inFlight;
    await expect(dialog).toBeHidden();

    const splat = avatarBox(page, target.playerId).getByTestId("throw-splat");
    await expect(splat).toBeVisible();
    await expect(announcement(page)).toHaveText(`Your tomato hit ${target.name}.`);
    await expect(splat).toHaveCount(0, { timeout: 5000 });
  });

  test("greyed items say why", async ({ page }) => {
    test.setTimeout(120_000);
    await table(page, "Reasons");
    const [voted, unvoted, away] = bots;
    voted.vote(5);
    away.vote(5);

    let dialog = await openThrow(page, voted);
    await expectGreyed(dialog, "Vote to throw");
    await closePopover(page);

    await hostVotes(page);
    dialog = await openThrow(page, unvoted);
    await expectGreyed(dialog, "Still voting");
    await closePopover(page);

    away.disconnect();
    dialog = await openThrow(page, away);
    await expectGreyed(dialog, "Away");
    await closePopover(page);

    await throwFromPopover(page, voted, "tomato");
    dialog = await openThrow(page, voted);
    await expectGreyed(dialog, "One moment…");
    await expectReady(dialog);
    await closePopover(page);

    const throwing = page.getByRole("button", { name: "Throwing" });
    await throwing.click();
    await expect(throwing).toHaveAttribute("aria-pressed", "false");
    dialog = await openThrow(page, voted);
    await expectGreyed(dialog, "Throwing is off");
    await closePopover(page);

    await throwing.click();
    await expect(throwing).toHaveAttribute("aria-pressed", "true");
    dialog = await openThrow(page, voted);
    await expectReady(dialog);
  });

  test("throwing closes while the cards flip, then works in discussion", async ({ page }) => {
    test.setTimeout(120_000);
    await table(page, "Discuss");
    bots.forEach((b) => b.vote(5));
    await hostVotes(page);
    const host = await page
      .locator("[data-player-id]", { has: page.locator('[aria-label="Host, your seat"]') })
      .getAttribute("data-player-id");

    await reveal(page);
    const dialog = await openThrow(page, bots[0]);
    await expectGreyed(dialog, "Cards flipping");
    await expectReady(dialog, 3000);
    await closePopover(page);

    bots[1].throwAt(host!, "snowball");
    await expect(avatarBox(page, host!).getByTestId("throw-splat")).toBeVisible();
  });

  // Check: a non-thrower's DOM and events cannot tell an opted-out player from
  // anyone else.
  test("a throw at an opted-out player looks like a miss to the thrower and nothing to others", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    await withMotion(page);
    let watcher!: Awaited<ReturnType<typeof joinAsSpectator>>;
    await table(page, "OptOut", voterSpecs(3), async (lobbyId) => {
      watcher = await joinAsSpectator(browser, lobbyId, "Watcher");
    });
    try {
      const [shy, open, thrower] = bots;
      shy.setAllowThrows(false);
      bots.forEach((b) => b.vote(5));
      await hostVotes(page);
      await expect(watcher.page.getByTestId("table-seat")).toHaveCount(4);
      await expect(watcher.page.getByTestId("seat-card-slot").locator('[data-state="hidden"]')).toHaveCount(4);

      // Counts every DOM change to the opted-out seat in the other browser.
      await seat(watcher.page, shy.playerId).evaluate((el) => {
        const w = window as unknown as { seatChanges: number };
        w.seatChanges = 0;
        new MutationObserver((records) => {
          // The idle animation steps the sprite sheet all the time; nothing else may change.
          w.seatChanges += records.filter((r) => !(r.target as Element).classList?.contains("sprite-renderer")).length;
        }).observe(el, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      });

      await throwFromPopover(page, shy, "pie");
      await expect(announcement(page)).toHaveText(`Your pie missed ${shy.name}.`);
      await expect(page.getByTestId("throw-item")).toHaveCount(0);
      await expect(splats(page)).toHaveCount(0);

      // A later throw at someone else arrives after anything the miss could have sent.
      thrower.throwAt(open.playerId, "tomato");
      await expect(avatarBox(watcher.page, open.playerId).getByTestId("throw-splat")).toBeVisible();
      expect(watcher.frames.some((f) => f.includes("simple:item_thrown"))).toBe(true);
      expect(watcher.frames.filter((f) => f.includes("simple:throw_missed"))).toEqual([]);
      expect(watcher.frames.filter((f) => f.includes('"pie"'))).toEqual([]);
      expect(await watcher.page.evaluate(() => (window as unknown as { seatChanges: number }).seatChanges)).toBe(0);
      await expect(avatarBox(watcher.page, shy.playerId).getByTestId("throw-splat")).toHaveCount(0);
    } finally {
      await watcher.context.close();
    }
  });

  test("a spectator throws without voting, and the bench offers no items", async ({ page, browser }) => {
    test.setTimeout(120_000);
    let watcher!: Awaited<ReturnType<typeof joinAsSpectator>>;
    await table(page, "Bench", voterSpecs(3), async (lobbyId) => {
      watcher = await joinAsSpectator(browser, lobbyId, "Watcher");
    });
    try {
      const target = bots[0];
      target.vote(5);

      const dialog = await openThrow(watcher.page, target);
      await expectReady(dialog);
      await dialog.getByRole("button", { name: `Throw mug at ${target.name}` }).click();
      await expect(announcement(watcher.page)).toHaveText(`Your mug hit ${target.name}.`);
      await expect(avatarBox(page, target.playerId).getByTestId("throw-splat")).toBeVisible();

      const bench = page.locator('section[aria-label="Watching"]');
      await bench.getByRole("button", { name: "Show full name: Watcher" }).click();
      await expect(page.getByTestId("seat-fullname")).toHaveText("Watcher");
      await expect(page.getByRole("button", { name: /^Throw (tomato|pie|snowball|mug)/ })).toHaveCount(0);
    } finally {
      await watcher.context.close();
    }
  });

  test("finishing the last ticket names the Tomato Magnet", async ({ page, browser }) => {
    test.setTimeout(120_000);
    // Auto can step down to Low on a busy computer, and Low keeps one splat.
    await withMotion(page);
    let watcher!: Awaited<ReturnType<typeof joinAsSpectator>>;
    await table(page, "Title", voterSpecs(3), async (lobbyId) => {
      watcher = await joinAsSpectator(browser, lobbyId, "Watcher");
    });
    try {
      const [magnet, other, third] = bots;
      bots.forEach((b) => b.vote(5));
      await hostVotes(page);

      // Three throwers, so no one waits for their own cooldown.
      other.throwAt(magnet.playerId, "tomato");
      third.throwAt(magnet.playerId, "pie");
      await throwFromPopover(page, magnet, "mug");
      magnet.throwAt(other.playerId, "snowball");
      // Three hits, but High keeps only two splats on one avatar.
      await expect(avatarBox(page, magnet.playerId).getByTestId("throw-splat")).toHaveCount(2);
      await expect(avatarBox(page, other.playerId).getByTestId("throw-splat")).toHaveCount(1);

      await reveal(page);
      const advance = page.getByRole("button", { name: "Advance Now" });
      await expect(advance).toBeEnabled();
      await advance.click({ force: true });

      for (const viewer of [page, watcher.page]) {
        await expect(viewer.getByText("Tomato Magnet")).toBeVisible({ timeout: 20000 });
        await expect(viewer.getByText(magnet.name, { exact: true })).toBeVisible();
        await expect(viewer.getByText("hit 3 times", { exact: true })).toBeVisible();
      }
    } finally {
      await watcher.context.close();
    }
  });

  // Check (small avatars): tapping anywhere in the avatar hit area opens that
  // seat's popover; tapping the card or "⋯" does not.
  test("a narrow desktop window: the whole tap area of a small avatar opens the popover", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 780, height: 800 });
    await table(page, "TapArea", TWELVE);
    botsVote(bots, 5);
    await hostVotes(page);
    await expect(page.getByTestId("seat-card-slot").locator('[data-state="hidden"]')).toHaveCount(12);
    const anyThrow = page.getByRole("dialog", { name: /^Throw at/ });
    for (const bot of bots) {
      const hit = seat(page, bot.playerId).getByTestId("seat-avatar-hit");
      // Centred, so the sticky host bar never covers the seat.
      await hit.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const area = (await hit.boundingBox())!;
      // Firefox reports 43.99998 for 44.
      expect(area.width).toBeCloseTo(44, 1);
      expect(area.height).toBeCloseTo(44, 1);
      // 4px in: a compact card starts 42px along, and Chromium snaps a point
      // 1px short of an edge onto it (UI-SPEC: the compact target is 42 x 44).
      for (const [dx, dy] of [[4, 4], [40, 4], [4, 40], [40, 40]]) {
        await clickPoint(page, area.x + dx, area.y + dy);
        await expect(popover(page, bot.name), `${bot.name} corner ${dx},${dy}`).toBeVisible();
        await closePopover(page);
      }
      const card = (await seat(page, bot.playerId).locator('[data-testid="seat-card-slot"] [data-state]').boundingBox())!;
      await clickPoint(page, card.x + card.width / 2, card.y + card.height / 2);
      await expect(anyThrow, `${bot.name} card`).toHaveCount(0);
      await seat(page, bot.playerId).getByTestId("seat-actions").getByRole("button").click();
      await expect(page.getByRole("menu")).toBeVisible();
      await expect(anyThrow, `${bot.name} actions`).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
  });

  for (const vp of VIEWPORTS) {
    const size = `${vp.w}x${vp.h}`;

    test(`layout ${size}: popover, tap area, host bar, hint and layer`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await table(page, "Layout", TWELVE);
      expect(await sideScroll(page), "no horizontal scroll").toBe(0);

      // Check: the throw layer covers the table exactly, and mounted or
      // unmounted it moves nothing.
      const layerMoves = await page.evaluate(() => {
        const table = document.querySelector('[data-testid="simple-table"]')!;
        const layer = table.querySelector('[data-testid="throw-layer"]')!;
        const read = () =>
          JSON.stringify(
            [table, table.querySelector('[data-testid="table-seat"]')!].map((el) => el.getBoundingClientRect()),
          );
        const [box, cover] = [table, layer].map((el) => el.getBoundingClientRect());
        const gaps = [cover.left - box.left, cover.top - box.top, box.right - cover.right, box.bottom - cover.bottom];
        if (gaps.some((gap) => Math.abs(gap) > 1)) return { gaps };
        const mounted = read();
        const next = layer.nextSibling;
        layer.remove();
        const unmounted = read();
        table.insertBefore(layer, next);
        return mounted === unmounted ? null : [mounted, unmounted];
      });
      expect(layerMoves, "the layer fits the table and moves nothing").toBeNull();

      // Check: popover fully on screen, four 44px buttons on one row inside the
      // border, no horizontal scroll. A top, a bottom and a side seat.
      const ids = new Set(bots.map((b) => b.playerId));
      const seats = (
        await page.locator("[data-player-id]").evaluateAll((els) =>
          els.map((el) => {
            const r = el.firstElementChild!.getBoundingClientRect();
            return { id: (el as HTMLElement).dataset.playerId!, x: r.x, y: r.y };
          }),
        )
      ).filter((s) => ids.has(s.id));
      const pick = (by: (a: (typeof seats)[number], b: (typeof seats)[number]) => number) =>
        bots.find((b) => b.playerId === [...seats].sort(by)[0].id)!;
      for (const target of [pick((a, b) => a.y - b.y), pick((a, b) => b.y - a.y), pick((a, b) => a.x - b.x)]) {
        const dialog = await openThrow(page, target);
        const box = await settledBox(dialog);
        expect(box.x, `${target.name} popover left`).toBeGreaterThanOrEqual(0);
        expect(box.y, `${target.name} popover top`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${target.name} popover right`).toBeLessThanOrEqual(vp.w);
        expect(box.y + box.height, `${target.name} popover bottom`).toBeLessThanOrEqual(vp.h);
        const buttons = [];
        for (const button of await items(dialog).all()) buttons.push((await button.boundingBox())!);
        expect(buttons).toHaveLength(4);
        for (const b of buttons) {
          expect(b.width).toBeGreaterThanOrEqual(43.5);
          expect(b.height).toBeGreaterThanOrEqual(43.5);
          expect(Math.abs(b.y - buttons[0].y), "one row").toBeLessThan(1);
          expect(b.x).toBeGreaterThan(box.x);
          expect(b.x + b.width).toBeLessThan(box.x + box.width);
        }
        expect(await sideScroll(page), "no horizontal scroll with the popover open").toBe(0);
        await closePopover(page);
      }

      // Check: host bar height is the same with and without the switch.
      const heights = await page.getByRole("navigation", { name: "Host controls" }).evaluate((bar) => {
        const button = bar.querySelector('[aria-label^="Throwing"]')!;
        const withSwitch = bar.getBoundingClientRect().height;
        const next = button.nextSibling;
        button.remove();
        const without = bar.getBoundingClientRect().height;
        bar.insertBefore(button, next);
        return { withSwitch, without };
      });
      expect(heights.withSwitch).toBe(heights.without);

      // Check: status line, table and hand do not move when the hint appears or goes.
      const still = [
        '[data-testid="simple-announcement"]',
        '[data-testid="simple-table"]',
        '[data-testid="table-oval"]',
        ".score-hand-card",
      ];
      const hint = page.getByText("Waiting? Tap a teammate to throw something.");
      const waiting = page.getByText("Waiting for the others…");
      await hostVotes(page);
      await expect(waiting).toBeVisible();
      const statusLine = page.locator('p[aria-live="polite"]').first();
      const before = [await rects(page, still), await statusLine.boundingBox()] as const;
      bots[0].vote(5);
      await expect(hint).toBeVisible();
      expect(await rects(page, still), "nothing moves when the hint shows").toEqual(before[0]);
      expect((await statusLine.boundingBox())!.height).toBe(before[1]!.height);
      await throwFromPopover(page, bots[0], "tomato");
      await expect(waiting).toBeVisible();
      await expect(splats(page)).toHaveCount(1);
      expect(await rects(page, still), "nothing moves when the hint goes").toEqual(before[0]);

      botsVote(bots.slice(1), 5);
      await expect(page.getByTestId("seat-card-slot").locator('[data-state="hidden"]')).toHaveCount(12);

      // The host's widest view: revealed, with Finalize ticket in the bar.
      await reveal(page);
      bots[1].revote(8);
      await expect(page.getByRole("button", { name: "Finalize ticket" })).toBeVisible();
      expect(await sideScroll(page), "no horizontal scroll once revealed").toBe(0);
    });

    /** Twelve voters with cards down, and a way to add server events. */
    async function fullTable(page: Page) {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      const send = await injectable(page);
      await table(page, "Moves", TWELVE);
      botsVote(bots, 5);
      await hostVotes(page);
      await expect(page.getByTestId("seat-card-slot").locator('[data-state="hidden"]')).toHaveCount(12);
      const seatIds = await page
        .locator("[data-player-id]")
        .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.playerId!));
      return throwsAtTwelve(send, seatIds);
    }

    // Check: no splat, pose, effect, item fate, stopped item or mark overlaps a
    // card or nameplate, and no horizontal scroll, including during a miss.
    test(`class moves ${size}: every hit, block and miss stays clear of cards and names`, async ({ page }) => {
      test.setTimeout(120_000);
      await withMotion(page);
      const inject = await fullTable(page);

      const blocks = await watchTable(page, false, inject.blocks);
      expect(blocks.moves, "moves seen").toBe(12);
      const rest = await watchTable(page, false, inject.rest);
      expect(rest.moves).toBe(2);
      expect(rest.splats).toBe(10);
      const misses = await watchTable(page, false, inject.misses);
      expect(misses.items, "misses in the air").toBe(12);
      for (const seen of [blocks, rest, misses]) {
        expect(seen.overlaps).toEqual([]);
        expect(seen.unclipped).toBe(0);
        expect(seen.sideScroll, "no horizontal scroll").toBe(0);
      }
    });

    // Check: with reduced motion, no element translates, rotates or fades for a
    // hit, miss or block.
    test(`reduced motion ${size}: hits, blocks and misses appear and go without moving`, async ({ page }) => {
      test.setTimeout(120_000);
      // High, because Low draws only some of the ten splats; then reduced motion.
      await withMotion(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const inject = await fullTable(page);

      const blocks = await watchTable(page, true, inject.blocks);
      expect(blocks.moves).toBe(12);
      expect(blocks.marks).toBe(12);
      const rest = await watchTable(page, true, inject.rest);
      expect(rest.splats).toBe(10);
      const misses = await watchTable(page, true, inject.misses);
      expect(misses.marks, "miss marks").toBe(12);
      for (const seen of [blocks, rest, misses]) {
        expect(seen.items, "nothing flies").toBe(0);
        expect(seen.motion).toEqual([]);
        expect(seen.sideScroll).toBe(0);
      }
    });

    test(`a11y ${size}: popover and switched-off table pass axe, and a throw works by keyboard`, async ({
      page,
      makeAxeBuilder,
    }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await table(page, "A11y", TWELVE);
      botsVote(bots, 5);
      await hostVotes(page);
      await expect(page.getByTestId("seat-card-slot").locator('[data-state="hidden"]')).toHaveCount(12);
      const blocking = async (...include: string[]) => {
        let axe = makeAxeBuilder();
        for (const selector of ['[data-testid="simple-screen"]', ...include]) axe = axe.include(selector);
        return filterBlockingViolations((await axe.analyze()).violations).map(formatViolation);
      };

      // Keyboard only: Tab to a nameplate, Enter, arrow to the mug, Enter. From
      // a fresh load: after voting, Tab carries on from the hand towards the
      // third-party music frame at the end of the page, which holds it for dozens
      // of presses in Firefox.
      await page.reload();
      await expect(page.getByTestId("seat-card-slot").locator('[data-state="hidden"]')).toHaveCount(12);
      const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
      let label = "";
      for (let i = 0; i < 80 && !label.endsWith("Show name and throw"); i++) {
        await page.keyboard.press("Tab");
        label = await focused();
      }
      const target = bots.find((b) => label === `${b.name}. Show name and throw`)!;
      expect(target, "Tab reaches a nameplate").toBeTruthy();
      await page.keyboard.press("Enter");
      const dialog = popover(page, target.name);
      await expect(dialog.getByRole("button", { name: `Throw tomato at ${target.name}` })).toBeFocused();
      await settledBox(dialog);
      // The popover is outside the screen element, so it is included by itself.
      expect(await blocking('[role="dialog"]'), "popover open").toEqual([]);
      for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
      await expect(dialog.getByRole("button", { name: `Throw mug at ${target.name}` })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(dialog).toBeHidden();
      await expect(announcement(page)).toHaveText(`Your mug hit ${target.name}.`);
      await expect(seat(page, target.playerId).getByTestId("seat-nameplate")).toBeFocused();

      const throwing = page.getByRole("button", { name: "Throwing" });
      await throwing.click();
      await expect(throwing).toHaveAttribute("aria-pressed", "false");
      expect(await blocking(), "switch off").toEqual([]);
    });
  }

  // Phase 67: phones have their own table, one panel for each player, and "+N" for
  // whoever has no seat.
  test.describe("on a phone", () => {
    const phoneSeat = (page: Page, bot: Bot) => page.locator(`[data-testid="phone-seat"][data-player-id="${bot.playerId}"]`);
    const heroBox = (page: Page, bot: Bot) => phoneSeat(page, bot).getByTestId("seat-avatar-box");
    const why = (panel: Locator) => panel.getByTestId("throw-reason");

    /** A started round on a phone, with everyone's seat or "+N" in place. */
    async function phoneTable(page: Page, size: PhoneSize, specs: BotSpec[], seats = specs.length + 1): Promise<void> {
      await page.setViewportSize({ width: size.width, height: size.height });
      const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Phone" });
      bots = await addBots(BASE, lobbyId, specs);
      await startRound(page);
      await turnTo(page, size);
      await expect(page.getByTestId("phone-seat")).toHaveCount(seats, { timeout: 15000 });
    }

    async function openPanel(page: Page, bot: Bot): Promise<Locator> {
      await tapsCount(page);
      await phoneSeat(page, bot).click();
      const panel = page.getByRole("dialog", { name: bot.name, exact: true });
      await expect(panel).toBeVisible();
      await tapsCount(page);
      return panel;
    }

    /** Whether every splat lies inside its hero box, or the 28px box of a "+N". */
    const splatsOutside = (page: Page) =>
      splats(page).evaluateAll((all) =>
        all.flatMap((splat) => {
          const box = splat.closest('[data-testid="seat-avatar-box"]');
          if (!box) return ["a splat outside every box"];
          const [s, b] = [splat.getBoundingClientRect(), box.getBoundingClientRect()];
          const by = Math.max(b.left - s.left, b.top - s.top, s.right - b.right, s.bottom - b.bottom);
          return by > 1 ? [`a splat sticks out by ${by}px`] : [];
        }),
      );

    for (const size of [UPRIGHT, SIDEWAYS]) {
      test(`${size.name}: the player panel, the hint, and a throw by hand and by keyboard`, async ({ page, makeAxeBuilder }) => {
        test.setTimeout(120_000);
        await withMotion(page);
        await phoneTable(page, size, voterSpecs(3).map((spec) => ({ ...spec, name: `${spec.name} Longname Here` })));
        const [voted, unvoted] = bots;
        const hint = page.getByTestId("throw-hint");
        voted.vote(5);
        await expect(hint).toHaveCount(0);
        await castVote(page, "5");
        await expect(hint).toHaveText("Waiting? Tap a player to throw something.");

        let panel = await openPanel(page, unvoted);
        await expect(why(panel)).toHaveText("Still voting");
        for (const item of await items(panel).all()) await expect(item).toHaveAttribute("aria-disabled", "true");
        await page.keyboard.press("Escape");
        await expect(panel).toHaveCount(0);
        await expect(hint).toBeVisible();

        panel = await openPanel(page, voted);
        await expect(panel.getByRole("heading")).toHaveText(voted.name);
        await expect(why(panel)).toHaveText("");
        await expect(items(panel)).toHaveCount(4);
        await settledBox(panel);
        for (const item of await items(panel).all()) {
          await expect(item).not.toHaveAttribute("aria-disabled", "true");
          const box = (await item.boundingBox())!;
          // Firefox reports 43.99998 for 44.
          expect(box.width).toBeGreaterThanOrEqual(55.95);
          expect(box.height).toBeGreaterThanOrEqual(43.95);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(size.width);
          expect(box.y + box.height).toBeLessThanOrEqual(size.height);
        }
        const axe = await makeAxeBuilder().include('[data-testid="player-panel"]').analyze();
        expect(filterBlockingViolations(axe.violations).map(formatViolation), "panel open").toEqual([]);

        // Watch for the item before the tap: it is only in the air for 650 ms.
        const inFlight = page.getByTestId("throw-layer").getByTestId("throw-item").waitFor({ state: "attached" });
        await panel.getByRole("button", { name: `Throw tomato at ${voted.name}` }).click();
        await inFlight;
        await expect(panel).toHaveCount(0);
        await expect(heroBox(page, voted).getByTestId("throw-splat")).toBeVisible();
        expect(await splatsOutside(page)).toEqual([]);
        await expect(splats(page)).toHaveCount(1);
        await expect(announcement(page)).toHaveText(`Your tomato hit ${voted.name}.`);
        await expect(hint).toHaveCount(0);

        // By keyboard, once the pause between throws is over.
        await phoneSeat(page, voted).focus();
        await page.keyboard.press("Enter");
        await expect(panel).toBeVisible();
        await expect(why(panel)).toHaveText("");
        await items(panel).first().focus();
        for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
        await expect(panel.getByRole("button", { name: `Throw mug at ${voted.name}` })).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(panel).toHaveCount(0);
        await expect(announcement(page)).toHaveText(`Your mug hit ${voted.name}.`);
        await expect(phoneSeat(page, voted)).toBeFocused();
        await expect(hint).toHaveCount(0);
      });

      // CI has 30 minutes for every spec in both browsers, so it runs these two upright only.
      const local = !process.env.CI || size === UPRIGHT;

      async function twelve(page: Page) {
        const send = await injectable(page);
        await phoneTable(page, size, TWELVE);
        await castVote(page, "5");
        botsVote(bots, 5);
        await expect(page.getByTestId("seat-card-slot").locator('[data-state="hidden"]')).toHaveCount(12);
        const seatIds = await page
          .getByTestId("phone-seat")
          .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.playerId!));
        return throwsAtTwelve(send, seatIds);
      }

      test(`${size.name}: every hit, block and miss stays on its hero`, async ({ page }) => {
        test.skip(!local, "CI runs the upright size only");
        test.setTimeout(120_000);
        await withMotion(page);
        const inject = await twelve(page);
        const blocks = await watchTable(page, false, inject.blocks);
        expect(blocks.moves, "moves seen").toBe(12);
        const rest = await watchTable(page, false, inject.rest);
        expect(rest.moves).toBe(2);
        expect(rest.splats).toBe(10);
        const misses = await watchTable(page, false, inject.misses);
        expect(misses.items, "misses in the air").toBe(12);
        for (const seen of [blocks, rest, misses]) {
          expect(seen.overlaps).toEqual([]);
          expect(seen.unclipped).toBe(0);
          expect(seen.sideScroll).toBe(0);
        }
      });

      test(`${size.name}, reduced motion: hits, blocks and misses appear and go without moving`, async ({ page }) => {
        test.skip(!local, "CI runs the upright size only");
        test.setTimeout(120_000);
        // High, because Low draws only some of the ten splats; then reduced motion.
        await withMotion(page);
        await page.emulateMedia({ reducedMotion: "reduce" });
        const inject = await twelve(page);
        const blocks = await watchTable(page, true, inject.blocks);
        expect(blocks.moves).toBe(12);
        expect(blocks.marks).toBe(12);
        const rest = await watchTable(page, true, inject.rest);
        expect(rest.splats).toBe(10);
        const misses = await watchTable(page, true, inject.misses);
        expect(misses.marks, "miss marks").toBe(12);
        for (const seen of [blocks, rest, misses]) {
          expect(seen.items, "nothing flies").toBe(0);
          expect(seen.motion).toEqual([]);
          expect(seen.unclipped).toBe(0);
        }
      });
    }

    test('16 and 16: a throw at a player behind "+N" lands on that button', async ({ page }) => {
      test.setTimeout(150_000);
      await withMotion(page);
      await phoneTable(page, UPRIGHT, botSpecs(32, false, false, { developers: 16, qa: 16 }), 14);
      const [shy, hidden] = bots.slice(-2);
      for (const bot of [shy, hidden]) await expect(phoneSeat(page, bot)).toHaveCount(0);
      shy.setAllowThrows(false);
      botsVote(bots, 5);
      await castVote(page, "5");
      await expect(page.locator('[data-testid="team-label"][data-team="qa"]')).toHaveText("QA 16/16");
      const more = page.locator('[data-testid="more-seat"][data-throw-overflow="qa"]');

      const throwAtHidden = async (bot: Bot, item: string) => {
        await tapsCount(page);
        await more.click();
        const list = page.getByTestId("players-list");
        await expect(list).toBeVisible();
        await tapsCount(page);
        await list.getByRole("button", { name: `${bot.name}, Voted`, exact: true }).click();
        const panel = page.getByRole("dialog", { name: bot.name, exact: true });
        await expect(panel).toBeVisible();
        await expect(why(panel)).toHaveText("");
        await tapsCount(page);
        await panel.getByRole("button", { name: `Throw ${item} at ${bot.name}` }).click();
      };

      for (const size of [UPRIGHT, SIDEWAYS]) {
        await turnTo(page, size);
        await throwAtHidden(hidden, "tomato");
        await expect(more.getByTestId("throw-splat"), size.name).toHaveCount(1);
        await expect(splats(page), "nowhere else").toHaveCount(1);
        expect(await splatsOutside(page)).toEqual([]);
        await expect(announcement(page)).toHaveText(`Your tomato hit ${hidden.name}.`);
        await expect(splats(page)).toHaveCount(0, { timeout: 8000 });
      }

      // An opted-out player looks like any other miss: the item flies past, or with
      // reduced motion shows the miss mark, and nothing else.
      const missAtShy = async (piece: "throw-item" | "throw-mark") => {
        const seen = await watchTable(page, false, async () => {
          const shown = page.getByTestId(piece).waitFor({ state: "attached" });
          await throwAtHidden(shy, "pie");
          await shown;
        });
        const { items: flying, moves, splats: hits, marks } = seen;
        return { flying, moves, hits, marks };
      };
      expect(await missAtShy("throw-item")).toEqual({ flying: 1, moves: 0, hits: 0, marks: 0 });
      await expect(announcement(page)).toHaveText(`Your pie missed ${shy.name}.`);
      // The page reads this preference once, when it loads.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload();
      await expect(page.getByTestId("phone-seat")).toHaveCount(14, { timeout: 15000 });
      const inMore = more.locator('[data-testid="throw-mark"][data-mark="miss"]').waitFor({ state: "attached" });
      expect(await missAtShy("throw-mark")).toEqual({ flying: 0, moves: 0, hits: 0, marks: 1 });
      await inMore;
    });

    test("a spectator's throw starts at the watching button", async ({ page }) => {
      test.setTimeout(120_000);
      await withMotion(page);
      await phoneTable(page, UPRIGHT, [...voterSpecs(3), { name: "Watcher", team: "spectators" }], 4);
      const watcher = bots[3];
      const target = bots[0];
      target.vote(5);
      await expect(phoneSeat(page, target)).toHaveAccessibleName(/has voted/);
      for (const size of [UPRIGHT, SIDEWAYS]) {
        await turnTo(page, size);
        // The item's place in the moment it is added, before its first step.
        const start = page.evaluate(
          () =>
            new Promise<{ x: number; y: number }>((resolve) => {
              const observer = new MutationObserver(() => {
                const item = document.querySelector('[data-testid="throw-item"]');
                if (!item) return;
                observer.disconnect();
                const r = item.getBoundingClientRect();
                resolve({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
              });
              observer.observe(document.body, { childList: true, subtree: true });
            }),
        );
        // Answered only once the observer is there.
        await page.evaluate(() => true);
        watcher.throwAt(target.playerId, "tomato");
        const from = await start;
        const button = (await page.getByTestId("watching-button").boundingBox())!;
        expect(Math.abs(from.x - (button.x + button.width / 2)), `${size.name} x`).toBeLessThanOrEqual(3);
        expect(Math.abs(from.y - (button.y + button.height / 2)), `${size.name} y`).toBeLessThanOrEqual(3);
        await expect(heroBox(page, target).getByTestId("throw-splat")).toBeVisible();
        await expect(splats(page)).toHaveCount(0, { timeout: 8000 });
      }
    });

    test("a splat stays on its hero when the cards close and the table grows", async ({ page }) => {
      test.setTimeout(120_000);
      await withMotion(page);
      await phoneTable(page, UPRIGHT, voterSpecs(7));
      const target = bots[0];
      target.vote(5);
      await castVote(page, "5");
      await page.getByTestId("voted-line").click();
      const keep = page.getByTestId("keep-vote");
      await expect(keep).toBeVisible();
      const table = page.getByTestId("table-area");
      const before = (await table.boundingBox())!.height;

      const panel = await openPanel(page, target);
      await panel.getByRole("button", { name: `Throw snowball at ${target.name}` }).click();
      const splat = heroBox(page, target).getByTestId("throw-splat");
      await expect(splat).toBeVisible();
      const id = await splat.getAttribute("data-throw-id");
      // A key press, because taps do not count for half a second after the panel.
      await keep.press("Enter");
      await expect.poll(async () => (await table.boundingBox())!.height).toBeGreaterThan(before + 10);
      await expect(splat).toHaveAttribute("data-throw-id", id!);
      expect(await splatsOutside(page)).toEqual([]);
    });
  });
});
