import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { BOSS_VICTORY_LINES } from "../shared/bossCopy";
import { addBots, botsVote, disconnectAll, startRound, startSimpleTable, toastsGone, type Bot } from "./helpers/simple-table";
import { seedName, seedTutorialSeen } from "./helpers/solo-battle";

/**
 * The desktop screens at 1280x720, as measured boxes and computed styles
 * (Phase 66: desktop must not change). Local only, so every test skips itself
 * unless E2E_DESKTOP_REF is `capture` or `compare`. Run it with
 * scripts/e2e/desktop-check.mjs, which also forces the boss.
 */
/* global location, NodeFilter, getComputedStyle */
const MODE = process.env.E2E_DESKTOP_REF;
const REF_DIR = process.env.DESKTOP_REF_DIR ?? "";
const RUN_DIR = process.env.E2E_DESKTOP_RUN_DIR ?? "";
const BASE = process.env.BASE_URL || "http://localhost:5000";
/** Long, because several of these runs can share the machine with a cold dev server. */
const SLOW = 90_000;

test.skip(MODE !== "capture" && MODE !== "compare", "local only: run scripts/e2e/desktop-check.mjs");
test.skip(({ browserName }) => browserName !== "chromium", "measured in Chromium only");
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce", deviceScaleFactor: 1 });
test.describe.configure({ mode: "default", retries: 0 });

/**
 * What moves or is random by design, left out of the record and the pictures.
 * Keep each entry narrow: anything listed here can change without notice.
 */
const IGNORE = [
  "canvas", // the tavern's 3D scene redraws on its own clock
  "iframe", // the YouTube music player is a third party's page
  "video",
  "[data-sonner-toaster]", // toasts come and go with timers
  ".floating-damage", // hit numbers
  ".floating-xp",
  "[data-damaged]", // battle heroes: idle poses and positions sent by the server
  'div.left-0.bottom-0[style*="will-change"]', // lobby avatars: placed by a motion loop
  '[style*="moveClouds"]', // the lobby's drifting clouds
  "div.z-10.transition-all.duration-100", // a newcomer dropping through the lobby door, at a random spot, for 2 seconds
].join(", ");

/** The defeated boss says one of these, picked by the random ticket id, and they wrap differently. */
const VICTORY_LINES = Object.values(BOSS_VICTORY_LINES).flat() as string[];

interface Item {
  key: string;
  tag: string;
  /** Its classes, to help find it in the source. Never compared. */
  hint: string;
  text: string;
  box: [number, number, number, number];
  styles: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Reading the page

/** Settings every state is read with: High quality, Reduced animations, a 10 minute timer, no tutorial. */
async function seed(page: Page, name: string): Promise<void> {
  await seedTutorialSeen(page);
  await seedName(page, name);
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "scrum-monsters-quality-settings",
      JSON.stringify({ choice: "high", animationsOverride: "reduced" }),
    );
    window.localStorage.setItem(
      "scrum-monsters-lobby-settings",
      JSON.stringify({ timerSettings: { enabled: true, durationMinutes: 10 } }),
    );
    // Toasts would otherwise sit over buttons the walk has to click.
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "[data-sonner-toaster] { display: none !important; }";
      document.head.append(style);
    });
  });
}

/**
 * Freezes animations, swaps the values that differ between runs for fixed
 * tokens, and reads every element worth comparing. All in one pass, so a
 * ticking timer cannot slip in between.
 */
function read(page: Page): Promise<Item[]> {
  return page.evaluate(({ ignore, lines }) => {
    for (const animation of document.getAnimations()) {
      try {
        if (animation.effect?.getComputedTiming().iterations === Infinity) animation.cancel();
        else animation.finish();
      } catch {
        animation.cancel();
      }
    }
    if (!document.getElementById("desktop-ref-freeze")) {
      const style = document.createElement("style");
      style.id = "desktop-ref-freeze";
      style.textContent = "*, *::before, *::after { transition: none !important; caret-color: transparent !important; }";
      document.head.append(style);
    }

    // The lobby code and the server's port are new on every run.
    const code = /\/(?:game|join)\/([A-Z0-9]{6})/.exec(location.pathname)?.[1];
    const fix = (value: string) => {
      let out = value.split(location.origin).join("http://app").split(location.host).join("app");
      if (code) out = out.split(code).join("CODE00");
      for (const line of lines) out = out.split(line).join("The boss's last words.");
      return out;
    };
    const swap = (root: Node, change: (value: string) => string) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const next = change(node.nodeValue ?? "");
        if (next !== node.nodeValue) node.nodeValue = next;
      }
    };
    swap(document.body, fix);
    for (const el of document.querySelectorAll("input, textarea")) {
      const input = el as HTMLInputElement;
      if (fix(input.value) !== input.value) input.value = fix(input.value);
    }

    const all = [document.body, ...document.body.querySelectorAll("*")] as Element[];
    // Countdown digits (the voting timer), boss HP digits and vote speeds (real time taken).
    for (const el of all) {
      const content = el.textContent ?? "";
      if (content.length > 40) continue;
      if (/\b\d{1,2}:\d{2}\b/.test(content)) swap(el, (v) => v.replace(/\d/g, "0"));
      else if (/\d+\s*\/\s*\d+\s*HP\b/.test(content)) swap(el, (v) => v.replace(/\d+/g, "000"));
      else if (/^\d+\.\d+\s*s$/.test(content.trim())) swap(el, (v) => v.replace(/\d+\.\d+/g, "0.0"));
    }

    const clear = (color: string) => color === "transparent" || /(,\s*0\)|\/\s*0\))$/.test(color);
    const sides = ["Top", "Right", "Bottom", "Left"] as const;
    const roles: Record<string, string> = {
      BUTTON: "button", A: "link", INPUT: "input", TEXTAREA: "textbox", SELECT: "select", IMG: "img",
      H1: "heading", H2: "heading", H3: "heading", H4: "heading", H5: "heading", H6: "heading",
    };
    const ignored = (el: Element) => el.matches(ignore) || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName);
    const domPath = (el: Element) => {
      const parts: string[] = [];
      for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
        // Ignored siblings are not counted: a toast or a hit number must not shift the path.
        let n = 1;
        for (let s = node.previousElementSibling; s; s = s.previousElementSibling) {
          if (s.tagName === node.tagName && !ignored(s)) n++;
        }
        parts.unshift(`${node.tagName.toLowerCase()}:${n}`);
      }
      return parts.join(">") || "body";
    };
    const short = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 60);
    const round = (n: number) => Math.round(n * 10) / 10;

    const items: Item[] = [];
    const seen = new Map<string, number>();
    for (const el of all) {
      if (el.closest(ignore) || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue;
      // Inside an icon or the QR code only the outer svg counts.
      if (el.parentElement?.closest("svg")) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const css = getComputedStyle(el);
      const own = short(
        [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.nodeValue).join(" "),
      );
      const testId = el.getAttribute("data-testid");
      const explicit = el.getAttribute("role");
      const bordered = sides.some(
        (s) =>
          parseFloat(css[`border${s}Width`]) > 0 &&
          css[`border${s}Style`] !== "none" &&
          !clear(css[`border${s}Color`]),
      );
      const painted = !clear(css.backgroundColor) || css.backgroundImage !== "none" || css.boxShadow !== "none";
      const graphic = el.tagName === "IMG" || el.tagName.toLowerCase() === "svg";
      if (!own && !testId && !explicit && !bordered && !painted && !graphic && !roles[el.tagName]) continue;

      const role = explicit ?? roles[el.tagName];
      const named = ["button", "link", "heading", "tab", "radio"].includes(role ?? "");
      const name = fix(
        short(el.getAttribute("aria-label") || el.getAttribute("alt") || own || (named ? el.textContent ?? "" : "")),
      );
      let key = testId ? `[${testId}]` : role && name ? `${role} "${name}"` : `${domPath(el)}${own ? ` "${own}"` : ""}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      if (n > 1) key += ` #${n}`;

      const styles: Record<string, string> = {
        fontSize: css.fontSize,
        color: css.color,
        opacity: css.opacity,
        backgroundColor: css.backgroundColor,
        backgroundImage: fix(css.backgroundImage),
        borderRadius: css.borderRadius,
        boxShadow: css.boxShadow,
      };
      for (const s of sides) {
        styles[`border${s}`] = `${css[`border${s}Width`]} ${css[`border${s}Style`]} ${css[`border${s}Color`]}`;
      }
      items.push({
        key,
        tag: el.tagName.toLowerCase(),
        hint: (el.getAttribute("class") ?? "").slice(0, 80),
        text: own,
        box: [round(rect.x), round(rect.y), round(rect.width), round(rect.height)],
        styles,
      });
    }
    return items;
  }, { ignore: IGNORE, lines: VICTORY_LINES });
}

/** Reads until two passes in a row agree, so nothing is recorded half drawn. */
async function settled(page: Page): Promise<Item[]> {
  // Away from every control: a hover style would be recorded.
  await page.mouse.move(640, 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForFunction(() => [...document.images].every((img) => img.complete), undefined, { timeout: SLOW });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const deadline = Date.now() + 30_000;
  let previous = await read(page);
  for (;;) {
    await page.waitForTimeout(700);
    const next = await read(page);
    if (JSON.stringify(next) === JSON.stringify(previous)) return next;
    if (Date.now() > deadline) {
      throw new Error(`the screen never stopped changing:\n${differences(previous, next).join("\n")}`);
    }
    previous = next;
  }
}

// ---------------------------------------------------------------------------
// Comparing

const near = (a: Item, b: Item) => a.box.every((v, i) => Math.abs(v - b.box[i]) <= 1);
const same = (a: Item, b: Item) =>
  near(a, b) && a.tag === b.tag && a.text === b.text && JSON.stringify(a.styles) === JSON.stringify(b.styles);

const label = (item: Item) => (item.hint ? `${item.key} {${item.tag} class="${item.hint}"}` : item.key);

/**
 * Elements that look and sit the same are paired first, whatever their key, so a
 * new plain wrapper (which shifts DOM paths) is not a difference. The rest are
 * paired by key and reported.
 */
function differences(before: Item[], after: Item[]): string[] {
  const left = new Set(before);
  const right = new Set(after);
  const pair = (matches: (a: Item, b: Item) => boolean, report?: (a: Item, b: Item) => void) => {
    for (const a of [...left]) {
      const b = [...right].find((candidate) => matches(a, candidate));
      if (!b) continue;
      left.delete(a);
      right.delete(b);
      report?.(a, b);
    }
  };
  const lines: string[] = [];
  pair((a, b) => a.key === b.key && same(a, b));
  pair(same);
  pair(
    (a, b) => a.key === b.key,
    (a, b) => {
      const who = label(b);
      if (!near(a, b)) lines.push(`moved or resized: ${who}: [x,y,w,h] ${a.box} -> ${b.box}`);
      if (a.text !== b.text) lines.push(`text: ${who}: "${a.text}" -> "${b.text}"`);
      for (const [name, value] of Object.entries(a.styles)) {
        if (b.styles[name] !== value) lines.push(`${name}: ${who}: ${value} -> ${b.styles[name]}`);
      }
    },
  );
  for (const a of left) lines.push(`missing: ${label(a)} at ${a.box}`);
  for (const b of right) lines.push(`new: ${label(b)} at ${b.box}`);
  return lines;
}

/** Share of differing pixels and a picture of where, counted in a page canvas. For a person to look at. */
async function pixelDifference(page: Page, before: Buffer, after: Buffer) {
  const blank = await page.context().newPage();
  try {
    return await blank.evaluate(async ([a, b]) => {
      const load = async (data: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(img, 0, 0);
        return { canvas, context, pixels: context.getImageData(0, 0, img.width, img.height) };
      };
      const [one, two] = [await load(a), await load(b)];
      const out = one.pixels.data;
      const other = two.pixels.data;
      let changed = 0;
      for (let i = 0; i < out.length; i += 4) {
        const differs = [0, 1, 2].some((c) => Math.abs(out[i + c] - (other[i + c] ?? 0)) > 16);
        if (differs) changed++;
        const grey = (out[i] + out[i + 1] + out[i + 2]) / 9;
        out[i] = differs ? 255 : grey;
        out[i + 1] = differs ? 0 : grey;
        out[i + 2] = differs ? 0 : grey;
      }
      one.context.putImageData(one.pixels, 0, 0);
      return {
        percent: (100 * changed) / (out.length / 4),
        picture: one.canvas.toDataURL("image/png").split(",")[1],
      };
    }, [before.toString("base64"), after.toString("base64")]);
  } finally {
    await blank.close();
  }
}

/** Capture writes the state into the reference; compare only reads it and writes into the run folder. */
async function record(page: Page, state: string): Promise<void> {
  // Added after the reference was taken, on purpose: the ready count, the nudge
  // and the line that tells screen readers about a level-up.
  // Taken out of the page, so the rest is still compared in its old place.
  await page.addStyleTag({
    content: 'div:has(> [data-testid="ready-count"], > [data-testid="nudge-button"]:only-child), [data-testid="nudge-button"], [data-testid="level-up-shade"] + .sr-only { display: none !important; }',
  });
  const items = await settled(page);
  const picture = await page.screenshot({
    animations: "disabled",
    // Hidden rather than masked: the tavern canvas fills the lobby, and a mask over it would hide the whole screen.
    style: `:is(${IGNORE}) { visibility: hidden !important; }`,
  });
  if (MODE === "capture") {
    fs.writeFileSync(path.join(REF_DIR, `${state}.json`), JSON.stringify(items, null, 1));
    fs.writeFileSync(path.join(REF_DIR, `${state}.png`), picture);
    console.log(`${state}: ${items.length} elements captured`);
    return;
  }
  fs.writeFileSync(path.join(RUN_DIR, `${state}.json`), JSON.stringify(items, null, 1));
  fs.writeFileSync(path.join(RUN_DIR, `${state}.png`), picture);
  const before = JSON.parse(fs.readFileSync(path.join(REF_DIR, `${state}.json`), "utf8")) as Item[];
  const lines = differences(before, items);
  const pixels = await pixelDifference(page, fs.readFileSync(path.join(REF_DIR, `${state}.png`)), picture);
  if (pixels.percent > 0) {
    fs.writeFileSync(path.join(RUN_DIR, `${state}.diff.png`), Buffer.from(pixels.picture, "base64"));
  }
  if (lines.length) fs.writeFileSync(path.join(RUN_DIR, `${state}.txt`), lines.join("\n"));
  console.log(
    `${state}: ${items.length} elements, ${lines.length} differences, ${pixels.percent.toFixed(2)}% of pixels differ`,
  );
  // Soft, so that one changed screen does not hide the next.
  expect.soft(lines.join("\n"), `desktop differs on ${state}`).toBe("");
}

// ---------------------------------------------------------------------------
// Walking the screens

/** A host who has made a lobby and is at avatar selection. */
async function createLobby(page: Page): Promise<string> {
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill("Host");
  await page.locator('input[name="lobbyName"]').fill("Desktop check");
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: SLOW });
  await expect(page.getByRole("button", { name: /confirm avatar/i })).toBeVisible({ timeout: SLOW });
  return /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];
}

async function joinTeam(page: Page, team: RegExp): Promise<void> {
  await page.getByRole("button", { name: /confirm avatar/i }).click();
  await page.getByRole("button", { name: team }).click({ timeout: SLOW });
}

async function addTickets(page: Page, tickets: string[]): Promise<void> {
  const input = page.getByPlaceholder(/add tickets/i);
  for (const ticket of tickets) {
    await input.fill(ticket);
    await page.getByRole("button", { name: /^Add$/ }).click();
    await expect(page.getByText(ticket).first()).toBeVisible();
  }
}

/** The vote form is up and nothing covers it. */
async function voting(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: /submit your estimate/i })).toBeVisible({ timeout: SLOW });
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: SLOW });
}

async function vote(page: Page, value: string): Promise<void> {
  await page.getByRole("button", { name: value, exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^Submit Score: ${value}`) }).click();
}

const advanceButton = (page: Page) => page.getByRole("button", { name: "Advance Now (Host)" });

test("battle screens", async ({ page }) => {
  test.setTimeout(600_000);
  let bots: Bot[] = [];
  try {
    await seed(page, "Host");
    const lobbyId = await createLobby(page);
    await record(page, "avatar");

    await joinTeam(page, /^Developers/);
    await addTickets(page, ["REF-1", "REF-2"]);
    bots = await addBots(BASE, lobbyId, [{ name: "QaBot", team: "qa" }]);
    await expect(page.getByText("QaBot").first()).toBeVisible();
    await record(page, "lobby-host");

    await page.getByRole("button", { name: /begin battle/i }).click();
    await voting(page);
    await record(page, "battle-voting");

    await vote(page, "5");
    await expect(page.getByRole("button", { name: /^Submit Score/ })).toHaveCount(0);
    await record(page, "battle-voted");

    botsVote(bots, 8);
    await expect(advanceButton(page)).toBeVisible({ timeout: SLOW });
    // Both teams agreed among themselves, so the 10 second team attack plays over
    // the discussion. Its digits and callout are timed, so wait for both to end.
    await expect(page.getByText("LIMIT BREAK")).toBeVisible({ timeout: SLOW });
    await expect(page.getByText("LIMIT BREAK")).toBeHidden({ timeout: SLOW });
    await expect(page.getByText(/Consensus Ultimate/)).toBeHidden({ timeout: SLOW });
    await record(page, "discussion");

    await advanceButton(page).click();
    await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: SLOW });
    await record(page, "ticket-complete");

    await page.getByRole("button", { name: "Next Ticket" }).click();
    await voting(page);
    await vote(page, "5");
    botsVote(bots, 5);
    await advanceButton(page).click({ timeout: SLOW });
    await expect(page.getByTestId("victory-screen")).toBeVisible({ timeout: SLOW });
    await record(page, "victory");
  } finally {
    disconnectAll(bots);
  }
});

/**
 * A voter that reports its own boss damage, which the server accepts from any
 * player about themselves. With the host watching as a spectator, downing this
 * one voter wipes the party: a real game over, with nothing injected.
 */
function joinVictim(lobbyId: string): Promise<{ down: () => void; socket: Socket }> {
  return new Promise((resolve, reject) => {
    const socket: Socket = io(BASE, { transports: ["websocket"], forceNew: true, reconnection: false });
    const timer = setTimeout(() => reject(new Error("the second voter could not join")), 30_000);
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

test("game over", async ({ page }) => {
  test.setTimeout(400_000);
  let victim: Awaited<ReturnType<typeof joinVictim>> | undefined;
  try {
    await seed(page, "Host");
    const lobbyId = await createLobby(page);
    await joinTeam(page, /^Spectators/);
    await addTickets(page, ["REF-1", "REF-2"]);
    victim = await joinVictim(lobbyId);
    await expect(page.getByText("Victim").first()).toBeVisible();
    await page.getByRole("button", { name: /begin battle/i }).click();

    // Hits are ignored while the boss is being introduced, so keep trying.
    const over = page.getByTestId("game-over-screen");
    await expect(async () => {
      victim!.down();
      await expect(over).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: SLOW });
    await record(page, "game-over");
  } finally {
    victim?.socket.disconnect();
  }
});

test("simple voting", async ({ page }) => {
  test.setTimeout(400_000);
  let bots: Bot[] = [];
  try {
    await seed(page, "Host");
    const { lobbyId } = await startSimpleTable(page, {
      hostName: "Host",
      lobbyName: "Desktop check",
      tickets: ["REF-1"],
    });
    bots = await addBots(BASE, lobbyId, [{ name: "QaBot", team: "qa" }]);
    await startRound(page);
    await expect(page.locator(".score-hand-card").first()).toBeVisible({ timeout: SLOW });
    await record(page, "simple-voting");
  } finally {
    disconnectAll(bots);
  }
});

/** The other Simple states: a table with every kind of seat, a popover, and both kinds of discussion. */
test("simple voted, popover and discussion", async ({ page }) => {
  test.setTimeout(400_000);
  let bots: Bot[] = [];
  // Boxes are measured from the window, and clicks scroll the page: always start from the top.
  // record() parks the pointer itself, away from cards and seats.
  const calm = async () => {
    await toastsGone(page);
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: SLOW });
    await page.evaluate(() => window.scrollTo(0, 0));
  };
  try {
    await seed(page, "Host");
    const { lobbyId } = await startSimpleTable(page, {
      hostName: "Host",
      lobbyName: "Desktop check",
      tickets: ["REF-1"],
    });
    bots = await addBots(BASE, lobbyId, [
      { name: "DevBot", team: "developers" },
      { name: "QaBot", team: "qa" },
      { name: "Watcher", team: "spectators" },
    ]);
    const [dev, qa] = bots;
    const seat = (bot: Bot) => page.locator(`[data-player-id="${bot.playerId}"]`);
    const table = page.getByRole("group", { name: "Round table" });
    await startRound(page);
    await expect(page.locator(".score-hand-card").first()).toBeVisible({ timeout: SLOW });

    // The QA bot holds back, so no countdown or pulse runs.
    dev.vote(5);
    await expect(seat(dev).locator('[data-state="hidden"]')).toBeVisible({ timeout: SLOW });
    await page.locator('.score-hand-card[data-option="5"]').click();
    await toastsGone(page);
    await page.getByRole("button", { name: "Cast vote" }).click();
    await expect(page.getByText("Pick a card to vote.")).toHaveCount(0);
    await expect(table.locator('[data-state="hidden"]')).toHaveCount(2, { timeout: SLOW });
    await calm();
    await record(page, "simple-voted");

    await seat(dev).getByTestId("seat-nameplate").click();
    const popover = page.getByRole("dialog", { name: "Throw at DevBot" });
    await expect(popover.getByRole("button", { name: /^Throw / })).toHaveCount(4, { timeout: SLOW });
    await record(page, "simple-popover");
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);

    qa.vote(8);
    await expect(table.locator('[data-state="hidden"]')).toHaveCount(3, { timeout: SLOW });
    // The button pulses, so it never counts as "stable".
    await page.getByRole("button", { name: "Reveal cards" }).click({ force: true });
    await expect(page.getByTestId("team-result-developers")).toBeVisible({ timeout: SLOW });
    await expect(page.getByTestId("team-result-qa")).toBeVisible({ timeout: SLOW });
    await expect(table.locator('[data-state="hidden"]')).toHaveCount(0, { timeout: SLOW });
    // Each team agrees on its own number: Advance Now is on and nothing is left to pick.
    await expect(page.getByRole("button", { name: "Advance Now" })).toBeEnabled();
    await calm();
    await record(page, "simple-discussion");

    dev.revote(8);
    await expect(page.getByLabel("Developers finalize value")).toBeVisible({ timeout: SLOW });
    await calm();
    await record(page, "simple-discussion-split");
  } finally {
    disconnectAll(bots);
  }
});
