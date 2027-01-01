// bosses: bug-hydra, heisenbug
// items: heal_potion:5,damage_boost:5,shield:5,bomb:2,revive_token:2,cold_brew:2,cleanse:2
import { expect, test, type Locator, type Page } from "@playwright/test";
import { BOSS_NAMES } from "../../shared/bossCopy";
import type { BossType } from "../../shared/bossTypes";
import { ITEM_REFUSALS, refusalReason } from "../../shared/itemCopy";
import { ITEM_DEFINITIONS, ITEM_ORDER, type ItemType } from "../../shared/itemTypes";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openPhonePage, resizePhone } from "../helpers/phone";
import {
  beginBattle, checkAt, createPhoneLobby, dropRingShots, emitFrom, joinRaider, shoot, type Raider, type Sent,
} from "../helpers/phone-battle";
import { tapsCount, toastsGone } from "../helpers/simple-table";

/**
 * The phone's items (60-UI-SPEC checks 1 to 4). damage_boost and shield start at 5
 * because one is used at each size, and heal_potion to get back to full HP. scripts/e2e/phone-wide.mjs items.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

const BOSS = (process.env.E2E_FORCED_BOSS || "bug-hydra") as BossType;
const NARROW: PhoneSize = { name: "320x568", width: 320, height: 568, notch: "none" };
const SIZES: PhoneSize[] = [...PHONE_SIZES, ...SHORT_SIZES, NARROW];
const SHOTS = new Set(["375x667", "667x375", "375x548", "667x325", "320x568"]);

const itemsButton = (page: Page) => page.locator('[data-testid="action-button"][aria-label^="Items"]');
const panelOf = (page: Page) => page.getByRole("dialog", { name: "Items" });
const rowOf = (page: Page, type: ItemType) =>
  panelOf(page).locator(".items-row").filter({ hasText: `${ITEM_DEFINITIONS[type].name} x` });
const toasts = (page: Page) => page.locator("[data-sonner-toast]");

/** The client's own counts and the item it is waiting on. */
const itemStore = (page: Page) =>
  page.evaluate(async () => {
    const path = "/src/lib/stores/useItemStore.tsx";
    const { useItemStore } = await import(/* @vite-ignore */ path);
    const { inventory, pendingItem } = useItemStore.getState();
    return { counts: Object.fromEntries(inventory) as Record<string, number>, pendingItem };
  });

interface Battle {
  page: Page;
  sent: string[];
  shots: () => Sent;
  used: () => number;
  end: () => Promise<void>;
}

/** A battle with a second player who has not voted, so it stays open, and the host voted. */
async function voted(browser: Parameters<typeof openPhonePage>[0]): Promise<Battle> {
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page, sent } = phone;
  let bot: Raider | undefined;
  const end = async () => {
    bot?.socket.disconnect();
    await phone.close();
  };
  try {
    const shots = await dropRingShots(page);
    const lobbyId = await createPhoneLobby(page);
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, ["ITEMS-1"]);
    await expect(page.getByRole("dialog", { name: BOSS_NAMES[BOSS] })).toBeHidden({ timeout: 10_000 });
    await page.getByRole("button", { name: "5", exact: true }).tap();
    await page.getByTestId("vote-submit").tap();
    await expect(itemsButton(page)).toBeVisible();
    return { page, sent, shots, used: () => sent.filter((name) => name === "use_item").length, end };
  } catch (error) {
    await end();
    throw error;
  }
}

const middle = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
};

/** Where the things around the panel sit. */
const behind = (page: Page) =>
  page.evaluate(() =>
    ["boss-name", "boss-hp", "warning-line", "sprite-box", "action-button", "voted-line"].flatMap((id) =>
      [...document.querySelectorAll(`[data-testid="${id}"]`)].map((el) => {
        const r = el.getBoundingClientRect();
        return [id, ...[r.x, r.y, r.width, r.height].map(Math.round)].join(" ");
      }),
    ),
  );

/** Opens the panel and waits until its rows take taps. */
async function openPanel(page: Page): Promise<Locator> {
  await tapsCount(page);
  await itemsButton(page).tap();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  // Rows ignore pointer taps for 500 ms after the panel opens.
  await page.waitForTimeout(650);
  return panel;
}

/** A point of the screen outside the panel, over the boss where there is room. */
async function outside(page: Page): Promise<readonly [number, number]> {
  const panel = (await panelOf(page).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  const inPanel = ([x, y]: readonly [number, number]) =>
    x >= panel.x - 1 && x <= panel.x + panel.width + 1 && y >= panel.y - 1 && y <= panel.y + panel.height + 1;
  const boss = await middle(page.getByTestId("sprite-box"));
  const point = [boss, [width / 2, 6] as const, [6, height / 2] as const, [width - 6, height / 2] as const]
    .find((candidate) => !inPanel(candidate));
  expect(point, `no room outside the panel ${JSON.stringify(panel)} in ${width}x${height}`).toBeTruthy();
  return point!;
}

test("checks 1 to 3: the button, the panel and double taps at every size", async ({ browser }) => {
  test.skip(BOSS !== "bug-hydra", "the layout part runs for one boss");
  test.setTimeout(240_000);
  const game = await voted(browser);
  const { page, shots, used } = game;
  try {
    for (const [index, size] of SIZES.entries()) {
      const at = size.name;
      await resizePhone(page, size);
      await toastsGone(page);
      await checkAt(page, size, "items");
      const before = await behind(page);

      // Check 1: four buttons of 44px or more, no wrap or scroll.
      const buttons = await page.getByTestId("action-button").all();
      expect(buttons, `check 1 ${at}`).toHaveLength(4);
      const boxes = await Promise.all(buttons.map(async (button) => (await button.boundingBox())!));
      for (const box of boxes) {
        expect(Math.min(box.width, box.height), `check 1 ${at}: size`).toBeGreaterThanOrEqual(43.5);
        expect(box.x + box.width, `check 1 ${at}: right edge`).toBeLessThanOrEqual(size.width);
        expect(box.y + box.height, `check 1 ${at}: bottom edge`).toBeLessThanOrEqual(size.height);
      }
      const rows = new Set(boxes.map((box) => Math.round(box.y))).size;
      expect(rows, `check 1 ${at}: rows`).toBe(size.width > size.height ? 2 : 1);

      // Check 3: a double tap on the Items button uses nothing.
      let usedBefore = used();
      const [bx, by] = await middle(itemsButton(page));
      await tapsCount(page);
      await page.touchscreen.tap(bx, by);
      await page.touchscreen.tap(bx, by);
      await page.waitForTimeout(700);
      expect(used(), `check 3 ${at}: double tap on Items`).toBe(usedBefore);
      if (await panelOf(page).isVisible()) await page.keyboard.press("Escape");
      await expect(panelOf(page)).toBeHidden();

      // Check 2: seven rows, each reachable, X on screen, no horizontal scroll.
      const panel = await openPanel(page);
      await expect(panel.locator(".items-row"), `check 2 ${at}`).toHaveCount(ITEM_ORDER.length);
      if (SHOTS.has(at)) await shoot(page, `items-panel-${at}`);
      const close = panel.getByRole("button", { name: "Close" });
      for (const type of ITEM_ORDER) {
        const row = rowOf(page, type);
        await row.scrollIntoViewIfNeeded();
        await expect(row, `check 2 ${at}: ${type} row`).toBeInViewport({ ratio: 0.99 });
        const box = (await row.boundingBox())!;
        expect(box.height, `check 2 ${at}: ${type} height`).toBeGreaterThanOrEqual(47.5);
        // Nothing lies over it, the panel's own edges included.
        expect(
          await row.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return [r.y + 3, r.y + r.height / 2, r.bottom - 3].every((y) => el.contains(document.elementFromPoint(r.x + r.width / 2, y)));
          }),
          `check 2 ${at}: ${type} row is covered or clipped`,
        ).toBe(true);
        await expect(close, `check 2 ${at}: X`).toBeInViewport({ ratio: 1 });
      }
      if (SHOTS.has(at)) await shoot(page, `items-panel-end-${at}`);
      const sideScroll = await panel.evaluate((root) =>
        [document.documentElement, root, ...root.querySelectorAll("*")]
          .filter((el) => el.scrollWidth > el.clientWidth + 1 && !["visible", "clip", "hidden"].includes(window.getComputedStyle(el).overflowX))
          .map((el) => `${el.tagName}.${el.className} ${el.scrollWidth}>${el.clientWidth}`),
      );
      expect(sideScroll, `check 2 ${at}: horizontal scroll`).toEqual([]);

      // Check 2: a tap outside closes it and fires no shot.
      const fired = shots();
      const [ox, oy] = await outside(page);
      await page.touchscreen.tap(ox, oy);
      await expect(panel, `check 2 ${at}: tap outside`).toBeHidden();
      await page.waitForTimeout(700);
      expect(shots(), `check 2 ${at}: the tap outside shot`).toEqual(fired);
      expect(used(), `check 2 ${at}: the tap outside used an item`).toBe(usedBefore);
      expect(await behind(page), `check 1 ${at}: the panel moved something`).toEqual(before);

      // Check 3: a double tap on a row uses one item.
      const type: ItemType = index % 2 ? "shield" : "damage_boost";
      await openPanel(page);
      const row = rowOf(page, type);
      await row.scrollIntoViewIfNeeded();
      const [rx, ry] = await middle(row);
      const held = (await itemStore(page)).counts[type];
      usedBefore = used();
      await page.touchscreen.tap(rx, ry);
      await page.touchscreen.tap(rx, ry);
      await expect(panelOf(page)).toBeHidden();
      await expect.poll(async () => (await itemStore(page)).counts[type], { message: `check 3 ${at}` }).toBe(held - 1);
      await page.waitForTimeout(700);
      expect(used(), `check 3 ${at}: double tap on a row`).toBe(usedBefore + 1);
      expect(shots(), `check 3 ${at}: the second tap shot`).toEqual(fired);
      await expect(panelOf(page), `check 3 ${at}: the second tap reopened the panel`).toBeHidden();
    }
  } finally {
    await game.end();
  }
});

/** Your HP and its maximum, as the client holds them. */
const hp = (page: Page) =>
  page.evaluate(async () => {
    const path = "/src/lib/stores/useGameState.tsx";
    const { useGameState } = await import(/* @vite-ignore */ path);
    const { currentLobby, currentPlayer } = useGameState.getState();
    const own = currentLobby.playerCombatStates[currentPlayer.id];
    return { now: own.hp as number, max: own.maxHp as number };
  });

/**
 * Full HP, with a few seconds to spare. The boss hurts everyone every few seconds,
 * so this waits for a hit and heals right after it.
 */
async function fillHp(page: Page): Promise<void> {
  const before = (await hp(page)).now;
  await expect.poll(async () => (await hp(page)).now, { timeout: 30_000, message: "a boss hit" }).toBeLessThan(before);
  await emitFrom(page, "use_item", { itemType: "heal_potion" });
  await expect.poll(async () => { const { now, max } = await hp(page); return max - now; }).toBe(0);
}

/** One toast with the sentence, the count as it was, and the reason in the row. */
async function expectRefused(game: Battle, type: ItemType, sentence: string, send: () => Promise<void>): Promise<void> {
  const { page, used } = game;
  await toastsGone(page);
  if (type === "heal_potion") await fillHp(page);
  const held = (await itemStore(page)).counts[type];
  await send();
  await expect(toasts(page), `check 4 ${type}: toast`).toHaveText([sentence]);
  await page.waitForTimeout(500);
  await expect(toasts(page), `check 4 ${type}: one toast`).toHaveCount(1);
  expect((await itemStore(page)).counts[type], `check 4 ${type}: count`).toBe(held);

  await openPanel(page);
  const row = rowOf(page, type);
  await row.scrollIntoViewIfNeeded();
  await expect(row, `check 4 ${type}: reason`).toContainText(refusalReason(sentence));
  await expect(row).toContainText(`x${held}`);
  await expect(row).toHaveAttribute("aria-disabled", "true");
  const before = used();
  await row.tap({ force: true });
  await expect(toasts(page), `check 4 ${type}: tapping the row`).toHaveText([sentence]);
  expect(used(), `check 4 ${type}: a greyed row sent`).toBe(before);
  await expect(panelOf(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panelOf(page)).toBeHidden();
}

test("check 4: refusals keep the item, and the next one works", async ({ browser }) => {
  test.skip(BOSS !== "bug-hydra", "one boss is enough");
  test.setTimeout(150_000);
  const game = await voted(browser);
  const { page } = game;
  try {
    const refused: [ItemType, string][] = [
      ["heal_potion", ITEM_REFUSALS.hpFull],
      ["cold_brew", ITEM_REFUSALS.noCooldown],
      ["cleanse", ITEM_REFUSALS.nothingToCleanse],
      ["revive_token", ITEM_REFUSALS.nobodyDown],
    ];
    for (const [type, sentence] of refused) {
      await expectRefused(game, type, sentence, () => emitFrom(page, "use_item", { itemType: type }));
    }

    // The app's own send sets pendingItem, and the refusal has to clear it.
    for (const [type, sentence] of refused) {
      await toastsGone(page);
      if (type === "heal_potion") await fillHp(page);
      await page.evaluate(async (item) => {
        const path = "/src/lib/stores/useItemStore.tsx";
        const { useItemStore } = await import(/* @vite-ignore */ path);
        useItemStore.getState().useItem(item);
      }, type);
      await expect(toasts(page), `check 4 ${type}: the app's send`).toHaveText([sentence]);
      // Well under the 5 s after which the client gives up on its own.
      await expect.poll(async () => (await itemStore(page)).pendingItem, { timeout: 2_000 }).toBeNull();
    }

    // A Shield Charm works right after.
    const held = (await itemStore(page)).counts.shield;
    await toastsGone(page);
    await openPanel(page);
    await rowOf(page, "shield").tap();
    await expect(toasts(page), "check 4: the next item").toHaveText(["Shield Charm on"]);
    await expect.poll(async () => (await itemStore(page)).counts.shield).toBe(held - 1);

    // A reload keeps the counts.
    const counts = (await itemStore(page)).counts;
    const label = (await itemsButton(page).getAttribute("aria-label"))!;
    await page.reload();
    await expect(page.getByTestId("sprite-box")).toBeVisible({ timeout: 20_000 });
    await expect(itemsButton(page), "check 4: the count after a reload").toHaveAttribute("aria-label", label, {
      timeout: 15_000,
    });
    expect((await itemStore(page)).counts).toEqual(counts);
  } finally {
    await game.end();
  }
});

test("check 4: a Bomb on a phased-out Heisenbug is refused and kept", async ({ browser }) => {
  test.skip(BOSS !== "heisenbug", "only Heisenbug phases out");
  test.setTimeout(200_000);
  const game = await voted(browser);
  const { page } = game;
  try {
    const held = (await itemStore(page)).counts.bomb;
    const line = page.getByTestId("warning-line");
    await toastsGone(page);
    await expect(line).toHaveText(/^Phased out/, { timeout: 120_000 });
    await emitFrom(page, "use_item", { itemType: "bomb" });
    await expect(toasts(page), "check 4: Bomb toast").toHaveText([ITEM_REFUSALS.bossPhasedOut]);
    await expect(toasts(page)).toHaveCount(1);
    await itemsButton(page).tap();
    await expect(rowOf(page, "bomb")).toContainText(refusalReason(ITEM_REFUSALS.bossPhasedOut));
    await expect(rowOf(page, "bomb")).toHaveAttribute("aria-disabled", "true");
    await shoot(page, "items-bomb-refused-375x667");
    expect((await itemStore(page)).counts.bomb, "check 4: Bomb kept").toBe(held);

    // The boss comes back, and the same Bomb works.
    await expect(rowOf(page, "bomb")).not.toHaveAttribute("aria-disabled", "true", { timeout: 30_000 });
    await page.waitForTimeout(650);
    await toastsGone(page);
    await rowOf(page, "bomb").tap();
    await expect(toasts(page)).toHaveText([/^Bomb hit for \d+$/]);
    await expect.poll(async () => (await itemStore(page)).counts.bomb).toBe(held - 1);
  } finally {
    await game.end();
  }
});
