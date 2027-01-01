/* global getComputedStyle, NodeFilter */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { BOSS_NAMES } from "../../shared/bossCopy";
import { ITEM_DEFINITIONS } from "../../shared/itemTypes";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { confirmAvatar, openCreateLobbyForm, openPlayScreen, submitCreateLobby } from "../helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone, type PhonePage } from "../helpers/phone";
import { beginBattle, dropRingShots, emitFrom, shoot } from "../helpers/phone-battle";
import { openSimpleGame, SIDEWAYS, UPRIGHT } from "../helpers/simple-measure";
import { seedName, seedTutorialSeen } from "../helpers/solo-battle";
import {
  addBots, botSpecs, disconnectAll, startRound, startSimpleTable, toastsGone, type Bot,
} from "../helpers/simple-table";

/**
 * The Artificer in a real browser (60-UI-SPEC checks 6, 8 and 9).
 * scripts/e2e/phone-wide.mjs artificer.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const SHORT = SHORT_SIZES.find((size) => size.name === "667x325")!;
const NARROW: PhoneSize = { name: "320x568", width: 320, height: 568, notch: "none" };
const TEAL = "rgb(45, 212, 191)";
const ITEM_NAMES = Object.values(ITEM_DEFINITIONS).map((item) => item.name).join("|");

const toasts = (page: Page) => page.locator("[data-sonner-toast]");
const ability = (page: Page, name: string) => page.locator(`[data-testid="action-button"][aria-label^="${name}"]`);
const locked = (page: Page) => page.locator('[data-testid="action-button"][aria-label*="Locked"]');

/** Check 9: every visible text inside these elements is 12px or more. */
async function expectReadable(page: Page, what: string, selectors: string[]): Promise<void> {
  const found = await page.evaluate((list) => {
    const small: string[] = [];
    const empty: string[] = [];
    for (const selector of list) {
      let texts = 0;
      for (const root of document.querySelectorAll(selector)) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const el = node.parentElement!;
          const box = el.getBoundingClientRect();
          if (!node.textContent!.trim() || el.closest(".sr-only") || box.width < 2 || box.height < 2) continue;
          texts++;
          const size = parseFloat(getComputedStyle(el).fontSize);
          if (size < 12) small.push(`${selector}: "${node.textContent!.trim()}" is ${size}px`);
        }
      }
      if (!texts) empty.push(selector);
    }
    return { small, empty };
  }, selectors);
  expect(found.empty, `check 9 ${what}: nothing to measure`).toEqual([]);
  expect(found.small, `check 9 ${what}`).toEqual([]);
}

/** Notes every sentence the item announcer takes on. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const said: string[] = [];
    Object.assign(window, { said });
    let last = "";
    new MutationObserver(() => {
      const now = document.querySelector('[data-testid="item-announcer"]')?.textContent ?? "";
      if (now !== last && now) said.push(now);
      last = now;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
const heard = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

/** Where the boss header and the buttons sit. */
const layout = (page: Page) =>
  page.evaluate(() =>
    ["boss-name", "boss-hp", "warning-line", "sprite-box", "action-button", "voted-line", "hero-line"].flatMap((id) =>
      [...document.querySelectorAll(`[data-testid="${id}"]`)].map((el) => {
        const r = el.getBoundingClientRect();
        return [id, ...[r.x, r.y, r.width, r.height].map(Math.round)].join(" ");
      }),
    ),
  );

/** Effects on the boss or on you, in the page only. */
const stage = (page: Page, on: "boss" | "me", types: string[]) =>
  page.evaluate(
    async ([where, list]) => {
      const path = "/src/lib/stores/useGameState.tsx";
      const { useGameState } = await import(/* @vite-ignore */ path);
      const { activeEffects, currentPlayer } = useGameState.getState();
      useGameState.setState({
        activeEffects: {
          ...activeEffects,
          [where === "boss" ? "boss" : currentPlayer.id]: list.map((effectType) => ({
            effectType, value: 25, durationMs: 8000, startedAt: Date.now(), expiresAt: Date.now() + 8000,
          })),
        },
      });
    },
    [on, types] as const,
  );

/** Downs you on the page only, as revive.spec.ts does. */
const stageDown = (page: Page, revivedBy?: string) =>
  page.evaluate(async (by) => {
    const path = "/src/lib/stores/useGameState.tsx";
    const { useGameState } = await import(/* @vite-ignore */ path);
    const { currentLobby, currentPlayer } = useGameState.getState();
    const own = currentLobby.playerCombatStates[currentPlayer.id];
    useGameState.setState({
      currentLobby: {
        ...currentLobby,
        playerCombatStates: {
          ...currentLobby.playerCombatStates,
          [currentPlayer.id]: { ...own, isDowned: true, hp: 0, revivedBy: by, reviveEndsAt: Date.now() + 600_000 },
        },
      },
    });
  }, revivedBy);

async function vote(page: Page): Promise<void> {
  await page.getByRole("button", { name: "5", exact: true }).click();
  await page.getByTestId("vote-submit").click();
}

test("checks 6 and 9: Exposed, Supply Drop, mastery after a reload, the banner and text sizes", async ({ browser }) => {
  test.setTimeout(240_000);
  const host = await openPhonePage(browser, UPRIGHT);
  const { page } = host;
  let ann: PhonePage | undefined;
  const desk = await browser.newContext({
    baseURL: process.env.BASE_URL, viewport: { width: 1280, height: 720 }, reducedMotion: "reduce",
  });
  const bo = await desk.newPage();
  try {
    await dropRingShots(page);
    await openPlayScreen(page);
    await openCreateLobbyForm(page);
    await submitCreateLobby(page, { lobbyName: "Artificer", playerName: "Host" });
    await page.getByRole("radio", { name: /^artificer/i }).click();
    await expectReadable(page, "avatar screen", ['[data-testid="avatar-details"]']);
    await shoot(page, "avatar-artificer-375x667");
    await confirmAvatar(page, "artificer");
    await openLobbyTab(page, "Party");
    await page.getByRole("button", { name: /^Developers/ }).click();
    const lobbyId = /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];

    ann = await openPhonePage(browser, UPRIGHT, { name: "Ann" });
    await ann.page.goto(`/join/${lobbyId}`);
    await confirmAvatar(ann.page);
    await seedTutorialSeen(bo);
    await seedName(bo, "Bo");
    await bo.goto(`/join/${lobbyId}`);
    await bo.getByRole("heading", { name: "Artificer", level: 4 }).click();
    await shoot(bo, "avatar-artificer-desktop-1280x720");
    await confirmAvatar(bo);
    await beginBattle(page, ["ART-1", "ART-2"]);
    await expect(page.getByRole("dialog", { name: BOSS_NAMES["bug-hydra"] })).toBeHidden({ timeout: 10_000 });
    await vote(page);
    await expect(ability(page, "Weak Point")).toBeVisible();

    // A guest's granted mastery and the abilities it opens survive a reload.
    await expect(locked(page)).toHaveCount(2);
    await emitFrom(page, "dev_grant_class_xp", { tier: "Master" });
    await expect(locked(page)).toHaveCount(0);
    await page.reload();
    await expect(ability(page, "Weak Point")).toBeVisible({ timeout: 20_000 });
    await expect(ability(page, "Supply Drop")).toBeVisible();
    await expect(locked(page), "mastery after a reload").toHaveCount(0);
    await toastsGone(page);

    // Check 6: the real Weak Point, cast after the reload.
    const warning = page.getByTestId("warning-line");
    const hp = page.getByTestId("boss-hp");
    const before = await layout(page);
    await ability(page, "Weak Point").tap();
    await expect(warning, "check 6: warning line").toHaveText(/^Exposed \ds$/);
    await expect(hp, "check 6: outline").toHaveCSS("outline-color", TEAL);
    await expect(hp).toHaveCSS("outline-style", "solid");
    expect(await layout(page), "check 6: Exposed moved something").toEqual(before);
    await expectReadable(page, "Exposed", ['[data-testid="warning-line"]', '[data-testid="ability-caption"]', '[data-testid="action-button"]']);
    await shoot(page, "exposed-375x667");

    for (const size of [UPRIGHT, SHORT, SIDEWAYS]) {
      const at = size.name;
      await resizePhone(page, size);
      await toastsGone(page);
      await stage(page, "boss", []);
      const still = await layout(page);
      await stage(page, "boss", ["exposed", "attack_slow"]);
      await expect(warning, `check 6 ${at}`).toHaveText(/^Exposed 8s \u00b7 Slowed 8s$/);
      const line = await warning.evaluate((el) => ({
        height: el.getBoundingClientRect().height, spare: el.clientWidth - el.scrollWidth,
      }));
      expect(line.height, `check 6 ${at}: one line`).toBeLessThanOrEqual(17);
      expect(line.spare, `check 6 ${at}: the line is cut off`).toBeGreaterThanOrEqual(0);
      await expect(hp).toHaveCSS("outline-color", TEAL);
      expect(await layout(page), `check 6 ${at}: both moved something`).toEqual(still);
      await shoot(page, `exposed-slowed-${at}`);
      await stage(page, "me", ["silenced"]);
      await expect(warning, `check 6 ${at}: silenced on top`).toHaveText(/^Silenced \d+s$/);
      await expect(hp, `check 6 ${at}: outline while silenced`).toHaveCSS("outline-color", TEAL);
      await expect(hp).toHaveCSS("outline-style", "solid");
      // The silence draws its own marks on the buttons; only their boxes are compared.
      expect(await layout(page), `check 6 ${at}: silence moved something`).toEqual(still);
      await shoot(page, `exposed-silenced-${at}`);
      await stage(page, "me", []);
      await stage(page, "boss", []);
    }

    // Supply Drop: the caster and both receivers read what they got.
    await resizePhone(page, UPRIGHT);
    await toastsGone(page);
    await toastsGone(ann.page);
    await toastsGone(bo);
    for (const each of [page, ann.page, bo]) await listen(each);
    await ability(page, "Supply Drop").tap();
    const names = "(Ann and Bo|Bo and Ann)";
    await expect(toasts(page)).toHaveText([new RegExp(`^Supply Drop: you got a (${ITEM_NAMES}), and ${names} got one each$`)]);
    await expect(toasts(ann.page)).toHaveText([new RegExp(`^Host gave you a (${ITEM_NAMES})$`)]);
    await expect(toasts(bo)).toHaveText([new RegExp(`^Host gave you a (${ITEM_NAMES})$`)]);
    await expectReadable(page, "caster's toast", ["[data-sonner-toast]"]);
    await expectReadable(ann.page, "receiver's toast", ["[data-sonner-toast]"]);
    await shoot(page, "supply-caster-375x667");
    await shoot(ann.page, "supply-receiver-phone-375x667");
    await shoot(bo, "supply-receiver-desktop-1280x720");
    // The toast says it, so the announcer stays quiet.
    for (const each of [page, ann.page, bo]) expect(await heard(each)).toEqual([]);

    // Check 9: what you just got, in the panel.
    await toastsGone(page);
    await page.locator('[data-testid="action-button"][aria-label^="Items"]').tap();
    await expect(page.getByRole("dialog", { name: "Items" }).locator(".items-row")).toHaveCount(1);
    await expectReadable(page, "items panel", [".items-panel"]);
    await page.keyboard.press("Escape");
    await page.getByTestId("voted-line").click();
    await expect(page.getByRole("dialog", { name: "Ticket details" })).toBeVisible();
    await expectReadable(page, "ticket details", [".pa-row"]);
    await page.keyboard.press("Escape");

    // Check 6: the downed banner at 320 wide, in both texts.
    await resizePhone(page, NARROW);
    for (const [revivedBy, text] of [
      [undefined, "Healers and Revive tokens can revive you."],
      ["someone", /^A healer can revive you: /],
    ] as const) {
      await stageDown(page, revivedBy);
      await expect(page.getByTestId("downed-cue")).toHaveText(text);
      const banner = (await page.getByTestId("downed-overlay").boundingBox())!;
      expect(banner.height, `check 6: banner height at 320 ${String(revivedBy)}`).toBeLessThanOrEqual(96);
      expect(banner.x).toBeGreaterThanOrEqual(0);
      expect(banner.x + banner.width).toBeLessThanOrEqual(NARROW.width);
      await expectReadable(page, "downed banner", ['[data-testid="downed-overlay"]']);
      await shoot(page, `downed-320-${revivedBy ? "revived-before" : "first"}`);
    }

    // A ticket closes: each player's drop is read out once, on phone and desktop.
    await page.reload();
    await expect(page.getByTestId("sprite-box")).toBeVisible({ timeout: 20_000 });
    await listen(page);
    await vote(ann.page);
    await bo.getByRole("button", { name: "5", exact: true }).click();
    await bo.getByRole("button", { name: /^Submit(?: Score)?: 5/ }).click();
    await page.getByRole("button", { name: "Advance Now" }).click();
    await expect(page.getByRole("button", { name: "Next Ticket" })).toBeVisible({ timeout: 60_000 });
    for (const each of [page, ann.page, bo]) {
      await expect.poll(() => heard(each), { timeout: 10_000 }).not.toEqual([]);
    }
    await page.waitForTimeout(4_000);
    for (const [who, each] of [["phone host", page], ["phone", ann.page], ["desktop", bo]] as const) {
      expect(await heard(each), `one announcement on ${who}`).toEqual([expect.stringMatching(new RegExp(`^You got a (${ITEM_NAMES})$`))]);
      await expect(each.getByTestId("item-announcer")).toHaveCount(1);
    }
  } finally {
    await ann?.close();
    await desk.close();
    await host.close();
  }
});

// ---------------------------------------------------------------------------
// Check 8: the claw on the Simple table

interface Frame {
  t: number;
  item: number | null;
  effect: boolean;
  mirrored: string | null;
  shape: string;
}

/** Writes down every frame of the next block on `target`, until the move is gone or `forMs` is up. */
const record = (page: Page, target: string, forMs: number) =>
  page.evaluate(
    ([id, limit]) =>
      new Promise<{ frames: Frame[]; strays: string[] }>((resolve) => {
        const frames: Frame[] = [];
        const strays = new Set<string>();
        let started = 0;
        const asked = performance.now();
        const look = () => {
          const now = performance.now();
          const move = document.querySelector('[data-testid="throw-move"]');
          if (move) {
            started ||= now;
            const box = move.closest('[data-testid="seat-avatar-box"]');
            if (!box || box.closest("[data-player-id]")?.getAttribute("data-player-id") !== id) strays.add("not in the target's avatar box");
            if (box && getComputedStyle(box).overflow !== "hidden") strays.add("the box does not clip");
            const parts = [...move.querySelectorAll<HTMLElement>("[data-part]")];
            for (const part of parts) {
              // Anything positioned from outside the box would escape its clip.
              if (getComputedStyle(part).position !== "absolute") strays.add(`${part.dataset.part} is not clipped`);
            }
            const top = box?.getBoundingClientRect().top ?? 0;
            const item = move.querySelector<HTMLElement>('[data-part="item"]');
            const shown = item && Number(getComputedStyle(item).opacity) > 0.05;
            frames.push({
              t: now - started,
              item: shown ? item.getBoundingClientRect().top - top : null,
              effect: !!move.querySelector('[data-part="effect"]'),
              mirrored: move.querySelector('[data-part="pose"]')?.getAttribute("data-mirrored") ?? null,
              shape: parts.map((part) => {
                const r = part.getBoundingClientRect();
                return `${part.dataset.part} ${Math.round(r.x)} ${Math.round(r.y)}`;
              }).join(";"),
            });
          }
          if ((started && !move) || (started && now - started > limit) || now - asked > 8000) {
            resolve({ frames, strays: [...strays] });
          } else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
    [target, forMs] as const,
  );

/** Low alone also asks for reduced motion, so its motion is asked for again. */
const setQuality = (page: Page, choice: "high" | "low") =>
  page.evaluate(async (level) => {
    const path = "/src/lib/settings/qualitySettings.ts";
    const { useQuality } = await import(/* @vite-ignore */ path);
    useQuality.getState().setChoice(level);
    if (level === "low") useQuality.getState().setAnimations("full");
  }, choice);

/**
 * For each side a target and a thrower well to that side of it. A phone table may
 * have only two columns, so the two blocks can be on different seats.
 */
async function sides(page: Page, ids: string[]) {
  const seats = [];
  for (const id of ids) {
    const box = await page.locator(`[data-player-id="${id}"]`).getByTestId("seat-avatar-box").boundingBox();
    if (box) seats.push({ id, x: box.x + box.width / 2, width: box.width });
  }
  seats.sort((a, b) => a.x - b.x);
  const [left, right] = [seats[0], seats.at(-1)!];
  expect(right.x - left.x, "seats on both sides").toBeGreaterThan(40);
  return [
    { side: "left", from: left, target: right },
    { side: "right", from: right, target: left },
  ] as const;
}

type Send = (data: object) => void;
type Motion = "full" | "reduced" | "low";

let throwNumber = 0;

/** One block from each side, checked in every frame. */
async function checkClaw(page: Page, send: Send, ids: string[], seat: string, motion: Motion): Promise<void> {
  for (const { side, from, target } of await sides(page, ids)) {
    const size = target.width;
    const at = `check 8 ${seat} (${Math.round(size)}px), ${motion}, thrower on the ${side}`;
    await expect(page.getByTestId("throw-move"), at).toHaveCount(0, { timeout: 8_000 });
    const watching = record(page, target.id, motion === "reduced" ? 700 : 2_000);
    send({
      throwId: `claw-${throwNumber++}`, fromId: from.id, targetId: target.id,
      throwableId: "pie", outcome: "blocked", blockerClass: "artificer",
    });
    await expect(page.getByTestId("throw-move"), at).toHaveAttribute("data-effect", "claw");
    if (motion !== "reduced") await page.waitForTimeout(150);
    await shoot(page, `claw-${seat}-${motion}-${side}`);
    const { frames, strays } = await watching;
    expect(strays, at).toEqual([]);
    expect(frames.length, `${at}: frames seen`).toBeGreaterThan(motion === "reduced" ? 3 : 10);
    expect(frames.every((f) => f.effect), `${at}: the claw is drawn`).toBe(true);
    // The art faces right, so it is mirrored for a thrower on the left.
    expect(new Set(frames.map((f) => f.mirrored)), `${at}: pose`).toEqual(new Set([String(side === "left")]));
    if (motion === "reduced") {
      expect(new Set(frames.map((f) => f.shape)).size, `${at}: one still frame`).toBe(1);
      expect(frames.every((f) => f.item === null), `${at}: no separate item`).toBe(true);
    } else {
      const seen = frames.filter((f) => f.item !== null);
      const held = seen.filter((f) => f.t < 300);
      expect(held.length, `${at}: the item was seen held`).toBeGreaterThan(0);
      expect(seen.at(-1)!.item!, `${at}: the item ends higher than it was held`).toBeLessThan(held[0].item! - 0.2 * size);
    }
  }
}

/** Both phone table shapes: a few players, and many. */
const TABLES = [
  { seat: "phone", developers: 4, qa: 4 },
  { seat: "phone-crowd", developers: 14, qa: 2 },
];

for (const motion of ["full", "reduced", "low"] as const) {
  const reducedMotion = motion === "reduced" ? "reduce" : "no-preference";
  const quality = motion === "low" ? "low" : "high";

  for (const table of TABLES) {
    test(`check 8: the claw on the ${table.seat} table, ${motion}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const game = await openSimpleGame(browser, { developers: table.developers, qa: table.qa, reducedMotion });
      try {
        await setQuality(game.page, quality);
        await toastsGone(game.page);
        const send: Send = (data) => game.wire.inject("simple:item_thrown", data);
        await checkClaw(game.page, send, game.voters.map((b) => b.playerId), table.seat, motion);
      } finally {
        await game.end();
      }
    });
  }

  test(`check 8: the claw on the desktop table, ${motion}`, async ({ browser }) => {
    test.setTimeout(150_000);
    await desktopTable(browser, reducedMotion, async (page, send, ids) => {
      await setQuality(page, quality);
      await checkClaw(page, send, ids, "desktop", motion);
    });
  });
}

async function desktopTable(
  browser: Browser,
  reducedMotion: "reduce" | "no-preference",
  run: (page: Page, send: Send, ids: string[]) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({
    baseURL: process.env.BASE_URL, viewport: { width: 1280, height: 800 }, reducedMotion,
  });
  const page = await context.newPage();
  let bots: Bot[] = [];
  try {
    let socket: { send(message: string): void } | undefined;
    await page.routeWebSocket((url) => url.pathname.startsWith("/socket.io/"), (route) => {
      const server = route.connectToServer();
      route.onMessage((message) => server.send(message));
      server.onMessage((message) => route.send(message));
      socket = route;
    });
    const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Claw" });
    bots = await addBots(process.env.BASE_URL!, lobbyId, botSpecs(8, false));
    await startRound(page);
    await toastsGone(page);
    await run(
      page,
      (data) => socket!.send(`42${JSON.stringify(["simple:item_thrown", data])}`),
      bots.map((b) => b.playerId),
    );
  } finally {
    disconnectAll(bots);
    await context.close();
  }
}
