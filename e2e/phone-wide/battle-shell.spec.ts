// bosses: bug-hydra, heisenbug, meeting-lich
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { BOSS_NAMES } from "../../shared/bossCopy";
import type { BossType } from "../../shared/bossTypes";
import { checkLayout, PHONE_SIZES, SHORT_SIZES } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone } from "../helpers/phone";
import { startSoloBattle } from "../helpers/solo-battle";

/**
 * The frame of the phone battle and its boss area (66-14), with the preview
 * flag. The hero line, panel, menu and bar have their own specs.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

const BOSS = (process.env.E2E_FORCED_BOSS || "bug-hydra") as BossType;

/** UI-SPEC height budgets before voting: the sprite box. */
const SPRITE_HEIGHT: Record<string, number> = {
  "375x667": 171,
  "667x375": 175,
  "390x844": 267,
  "844x390": 169,
  "375x548": 100,
  "667x325": 145,
};
const SIZES = [...PHONE_SIZES, ...SHORT_SIZES];
const SHOT_DIR = process.env.E2E_SHOT_DIR;

/** Runs `change` on the app's own game store (the dev server serves its module). */
async function onStore(page: Page, change: { warning?: string | null; phase?: string }): Promise<void> {
  await page.evaluate(async ({ warning, phase }) => {
    const path = "/src/lib/stores/useGameState.tsx";
    const { useGameState } = await import(/* @vite-ignore */ path);
    const state = useGameState.getState();
    if (warning) {
      state.setSpecialWarning(
        {
          id: "e2e-warning",
          kind: warning,
          targetIds: [state.currentPlayer.id],
          percent: 25,
          effectDurationMs: 5000,
          bossType: "",
        },
        60_000,
      );
    } else if (warning === null) {
      state.clearSpecialWarning();
    }
    if (phase) state.setLobby({ ...state.currentLobby, gamePhase: phase });
  }, change);
}

/** The boxes that a warning must not move. */
async function fixedBoxes(page: Page) {
  const ids = ["boss-name", "boss-hp", "warning-line", "sprite-box"];
  const boxes = await Promise.all(ids.map((id) => page.getByTestId(id).boundingBox()));
  return Object.fromEntries(ids.map((id, i) => [id, boxes[i]]));
}

test("the boss area holds its size at every phone size and state", async ({ browser }) => {
  test.setTimeout(120_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  try {
    await page.goto("/play");
    await page.getByRole("button", { name: "Create Battle Lobby" }).click();
    await page.locator('input[name="hostName"]').fill("Host");
    await page.locator('input[name="lobbyName"]').fill("Boss frame");
    await page.getByRole("button", { name: /create battle lobby/i }).click();
    await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 30_000 });
    await confirmAvatar(page);
    await openLobbyTab(page, "Party");
    await page.getByRole("button", { name: /^Developers/ }).click();
    await openLobbyTab(page, "Tickets");
    await page.getByLabel("Add tickets").fill("BOSS-1");
    await page.getByRole("button", { name: /^Add$/ }).click();
    await page.getByRole("button", { name: /begin battle/i }).click();

    const sprite = page.getByTestId("sprite-box");
    await expect(sprite).toBeVisible({ timeout: 20_000 });
    // The new bosses open with an intro card, which closes by itself.
    await expect(page.getByRole("dialog", { name: BOSS_NAMES[BOSS] })).toBeHidden({ timeout: 10_000 });
    await expect(sprite).toHaveAccessibleName(`Attack ${BOSS_NAMES[BOSS]}`);
    const warningLine = page.getByTestId("warning-line");

    for (const size of SIZES) {
      // Turning the phone must keep this element, not mount a new one.
      await sprite.evaluate((el) => ((el as HTMLElement & { __kept?: boolean }).__kept = true));
      await resizePhone(page, size);
      expect(await sprite.evaluate((el) => (el as HTMLElement & { __kept?: boolean }).__kept), size.name).toBe(true);

      await onStore(page, { warning: null });
      const height = (await sprite.boundingBox())!.height;
      expect(height, `${size.name}: sprite box height`).toBeGreaterThanOrEqual(SPRITE_HEIGHT[size.name] - 1);
      expect(await checkLayout(page, { state: size.name })).toEqual([]);
      if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, `${size.name}-${BOSS}.png`) });

      const before = await fixedBoxes(page);
      for (const warning of ["phase_out", "silence", "drain"]) {
        const quiet = await warningLine.textContent();
        await onStore(page, { warning });
        await expect(warningLine).not.toHaveText(quiet!);
        expect(await fixedBoxes(page), `${size.name}: ${warning} moved something`).toEqual(before);
        expect(await checkLayout(page, { state: `${size.name} ${warning}` })).toEqual([]);
        await onStore(page, { warning: null });
      }
    }

    // Set on the page only: the boss stays, and the box stops being a button.
    for (const phase of ["reveal", "discussion"]) {
      await onStore(page, { phase });
      await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", phase);
      for (const size of SIZES) {
        await resizePhone(page, size);
        expect((await sprite.boundingBox())!.height, `${phase} ${size.name}`).toBeGreaterThanOrEqual(96);
        // The hero line measures itself, so it follows a turn one frame later.
        await expect(async () => {
          expect(await checkLayout(page, { state: `${phase} ${size.name}` })).toEqual([]);
        }).toPass({ timeout: 1_000 });
      }
      expect(await sprite.evaluate((el) => el.tagName)).toBe("DIV");
    }
    expect(phone.sent.filter((name) => /attack|projectile/.test(name))).toEqual([]);
  } finally {
    await phone.close();
  }
});

test("without the preview flag a phone still shows today's battle", async ({ browser }) => {
  const phone = await openPhonePage(browser, SIZES[0], { preview: false });
  try {
    await startSoloBattle(phone.page, "Host", "Old battle");
    await expect(phone.page.locator(".battle-screen")).toBeVisible();
    await expect(phone.page.getByTestId("phone-battle")).toHaveCount(0);
  } finally {
    await phone.close();
  }
});
