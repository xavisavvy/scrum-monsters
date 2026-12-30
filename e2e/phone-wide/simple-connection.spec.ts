import { expect, test, type Page } from "@playwright/test";
import {
  expectFits, joinSimple, openSimpleGame, SIDEWAYS, SIMPLE_SIZES, turnTo, UPRIGHT, type SimplePhone,
} from "../helpers/simple-measure";
import { castVote, revealCards } from "../helpers/simple-table";

/**
 * Connection trouble on the phone's Simple screen (Phase 67). While the phone is
 * offline the app shows a page of its own instead of the game. The icon in the
 * lowest row shows only while the server says it is about to restart: it says so
 * two seconds before it closes the connections (server/index.ts).
 * Local only: scripts/e2e/phone-wide.mjs simple-connection.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const icon = (page: Page) => page.locator("[data-connection-state]");

test("the page while offline, and the icon before a restart", async ({ browser }) => {
  test.setTimeout(150_000);
  let voter!: SimplePhone;
  const game = await openSimpleGame(browser, {
    developers: 4, qa: 4,
    joining: async (lobbyId) => {
      voter = await joinSimple(browser, lobbyId, "Vera", "developers");
      return { phones: [voter], developers: 1, qa: 0 };
    },
  });
  const { page, voters } = game;
  const phones = { host: game, voter };
  try {
    await test.step("offline", async () => {
      await expect(icon(page)).toHaveCount(0);
      await castVote(page, "8");
      await game.context.setOffline(true);
      await game.wire.cut();
      await expect(page.getByText("Connecting to Server...")).toBeVisible();
      await expect(page.getByTestId("simple-screen")).toHaveCount(0);
      await expect(icon(page)).toHaveCount(0);
      await game.context.setOffline(false);
      await expect(page.getByTestId("simple-screen")).toBeVisible({ timeout: 45_000 });
      // The page has forgotten the value, not that there is a vote.
      await expect(page.getByTestId("voted-line")).toHaveText(/^Your vote is in, waiting for \d$/);
      await page.getByTestId("voted-line").tap();
      await expect(page.getByTestId("keep-vote")).toHaveText("Keep vote");
      await expectFits(page, "vote of unknown value", { voters: 8 });
    });

    await test.step("a restart is announced", async () => {
      const sizes = [UPRIGHT, SIDEWAYS, SIMPLE_SIZES.find((s) => s.name === "360x640")!];
      for (const { wire } of Object.values(phones)) {
        // As the server sends it, with more time so the page does not reconnect meanwhile.
        wire.inject("server_shutdown", { message: "Server shutting down for maintenance", reconnectDelayMs: 200_000 });
      }
      const check = async (state: string) => {
        for (const [who, phone] of Object.entries(phones)) {
          await expect(icon(phone.page)).toHaveAttribute("aria-label", "Connection Issues");
          await expectFits(phone.page, `${who} ${state} with the icon`, { voters: 8, sizes });
          for (const size of sizes) {
            await turnTo(phone.page, size);
            const { covered, box, screen } = await icon(phone.page).evaluate((el) => {
              const at = el.getBoundingClientRect();
              const over = [...document.querySelectorAll('[data-testid="simple-screen"] button, .psc-line, .psc-box, .psc-late, [data-testid="phone-status"]')].filter((other) => {
                const b = other.getBoundingClientRect();
                return Math.min(at.right, b.right) - Math.max(at.left, b.left) > 0.5 && Math.min(at.bottom, b.bottom) - Math.max(at.top, b.top) > 0.5;
              });
              return {
                covered: over.map((other) => other.textContent),
                box: { width: at.width, height: at.height, right: at.right, bottom: at.bottom },
                screen: { width: window.innerWidth, height: window.innerHeight },
              };
            });
            const label = `${who} ${state} ${size.name}`;
            expect(covered, `${label}: the icon covers nothing`).toEqual([]);
            expect(box.width, label).toBe(44);
            expect(box.height, label).toBe(44);
            expect(box.right, label).toBeLessThanOrEqual(screen.width);
            expect(box.bottom, label).toBeLessThanOrEqual(screen.height);
          }
        }
      };
      await check("voting");
      await turnTo(page, UPRIGHT);
      await castVote(page, "5");
      await turnTo(voter.page, UPRIGHT);
      await castVote(voter.page, "8");
      await check("voted");
      voters.forEach((b, i) => b.vote(i % 2 ? 3 : 8));
      await expect(page.getByTestId("voted-line")).toHaveText("You voted 5, everyone is in");
      await turnTo(page, UPRIGHT);
      await revealCards(page);
      await check("discussion");
    });
  } finally {
    await game.end();
  }
});
