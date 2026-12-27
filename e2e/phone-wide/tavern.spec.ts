import { expect, test, type Browser, type CDPSession, type Locator, type Page } from "@playwright/test";
import { checkLayout, PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone, type PhonePage } from "../helpers/phone";

/** The phone Tavern (66-21): the scene, its controls, the change dot and the tutorial. */

test.skip(!process.env.E2E_PHONE_WIDE);

const [UPRIGHT, SIDEWAYS, NOTCH_UP, NOTCH_SIDE] = PHONE_SIZES;

async function createLobby(page: Page): Promise<string> {
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill("Host");
  await page.locator('input[name="lobbyName"]').fill("Tavern check");
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });
  return /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];
}

async function hostLobby(browser: Browser): Promise<PhonePage & { lobbyId: string }> {
  const phone = await openPhonePage(browser, UPRIGHT, { name: "Host", preview: false });
  const lobbyId = await createLobby(phone.page);
  await confirmAvatar(phone.page);
  return { ...phone, lobbyId };
}

async function joinLobby(browser: Browser, lobbyId: string): Promise<PhonePage> {
  const phone = await openPhonePage(browser, UPRIGHT, { name: "Guest", preview: false });
  await phone.page.goto(`/join/${lobbyId}`);
  const join = phone.page.getByRole("button", { name: /join/i }).first();
  const card = phone.page.getByRole("button", { name: /^confirm avatar$/i });
  await expect(join.or(card).first()).toBeVisible({ timeout: 20000 });
  if (!(await card.isVisible())) await join.click();
  await confirmAvatar(phone.page);
  return phone;
}

const scene = (page: Page) => page.locator(".phone-tavern-scene");
const me = (page: Page) => scene(page).locator('[title="Tap to jump!"]');
const myX = async (page: Page) => (await me(page).boundingBox())!.x;
const sentPositions = (phone: PhonePage) => phone.sent.filter((event) => event === "lobby_player_pos").length;

/** A finger that stays down until it is lifted. */
async function press(cdp: CDPSession, button: Locator): Promise<() => Promise<unknown>> {
  const box = (await button.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  return () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** The avatar has stopped, and nothing more is sent about where it is. */
async function expectStill(phone: PhonePage) {
  const { page } = phone;
  await page.waitForTimeout(300);
  const [x, sent] = [await myX(page), sentPositions(phone)];
  await page.waitForTimeout(400);
  expect(await myX(page), "the avatar stands").toBeCloseTo(x, 0);
  expect(sentPositions(phone), "nothing is sent").toBe(sent);
}

/** Walk to one end of the floor, then look for controls over the avatar. */
async function expectClearAtEnd(cdp: CDPSession, page: Page, direction: "Walk left" | "Walk right", label: string) {
  const lift = await press(cdp, page.getByRole("button", { name: direction }));
  let last = NaN;
  await expect(async () => {
    const x = await myX(page);
    const moved = x !== last;
    last = x;
    expect(moved).toBe(false);
  }).toPass({ timeout: 15000, intervals: [200] });
  await lift();
  const avatar = (await me(page).boundingBox())!;
  const area = (await scene(page).boundingBox())!;
  expect(avatar.x, `${label}: left of the scene`).toBeGreaterThanOrEqual(area.x - 1);
  expect(avatar.x + avatar.width, `${label}: right of the scene`).toBeLessThanOrEqual(area.x + area.width + 1);
  for (const name of ["Up", "Walk left", "Down", "Walk right", "JUMP"]) {
    const control = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
    const clear =
      control.x >= avatar.x + avatar.width ||
      control.x + control.width <= avatar.x ||
      control.y >= avatar.y + avatar.height ||
      control.y + control.height <= avatar.y;
    expect(clear, `${label}: ${name} covers the avatar`).toBe(true);
  }
}

test("walking: each direction, turning and switching tabs while held, and the ends of the floor", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const host = await hostLobby(browser);
  const { page } = host;
  try {
    await openLobbyTab(page, "Tavern");
    const canvas = await scene(page).locator("canvas").elementHandle();
    const cdp = await page.context().newCDPSession(page);

    for (const [name, sign] of [["Walk right", 1], ["Walk left", -1], ["Up", 0], ["Down", 0]] as const) {
      const before = await myX(page);
      const lift = await press(cdp, page.getByRole("button", { name, exact: true }));
      await page.waitForTimeout(400);
      await lift();
      await expectStill(host);
      const moved = (await myX(page)) - before;
      if (sign) expect(moved * sign, name).toBeGreaterThan(20);
      else expect(Math.abs(moved), name).toBeLessThan(1);
    }

    // Turned while held, both ways.
    for (const size of [SIDEWAYS, UPRIGHT]) {
      const lift = await press(cdp, page.getByRole("button", { name: "Walk right" }));
      await page.waitForTimeout(200);
      await resizePhone(page, size);
      await expectStill(host);
      await lift();
    }

    // Another tab opened while held.
    const lift = await press(cdp, page.getByRole("button", { name: "Walk left" }));
    await page.waitForTimeout(200);
    await page.getByRole("tab", { name: /^Party/ }).focus();
    await expect(page.getByRole("tab", { name: /^Party/ })).toHaveAttribute("aria-selected", "true");
    await page.waitForTimeout(300);
    const sent = sentPositions(host);
    await page.waitForTimeout(400);
    expect(sentPositions(host), "nothing is sent from another tab").toBe(sent);
    await lift();
    await openLobbyTab(page, "Tavern");
    await expectStill(host);

    const problems: string[] = [];
    for (const size of [...PHONE_SIZES, ...SHORT_SIZES, NOTCH_UP, NOTCH_SIDE]) {
      await resizePhone(page, size);
      for (const end of ["Walk right", "Walk left"] as const) await expectClearAtEnd(cdp, page, end, `${end} ${size.name}`);
      problems.push(...(await checkLayout(page, { state: `tavern ${size.name}`, ignore: TOASTS })));
      await shoot(page, `tavern-${size.name}`);
    }
    expect(problems).toEqual([]);

    await resizePhone(page, UPRIGHT);
    await openLobbyTab(page, "Invite");
    await openLobbyTab(page, "Tavern");
    expect(await canvas!.evaluate((el) => el === document.querySelector(".phone-tavern-scene canvas"))).toBe(true);

    await me(page).tap();
    await expect.poll(() => host.sent).toContain("lobby_player_jump");
  } finally {
    await host.close();
  }
});

/** Toasts of the lobby's own making pass by; the layout checks look at what stays. */
const TOASTS = [/data-sonner|Settings Saved/];

async function shoot(page: Page, name: string) {
  const dir = process.env.E2E_SHOT_DIR;
  if (!dir) return;
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20000 });
  await page.screenshot({ path: `${dir}/${name}.png` });
}

async function say(page: Page, message: string) {
  await page.getByRole("button", { name: "Send emote message" }).click();
  await page.getByLabel("Your Message:").fill(message);
  await page.getByRole("button", { name: "Say It!" }).click();
}

test("another player's changes set dots, and both emotes show in the Tavern", async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await hostLobby(browser);
  let guest: PhonePage | undefined;
  try {
    const tab = (name: string) => host.page.getByRole("tab", { name: new RegExp(`^${name}`) });
    const dot = (name: string) => host.page.getByRole("tab", { name: `${name} new changes` });
    // Our own emote and our own ready state are no news.
    await say(host.page, "mine");
    await host.page.getByRole("button", { name: /ready up/i }).click();
    await openLobbyTab(host.page, "Invite");
    await expect(host.page.locator(".phone-lobby-dot")).toHaveCount(0);

    guest = await joinLobby(browser, host.lobbyId);
    await expect(dot("Party")).toBeVisible();
    await openLobbyTab(host.page, "Party");
    await expect(host.page.locator(".phone-lobby-dot")).toHaveCount(0);
    await openLobbyTab(host.page, "Invite");

    await say(guest.page, "hello there");
    await expect(dot("Tavern")).toBeVisible();
    await expect(dot("Party")).toHaveCount(0);
    await shoot(host.page, "dot-375x667");
    await tab("Tavern").click();
    await expect(scene(host.page).getByText("hello there")).toBeInViewport();
    await expect(dot("Tavern")).toHaveCount(0);
    await expect(scene(host.page).getByText("Guest")).toBeInViewport({ ratio: 1 });

    // The sender sees their own bubble, sent from another tab, once in the Tavern.
    await openLobbyTab(guest.page, "Party");
    await say(guest.page, "me again");
    await openLobbyTab(guest.page, "Tavern");
    await expect(scene(guest.page).getByText("me again")).toBeInViewport();
  } finally {
    await guest?.close();
    await host.close();
  }
});

async function tutorialAt(browser: Browser, size: PhoneSize) {
  const phone = await openPhonePage(browser, size, { name: "Host", preview: false });
  const { page } = phone;
  // Runs after the helper's seed: once the window is named, the lobby walkthrough is still to be seen.
  await page.addInitScript(() => {
    if (window.name !== "walkthrough") return;
    window.localStorage.setItem(
      "scrum-monsters-tutorial",
      JSON.stringify({
        state: { completedTutorials: { "walkthrough:avatar_selection": true }, completedHints: {}, version: 1 },
        version: 1,
      }),
    );
  });
  try {
    await createLobby(page);
    await confirmAvatar(page);
    // Today the walkthrough starts, and skips every step, while the avatar screen
    // is still up (all devices). Reload so it starts with the lobby on screen.
    await page.evaluate(() => {
      window.name = "walkthrough";
    });
    await page.reload();
    const bubble = page.getByTestId("hint-bubble-card");
    for (const [step, words] of [[1, "Welcome"], [2, "Share this rune"], [3, "When all are ready"]] as const) {
      await expect(bubble.getByText(`Step ${step} of 3`)).toBeVisible();
      await expect(bubble).toContainText(words);
      // The overlay finds each step's target 350ms after the step opens.
      await page.waitForTimeout(600);
      await expect(async () => {
        const box = (await bubble.boundingBox())!;
        expect(box.x, `step ${step} left`).toBeGreaterThanOrEqual(0);
        expect(box.y, `step ${step} top`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `step ${step} right`).toBeLessThanOrEqual(size.width);
        expect(box.y + box.height, `step ${step} bottom`).toBeLessThanOrEqual(size.height);
      }).toPass({ timeout: 5000 });
      await shoot(page, `tutorial-${step}-${size.name}`);
      await bubble.getByRole("button", { name: /next|got it/i }).click();
    }
    await expect(bubble).toHaveCount(0);
  } finally {
    await phone.close();
  }
}

for (const size of [UPRIGHT, SIDEWAYS]) {
  test(`the lobby walkthrough opens on screen at ${size.name}`, async ({ browser }) => {
    await tutorialAt(browser, size);
  });
}
