import { expect, test, type Page } from "@playwright/test";
import {
  expectFits, expectGold, joinSimple, openSimpleGame, turnTo, UPRIGHT, type SimplePhone,
} from "../helpers/simple-measure";
import { castVote, revealCards, tapsCount } from "../helpers/simple-table";

/**
 * The Simple screen on a phone for everyone but a host who votes: a voter
 * without rights, a spectator, a host who only watches and a late joiner
 * (Phase 67). Local only: scripts/e2e/phone-wide.mjs simple-viewers.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const line = (page: Page) => page.getByTestId("voted-line");
const state = (page: Page, name: string) =>
  expect(page.locator(`[data-testid="simple-screen"][data-state="${name}"]`)).toBeVisible({ timeout: 15_000 });

/** Several phones are measured side by side. */
const eachFits = (phones: Record<string, SimplePhone>, what: string, voters: number) =>
  Promise.all(Object.entries(phones).map(([who, { page }]) => expectFits(page, `${who} ${what}`, { voters })));

for (const autoReveal of [false, true]) {
  test(autoReveal ? "the countdown, for three viewers" : "a round, for three viewers", async ({ browser }) => {
    test.setTimeout(240_000);
    let voter!: SimplePhone;
    let spectator!: SimplePhone;
    const host = await openSimpleGame(browser, {
      developers: 4, qa: 4, hostWatches: true, minutes: 5, estimation: { scaleType: "fibonacci", autoReveal },
      joining: async (lobbyId) => {
        voter = await joinSimple(browser, lobbyId, "Vera Longname Here", "developers");
        spectator = await joinSimple(browser, lobbyId, "Wendy", "spectators");
        return { phones: [voter, spectator], developers: 1, qa: 0 };
      },
    });
    const everyone = { host, voter, spectator };
    let late: SimplePhone | undefined;
    try {
      if (autoReveal) {
        // Held back, or the round moves on after three seconds.
        host.voters.forEach((b, i) => b.vote([3, 5, 8][i % 3]));
        await expect(line(spectator.page)).toHaveText("Watching, waiting for 1");
        await voter.page.locator('[data-option="8"]').tap();
        await voter.page.getByTestId("vote-submit").tap();
        for (const { page, wire } of Object.values(everyone)) {
          await state(page, "countdown");
          wire.hold();
        }
        for (const { page } of Object.values(everyone)) await expect(line(page)).toHaveText(/^Revealing in \d$/);
        await expect(host.page.getByTestId("reveal-cards")).toBeDisabled();
        await eachFits(everyone, "countdown", 8);
        for (const { wire } of Object.values(everyone)) wire.release();
        for (const { page } of Object.values(everyone)) await state(page, "discussion");
        return;
      }

      host.voters.slice(0, 2).forEach((b) => b.vote(3));
      await expect(line(spectator.page)).toHaveText("Watching, waiting for 6");
      await expect(line(host.page)).toHaveText("Watching, waiting for 6");
      await expectGold(host.page, /^Reveal Cards$/);
      await expectGold(voter.page, /^Cast Vote$/);
      await expectGold(spectator.page, null);
      await eachFits(everyone, "voting", 8);

      await turnTo(voter.page, UPRIGHT);
      await castVote(voter.page, "8");
      await expect(line(voter.page)).toHaveText("You voted 8, waiting for 5");
      await expectGold(voter.page, null);
      await expectFits(voter.page, "voter voted", { voters: 8 });
      await line(voter.page).tap();
      await expect(voter.page.getByTestId("keep-vote")).toBeVisible();
      await expectFits(voter.page, "voter reopened while waiting", { voters: 8 });
      await tapsCount(voter.page);
      await voter.page.getByTestId("keep-vote").tap();

      host.voters.forEach((b, i) => b.vote([3, 5, 8][i % 3]));
      await expect(line(voter.page)).toHaveText("You voted 8, waiting for the host");
      await expect(line(spectator.page)).toHaveText("Watching, waiting for the host");
      await expect(line(host.page)).toHaveText("Watching, everyone is in");
      await eachFits(everyone, "everyone in", 8);

      await turnTo(host.page, UPRIGHT);
      await revealCards(host.page);
      for (const { page } of [voter, spectator]) {
        await state(page, "discussion");
        await expect(page.getByTestId("phone-status")).toHaveText("Votes are in. Discuss.");
      }
      await expectGold(host.page, /^Finalize$/);
      await expectGold(voter.page, /^Change Vote$/);
      await expectGold(spectator.page, null);
      await eachFits(everyone, "discussion", 8);

      await turnTo(voter.page, UPRIGHT);
      await tapsCount(voter.page);
      const table = () => voter.page.getByTestId("table-area").evaluate((el) => el.getBoundingClientRect().height);
      const before = await table();
      await voter.page.getByTestId("change-vote").tap();
      await expect(voter.page.getByTestId("keep-vote")).toHaveText("Keep 8");
      // The UI-SPEC's number for viewers without the host's row.
      await expect.poll(async () => before - (await table())).toBe(46);
      await expectFits(voter.page, "voter reopened in discussion", { voters: 8 });

      late = await joinSimple(browser, host.lobbyId, "Lateral Longname", "developers", { midRound: true });
      await expect(late.page.getByText("Vote from next ticket")).toBeVisible();
      await expectFits(late.page, "late voter", { voters: 9 });
    } finally {
      await late?.close();
      await host.end();
    }
  });
}
