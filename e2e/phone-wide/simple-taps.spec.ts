import { expect, test, type Page } from "@playwright/test";
import { openSimpleGame, SIDEWAYS, turnTo, UPRIGHT, type SimplePhone } from "../helpers/simple-measure";
import { castVote, revealCards, tapsCount } from "../helpers/simple-table";

/**
 * The phone's Simple screen shows no vote before the reveal, and double taps and
 * the keyboard do what they should (67-UI-SPEC check 9 and "Motion, touch and
 * other rules"). Local only: scripts/e2e/phone-wide.mjs simple-taps.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const count = (phone: SimplePhone, event: string) => phone.wire.sent.filter((s) => s.event === event).length;
const card = (page: Page, option: string) => page.locator(`[data-testid="vote-button"][data-option="${option}"]`);

/** Every element of the table, lists and header whose own text or attributes hold `value` as a word. */
const holding = (page: Page, value: string) =>
  page.evaluate((wanted) => {
    const word = new RegExp(`\\b${wanted}\\b`);
    const found: string[] = [];
    for (const root of document.querySelectorAll('[data-testid="simple-screen"], [role="dialog"]')) {
      for (const el of [root, ...root.querySelectorAll("*")]) {
        // Drawings are full of numbers.
        if (el.closest("svg")) continue;
        const texts = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent!);
        for (const { name, value: text } of el.attributes) if (name !== "style") texts.push(text);
        if (!texts.some((text) => word.test(text))) continue;
        const id = el.closest("[data-testid]")?.getAttribute("data-testid");
        const marked = el.getAttribute("aria-pressed") === "true" ? " (marked)" : "";
        found.push(id === "vote-button" && !marked ? "vote card" : `${id}${marked}`);
      }
    }
    return found;
  }, value);

test("no vote is on the page before the reveal, except your own", async ({ browser }) => {
  test.setTimeout(120_000);
  // No digits in names, title or team sizes that could pass for a vote.
  const game = await openSimpleGame(browser, {
    developers: 16, qa: 16, ticket: { title: "Change the address" }, nameOf: (i) => `Player ${String.fromCharCode(65 + (i % 26), 65 + Math.floor(i / 26))}`,
  });
  const { page, voters } = game;
  const others = async (cards: number) => {
    for (const value of ["13", "21"]) expect(await holding(page, value), value).toEqual(Array(cards).fill("vote card"));
  };
  try {
    voters.forEach((b, i) => b.vote(i % 2 ? 13 : 21));
    await expect(page.locator('[data-testid="team-label"][data-team="qa"]')).toHaveText("QA 16/16", { timeout: 15_000 });
    await others(1);
    await castVote(page, "5");
    await others(0);
    expect(await holding(page, "5")).toEqual(["voted-line"]);

    await page.getByTestId("more-seat").first().tap();
    await expect(page.getByTestId("player-row")).toHaveCount(32);
    await others(0);
    expect(await holding(page, "5")).toEqual(["voted-line"]);
    await tapsCount(page);
    await page.getByTestId("player-row").nth(2).tap();
    await expect(page.getByTestId("player-panel")).toBeVisible();
    await others(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("player-panel")).toBeHidden();

    await tapsCount(page);
    await page.getByTestId("voted-line").tap();
    await expect(page.getByTestId("keep-vote")).toHaveText("Keep 5");
    await others(1);
    expect((await holding(page, "5")).sort()).toEqual(["keep-vote", "vote-button (marked)"]);
    await tapsCount(page);
    await page.getByTestId("keep-vote").tap();

    // The search does find votes once they are open.
    await revealCards(page);
    expect((await holding(page, "13")).filter((id) => id.startsWith("phone-seat") || id === "seat-card-slot").length).toBeGreaterThan(0);
  } finally {
    await game.end();
  }
});

test("double taps press nothing twice, and the keyboard keeps its place", async ({ browser }) => {
  test.setTimeout(120_000);
  const game = await openSimpleGame(browser, { developers: 4, qa: 4 });
  const { page, voters } = game;
  const focused = (id: string) => expect(page.getByTestId(id).first()).toBeFocused();
  const doubleTap = async (id: string) => {
    await tapsCount(page);
    const box = (await page.getByTestId(id).boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    // Longer than the guard, so a late second tap would show.
    await page.waitForTimeout(700);
  };
  const press = async (id: string) => {
    await page.getByTestId(id).focus();
    await page.keyboard.press("Enter");
  };
  try {
    voters.forEach((b) => b.vote(3));
    await expect(page.locator('[data-testid="team-label"][data-team="qa"]')).toHaveText("QA 4/4");
    for (const size of [UPRIGHT, SIDEWAYS]) {
      await turnTo(page, size);
      const before = count(game, "submit_score");
      await tapsCount(page);
      await card(page, size === UPRIGHT ? "5" : "8").tap();
      await doubleTap("vote-submit");
      expect(count(game, "submit_score") - before, `${size.name}: one vote`).toBe(1);
      expect(count(game, "force_reveal"), `${size.name}: no reveal`).toBe(0);
      await expect(page.getByTestId("voted-line"), `${size.name}: the cards stay closed`).toBeVisible();
      await doubleTap("voted-line");
      await expect(page.getByTestId("keep-vote"), `${size.name}: the cards stay open`).toBeVisible();
      expect(count(game, "submit_score") - before, `${size.name}: still one vote`).toBe(1);
    }

    await test.step("focus", async () => {
      await tapsCount(page);
      await card(page, "13").focus();
      await page.keyboard.press("Enter");
      await press("vote-submit");
      await focused("voted-line");
      await expect(page.getByTestId("voted-line")).toHaveText("You voted 13, everyone is in");
      await page.keyboard.press("Enter");
      await expect(card(page, "13")).toBeFocused();
      await expect(card(page, "13")).toHaveAttribute("aria-pressed", "true");
      await press("keep-vote");
    });

    await turnTo(page, UPRIGHT);
    await doubleTap("reveal-cards");
    await expect(page.locator('[data-testid="simple-screen"][data-state="discussion"]')).toBeVisible();
    await focused("phone-table");
    expect(count(game, "force_reveal")).toBe(1);
    expect(count(game, "finalize_estimate") + count(game, "advancePhaseNow")).toBe(0);
    await expect(page.getByTestId("vote-button"), "Change Vote was not pressed").toHaveCount(0);
  } finally {
    await game.end();
  }
});
