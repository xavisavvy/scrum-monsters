import { expect, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import type { AvatarClass } from "../../shared/gameEvents";
import type { ThrowableId } from "../../shared/throwableTypes";
import { confirmAvatar } from "./lobby-flow";
import { openLobbyTab } from "./phone";
import { seedName, seedTutorialSeen } from "./solo-battle";

export type BotTeam = "developers" | "qa" | "spectators";
export type BotVote = number | "?" | "break";

export interface BotSpec {
  name: string;
  team: BotTeam;
  /** Defaults to warrior. */
  avatarClass?: AvatarClass;
}

/** A socket.io-client voter that joins the lobby like a real player. */
export interface Bot {
  name: string;
  team: BotTeam;
  /** The id the server gave this bot, as seats and throws use it. */
  playerId: string;
  throwAt(targetId: string, throwableId: ThrowableId): void;
  setAllowThrows(value: boolean): void;
  vote(score: BotVote): void;
  revote(score: BotVote): void;
  disconnect(): void;
}

/**
 * Waits until no toast is up. One under the pointer never times out, and one that
 * slides past a pointer at rest can keep thinking it is there, so the pointer is
 * parked halfway down the left edge (toasts sit at the top or the bottom) and
 * moved a little between looks.
 */
export async function toastsGone(page: Page): Promise<void> {
  const y = Math.round(page.viewportSize()!.height / 2);
  let x = 1;
  await expect(async () => {
    x = 3 - x;
    await page.mouse.move(x, y);
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
  }).toPass({ timeout: 20000, intervals: [250] });
}

/**
 * Create a lobby in the browser, confirm the host's avatar, switch it to
 * Simple, pick Developers and add tickets. Does NOT start the round.
 */
export async function startSimpleTable(
  page: Page,
  opts: { hostName: string; lobbyName: string; tickets?: string[] },
): Promise<{ lobbyId: string }> {
  const tickets = opts.tickets ?? ["SIMPLE-1"];
  await seedTutorialSeen(page);
  await seedName(page, opts.hostName);
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill(opts.hostName);
  await page.locator('input[name="lobbyName"]').fill(opts.lobbyName);
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });
  const lobbyId = /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];

  await confirmAvatar(page);

  await openLobbyTab(page, "Party");
  const developersTeam = page.getByRole("button", { name: /^Developers/ });
  await expect(developersTeam).toBeVisible({ timeout: 15000 });
  await developersTeam.click();

  // Switch to Simple with the header Battle | Simple toggle.
  const simple = page.getByRole("radio", { name: /simple/i }).first();
  await simple.click();
  await expect(simple).toBeChecked({ timeout: 10000 });
  // Toasts can sit over the tickets panel's Add button.
  await toastsGone(page);

  await openLobbyTab(page, "Tickets");
  const ticketInput = page.getByPlaceholder(/add tickets/i).or(page.getByLabel(/add tickets/i)).first();
  await expect(ticketInput).toBeVisible();
  for (const ticket of tickets) {
    await ticketInput.fill(ticket);
    await page.getByRole("button", { name: /^Add$/ }).click();
  }
  return { lobbyId };
}

/** Open Lobby Settings, run `fn`, close the dialog. */
export async function withSettings(
  page: Page,
  fn: () => Promise<void>,
): Promise<void> {
  await page.getByRole("button", { name: /Lobby Settings/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await fn();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

function connectBot(baseURL: string, lobbyId: string, spec: BotSpec): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const socket: Socket = io(baseURL, {
      transports: ["websocket"],
      forceNew: true,
      reconnection: false,
    });
    const fail = (msg: string) => {
      socket.disconnect();
      reject(new Error(`bot ${spec.name}: ${msg}`));
    };
    const timer = setTimeout(() => fail("timed out joining"), 15000);
    socket.on("connect_error", (e) => fail(`connect_error ${e.message}`));
    socket.on("game_error", (e: unknown) => fail(`game_error ${JSON.stringify(e)}`));
    let botId = "";
    const done = () => {
      clearTimeout(timer);
      socket.off("game_error");
      socket.off("session:team_changed", onTeam);
      resolve({
        name: spec.name,
        team: spec.team,
        playerId: botId,
        throwAt: (targetId, throwableId) => socket.emit("throw_item", { targetId, throwableId }),
        setAllowThrows: (allowThrows) => socket.emit("set_throw_preference", { allowThrows }),
        vote: (score) => socket.emit("submit_score", { score }),
        revote: (score) => socket.emit("update_discussion_vote", { score }),
        disconnect: () => socket.disconnect(),
      });
    };
    // WR-07: resolve on the server's own confirmation, not a timing guess.
    const onTeam = (e: { playerId?: string; newTeam?: string }) => {
      if (botId && e.playerId === botId && e.newTeam === spec.team) done();
    };
    socket.on("session:team_changed", onTeam);
    socket.on("lobby_joined", (payload: { player?: { id?: string } }) => {
      botId = payload?.player?.id ?? "";
      socket.emit("select_avatar", { avatarClass: spec.avatarClass ?? "warrior" });
      socket.emit("change_own_team", { team: spec.team });
      // New players join as developers: no team_changed is emitted for that.
      if (spec.team === "developers") done();
    });
    socket.on("connect", () => {
      socket.emit("join_lobby", { lobbyId, playerName: spec.name });
    });
  });
}

/** Join bots one after another so seat assignment is deterministic. */
export async function addBots(
  baseURL: string,
  lobbyId: string,
  specs: BotSpec[],
): Promise<Bot[]> {
  const bots: Bot[] = [];
  try {
    for (const spec of specs) bots.push(await connectBot(baseURL, lobbyId, spec));
  } catch (e) {
    bots.forEach((b) => b.disconnect());
    throw e;
  }
  return bots;
}

/** Each voting bot casts the matching score (voters only, in order). */
export function botsVote(bots: Bot[], scores: BotVote | BotVote[]): void {
  const voters = bots.filter((b) => b.team !== "spectators");
  voters.forEach((b, i) =>
    b.vote(Array.isArray(scores) ? scores[i % scores.length] : scores),
  );
}

/** Click the lobby start button. */
export async function startRound(page: Page): Promise<void> {
  await page.getByRole("button", { name: /Start Estimating!/ }).click();
  await expect(page.getByTestId("simple-screen")).toBeVisible({ timeout: 20000 });
}

export function disconnectAll(bots: Bot[]): void {
  bots.forEach((b) => b.disconnect());
  bots.length = 0;
}

/**
 * Bots for `voters - 1` voting seats (host takes one) plus one spectator.
 * Teams alternate, or `teams` gives the exact number of each, the host counted
 * as one Developer; then Developers join first, so every seat is known.
 */
export function botSpecs(
  voters: number,
  withSpectator = true,
  longNames = false,
  teams?: { developers: number; qa: number },
): BotSpec[] {
  if (teams && teams.developers + teams.qa !== voters) {
    throw new Error(`${teams.developers} and ${teams.qa} are not ${voters} voters`);
  }
  const specs: BotSpec[] = [];
  for (let i = 0; i < voters - 1; i++) {
    const isQa = teams ? i >= teams.developers - 1 : i % 2 === 0;
    specs.push({ name: longNames ? `Bot${i + 1} Longname Here` : `Bot${i + 1}`, team: isQa ? "qa" : "developers" });
  }
  if (withSpectator) specs.push({ name: "Watcher", team: "spectators" });
  return specs;
}

/** CI machines are slow. */
const SLOW = { timeout: 15000 };

/** Whether the page shows the phone's Simple screen rather than the desktop one. */
export async function isPhoneTable(page: Page): Promise<boolean> {
  const screen = page.getByTestId("simple-screen");
  await expect(screen).toBeVisible(SLOW);
  return (await screen.getAttribute("data-phone-shell")) !== null;
}

/**
 * Waits until taps count again. After a button that goes away, ignoreTapsBriefly
 * (client/src/lib/utils/ignoreTaps.ts) swallows every tap for 500 ms, and a click
 * in that time does nothing and reports no error. A click on the page itself,
 * which nothing listens to, shows whether it still does.
 */
export async function tapsCount(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          document.documentElement.dispatchEvent(new MouseEvent("click", { detail: 1, cancelable: true })),
        ),
      SLOW,
    )
    .toBe(true);
}

/**
 * Picks a card and casts it, on desktop or phone, before or after the reveal, and
 * returns once the vote shows as cast and taps count again. On a phone the cards
 * must be on screen: tap `voted-line` or `change-vote` first to change a vote.
 */
export async function castVote(page: Page, option = "5"): Promise<void> {
  const phone = await isPhoneTable(page);
  const hand = page.getByRole("group", { name: "Your cards" });
  const card = hand.locator(`[data-option="${option}"]`);
  await tapsCount(page);
  await card.click(SLOW);
  await expect(card).toHaveAttribute("aria-pressed", "true", SLOW);
  // On desktop a toast can lie over the button.
  if (!phone) await toastsGone(page);
  await page.getByRole("button", { name: /^(cast|change) vote$/i }).click(SLOW);
  if (phone) {
    await expect(hand).toHaveCount(0, SLOW);
    // Your own seat follows the server, and always shows.
    await expect(page.locator('[data-testid="phone-seat"][aria-label*="your seat"]')).toHaveAttribute(
      "aria-label",
      /has voted|voted \S|needs a break/,
      SLOW,
    );
  } else {
    await expect(card).toHaveAttribute("data-voted", "true", SLOW);
  }
  await tapsCount(page);
}

/**
 * Reveal Cards, on desktop or phone, by a host or co-host. Returns when no card is
 * face down and taps count again. With motion on, the cards still turn for a moment.
 */
export async function revealCards(page: Page): Promise<void> {
  const phone = await isPhoneTable(page);
  await tapsCount(page);
  const button = page.getByRole("button", { name: /^reveal cards$/i });
  await expect(button).toBeEnabled(SLOW);
  // On desktop it pulses, so it never counts as "stable".
  await button.click({ force: !phone, ...SLOW });
  const done = phone
    ? page.locator('[data-testid="simple-screen"][data-state="discussion"]')
    : page.getByRole("button", { name: "Advance Now" });
  await expect(done).toBeVisible(SLOW);
  await expect(page.locator('[data-testid="simple-screen"] [data-flips][data-state="hidden"]')).toHaveCount(0, SLOW);
  await tapsCount(page);
}
