/* global getComputedStyle */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { checkLayout, PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openCreateLobbyForm, openPlayScreen, submitCreateLobby, confirmAvatar } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone } from "../helpers/phone";
import { seedName, seedTutorialSeen } from "../helpers/solo-battle";

// The avatar screen (66-12, 60-10). Local only: node scripts/e2e/phone-wide.mjs avatar
test.skip(!process.env.E2E_PHONE_WIDE);

const NARROWEST: PhoneSize = { name: "320x568", width: 320, height: 568, notch: "none" };
const TEAL = "rgb(45, 212, 191)"; // the Artificer's #2DD4BF

async function createLobby(page: Page, lobbyName: string) {
  await openPlayScreen(page);
  await openCreateLobbyForm(page);
  await submitCreateLobby(page, { lobbyName, playerName: "Host" });
}

async function openAvatarScreen(page: Page, lobbyName: string) {
  await createLobby(page, lobbyName);
  await expect(page.getByTestId("avatar-grid")).toBeVisible({ timeout: 20_000 });
}

/**
 * Checks the items sit in rows of these lengths with the last row centred under
 * the first. Rows are told apart with some slack: a picked card is lifted 2px.
 */
async function expectRows(items: Locator, lengths: number[]) {
  await expect(items).toHaveCount(11);
  const boxes = await Promise.all((await items.all()).map(async (item) => (await item.boundingBox())!));
  const rows: (typeof boxes)[] = [];
  for (const box of boxes) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - box.y) < 10) row.push(box);
    else rows.push([box]);
  }
  expect(rows.map((row) => row.length)).toEqual(lengths);
  const centre = (row: typeof boxes) => (row[0].x + row.at(-1)!.x + row.at(-1)!.width) / 2;
  expect(Math.abs(centre(rows.at(-1)!) - centre(rows[0]))).toBeLessThanOrEqual(1);
  return boxes;
}

/** Everything the screen promises at one size. */
async function checkAvatarScreen(page: Page, size: PhoneSize) {
  const upright = size.height > size.width;
  const details = page.getByTestId("avatar-details");

  expect(await checkLayout(page, { state: size.name })).toEqual([]);

  const cells = page.getByTestId("avatar-grid").getByRole("radio");
  // 6 + 5 upright, 4 + 4 + 3 sideways.
  const boxes = await expectRows(cells, upright ? [6, 5] : [4, 4, 3]);
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(43.5);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  }
  if (!upright) expect(Math.round((await page.getByTestId("avatar-grid").boundingBox())!.width)).toBe(312);
  console.log(`cells at ${size.name}: ${Math.round(boxes[0].width * 10) / 10}px`);

  await expect(page.getByRole("button", { name: "Confirm Avatar" })).toBeInViewport({ ratio: 1 });

  const portrait = (await details.getByRole("img").first().locator("..").boundingBox())!;
  expect(Math.round(portrait.width)).toBe(upright ? 160 : 96);

  // The desktop glow outlines letters in black, which hides text this small.
  const className = details.getByRole("heading", { level: 2 });
  await expect(className).toHaveCSS("-webkit-text-stroke-width", "0px");
  await expect(className).toHaveCSS("text-shadow", "none");

  // The details scroll to their end; the page does not scroll.
  await details.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(details.getByText(/Team Bonus/)).toBeInViewport({ ratio: 1 });
  expect(await checkLayout(page, { state: `${size.name} scrolled` })).toEqual([]);
  expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
  await details.evaluate((el) => el.scrollTo(0, 0));
}

for (const size of [...PHONE_SIZES, NARROWEST, ...SHORT_SIZES]) {
  test(`avatar screen at ${size.name}`, async ({ browser }) => {
    const phone = await openPhonePage(browser, size);
    try {
      await openAvatarScreen(phone.page, `Avatar ${size.name}`);
      await checkAvatarScreen(phone.page, size);
      const shots = process.env.E2E_SHOT_DIR;
      if (shots) await phone.page.screenshot({ path: `${shots}/avatar-${size.name}.png` });
    } finally {
      await phone.close();
    }
  });
}

test("the arrow keys reach all eleven classes and the Artificer can be confirmed", async ({ browser }) => {
  const phone = await openPhonePage(browser, PHONE_SIZES[0]);
  const { page } = phone;
  try {
    await openAvatarScreen(page, "Arrows");
    const grid = page.getByTestId("avatar-grid");
    const mine = grid.getByRole("radio", { checked: true });
    // Radix picks a radio only while the arrow key is still held.
    const press = () => page.keyboard.press("ArrowRight", { delay: 50 });

    await grid.getByRole("radio", { name: "Warrior" }).focus();
    const seen: string[] = [];
    for (let step = 0; step < 11; step++) {
      const before = await mine.getAttribute("aria-label");
      await press();
      await expect(mine).not.toHaveAccessibleName(before!);
      seen.push((await mine.getAttribute("aria-label"))!);
    }
    expect(new Set(seen).size).toBe(11);
    expect(seen.at(-1)).toBe("Warrior");

    for (let step = 0; step < 11 && (await mine.getAttribute("aria-label")) !== "Artificer"; step++) {
      const before = await mine.getAttribute("aria-label");
      await press();
      await expect(mine).not.toHaveAccessibleName(before!);
    }
    await expect(mine).toHaveAccessibleName("Artificer");

    // Its own details, framed in teal.
    const details = page.getByTestId("avatar-details");
    await expect(details.getByRole("heading", { level: 2, name: "Artificer" })).toBeVisible();
    await expect(details.getByText("Tinkerer who keeps the party stocked")).toBeVisible();
    await expect(details.getByRole("img", { name: "artificer" }).locator("..")).toHaveCSS("border-top-color", TEAL);
    const shots = process.env.E2E_SHOT_DIR;
    if (shots) await page.screenshot({ path: `${shots}/avatar-artificer.png` });

    await page.getByRole("button", { name: "Confirm Avatar" }).click();
    await expect(page.getByRole("button", { name: /ready up|not ready/i })).toBeVisible({ timeout: 20_000 });
    await openLobbyTab(page, "Party");
    await expect(page.getByTitle("Artificer").first()).toBeVisible();
  } finally {
    await phone.close();
  }
});

// The desktop cards. 768 is the narrowest width that gets them.
for (const [width, height] of [[1280, 720], [1024, 768], [768, 800]]) {
  test(`desktop avatar cards at ${width}x${height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    const page = await context.newPage();
    try {
      await seedTutorialSeen(page);
      await seedName(page, "Host");
      await createLobby(page, `Desktop ${width}`);
      const grid = page.locator(".avatar-selection-grid");
      await expect(grid).toBeVisible({ timeout: 20_000 });
      const cards = grid.locator(".avatar-card");
      await expectRows(cards, [4, 4, 3]);
      // Three rows still leave room for the button in a laptop window.
      if (width >= 1024) {
        await expect(page.getByRole("button", { name: "Confirm Avatar" })).toBeInViewport({ ratio: 1 });
      }

      await cards.filter({ hasText: "Artificer" }).click();
      await expect(page.getByRole("heading", { level: 2, name: "Artificer" }).filter({ visible: true })).toHaveCSS(
        "color",
        TEAL,
      );
      await expectRows(cards, [4, 4, 3]);

      // No class name spills out of its card.
      expect(
        await cards.evaluateAll((all) =>
          all
            .map((card) => card.querySelector("h4")!)
            .filter((name) => name.scrollWidth > name.clientWidth + 1 || name.offsetWidth > name.parentElement!.clientWidth)
            .map((name) => name.textContent),
        ),
      ).toEqual([]);

      expect(await grid.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0);
      const shots = process.env.E2E_SHOT_DIR;
      if (shots) await page.screenshot({ path: `${shots}/desktop-${width}x${height}.png`, fullPage: true });
    } finally {
      await context.close();
    }
  });
}

// Under 768px the app shows the phone picker, mouse or not, so no screen reaches
// the card carousel. Its rules are checked on stand-in cards in the same page.
test("at 650 wide: the phone picker, and the card carousel still scrolls", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 650, height: 800 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  try {
    await seedTutorialSeen(page);
    await seedName(page, "Host");
    await openAvatarScreen(page, "Carousel");
    await expectRows(page.getByTestId("avatar-grid").getByRole("radio"), [6, 5]);

    const carousel = await page.evaluate(() => {
      const grid = document.createElement("div");
      grid.className = "avatar-selection-grid";
      grid.style.cssText = "position:fixed;top:0;left:0;width:600px";
      grid.innerHTML = '<div class="avatar-card">Card</div>'.repeat(11);
      document.body.appendChild(grid);
      const cards = [...grid.children] as HTMLElement[];
      const found = {
        wrap: getComputedStyle(grid).flexWrap,
        overflowX: getComputedStyle(grid).overflowX,
        rows: new Set(cards.map((card) => card.offsetTop)).size,
        cardWidth: cards[0].offsetWidth,
        scrolls: grid.scrollWidth > grid.clientWidth,
      };
      grid.remove();
      return found;
    });
    expect(carousel).toEqual({ wrap: "nowrap", overflowX: "auto", rows: 1, cardWidth: 140, scrolls: true });
  } finally {
    await context.close();
  }
});

// The notched sizes, started upright and started sideways.
for (const size of PHONE_SIZES.filter((s) => s.notch !== "none")) {
  test(`turning a notched phone from ${size.name} keeps the pick`, async ({ browser }) => {
    const turned = PHONE_SIZES.find((s) => s.width === size.height && s.height === size.width)!;
    const phone = await openPhonePage(browser, size);
    const { page } = phone;
    try {
      await openAvatarScreen(page, `Turn ${size.name}`);
      const bard = page.getByRole("radio", { name: "Bard" });
      await bard.click();
      await resizePhone(page, turned);
      await expect(bard).toBeChecked();
      await checkAvatarScreen(page, turned);
      await confirmAvatar(page, "bard");
      expect(phone.sent.filter((event) => event === "select_avatar")).toHaveLength(1);
    } finally {
      await phone.close();
    }
  });
}

for (const size of [PHONE_SIZES[0], PHONE_SIZES.find((s) => s.width > s.height)!]) {
  test(`changing character from the lobby menu at ${size.name}`, async ({ browser }) => {
    const phone = await openPhonePage(browser, size);
    const { page } = phone;
    const open = async () => {
      await page.getByRole("button", { name: "Menu" }).click();
      await page.getByRole("button", { name: "Change character" }).click();
      await expect(page.getByTestId("avatar-grid")).toBeVisible();
    };
    const mine = page.getByRole("radio", { checked: true });
    try {
      await openAvatarScreen(page, "Change");
      await confirmAvatar(page, "bard");
      await openLobbyTab(page, "Tickets");
      const tickets = page.getByPlaceholder("JIRA-1, JIRA-2");
      await tickets.fill("T-1, T-2");

      await open();
      await expect(mine).toHaveAccessibleName(/^Bard/);
      expect(await checkLayout(page, { state: `change ${size.name}` })).toEqual([]);
      const shots = process.env.E2E_SHOT_DIR;
      if (shots) await page.screenshot({ path: `${shots}/change-${size.name}.png` });
      await page.getByRole("radio", { name: "Monk" }).click();
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(tickets, "half-typed tickets are still there").toHaveValue("T-1, T-2");

      await open();
      await expect(mine).toHaveAccessibleName(/^Bard/);
      await page.getByRole("radio", { name: "Paladin" }).click();
      await page.getByRole("button", { name: "Confirm" }).click();

      await open();
      await expect(mine).toHaveAccessibleName(/^Paladin/);
      expect(phone.sent.filter((event) => event === "select_avatar")).toHaveLength(2);
    } finally {
      await phone.close();
    }
  });
}
