// bosses: bug-hydra, meeting-lich
import { expect, test, type Page } from "@playwright/test";
import { BOSS_NAMES } from "../../shared/bossCopy";
import type { BossType } from "../../shared/bossTypes";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openPhonePage, resizePhone } from "../helpers/phone";
import {
  beginBattle, checkAt, createPhoneLobby, dropRingShots, emitFrom, joinRaider, shoot, type Raider,
} from "../helpers/phone-battle";

/** The four round buttons after voting (66-24, 60-12). scripts/e2e/phone-wide.mjs actions. */
test.skip(!process.env.E2E_PHONE_WIDE);

const BOSS = (process.env.E2E_FORCED_BOSS || "bug-hydra") as BossType;
const SIZES: PhoneSize[] = [...PHONE_SIZES, ...SHORT_SIZES];
const SHOTS = new Set(["375x667", "667x375"]);
/** UI-SPEC "Battle: actions after voting": the sprite box. */
const SPRITE_HEIGHT: Record<string, number> = {
  "375x667": 351,
  "667x375": 175,
  "390x844": 447,
  "844x390": 169,
  "375x548": 252,
  "667x325": 145,
};

/** The narrowest phone: only the buttons are measured here, at 44px. */
const NARROW: PhoneSize = { name: "320x568", width: 320, height: 568, notch: "none" };

const size = (name: string) => SIZES.find((s) => s.name === name)!;

/** Every box a press must leave where it is. */
async function boxes(page: Page) {
  const of = async (id: string) =>
    page.getByTestId(id).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map(Math.round);
      }),
    );
  return {
    sprite: await of("sprite-box"),
    buttons: await of("action-button"),
    voted: await of("voted-line"),
    menu: await of("menu-button"),
  };
}

async function noToasts(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });
}

/** Four buttons: a row upright, three over Items sideways, at the spec's sizes. */
async function measureButtons(page: Page, at: PhoneSize, state: string): Promise<void> {
  await checkAt(page, at, state);
  const sideways = at.width > at.height;
  await expect(async () => {
    const { sprite, buttons } = await boxes(page);
    expect(buttons).toHaveLength(4);
    if (at.name in SPRITE_HEIGHT) {
      expect(Math.abs(sprite[0][3] - SPRITE_HEIGHT[at.name]), `${state} ${at.name}: sprite box is ${sprite[0][3]}`)
        .toBeLessThanOrEqual(1);
    }
    const xs = new Set(buttons.map((b) => b[0]));
    const ys = new Set(buttons.map((b) => b[1]));
    expect([ys.size, xs.size], `${state} ${at.name}: rows and columns`).toEqual(sideways ? [2, 3] : [1, 4]);
    // Under 344px of battle width the buttons are 44px.
    const side = at.width < 344 ? 44 : 48;
    expect(buttons.every((b) => b[2] === side && b[3] === side), `${state} ${at.name}: ${side}px`).toBe(true);
    const left = Math.min(...xs);
    const right = Math.max(...buttons.map((b) => b[0] + b[2]));
    if (sideways) {
      const width = right - left;
      const height = Math.max(...buttons.map((b) => b[1] + b[3])) - Math.min(...ys);
      expect([width, height], `${state} ${at.name}: grid`).toEqual([168, 108]);
      const column = (await page.locator(".pb-actions").first().boundingBox())!.width;
      expect(column, `${state} ${at.name}: right column`).toBe(200);
      // Items is alone on the second row, under the middle of the three.
      expect(Math.abs(buttons[3][0] + buttons[3][2] / 2 - (left + right) / 2), `${state} ${at.name}: Items centred`)
        .toBeLessThanOrEqual(1);
    } else {
      expect(right - left, `${state} ${at.name}: row width`).toBe(4 * side + 3 * 8);
      expect(Math.abs((left + right) / 2 - at.width / 2), `${state} ${at.name}: row centred`).toBeLessThanOrEqual(1);
    }
  }).toPass({ timeout: 3_000 });
}

/** Presses each button; the caption names it and nothing moves. Items opens its panel. */
async function pressAll(page: Page, at: PhoneSize): Promise<void> {
  const state = at.name;
  await noToasts(page);
  const caption = page.getByTestId("ability-caption");
  const buttons = page.getByTestId("action-button");
  const before = await boxes(page);
  for (let i = 0; i < 4; i++) {
    const label = (await buttons.nth(i).getAttribute("aria-label"))!;
    // Locked, empty and cooling buttons are aria-disabled and still take the press.
    await buttons.nth(i).click({ force: true });
    await expect(caption, `${state}: button ${i}`).toHaveText(label.split(/[.,]/)[0]);
    if (label.startsWith("Items")) {
      const panel = page.getByRole("dialog", { name: "Items" });
      await expect(panel).toContainText("No items yet");
      await expect(panel).toContainText("You get one when a ticket closes.");
      await expect(panel.getByRole("button", { name: "Close" })).toBeInViewport();
      await checkAt(page, at, "items panel");
      if (SHOTS.has(at.name)) await shoot(page, `actions-items-${at.name}`);
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
    }
    expect(await boxes(page), `${state}: ${label} moved something`).toEqual(before);
  }
}

/** Holds each button; its tooltip fits on the screen, clear of the buttons, and nothing is used. */
async function holdAll(page: Page, at: PhoneSize): Promise<void> {
  const tip = page.getByRole("tooltip");
  const buttons = page.getByTestId("action-button");
  const before = await boxes(page);
  const screenSize = page.viewportSize()!;
  for (let i = 0; i < 4; i++) {
    const label = (await buttons.nth(i).getAttribute("aria-label"))!;
    const [x, y, w, h] = before.buttons[i];
    await page.mouse.move(x + w / 2, y + h / 2);
    await page.mouse.down();
    await expect(tip, `${at.name}: button ${i}`).toContainText(label.split(/[.,]/)[0]);
    const box = (await tip.boundingBox())!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= screenSize.width, `${at.name}: ${label} tooltip on screen`).toBe(true);
    const covered = before.buttons.some((b) => box.x < b[0] + b[2] && box.x + box.width > b[0] && box.y < b[1] + b[3] && box.y + box.height > b[1]);
    expect(covered, `${at.name}: ${label} tooltip covers a button`).toBe(false);
    const status = (await page.getByTestId("warning-line").boundingBox())!;
    expect(box.y, `${at.name}: ${label} tooltip covers the warning line`).toBeGreaterThanOrEqual(status.y + status.height);
    expect(await boxes(page), `${at.name}: holding ${label} moved something`).toEqual(before);
    if (i === 0 && SHOTS.has(at.name)) await shoot(page, `actions-hold-${at.name}`);
    await page.mouse.up();
    await expect(tip).toHaveCount(0);
    if (label.startsWith("Items")) {
      await expect(page.getByRole("dialog", { name: "Items" }), "a hold opened the panel").toHaveCount(0);
    }
    expect(await buttons.nth(i).getAttribute("aria-label"), "a hold used the button").toBe(label);
  }
}

test("four buttons after voting, at every phone size", async ({ browser }) => {
  test.setTimeout(150_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  const sent = await dropRingShots(page);
  let bot: Raider | undefined;
  try {
    const lobbyId = await createPhoneLobby(page);
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, ["ACTIONS-1"]);
    await expect(page.getByRole("dialog", { name: BOSS_NAMES[BOSS] })).toBeHidden({ timeout: 10_000 });
    await expect(page.getByTestId("vote-submit")).toBeVisible();
    await expect(page.getByTestId("action-button")).toHaveCount(0);

    await page.getByRole("button", { name: "5", exact: true }).tap();
    await page.getByTestId("vote-submit").tap();
    await expect(page.getByTestId("voted-line")).toContainText("waiting for 1");
    await noToasts(page);
    for (const at of SIZES) {
      await measureButtons(page, at, "voted");
      if (SHOTS.has(at.name)) await shoot(page, `actions-${BOSS}-${at.name}`);
    }
    await measureButtons(page, NARROW, "voted");

    for (const at of [size("375x667"), size("667x375"), size("667x325")]) {
      await resizePhone(page, at);
      await measureButtons(page, at, "before pressing");
      await holdAll(page, at);
      await pressAll(page, at);
      await noToasts(page);
      await checkAt(page, at, "pressed");
    }
    expect(sent().player_projectile, "a button press shot").toBe(0);

    // The ticket details list both abilities, the special and the items: none yet.
    await resizePhone(page, size("375x667"));
    await page.getByTestId("voted-line").click();
    const details = page.getByRole("dialog", { name: "Ticket details" });
    await expect(details.getByRole("heading", { name: "Your buttons" })).toBeVisible();
    await expect(details.locator(".pa-row")).toHaveCount(4);
    await expect(details.locator(".pa-row").last()).toHaveText("ItemsYou get one when a ticket closes.");
    await checkAt(page, size("375x667"), "details");
    await page.keyboard.press("Escape");

    if (BOSS === "meeting-lich") {
      // Unlock both abilities, so silence has something to lock.
      await emitFrom(page, "dev_grant_class_xp", { tier: "Master" });
      const abilities = page.locator('[data-hint-target="ability-bar"] button');
      await expect(page.locator('[data-testid="action-button"][aria-label*="Locked"]')).toHaveCount(0);
      for (const at of [size("375x667"), size("667x375")]) {
        await resizePhone(page, at);
        await noToasts(page);
        const before = await boxes(page);
        // A real silence picks its target at random, so it is put in the store.
        await page.evaluate(async () => {
          const path = "/src/lib/stores/useGameState.tsx";
          const { useGameState } = await import(/* @vite-ignore */ path);
          const { currentPlayer, activeEffects } = useGameState.getState();
          useGameState.setState({
            activeEffects: {
              ...activeEffects,
              [currentPlayer.id]: [
                { effectType: "silenced", value: 1, durationMs: 8_000, startedAt: Date.now(), expiresAt: Date.now() + 8_000 },
              ],
            },
          });
        });
        const silenced = abilities.and(page.locator('[aria-label*="Silenced"]'));
        await expect(silenced).toHaveCount(2);
        await expect(silenced.first()).toHaveText(/\d/);
        expect(await boxes(page), `${at.name}: silence moved something`).toEqual(before);
        await checkAt(page, at, "silenced");
        if (SHOTS.has(at.name)) await shoot(page, `actions-silenced-${at.name}`);
        await expect(silenced).toHaveCount(0, { timeout: 12_000 });
      }
    } else {
      // The longest ability names take a second line sideways, and nothing moves.
      await page.evaluate(async () => {
        const path = "/src/lib/stores/useGameState.tsx";
        const { useGameState } = await import(/* @vite-ignore */ path);
        const { currentPlayer } = useGameState.getState();
        useGameState.setState({ currentPlayer: { ...currentPlayer, avatar: "paladin" } });
      });
      for (const name of ["375x667", "667x375", "667x325"]) {
        await resizePhone(page, size(name));
        await noToasts(page);
        const before = await boxes(page);
        await page.getByTestId("action-button").nth(1).click({ force: true });
        await expect(page.getByTestId("ability-caption")).toHaveText("Divine Intervention");
        expect(await boxes(page), `${name}: the long name moved something`).toEqual(before);
        await checkAt(page, size(name), "long name");
        if (SHOTS.has(name)) await shoot(page, `actions-long-name-${name}`);
      }
    }
    expect(sent().player_projectile, "a button press shot").toBe(0);
  } finally {
    bot?.socket.disconnect();
    await phone.close();
  }
});

test("a spectator gets no buttons", async ({ browser }) => {
  test.setTimeout(100_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  let bot: Raider | undefined;
  try {
    const lobbyId = await createPhoneLobby(page, "Spectators");
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, ["ACTIONS-1"]);
    await expect(page.getByTestId("voted-line")).toContainText("Spectating");
    await expect(page.getByRole("dialog", { name: BOSS_NAMES[BOSS] })).toBeHidden({ timeout: 10_000 });
    for (const at of [size("375x667"), size("667x375")]) {
      await checkAt(page, at, "spectator");
      await expect(page.getByTestId("action-button")).toHaveCount(0);
      await expect(page.getByTestId("ability-caption")).toHaveCount(0);
    }
  } finally {
    bot?.socket.disconnect();
    await phone.close();
  }
});
