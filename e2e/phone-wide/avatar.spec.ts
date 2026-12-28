import { expect, test, type Page } from "@playwright/test";
import { checkLayout, PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openCreateLobbyForm, openPlayScreen, submitCreateLobby, confirmAvatar } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone } from "../helpers/phone";

// The phone avatar screen (66-12). Local only: node scripts/e2e/phone-wide.mjs avatar
test.skip(!process.env.E2E_PHONE_WIDE);

async function openAvatarScreen(page: Page, lobbyName: string) {
  await openPlayScreen(page);
  await openCreateLobbyForm(page);
  await submitCreateLobby(page, { lobbyName, playerName: "Host" });
  await expect(page.getByTestId("avatar-grid")).toBeVisible({ timeout: 20_000 });
}

/** Everything the screen promises at one size. */
async function checkAvatarScreen(page: Page, size: PhoneSize) {
  const upright = size.height > size.width;
  const details = page.getByTestId("avatar-details");

  expect(await checkLayout(page, { state: size.name })).toEqual([]);

  const cells = page.getByTestId("avatar-grid").getByRole("radio");
  await expect(cells).toHaveCount(10);
  const boxes = await Promise.all((await cells.all()).map(async (cell) => (await cell.boundingBox())!));
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(55.5);
    expect(box.height).toBeGreaterThanOrEqual(55.5);
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  }
  // Five columns, two rows.
  expect(new Set(boxes.map((box) => Math.round(box.x))).size).toBe(5);
  expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(2);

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

for (const size of [...PHONE_SIZES, ...SHORT_SIZES]) {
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
