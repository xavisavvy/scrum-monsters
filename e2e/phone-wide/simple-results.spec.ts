import { expect, test } from "@playwright/test";
import {
  boxOf, expectFits, expectGold, joinSimple, openSimpleGame, SIMPLE_SIZES, turnTo, UPRIGHT,
} from "../helpers/simple-measure";
import { castVote, revealCards, tapsCount } from "../helpers/simple-table";

/**
 * The Simple screen on a phone with other results, the doubling scale and a late
 * joiner, for a host who votes (Phase 67). Local only: scripts/e2e/phone-wide.mjs simple-results.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

test("a question mark, a break and a team that did not vote", async ({ browser }) => {
  test.setTimeout(180_000);
  const game = await openSimpleGame(browser, { developers: 4, qa: 4 });
  const { page, voters } = game;
  try {
    voters.filter((b) => b.team === "developers").forEach((b, i) => b.vote(i ? "?" : "break"));
    await castVote(page, "break");
    await expect(page.getByTestId("voted-line")).toContainText("waiting for 4");
    await expectFits(page, "break voted", { voters: 8 });
    await turnTo(page, UPRIGHT);
    await revealCards(page);
    await expect(page.getByTestId("team-result-developers")).toContainText("No estimate");
    await expect(page.getByTestId("team-result-qa")).toContainText("No votes");
    await expect(page.getByTestId("break-count")).toContainText("2 want a break");
    // The team without votes takes no number.
    await expect(page.getByTestId("pick-number")).toHaveCount(1);
    await expect(page.getByTestId("round-main")).toBeDisabled();
    await expectFits(page, "no estimate", { voters: 8 });

    await page.getByTestId("pick-number").selectOption({ label: "13" });
    await expectGold(page, /^Finalize 13$/);
    await expect(page.getByTestId("round-main")).toBeEnabled();
    await expectFits(page, "no estimate, picked", { voters: 8 });
  } finally {
    await game.end();
  }
});

test("the doubling scale, cards reopened and a late joiner", async ({ browser }) => {
  test.setTimeout(180_000);
  const game = await openSimpleGame(browser, { developers: 4, qa: 4, estimation: { scaleType: "doubling" } });
  const { page, voters } = game;
  let late: Awaited<ReturnType<typeof joinSimple>> | undefined;
  try {
    voters.forEach((b, i) => b.vote(i % 2 ? 256 : 128));
    await expect(page.locator('[data-option="256"]')).toBeVisible();
    await expectFits(page, "doubling voting", { voters: 8 });
    await turnTo(page, UPRIGHT);
    await castVote(page, "256");
    await expectFits(page, "doubling voted", { voters: 8 });
    await turnTo(page, UPRIGHT);
    await revealCards(page);
    for (const button of await page.getByTestId("use-nearest").all()) await button.tap();
    await expectGold(page, /^Finalize \d{3}$/);
    await expectFits(page, "doubling picked", { voters: 8 });

    const closed: string[] = [];
    for (const size of SIMPLE_SIZES) {
      await turnTo(page, size);
      closed.push(`${size.name}: ${await boxOf(page, "table-area")}`);
    }
    await tapsCount(page);
    await page.getByTestId("change-vote").tap();
    await expect(page.getByTestId("keep-vote")).toHaveText("Keep 256");
    await expectGold(page, /^Change Vote$/);
    await expect(page.getByTestId("round-main")).toHaveCount(0);
    const open: string[] = [];
    for (const size of SIMPLE_SIZES) {
      await turnTo(page, size);
      open.push(`${size.name}: ${await boxOf(page, "table-area")}`);
    }
    expect(open, "the host's table keeps its box").toEqual(closed);
    await expectFits(page, "doubling reopened in discussion", { voters: 8 });
    await tapsCount(page);
    await page.getByTestId("keep-vote").tap();

    late = await joinSimple(browser, game.lobbyId, "Lateral Longname", "developers", { midRound: true });
    await expect(page.getByTestId("phone-seat")).toHaveCount(9);
    await expectFits(page, "after someone joined late", { voters: 9 });
  } finally {
    await late?.close();
    await game.end();
  }
});
