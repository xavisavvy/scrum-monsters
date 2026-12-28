import { expect, test, type Locator, type Page } from "@playwright/test";
import { startSimpleTable } from "./helpers/simple-table";
import { seedName, startSoloBattle } from "./helpers/solo-battle";

/**
 * Dialogs, settings panels and menus from a phone to a large desktop: each one
 * stays on screen, never scrolls sideways and keeps its close button in reach.
 */

const VIEWPORTS = {
  phone: { width: 375, height: 812 },
  tablet: { width: 768, height: 1024 },
  laptop: { width: 1280, height: 800 },
  desktop: { width: 1920, height: 1080 },
  landscape: { width: 812, height: 375 },
} as const;

async function expectFits(page: Page, panel: Locator, name: string) {
  await expect(panel).toBeVisible();
  const size = page.viewportSize()!;
  // The panel slides in, so wait for it to come to rest.
  await expect(async () => {
    const box = (await panel.boundingBox())!;
    expect(box.x, `${name}: left edge`).toBeGreaterThanOrEqual(-0.5);
    expect(box.y, `${name}: top edge`).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width, `${name}: right edge`).toBeLessThanOrEqual(size.width + 0.5);
    expect(box.y + box.height, `${name}: bottom edge`).toBeLessThanOrEqual(size.height + 0.5);
  }).toPass({ timeout: 5000 });

  const sideways = await panel.evaluate((el) =>
    [el, ...el.querySelectorAll("*")]
      .filter((e) => /auto|scroll/.test(window.getComputedStyle(e).overflowY) && e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.className.toString()),
  );
  expect(sideways, `${name}: scrolls sideways`).toEqual([]);

  const close = panel.getByRole("button", { name: /^close/i }).first();
  await expect(close, `${name}: close button`).toBeInViewport({ ratio: 1 });
  const closeBox = (await close.boundingBox())!;
  expect(Math.min(closeBox.width, closeBox.height), `${name}: close button size`).toBeGreaterThanOrEqual(43.5);
}

test("lobby settings and the settings panel fit every screen size", async ({ page }) => {
  test.setTimeout(90_000);
  await startSimpleTable(page, { hostName: "FitHost", lobbyName: "Fit Lobby" });

  for (const [name, size] of Object.entries(VIEWPORTS)) {
    await page.setViewportSize(size);
    // Below 768px wide the lobby is the phone one, where both sit in the menu.
    const phone = size.width < 768;
    const menu = page.getByRole("button", { name: "Menu" });
    const openFromMenu = async (row: string) => {
      await menu.click();
      await page.getByRole("button", { name: row, exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);
    };

    const lobbySettings = page.getByRole("button", { name: /Lobby Settings/ });
    if (phone) await openFromMenu("Lobby settings");
    else await lobbySettings.click();
    const dialog = page.getByRole("dialog", { name: /Lobby Settings/ });
    await expectFits(page, dialog, `lobby settings, ${name}`);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(phone ? menu : lobbySettings).toBeFocused();

    if (phone) await openFromMenu("Settings");
    else await page.getByRole("button", { name: "⚙️ Settings", exact: true }).click();
    const settings = page.getByRole("dialog");
    await expectFits(page, settings, `settings, ${name}`);
    await page.keyboard.press("Escape");
    await expect(settings).toBeHidden();
  }
});

test("lobby settings use two columns once there is room", async ({ page }) => {
  await startSimpleTable(page, { hostName: "ColsHost", lobbyName: "Columns Lobby" });
  await page.getByRole("button", { name: /Lobby Settings/ }).click();
  const mode = page.getByRole("region", { name: "Game Mode" });
  const scale = page.getByRole("region", { name: "Estimation Scale" });

  await expect(async () => {
    expect((await scale.boundingBox())!.x).toBeGreaterThan((await mode.boundingBox())!.x + 100);
  }).toPass({ timeout: 5000 });

  await page.setViewportSize(VIEWPORTS.phone);
  await expect(async () => {
    expect(Math.abs((await scale.boundingBox())!.x - (await mode.boundingBox())!.x)).toBeLessThan(2);
  }).toPass({ timeout: 5000 });
});

test("battle panels own their keys: Tab moves focus and Space presses buttons", async ({ page }) => {
  await seedName(page, "KeysHost");
  await startSoloBattle(page, "KeysHost", "Keys Lobby");

  await page.getByRole("button", { name: "⚙️ Settings", exact: true }).click();
  const settings = page.getByRole("dialog");
  await expect(settings).toBeVisible();
  // Space used to make the character jump and never reached the button.
  const low = settings.getByRole("radio", { name: "Low" });
  await low.focus();
  await page.keyboard.press("Space");
  await expect(low).toBeChecked();
  await page.keyboard.press("Tab");
  // Tab used to open the controls window over the panel.
  await expect(page.locator("[data-controls-window]")).toHaveCount(0);
  await expect(settings).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();

  // In the arena, Tab still opens and closes the controls window.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Tab");
  const controls = page.getByRole("dialog", { name: /Controls/ });
  await expectFits(page, controls, "controls");
  await page.keyboard.press("Tab");
  await expect(controls).toBeHidden();
});

test("Help and Abandon Quest are reachable on a phone", async ({ page }) => {
  await seedName(page, "HudHost");
  await startSoloBattle(page, "HudHost", "Hud Lobby");
  await page.setViewportSize(VIEWPORTS.phone);

  // On a phone both are rows of the one menu.
  const menu = page.getByRole("button", { name: "Menu" });
  await expect(menu).toBeInViewport({ ratio: 1 });
  await menu.click();
  const rows = page.getByRole("dialog", { name: "Menu" });
  for (const help of ["Replay tutorial", "Reset all hints"]) {
    await expect(rows.getByRole("button", { name: help })).toBeInViewport({ ratio: 1 });
  }
  const abandon = rows.getByRole("button", { name: "Abandon Quest" });
  await expect(abandon).toBeInViewport({ ratio: 1 });
  await abandon.click();
  const confirm = page.getByRole("alertdialog", { name: /Abandon Quest/ });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
});
