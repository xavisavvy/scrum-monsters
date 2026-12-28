import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { checkLayout, PHONE_SIZES } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone, type LobbyTab, type PhonePage } from "../helpers/phone";
import { addBots, disconnectAll, toastsGone, type Bot } from "../helpers/simple-table";

/** The phone lobby (66-11): Party, Tickets and Invite, the bar and the menu. */

test.skip(!process.env.E2E_PHONE_WIDE);

const TABS: LobbyTab[] = ["Party", "Tickets", "Invite"];
const [UPRIGHT, SIDEWAYS] = PHONE_SIZES;

async function hostLobby(browser: Browser): Promise<PhonePage & { lobbyId: string }> {
  const phone = await openPhonePage(browser, UPRIGHT, { name: "Host" });
  const { page } = phone;
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill("Host");
  await page.locator('input[name="lobbyName"]').fill("Phone check");
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });
  const lobbyId = /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];
  await confirmAvatar(page);
  await page.getByRole("button", { name: /^Developers/ }).click();
  return { ...phone, lobbyId };
}

async function joinLobby(browser: Browser, lobbyId: string): Promise<PhonePage> {
  const phone = await openPhonePage(browser, UPRIGHT, { name: "Guest" });
  await phone.page.goto(`/join/${lobbyId}`);
  const join = phone.page.getByRole("button", { name: /join/i }).first();
  const card = phone.page.getByRole("button", { name: /^confirm avatar$/i });
  await expect(join.or(card).first()).toBeVisible({ timeout: 20000 });
  if (!(await card.isVisible())) await join.click();
  await confirmAvatar(phone.page);
  return phone;
}

async function addTickets(page: Page, titles: string[]) {
  await openLobbyTab(page, "Tickets");
  for (const title of titles) {
    await page.getByLabel("Add tickets").fill(title);
    await page.getByRole("button", { name: /^Add$/ }).click();
  }
  await expect(page.getByTestId("lobby-ticket-row")).toHaveCount(titles.length);
}

/** Every tab at every size, at the top and scrolled to the end. */
async function sweep(page: Page, state: string) {
  await toastsGone(page);
  const problems: string[] = [];
  for (const size of PHONE_SIZES) {
    await resizePhone(page, size);
    for (const tab of TABS) {
      await openLobbyTab(page, tab);
      const label = `${state} ${tab} ${size.name}`;
      problems.push(...(await checkLayout(page, { state: label })));
      // How far the last row ends below the top of the bar once scrolled down.
      const under = await page.evaluate(() => {
        const content = document.querySelector(".phone-lobby-content")!;
        content.scrollTop = content.scrollHeight;
        const panel = content.querySelector('[role="tabpanel"][data-state="active"]')!;
        const bar = document.querySelector('[data-testid="phone-bar"]')!;
        return panel.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
      });
      if (under > 0.5) problems.push(`${label}: the last row ends ${under}px under the bar`);
      problems.push(...(await checkLayout(page, { state: `${label} end` })));
    }
  }
  await resizePhone(page, UPRIGHT);
  expect(problems).toEqual([]);
}

test("host and player, without tickets and with two", async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await hostLobby(browser);
  const guest = await joinLobby(browser, host.lobbyId);
  try {
    const bar = host.page.getByTestId("phone-bar");
    await expect(bar.getByRole("button", { name: "Add a ticket first" })).toBeDisabled();
    await sweep(host.page, "host, 0 tickets");
    await sweep(guest.page, "player, 0 tickets");

    await addTickets(host.page, ["JIRA-1", "JIRA-2"]);
    await expect(bar.getByRole("button", { name: "Begin Battle! (2 tickets)" })).toBeEnabled();
    await openLobbyTab(host.page, "Party");
    await expect(host.page.getByRole("button", { name: /begin battle/i })).toHaveCount(1);
    await sweep(host.page, "host, 2 tickets");
    await sweep(guest.page, "player, 2 tickets");
    // A player has no start button, ticket field or lobby settings.
    await openLobbyTab(guest.page, "Tickets");
    await expect(guest.page.getByLabel("Add tickets")).toHaveCount(0);
    await expect(guest.page.getByRole("button", { name: /begin battle/i })).toHaveCount(0);
    await guest.page.getByRole("button", { name: "Menu" }).click();
    await expect(guest.page.getByRole("button", { name: "Settings" })).toBeVisible();
    await expect(guest.page.getByRole("button", { name: "Lobby settings" })).toHaveCount(0);
  } finally {
    await guest.close();
    await host.close();
  }
});

test("32 players with two equal names and a 200 character ticket", async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const host = await hostLobby(browser);
  const bots: Bot[] = [];
  try {
    const long = "Maximilian Longname";
    const names = [long, long, ...Array.from({ length: 29 }, (_, i) => `Bot${i + 1}`)];
    bots.push(...(await addBots(
      process.env.BASE_URL || baseURL!,
      host.lobbyId,
      names.map((name, i) => ({ name, team: i % 3 === 0 ? "qa" : "developers" })),
    )));
    await expect(host.page.getByTestId("lobby-player-row")).toHaveCount(32);
    // The same-name suffix stays in view although the name is cut short.
    await expect(host.page.getByTestId("lobby-player-row").getByText("(2)", { exact: true })).toBeVisible();
    await addTickets(host.page, [`LONG-1 ${"a very long ticket title ".repeat(8)}`.slice(0, 200)]);
    await sweep(host.page, "32 players");
  } finally {
    disconnectAll(bots);
    await host.close();
  }
});

async function fitsAndReturnsFocus(page: Page, dialog: Locator, opener: Locator, name: string) {
  await expect(dialog, name).toBeVisible();
  const size = page.viewportSize()!;
  // The panel slides in, so wait for it to come to rest.
  await expect(async () => {
    const box = (await dialog.boundingBox())!;
    expect(box.x, `${name}: left`).toBeGreaterThanOrEqual(-0.5);
    expect(box.y, `${name}: top`).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width, `${name}: right`).toBeLessThanOrEqual(size.width + 0.5);
    expect(box.y + box.height, `${name}: bottom`).toBeLessThanOrEqual(size.height + 0.5);
  }).toPass({ timeout: 5000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener, `${name}: focus`).toBeFocused();
}

test("the lobby still takes taps while the mode message is up", async ({ browser }) => {
  const host = await hostLobby(browser);
  try {
    const { page } = host;
    for (const [size, mode] of [[UPRIGHT, /simple/i], [SIDEWAYS, /battle/i]] as const) {
      await toastsGone(page);
      await resizePhone(page, size);
      await openLobbyTab(page, "Party");
      await page.getByRole("radio", { name: mode }).first().click();
      const toast = page.locator("[data-sonner-toast]");
      await expect(toast).toContainText("switched to");
      await expect(async () => {
        const message = (await toast.boundingBox())!;
        const content = (await page.locator('[role="tabpanel"]:visible').boundingBox())!;
        expect(message.y - content.y, "the message sits at the top of the tab").toBeLessThan(20);
      }).toPass({ timeout: 3000 });
      const blocked = await toast.evaluate((el) => {
        const { bottom } = el.getBoundingClientRect();
        const points = [];
        for (let y = Math.ceil(bottom) + 10; y < window.innerHeight; y += 20) points.push(y);
        return points.filter((y) => document.elementFromPoint(window.innerWidth / 2, y)?.closest("[data-sonner-toaster]"));
      });
      expect(blocked, `${size.name}: heights where the message list takes the tap`).toEqual([]);
    }
  } finally {
    await host.close();
  }
});

test("turning the phone, the dialogs, a failed copy and the start button", async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await hostLobby(browser);
  const { page } = host;
  try {
    await addTickets(page, ["JIRA-1"]);
    await page.getByLabel("Add tickets").fill("half typed");
    for (const size of [SIDEWAYS, UPRIGHT]) {
      await resizePhone(page, size);
      await expect(page.getByRole("tab", { name: "Tickets" })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByLabel("Add tickets")).toHaveValue("half typed");
    }

    // Arrow keys move between the tabs and do not walk the avatar.
    await page.getByRole("tab", { name: "Tickets" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Invite" })).toBeFocused();
    expect(host.sent).not.toContain("lobby_player_pos");
    // Space presses the focused control; the avatar does not jump.
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Space");
    await expect(page.getByRole("tab", { name: "Tickets" })).toHaveAttribute("aria-selected", "true");
    expect(host.sent).not.toContain("lobby_player_jump");
    await page.keyboard.press("ArrowRight");

    await expect(page.locator('.phone-lobby-invite svg[height="160"]')).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("refused")) },
      });
    });
    await page.getByRole("button", { name: "Copy Invite Link" }).click();
    await expect(page.getByText("Couldn't copy. Press and hold the link to copy it.")).toBeVisible();
    await expect(page.getByText(`/join/${host.lobbyId}`)).toBeVisible();

    await toastsGone(page);
    for (const size of [UPRIGHT, SIDEWAYS]) {
      await resizePhone(page, size);
      const menu = page.getByRole("button", { name: "Menu" });
      await menu.click();
      await fitsAndReturnsFocus(page, page.getByRole("dialog", { name: "Menu" }), menu, `menu ${size.name}`);
      // The settings panel is a popover, which has no accessible name.
      for (const [row, panel] of [
        ["Lobby settings", page.getByRole("dialog", { name: /Lobby Settings/ })],
        ["Settings", page.getByRole("dialog").filter({ hasText: "Display" })],
      ] as const) {
        await menu.click();
        await page.getByRole("button", { name: row, exact: true }).click();
        await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);
        await fitsAndReturnsFocus(page, panel, menu, `${row} ${size.name}`);
      }
      const chat = page.getByRole("button", { name: "Send emote message" });
      await chat.click();
      await fitsAndReturnsFocus(page, page.getByRole("dialog", { name: /Say Something/ }), chat, `emote ${size.name}`);
    }
    await page.getByRole("button", { name: "Send emote message" }).click();
    await page.getByLabel("Your Message:").fill("hello");
    await page.getByRole("button", { name: "Say It!" }).click();
    await expect.poll(() => host.sent).toContain("lobby_emote");

    await resizePhone(page, UPRIGHT);
    await page.getByRole("button", { name: "Begin Battle! (1 ticket)" }).click();
    await expect(page.locator('[data-hint-target="vote-submit"]').first()).toBeVisible({ timeout: 20000 });
  } finally {
    await host.close();
  }
});
