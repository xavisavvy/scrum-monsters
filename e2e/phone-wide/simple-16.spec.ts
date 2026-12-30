import { expect, test } from "@playwright/test";
import type { PhoneSize } from "../helpers/layout-checks";
import { expectFits, openSimpleGame, turnTo, UPRIGHT } from "../helpers/simple-measure";
import { castVote, revealCards } from "../helpers/simple-table";

/**
 * The Simple screen on a phone for a host who votes, with 16 voters (Phase 67,
 * C2). Local only: scripts/e2e/phone-wide.mjs simple-16.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const everyone = () => ({ seats: 16, more: [] });
/** The two short screens have no room for a team of 14 (67-UI-SPEC "Read first", 3). */
const allButThree = (size: PhoneSize) =>
  ["375x548", "667x325"].includes(size.name) ? { seats: 13, more: ["+3"] } : everyone();

for (const { developers, qa, seats } of [
  { developers: 8, qa: 8, seats: everyone },
  { developers: 14, qa: 2, seats: allButThree },
]) {
  test(`${developers} Developers and ${qa} QA`, async ({ browser }) => {
    test.setTimeout(240_000);
    const game = await openSimpleGame(browser, { developers, qa, minutes: 5 });
    const { page, voters } = game;
    const at = { voters: 16, seats };
    const state = (name: string) => `${developers} and ${qa} ${name}`;
    try {
      voters.slice(0, 7).forEach((b) => b.vote(5));
      await expect(page.locator('[data-testid="team-label"][data-team="developers"]')).toHaveText(`Developers 7/${developers}`);
      await expect(page.getByTestId("phone-timer")).toBeVisible();
      await expectFits(page, state("voting"), at);

      await turnTo(page, UPRIGHT);
      await castVote(page, "8");
      await expectFits(page, state("voted"), at);

      voters.slice(7).forEach((b) => b.vote(3));
      await expect(page.getByTestId("voted-line")).toHaveText("You voted 8, everyone is in");
      await turnTo(page, UPRIGHT);
      await revealCards(page);
      await expectFits(page, state("discussion"), at);
    } finally {
      await game.end();
    }
  });
}
