// items: heal_potion:2,damage_boost:2,shield:2,bomb:2,revive_token:2,cold_brew:2,cleanse:2
import { expect, test, type Page } from "@playwright/test";
import { BOSS_NAMES } from "../../shared/bossCopy";
import { ITEM_ORDER } from "../../shared/itemTypes";
import { dropRingShots, emitFrom, shoot } from "../helpers/phone-battle";
import { startSoloBattle } from "../helpers/solo-battle";
import { toastsGone } from "../helpers/simple-table";

/**
 * The desktop item bar and the two boss chips (60-UI-SPEC checks 4 to 6).
 * scripts/e2e/phone-wide.mjs items-desktop.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 1280, height: 500 },
  { width: 1024, height: 500 },
  { width: 1280, height: 550 },
  { width: 1024, height: 550 },
  { width: 1280, height: 600 },
];
const COUNTS = [7, 3, 1, 0];

interface Box { x: number; y: number; width: number; height: number }

/** Holds the first `types` kinds of item, in the store only. */
async function holdTypes(page: Page, types: number): Promise<void> {
  await page.evaluate(
    async ([keys]) => {
      const path = "/src/lib/stores/useItemStore.tsx";
      const { useItemStore } = await import(/* @vite-ignore */ path);
      useItemStore.setState({ inventory: new Map(keys.map((key) => [key, 2])) });
    },
    [ITEM_ORDER.slice(0, types)] as const,
  );
}

/** Puts effects on the boss or on you, in the page only. Without any, takes them away. */
async function stageEffects(page: Page, on: "boss" | "me", types: string[], ms = 20_000): Promise<void> {
  await page.evaluate(
    async ([where, list, durationMs]) => {
      const path = "/src/lib/stores/useGameState.tsx";
      const { useGameState } = await import(/* @vite-ignore */ path);
      const { activeEffects, currentPlayer } = useGameState.getState();
      const key = where === "boss" ? "boss" : currentPlayer.id;
      useGameState.setState({
        activeEffects: {
          ...activeEffects,
          [key]: list.map((effectType) => ({
            effectType, value: 25, durationMs, startedAt: Date.now(), expiresAt: Date.now() + durationMs,
          })),
        },
      });
    },
    [on, types, ms] as const,
  );
}

/** Everything the item bar must stay clear of, as far as it is on screen. */
const obstacles = (page: Page) =>
  page.evaluate(() => {
    const out: Record<string, { x: number; y: number; width: number; height: number }> = {};
    const add = (name: string, el: Element | null | undefined) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out[name] = { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const hp = document.querySelector('[role="progressbar"][aria-label$="HP"]');
    add("boss card", hp?.closest("div.fixed"));
    document.querySelectorAll('[data-hint-target="ability-bar"] button').forEach((b, i) => add(`ability bar button ${i + 1}`, b));
    add("status strip", document.querySelector('[data-testid="boss-status-strip"]'));
    add("bottom HUD", document.querySelector(".player-hud"));
    document.querySelectorAll("div.absolute.bottom-24.left-6 > div").forEach((el) =>
      [...el.children].forEach((child, i) => add(`player controls ${i + 1}`, child)),
    );
    add("voting panel", document.querySelector(".battle-sidebar"));
    add("timer", document.querySelector('[data-testid="voting-timer"]'));
    return out;
  });

const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5;

async function battle(page: Page, avatar?: "artificer"): Promise<void> {
  await dropRingShots(page);
  await page.setViewportSize(SIZES[0]);
  await startSoloBattle(page, "Host", "Desktop items", ["ITEMS-1", "ITEMS-2"], avatar);
  await expect(page.getByRole("dialog", { name: BOSS_NAMES["bug-hydra"] })).toBeHidden({ timeout: 10_000 });
  await expect(page.locator('[data-hint-target="item-bar"] button')).toHaveCount(ITEM_ORDER.length);
  await toastsGone(page);
}

test("check 5: the item bar with 0, 1, 3 and 7 types overlaps nothing", async ({ page }) => {
  test.setTimeout(150_000);
  await battle(page);
  const bar = page.locator('[data-hint-target="item-bar"]');
  const problems: string[] = [];
  for (const size of SIZES) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    for (const types of COUNTS) {
      await holdTypes(page, types);
      // The warning strip of a short window needs something to say.
      await stageEffects(page, "boss", ["phased_out"]);
      if (types === 0) {
        await expect(bar, `check 5 ${at}: no bar when nothing is held`).toHaveCount(0);
        continue;
      }
      await expect(bar.locator("button")).toHaveCount(types);
      if (size.height <= 500) await expect(page.getByTestId("boss-status-strip")).toBeVisible();
      await page.waitForTimeout(300);
      const found = (await bar.boundingBox())!;
      const others = await obstacles(page);
      for (const name of ["boss card", "ability bar button 1", "bottom HUD", "player controls 1"]) {
        expect(Object.keys(others), `check 5 ${at}: nothing to measure for the ${name}`).toContain(name);
      }
      for (const [name, other] of Object.entries(others)) {
        if (overlap(found, other)) problems.push(`${at}, ${types} types: item bar ${JSON.stringify(found)} overlaps ${name} ${JSON.stringify(other)}`);
      }
      const covered = await bar.locator("button").evaluateAll((cells) =>
        cells.flatMap((cell) => {
          const r = cell.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return cell.contains(hit) ? [] : [`${cell.getAttribute("aria-label")} under ${hit?.tagName}.${hit?.className}`];
        }),
      );
      problems.push(...covered.map((line) => `${at}, ${types} types: ${line}`));
      if (types === 7 || (types === 3 && size.height === 720)) await shoot(page, `desktop-bar-${types}-${at}`);
    }
    await stageEffects(page, "boss", []);
  }
  expect(problems, "check 5").toEqual([]);
});

test("check 5: Tab reaches each cell and shows the gold outline", async ({ page }) => {
  await battle(page);
  const cells = page.locator('[data-hint-target="item-bar"] button');
  // Tab on the game itself opens the controls window. Shift+Tab goes into the buttons.
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const reached = new Set<string>();
  for (let i = 0; i < 40 && reached.size < ITEM_ORDER.length; i++) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("dialog"), "Tab opened a window").toHaveCount(0);
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el?.closest('[data-hint-target="item-bar"]')) return null;
      const style = window.getComputedStyle(el);
      return { label: el.getAttribute("aria-label")!, outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}` };
    });
    if (!focused) continue;
    reached.add(focused.label);
    expect(focused.outline, `check 5: outline on ${focused.label}`).toBe("solid 2px rgb(255, 215, 0)");
  }
  expect(reached.size, "check 5: cells reached by Tab").toBe(await cells.count());
  await shoot(page, "desktop-bar-focus-1280x720");

  // A cell that was only clicked leaves Tab to the controls window, as before.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.waitForTimeout(400);
  await page.locator('[data-hint-target="item-bar"] button[aria-label^="Cold brew"]').click({ force: true });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog")).toContainText("Controls");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The window gives the cell its focus back, and Tab still opens it.
  await page.waitForTimeout(500);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog")).toContainText("Controls");
});

test("check 4: a greyed cell says why and sends nothing", async ({ page }) => {
  await battle(page);
  const cold = page.locator('[data-hint-target="item-bar"] button[aria-label^="Cold brew"]');
  await expect(cold).toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(400);
  await cold.click({ force: true });
  await expect(page.locator("[data-sonner-toast]")).toHaveText(["No ability is cooling down. Cold brew not used."]);
  await expect(cold).toContainText("x2");
  await page.locator('[data-hint-target="item-bar"] button[aria-label^="Shield Charm"]').click();
  await expect(page.locator("[data-sonner-toast]"), "check 4: the next item").toHaveText(["Shield Charm on"]);
});

test("check 6: Exposed and Slowed together, with a warning on top, move nothing", async ({ page }) => {
  test.setTimeout(100_000);
  await battle(page, "artificer");
  await emitFrom(page, "dev_grant_class_xp", { tier: "Master" });
  const weak = page.getByRole("button", { name: /^Weak Point/ });
  await expect(weak).toBeEnabled();
  const hpBar = page.getByRole("progressbar", { name: /Hydra.* HP$/ });
  const card = hpBar.locator("xpath=ancestor::div[contains(@class,'fixed')][1]");
  const boxes = async () => [await hpBar.boundingBox(), await card.boundingBox()];
  const exposed = page.getByTestId("boss-exposed-chip");
  const slowed = page.getByTestId("boss-slowed-chip");

  for (const size of SIZES) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    const before = await boxes();
    if (size === SIZES[0]) {
      // The real cast.
      await weak.click();
      await expect(exposed).toHaveText(/Exposed \ds/);
      await page.evaluate(async () => {
        const path = "/src/lib/stores/useGameState.tsx";
        const { useGameState } = await import(/* @vite-ignore */ path);
        const { activeEffects } = useGameState.getState();
        useGameState.setState({
          activeEffects: {
            ...activeEffects,
            boss: [
              ...(activeEffects.boss ?? []),
              { effectType: "attack_slow", value: 30, durationMs: 8000, startedAt: Date.now(), expiresAt: Date.now() + 8000 },
            ],
          },
        });
      });
    } else {
      // Both last 8 s in the game.
      await stageEffects(page, "boss", ["exposed", "attack_slow"], 8000);
    }
    await expect(exposed, `check 6 ${at}`).toBeVisible();
    await expect(slowed, `check 6 ${at}`).toBeVisible();
    const [top, bottom] = [(await exposed.boundingBox())!, (await slowed.boundingBox())!];
    expect(top.y + top.height, `check 6 ${at}: Exposed above Slowed`).toBeLessThanOrEqual(bottom.y);
    for (const chip of [exposed, slowed]) {
      const box = (await chip.boundingBox())!;
      expect(box.x + box.width, `check 6 ${at}: chip on screen`).toBeLessThanOrEqual(size.width);
      expect(
        await chip.evaluate((el) => {
          const node = el as HTMLElement;
          const was = node.style.pointerEvents;
          node.style.pointerEvents = "auto";
          const r = node.getBoundingClientRect();
          const clear = [0.05, 0.5, 0.95].every((fx) => node.contains(document.elementFromPoint(r.x + r.width * fx, r.y + r.height / 2)));
          node.style.pointerEvents = was;
          return clear;
        }),
        `check 6 ${at}: a chip is covered or clipped`,
      ).toBe(true);
    }
    await expect(hpBar.locator("xpath=ancestor::div[@data-hint-target='boss-health'][1]")).toHaveCSS("outline-color", "rgb(45, 212, 191)");
    expect(await boxes(), `check 6 ${at}: both on moved the HP bar or card`).toEqual(before);
    await shoot(page, `desktop-exposed-slowed-${at}`);
    // A warning on top.
    await stageEffects(page, "me", ["silenced"]);
    await expect(page.getByText(/^Silenced \d+s$/).first()).toBeVisible();
    await expect(exposed).toBeVisible();
    await expect(slowed).toBeVisible();
    expect(await boxes(), `check 6 ${at}: the warning moved the HP bar or card`).toEqual(before);
    await stageEffects(page, "me", []);
    await stageEffects(page, "boss", []);
    await expect(exposed).toHaveCount(0);
    await expect(slowed).toHaveCount(0);
    expect(await boxes(), `check 6 ${at}: after`).toEqual(before);
  }
});
