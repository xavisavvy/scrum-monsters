import { expect, test, type Page } from "@playwright/test";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openPhonePage, resizePhone, type PhonePage } from "../helpers/phone";
import {
  beginBattle, checkAt, createPhoneLobby, emitFrom, joinRaider, shoot, type Raider,
} from "../helpers/phone-battle";
import { isGameSocket } from "../helpers/game-socket";

/** Limit Break and the discussion in every role (66-24). scripts/e2e/phone-wide.mjs discussion. */
test.skip(!process.env.E2E_PHONE_WIDE);

const SIZES: PhoneSize[] = [...PHONE_SIZES, ...SHORT_SIZES];
const SHOTS = new Set(["375x667", "667x375"]);
const size = (name: string) => SIZES.find((s) => s.name === name)!;

type Role = "voter" | "host" | "spectator host" | "spectator";
/** UI-SPEC "Reveal and discussion": the action row of each role, and whether it has a vote grid. */
const ACTIONS: Record<Role, { buttons: RegExp[]; grid: boolean; finalize: boolean }> = {
  voter: { buttons: [/^(Update Vote|No Change)$/], grid: true, finalize: false },
  host: { buttons: [/^(Update Vote|No Change)$/, /^Advance Now$/], grid: true, finalize: true },
  "spectator host": { buttons: [/^Advance Now$/], grid: false, finalize: true },
  spectator: { buttons: [], grid: false, finalize: false },
};

async function noToasts(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });
}

/** `count` developers with sockets of their own; every third one moves to QA. */
async function joinMany(lobbyId: string, count: number, raiders: Raider[]): Promise<void> {
  for (let i = 0; i < count; i++) {
    const raider = await joinRaider(lobbyId, `Raider ${i + 1}`);
    raiders.push(raider);
    if (i % 3 === 2) raider.socket.emit("change_own_team", { team: "qa" });
  }
}

async function joinSecondPhone(browser: Parameters<typeof openPhonePage>[0], lobbyId: string): Promise<PhonePage> {
  const player = await openPhonePage(browser, SIZES[0], { name: "Player" });
  await player.page.goto(`/join/${lobbyId}`);
  await confirmAvatar(player.page);
  return player;
}

/** The panel of one role: the right controls, and a last row that can be scrolled above the grid. */
async function measurePanel(page: Page, at: PhoneSize, role: Role, state: string): Promise<void> {
  const label = `${state} ${role}`;
  await checkAt(page, at, label);
  const expected = ACTIONS[role];
  const panel = page.getByTestId("discussion-panel");

  await expect(panel.getByTestId("vote-button").first()).toHaveCount(expected.grid ? 1 : 0);
  await expect(panel.getByTestId("action-row")).toHaveCount(expected.buttons.length ? 1 : 0);
  if (expected.buttons.length) {
    await expect(panel.getByTestId("action-row").getByRole("button")).toHaveText(expected.buttons);
  }
  await expect(panel.getByRole("button", { name: "Finalize ticket" })).toHaveCount(expected.finalize ? 1 : 0);
  // Under 316px of panel the status row's text is the first line of the list.
  const short = at.name === "667x325";
  await expect(page.getByTestId("status-row")).toBeVisible({ visible: !short });
  await expect(page.getByTestId("status-line")).toBeVisible({ visible: short });

  const list = page.getByTestId("votes-list");
  expect((await list.boundingBox())!.height, `${label} ${at.name}: votes list`).toBeGreaterThanOrEqual(87.5);
  const rows = page.getByTestId("vote-row");
  if (await rows.count()) {
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const last = (await rows.last().boundingBox())!;
    const frame = (await list.boundingBox())!;
    expect(last.y, `${label} ${at.name}: last row top`).toBeGreaterThanOrEqual(frame.y - 0.5);
    expect(last.y + last.height, `${label} ${at.name}: last row bottom`).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
    if (SHOTS.has(at.name)) await shoot(page, `discussion-${state}-${role.replace(" ", "-")}-end-${at.name}`);
    await list.evaluate((el) => (el.scrollTop = 0));
  }
}

async function measureRole(page: Page, role: Role, state: string): Promise<void> {
  await noToasts(page);
  for (const at of SIZES) {
    await measurePanel(page, at, role, state);
    if (SHOTS.has(at.name)) await shoot(page, `discussion-${state}-${role.replace(" ", "-")}-${at.name}`);
  }
}

async function inDiscussion(page: Page): Promise<void> {
  await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", "discussion", { timeout: 30_000 });
}

test("a split, 16 players: voter, host, spectator host and spectator", async ({ browser }) => {
  test.setTimeout(200_000);
  const host = await openPhonePage(browser, SIZES[0]);
  const { page } = host;
  let player: PhonePage | undefined;
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    await joinMany(lobbyId, 14, raiders);
    player = await joinSecondPhone(browser, lobbyId);
    await beginBattle(page, ["SPLIT-1"]);
    await expect(player.page.getByTestId("sprite-box")).toBeVisible({ timeout: 20_000 });
    await emitFrom(page, "submit_score", { score: 3 });
    await emitFrom(player.page, "submit_score", { score: 8 });
    raiders.forEach((r, i) => r.socket.emit("submit_score", { score: i % 2 ? 5 : 8 }));
    await inDiscussion(page);
    await inDiscussion(player.page);
    await expect(page.getByTestId("vote-row")).toHaveCount(16);
    await expect(page.getByTestId("status-row")).toContainText("Votes differ");

    await measureRole(page, "host", "split");
    await measureRole(player.page, "voter", "split");

    // A changed pick survives a turn of the phone.
    await resizePhone(page, size("375x667"));
    const pick = page.getByTestId("vote-button").filter({ hasText: /^13$/ });
    await pick.tap();
    await resizePhone(page, size("667x375"));
    await expect(pick).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Update Vote" })).toBeEnabled();
    await checkAt(page, size("667x375"), "changed pick");

    // The finalize dialog fits.
    await page.getByRole("button", { name: "Finalize ticket" }).tap();
    const dialog = page.getByRole("dialog", { name: "Finalize ticket" });
    await expect(dialog).toBeVisible();
    for (const at of SIZES) await checkAt(page, at, "finalize");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // A tap on the boss does nothing here.
    await resizePhone(page, size("375x667"));
    const before = host.sent.filter((name) => /attack|projectile/.test(name)).length;
    const box = (await page.getByTestId("sprite-box").boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(900);
    expect(host.sent.filter((name) => /attack|projectile/.test(name))).toHaveLength(before);

    await emitFrom(page, "change_own_team", { team: "spectators" });
    await emitFrom(player.page, "change_own_team", { team: "spectators" });
    await expect(page.getByTestId("status-row")).toContainText("Spectating");
    await expect(player.page.getByTestId("status-row")).toContainText("Spectating");
    await measureRole(page, "spectator host", "split");
    await measureRole(player.page, "spectator", "split");
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await player?.close();
    await host.close();
  }
});

for (const state of ["all unsure", "no team"] as const) {
  test(`${state}, 16 players: host and voter`, async ({ browser }) => {
    test.setTimeout(150_000);
    const host = await openPhonePage(browser, SIZES[0]);
    const { page } = host;
    let player: PhonePage | undefined;
    const raiders: Raider[] = [];
    try {
      const lobbyId = await createPhoneLobby(page);
      await joinMany(lobbyId, 14, raiders);
      player = await joinSecondPhone(browser, lobbyId);
      await beginBattle(page, ["NONE-1"]);
      await expect(player.page.getByTestId("sprite-box")).toBeVisible({ timeout: 20_000 });
      if (state === "all unsure") {
        await emitFrom(page, "submit_score", { score: "?" });
        await emitFrom(player.page, "submit_score", { score: "?" });
        raiders.forEach((r) => r.socket.emit("submit_score", { score: "?" }));
      } else {
        // A reveal needs one vote. Its only voter then leaves the voting teams.
        raiders[0].socket.emit("submit_score", { score: 5 });
        await expect(page.getByTestId("voted-line").or(page.getByTestId("vote-submit"))).toBeVisible();
        await page.waitForTimeout(500);
        await emitFrom(page, "force_reveal");
      }
      await inDiscussion(page);
      await inDiscussion(player.page);
      if (state === "no team") raiders[0].socket.emit("change_own_team", { team: "spectators" });
      await expect(page.getByTestId("status-row")).toContainText(
        state === "all unsure" ? "No agreement yet" : "No team voting",
      );
      await noToasts(page);
      await noToasts(player.page);
      for (const at of SIZES) {
        await measurePanel(page, at, "host", state);
        await measurePanel(player.page, at, "voter", state);
        if (SHOTS.has(at.name)) {
          await shoot(page, `discussion-${state.replace(" ", "-")}-host-${at.name}`);
          await shoot(player.page, `discussion-${state.replace(" ", "-")}-voter-${at.name}`);
        }
      }
    } finally {
      raiders.forEach((r) => r.socket.disconnect());
      await player?.close();
      await host.close();
    }
  });
}

test("32 players at 375x548", async ({ browser }) => {
  test.setTimeout(150_000);
  const at = size("375x548");
  const host = await openPhonePage(browser, at);
  const { page } = host;
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    await joinMany(lobbyId, 31, raiders);
    await beginBattle(page, ["CROWD-1"]);
    await emitFrom(page, "submit_score", { score: 3 });
    raiders.forEach((r, i) => r.socket.emit("submit_score", { score: [1, 2, 5, 8, 13][i % 5] }));
    await inDiscussion(page);
    await expect(page.getByTestId("vote-row")).toHaveCount(32);
    await noToasts(page);
    await measurePanel(page, at, "host", "crowd");
    await shoot(page, `discussion-crowd-${at.name}`);
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await host.close();
  }
});

test("Limit Break counts inside the boss box", async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await openPhonePage(browser, SIZES[0]);
  const { page } = host;
  // The count stays at its start: the server's ticks and end are held back.
  await page.routeWebSocket(isGameSocket, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((message) => {
      if (!/^42\["combat:countdown_(tick|complete)"/.test(String(message))) ws.send(message);
    });
  });
  let bot: Raider | undefined;
  try {
    const lobbyId = await createPhoneLobby(page);
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, ["AGREE-1", "AGREE-2"]);
    await noToasts(page);
    await emitFrom(page, "submit_score", { score: 5 });
    bot.socket.emit("submit_score", { score: 5 });
    const count = page.getByTestId("limit-break-count");
    await expect(count).toBeVisible({ timeout: 20_000 });
    await inDiscussion(page);

    for (const at of SIZES) {
      await checkAt(page, at, "limit break");
      await expect(async () => {
        const boss = (await page.getByTestId("sprite-box").boundingBox())!;
        const number = (await count.boundingBox())!;
        expect(number.x, `${at.name}: number left`).toBeGreaterThanOrEqual(boss.x - 0.5);
        expect(number.y, `${at.name}: number top`).toBeGreaterThanOrEqual(boss.y - 0.5);
        expect(number.x + number.width, `${at.name}: number right`).toBeLessThanOrEqual(boss.x + boss.width + 0.5);
        expect(number.y + number.height, `${at.name}: number bottom`).toBeLessThanOrEqual(boss.y + boss.height + 0.5);
      }).toPass({ timeout: 3_000 });
      await expect(page.getByTestId("boss-hp")).toBeVisible();
      if (SHOTS.has(at.name)) await shoot(page, `limit-break-${at.name}`);
      // The status row still works while it counts.
      await page.getByTestId(at.name === "667x325" ? "status-line" : "status-row").tap();
      const details = page.getByRole("dialog", { name: "Ticket details" });
      await expect(details).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(details).toBeHidden();
    }

    await resizePhone(page, size("375x667"));
    const before = host.sent.filter((name) => /attack|projectile/.test(name)).length;
    const box = (await page.getByTestId("sprite-box").boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(900);
    expect(host.sent.filter((name) => /attack|projectile/.test(name))).toHaveLength(before);
  } finally {
    bot?.socket.disconnect();
    await host.close();
  }
});
