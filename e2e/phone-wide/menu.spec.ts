/* global getComputedStyle */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openPhonePage, resizePhone } from "../helpers/phone";
import {
  beginBattle, checkAt, createPhoneLobby, dropRingShots, emitFrom, joinRaider, shoot, type Raider,
} from "../helpers/phone-battle";
import { isGameSocket } from "../helpers/game-socket";

/** The menu button, its dialogs, the bar, toasts and the badge (66-24). scripts/e2e/phone-wide.mjs menu. */
test.skip(!process.env.E2E_PHONE_WIDE);

/** The four phone sizes and the short sideways one. */
const SIZES: PhoneSize[] = [...PHONE_SIZES, SHORT_SIZES[1]];
const SHOTS = new Set(["375x667", "667x375"]);
const SAFE = {
  upright: { top: 47, right: 0, bottom: 34, left: 0 },
  sideways: { top: 0, right: 47, bottom: 21, left: 47 },
  none: { top: 0, right: 0, bottom: 0, left: 0 },
};

type State = "voting" | "voted" | "reveal" | "discussion";

const box = async (target: Locator) => (await target.boundingBox())!;
const centre = (b: { y: number; height: number }) => b.y + b.height / 2;
const meets = (a: Awaited<ReturnType<typeof box>>, b: Awaited<ReturnType<typeof box>>) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

async function noToasts(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });
}

/** One menu button, where the UI-SPEC "Menu button position" table puts it. */
async function expectMenuPlace(page: Page, size: PhoneSize, state: State): Promise<void> {
  const at = `${state} ${size.name}`;
  const sideways = size.width > size.height;
  const safe = SAFE[size.notch];
  await expect(async () => {
    const menu = page.getByTestId("menu-button");
    await expect(menu).toHaveCount(1);
    const m = await box(menu);
    const rightEdge = size.width - safe.right;
    if (!sideways) {
      // Right end of the boss name row.
      expect(rightEdge - (m.x + m.width), `${at}: from the right`).toBeCloseTo(8, 0);
      expect(m.y - safe.top, `${at}: from the top`).toBeCloseTo(4, 0);
    } else if (state === "voting") {
      // Right end of the ticket row.
      expect(Math.abs(centre(m) - centre(await box(page.getByTestId("ticket-row")))), `${at}: ticket row`)
        .toBeLessThanOrEqual(1);
      expect(rightEdge - (m.x + m.width), `${at}: from the right`).toBeCloseTo(8, 0);
    } else if (state === "discussion" && size.height < 364) {
      expect(Math.abs(centre(m) - centre(await box(page.getByTestId("boss-name")))), `${at}: boss name row`)
        .toBeLessThanOrEqual(2);
    } else if (state === "discussion") {
      expect(Math.abs(centre(m) - centre(await box(page.getByTestId("status-row")))), `${at}: status row`)
        .toBeLessThanOrEqual(1);
      expect(rightEdge - (m.x + m.width), `${at}: from the right`).toBeCloseTo(8, 0);
    } else {
      // Top of the right column, right aligned.
      expect(rightEdge - (m.x + m.width), `${at}: from the right`).toBeCloseTo(8, 0);
      expect(m.y - safe.top, `${at}: from the top`).toBeCloseTo(8, 0);
    }
  }).toPass({ timeout: 3_000 });
}

/**
 * A dialog or popover is inside the screen less the safe areas, and scrolls when
 * it is too long. A bottom sheet's box runs to the screen's edge and pads itself,
 * so at the bottom it is the controls that keep clear (checkLayout, and below).
 */
async function expectFits(panel: Locator, size: PhoneSize, what: string): Promise<void> {
  const safe = SAFE[size.notch];
  await expect(async () => {
    const b = await box(panel);
    expect(b.x, `${what}: left`).toBeGreaterThanOrEqual(safe.left - 0.5);
    expect(b.y, `${what}: top`).toBeGreaterThanOrEqual(safe.top - 0.5);
    expect(b.x + b.width, `${what}: right`).toBeLessThanOrEqual(size.width - safe.right + 0.5);
    expect(b.y + b.height, `${what}: bottom`).toBeLessThanOrEqual(size.height + 0.5);
    // Whatever holds more than it shows can be scrolled.
    const stuck = await panel.evaluate((root) =>
      [root, ...root.querySelectorAll("*")]
        .filter((el) => el.scrollHeight - el.clientHeight > 1 && el.clientHeight > 1)
        .filter((el) => getComputedStyle(el).overflowY === "hidden" && !el.closest(".sr-only"))
        .map((el) => el.className.toString()),
    );
    expect(stuck, `${what}: cut off without scrolling`).toEqual([]);
  }).toPass({ timeout: 3_000 });
}

/** Opens a row of the menu. */
async function fromMenu(page: Page, row: string): Promise<void> {
  await page.getByTestId("menu-button").tap();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: row }).tap();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
}

/** The menu, everything it opens and the bar's popover: each fits and closes. */
async function openEverything(page: Page, size: PhoneSize): Promise<string[]> {
  await resizePhone(page, size);
  await noToasts(page);
  const opened: string[] = [];
  const shot = async (name: string) => {
    if (SHOTS.has(size.name)) await shoot(page, `${name}-${size.name}`);
  };
  const dialog = async (what: string, locator: Locator) => {
    await expect(locator).toBeVisible();
    await expectFits(locator, size, `${what} ${size.name}`);
    await checkAt(page, size, what);
    await shot(what);
    await page.keyboard.press("Escape");
    await expect(locator).toBeHidden();
    opened.push(what);
  };

  await page.getByTestId("menu-button").tap();
  await dialog("menu", page.getByRole("dialog", { name: "Menu" }));

  await fromMenu(page, "Emote");
  await dialog("emote", page.getByRole("dialog", { name: /Say Something/ }));

  // Opened by the hidden trigger, sideways too.
  await fromMenu(page, "Settings");
  const settings = page.getByRole("dialog").filter({ hasText: /Animations|Quality/ });
  await expect(settings).toBeVisible();
  await expectFits(settings, size, `settings ${size.name}`);
  await shot("settings");
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();
  opened.push("settings");

  await page.getByTestId("menu-button").tap();
  const stats = page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Team Stats" });
  if (await stats.count()) {
    await stats.tap();
    await dialog("team-stats", page.getByRole("dialog").filter({ hasNotText: "Replay tutorial" }));
  } else {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  await page.getByRole("button", { name: /Show details/ }).tap();
  const details = page.getByRole("dialog", { name: "Your hero" });
  await expect(details).toBeVisible();
  await expectFits(details, size, `bar details ${size.name}`);
  await shot("bar-details");
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  opened.push("bar-details");
  return opened;
}

/** A toast keeps off the HP bar, the menu button and, sideways, the right column. */
async function expectToastClear(
  page: Page,
  toastNow: Toast,
  size: PhoneSize,
  column: string,
  message: string,
): Promise<void> {
  await resizePhone(page, size);
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await noToasts(page);
  toastNow("Something went wrong. Try again in a moment.");
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast, message).toBeVisible();
  // Sonner slides a toast into place.
  await expect(async () => {
    const t = await box(toast);
    for (const id of ["boss-hp", "menu-button"]) {
      expect(meets(t, await box(page.getByTestId(id))), `${message} ${size.name}: toast over ${id}`).toBe(false);
    }
    if (size.width > size.height) {
      const left = (await box(page.locator(column).first())).x;
      expect(t.x + t.width, `${message} ${size.name}: toast into the right column`).toBeLessThanOrEqual(left + 0.5);
    }
  }).toPass({ timeout: 3_000 });
  if (SHOTS.has(size.name)) await shoot(page, `toast-${message}-${size.name}`);
}

/**
 * Sets the connection state the badge reads, with the socket still up.
 * "disconnected" is what the server's shutdown warning sets.
 */
async function setConnection(page: Page, status: "connected" | "disconnected"): Promise<void> {
  await page.evaluate(async (next) => {
    const path = "/src/lib/stores/useWebSocket.tsx";
    const { useWebSocket } = await import(/* @vite-ignore */ path);
    const { reconnection } = useWebSocket.getState();
    useWebSocket.setState({ reconnection: { ...reconnection, status: next, attempt: 0 } });
  }, status);
}

type Toast = (message: string) => void;

/** Drops the boss's ring shots, and can hand the page a server error, which shows as a toast. */
async function toastSockets(page: Page): Promise<Toast> {
  let send: (frame: string) => void = () => {};
  await page.routeWebSocket(isGameSocket, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((message) => {
      if (!String(message).startsWith('42["boss_ring_attack"')) ws.send(message);
    });
    send = (frame) => ws.send(frame);
  });
  return (message) => send(`42["game_error",${JSON.stringify({ message })}]`);
}

test("the menu button, the dialogs, emotes, toasts and abandoning", async ({ browser }) => {
  test.setTimeout(200_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  const toastNow = await toastSockets(page);
  const emotes: string[] = [];
  page.on("websocket", (ws) =>
    ws.on("framesent", (f) => {
      if (String(f.payload).startsWith('42["battle_emote"')) emotes.push(String(f.payload));
    }),
  );
  let bot: Raider | undefined;
  try {
    const lobbyId = await createPhoneLobby(page);
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, ["MENU-1"]);
    await expect(page.getByTestId("vote-submit")).toBeVisible();

    for (const size of SIZES) {
      await resizePhone(page, size);
      await expectMenuPlace(page, size, "voting");
      expect(await openEverything(page, size)).toEqual(expect.arrayContaining(["menu", "emote", "settings", "bar-details"]));
    }

    await resizePhone(page, SIZES[0]);
    await fromMenu(page, "Emote");
    await page.getByLabel("Your Message:").fill("Onward");
    await page.getByRole("button", { name: "Say It!" }).tap();
    await expect(page.getByTestId("emote-bubble").filter({ hasText: "Onward" })).toBeVisible();
    expect(emotes, "battle_emote goes out").toHaveLength(1);

    for (const size of [SIZES[0], SIZES[1]]) await expectToastClear(page, toastNow, size, ".pb-panel", "voting");

    await resizePhone(page, SIZES[0]);
    await noToasts(page);
    await page.getByRole("button", { name: "5", exact: true }).tap();
    await page.getByTestId("vote-submit").tap();
    await expect(page.getByTestId("voted-line")).toContainText("waiting for 1");
    for (const size of SIZES) {
      await resizePhone(page, size);
      await noToasts(page);
      await expectMenuPlace(page, size, "voted");
      await checkAt(page, size, "voted");
    }
    for (const size of [SIZES[0], SIZES[1]]) await expectToastClear(page, toastNow, size, ".pb-actions", "voted");

    // Abandon needs the confirm. Set aside first: reveal is over in a moment, so it is set on the page.
    await resizePhone(page, SIZES[0]);
    await noToasts(page);
    await fromMenu(page, "Abandon Quest");
    const confirm = page.getByRole("alertdialog");
    for (const size of SIZES) {
      await resizePhone(page, size);
      await expectFits(confirm, size, `abandon ${size.name}`);
      await checkAt(page, size, "abandon");
    }
    await resizePhone(page, SIZES[0]);
    await confirm.getByRole("button", { name: "Cancel" }).tap();
    await expect(confirm).toBeHidden();
    await expect(page.getByTestId("voted-line")).toBeVisible();

    await page.evaluate(async () => {
      const path = "/src/lib/stores/useGameState.tsx";
      const { useGameState } = await import(/* @vite-ignore */ path);
      const { currentLobby, setLobby } = useGameState.getState();
      setLobby({ ...currentLobby, gamePhase: "reveal" });
    });
    await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", "reveal");
    for (const size of SIZES) {
      await resizePhone(page, size);
      await expectMenuPlace(page, size, "reveal");
      await checkAt(page, size, "reveal");
    }

    await emitFrom(page, "force_reveal");
    await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", "discussion", { timeout: 20_000 });
    for (const size of SIZES) {
      await resizePhone(page, size);
      await noToasts(page);
      await expectMenuPlace(page, size, "discussion");
      await checkAt(page, size, "discussion");
      await page.getByTestId("menu-button").tap();
      await expectFits(page.getByRole("dialog", { name: "Menu" }), size, `discussion menu ${size.name}`);
      await checkAt(page, size, "discussion menu");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }

    await resizePhone(page, SIZES[0]);
    await fromMenu(page, "Abandon Quest");
    await confirm.getByRole("button", { name: "Abandon Quest" }).tap();
    await expect(page.getByTestId("sprite-box")).toHaveCount(0, { timeout: 20_000 });
  } finally {
    bot?.socket.disconnect();
    await phone.close();
  }
});

test("level up and the connection badge", async ({ browser }) => {
  test.setTimeout(150_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  await dropRingShots(page);
  let bot: Raider | undefined;
  try {
    const lobbyId = await createPhoneLobby(page);
    bot = await joinRaider(lobbyId, "Quinn");
    await beginBattle(page, ["MENU-2"]);
    await expect(page.getByTestId("vote-submit")).toBeVisible();

    // The lair darkens and the level floats over your hero, clear of the vote
    // buttons, which still take a tap. It ends by itself.
    const tag = page.getByTestId("level-up-tag");
    for (const [i, size] of [SIZES[0], SIZES[1], ...SHORT_SIZES].entries()) {
      await resizePhone(page, size);
      await noToasts(page);
      await page.evaluate(async () => {
        const path = "/src/lib/stores/useProgression.tsx";
        const { useProgression } = await import(/* @vite-ignore */ path);
        useProgression.getState().handleLevelUp({ oldLevel: 1, newLevel: 2 });
      });
      await expect(tag).toHaveText("LEVEL UP!Lv 2");
      const [text, panel, hero] = await page.evaluate(() =>
        ['[data-testid="level-up-tag"]', ".pb-panel", ".ph-own-mark, .ph-place:has(.ph-own-name)"].map((selector) => {
          const { left, right, top, bottom } = document.querySelector(selector)!.getBoundingClientRect();
          return { left, right, top, bottom };
        }),
      );
      expect(text.left, `${size.name}: cut off`).toBeGreaterThanOrEqual(0);
      expect(text.bottom, `${size.name}: over the hero`).toBeLessThanOrEqual(hero.top + 1);
      expect(text.right <= panel.left || text.bottom <= panel.top, `${size.name}: covers the panel`).toBe(true);
      if (SHOTS.has(size.name)) {
        await page.waitForTimeout(400);
        await shoot(page, `level-up-${size.name}`);
      }
      const value = page.getByRole("button", { name: i % 2 ? "8" : "5", exact: true });
      await value.tap();
      await expect(value).toHaveAttribute("aria-pressed", "true");
      await expect(tag).toHaveCount(0, { timeout: 4_000 });
    }

    const badge = page.locator("[data-connection-state]");
    await expect(badge).toHaveCount(0);
    await resizePhone(page, SIZES[0]);
    // A lost socket swaps the whole app for "Connecting to Server...", so the badge
    // is what you see while the socket is up and the connection is not right.
    await setConnection(page, "disconnected");
    await expect(badge).toHaveCount(1);
    for (const size of SIZES) {
      await resizePhone(page, size);
      await noToasts(page);
      await expect(async () => {
        const b = await box(badge);
        const bar = await box(page.getByTestId("phone-bar"));
        expect(Math.abs(centre(b) - centre(bar)), `${size.name}: badge in the bar`).toBeLessThanOrEqual(4);
        for (const part of await page.locator(".pb-hud-row > *").all()) {
          expect(meets(b, await box(part)), `${size.name}: badge over ${await part.getAttribute("class")}`).toBe(false);
        }
        expect(b.x + b.width).toBeLessThanOrEqual(size.width - SAFE[size.notch].right + 0.5);
      }).toPass({ timeout: 3_000 });
      await checkAt(page, size, "offline");
      if (SHOTS.has(size.name)) await shoot(page, `offline-${size.name}`);
    }
    await setConnection(page, "connected");
    await expect(badge).toHaveCount(0, { timeout: 5_000 });
  } finally {
    bot?.socket.disconnect();
    await phone.close();
  }
});
