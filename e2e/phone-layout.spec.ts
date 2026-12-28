import { expect, test, type Page } from "@playwright/test";
import { checkLayout, PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "./helpers/layout-checks";
import { confirmAvatar } from "./helpers/lobby-flow";
import { openLobbyTab, openPhonePage, resizePhone, type LobbyTab } from "./helpers/phone";
import { beginBattle, checkAt, createPhoneLobby, dropRingShots } from "./helpers/phone-battle";
import { addBots, disconnectAll, toastsGone, type Bot } from "./helpers/simple-table";

/**
 * The one phone layout spec that runs in CI (Phase 66).
 *
 * The browser job is near its time limit, so this file stays under 3 minutes.
 * The phone screens are added here by the plans that switch them on (66-21 the
 * lobby, 66-26 the battle), in ONE session that is resized through PHONE_SIZES
 * and SHORT_SIZES. Everything wider goes in e2e/phone-wide, which runs locally
 * with scripts/e2e/phone-wide.mjs.
 *
 * The first tests open no app page: they prove the checks on made-up pages.
 * The other two go through the app: the lobby, then a whole round of battle.
 */

test.skip(({ browserName }) => browserName !== "chromium", "the phone layout checks are Chromium only");
test.use({ viewport: { width: 375, height: 667 } });

/** A voting screen and a votes list that break no rule, including the things the rules allow. */
const CLEAN = `<!doctype html>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/16px monospace; }
  button { display: block; height: 48px; min-width: 44px; margin: 0; padding: 0; border: 0; font: 16px monospace; flex: none; }
  main { position: relative; display: flex; flex-direction: column; height: 100vh; overflow: hidden;
         padding: var(--safe-top, 0px) var(--safe-right, 0px) var(--safe-bottom, 0px) var(--safe-left, 0px); }
  main > * { flex: none; }
  .row { display: flex; gap: 8px; }
</style>
<main data-phone-shell>
  <div data-testid="boss-name" style="height:44px">Bug Hydra</div>
  <div data-testid="boss-hp" style="height:20px">4626 / 4626 HP</div>
  <div data-testid="warning-line" style="height:16px;font-size:12px">Phase 1 of 2</div>
  <button data-testid="sprite-box" aria-label="Attack Bug Hydra" style="height:150px;width:100%;background:#ddd"></button>
  <div id="popup" data-over-boss style="position:absolute;left:100px;top:90px;background:#ff0;pointer-events:none">12 damage</div>
  <div data-testid="hero-line" style="height:64px">
    <div data-testid="hero-place" style="position:relative;width:88px;height:64px">
      <span id="hero-name" style="position:absolute;left:0;top:48px;height:16px;font-size:12px">Alice</span>
    </div>
  </div>
  <div data-testid="votes-list" style="height:88px;overflow:auto">
    <button data-testid="tally-chip" style="width:88px">5 x3</button>
    <button data-testid="tally-chip" style="width:88px">8 x1</button>
    <button data-testid="tally-chip" style="width:88px">13 x1</button>
  </div>
  <div data-testid="action-row" style="height:48px"><button data-testid="finalize-ticket" style="width:100%">Advance Now</button></div>
  <button data-testid="ticket-row" style="width:100%;text-align:left">
    <span style="display:block;width:200px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:12px">A very long ticket title that is cut with an ellipsis on purpose</span>
  </button>
  <div class="row">
    <button data-testid="vote-button" style="width:60px">5</button>
    <button data-testid="vote-button" style="width:60px">8</button>
    <button style="width:60px" disabled>Old</button>
  </div>
  <button data-testid="vote-submit" style="width:100%">Submit: 5</button>
  <span class="sr-only" style="position:absolute;font-size:8px">Press E</span>
  <div data-testid="phone-bar" style="height:48px;margin-top:auto">HP 80/100</div>
</main>`;

async function check(page: Page, fault?: () => void, ignore?: string[]): Promise<string[]> {
  await page.setContent(CLEAN);
  if (fault) await page.evaluate(fault);
  return checkLayout(page, { state: "made-up", ignore });
}

/** Script that restyles one element of CLEAN, run in the page. */
const style = (selector: string, css: string) =>
  `document.querySelector(${JSON.stringify(selector)}).style.cssText += ${JSON.stringify(";" + css)}`;

async function checkStyled(page: Page, selector: string, css: string): Promise<string[]> {
  await page.setContent(CLEAN);
  await page.evaluate(style(selector, css));
  return checkLayout(page, { state: "made-up" });
}

const only = (...lines: string[]) => lines.map((line) => `made-up: ${line}`);
const id = (testid: string) => `[data-testid="${testid}"]`;

test("each of the ten checks reports its own planted fault and nothing else", async ({ page }) => {
  expect(await check(page), "the clean page").toEqual([]);

  // 1. overlap
  expect(await checkStyled(page, id("phone-bar"), "margin-top:-12px"), "1 overlap").toEqual(
    only("vote-submit overlaps phone-bar by 375x12"),
  );
  // 2. on screen, inside the safe areas
  expect(
    await check(page, () => {
      // A screen that forgets the notch: the variable is set and the shell does not pad for it.
      document.documentElement.style.setProperty("--safe-bottom", "40px");
      document.querySelector("main")!.style.padding = "0";
    }),
    "2 safe area",
  ).toEqual(only("phone-bar is outside the safe area by 40px (bottom)"));
  expect(await checkStyled(page, id("boss-hp"), "width:400px"), "2 off screen").toContain(
    "made-up: boss-hp is outside the safe area by 25px (right)",
  );
  // 3. tappable
  expect(
    await check(page, () => {
      const box = document.querySelectorAll('[data-testid="vote-button"]')[1].getBoundingClientRect();
      const veil = document.createElement("div");
      veil.setAttribute("aria-label", "veil");
      veil.style.cssText = `position:fixed;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
      document.body.appendChild(veil);
    }),
    "3 tappable",
  ).toEqual(only('vote-button "8" is covered at its centre by div "veil"'));
  // 4. size
  expect(await checkStyled(page, id("vote-button"), "height:40px"), "4 size").toEqual(
    only('vote-button "5" is 60x40, under 44x44'),
  );
  // 5. page scroll
  expect(
    await check(page, () => {
      const low = document.createElement("div");
      low.style.cssText = "position:absolute;top:699px;height:1px;width:1px";
      document.querySelector("main")!.appendChild(low);
    }),
    "5 page scroll",
  ).toEqual(only("the data-phone-shell scrolls by 33px down"));
  // 6. text size and clipping
  expect(await checkStyled(page, id("warning-line"), "font-size:11px"), "6 small text").toEqual(
    only("warning-line has 11px text"),
  );
  expect(await checkStyled(page, id("boss-name"), "width:40px;overflow:hidden;white-space:nowrap"), "6 clipped").toEqual(
    only("boss-name has clipped text"),
  );
  // 7. keyboard hints and the rotate prompt
  for (const [words, line] of [
    ["Hit Tab for controls", 'keyboard hint "Hit Tab"'],
    ["Rotate Your Device", 'rotate prompt "Rotate Your Device"'],
    ["ESC closes", 'keyboard hint "ESC"'],
    ["Click to attack", 'keyboard hint "Click"'],
    ["Press Space to jump", 'keyboard hint "Press Space"'],
    ["Press Q", 'keyboard hint "Press Q"'],
    ["E", 'keyboard hint "E"'],
    ["Heal (Q)", 'keyboard hint "Q"'],
  ]) {
    await page.setContent(CLEAN.replace("Phase 1 of 2", words));
    expect(await checkLayout(page, { state: "made-up" }), `7 ${words}`).toEqual(only(line));
  }
  await page.setContent(CLEAN.replace("Phase 1 of 2", "Press and hold"));
  expect(await checkLayout(page, { state: "made-up" }), "7 plain words").toEqual([]);
  // 8. the boss stays visible
  expect(await checkStyled(page, id("sprite-box"), "height:90px"), "8 height").toContain(
    "made-up: sprite-box is 90px tall, under 96",
  );
  expect(await check(page, () => document.getElementById("popup")!.removeAttribute("data-over-boss")), "8 cover").toEqual(
    only('sprite-box is covered by div "12 damage"'),
  );
  // The mark counts on an ancestor: the toast library sets it on the section around its toasts.
  const wrapped = await check(page, () => {
    const popup = document.getElementById("popup")!;
    popup.removeAttribute("data-over-boss");
    const section = document.createElement("section");
    section.setAttribute("data-over-boss", "");
    popup.replaceWith(section);
    section.appendChild(popup);
  });
  expect(wrapped, "8 marked ancestor").toEqual([]);
  // 9. discussion
  expect(await checkStyled(page, id("votes-list"), "height:80px"), "9 votes list").toEqual(
    only("votes-list is 80px tall, under 88"),
  );
  expect(await checkStyled(page, id("action-row"), "height:56px"), "9 action row").toEqual(
    only("action-row is 56px tall, not 48"),
  );
  // 10. hero line
  expect(await checkStyled(page, "#hero-name", "top:58px"), "10 hero line").toEqual(
    only('hero-line: span "Alice" sticks out of its band by 10px (bottom)'),
  );
});

test("dialogs, ignored lines and screens that lack marked elements", async ({ page }) => {
  // An open dialog is the whole screen: the faults behind it are not reported.
  expect(
    await check(page, () => {
      document.querySelector<HTMLElement>('[data-testid="vote-button"]')!.style.height = "40px";
      document.body.insertAdjacentHTML(
        "beforeend",
        '<div role="dialog" data-state="open" style="position:fixed;inset:0;background:#fff"><button style="height:30px;width:100px">Close</button></div>',
      );
    }),
  ).toEqual(only('button "Close" is 100x30, under 44x44'));

  expect(await check(page, () => (document.querySelector<HTMLElement>('[data-testid="vote-button"]')!.style.height = "40px"), ["vote-button"])).toEqual([]);

  await page.setContent("<p>Nothing marked here</p>");
  expect(await checkLayout(page, { state: "empty" })).toEqual([]);
});

test("the avatar screen and the four lobby tabs keep the layout rules", async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const [upright, sideways] = PHONE_SIZES;
  const phone = await openPhonePage(browser, upright, { baseURL });
  const { page } = phone;
  const problems: string[] = [];
  const sweep = async (state: string) => {
    // A toast covers things for a moment; the screen under it is what is checked.
    await page.mouse.move(0, 0);
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20000 });
    for (const size of PHONE_SIZES) {
      await resizePhone(page, size);
      problems.push(...(await checkLayout(page, { state: `${state} ${size.name}` })));
    }
    await resizePhone(page, upright);
  };
  try {
    await page.goto("/play");
    await page.getByRole("button", { name: "Create Battle Lobby" }).click();
    await page.locator('input[name="hostName"]').fill("Host");
    await page.locator('input[name="lobbyName"]').fill("Phone check");
    await page.getByRole("button", { name: /create battle lobby/i }).click();
    await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });
    await expect(page.getByRole("button", { name: /^confirm avatar$/i })).toBeVisible();
    await sweep("avatar");
    await resizePhone(page, sideways);
    await confirmAvatar(page);
    await resizePhone(page, upright);

    await openLobbyTab(page, "Tickets");
    await page.getByLabel("Add tickets").fill("JIRA-1, JIRA-2");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByTestId("lobby-ticket-row")).toHaveCount(2);

    await expect(page.getByTestId("lobby-tab")).toHaveCount(4);
    for (const tab of ["Party", "Tickets", "Invite", "Tavern"] as LobbyTab[]) {
      await openLobbyTab(page, tab);
      await sweep(tab);
    }
    expect(problems).toEqual([]);
  } finally {
    await phone.close();
  }
});

test("a round of the battle keeps the layout rules", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const six = [...PHONE_SIZES, ...SHORT_SIZES];
  const phone = await openPhonePage(browser, six[0], { baseURL });
  const { page } = phone;
  const bots: Bot[] = [];
  const battle = page.getByTestId("phone-battle");
  const measure = async (state: string, sizes: readonly PhoneSize[]) => {
    await toastsGone(page);
    for (const size of sizes) await checkAt(page, size, state);
    await resizePhone(page, six[0]);
  };
  // D-06: the boss is attacked by tapping it, with no pad and no action buttons.
  const noPad = () =>
    expect(page.getByRole("button", { name: /^(shoot|jump|walk left|walk right|up|down)$/i })).toHaveCount(0);
  try {
    // The boss's ring shots are left out, so a knockdown cannot change a screen.
    const sent = await dropRingShots(page);
    const lobbyId = await createPhoneLobby(page);
    bots.push(...(await addBots(baseURL!, lobbyId, [{ name: "Bot", team: "qa" }])));
    await beginBattle(page, ["CI-1", "CI-2"]);
    await expect(battle).toHaveAttribute("data-state", "voting");
    // Some bosses open with an intro card, which closes by itself.
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });

    const eight = page.getByTestId("vote-button").filter({ hasText: /^8$/ });
    await eight.tap();
    await measure("voting", six);
    await expect(eight).toHaveAttribute("aria-pressed", "true");
    await noPad();

    await page.getByTestId("sprite-box").tap();
    await expect.poll(() => sent().attack_boss).toBe(1);
    expect(sent().player_projectile).toBe(1);

    await page.getByTestId("vote-submit").tap();
    await expect(battle).toHaveAttribute("data-state", "voted");
    await measure("voted", six);
    await noPad();

    bots[0].vote(3);
    await expect(battle).toHaveAttribute("data-state", "discussion", { timeout: 20_000 });
    await measure("discussion", six);
    await noPad();

    // The bot comes round to 8, so the host can advance.
    bots[0].revote(8);
    await page.getByRole("button", { name: "Advance Now" }).tap();
    await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20_000 });
    // A level gained covers the screen for a few seconds.
    await expect(page.locator(".level-up-overlay")).toHaveCount(0, { timeout: 10_000 });
    await measure("results", PHONE_SIZES);
  } finally {
    disconnectAll(bots);
    await phone.close();
  }
});
