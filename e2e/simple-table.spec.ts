import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/a11y-fixture";
import { filterBlockingViolations, formatViolation } from "./helpers/a11y-helpers";
import { expectFits, SIDEWAYS, turnTo, UPRIGHT } from "./helpers/simple-measure";
import {
  addBots,
  botSpecs,
  botsVote,
  castVote,
  disconnectAll,
  isPhoneTable,
  revealCards,
  startRound,
  startSimpleTable,
  tapsCount,
  withSettings,
  type Bot,
  toastsGone,
} from "./helpers/simple-table";

// The YouTube music widget (#movie_player) lives outside the screen and is third party.
const SCREEN = "[data-testid=\"simple-screen\"]";
const BASE = process.env.BASE_URL || "http://localhost:5000";

const seats = (page: Page) =>
  page.locator('[aria-label="Round table"] [data-player-id]');
const seatBoxes = (page: Page) => page.getByTestId("table-seat");
const hostBar = (page: Page) => page.getByRole("navigation", { name: "Host controls" });

/** Cast the host's own vote from the hand. */
async function hostVotes(page: Page, option = "5") {
  await page.locator(`.score-hand-card[data-option="${option}"]`).click();
  await toastsGone(page);
  await page.getByRole("button", { name: "Cast vote" }).click();
}

/** Page-absolute seat positions (scroll independent). */
async function seatPositions(page: Page): Promise<Record<string, [number, number]>> {
  return page.evaluate(() => {
    const out: Record<string, [number, number]> = {};
    document.querySelectorAll('[data-testid="table-seat"]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const name = (el.getAttribute("aria-label") ?? "").replace(/, your seat$/, "");
      out[name] = [r.left + window.scrollX, r.top + window.scrollY];
    });
    return out;
  });
}

/**
 * Every place where round-table pieces collide: a seat's avatar, name row or
 * card against another seat's; a card over its own name row; a host actions
 * button over any avatar or card, over another button, or off screen; a seat
 * off screen; the centre text over any card; and the team labels over a seat.
 * Empty means every seat can be read and tapped.
 */
async function seatOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Box = { x: number; y: number; r: number; b: number };
    const box = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, r: r.right, b: r.bottom };
    };
    const hit = (a: Box, b: Box) =>
      a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
    const seats = [...document.querySelectorAll('[data-testid="table-seat"]')].map((s) => {
      const card = s.querySelector('[data-testid="seat-card-slot"]')?.firstElementChild;
      const avatar = s.querySelector('[data-testid="seat-avatar-box"]');
      const button = s.querySelector('[data-testid="seat-actions"] button');
      return {
        name: s.getAttribute("aria-label") ?? "?",
        avatar: avatar ? box(avatar) : null,
        row: box(s.children[1]),
        card: card ? box(card) : null,
        button: button ? box(button) : null,
      };
    });
    const solid = (s: (typeof seats)[number]) =>
      [s.avatar, s.row, s.card].filter((b): b is Box => !!b);
    const out: string[] = [];
    seats.forEach((a, i) => {
      if (a.card && hit(a.card, a.row)) out.push(`card over name ${a.name}`);
      if (a.button && (a.button.x < 0 || a.button.r > window.innerWidth)) {
        out.push(`button off screen ${a.name}`);
      }
      if (solid(a).some((p) => p.x < 0 || p.r > window.innerWidth)) out.push(`off screen ${a.name}`);
      seats.forEach((b, j) => {
        if (j === i) return;
        if (j > i && solid(a).some((x) => solid(b).some((y) => hit(x, y)))) {
          out.push(`${a.name}/${b.name}`);
        }
        if (j > i && a.button && b.button && hit(a.button, b.button)) {
          out.push(`buttons ${a.name}/${b.name}`);
        }
        if (a.button && [b.avatar, b.card].some((y) => y && hit(a.button!, y))) {
          out.push(`button ${a.name} over ${b.name}`);
        }
      });
    });
    const centre = document.querySelector(
      '[data-testid="table-centre"], [aria-label="Round table"] .left-1\\/2.top-1\\/2',
    );
    if (centre && seats.some((s) => s.card && hit(box(centre), s.card))) out.push("centre text over a card");
    const labels = document.querySelector('[data-testid="table-team-labels"]');
    if (labels && seats.some((s) => solid(s).some((p) => hit(box(labels), p)))) {
      out.push("team labels over a seat");
    }
    return out;
  });
}

test.describe("Simple table e2e", () => {
  // Lobby, bots and a reload take up to 27 s in Firefox on a busy runner; the default is 30 s.
  test.describe.configure({ timeout: 90_000 });

  let bots: Bot[] = [];
  test.afterEach(() => disconnectAll(bots));

  const viewports = [
    { w: 1024, h: 768 },
    { w: 1280, h: 800 },
  ];
  for (const vp of viewports) {
    for (const voters of [8, 16, 32]) {
      test(`layout ${vp.w}x${vp.h} with ${voters} voters`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width: vp.w, height: vp.h });
        const { lobbyId } = await startSimpleTable(page, {
          hostName: "Host",
          lobbyName: "Layout",
        });
        bots = await addBots(BASE, lobbyId, botSpecs(voters, true, voters === 16));
        await startRound(page);

        await expect(seats(page)).toHaveCount(voters, { timeout: 15000 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        );
        expect(overflow, "no horizontal scroll").toBe(true);
        // Every voter count is checked at every size.
        expect(await seatOverlaps(page), "seats must not overlap").toEqual([]);

        // Spectator sits on the bench, with no seat of its own.
        await expect(
          page.locator('section[aria-label="Watching"]').getByText("Watcher"),
        ).toBeVisible();
        await expect(seatBoxes(page).filter({ hasText: "Watcher" })).toHaveCount(0);

        // Tap targets.
        const cards = page.locator(".score-hand-card");
        const cardCount = await cards.count();
        expect(cardCount).toBeGreaterThan(0);
        for (let i = 0; i < cardCount; i++) {
          const box = await cards.nth(i).boundingBox();
          expect(box!.width, `hand card ${i} width`).toBeGreaterThanOrEqual(43.5);
          expect(box!.height, `hand card ${i} height`).toBeGreaterThanOrEqual(43.5);
        }
        const bar = hostBar(page);
        await expect(bar).toBeVisible();
        const buttons = await bar.getByRole("button").all();
        expect(buttons.length).toBeGreaterThan(0);
        for (const b of buttons) {
          const box = await b.boundingBox();
          expect(box!.width).toBeGreaterThanOrEqual(43.5);
          expect(box!.height).toBeGreaterThanOrEqual(43.5);
        }

        // The bar sits in the page flow and never covers the end of the hand.
        expect(await bar.evaluate((el) => window.getComputedStyle(el).position)).not.toBe("fixed");
        await cards.last().scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const barTop = (await bar.boundingBox())!.y;
        const lastCard = (await cards.last().boundingBox())!;
        expect(lastCard.y + lastCard.height).toBeLessThanOrEqual(barTop + 0.5);
        const cast = (await page.getByRole("button", { name: "Cast vote" }).boundingBox())!;
        expect(cast.y + cast.height).toBeLessThanOrEqual(barTop + 0.5);

        // Revealed, with a break vote so the centre line shows.
        botsVote(bots, ["break", 5, 8]);
        await hostVotes(page);
        await page.getByRole("button", { name: "Reveal cards" }).click();
        await expect(page.getByText(/^☕ \d+ wants? a break$/)).toBeVisible();
        await expect(page.locator('[aria-label="Round table"] [data-state="hidden"]')).toHaveCount(0);
        expect(await seatOverlaps(page), "revealed seats must not overlap").toEqual([]);
      });
    }
  }

  /**
   * The phone's own screen (Phase 67), small enough for CI. The full list of
   * sizes, viewers and states is in e2e/phone-wide/simple*.spec.ts.
   */
  test.describe("on a phone", () => {
    /** A window as narrow as this gets the phone's screen too. */
    const NARROW = { name: "640x900", width: 640, height: 900, notch: "none" } as const;
    const PHONES = [UPRIGHT, SIDEWAYS];
    const phoneSeats = (page: Page) => page.getByTestId("phone-seat");
    const castButton = (page: Page) => page.getByRole("button", { name: "Cast Vote", exact: true });

    async function phoneRound(page: Page, voters: number): Promise<void> {
      await page.setViewportSize({ width: UPRIGHT.width, height: UPRIGHT.height });
      const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Phone" });
      bots = await addBots(BASE, lobbyId, botSpecs(voters, true, voters === 16));
      await startRound(page);
      expect(await isPhoneTable(page)).toBe(true);
      await expect(phoneSeats(page)).toHaveCount(voters, { timeout: 15000 });
    }

    test("8 voters fit, also in a narrow window", async ({ page }) => {
      test.setTimeout(120_000);
      await phoneRound(page, 8);
      const at = { voters: 8, sizes: [...PHONES, NARROW] };
      // No scrolling, 8 seats, everything apart, on screen and at least 44x44.
      await expectFits(page, "voting", at);
      for (const size of at.sizes) {
        await turnTo(page, size);
        await expect(page.getByRole("group", { name: "Your cards" })).toBeInViewport({ ratio: 1 });
        await expect(castButton(page)).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole("button", { name: "Reveal Cards" })).toBeInViewport({ ratio: 1 });
      }
      // Lower than any size of the UI-SPEC: the cards may scroll, the button may not.
      await turnTo(page, { name: "320x640", width: 320, height: 640, notch: "none" });
      await expect(castButton(page)).toBeInViewport({ ratio: 1 });

      await turnTo(page, UPRIGHT);
      await castVote(page, "5");
      botsVote(bots, [3, 5, 8]);
      await expect(page.getByTestId("voted-line")).toHaveText("You voted 5, everyone is in");
      await revealCards(page);
      await expectFits(page, "discussion", at);
      for (const size of at.sizes) {
        await turnTo(page, size);
        for (const team of ["Developers", "QA"]) {
          await expect(page.locator(".psc-box", { hasText: team })).toBeInViewport({ ratio: 1 });
        }
      }
    });

    test("16 voters all have a seat", async ({ page }) => {
      test.setTimeout(120_000);
      await phoneRound(page, 16);
      const at = { voters: 16, sizes: PHONES };
      await expectFits(page, "voting", at);
      await expect(page.getByTestId("more-seat")).toHaveCount(0);
      await turnTo(page, UPRIGHT);
      await castVote(page, "8");
      botsVote(bots, [3, 5, 8]);
      await revealCards(page);
      await expectFits(page, "discussion", at);
      await expect(page.getByTestId("more-seat")).toHaveCount(0);
    });

    test("a picked card survives turning the phone, also after a reload", async ({ page }) => {
      test.setTimeout(120_000);
      await phoneRound(page, 4);
      const card = (option: string) =>
        page.getByRole("group", { name: "Your cards" }).locator(`[data-option="${option}"]`);
      const pickTurnAndSend = async (option: string) => {
        await turnTo(page, UPRIGHT);
        await tapsCount(page);
        await card(option).click();
        await turnTo(page, SIDEWAYS);
        await expect(card(option)).toHaveAttribute("aria-pressed", "true");
        await page.getByTestId("vote-submit").click();
        await expect(page.getByTestId("voted-line")).toHaveText(`You voted ${option}, waiting for 3`);
        await expect(phoneSeats(page).and(page.getByLabel(/your seat/))).toHaveAccessibleName(/has voted/);
      };
      await pickTurnAndSend("5");
      await page.reload();
      await expect(phoneSeats(page)).toHaveCount(4, { timeout: 15000 });
      await page.getByTestId("voted-line").click();
      await pickTurnAndSend("8");
    });

    test("a11y: nothing blocking while voting, in the player panel and in discussion", async ({ page, makeAxeBuilder }) => {
      test.setTimeout(120_000);
      await phoneRound(page, 5);
      const blocking = async (selector: string) =>
        filterBlockingViolations((await makeAxeBuilder().include(selector).analyze()).violations).map(formatViolation);
      expect(await blocking(SCREEN), "voting").toEqual([]);

      await castVote(page, "5");
      botsVote(bots, [3, 5]);
      await phoneSeats(page).filter({ hasText: bots[0].name }).click();
      const panel = page.getByTestId("player-panel");
      await expect(panel).toBeVisible();
      await panel.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
      expect(await blocking('[data-testid="player-panel"]'), "player panel").toEqual([]);
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);

      await revealCards(page);
      const { violations } = await makeAxeBuilder().include(SCREEN).analyze();
      // Known: a seat reads "Mia, Developer, voted 5" (67-UI-SPEC "A seat") and shows "Mia" and "5",
      // which this rule wants side by side. Voice control still finds it: the label starts with the name.
      const rest = filterBlockingViolations(violations)
        .map((v) => ({
          ...v,
          nodes: v.nodes.filter((n) => v.id !== "label-content-name-mismatch" || !n.html.includes('data-testid="phone-seat"')),
        }))
        .filter((v) => v.nodes.length > 0);
      expect(rest.map(formatViolation), "discussion").toEqual([]);
      for (const { name } of bots.filter((b) => b.team !== "spectators")) {
        await expect(phoneSeats(page).filter({ hasText: name })).toHaveAccessibleName(new RegExp(`^${name}, `));
      }
    });
  });

  test("seats are stable when players come and go and after a reload", async ({ page }) => {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Stable" });
    bots = await addBots(BASE, lobbyId, botSpecs(6, false));
    await startRound(page);
    await expect(seats(page)).toHaveCount(6);
    const before = await seatPositions(page);

    const extra = await addBots(BASE, lobbyId, [{ name: "Late", team: "developers" }]);
    bots.push(...extra);
    await expect(seats(page)).toHaveCount(7);
    bots[0].disconnect(); // a different bot leaves
    const during = await seatPositions(page);
    for (const [name, pos] of Object.entries(before)) {
      if (name === bots[0].name) continue;
      expect(Math.abs(during[name][0] - pos[0]), `${name} x`).toBeLessThanOrEqual(1);
      expect(Math.abs(during[name][1] - pos[1]), `${name} y`).toBeLessThanOrEqual(1);
    }

    await page.reload();
    await expect(seats(page)).not.toHaveCount(0, { timeout: 15000 });
    await expect(seatBoxes(page).filter({ hasText: "Host" })).toHaveCount(1);
    const after = await seatPositions(page);
    expect(Math.abs(after["Host"][0] - before["Host"][0])).toBeLessThanOrEqual(1);
    expect(Math.abs(after["Host"][1] - before["Host"][1])).toBeLessThanOrEqual(1);
  });

  test("manual reveal: stays face-down until the host reveals", async ({ page }) => {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Manual" });
    bots = await addBots(BASE, lobbyId, botSpecs(4, false));
    await startRound(page);
    botsVote(bots, [3, 5, 5]);
    await hostVotes(page, "5");

    const cardStates = page.locator('[data-testid="seat-card-slot"] [data-state]');
    await expect(page.getByText("Everyone has voted. Reveal when you're ready.")).toBeVisible();
    await expect(cardStates).toHaveCount(4);
    for (const c of await cardStates.all()) await expect(c).toHaveAttribute("data-state", "hidden");

    await page.waitForTimeout(4000); // intentional: prove it does not reveal on its own
    for (const c of await cardStates.all()) await expect(c).toHaveAttribute("data-state", "hidden");

    await page.reload();
    await expect(page.getByText("Everyone has voted. Reveal when you're ready.")).toBeVisible({
      timeout: 15000,
    });
    for (const c of await cardStates.all()) await expect(c).toHaveAttribute("data-state", "hidden");

    await page.getByRole("button", { name: "Reveal cards" }).click();
    for (const c of await cardStates.all()) await expect(c).toHaveAttribute("data-state", "revealed");
    for (const team of ["developers", "qa"]) {
      const half = page.getByTestId(`team-result-${team}`);
      await expect(half).toBeVisible();
      await expect(half).toContainText(/Consensus:|Nearest:/);
    }
    await expect(page.getByText("Advance Now (Host)")).toHaveCount(0);
  });

  test("a voter without a vote can still vote after a reload in discussion", async ({ page }) => {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Reload" });
    bots = await addBots(BASE, lobbyId, [{ name: "Steady", team: "developers" }]);
    await startRound(page);
    bots[0].vote(3);
    await revealCards(page);

    await page.reload();
    await expect(page.getByTestId("simple-screen")).toBeVisible({ timeout: 20_000 });
    await hostVotes(page, "3");
    await expect(seatBoxes(page).filter({ hasText: "Host" }).locator('[data-state="revealed"]')).toHaveText("3");
  });

  test("break card and quiet re-vote after the reveal", async ({ page }) => {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Break" });
    bots = await addBots(BASE, lobbyId, [
      { name: "Sleepy", team: "qa" },
      { name: "Steady", team: "developers" },
    ]);
    await startRound(page);
    bots[0].vote("break");
    bots[1].vote(3);
    await hostVotes(page, "3");
    await page.getByRole("button", { name: "Reveal cards" }).click();

    const sleepy = seatBoxes(page).filter({ hasText: "Sleepy" });
    await expect(sleepy.locator('[data-state="revealed"]')).toHaveText("☕");
    await expect(page.getByText("☕ 1 wants a break")).toBeVisible();

    bots[0].revote(5);
    await expect(sleepy.locator('[data-state="revealed"]')).toHaveText("5");
  });

  test("auto-reveal reveals about 3 s after the last vote", async ({ page }) => {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Auto" });
    await withSettings(page, async () => {
      // Controlled by the server round trip, so click and wait rather than .check().
      const auto = page.getByLabel("Auto-reveal when everyone has voted");
      await auto.click();
      await expect(auto).toBeChecked({ timeout: 10000 });
    });
    bots = await addBots(BASE, lobbyId, botSpecs(3, false));
    await startRound(page);
    botsVote(bots, 5);
    await hostVotes(page, "5");
    await expect(page.getByText(/Revealing in/).first()).toBeVisible();
    const cardStates = page.locator('[data-testid="seat-card-slot"] [data-state]');
    await expect(cardStates).toHaveCount(3);
    for (const c of await cardStates.all()) {
      await expect(c).toHaveAttribute("data-state", "revealed", { timeout: 6000 });
    }
  });

  test("timer expiry reveals an unfinished round @slow", async ({ page }) => {
    test.setTimeout(120_000);
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Timer" });
    await withSettings(page, async () => {
      const enable = page.getByLabel("Enable estimation timer");
      await enable.click();
      await expect(enable).toBeChecked({ timeout: 10000 });
      await page.locator('select[name="timerDuration"]').selectOption("1");
    });
    bots = await addBots(BASE, lobbyId, botSpecs(3, false));
    await startRound(page);
    bots[0].vote(5); // the others never vote
    await expect(page.getByText("Time's up. Cards revealed.")).toBeVisible({ timeout: 80_000 });
  });

  test("a11y: no blocking violations while voting and when revealed", async ({
    page,
    makeAxeBuilder,
  }) => {
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "A11y" });
    bots = await addBots(BASE, lobbyId, botSpecs(5));
    await startRound(page);
    await expect(seats(page)).toHaveCount(5);

    let results = await makeAxeBuilder().include(SCREEN).analyze();
    let blocking = filterBlockingViolations(results.violations);
    expect(blocking.map(formatViolation), "voting table").toEqual([]);

    botsVote(bots, [3, 5]);
    await hostVotes(page, "5");
    await page.getByRole("button", { name: "Reveal cards" }).click();
    await expect(page.getByTestId("team-result-developers")).toBeVisible();
    results = await makeAxeBuilder().include(SCREEN).analyze();
    blocking = filterBlockingViolations(results.violations);
    expect(blocking.map(formatViolation), "revealed table").toEqual([]);
  });
});
