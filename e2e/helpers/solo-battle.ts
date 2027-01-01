import { expect, Page } from "@playwright/test";
import { confirmAvatar } from "./lobby-flow";
import { openLobbyTab } from "./phone";

/** Seed a saved player name so the create form prefills and storage is clean. */
export async function seedName(page: Page, name: string): Promise<void> {
  await page.addInitScript((n) => {
    window.localStorage.setItem("scrum-monsters-player-name", n);
  }, name);
}

/**
 * Mark every tutorial walkthrough as already-completed so a fresh test
 * session (fresh localStorage, same as a real first-time player) doesn't
 * get the "Battle Advisor" onboarding spotlight/hint-bubble sequence.
 * Without this, the spotlight overlay's full-screen click-catcher blocks
 * interaction with anything but the current walkthrough step's target
 * until each step is dismissed — these tests aren't exercising the
 * tutorial, so skip it the same way seedName skips the name-entry step.
 */
export async function seedTutorialSeen(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "scrum-monsters-tutorial",
      JSON.stringify({
        state: {
          completedTutorials: {
            "walkthrough:lobby": true,
            "walkthrough:avatar_selection": true,
            "walkthrough:battle": true,
          },
          completedHints: {},
          version: 1,
        },
        version: 1,
      })
    );
  });
}

/**
 * Create a lobby, confirm an avatar, add a ticket and begin the battle.
 * Returns once the BattleScreen voting UI is visible. Works at desktop and phone
 * sizes.
 */
export async function startSoloBattle(
  page: Page,
  hostName: string,
  lobbyName: string,
  tickets: string[] = ["TEST-1"],
  avatar?: Parameters<typeof confirmAvatar>[1]
): Promise<void> {
  await seedTutorialSeen(page);
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();

  await page.locator('input[name="hostName"]').fill(hostName);
  await page.locator('input[name="lobbyName"]').fill(lobbyName);
  await page.getByRole("button", { name: /create battle lobby/i }).click();

  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 15000 });

  // Avatar selection → confirm.
  await confirmAvatar(page, avatar);

  // Lobby waiting room. Ensure the host is on a voting team (Developers) —
  // the server rejects start_battle with zero active voters, and the default
  // team placement is not guaranteed, so click Developers explicitly.
  await openLobbyTab(page, "Party");
  const developersTeam = page.getByRole("button", { name: /^Developers/ });
  await expect(developersTeam).toBeVisible({ timeout: 15000 });
  await developersTeam.click();

  // Add the tickets in order.
  await openLobbyTab(page, "Tickets");
  const ticketInput = page.getByPlaceholder(/add tickets/i).or(page.getByLabel(/add tickets/i)).first();
  await expect(ticketInput).toBeVisible();
  for (const ticket of tickets) {
    await ticketInput.fill(ticket);
    await page.getByRole("button", { name: /^Add$/ }).click();
  }

  // Begin Battle (button label includes the ticket count).
  const beginButton = page.getByRole("button", { name: /begin battle/i });
  await expect(beginButton).toBeVisible();
  await beginButton.click();

  // BattleScreen voting interface. Phones have no panel heading, so wait for Submit.
  await expect(page.locator('[data-hint-target="vote-submit"]').first()).toBeVisible({
    timeout: 20000,
  });
}

/**
 * Submit a vote as the lone voter, then close the ticket via the host's
 * "Advance Now" button on the discussion screen.
 */
export async function voteAndAdvance(page: Page, value = "5"): Promise<void> {
  await page.getByRole("button", { name: value, exact: true }).click();
  await page
    .getByRole("button", { name: new RegExp(`^Submit(?: Score)?: ${value}`) })
    .click();
  const advance = page.getByRole("button", { name: /^Advance Now( \(Host\))?$/ });
  await expect(advance).toBeVisible({ timeout: 20000 });
  await advance.click();
}
