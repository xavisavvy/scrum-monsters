import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Locator, type Page, type WebSocketRoute } from "@playwright/test";
import { filterBlockingViolations, formatViolation } from "./helpers/a11y-helpers";
import { isGameSocket, recordGameSocket } from "./helpers/game-socket";
import { PHONE_SIZES } from "./helpers/layout-checks";
import { confirmAvatar } from "./helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone, type PhonePage } from "./helpers/phone";
import {
  BASE, beginBattle, checkAt, createPhoneLobby, emitFrom, joinRaider, shoot, type Raider,
} from "./helpers/phone-battle";
import { turnTo } from "./helpers/simple-measure";
import {
  addBots, botsVote, castVote, disconnectAll, startRound, startSimpleTable, tapsCount, toastsGone, type Bot,
} from "./helpers/simple-table";
import { seedName, seedTutorialSeen } from "./helpers/solo-battle";

/* global getComputedStyle */
/** Removing an offline player and coming back (Phase 64). */

type Avatar = Parameters<typeof confirmAvatar>[1];

const UPRIGHT = PHONE_SIZES[0];
const SIDEWAYS = PHONE_SIZES[1];
const DESKTOP = { width: 1280, height: 800 };

/** Firefox sends no pointerdown on an emulated touch phone, so no menu opens there. */
const PHONE_MENUS = "phone menus are checked in Chromium only";

const toasts = (page: Page) => page.locator("[data-sonner-toast]");
const note = (page: Page, name: string) => toasts(page).filter({ hasText: `${name} was offline and has been removed.` });
const menuButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `Player actions for ${name}`, exact: true });
const removeItem = (page: Page) => page.getByRole("menuitem", { name: "Remove from game" });
const removedHeading = (page: Page) => page.getByRole("heading", { name: "You were removed" });
const readyButton = (page: Page) => page.getByRole("button", { name: /ready up|not ready/i });
const seat = (page: Page, name: string) => page.locator(`[data-testid="table-seat"][aria-label="${name}"]`);

interface Seen {
  id: string;
  name: string;
  avatar: string;
  team: string;
  offline: number;
}

/** The page's own player and lobby, out of its game store. */
async function inStore(page: Page): Promise<Seen> {
  return page.evaluate(async () => {
    const path = "/src/lib/stores/useGameState.tsx";
    const { useGameState } = await import(/* @vite-ignore */ path);
    const { currentPlayer, currentLobby } = useGameState.getState();
    return {
      id: currentPlayer?.id,
      name: currentPlayer?.name,
      avatar: currentPlayer?.avatar,
      team: currentPlayer?.team,
      offline: currentLobby?.offlinePlayerIds?.length ?? 0,
    };
  });
}

async function me(page: Page): Promise<Pick<Seen, "name" | "avatar" | "team">> {
  const { name, avatar, team } = await inStore(page);
  return { name, avatar, team };
}

async function expectOffline(page: Page, count: number): Promise<void> {
  await expect
    .poll(async () => (await inStore(page)).offline, { timeout: 15_000 })
    .toBe(count);
}

async function askToRemove(page: Page, name: string): Promise<Locator> {
  await menuButton(page, name).click();
  await removeItem(page).click();
  const question = page.getByRole("alertdialog", { name: `Remove ${name}?` });
  await expect(question).toBeVisible();
  return question;
}

async function remove(page: Page, name: string): Promise<void> {
  const question = await askToRemove(page, name);
  await question.getByRole("button", { name: "Remove player" }).click();
  await expect(question).toBeHidden();
}

const focusIsOnBody = (page: Page) => page.evaluate(() => document.activeElement === document.body);

/** A desktop player in a browser of their own, with the events the page sends. */
async function openDesktopPage(browser: Browser, name: string): Promise<PhonePage> {
  const context = await browser.newContext({ baseURL: BASE(), viewport: DESKTOP, reducedMotion: "reduce" });
  const page = await context.newPage();
  const sent: string[] = [];
  page.on("websocket", (ws) =>
    ws.on("framesent", (frame) => {
      const event = /^42\["([^"]+)"/.exec(String(frame.payload))?.[1];
      if (event) sent.push(event);
    }),
  );
  await seedTutorialSeen(page);
  await seedName(page, name);
  return { context, page, sent, close: () => context.close() };
}

/** Join through the invite link, pick a hero and a team. */
async function joinByLink(page: Page, lobbyId: string, avatar: Avatar = "warrior", team?: "qa"): Promise<void> {
  await page.goto(`/join/${lobbyId}`);
  await confirmAvatar(page, avatar);
  if (team) {
    await emitFrom(page, "change_own_team", { team });
    await expect.poll(async () => (await me(page)).team).toBe(team);
  }
}

/** Only the removed screen: its two buttons, no toast, no game behind it. */
async function expectRemovedScreen(page: Page): Promise<void> {
  await expect(removedHeading(page)).toBeVisible({ timeout: 30_000 });
  expect(await toasts(page).count(), "no toast on arrival").toBe(0);
  await expect(page.getByText("You were offline, so the host removed you from the game.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rejoin", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Back to menu" })).toBeVisible();
  await expect(readyButton(page)).toHaveCount(0);
  await expect(page.getByTestId("simple-screen")).toHaveCount(0);
}

test.describe("Simple table", () => {
  test.use({ viewport: DESKTOP });
  let bots: Bot[] = [];
  test.afterEach(() => disconnectAll(bots));

  test("the host removes an offline player during a vote, after the question", async ({ page }) => {
    test.setTimeout(90_000);
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Remove" });
    bots = await addBots(BASE(), lobbyId, [
      { name: "Ann", team: "developers" },
      { name: "Bea", team: "qa" },
    ]);
    await startRound(page);
    botsVote([bots[0]], 5);
    await expect(page.getByTestId("table-centre").or(page.getByTestId("table-oval")).getByText("1 of 3 voted", { exact: true })).toBeVisible();
    bots[1].disconnect();
    await expectOffline(page, 1);
    await toastsGone(page);

    // An online player's menu has no Remove.
    await menuButton(page, "Ann").click();
    await expect(page.getByRole("menuitem", { name: "Make co-host" })).toBeEnabled();
    await expect(removeItem(page)).toHaveCount(0);
    await page.keyboard.press("Escape");

    await menuButton(page, "Bea").click();
    await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["Make host", "Make co-host", "Remove from game"]);
    await expect(page.getByRole("menuitem", { name: "Make host" })).toBeDisabled();
    await expect(page.getByRole("menuitem", { name: "Make co-host" })).toBeDisabled();
    await shoot(page, "simple-menu");
    await removeItem(page).click();

    const question = page.getByRole("alertdialog", { name: "Remove Bea?" });
    await expect(question).toContainText("They can rejoin with the invite link or code.");
    await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
    await shoot(page, "simple-question");
    await question.getByRole("button", { name: "Cancel" }).click();
    await expect(question).toBeHidden();
    await expect(seat(page, "Bea")).toBeVisible();
    await expect(menuButton(page, "Bea")).toBeFocused();

    await remove(page, "Bea");
    await expect(seat(page, "Bea")).toHaveCount(0);
    await expect(page.getByTestId("table-centre").or(page.getByTestId("table-oval")).getByText("1 of 2 voted", { exact: true })).toBeVisible();
    await expect(note(page, "Bea")).toHaveCount(1);
    await expect.poll(() => focusIsOnBody(page), { message: "focus stays in the page" }).toBe(false);
    await shoot(page, "simple-removed");
  });

  test("on a phone, a double tap on the question presses nothing under it", async ({ browser, browserName }) => {
    test.skip(browserName !== "chromium", PHONE_MENUS);
    test.setTimeout(90_000);
    const { page, sent, close } = await openPhonePage(browser, UPRIGHT, { baseURL: BASE() });
    try {
      const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Tap" });
      bots = await addBots(BASE(), lobbyId, [
        { name: "Ann", team: "developers" },
        { name: "Bea", team: "qa" },
        { name: "Cal", team: "qa" },
      ]);
      await startRound(page);
      await turnTo(page, UPRIGHT);
      botsVote([bots[0]], 5);
      await castVote(page, "5");
      bots[1].disconnect();
      await expectOffline(page, 1);

      const phoneSeat = page.locator(`[data-testid="phone-seat"][data-player-id="${bots[1].playerId}"]`);
      const removals = () => sent.filter((e) => e === "remove_player").length;
      for (const [button, under] of [["Cancel", "reveal-cards"], ["Remove player", "voted-line"]] as const) {
        await tapsCount(page);
        await phoneSeat.tap();
        const panel = page.getByRole("dialog", { name: "Bea", exact: true });
        await expect(panel.getByText("QA, offline")).toBeVisible();
        await tapsCount(page);
        await panel.getByRole("button", { name: "Remove from game" }).tap();
        const question = page.getByRole("alertdialog", { name: "Remove Bea?" });
        await expect(question).toBeVisible();
        await expect(panel).toHaveCount(0);
        await tapsCount(page);
        // The sheet slides in; tap where the button ends up.
        await question.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
        const box = (await question.getByRole("button", { name: button }).boundingBox())!;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        expect(removals(), "nothing is sent before the answer").toBe(0);
        await page.touchscreen.tap(x, y);
        await page.touchscreen.tap(x, y);
        await expect(question).toHaveCount(0);
        const covered = await page.evaluate(
          ([px, py]) => document.elementFromPoint(px, py)?.closest("button")?.getAttribute("data-testid"),
          [x, y],
        );
        expect(covered, `what lies under ${button}`).toBe(under);
        await expect(page.getByTestId(under)).toBeEnabled();
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect.poll(() => focusIsOnBody(page), { message: "focus stays in the page" }).toBe(false);
        // Neither opened the cards nor revealed them.
        await expect(page.locator('[data-testid="simple-screen"][data-state="voted"]')).toBeVisible();
        await expect(page.getByTestId("vote-button")).toHaveCount(0);
      }
      await expect(phoneSeat).toHaveCount(0);
      await expect.poll(removals).toBe(1);
      expect(sent).not.toContain("force_reveal");

      // The guard is over: the button under it works again.
      await tapsCount(page);
      expect(removals()).toBe(1);
      await page.getByTestId("reveal-cards").tap();
      await expect.poll(() => sent.includes("force_reveal")).toBe(true);
    } finally {
      await close();
    }
  });

  test("a co-host removes an offline player, on the table and the bench, and nobody else", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Cohost" });
    const cora = await openDesktopPage(browser, "Cora");
    try {
      await joinByLink(cora.page, lobbyId);
      bots = await addBots(BASE(), lobbyId, [
        { name: "Ann", team: "developers" },
        { name: "Bea", team: "qa" },
        { name: "Otto", team: "developers" },
        { name: "Wim", team: "spectators" },
      ]);
      const [, bea, otto, wim] = bots;
      const coraId = (await inStore(cora.page)).id;
      await emitFrom(page, "add_co_host", { targetPlayerId: coraId });
      await emitFrom(page, "add_co_host", { targetPlayerId: otto.playerId });
      await startRound(page);
      await expect(cora.page.getByTestId("simple-screen")).toBeVisible({ timeout: 20_000 });
      await expect(seat(cora.page, "Bea")).toBeVisible();
      // An ordinary menu-less seat keeps an empty slot.
      await expect(seat(cora.page, "Ann").getByTestId("seat-actions")).toBeEmpty();
      bea.disconnect();
      otto.disconnect();
      wim.disconnect();
      await expectOffline(cora.page, 3);
      await toastsGone(cora.page);

      for (const name of ["Host", "Ann", "Otto"]) await expect(menuButton(cora.page, name)).toHaveCount(0);
      await expect(menuButton(cora.page, "Bea")).toBeVisible();
      await expect(menuButton(cora.page, "Wim")).toBeVisible();

      // The host keeps the role items on an offline co-host.
      await toastsGone(page);
      await menuButton(page, "Otto").click();
      await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["Make host", "Remove co-host", "Remove from game"]);
      await expect(page.getByRole("menuitem", { name: "Remove co-host" })).toBeDisabled();
      await page.keyboard.press("Escape");

      await menuButton(cora.page, "Bea").click();
      await expect(cora.page.getByRole("menu").getByRole("menuitem")).toHaveText(["Remove from game"]);
      await shoot(cora.page, "simple-cohost-menu");
      await cora.page.keyboard.press("Escape");

      await remove(cora.page, "Bea");
      await expect(seat(cora.page, "Bea")).toHaveCount(0);
      await expect(seat(page, "Bea")).toHaveCount(0);
      await expect(note(cora.page, "Bea")).toHaveCount(1);
      await expect(note(page, "Bea")).toHaveCount(1);

      await toastsGone(cora.page);
      await remove(cora.page, "Wim");
      await expect(cora.page.getByRole("region", { name: "Watching" })).toHaveCount(0);
      await expect(page.getByRole("region", { name: "Watching" })).toHaveCount(0);
      await expect(seat(cora.page, "Otto")).toBeVisible();
      await shoot(cora.page, "simple-cohost-after");
    } finally {
      await cora.close();
    }
  });

  test("a player who comes back while the question is open closes it", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const sent: string[] = [];
    page.on("websocket", (ws) => ws.on("framesent", (frame) => sent.push(String(frame.payload))));
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Back" });
    const sam = await openDesktopPage(browser, "Sam");
    try {
      await joinByLink(sam.page, lobbyId);
      await startRound(page);
      await expect(seat(page, "Sam")).toBeVisible();
      await sam.page.goto("about:blank");
      await expectOffline(page, 1);
      await toastsGone(page);

      const question = await askToRemove(page, "Sam");
      await sam.page.goto(`/game/${lobbyId}`);
      await expect(question).toBeHidden({ timeout: 20_000 });
      await expect(toasts(page).filter({ hasText: "Sam is back online." })).toHaveCount(1);
      await shoot(page, "simple-back-online");
      await expect(seat(page, "Sam")).toBeVisible();
      await expect(sam.page.getByTestId("simple-screen")).toBeVisible({ timeout: 20_000 });
      expect(sent.filter((frame) => frame.includes('"remove_player"'))).toEqual([]);
    } finally {
      await sam.close();
    }
  });

  test("a player removed with the tab open sees the screen once the connection returns", async ({ page, browser }, testInfo) => {
    test.setTimeout(120_000);
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Dropped" });
    const quin = await openDesktopPage(browser, "Quin");
    // The game socket goes through here, so it can be cut and held back.
    const sent: string[] = [];
    const open: Array<{ page: WebSocketRoute; server: WebSocketRoute }> = [];
    let gate: Promise<void> | null = null;
    let release = () => {};
    await quin.page.routeWebSocket(isGameSocket, async (ws) => {
      if (gate) await gate;
      const server = ws.connectToServer();
      open.push({ page: ws, server });
      ws.onMessage((message) => {
        const event = /^42\["([^"]+)"/.exec(String(message))?.[1];
        if (event) sent.push(event);
        server.send(message);
      });
    });
    const attachSocketLog = await recordGameSocket(quin.page);
    try {
      await joinByLink(quin.page, lobbyId, "wizard", "qa");
      await startRound(page);
      await expect(quin.page.getByTestId("simple-screen")).toBeVisible({ timeout: 20_000 });
      await toastsGone(quin.page);

      gate = new Promise<void>((resolve) => (release = resolve));
      for (const socket of open.splice(0)) {
        await socket.server.close();
        await socket.page.close();
      }
      await expectOffline(page, 1);
      await toastsGone(page);
      await remove(page, "Quin");
      await expect(seat(page, "Quin")).toHaveCount(0);
      sent.length = 0;
      gate = null;
      release();

      await expectRemovedScreen(quin.page);
      await quin.page.waitForTimeout(2000);
      await expect(removedHeading(quin.page)).toBeVisible();
      expect(await toasts(quin.page).count(), "still no toast").toBe(0);
      expect(sent).toContain("reconnect_with_token");
      expect(sent).not.toContain("join_lobby");
      await shoot(quin.page, "removed-after-drop");

      await quin.page.getByRole("button", { name: "Rejoin", exact: true }).click();
      await expect(quin.page.getByTestId("simple-screen")).toBeVisible({ timeout: 20_000 });
      await expect(removedHeading(quin.page)).toHaveCount(0);
      await expect(quin.page.getByRole("button", { name: "Confirm Avatar" })).toHaveCount(0);
      expect(await me(quin.page)).toEqual({ name: "Quin", avatar: "wizard", team: "qa" });
      await expect(seat(page, "Quin")).toBeVisible();
      await shoot(quin.page, "rejoined-running-round");
    } catch (error) {
      await attachSocketLog(testInfo);
      throw error;
    } finally {
      release();
      await quin.close();
    }
  });
});

test.describe("Battle lobby and discussion", () => {
  test.use({ viewport: DESKTOP });
  // The tutorial spotlight would cover the lobby.
  test.beforeEach(async ({ page }) => {
    await seedTutorialSeen(page);
    await seedName(page, "Host");
  });

  test("a player removed while away reloads into the screen and rejoins as before", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const lobbyId = await createPhoneLobby(page);
    const quin = await openDesktopPage(browser, "Quin");
    try {
      await joinByLink(quin.page, lobbyId, "wizard", "qa");
      await quin.page.goto("about:blank");
      await expect(page.getByText("Offline", { exact: true })).toBeVisible();
      await toastsGone(page);
      await shoot(page, "lobby-offline");
      await remove(page, "Quin");
      await expect(menuButton(page, "Quin")).toHaveCount(0);
      await expect(note(page, "Quin")).toHaveCount(1);

      quin.sent.length = 0;
      await quin.page.goto(`/game/${lobbyId}`);
      await expectRemovedScreen(quin.page);
      await quin.page.waitForTimeout(2000);
      await expect(removedHeading(quin.page)).toBeVisible();
      expect(await toasts(quin.page).count(), "still no toast").toBe(0);
      expect(quin.sent).not.toContain("join_lobby");
      await shoot(quin.page, "removed-after-reload");

      await quin.page.getByRole("button", { name: "Rejoin", exact: true }).click();
      await expect(readyButton(quin.page)).toBeVisible({ timeout: 20_000 });
      await expect(removedHeading(quin.page)).toHaveCount(0);
      await expect(quin.page.getByRole("button", { name: "Confirm Avatar" })).toHaveCount(0);
      expect(await me(quin.page)).toEqual({ name: "Quin", avatar: "wizard", team: "qa" });
      await expect(menuButton(page, "Quin")).toBeVisible();
      await shoot(quin.page, "rejoined-lobby");
    } finally {
      await quin.close();
    }
  });

  test("two players with the same name each get their own hero and team back", async ({ page, browser }) => {
    // Three browsers and nine page loads: on a busy runner Firefox needed all of 150 s.
    test.setTimeout(240_000);
    const lobbyId = await createPhoneLobby(page);
    const first = await openDesktopPage(browser, "Sam");
    const second = await openDesktopPage(browser, "Sam");
    try {
      await joinByLink(first.page, lobbyId, "wizard", "qa");
      await joinByLink(second.page, lobbyId, "rogue");
      expect((await me(second.page)).name).toBe("Sam (2)");
      await first.page.goto("about:blank");
      await second.page.goto("about:blank");
      await expect(page.getByText("Offline", { exact: true })).toHaveCount(2);
      await toastsGone(page);
      await remove(page, "Sam");
      await expect(menuButton(page, "Sam")).toHaveCount(0);
      await toastsGone(page);
      await remove(page, "Sam (2)");
      await expect(menuButton(page, "Sam (2)")).toHaveCount(0);

      await second.page.goto(`/game/${lobbyId}`);
      await expectRemovedScreen(second.page);
      await second.page.getByRole("button", { name: "Back to menu" }).click();
      await second.page.waitForURL(/\/play/);
      await second.page.goto(`/join/${lobbyId}`);
      await expect(readyButton(second.page)).toBeVisible({ timeout: 20_000 });
      expect(await me(second.page)).toEqual({ name: "Sam (2)", avatar: "rogue", team: "developers" });

      await first.page.goto(`/game/${lobbyId}`);
      await expectRemovedScreen(first.page);
      await first.page.getByRole("button", { name: "Rejoin", exact: true }).click();
      await expect(readyButton(first.page)).toBeVisible({ timeout: 20_000 });
      expect(await me(first.page)).toEqual({ name: "Sam", avatar: "wizard", team: "qa" });
    } finally {
      await first.close();
      await second.close();
    }
  });

  test("joining again through the menu's form never shows the removed screen", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const lobbyId = await createPhoneLobby(page);
    const quin = await openDesktopPage(browser, "Quin");
    // lobby_sync can be held back, to see what the page shows between it and lobby_joined.
    let holding = false;
    const held: Array<() => void> = [];
    await quin.page.routeWebSocket(isGameSocket, (ws) => {
      const server = ws.connectToServer();
      server.onMessage((message) => {
        if (holding && String(message).startsWith('42["lobby_sync"')) held.push(() => ws.send(message));
        else ws.send(message);
      });
    });
    try {
      await joinByLink(quin.page, lobbyId);
      await quin.page.goto("about:blank");
      await expect(page.getByText("Offline", { exact: true })).toBeVisible();
      await toastsGone(page);
      await remove(page, "Quin");
      await quin.page.goto(`/game/${lobbyId}`);
      await expectRemovedScreen(quin.page);
      await quin.page.getByRole("button", { name: "Back to menu" }).click();

      await quin.page.getByRole("button", { name: "Join Battle" }).click();
      await quin.page.getByLabel("Lobby Code:").fill(lobbyId);
      holding = true;
      await quin.page.getByRole("button", { name: "Join Battle" }).click();
      await quin.page.waitForURL(new RegExp(`/game/${lobbyId}`));
      await expect.poll(() => held.length).toBe(1);
      // The game page is up once its heading, the lobby or the wait for it is there.
      await expect(
        removedHeading(quin.page).or(quin.page.getByRole("heading", { name: "Battle Teams" })).or(quin.page.getByText("Connecting to Lobby...")),
      ).toBeVisible({ timeout: 20_000 });
      await expect(removedHeading(quin.page)).toHaveCount(0);
      holding = false;
      held.splice(0).forEach((send) => send());
      await expect(readyButton(quin.page)).toBeVisible({ timeout: 20_000 });
      await expect(removedHeading(quin.page)).toHaveCount(0);
    } finally {
      await quin.close();
    }
  });

  test("on a phone, an offline co-host with a long name fits in the lobby", async ({ browser }) => {
    test.setTimeout(120_000);
    const host = await openPhonePage(browser, UPRIGHT);
    const { page } = host;
    const long = "Maximiliane Featherstonehaughs";
    const raiders: Raider[] = [];
    try {
      expect(long).toHaveLength(30);
      const lobbyId = await createPhoneLobby(page);
      raiders.push(await joinRaider(lobbyId, long));
      raiders.push(await joinRaider(lobbyId, long));
      const target = raiders[1];
      await emitFrom(page, "add_co_host", { targetPlayerId: target.id });
      target.socket.emit("toggle_ready", { ready: true });
      const row = page.getByTestId("lobby-player-row").filter({ hasText: "(2)" });
      await expect(row.getByLabel("Ready")).toBeVisible();
      await expect(row.getByText("Co-host")).toBeVisible();
      target.socket.disconnect();
      await expect(row.getByText("Offline", { exact: true })).toBeVisible();
      // On an offline row the badge is the short one.
      await expect(row.getByText("+")).toBeVisible();
      await toastsGone(page);
      // Level comes from a signed-in account; put one in this page's copy to measure the full row.
      await page.evaluate(async (id) => {
        const path = "/src/lib/stores/useGameState.tsx";
        const { useGameState } = await import(/* @vite-ignore */ path);
        const lobby = useGameState.getState().currentLobby;
        const raise = (players: Array<{ id: string }>) => players.map((p) => (p.id === id ? { ...p, level: 12 } : p));
        useGameState.getState().setLobby({
          ...lobby,
          players: raise(lobby.players),
          teams: { ...lobby.teams, developers: raise(lobby.teams.developers) },
        });
      }, target.id);

      for (const size of [UPRIGHT, SIDEWAYS]) {
        await resizePhone(page, size);
        await openLobbyTab(page, "Party");
        await row.scrollIntoViewIfNeeded();
        await checkAt(page, size, "offline co-host");
        const parts: Record<string, Locator> = {
          name: row.getByText("Maximiliane"),
          suffix: row.getByText("(2)", { exact: true }),
          offline: row.getByText("Offline", { exact: true }),
          level: row.getByText("Lv12"),
          badge: row.getByText("+"),
          ready: row.getByLabel("Ready"),
          menu: menuButton(page, `${long} (2)`),
        };
        const frame = (await row.boundingBox())!;
        const boxes: Array<[string, { x: number; y: number; width: number; height: number }]> = [];
        for (const [part, locator] of Object.entries(parts)) {
          const box = (await locator.boundingBox())!;
          expect(box.width, `${size.name} ${part} is visible`).toBeGreaterThan(5);
          expect(box.x, `${size.name} ${part} left`).toBeGreaterThanOrEqual(frame.x - 0.5);
          expect(box.x + box.width, `${size.name} ${part} right`).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
          boxes.push([part, box]);
        }
        const overlaps = boxes.flatMap(([a, p], i) =>
          boxes.slice(i + 1).filter(([, q]) =>
            p.x < q.x + q.width - 0.5 && q.x < p.x + p.width - 0.5 &&
            p.y < q.y + q.height - 0.5 && q.y < p.y + p.height - 0.5,
          ).map(([b]) => `${a} over ${b}`),
        );
        expect(overlaps, size.name).toEqual([]);
        const sideways = await page.evaluate(() =>
          [...document.querySelectorAll("*")]
            .filter((el) => ["auto", "scroll"].includes(getComputedStyle(el).overflowX) || el === document.documentElement)
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.outerHTML.slice(0, 80)),
        );
        expect(sideways, `${size.name} nothing scrolls sideways`).toEqual([]);
        await shoot(page, `lobby-long-name-${size.name}`);
        if (size === UPRIGHT) {
          const cut = row.getByRole("button", { name: `Show full name: ${long} (2)` });
          await cut.tap();
          await expect(page.getByTestId("listed-name-full")).toHaveText(`${long} (2)`);
          await shoot(page, "lobby-full-name-phone");
          await cut.tap();
          await expect(page.getByTestId("listed-name-full")).toHaveCount(0);
        }
      }
    } finally {
      raiders.forEach((r) => r.socket.disconnect());
      await host.close();
    }
  });

  test("in the discussion, offline players without a vote have a row and can be removed", async ({ browser, browserName }) => {
    test.skip(browserName !== "chromium", PHONE_MENUS);
    test.setTimeout(150_000);
    const host = await openPhonePage(browser, UPRIGHT);
    const { page } = host;
    const cora = await openDesktopPage(browser, "Cora");
    const raiders: Raider[] = [];
    // Too long for a row: it ends in an ellipsis, and a tap shows all of it.
    const long = "Maximiliane Featherstonehaughs";
    const longCoHost = "Bartholomew Wolstenholmeworthy";
    try {
      const lobbyId = await createPhoneLobby(page);
      await joinByLink(cora.page, lobbyId);
      for (const name of ["Ann", long, "Quinn", longCoHost]) raiders.push(await joinRaider(lobbyId, name));
      const [ann, otto, quinn, barty] = raiders;
      await emitFrom(page, "add_co_host", { targetPlayerId: barty.id });
      await emitFrom(page, "add_co_host", { targetPlayerId: (await inStore(cora.page)).id });
      await beginBattle(page, ["AWAY-1"]);
      await expect(cora.page.getByText("Submit Your Estimate")).toBeVisible({ timeout: 20_000 });
      otto.socket.disconnect();
      quinn.socket.disconnect();
      barty.socket.disconnect();
      await expectOffline(page, 3);
      await emitFrom(page, "submit_score", { score: 3 });
      await emitFrom(cora.page, "submit_score", { score: 8 });
      ann.socket.emit("submit_score", { score: 5 });

      const phoneRow = (name: string) => page.getByTestId("vote-row").filter({ hasText: name });
      const desktopRow = (name: string) => cora.page.locator("div.p-3.rounded.border").filter({ hasText: name });
      await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", "discussion", { timeout: 30_000 });
      for (const row of [phoneRow(long), phoneRow("Quinn"), desktopRow(long), desktopRow("Quinn")]) {
        await expect(row).toContainText("Offline", { timeout: 30_000 });
        await expect(row.getByText("-", { exact: true })).toBeVisible();
        await expect(row.getByText("no vote")).toHaveCount(1);
      }
      // Desktop: the value and the menu stay inside the row, whatever the name.
      for (const name of [long, "Quinn"]) {
        const frame = (await desktopRow(name).boundingBox())!;
        for (const part of [desktopRow(name).getByText("-", { exact: true }), menuButton(cora.page, name)]) {
          const box = (await part.boundingBox())!;
          expect(box.x + box.width, `${name}: inside the row`).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
        }
        expect(await desktopRow(name).evaluate((el) => el.scrollWidth - el.clientWidth), `${name}: nothing sticks out`).toBeLessThanOrEqual(0);
      }
      // Long names take one line; a click, a tap or a long press shows all of it.
      const cutName = (p: Page) => p.getByRole("button", { name: `Show full name: ${long}` });
      const fullName = (p: Page) => p.getByTestId("listed-name-full");
      expect((await cutName(cora.page).locator(".truncate").boundingBox())!.height, "name on one line").toBeLessThan(28);
      await cutName(cora.page).click();
      await expect(fullName(cora.page)).toHaveText(long);
      await shoot(cora.page, "discussion-full-name-desktop");
      await cora.page.keyboard.press("Escape");
      await expect(fullName(cora.page)).toHaveCount(0);

      await toastsGone(page);
      await cutName(page).scrollIntoViewIfNeeded();
      await cutName(page).tap();
      await expect(fullName(page)).toHaveText(long);
      await shoot(page, "discussion-full-name-phone");
      await cutName(page).tap();
      await expect(fullName(page)).toHaveCount(0);
      const at = (await cutName(page).boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart", touchPoints: [{ x: at.x + at.width / 2, y: at.y + at.height / 2 }],
      });
      await expect(fullName(page)).toHaveText(long);
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(fullName(page), "stays after letting go").toHaveText(long);
      await cutName(page).tap();
      await expect(fullName(page)).toHaveCount(0);
      // A co-host badge stays in one piece beside a long name.
      const badge = desktopRow(longCoHost).getByText("Co-host", { exact: true });
      expect((await badge.boundingBox())!.height, "badge on one line").toBeLessThan(28);
      expect(
        await desktopRow(longCoHost).evaluate((el) => el.scrollWidth - el.clientWidth),
        "nothing sticks out",
      ).toBeLessThanOrEqual(0);
      await toastsGone(page);
      for (const size of [UPRIGHT, SIDEWAYS]) {
        await checkAt(page, size, "discussion with offline players");
        await shoot(page, `discussion-offline-${size.name}`);
      }
      await resizePhone(page, UPRIGHT);
      await toastsGone(cora.page);
      await shoot(cora.page, "discussion-offline-desktop");

      await remove(page, long);
      await expect(phoneRow(long)).toHaveCount(0);
      await expect(desktopRow(long)).toHaveCount(0);
      await expect(note(page, long)).toHaveCount(1);
      await toastsGone(cora.page);
      await remove(cora.page, "Quinn");
      await expect(phoneRow("Quinn")).toHaveCount(0);
      await expect(desktopRow("Quinn")).toHaveCount(0);
      await expect(page.getByTestId("vote-row")).toHaveCount(4);
      await toastsGone(page);
      for (const size of [UPRIGHT, SIDEWAYS]) await checkAt(page, size, "discussion after removal");
      await shoot(page, "discussion-after-removal");
    } finally {
      raiders.forEach((r) => r.socket.disconnect());
      await cora.close();
      await host.close();
    }
  });

  test("the removed screen and a lobby with an offline player pass axe", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const host = await openDesktopPage(browser, "Host");
    const raiders: Raider[] = [];
    const scan = async (state: string) => {
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("canvas")
        // The YouTube music widget is third party.
        .exclude('iframe[src*="youtube"]').analyze();
      expect(filterBlockingViolations(results.violations).map(formatViolation), state).toEqual([]);
    };
    try {
      await seedTutorialSeen(page);
      await seedName(page, "Quin");
      const lobbyId = await createPhoneLobby(host.page);
      await joinByLink(page, lobbyId);
      await page.goto("about:blank");
      await expect(host.page.getByText("Offline", { exact: true })).toBeVisible();
      await toastsGone(host.page);
      await remove(host.page, "Quin");

      await page.goto(`/game/${lobbyId}`);
      await expectRemovedScreen(page);
      await scan("removed screen");
      for (const size of [UPRIGHT, SIDEWAYS]) {
        await resizePhone(page, size);
        await expect(removedHeading(page)).toBeInViewport();
        await expect(page.getByRole("button", { name: "Back to menu" })).toBeInViewport({ ratio: 1 });
        await shoot(page, `removed-${size.name}`);
      }
      await page.setViewportSize(DESKTOP);
      await page.getByRole("button", { name: "Rejoin", exact: true }).click();
      await expect(readyButton(page)).toBeVisible({ timeout: 20_000 });

      raiders.push(await joinRaider(lobbyId, "Otto"));
      await expect(page.getByText("Otto").first()).toBeVisible();
      raiders[0].socket.disconnect();
      await expect(page.getByText("Offline", { exact: true })).toBeVisible();
      await toastsGone(page);
      await scan("lobby with an offline player");
    } finally {
      raiders.forEach((r) => r.socket.disconnect());
      await host.close();
    }
  });

  test("the menu's Rejoin leads to the screen for a removed player, and into the lobby otherwise", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const lobbyId = await createPhoneLobby(page);
    const rita = await openDesktopPage(browser, "Rita");
    const stan = await openDesktopPage(browser, "Stan");
    try {
      await joinByLink(rita.page, lobbyId, "rogue");
      await joinByLink(stan.page, lobbyId);
      await rita.page.goto("about:blank");
      await stan.page.goto("about:blank");
      await expect(page.getByText("Offline", { exact: true })).toHaveCount(2);
      await toastsGone(page);
      await remove(page, "Rita");
      await expect(menuButton(page, "Rita")).toHaveCount(0);

      await rita.page.goto("/play");
      const again = rita.page.getByRole("button", { name: /Rejoin: Phone battle/ });
      await expect(again).toBeVisible();
      rita.sent.length = 0;
      await again.click();
      await expectRemovedScreen(rita.page);
      expect(rita.sent.filter((event) => event === "reconnect_with_token")).toHaveLength(1);
      expect(rita.sent).not.toContain("join_lobby");
      await rita.page.getByRole("button", { name: "Rejoin", exact: true }).click();
      await expect(readyButton(rita.page)).toBeVisible({ timeout: 20_000 });
      expect(await me(rita.page)).toEqual({ name: "Rita", avatar: "rogue", team: "developers" });

      await stan.page.goto("/play");
      await stan.page.getByRole("button", { name: /Rejoin: Phone battle/ }).click();
      await expect(readyButton(stan.page)).toBeVisible({ timeout: 20_000 });
      await expect(removedHeading(stan.page)).toHaveCount(0);
      await expect(page.getByText("Offline", { exact: true })).toHaveCount(0);
      await expect(menuButton(page, "Stan")).toBeVisible();
    } finally {
      await rita.close();
      await stan.close();
    }
  });
});
