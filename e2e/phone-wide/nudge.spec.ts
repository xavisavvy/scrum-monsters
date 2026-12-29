import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { checkLayout, PHONE_SIZES } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone, type PhonePage } from "../helpers/phone";
import { addBots, botsVote, disconnectAll } from "../helpers/simple-table";

/** The ready count, and the host's nudge from lobby, battle and Simple round to another player's screen. */

test.skip(!process.env.E2E_PHONE_WIDE);
// A wrong step fails in seconds, not at the end of the test.
test.use({ actionTimeout: 20_000 });

const [UPRIGHT] = PHONE_SIZES;
const BASE = process.env.BASE_URL || "http://localhost:5000";
const shot = (page: Page, name: string) =>
  process.env.E2E_SHOT_DIR ? page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, `${name}.png`) }) : undefined;

async function hostLobby(browser: Browser, mode: "Battle" | "Simple"): Promise<PhonePage & { lobbyId: string }> {
  const phone = await openPhonePage(browser, UPRIGHT, { name: "Host" });
  const { page } = phone;
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill("Host");
  await page.locator('input[name="lobbyName"]').fill("Nudge check");
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });
  const lobbyId = /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];
  await confirmAvatar(page);
  if (mode === "Simple") {
    const simple = page.getByRole("radio", { name: /simple/i }).first();
    await simple.click();
    await expect(simple).toBeChecked();
  }
  await page.getByRole("button", { name: /^Developers/ }).click();
  await openLobbyTab(page, "Tickets");
  await page.getByLabel("Add tickets").fill("NUDGE-1");
  await page.getByRole("button", { name: /^Add$/ }).click();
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
  await phone.page.getByRole("button", { name: /^QA/ }).click();
  return phone;
}

async function noToasts(page: Page) {
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20000 });
}

test("lobby and battle", async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await hostLobby(browser, "Battle");
  const guest = await joinLobby(browser, host.lobbyId);
  const bots = await addBots(BASE, host.lobbyId, [{ name: "Ada", team: "developers" }]);
  try {
    await expect(host.page.getByTestId("ready-count")).toHaveText("0 of 3 ready");
    await guest.page.getByRole("button", { name: /ready up/i }).click();
    await expect(host.page.getByTestId("ready-count")).toHaveText("1 of 3 ready");
    await expect(guest.page.getByTestId("ready-count")).toHaveText("1 of 3 ready");
    await expect(guest.page.getByTestId("nudge-button")).toHaveCount(0);

    await noToasts(host.page);
    const problems: string[] = [];
    for (const size of PHONE_SIZES) {
      await resizePhone(host.page, size);
      problems.push(...(await checkLayout(host.page, { state: `lobby ${size.name}` })));
      await shot(host.page, `lobby-${size.name}`);
    }
    expect(problems).toEqual([]);
    await resizePhone(host.page, UPRIGHT);

    // Ready again and not: a nudge reaches only those who are missing.
    await host.page.getByRole("button", { name: "Nudge 1 player who isn't ready" }).tap();
    await host.page.waitForTimeout(500);
    await expect(guest.page.getByText("Host nudged you")).toHaveCount(0);

    await host.page.getByRole("button", { name: /begin battle/i }).tap();
    const five = guest.page.getByRole("button", { name: "5", exact: true });
    await expect(five).toBeVisible({ timeout: 25000 });
    await host.page.getByRole("button", { name: "5", exact: true }).tap({ timeout: 20000 });
    await host.page.getByRole("button", { name: /^submit: 5/i }).tap();
    await host.page.getByTestId("voted-line").tap();
    const nudge = host.page.getByRole("button", { name: "Nudge 2 players who haven't voted" });
    await expect(nudge).toBeVisible();
    await shot(host.page, "battle-details");
    // The lobby's nudge may still be cooling down.
    await expect(async () => {
      await nudge.or(host.page.getByRole("button", { name: "Nudge sent" })).tap();
      await expect(guest.page.getByText("Host nudged you")).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30000 });
    await expect(guest.page.getByText("The team is waiting for your vote.")).toBeVisible();
    await shot(guest.page, "battle-nudged");
  } finally {
    disconnectAll(bots);
    await host.close();
    await guest.close();
  }
});

test("Simple round", async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await hostLobby(browser, "Simple");
  const guest = await joinLobby(browser, host.lobbyId);
  const bots = await addBots(BASE, host.lobbyId, [{ name: "Ada", team: "developers" }]);
  try {
    await host.page.getByTestId("lobby-bar-button").last().tap();
    await expect(host.page.getByRole("button", { name: "Reveal cards" })).toBeVisible({ timeout: 20000 });
    botsVote(bots, 5);
    const nudge = host.page.getByRole("button", { name: "Nudge 1 player who hasn't voted" });
    await expect(nudge).toBeVisible();
    await noToasts(host.page);
    // simple.spec.ts measures this bar, with the button in it, at every size.
    for (const size of PHONE_SIZES) {
      await resizePhone(host.page, size);
      await host.page.waitForTimeout(400); // buttons slide to their new place
      await shot(host.page, `simple-${size.name}`);
    }
    await nudge.tap();
    await expect(guest.page.getByText("Host nudged you")).toBeVisible();
    await shot(guest.page, "simple-nudged");
  } finally {
    disconnectAll(bots);
    await host.close();
    await guest.close();
  }
});
