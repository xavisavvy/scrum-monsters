import { expect, test } from "@playwright/test";
import { expectFits, expectGold, joinSimple, openSimpleGame, type SimpleGame, type SimplePhone } from "../helpers/simple-measure";
import { castVote } from "../helpers/simple-table";

/**
 * On a phone, for a host who votes, a voter and a spectator (Phase 67): the
 * countdown, a result everyone agrees on, and the timer's last seconds. The first
 * two happen while the timer of another game, a minute long, runs down.
 * Local only: scripts/e2e/phone-wide.mjs simple-agreed.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

test("the last seconds of the timer, and before them a countdown to one number", async ({ browser }) => {
  test.setTimeout(240_000);
  type Three = { host: SimpleGame; voter: SimplePhone; spectator: SimplePhone };
  const open = async (options: Partial<Parameters<typeof openSimpleGame>[1]>): Promise<Three> => {
    let voter!: SimplePhone;
    let spectator!: SimplePhone;
    const host = await openSimpleGame(browser, {
      developers: 4, qa: 4, watchers: 0, ...options,
      joining: async (lobbyId) => {
        voter = await joinSimple(browser, lobbyId, "Vera Longname Here", "developers");
        spectator = await joinSimple(browser, lobbyId, "Wendy", "spectators");
        return { phones: [voter, spectator], developers: 1, qa: 0 };
      },
    });
    return { host, voter, spectator };
  };
  const eachFits = (three: Three, what: string) =>
    Promise.all(Object.entries(three).map(([who, { page }]) => expectFits(page, `${who} ${what}`, { voters: 8 })));

  const timed = await open({ minutes: 1 });
  try {
    // With a vote in, the server does not start the time again.
    timed.host.voters[0].vote(3);

    await test.step("the countdown, and one number", async () => {
      const agreeing = await open({ estimation: { scaleType: "fibonacci", autoReveal: true } });
      const { host, voter, spectator } = agreeing;
      const phones = [host, voter, spectator];
      try {
        host.voters.forEach((b) => b.vote(5));
        await castVote(host.page, "5");
        await voter.page.locator('[data-option="5"]').tap();
        await voter.page.getByTestId("vote-submit").tap();
        // Held back, or the round moves on after three seconds.
        for (const { page, wire } of phones) {
          await expect(page.locator('[data-testid="simple-screen"][data-state="countdown"]')).toBeVisible({ timeout: 15_000 });
          wire.hold();
        }
        await expect(host.page.getByTestId("voted-line")).toHaveText(/^Revealing in \d$/);
        await expect(host.page.getByTestId("reveal-cards")).toBeDisabled();
        await expectGold(host.page, null);
        await expectFits(host.page, "voting host countdown", { voters: 8 });
        for (const { wire } of phones) wire.release();
        for (const { page } of phones) await expect(page.getByTestId("phone-status")).toHaveText("Everyone agrees", { timeout: 15_000 });
        await expectGold(voter.page, /^Change Vote$/);
        await expectGold(spectator.page, null);
        await eachFits(agreeing, "agreed");
      } finally {
        await host.end();
      }
    });

    await test.step("the last seconds", async () => {
      const lastSeconds = async () => {
        for (const { page } of Object.values(timed)) {
          const timer = page.getByTestId("phone-timer");
          await expect(timer).toHaveText(/^0:[0-2]\d$/, { timeout: 45_000 });
          await expect(timer).toHaveCSS("background-color", "rgb(127, 29, 29)");
        }
      };
      await lastSeconds();
      await eachFits(timed, "last seconds");
      // Still in them, so this is what was measured.
      await lastSeconds();
    });
  } finally {
    await timed.host.end();
  }
});
