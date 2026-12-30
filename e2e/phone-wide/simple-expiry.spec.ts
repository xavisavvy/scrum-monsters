import { expect, test, type Page } from "@playwright/test";
import { joinRaider, type Raider } from "../helpers/phone-battle";
import {
  expectFits, expectGold, joinSimple, openSimpleGame, turnTo, UPRIGHT, type SimplePhone,
} from "../helpers/simple-measure";
import { revealCards } from "../helpers/simple-table";

/**
 * The timer ends the round on a phone, and a round in which no team takes part
 * (Phase 67). The second runs while the first waits out its minute, the shortest
 * timer there is. The timer cannot bring it about: while nobody has voted the
 * server starts it again. It takes a voter who leaves after the reveal.
 * Local only: scripts/e2e/phone-wide.mjs simple-expiry.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const status = (page: Page) => page.getByTestId("phone-status");
const inDiscussion = (page: Page, timeout = 15_000) =>
  expect(page.locator('[data-testid="simple-screen"][data-state="discussion"]')).toBeVisible({ timeout });

test("the time runs out, and a round without teams", async ({ browser }) => {
  test.setTimeout(300_000);
  let voter!: SimplePhone;
  let watcher!: SimplePhone;
  const timed = await openSimpleGame(browser, {
    developers: 4, qa: 4, minutes: 1, watchers: 0,
    joining: async (lobbyId) => {
      voter = await joinSimple(browser, lobbyId, "Vera", "developers");
      watcher = await joinSimple(browser, lobbyId, "Wendy", "spectators");
      return { phones: [voter, watcher], developers: 1, qa: 0 };
    },
  });
  try {
    timed.voters.slice(0, 2).forEach((b, i) => b.vote(i ? 8 : 3));
    // Picked and never sent.
    await voter.page.locator('[data-option="5"]').tap();

    await test.step("no team takes part", async () => {
      let leaver!: Raider;
      let guest!: SimplePhone;
      let guestWatcher!: SimplePhone;
      const silent = await openSimpleGame(browser, {
        developers: 5, qa: 4, watchers: 0,
        joining: async (lobbyId) => {
          leaver = await joinRaider(lobbyId, "Leaver");
          guest = await joinSimple(browser, lobbyId, "Gus", "developers");
          guestWatcher = await joinSimple(browser, lobbyId, "Gwen", "spectators");
          return { phones: [guest, guestWatcher], developers: 2, qa: 0 };
        },
      });
      try {
        leaver.socket.emit("submit_score", { score: 5 });
        await expect(silent.page.getByTestId("reveal-cards")).toBeEnabled();
        await revealCards(silent.page);
        leaver.socket.emit("leave_lobby");
        await expect(status(silent.page)).toHaveText("Pick the ticket's number");
        for (const { page } of [guest, guestWatcher]) {
          await expect(status(page)).toHaveText("Waiting for the host");
          await expect(page.getByTestId("ticket-result")).toContainText("No team is taking part");
          await expect(page.getByTestId("pick-number")).toHaveCount(0);
        }
        await expect(silent.page.getByTestId("round-main")).toBeDisabled();
        await Promise.all([
          expectFits(silent.page, "no team for the host", { voters: 8 }),
          expectFits(guest.page, "no team for a voter", { voters: 8 }),
          expectFits(guestWatcher.page, "no team for a spectator", { voters: 8 }),
        ]);
        await turnTo(silent.page, UPRIGHT);
        await silent.page.getByTestId("pick-number").selectOption({ label: "8" });
        await expectGold(silent.page, /^Finalize 8$/);
        await expectFits(silent.page, "no team, picked", { voters: 8 });
        await silent.page.getByTestId("round-main").tap();
        await expect.poll(() => silent.wire.sent.find((s) => s.event === "finalize_estimate")?.data).toEqual({ storyPoints: 8 });
      } finally {
        leaver?.socket.disconnect();
        await silent.end();
      }
    });

    await test.step("the time runs out", async () => {
      const pages = [voter, watcher, timed].map((phone) => phone.page);
      for (const page of pages) {
        await inDiscussion(page, 90_000);
        await expect(page.getByTestId("vote-button"), "open cards close").toHaveCount(0);
      }
      expect(voter.wire.sent.filter((s) => s.event === "submit_score")).toEqual([]);
      for (const { page } of [voter, watcher]) await expect(status(page)).toHaveText("Time's up. Cards revealed.");
      // A split comes first for whoever has to settle it (67-UI-SPEC "Copywriting Contract").
      await expect(status(timed.page)).toHaveText("Pick a number per team");
      await expect(voter.page.getByTestId("change-vote")).toHaveText("Cast Vote");
      await Promise.all([
        expectFits(voter.page, "time is up for a voter", { voters: 8 }),
        expectFits(watcher.page, "time is up for a spectator", { voters: 8 }),
        expectFits(timed.page, "time is up for the host", { voters: 8 }),
      ]);
    });
  } finally {
    await timed.end();
  }
});
