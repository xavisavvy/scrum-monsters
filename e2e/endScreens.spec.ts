import { test, expect, Page } from "@playwright/test";
import {
  seedName,
  startSoloBattle,
  voteAndAdvance,
} from "./helpers/solo-battle";

/**
 * End-screen flow (Phase 55): real solo game through ticket complete into
 * victory, plus layout geometry that happy-dom cannot measure.
 */

async function reachVictory(page: Page, name: string, tickets = ["TEST-1"]) {
  await seedName(page, name);
  await startSoloBattle(page, name, `${name} Lobby`, tickets);
  for (let i = 0; i < tickets.length; i++) {
    await voteAndAdvance(page);
    if (i < tickets.length - 1) {
      await page.getByRole("button", { name: "Next Ticket" }).click();
      await expect(
        page.getByRole("heading", { name: /submit your estimate/i })
      ).toBeVisible({ timeout: 20000 });
    }
  }
  await expect(page.getByTestId("victory-screen")).toBeVisible({
    timeout: 20000,
  });
}

test.describe("End screens", () => {
  test("ticket complete screen then victory", async ({ page }) => {
    await seedName(page, "EndHost");
    await startSoloBattle(page, "EndHost", "End Flow Lobby", [
      "TEST-1",
      "TEST-2",
    ]);
    await voteAndAdvance(page);

    await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({
      timeout: 20000,
    });
    await expect(
      page.getByRole("heading", { level: 1, name: "Objective Complete!" })
    ).toBeAttached();
    await expect(page.getByTestId("ticket-complete-screen")).toContainText(
      /Up next:\s*TEST-2/
    );
    await expect(page.locator(".battle-screen")).toHaveCount(0);

    await page.getByRole("button", { name: "Next Ticket" }).click();
    await expect(
      page.getByRole("heading", { name: /submit your estimate/i })
    ).toBeVisible({ timeout: 20000 });
    await voteAndAdvance(page);

    await expect(page.getByTestId("victory-screen")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByText("All Objectives Complete!").first()).toBeVisible();
  });

  for (const vp of [
    { width: 800, height: 600 },
    { width: 844, height: 390 },
  ]) {
    test(`victory scroll ${vp.width}x${vp.height}`, async ({ page }) => {
      await reachVictory(page, `Scroll${vp.width}`);
      await page.setViewportSize(vp);

      const main = page.getByTestId("victory-screen");
      const nav = page.locator('nav[aria-label="Actions"]');

      const assertNavInside = async () => {
        const box = await nav.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
      };

      await assertNavInside();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);
      expect(
        await page.evaluate(() =>
          document.body.classList.contains("battle-mode-no-scroll")
        )
      ).toBe(false);
      expect(
        await main.evaluate((el) => el.clientHeight <= window.innerHeight)
      ).toBe(true);

      await page.getByRole("button", { name: "Show all 1 tickets" }).click();
      await main.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await assertNavInside();
      await expect(
        page.getByRole("button", { name: "Back to Lobby" })
      ).toBeVisible();

      await main.evaluate((el) => {
        el.scrollTop = 0;
      });
      await expect(page.getByText("All Objectives Complete!").first()).toBeVisible();

      if (vp.height === 390) {
        expect(
          await main.evaluate((el) => el.scrollHeight > el.clientHeight)
        ).toBe(true);
      }
    });
  }

  test("back to lobby returns the host to the lobby", async ({ page }) => {
    await reachVictory(page, "LobbyBack");
    await page.getByRole("button", { name: "Back to Lobby" }).click();
    await expect(
      page.getByRole("button", { name: /^Developers/ })
    ).toBeVisible({ timeout: 15000 });
  });
});
