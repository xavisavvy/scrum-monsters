import type { Browser, Locator, Page } from "@playwright/test";
import { test, expect } from "./helpers/a11y-fixture";
import { seedName, seedTutorialSeen } from "./helpers/solo-battle";
import {
  addBots,
  disconnectAll,
  startRound,
  startSimpleTable,
  type Bot,
  type BotSpec,
} from "./helpers/simple-table";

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
      await expect(avatarBox(page, magnet.playerId).getByTestId("throw-splat")).toHaveCount(3);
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
});
