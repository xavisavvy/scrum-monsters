/* global getComputedStyle */
import { expect, test } from "@playwright/test";
import { checkLayout, PHONE_SIZES } from "../helpers/layout-checks";
import {
  expectFits, expectGold, expectPanelFits, expectToastOverTable, openSimpleGame, SIDEWAYS, simpleProblems, turnTo, UPRIGHT,
} from "../helpers/simple-measure";
import { castVote, revealCards, tapsCount } from "../helpers/simple-table";

/**
 * The Simple screen on a phone for a host who votes, with 4 Developers and 4 QA
 * (Phase 67, C1 to C4). Local only: scripts/e2e/phone-wide.mjs simple.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const TITLE = `SIMPLE-1 ${"Let a signed-in customer change the delivery address ".repeat(4)}`.trim();
const DESCRIPTION = `${"The address form checks the postcode and says what is wrong with it. ".repeat(20)}The last words.`;

test("a round with 8 voters", async ({ browser }) => {
  test.setTimeout(240_000);
  const game = await openSimpleGame(browser, { developers: 4, qa: 4, minutes: 5, ticket: { title: TITLE, description: DESCRIPTION } });
  const { page, voters, wire } = game;
  const at = { voters: 8 };
  try {
    await test.step("the checks find planted faults", async () => {
      await turnTo(page, UPRIGHT);
      expect(await simpleProblems(page, "sound", UPRIGHT, at)).toEqual([]);
      // The host's name has one line, so nothing else goes wrong in a lower seat.
      const style = await page.addStyleTag({
        content:
          '[aria-label*="your seat"] { height: 40px !important; }' +
          `[data-player-id="${voters[1].playerId}"] .pst-line:first-child { transform: translateY(-30px); }`,
      });
      expect(await simpleProblems(page, "faults", UPRIGHT, at)).toEqual([
        expect.stringMatching(/phone-seat "Host.* is 179\.5x40, under 44x44/),
        expect.stringMatching(/span "Bot2" sticks out of phone-seat "Bot2 Longname Here/),
      ]);
      await style.evaluate((el) => el.parentNode!.removeChild(el));
    });

    await test.step("voting", async () => {
      voters.slice(0, 3).forEach((b) => b.vote(5));
      await expect(page.locator('[data-testid="team-label"][data-team="developers"]')).toHaveText("Developers 3/4");
      await expect(page.getByTestId("phone-timer")).toBeVisible();
      await expect(page.getByTestId("watching-button")).toBeVisible();
      await expectGold(page, /^Cast Vote$/);
      await expectFits(page, "voting", at);
      for (const size of [UPRIGHT, SIDEWAYS]) await expectToastOverTable(game, size);
    });

    await test.step("the ticket in one tap", async () => {
      for (const size of [UPRIGHT, SIDEWAYS]) {
        await turnTo(page, size);
        await tapsCount(page);
        await page.getByTestId("ticket-row").tap();
        const panel = page.getByTestId("ticket-panel");
        await expect(panel.getByText(TITLE)).toBeVisible();
        await expectPanelFits(page, "ticket panel", [size]);
        // The end of the text is reached by scrolling inside the panel.
        const end = await panel.evaluate((el) => {
          const text = [...el.querySelectorAll("p")].find((p) => p.textContent!.endsWith("The last words."))!;
          const body = [el, ...el.querySelectorAll("*")].find(
            (n) => n.contains(text) && /auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight,
          )!;
          body.scrollTop = body.scrollHeight;
          return { text: text.getBoundingClientRect().bottom, body: Math.min(body.getBoundingClientRect().bottom, window.innerHeight) };
        });
        expect(end.text, `${size.name}: the end of the text`).toBeLessThanOrEqual(end.body + 0.5);
        await tapsCount(page);
        await panel.getByRole("button", { name: /close/i }).tap();
        await expect(panel).toBeHidden();
      }
    });

    await test.step("voted, and the cards opened again", async () => {
      await turnTo(page, UPRIGHT);
      await castVote(page, "8");
      await expect(page.getByTestId("voted-line")).toHaveText("You voted 8, waiting for 4");
      await expectGold(page, null);
      await expectFits(page, "voted", at);
      await page.getByTestId("voted-line").tap();
      await expect(page.getByTestId("keep-vote")).toHaveText("Keep 8");
      await expectGold(page, /^Change Vote$/);
      await expectFits(page, "reopened", at);
      await tapsCount(page);
      await page.getByTestId("keep-vote").tap();
    });

    await test.step("everyone is in", async () => {
      voters.slice(3).forEach((b) => b.vote(3));
      await expect(page.getByTestId("voted-line")).toHaveText("You voted 8, everyone is in");
      await expectGold(page, /^Reveal Cards$/);
      await expectFits(page, "everyone in", at);
    });

    await test.step("discussion", async () => {
      voters.forEach((b, i) => b.vote([5, 5, 5, 3, 8, 13, 3][i]));
      await revealCards(page);
      await expect(page.getByTestId("phone-status")).toHaveText("Pick a number per team");
      await expectGold(page, /^Finalize$/);
      await expect(page.getByTestId("round-main")).toBeDisabled();
      await expectFits(page, "split", at);
      for (const button of await page.getByTestId("use-nearest").all()) await button.tap();
      await expectGold(page, /^Finalize \d+$/);
      await expect(page.getByTestId("round-main")).toBeEnabled();
      await expectFits(page, "split and picked", at);

      voters.forEach((b) => b.revote(8));
      await expect(page.getByTestId("phone-status")).toHaveText("Everyone agrees");
      await expectGold(page, /^Advance Now$/);
      await expectFits(page, "agreed", at);
    });

    // end-screens.spec.ts measures the other end screens of Simple, but no play ends a session this way.
    await test.step("the ended session", async () => {
      wire.inject("session:phase_changed", {
        lobbyId: game.lobbyId, oldPhase: "discussion", newPhase: "game_over", seq: wire.nextSeq(),
      });
      await expect(page.getByText("The host ended the session")).toBeVisible({ timeout: 20_000 });
      for (const size of PHONE_SIZES) {
        await turnTo(page, size);
        await expect(async () => {
          expect(await checkLayout(page, { state: `session ended ${size.name}` })).toEqual([]);
        }).toPass({ timeout: 3_000 });
      }
    });
  } finally {
    await game.end();
  }
});
