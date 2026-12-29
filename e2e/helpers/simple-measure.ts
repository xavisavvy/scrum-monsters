/* global ParentNode */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { checkLayout, PHONE_SIZES, type PhoneSize } from "./layout-checks";
import { openPhonePage, resizePhone } from "./phone";
import {
  addBots, botSpecs, disconnectAll, startRound, startSimpleTable, withSettings, type Bot,
} from "./simple-table";
import { isGameSocket } from "./game-socket";

/**
 * What simple.spec.ts (8 voters) and simple-16.spec.ts measure. Two files,
 * because one part of scripts/e2e/phone-wide.mjs with both ran over 90 s.
 *
 * The page scrolls, with the host bar stuck to the bottom of the screen. So each
 * state is checked twice: the layout with the bar let go (nothing overlaps at the
 * top or the end of the page), then the bar where it sticks.
 *
 * With E2E_PHONE_REPORT set to a file, violations are written there instead of
 * failing the test.
 */

const BASE = process.env.BASE_URL || "http://localhost:5000";
const REPORT = process.env.E2E_PHONE_REPORT;
/** The lobby is set up as a desktop, where Lobby Settings (for the timer) is a button. */
const DESKTOP: PhoneSize = { name: "1280x800", width: 1280, height: 800, notch: "none" };
const NAV = 'nav[aria-label="Host controls"]';

/**
 * A seat's one-line nameplate is 18px tall by the Phase 57 geometry, and a
 * taller one would cover the avatar and card. It opens the same popover as the
 * avatar above it, whose tap area is 44px (checked in partOverlaps).
 */
const NAMEPLATE_SIZE = /seat-nameplate.*under 44x44/;

interface Entry {
  state: string;
  size: string;
  voters: number;
  checked: number;
  violations: string[];
}
const report: Entry[] = [];

/** Pairs of table, hand and corner parts that cover each other. Runs in the page. */
function partOverlaps(): { checked: number; lines: string[] } {
  const parts: { group: string; name: string; box: DOMRect }[] = [];
  const add = (selector: string, name: string, group = name, root: ParentNode = document) =>
    root.querySelectorAll<HTMLElement>(selector).forEach((el, i) => {
      const box = el.getBoundingClientRect();
      if (box.width > 0.5 && box.height > 0.5 && el.checkVisibility()) {
        parts.push({ group, name: `${name} ${i + 1}`, box });
      }
    });
  document.querySelectorAll('[data-testid="table-seat"]').forEach((seat, i) => {
    const who = `seat ${i + 1}`;
    add('[data-testid="seat-avatar-box"]', `${who} avatar`, who, seat);
    add('[data-testid="seat-nameplate"]', `${who} nameplate`, who, seat);
    add('[data-testid="seat-card-slot"] > *', `${who} card`, who, seat);
    add('[data-testid="seat-actions"] button', `${who} actions`, who, seat);
  });
  add(".score-hand-card", "hand card", "hand");
  add('[data-hint-target="vote-submit"] button', "vote button");
  add('[data-testid="voting-timer"]', "timer");
  add('[data-testid="voting-timer"] ~ div button', "corner control");
  add('[data-testid="table-team-labels"] span', "team label");
  add('[data-testid="table-centre"]', "centre text");
  add('[data-testid^="team-result-"]', "team result");
  add('section[aria-label="Watching"]', "bench");
  add(`nav[aria-label="Host controls"] button`, "host bar button");

  const lines: string[] = [];
  // The avatar is the 44px way to what the nameplate under it opens.
  document.querySelectorAll('[data-testid="table-seat"]').forEach((seat, i) => {
    const target = seat.querySelector('[data-testid="seat-avatar-hit"], [data-testid="seat-avatar"]')!;
    const box = target.getBoundingClientRect();
    if (box.width < 43.5 || box.height < 43.5) lines.push(`seat ${i + 1} avatar tap area is under 44x44`);
  });
  parts.forEach((a, i) => {
    for (const b of parts.slice(i + 1)) {
      // A seat's own parts and the fanned hand touch by design (Phase 57).
      if (a.group === b.group) continue;
      const w = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const h = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (w > 1 && h > 1) lines.push(`${a.name} overlaps ${b.name} by ${Math.round(w)}x${Math.round(h)}`);
    }
  });
  const root = document.documentElement;
  if (root.scrollWidth > window.innerWidth) lines.push(`the page scrolls by ${root.scrollWidth - window.innerWidth}px across`);
  return { checked: parts.length, lines };
}

/**
 * Where the host bar sticks: wholly on screen at the top and the end of the page,
 * and at the end nothing is left under it. Runs in the page.
 */
function barProblems(insets: { left: number; right: number; bottom: number }): string[] {
  const nav = document.querySelector<HTMLElement>('nav[aria-label="Host controls"]');
  const lines: string[] = [];
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
  const where = atEnd ? "end of page" : "top of page";
  if (!nav) return lines;
  for (const button of nav.querySelectorAll("button")) {
    const box = button.getBoundingClientRect();
    const out = Math.max(
      box.bottom - (window.innerHeight - insets.bottom),
      insets.left - box.left,
      box.right - (window.innerWidth - insets.right),
      -box.top,
    );
    if (out > 0.5) lines.push(`${where}: host bar "${button.textContent?.trim()}" is off screen by ${Math.round(out)}px`);
  }
  if (atEnd) {
    const top = nav.getBoundingClientRect().top;
    const above = [...document.querySelectorAll<HTMLElement>('[data-testid="simple-screen"] button, [data-testid="simple-screen"] select')]
      .filter((el) => !nav.contains(el) && el.getBoundingClientRect().height > 1);
    const lowest = Math.max(0, ...above.map((el) => el.getBoundingClientRect().bottom));
    if (lowest > top + 0.5) lines.push(`${where}: a control stays ${Math.round(lowest - top)}px under the host bar`);
  }
  return lines;
}

const INSETS = {
  upright: { left: 0, right: 0, bottom: 34 },
  sideways: { left: 47, right: 47, bottom: 21 },
  none: { left: 0, right: 0, bottom: 0 },
};

const scrollTo = (page: Page, end: boolean) =>
  page.evaluate((toEnd) => window.scrollTo(0, toEnd ? document.documentElement.scrollHeight : 0), end);

/** A popover over the table: it must fit the safe area and its buttons must be tappable. */
function popoverProblems(insets: { left: number; right: number; bottom: number }): string[] {
  const popper = document.querySelector<HTMLElement>("[data-radix-popper-content-wrapper]");
  if (!popper) return ["the throw popover is not open"];
  const lines: string[] = [];
  const box = popper.firstElementChild!.getBoundingClientRect();
  if (box.left < insets.left - 0.5 || box.right > window.innerWidth - insets.right + 0.5 ||
      box.top < -0.5 || box.bottom > window.innerHeight - insets.bottom + 0.5) {
    lines.push("the throw popover is outside the safe area");
  }
  for (const button of popper.querySelectorAll("button")) {
    const r = button.getBoundingClientRect();
    const name = button.getAttribute("aria-label") ?? button.textContent;
    if (r.width < 43.5 || r.height < 43.5) lines.push(`popover "${name}" is under 44x44`);
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !button.contains(hit)) lines.push(`popover "${name}" is covered`);
  }
  return lines;
}

/** Checks one state at the four sizes, then returns to the desktop setup size. */
async function measure(page: Page, state: string, voters: number, open?: () => Promise<void>): Promise<void> {
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });
  for (const size of PHONE_SIZES) {
    await resizePhone(page, size);
    // The stand-in notch lands after the viewport change.
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await scrollTo(page, false);
    await page.waitForTimeout(500); // the table measures itself and the seats move
    // A toast can arrive at any moment (quality is lowered on a loaded machine)
    // and covers things for a few seconds. Where toasts rest is checked apart.
    const noToasts = await page.addStyleTag({ content: "[data-sonner-toaster] { display: none !important; }" });
    const insets = INSETS[size.notch];
    const violations: string[] = [];
    let checked = await page.locator("button:visible, select:visible, a[href]:visible").count();

    const shots = process.env.E2E_SHOT_DIR;
    if (shots && voters === 8 && size.name !== "844x390" && (state === "voting" || state === "revealed")) {
      await page.screenshot({ path: `${shots}/${state}-${size.name}.png` });
      await page.screenshot({ path: `${shots}/${state}-${size.name}-full.png`, fullPage: true });
    }

    if (open) {
      await open();
      violations.push(...(await page.evaluate(popoverProblems, insets)));
      // What the popover covers is meant to be covered.
      violations.push(
        ...(await checkLayout(page, {
          state,
          ignore: ["covered at its centre", "(bottom)", "(top)", NAMEPLATE_SIZE],
        })),
      );
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-radix-popper-content-wrapper]")).toHaveCount(0);
    } else {
      for (const end of [false, true]) {
        await scrollTo(page, end);
        const style = await page.addStyleTag({ content: `${NAV} { position: relative !important; bottom: auto !important; }` });
        await scrollTo(page, end);
        const where = end ? "end" : "top";
        // A button that is mostly scrolled off the top has its "centre" on
        // whatever sits beside what is left of it. The top pass has it whole.
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>('[data-testid="simple-screen"] button')) {
            const box = el.getBoundingClientRect();
            el.style.visibility = box.top < 0 && box.bottom > 0 ? "hidden" : "";
          }
        });
        // Content passes the inset on the far side while the page scrolls.
        const scrolled = new RegExp(`outside the safe area .*\\(${end ? "top" : "bottom"}\\)`);
        violations.push(...(await checkLayout(page, { state: `${state} ${where}`, ignore: [scrolled, NAMEPLATE_SIZE] })));
        const found = await page.evaluate(partOverlaps);
        checked = Math.max(checked, found.checked);
        violations.push(...found.lines.map((line) => `${state} ${where}: ${line}`));
        await style.evaluate((el) => el.parentNode!.removeChild(el));
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>('[data-testid="simple-screen"] button')) el.style.visibility = "";
        });
        await scrollTo(page, end);
        violations.push(...(await page.evaluate(barProblems, insets)).map((line) => `${state}: ${line}`));
      }
      await scrollTo(page, false);
    }

    await noToasts.evaluate((el) => el.parentNode!.removeChild(el));

    const unique = [...new Set(violations)];
    report.push({ state, size: size.name, voters, checked, violations: unique });
    if (REPORT) {
      mkdirSync(path.dirname(REPORT), { recursive: true });
      writeFileSync(REPORT, JSON.stringify(report, null, 1));
    } else {
      expect(checked, `${state} ${size.name}: something was measured`).toBeGreaterThan(0);
      expect.soft(unique, `${state} ${size.name}, ${voters} voters`).toEqual([]);
    }
  }
  await resizePhone(page, DESKTOP);
}

/** A toast rests below the timer and sound buttons, inside the safe area. */
async function toastsClearTheCorner(page: Page, toast: (message: string) => void): Promise<void> {
  for (const size of [PHONE_SIZES[2], PHONE_SIZES[3]]) {
    await resizePhone(page, size);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await scrollTo(page, false);
    const message = `Test message ${size.name}`;
    toast(message);
    const shown = page.locator("[data-sonner-toast]", { hasText: message });
    await expect(shown).toBeVisible();
    const corner = (await page.getByRole("button", { name: "⚙️ Settings" }).boundingBox())!;
    const inset = INSETS[size.notch];
    await expect
      .poll(async () => (await shown.boundingBox())!.y, { message: `${size.name}: toast below the corner buttons` })
      .toBeGreaterThanOrEqual(corner.y + corner.height);
    const box = (await shown.boundingBox())!;
    expect(box.x, `${size.name}: toast left`).toBeGreaterThanOrEqual(inset.left);
    expect(box.x + box.width, `${size.name}: toast right`).toBeLessThanOrEqual(size.width - inset.right);
  }
  await resizePhone(page, DESKTOP);
}

/** One gold-bordered button, and which one (D-22). */
async function expectPrimary(page: Page, name: RegExp): Promise<void> {
  await resizePhone(page, PHONE_SIZES[2]);
  const gold = page.locator(".phone-primary:visible");
  const styled = async () => (await gold.allTextContents()).join(",");
  // eslint-disable-next-line no-console
  if (REPORT) console.log(`phone-primary: "${await styled()}" (wanted ${name})`);
  else {
    await expect(gold).toHaveCount(1);
    await expect(gold).toHaveText(name);
    await expect(gold).toHaveCSS("border-top-color", "rgb(255, 215, 0)");
    const end = page.getByRole("button", { name: "End Session" });
    if (await end.count()) await expect(end).not.toHaveClass(/phone-primary/);
  }
  await resizePhone(page, DESKTOP);
}

export function simpleTableTest(voters: 8 | 16): void {
  test(`simple table with ${voters} voters`, async ({ browser }) => {
    test.setTimeout(600_000);
    const phone = await openPhonePage(browser, DESKTOP, { name: "Host" });
    const bots: Bot[] = [];
    try {
      const { page } = phone;
      let seq = 0;
      let send: (frame: string) => void = () => {};
      await page.routeWebSocket(isGameSocket, (ws) => {
        const server = ws.connectToServer();
        server.onMessage((message) => {
          const found = /"seq":(\d+)/.exec(String(message));
          if (found) seq = Math.max(seq, Number(found[1]));
          ws.send(message);
        });
        send = (frame) => ws.send(frame);
      });

      const { lobbyId } = await startSimpleTable(page, { hostName: "Host", lobbyName: "Phone table" });
      await withSettings(page, async () => {
        const enable = page.getByLabel("Enable estimation timer");
        await enable.click();
        await expect(enable).toBeChecked({ timeout: 10_000 });
      });
      bots.push(...(await addBots(BASE, lobbyId, botSpecs(voters, true, true))));
      await startRound(page);
      const seated = bots.filter((b) => b.team !== "spectators");
      const early = seated.slice(0, 3);
      early.forEach((b) => b.vote(5));
      await expect(page.getByText(`3 of ${voters} voted`, { exact: true }).first()).toBeVisible();
      await expect(page.getByTestId("voting-timer")).toBeVisible();
      await expectPrimary(page, /^Cast vote$/);
      await measure(page, "voting", voters);
      await toastsClearTheCorner(page, (message) =>
        send(`42["game_error",${JSON.stringify({ message })}]`),
      );

      await resizePhone(page, PHONE_SIZES[2]);
      await page.getByRole("group", { name: "Your cards" }).locator('[data-option="5"]').click();
      await page.getByRole("button", { name: "Cast vote" }).click();
      seated.slice(3).forEach((b) => b.vote(5));
      await expect(page.getByText(/Everyone has voted/)).toBeVisible();
      await expectPrimary(page, /^Reveal cards$/);
      await measure(page, "voted", voters);

      await measure(page, "throw-popover", voters, async () => {
        const plate = page.getByRole("button", { name: /^Bot1 Longname Here\. Show name and throw/ });
        await plate.scrollIntoViewIfNeeded();
        await plate.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await plate.click();
        await expect(page.locator("[data-radix-popper-content-wrapper]")).toBeVisible();
      });

      await page.getByRole("button", { name: "Reveal cards" }).click();
      await expect(page.getByTestId("team-result-qa")).toBeVisible({ timeout: 20_000 });
      await expectPrimary(page, /^Advance Now$/);
      await measure(page, "revealed", voters);

      seated.forEach((b, i) => b.revote(i % 4 < 2 ? 3 : 8));
      await expect(page.getByRole("button", { name: "Finalize ticket" })).toBeVisible();
      await expect(page.getByLabel("QA finalize value")).toBeVisible();
      await expectPrimary(page, /^Advance Now$/);
      await measure(page, "finalize", voters);

      seated.forEach((b) => b.revote(5));
      const advance = page.getByRole("button", { name: "Advance Now" });
      await expect(advance).toBeEnabled({ timeout: 20_000 });
      await advance.click();
      await expect(page.getByTestId("victory-screen")).toBeVisible({ timeout: 20_000 });
      await measure(page, "results", voters);

      // Simple has no health, so no play ends a session this way: hand the page
      // the server's event to draw its screen.
      send(`42["session:phase_changed",${JSON.stringify({ lobbyId, oldPhase: "victory", newPhase: "game_over", seq: seq + 1 })}]`);
      await expect(page.getByText("The host ended the session")).toBeVisible({ timeout: 20_000 });
      await measure(page, "session-ended", voters);
    } finally {
      disconnectAll(bots);
      await phone.close();
    }
  });
}
