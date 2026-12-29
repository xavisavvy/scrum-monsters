import { expect, test, type Browser, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { checkLayout, PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone, type PhonePage } from "../helpers/phone";
import { startRound, startSimpleTable } from "../helpers/simple-table";
import { voteAndAdvance } from "../helpers/solo-battle";
import { isGameSocket } from "../helpers/game-socket";

/**
 * The three end screens on a phone, as the host and as a player without rights
 * (Phase 66, D-20). Local only: scripts/e2e/phone-wide.mjs end-screens.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

const BASE = process.env.BASE_URL || "http://localhost:5000";
/** The four phone sizes and the sideways one with the browser bars showing. */
const SIZES: PhoneSize[] = [...PHONE_SIZES, SHORT_SIZES.find((s) => s.name === "667x325")!];
/** Where the host and the player set the game up. */
const SETUP = PHONE_SIZES.find((s) => s.name === "390x844")!;
const LONG_TITLE = `LONG-1 ${"refactor the estimation pipeline ".repeat(7)}`.slice(0, 200);

interface Phone extends PhonePage {
  /** Makes the page receive a server error, which shows as a toast. */
  toast: (message: string) => void;
}

async function openPhone(browser: Browser, name: string): Promise<Phone> {
  const phone = await openPhonePage(browser, SETUP, { name });
  await phone.context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let send: (frame: string) => void = () => {};
  await phone.page.routeWebSocket(isGameSocket, (ws) => {
    ws.connectToServer();
    send = (frame) => ws.send(frame);
  });
  return { ...phone, toast: (message) => send(`42["game_error",${JSON.stringify({ message })}]`) };
}

/** A host phone at avatar selection in a new lobby. */
async function createLobby(page: Page): Promise<string> {
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill("Host");
  await page.locator('input[name="lobbyName"]').fill("Phone results");
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 20000 });
  return /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];
}

async function joinTeam(page: Page, team: RegExp): Promise<void> {
  await openLobbyTab(page, "Party");
  const button = page.getByRole("button", { name: team });
  await button.click({ timeout: 20000 });
}

/** A second phone that joins as a spectator: no rights, and nothing to vote. */
async function joinPlayer(browser: Browser, lobbyId: string): Promise<Phone> {
  const player = await openPhone(browser, "Player");
  await player.page.goto(`/join/${lobbyId}`);
  await confirmAvatar(player.page);
  await joinTeam(player.page, /^Spectators/);
  await expect(player.page.getByRole("button", { name: /^Spectators/ })).toContainText("1 player");
  return player;
}

async function addTickets(page: Page, tickets: string[]): Promise<void> {
  await openLobbyTab(page, "Tickets");
  const input = page.getByPlaceholder(/add tickets/i).or(page.getByLabel(/add tickets/i)).first();
  for (const ticket of tickets) {
    await input.fill(ticket);
    await page.getByRole("button", { name: /^Add$/ }).click();
    await expect(page.getByText(ticket).first()).toBeAttached();
  }
}

const bar = (page: Page) => page.getByRole("navigation", { name: "Actions" });
const scroller = (page: Page) => page.getByTestId("end-screen-scroll");

/** resizePhone, then the resize a real phone sends once its safe areas have changed. */
async function turnPhone(page: Page, size: PhoneSize): Promise<void> {
  await resizePhone(page, size);
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
}

/** Every size, at the top of the page and scrolled to its end. */
async function measure(page: Page, state: string): Promise<void> {
  const problems: string[] = [];
  // A toast slides over things on its way in and out; where one rests is checked apart.
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30000 });
  for (const size of SIZES) {
    await turnPhone(page, size);
    const label = `${state} ${size.name}`;
    // One button, in a 60px bar above the bottom inset.
    await expect(bar(page)).toBeVisible();
    const inset = size.notch === "upright" ? 34 : size.notch === "sideways" ? 21 : 0;
    expect((await bar(page).boundingBox())!.height, `${label}: bar height`).toBe(60 + inset);
    expect(await bar(page).getByRole("button").count(), `${label}: bar buttons`).toBeLessThanOrEqual(1);

    await scroller(page).evaluate((el) => (el.scrollTop = 0));
    if (process.env.E2E_SHOT_DIR) {
      await page.screenshot({ path: `${process.env.E2E_SHOT_DIR}/${label}.png`.replaceAll(",", "") });
    }
    problems.push(...(await checkLayout(page, { state: `${label} top` })));
    await scroller(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
    problems.push(...(await checkLayout(page, { state: `${label} end` })));
    const last = await page.getByTestId("end-screen-content").evaluate((el) => {
      const shown = [...el.children].filter((child) => child.getBoundingClientRect().height > 0);
      return shown[shown.length - 1].getBoundingClientRect().bottom;
    });
    expect(last, `${label}: the last result ends above the bar`).toBeLessThanOrEqual(
      (await bar(page).boundingBox())!.y,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${label}: no sideways scroll`,
    ).toBe(true);
    await scroller(page).evaluate((el) => (el.scrollTop = 0));
  }
  expect.soft(problems, state).toEqual([]);
}

/** A toast must start below the menu button, at an upright and a sideways size. */
async function toastsClearTheMenu(phone: Phone): Promise<void> {
  const { page } = phone;
  for (const size of [PHONE_SIZES[2], PHONE_SIZES[3]]) {
    await turnPhone(page, size);
    const message = `Test message ${size.name}`;
    phone.toast(message);
    const toast = page.locator("[data-sonner-toast]", { hasText: message });
    await expect(toast).toBeVisible();
    const menu = (await page.getByRole("button", { name: "Menu" }).boundingBox())!;
    await expect
      .poll(async () => (await toast.boundingBox())!.y, { message: `${size.name}: toast below the menu button` })
      .toBeGreaterThanOrEqual(menu.y + menu.height);
  }
}

/** Opens the menu, checks its rows and closes it again. */
async function checkMenu(page: Page, state: string, redRow: string | null): Promise<void> {
  const menuButton = page.getByRole("button", { name: "Menu" });
  for (const size of [PHONE_SIZES[0], SIZES[4]]) {
    await resizePhone(page, size);
    await menuButton.click();
    const menu = page.getByRole("dialog");
    await expect(menu.getByRole("button", { name: /^Sound (on|off)$/ })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Settings" })).toBeVisible();
    await expect(menu.getByRole("button", { name: /^(Abandon Quest|End Session)$/ })).toHaveCount(redRow ? 1 : 0);
    expect.soft(await checkLayout(page, { state: `${state} menu ${size.name}` })).toEqual([]);
    if (redRow) {
      await menu.getByRole("button", { name: redRow }).click();
      const confirm = page.getByRole("alertdialog");
      await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
      expect.soft(await checkLayout(page, { state: `${state} confirm ${size.name}` })).toEqual([]);
      await confirm.getByRole("button", { name: "Cancel" }).click();
      await expect(confirm).toBeHidden();
    } else {
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
    }
    await expect(menuButton).toBeFocused();
  }
}

/** Abandon Quest, or End Session, confirmed: the host is back in the lobby. */
async function abandon(page: Page, row: string): Promise<void> {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("dialog").getByRole("button", { name: row }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: row }).click();
  await expect(page.getByTestId("ticket-complete-screen")).toBeHidden({ timeout: 20000 });
}

async function copies(page: Page, name: RegExp): Promise<void> {
  const button = page.getByRole("button", { name });
  await expect(bar(page).getByRole("button", { name })).toHaveCount(0);
  await button.click();
  await expect(page.getByText("✅ Copied!")).toBeVisible();
}

test("battle: ticket complete and victory", async ({ browser }) => {
  test.setTimeout(600_000);
  const host = await openPhone(browser, "Host");
  let player: Phone | undefined;
  try {
    const { page } = host;
    const lobbyId = await createLobby(page);
    await confirmAvatar(page);
    await joinTeam(page, /^Developers/);
    player = await joinPlayer(browser, lobbyId);
    const tickets = [LONG_TITLE, "TEST-2", "TEST-3", "TEST-4", "TEST-5", "TEST-6"];
    await addTickets(page, tickets);
    await page.getByRole("button", { name: /begin battle/i }).click();
    await voteAndAdvance(page);

    await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20000 });
    await expect(player.page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20000 });
    await expect(bar(page).getByRole("button", { name: "Next Ticket" })).toBeVisible();
    await expect(bar(player.page)).toHaveText("Waiting for host...");
    await expect(player.page.getByRole("button", { name: /Copy Results/ })).toHaveCount(0);
    await measure(page, "ticket complete host");
    await measure(player.page, "ticket complete player");
    await copies(page, /Copy Results/);
    await checkMenu(page, "ticket complete host", "Abandon Quest");
    await checkMenu(player.page, "ticket complete player", null);
    await toastsClearTheMenu(host);
    await resizePhone(page, SETUP);

    for (let i = 1; i < tickets.length; i++) {
      await bar(page).getByRole("button", { name: "Next Ticket" }).click();
      await voteAndAdvance(page);
      if (i < tickets.length - 1) {
        await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20000 });
      }
    }

    await expect(page.getByTestId("victory-screen")).toBeVisible({ timeout: 20000 });
    await expect(player.page.getByTestId("victory-screen")).toBeVisible({ timeout: 20000 });
    await expect(bar(page).getByRole("button", { name: "Back to Lobby" })).toBeVisible();
    await expect(bar(player.page).getByRole("button", { name: "Leave Game" })).toBeVisible();
    await expect(player.page.getByRole("button", { name: /Copy All Results/ })).toHaveCount(0);
    await measure(page, "victory host");
    await measure(player.page, "victory player");
    await copies(page, /Copy All Results/);
    await page.getByRole("button", { name: `Show all ${tickets.length} tickets` }).click();
    await expect(page.getByTestId("ticket-result-row")).toHaveCount(tickets.length);
    await page.waitForTimeout(400);
    await measure(page, "victory host, all tickets");
    await checkMenu(page, "victory host", null);

    await resizePhone(page, SETUP);
    await bar(page).getByRole("button", { name: "Back to Lobby" }).click();
    await expect(page.getByTestId("victory-screen")).toBeHidden({ timeout: 20000 });
  } finally {
    await player?.close();
    await host.close();
  }
});

test("battle: abandoning from the menu", async ({ browser }) => {
  test.setTimeout(240_000);
  const host = await openPhone(browser, "Host");
  try {
    const { page, sent } = host;
    await createLobby(page);
    await confirmAvatar(page);
    await joinTeam(page, /^Developers/);
    await addTickets(page, ["TEST-1", "TEST-2"]);
    await page.getByRole("button", { name: /begin battle/i }).click();
    await voteAndAdvance(page);
    await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20000 });
    await checkMenu(page, "abandon", "Abandon Quest");
    expect(sent).not.toContain("abandon_quest");
    await abandon(page, "Abandon Quest");
  } finally {
    await host.close();
  }
});

/** A voter that reports its own boss damage, so the party can be wiped (see desktop-reference.spec.ts). */
function joinVictim(lobbyId: string): Promise<{ down: () => void; socket: Socket }> {
  return new Promise((resolve, reject) => {
    const socket: Socket = io(BASE, { transports: ["websocket"], forceNew: true, reconnection: false });
    const timer = setTimeout(() => reject(new Error("the voter could not join")), 30_000);
    socket.on("connect", () => socket.emit("join_lobby", { lobbyId, playerName: "Victim" }));
    socket.on("lobby_joined", (payload: { player: { id: string } }) => {
      clearTimeout(timer);
      socket.emit("select_avatar", { avatarClass: "warrior" });
      resolve({
        socket,
        down: () => socket.emit("boss_damage_player", { playerId: payload.player.id, damage: 1_000_000 }),
      });
    });
  });
}

// Simple has no health, so only Battle can end a session this way.
test("battle: session ended", async ({ browser }) => {
  test.setTimeout(400_000);
  const host = await openPhone(browser, "Host");
  let player: Phone | undefined;
  let victim: Awaited<ReturnType<typeof joinVictim>> | undefined;
  try {
    const { page } = host;
    const lobbyId = await createLobby(page);
    await confirmAvatar(page);
    await joinTeam(page, /^Spectators/);
    player = await openPhone(browser, "Player");
    await player.page.goto(`/join/${lobbyId}`);
    await confirmAvatar(player.page);
    await joinTeam(player.page, /^Spectators/);
    victim = await joinVictim(lobbyId);
    await expect(page.getByText("Victim").first()).toBeAttached({ timeout: 20000 });
    await addTickets(page, [LONG_TITLE, "TEST-2"]);
    await page.getByRole("button", { name: /begin battle/i }).click();

    // Hits are ignored while the boss is being introduced, so keep trying.
    await expect(async () => {
      victim!.down();
      await expect(page.getByTestId("game-over-screen")).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 90_000 });
    await expect(player.page.getByTestId("game-over-screen")).toBeVisible({ timeout: 20000 });
    await expect(bar(page).getByRole("button", { name: "Back to Lobby" })).toBeVisible();
    await expect(bar(player.page).getByRole("button", { name: "Leave Game" })).toBeVisible();
    // The bad news is on screen before any scrolling, sideways too.
    for (const size of SIZES) {
      await turnPhone(page, size);
      await scroller(page).evaluate((el) => (el.scrollTop = 0));
      const text = (await page.getByText("All Team Members Down!").boundingBox())!;
      expect(text.y + text.height, `lost battle ${size.name}`).toBeLessThanOrEqual((await bar(page).boundingBox())!.y);
    }
    await measure(page, "session ended host");
    await measure(player.page, "session ended player");
    await checkMenu(page, "session ended host", null);
    await toastsClearTheMenu(host);
  } finally {
    victim?.socket.disconnect();
    await player?.close();
    await host.close();
  }
});

/** The host, the only voter at the table, votes from the hand, reveals and moves on. */
async function finishSimpleTicket(page: Page): Promise<void> {
  await page.locator('.score-hand-card[data-option="5"]').click();
  await page.getByRole("button", { name: "Cast vote" }).click();
  await page.getByRole("button", { name: "Reveal cards" }).click();
  await page.getByRole("button", { name: "Advance Now" }).click({ timeout: 20000 });
}

test("simple: ticket complete and victory", async ({ browser }) => {
  test.setTimeout(600_000);
  const host = await openPhone(browser, "Host");
  let player: Phone | undefined;
  try {
    const { page } = host;
    const { lobbyId } = await startSimpleTable(page, {
      hostName: "Host",
      lobbyName: "Phone results",
      tickets: [LONG_TITLE, "TEST-2"],
    });
    player = await joinPlayer(browser, lobbyId);
    await startRound(page);
    await finishSimpleTicket(page);

    await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20000 });
    await expect(player.page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20000 });
    await expect(bar(player.page)).toHaveText("Waiting for host...");
    await measure(page, "simple ticket complete host");
    await measure(player.page, "simple ticket complete player");
    await copies(page, /Copy Results/);
    await checkMenu(page, "simple ticket complete host", "End Session");

    await resizePhone(page, SETUP);
    await bar(page).getByRole("button", { name: "Next Ticket" }).click();
    await finishSimpleTicket(page);

    await expect(page.getByTestId("victory-screen")).toBeVisible({ timeout: 20000 });
    await expect(player.page.getByTestId("victory-screen")).toBeVisible({ timeout: 20000 });
    await expect(bar(player.page).getByRole("button", { name: "Leave Game" })).toBeVisible();
    await measure(page, "simple victory host");
    await measure(player.page, "simple victory player");
    await copies(page, /Copy All Results/);
    await checkMenu(page, "simple victory host", null);
  } finally {
    await player?.close();
    await host.close();
  }
});
