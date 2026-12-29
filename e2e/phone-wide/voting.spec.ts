import { expect, test, type Page } from "@playwright/test";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openPhonePage, resizePhone, type PhonePage } from "../helpers/phone";
import { beginBattle, checkAt, createPhoneLobby, emitFrom, joinRaider, shoot } from "../helpers/phone-battle";
import { isGameSocket } from "../helpers/game-socket";

/** Voting, the countdown and the voted line (66-22). scripts/e2e/phone-wide.mjs voting. */
test.skip(!process.env.E2E_PHONE_WIDE);

const SIZES: PhoneSize[] = [...PHONE_SIZES, ...SHORT_SIZES];
/** Browser bars showing: vote buttons, Submit and hero line are 44px. */
const COMPACT = new Set(["375x548", "667x325"]);
const SHOTS = new Set(["375x667", "667x375"]);
const LONG_TITLE = `LONG-1 ${"refactor the estimation pipeline ".repeat(7)}`.slice(0, 200);

/** UI-SPEC "Height budget: panel": pads, ticket row, gaps, the vote rows and Submit. */
const panelBudget = (rows: number, compact: boolean) =>
  76 + rows * (compact ? 44 : 52) + (rows - 1) * 8 + (compact ? 44 : 48);

async function open(browser: Parameters<typeof openPhonePage>[0]): Promise<PhonePage> {
  return openPhonePage(browser, SIZES[0]);
}

const count = (phone: PhonePage, name: string) => phone.sent.filter((event) => event === name).length;

async function measureVoting(page: Page, state: string, rows: number): Promise<void> {
  for (const size of SIZES) {
    await checkAt(page, size, state);
    const compact = COMPACT.has(size.name);
    // Retro buttons ease into a new height when the screen changes, so these settle.
    await expect(async () => {
      const panel = (await page.locator(".pv-panel").boundingBox())!.height;
      expect(Math.abs(panel - panelBudget(rows, compact)), `${state} ${size.name}: panel is ${panel}`).toBeLessThanOrEqual(1);
      expect((await page.getByTestId("vote-submit").boundingBox())!.height, `${size.name}: Submit`).toBe(compact ? 44 : 48);
    }).toPass({ timeout: 3_000 });
    // Nothing to scroll for: every value is on screen.
    expect(
      await page.locator(".pv-grid").evaluate((el) => el.scrollHeight - el.clientHeight),
      `${state} ${size.name}: the vote grid scrolls`,
    ).toBeLessThanOrEqual(0);
    if (SHOTS.has(size.name)) await shoot(page, `${state}-${size.name}`);
  }
}

async function measureLine(page: Page, state: string): Promise<void> {
  for (const size of SIZES) {
    await checkAt(page, size, state);
    if (SHOTS.has(size.name)) await shoot(page, `${state}-${size.name}`);
  }
}

/** Ticket details fit at every size. Left open at the first one. */
async function measureDetails(page: Page, opener: string): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "Ticket details" });
  for (const size of SIZES) {
    await resizePhone(page, size);
    await page.getByTestId(opener).click();
    await expect(dialog).toBeVisible();
    await checkAt(page, size, `details ${opener}`);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  await resizePhone(page, SIZES[0]);
  await page.getByTestId(opener).click();
  await expect(dialog).toBeVisible();
}

test("a vote that never arrives can be sent again", async ({ browser }) => {
  const phone = await open(browser);
  const { page } = phone;
  let lost = 0;
  let bot: Awaited<ReturnType<typeof joinRaider>> | undefined;
  try {
    // The first vote gets lost on the way, as on a line that has just died.
    await page.routeWebSocket(isGameSocket, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((frame) => {
        if (lost === 0 && String(frame).includes('"submit_score"')) lost++;
        else server.send(frame);
      });
    });
    bot = await joinRaider(await createPhoneLobby(page), "Quinn");
    await beginBattle(page, ["LOST-1"]);
    await page.getByTestId("vote-button").filter({ hasText: /^5$/ }).click();
    const submit = page.getByTestId("vote-submit");
    await submit.click();
    await expect(page.getByTestId("voted-line")).toContainText("You voted 5");
    await expect(page.getByText("Your vote didn't go through. Submit it again.")).toBeVisible();
    expect(lost).toBe(1);
    await expect(submit, "the pick is kept").toHaveText("Submit: 5");
    await submit.click();
    // Past the time an unconfirmed vote may stand, so the lobby has it.
    await page.waitForTimeout(3_500);
    await expect(page.getByTestId("voted-line")).toContainText("You voted 5, waiting for 1");
  } finally {
    bot?.socket.disconnect();
    await phone.close();
  }
});

test("fibonacci: voting, a turn of the phone, the voted line and unknown after a reload", async ({ browser }) => {
  test.setTimeout(180_000);
  const phone = await open(browser);
  const { page } = phone;
  let bot: Awaited<ReturnType<typeof joinRaider>> | undefined;
  try {
    const lobbyId = await createPhoneLobby(page);
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, [LONG_TITLE, "NEXT-2"]);
    await expect(page.getByTestId("vote-button")).toHaveCount(10);
    await measureVoting(page, "voting", 3);
    await measureDetails(page, "ticket-row");
    await page.keyboard.press("Escape");

    // The counter first has to see a shot, or "nothing was sent" proves nothing.
    await resizePhone(page, SIZES[0]);
    const box = (await page.getByTestId("sprite-box").boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => count(phone, "player_projectile")).toBeGreaterThan(0);
    await expect.poll(() => count(phone, "attack_boss")).toBe(1);

    await page.getByRole("button", { name: "8", exact: true }).tap();
    await resizePhone(page, SIZES[1]);
    await expect(page.getByRole("button", { name: "8", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("vote-submit")).toHaveText("Submit: 8");
    await page.getByTestId("vote-submit").tap();
    await expect(page.getByTestId("voted-line")).toContainText("You voted 8, waiting for 1");
    // Longer than a shot's flight.
    await page.waitForTimeout(1_000);
    expect(count(phone, "player_projectile"), "vote and Submit taps shot").toBe(1);
    expect(count(phone, "attack_boss"), "vote and Submit taps attacked").toBe(1);
    await measureLine(page, "voted");

    await resizePhone(page, SIZES[0]);
    await page.reload();
    await expect(page.getByTestId("voted-line")).toContainText("Your vote is in, waiting for 1", { timeout: 30_000 });
    await measureLine(page, "unknown");

    // The details close when the phase changes.
    await measureDetails(page, "voted-line");
    bot.socket.emit("submit_score", { score: 8 });
    await expect(page.getByRole("dialog", { name: "Ticket details" })).toBeHidden({ timeout: 20_000 });
    await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", /reveal|discussion/);
  } finally {
    bot?.socket.disconnect();
    await phone.close();
  }
});

test("countdown: the last 30 seconds", async ({ browser }) => {
  test.setTimeout(120_000);
  const phone = await open(browser);
  const { page } = phone;
  try {
    await createPhoneLobby(page);
    await emitFrom(page, "update_timer_settings", { timerSettings: { enabled: true, durationMinutes: 1 } });
    await page.clock.install();
    await beginBattle(page, [LONG_TITLE]);
    await expect(page.getByTestId("vote-submit")).toBeVisible();
    await expect(page.getByTestId("vote-countdown")).toHaveCount(0);
    // The page's clock only: the server still has most of its minute.
    await page.clock.fastForward(35_000);
    await expect(page.getByTestId("vote-countdown")).toHaveText(/^0:[0-2]\d$/);
    await measureVoting(page, "countdown", 3);
  } finally {
    await phone.close();
  }
});

test("spectator", async ({ browser }) => {
  test.setTimeout(120_000);
  const phone = await open(browser);
  const { page } = phone;
  let bot: Awaited<ReturnType<typeof joinRaider>> | undefined;
  try {
    const lobbyId = await createPhoneLobby(page, "Spectators");
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, [LONG_TITLE]);
    await expect(page.getByTestId("voted-line")).toContainText("Spectating, waiting for 1");
    await measureLine(page, "spectator");
  } finally {
    bot?.socket.disconnect();
    await phone.close();
  }
});

test("t-shirt sizes", async ({ browser }) => {
  test.setTimeout(120_000);
  const phone = await open(browser);
  const { page } = phone;
  try {
    await createPhoneLobby(page);
    await emitFrom(page, "update_estimation_settings", { estimationSettings: { scaleType: "tshirt" } });
    await beginBattle(page, [LONG_TITLE]);
    await expect(page.getByRole("button", { name: /^XL/ }).first()).toBeVisible();
    const rows = Math.ceil((await page.getByTestId("vote-button").count()) / 4);
    await measureVoting(page, "tshirt", rows);
  } finally {
    await phone.close();
  }
});
