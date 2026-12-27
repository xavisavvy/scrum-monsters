import { expect, test, type Page } from "@playwright/test";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openPhonePage, resizePhone } from "../helpers/phone";
import { BASE, beginBattle, checkAt, createPhoneLobby, joinRaider, shoot, type Raider } from "../helpers/phone-battle";
import { seedName, seedTutorialSeen } from "../helpers/solo-battle";

/** The phone's hero line, and where desktop screens draw phone heroes (66-22). */
test.skip(!process.env.E2E_PHONE_WIDE);

const SIZES: PhoneSize[] = [...PHONE_SIZES, ...SHORT_SIZES];
const SHOTS = new Set(["375x667", "667x375"]);

/** Shows the voted state without a vote, so that one player is not revealed. */
async function setVoted(page: Page, voted: boolean): Promise<void> {
  await page.evaluate(async (value) => {
    const path = "/src/lib/stores/useGameState.tsx";
    const { useGameState } = await import(/* @vite-ignore */ path);
    const { currentLobby, currentPlayer, setLobby } = useGameState.getState();
    setLobby({
      ...currentLobby,
      players: currentLobby.players.map((p: { id: string }) =>
        p.id === currentPlayer.id ? { ...p, hasSubmittedScore: value } : p,
      ),
    });
  }, voted);
  await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", voted ? "voted" : "voting");
}

/** Every size, while voting and after. checkLayout holds the hero line to its band (rule 10). */
async function measure(page: Page, state: string): Promise<void> {
  for (const voted of [false, true]) {
    const label = `${state}${voted ? " voted" : ""}`;
    await setVoted(page, voted);
    for (const size of SIZES) {
      await checkAt(page, size, label);
      if (SHOTS.has(size.name)) await shoot(page, `${label.replaceAll(" ", "-")}-${size.name}`);
      const more = page.getByTestId("hero-overflow");
      if (await more.count()) {
        const hidden = Number((await more.textContent())!.slice(1));
        const shown = await page.getByTestId("hero-place").count();
        await more.tap();
        const list = page.getByRole("dialog", { name: "Party" });
        await expect(list.getByTestId("party-row")).toHaveCount(hidden + shown);
        await checkAt(page, size, `${label} list`);
        await page.keyboard.press("Escape");
        await expect(list).toBeHidden();
      }
    }
  }
  await setVoted(page, false);
}

const overflowCount = async (page: Page) => {
  const more = page.getByTestId("hero-overflow");
  return (await more.count()) ? Number((await more.textContent())!.slice(1)) : 0;
};

/** Raiders join until the lobby has `players`, the host included, and the line has counted them. */
async function joinUpTo(page: Page, lobbyId: string, raiders: Raider[], players: number): Promise<void> {
  while (raiders.length < players - 1) raiders.push(await joinRaider(lobbyId, `Raider ${raiders.length + 1}`));
  await expect
    .poll(async () => (await page.getByTestId("hero-place").count()) + (await overflowCount(page)))
    .toBe(players);
}

test("the line holds 1, 4, 8 and 32 players", async ({ browser }) => {
  test.setTimeout(400_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    await beginBattle(page, ["HERO-1"]);
    for (const players of [1, 4, 8, 32]) {
      await joinUpTo(page, lobbyId, raiders, players);
      await measure(page, `${players} players`);
    }
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await phone.close();
  }
});

test("the line holds 32 players with three of them down", async ({ browser }) => {
  test.setTimeout(400_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    // Only those in the lobby when the battle starts have health to lose.
    for (let i = 1; i < 32; i++) raiders.push(await joinRaider(lobbyId, `Raider ${i}`));
    await beginBattle(page, ["HERO-1"]);
    // As the end screens spec does it: each reports its own damage.
    for (const raider of raiders.slice(0, 3)) {
      raider.socket.emit("boss_damage_player", { playerId: raider.id, damage: 1_000_000 });
    }
    await expect(page.locator('[data-testid="hero-place"]:not([data-state="standing"])')).toHaveCount(3);
    await measure(page, "32 players 3 down");
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await phone.close();
  }
});

/** A phone hero as the desktop screen draws it: 60 to 260px up, in the middle 60%. */
async function checkSpot(page: Page, name: string): Promise<string> {
  const hero = page.locator("div.cursor-crosshair[data-damaged]").filter({ has: page.getByText(name, { exact: true }) });
  const { width, height } = page.viewportSize()!;
  let seen = "";
  await expect(async () => {
    const box = (await hero.boundingBox())!;
    const above = height - (box.y + box.height);
    const across = (box.x + box.width / 2) / width;
    seen = `${name} at ${width}x${height}: ${Math.round(above)}px up, ${across.toFixed(2)} across`;
    expect(above, seen).toBeGreaterThanOrEqual(60);
    expect(above, seen).toBeLessThanOrEqual(260);
    expect(across, seen).toBeGreaterThanOrEqual(0.2);
    expect(across, seen).toBeLessThanOrEqual(0.8);
  }).toPass({ timeout: 10_000 });
  return seen;
}

test("desktop screens draw phone heroes low and near the middle", async ({ browser }) => {
  test.setTimeout(200_000);
  const first = await openPhonePage(browser, SIZES[0], { name: "Host" });
  const tenth = await openPhonePage(browser, SIZES[0], { name: "Nine" });
  const context = await browser.newContext({
    baseURL: BASE(),
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  const desktop = await context.newPage();
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(first.page);
    await seedTutorialSeen(desktop);
    await seedName(desktop, "Desk");
    await desktop.goto(`/join/${lobbyId}`);
    await confirmAvatar(desktop);
    // Host is index 0, Desk 1, so the next phone after seven others is index 9.
    for (let i = 2; i < 9; i++) raiders.push(await joinRaider(lobbyId, `Raider ${i}`));
    await tenth.page.goto(`/join/${lobbyId}`);
    await confirmAvatar(tenth.page);
    await beginBattle(first.page, ["HERO-1"]);
    await expect(tenth.page.getByTestId("sprite-box")).toBeVisible({ timeout: 20_000 });

    for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
      await desktop.setViewportSize(size);
      for (const name of ["Host", "Nine"]) console.log(await checkSpot(desktop, name));
      await shoot(desktop, `desktop-${size.width}x${size.height}`);
    }
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await context.close();
    await tenth.close();
    await first.close();
  }
});
