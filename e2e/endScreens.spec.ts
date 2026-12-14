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

  // D-11 (WR-05): the victory screen must stay usable at 800x600 and 844x390
  // with 20+ tickets. One real 20-ticket game feeds both viewports; each one
  // asserts that the page really overflows before checking the sticky bar,
  // so the bar assertions cannot pass on a page that never scrolls.
  test("victory scroll with 20 tickets keeps the action bar on screen at 800x600 and 844x390", async ({
    page,
  }) => {
    test.setTimeout(480_000);
    const tickets = Array.from({ length: 20 }, (_, i) => `TEST-${i + 1}`);
    await reachVictory(page, "Scroll20", tickets);

    const main = page.getByTestId("victory-screen");
    const nav = page.locator('nav[aria-label="Actions"]');
    const rows = main.getByTestId("ticket-result-row");

    await page
      .getByRole("button", { name: `Show all ${tickets.length} tickets` })
      .click();
    await expect(rows).toHaveCount(tickets.length);

    for (const vp of [
      { width: 800, height: 600 },
      { width: 844, height: 390 },
    ]) {
      await test.step(`${vp.width}x${vp.height}`, async () => {
        await page.setViewportSize(vp);
        const scrollTo = (pos: "top" | "middle" | "bottom") =>
          main.evaluate((el, p) => {
            const max = el.scrollHeight - el.clientHeight;
            el.scrollTop = p === "top" ? 0 : p === "middle" ? max / 2 : max;
            return el.scrollTop;
          }, pos);
        const navBox = async () => {
          const box = await nav.boundingBox();
          expect(box).not.toBeNull();
          return box!;
        };
        const assertNavInside = async () => {
          const box = await navBox();
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
          await expect(
            page.getByRole("button", { name: "Back to Lobby" })
          ).toBeInViewport();
        };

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

        // The page really overflows: by more than a full screen.
        const { scrollHeight, clientHeight } = await main.evaluate((el) => ({
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
        }));
        expect(scrollHeight).toBeGreaterThan(clientHeight * 2);

        // Top: the last ticket is below the fold, yet the bar is on screen.
        expect(await scrollTo("top")).toBe(0);
        const lastBelowFold = await rows.last().boundingBox();
        expect(lastBelowFold!.y).toBeGreaterThan(vp.height);
        await assertNavInside();
        await expect(page.getByText("All Objectives Complete!").first()).toBeVisible();

        // Middle and bottom: the container scrolls and the bar stays put.
        expect(await scrollTo("middle")).toBeGreaterThan(0);
        await assertNavInside();

        expect(await scrollTo("bottom")).toBeGreaterThan(clientHeight);
        await assertNavInside();
        // The bar sits in flow, so it never covers the last ticket.
        await expect(rows.last()).toBeInViewport();
        const lastAtBottom = await rows.last().boundingBox();
        expect(lastAtBottom!.y + lastAtBottom!.height).toBeLessThanOrEqual(
          (await navBox()).y
        );

        await scrollTo("top");
        await expect(page.getByText("All Objectives Complete!").first()).toBeVisible();
      });
    }
  });

  test("back to lobby returns the host to the lobby", async ({ page }) => {
    await reachVictory(page, "LobbyBack");
    await page.getByRole("button", { name: "Back to Lobby" }).click();
    await expect(
      page.getByRole("button", { name: /^Developers/ })
    ).toBeVisible({ timeout: 15000 });
  });
});
