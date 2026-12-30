import { expect, test } from "@playwright/test";
import { expectFits, expectGold, expectPanelFits, openSimpleGame, SIDEWAYS, turnTo, UPRIGHT } from "../helpers/simple-measure";
import { castVote, revealCards, tapsCount } from "../helpers/simple-table";

/**
 * The Simple screen on a phone with one team, very big teams and three voters,
 * for a host who votes, and its panels (Phase 67). Local only:
 * scripts/e2e/phone-wide.mjs simple-teams.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

test("16 Developers and nobody in QA, T-shirt sizes", async ({ browser }) => {
  test.setTimeout(180_000);
  const game = await openSimpleGame(browser, { developers: 16, qa: 0, estimation: { scaleType: "tshirt" } });
  const { page, voters } = game;
  try {
    voters.forEach((b, i) => b.vote(i % 2 ? 5 : 8));
    await expect(page.getByTestId("team-label")).toHaveText(["Developers 15/16"]);
    await expectFits(page, "one team voting", { voters: 16 });
    await turnTo(page, UPRIGHT);
    await castVote(page, "M");
    await expectFits(page, "one team voted", { voters: 16 });
    await turnTo(page, UPRIGHT);
    await revealCards(page);
    await expect(page.getByTestId("team-label")).toHaveText(["Developers"]);
    await expect(page.locator(".psc-box")).toHaveCount(1);
    await expectFits(page, "one team discussion", { voters: 16 });
    await page.getByTestId("use-nearest").tap();
    await expectGold(page, /^Finalize \d+$/);
    await expectFits(page, "one team picked", { voters: 16 });
  } finally {
    await game.end();
  }
});

test("16 and 16 voters, and the panels", async ({ browser }) => {
  test.setTimeout(240_000);
  const host = await openSimpleGame(browser, { developers: 16, qa: 16, watchers: 10, minutes: 15 });
  const { page, voters } = host;
  const nine = { voters: 32, seats: () => ({ seats: 14, more: ["+9", "+9"] }) };
  try {
    // The widest header there is: five characters of time, two digits of watchers.
    await expect(page.getByTestId("phone-timer")).toHaveText(/^14:\d\d$/);
    voters.forEach((b) => b.vote(5));
    await expect(page.locator('[data-testid="team-label"][data-team="qa"]')).toHaveText("QA 16/16", { timeout: 15_000 });
    await expectFits(page, "16 and 16 voting", nine);
    await turnTo(page, UPRIGHT);
    await castVote(page, "5");
    await expectFits(page, "16 and 16 voted", nine);
    await turnTo(page, UPRIGHT);

    const close = async (id: string) => {
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(id)).toBeHidden();
      await tapsCount(page);
    };
    await page.getByTestId("more-seat").last().tap();
    const list = page.getByTestId("players-list");
    await expect(list.getByTestId("player-row")).toHaveCount(32);
    await expectPanelFits(page, "players list");
    await tapsCount(page);
    // Someone who has no seat of their own.
    await list.getByRole("button", { name: /^Bot31 Longname Here,/ }).tap();
    const panel = page.getByTestId("player-panel");
    await expect(panel.getByText("Bot31 Longname Here")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Make co-host" })).toBeVisible();
    await expectPanelFits(page, "player panel");
    await close("player-panel");

    await page.getByTestId("watching-button").tap();
    await expect(page.getByTestId("watching-list").getByTestId("player-row")).toHaveCount(10);
    await expectPanelFits(page, "watching list");
    await close("watching-list");

    await page.getByTestId("menu-button").tap();
    const menu = page.getByRole("dialog");
    await expect(menu.getByRole("switch", { name: "Throwing" })).toBeVisible();
    await expect(menu.getByRole("button", { name: "End Session" })).toBeAttached();
    await expectPanelFits(page, "menu");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    await turnTo(page, UPRIGHT);
    await revealCards(page);
    await expectFits(page, "16 and 16 discussion", nine);
  } finally {
    await host.end();
  }
});

test("three voters", async ({ browser }) => {
  test.setTimeout(120_000);
  const game = await openSimpleGame(browser, { developers: 2, qa: 1, watchers: 0 });
  const { page, voters } = game;
  const at = { voters: 3, sizes: [UPRIGHT, SIDEWAYS] };
  try {
    await expect(page.getByTestId("watching-button")).toHaveCount(0);
    await expectFits(page, "three voting", at);
    await castVote(page, "5");
    await expectFits(page, "three voted", at);
    voters.forEach((b) => b.vote(5));
    await expect(page.getByTestId("voted-line")).toHaveText("You voted 5, everyone is in");
    await revealCards(page);
    await expectFits(page, "three agreed", at);
  } finally {
    await game.end();
  }
});
