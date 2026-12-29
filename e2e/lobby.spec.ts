import { test, expect, Page } from "@playwright/test";
import { confirmAvatar } from "./helpers/lobby-flow";
import { addBots, disconnectAll, startSimpleTable, toastsGone, type Bot } from "./helpers/simple-table";
import { seedName, seedTutorialSeen } from "./helpers/solo-battle";

/**
 * Lobby flow E2E — exercises the real redesigned UI:
 *   /        landing page (CTA "Start a Battle") → navigates to /play
 *   /play    MenuPage: "Create Battle Lobby" / "Join Battle"
 *   create   LobbyCreation form → /game/:id → avatar selection
 *   join     invalid code surfaces a "Lobby not found" error
 *
 * Each test seeds a unique localStorage player name where convenient so the
 * /play "Rejoin" shortcut (driven by last-lobby storage) never interferes.
 */

/** Create a lobby through the real /play → create flow and land in-game. */
async function createLobby(
  page: Page,
  hostName: string,
  lobbyName: string
): Promise<string> {
  await page.goto("/play");

  await page.getByRole("button", { name: "Create Battle Lobby" }).click();

  await page.locator('input[name="hostName"]').fill(hostName);
  await page.locator('input[name="lobbyName"]').fill(lobbyName);

  await page.getByRole("button", { name: /create battle lobby/i }).click();

  // On lobby_created the client navigates to /game/:lobbyId
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });
  const match = /\/game\/([A-Z0-9]{6})/.exec(page.url());
  expect(match).not.toBeNull();
  return match![1];
}

test.describe("Lobby Flow", () => {
  test("landing page shows the Start a Battle CTA and navigates to /play", async ({
    page,
  }) => {
    await page.goto("/");

    // The marketing landing page has the main title + a primary CTA.
    await expect(
      page.getByRole("heading", { level: 1, name: /scrum monsters/i })
    ).toBeVisible();

    const startButton = page.getByRole("button", { name: /start a battle/i });
    await expect(startButton.first()).toBeVisible();

    await startButton.first().click();

    // Lands on the menu page with Create / Join options.
    await page.waitForURL(/\/play/);
    await expect(
      page.getByRole("button", { name: "Create Battle Lobby" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Join Battle" })
    ).toBeVisible();
  });

  test("menu page exposes Create and Join options", async ({ page }) => {
    await page.goto("/play");

    await expect(
      page.getByRole("button", { name: "Create Battle Lobby" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Join Battle" })
    ).toBeVisible();
  });

  test("create lobby flow reaches the in-game avatar selection", async ({
    page,
  }) => {
    const lobbyId = await createLobby(page, "CreateHost", "Create Flow Lobby");
    expect(lobbyId).toMatch(/^[A-Z0-9]{6}$/);

    // First in-game screen for a fresh player is avatar selection.
    await expect(
      page.getByRole("heading", { name: /choose your avatar/i })
    ).toBeVisible({ timeout: 15000 });
    await expect(
      page.getByRole("button", { name: /confirm avatar/i })
    ).toBeVisible();
  });

  test("create → confirm avatar reaches the lobby waiting room", async ({
    page,
  }) => {
    const lobbyId = await createLobby(page, "WaitHost", "Waiting Room Lobby");

    await page.getByRole("button", { name: /confirm avatar/i }).click();

    // Lobby waiting room shows the joinable lobby code + team picker.
    await expect(page.getByText(`Lobby Code: ${lobbyId}`)).toBeVisible({
      timeout: 15000,
    });
    await expect(
      page.getByRole("heading", { name: /battle teams/i })
    ).toBeVisible();
  });

  test("opening the Join form shows the code + name inputs", async ({
    page,
  }) => {
    await page.goto("/play");
    await page.getByRole("button", { name: "Join Battle" }).click();

    // LobbyJoin renders within /play (no navigation).
    await expect(
      page.getByRole("heading", { name: /join battle/i })
    ).toBeVisible();
    await expect(page.getByPlaceholder(/enter your name/i)).toBeVisible();
    await expect(page.getByPlaceholder(/enter lobby code/i)).toBeVisible();
  });

  test("navigating to an invalid lobby code shows a not-found error", async ({
    page,
  }) => {
    // Seed a saved name so GamePage auto-joins (rather than bouncing to the
    // name-entry form). The invalid-code error is surfaced by GamePage's
    // game_error handler as a sonner toast, then it redirects back to /play.
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "scrum-monsters-player-name",
        "InvalidJoiner"
      );
    });

    await page.goto("/game/ZZZZZZ");

    await expect(page.getByText(/lobby not found/i).first()).toBeVisible({
      timeout: 10000,
    });
    // And we get bounced back to the menu.
    await page.waitForURL(/\/play/, { timeout: 10000 });
  });
});

/**
 * What covers what at the bottom of the desktop lobby, for example
 * `tag "Bob" overlaps button "Ready Up" by 20x7`: the heroes' name tags, the
 * floating buttons, the two cards, the player count and the waiting line.
 */
function tavernOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: { el: Element; name: string; box: DOMRect }[] = [];
    const add = (el: Element | null | undefined, kind: string) => {
      if (!el) return;
      const label = (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30);
      found.push({ el, name: `${kind} "${label}"`, box: el.getBoundingClientRect() });
    };
    // Each hero hangs in its own zero-size box, moved by a transform.
    document
      .querySelectorAll('div.left-0.bottom-0[style*="will-change"]')
      .forEach((hero) => add(hero.firstElementChild?.firstElementChild, "tag"));
    const lines = [...document.querySelectorAll("p")];
    add(lines.find((p) => /^Players: \d+ \/ 32$/.test(p.textContent!.trim())), "line");
    add(lines.find((p) => p.textContent!.startsWith("Waiting for host to start")), "line");
    add(document.querySelector('[data-hint-target="lobby-ready"] button'), "button");
    add(document.querySelector('button[aria-label="Send emote message"]'), "button");
    add(document.querySelector("[data-connection-state]"), "pill");
    document.querySelectorAll(".jrpg-panel").forEach((card) => add(card, "card"));

    const out: string[] = [];
    found.forEach((a, i) => {
      for (const b of found.slice(i + 1)) {
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const w = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const h = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (w > 0.5 && h > 0.5) out.push(`${a.name} overlaps ${b.name} by ${Math.round(w)}x${Math.round(h)}`);
      }
    });
    return out;
  });
}

test("desktop lobby: nothing covers the heroes' names, the player count or the buttons", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const sizes = [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ];
  const bots: Bot[] = [];
  const guestContext = await browser.newContext({ baseURL, viewport: sizes[0], reducedMotion: "reduce" });
  const wrong: string[] = [];

  /** Every size, at the top of the page and scrolled to its end. */
  const check = async (who: string, view: Page, places: ("top" | "end")[]) => {
    await expect(view.getByText("Players: 5 / 32")).toBeVisible();
    await expect(view.locator('div.left-0.bottom-0[style*="will-change"]')).toHaveCount(5);
    for (const size of sizes) {
      await view.setViewportSize(size);
      for (const place of places) {
        await expect(async () => {
          await view.evaluate((end) => window.scrollTo(0, end ? document.body.scrollHeight : 0), place === "end");
          const first = await tavernOverlaps(view);
          await view.waitForTimeout(150);
          expect(await tavernOverlaps(view)).toEqual(first); // the layout has settled
          wrong.push(...first.map((line) => `${who} ${size.width}x${size.height} ${place}: ${line}`));
        }).toPass({ timeout: 10_000 });
      }
    }
  };

  try {
    await page.setViewportSize(sizes[0]);
    const { lobbyId } = await startSimpleTable(page, { hostName: "Hosty", lobbyName: "Crowded tavern" });
    await page.getByRole("radio", { name: /battle/i }).first().click();
    bots.push(
      ...(await addBots(baseURL!, lobbyId, [
        { name: "Bartholomew the Magnificent XX", team: "qa" }, // 30 characters
        { name: "Alexandria", team: "developers" },
        { name: "Bob", team: "qa" },
      ])),
    );
    const guest = await guestContext.newPage();
    await seedTutorialSeen(guest);
    await seedName(guest, "Player Two");
    await guest.goto(`/game/${lobbyId}`);
    await confirmAvatar(guest);

    // A ready hero's tag also holds a tick.
    await guest.getByRole("button", { name: /ready up/i }).click();
    await expect(page.getByText("1 of 5 ready")).toBeVisible();

    await expect(guest.getByText("Waiting for host to start the battle...")).toBeVisible();
    await Promise.all([check("player", guest, ["top", "end"]), check("host", page, ["top", "end"])]);

    // Enough tickets to make the page scroll: its end must still clear the heroes.
    await toastsGone(page);
    await page.getByPlaceholder(/add tickets/i).fill("A-1, A-2, A-3, A-4, A-5, A-6");
    await page.getByRole("button", { name: /^Add$/ }).click();
    await expect(page.getByText("A-6", { exact: true })).toBeVisible();
    await check("host with 7 tickets", page, ["end"]);

    expect(wrong).toEqual([]);
  } finally {
    disconnectAll(bots);
    await guestContext.close();
  }
});
