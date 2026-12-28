import { expect, test, type Page } from "@playwright/test";
import { PHONE_SIZES, SHORT_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openPhonePage, resizePhone } from "../helpers/phone";
import {
  beginBattle, checkAt, createPhoneLobby, emitFrom, joinRaider, shoot, type Raider,
} from "../helpers/phone-battle";
import { toastsGone } from "../helpers/simple-table";
import { isGameSocket } from "../helpers/game-socket";

/** Revive by tapping the fallen hero (66-25). scripts/e2e/phone-wide.mjs revive. */
test.skip(!process.env.E2E_PHONE_WIDE);

const SIZES: PhoneSize[] = [...PHONE_SIZES, ...SHORT_SIZES];
const SHOTS = new Set(["375x667", "667x375", "375x548"]);
const REFUSED = (name: string) => `Couldn't revive ${name}. Try again in a few seconds.`;

interface Scene {
  avatar: "bard" | "warrior";
  down: string[];
  /** Down with the revive window already over. */
  out?: string[];
  healing?: string;
  meDown?: boolean;
}

/**
 * Puts heroes down on the page only. A real knockdown lasts 10 seconds, too
 * short to measure six sizes; the test after this one does it for real.
 */
async function stage(page: Page, scene: Scene): Promise<void> {
  await page.evaluate(async ({ avatar, down, out = [], healing, meDown }) => {
    const path = "/src/lib/stores/useGameState.tsx";
    const { useGameState } = await import(/* @vite-ignore */ path);
    const { currentLobby, currentPlayer } = useGameState.getState();
    const states = Object.fromEntries(
      Object.entries(currentLobby.playerCombatStates as Record<string, { maxHp: number }>).map(([id, old]) => {
        const isOut = out.includes(id);
        const isDowned = isOut || down.includes(id) || (!!meDown && id === currentPlayer.id);
        const reviveEndsAt = isDowned ? Date.now() + (isOut ? -1000 : 600_000) : undefined;
        return [id, { ...old, isDowned, reviveEndsAt, revivedBy: undefined, hp: isDowned ? 0 : old.maxHp }];
      }),
    );
    useGameState.setState({
      currentPlayer: { ...currentPlayer, avatar },
      currentLobby: { ...currentLobby, playerCombatStates: states },
      revivalSessions: healing
        ? { [healing]: { reviverId: "x", targetId: healing, percent: 55, startedAt: Date.now(), durationMs: 2500 } }
        : {},
    });
  }, scene);
}

/** Every size: the layout rules, the hero line's places and your own banner. */
async function measure(page: Page, label: string, scene: Scene): Promise<void> {
  await stage(page, scene);
  await toastsGone(page);
  for (const size of SIZES) {
    await checkAt(page, size, label);
    const revive = page.getByTestId("hero-line").getByRole("button", { name: /^Revive / });
    const offered = scene.avatar === "bard" && !scene.meDown;
    await expect(async () => {
      if (!offered) expect(await revive.count()).toBe(0);
      else expect(await revive.count()).toBeGreaterThan(0);
      for (const button of await revive.all()) {
        const box = (await button.boundingBox())!;
        expect(box.width, `${label} ${size.name}: button width`).toBeGreaterThanOrEqual(87.5);
        expect([44, 64], `${label} ${size.name}: button height`).toContain(Math.round(box.height));
      }
      if (scene.meDown) {
        const banner = (await page.getByTestId("downed-overlay").boundingBox())!;
        const sprite = (await page.getByTestId("sprite-box").boundingBox())!;
        expect(banner.height, `${label} ${size.name}: banner height`).toBeLessThanOrEqual(96);
        expect(banner.y - sprite.y, `${label} ${size.name}: banner top`).toBeLessThanOrEqual(8);
        expect(banner.y).toBeGreaterThanOrEqual(sprite.y - 0.5);
        expect(banner.y + banner.height).toBeLessThanOrEqual(sprite.y + sprite.height + 0.5);
      }
    }).toPass({ timeout: 3_000 });
    if (SHOTS.has(size.name)) await shoot(page, `revive-${label.replaceAll(" ", "-")}-${size.name}`);

    const more = page.getByTestId("hero-overflow");
    if (await more.count()) {
      await more.tap();
      const list = page.getByRole("dialog", { name: "Party" });
      await expect(list.getByTestId("party-row").first()).toBeVisible();
      // The list scrolls; the first downed hero's row is what the pictures need.
      const row = list.getByTestId("party-row").filter({ hasText: /Revive|Down|Healing|Out/ }).first();
      await row.scrollIntoViewIfNeeded();
      await expect(list.getByRole("button", { name: /^Revive / })).toHaveCount(
        offered ? scene.down.length - (scene.healing ? 1 : 0) : 0,
      );
      await checkAt(page, size, `${label} list`);
      if (SHOTS.has(size.name)) await shoot(page, `revive-${label.replaceAll(" ", "-")}-list-${size.name}`);
      await page.keyboard.press("Escape");
      await expect(list).toBeHidden();
    }
  }
}

test("tags, list and your own banner fit at every size", async ({ browser }) => {
  test.setTimeout(400_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    // Only those in the lobby when the battle starts can go down.
    for (const name of ["Mia", "Ben", "Zoe"]) raiders.push(await joinRaider(lobbyId, name));
    await beginBattle(page, ["REVIVE-1"]);
    const [mia, ben, zoe] = raiders.map((r) => r.id);
    const down = [mia, ben, zoe];
    await measure(page, "bard 3 down", { avatar: "bard", down });
    await measure(page, "bard healing and out", { avatar: "bard", down: [mia, ben], out: [zoe], healing: ben });
    await measure(page, "warrior 3 down", { avatar: "warrior", down });
    await measure(page, "you down", { avatar: "bard", down, meDown: true });
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await phone.close();
  }
});

test("a crowd: fallen heroes behind +N have a Revive button in the list", async ({ browser }) => {
  test.setTimeout(400_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page } = phone;
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    for (let i = 1; i <= 11; i++) raiders.push(await joinRaider(lobbyId, `Raider ${i}`));
    await beginBattle(page, ["REVIVE-1"]);
    // Five down: at most three of them are in the line.
    await measure(page, "crowd 5 down", { avatar: "bard", down: raiders.slice(0, 5).map((r) => r.id) });
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await phone.close();
  }
});

/**
 * Lets a spec hold back what the server sends, in order, so that the phone taps
 * before it hears of another healer's channel. Ring shots are dropped, as in the
 * combat specs: nothing here is about them.
 */
async function holdable(page: Page): Promise<(hold: boolean) => void> {
  let holding = false;
  let held: (string | Buffer)[] = [];
  let deliver: (message: string | Buffer) => void = () => {};
  await page.routeWebSocket(isGameSocket, (ws) => {
    const server = ws.connectToServer();
    deliver = (message) => ws.send(message);
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      if (String(message).startsWith('42["boss_ring_attack"')) return;
      if (holding) held.push(message);
      else ws.send(message);
    });
  });
  return (hold) => {
    holding = hold;
    if (!hold) {
      held.forEach(deliver);
      held = [];
    }
  };
}

const knockDown = (raider: Raider) =>
  raider.socket.emit("boss_damage_player", { playerId: raider.id, damage: 1_000_000 });

test("a tap revives through the real server, a refusal says so, and the next ticket is clean", async ({ browser }) => {
  test.setTimeout(200_000);
  const phone = await openPhonePage(browser, SIZES[0]);
  const { page, sent } = phone;
  const hold = await holdable(page);
  const raiders: Raider[] = [];
  const starts = () => sent.filter((name) => name === "revive_start").length;
  try {
    const lobbyId = await createPhoneLobby(page);
    for (const name of ["Mia", "Pal", "Zoe"]) raiders.push(await joinRaider(lobbyId, name));
    const [mia, pal, zoe] = raiders;
    pal.socket.emit("select_avatar", { avatarClass: "paladin" });
    await emitFrom(page, "select_avatar", { avatarClass: "bard" });
    await beginBattle(page, ["REVIVE-1", "REVIVE-2"]);
    const line = page.getByTestId("hero-line");
    const place = (raider: Raider) => line.locator(`[data-testid="hero-place"][data-player-id="${raider.id}"]`);
    const tag = (raider: Raider) => place(raider).locator(".ph-tag");

    // One tap, and Mia stands again.
    await toastsGone(page);
    knockDown(mia);
    const reviveMia = line.getByRole("button", { name: "Revive Mia" });
    await reviveMia.tap();
    await expect(tag(mia)).toContainText("Healing");
    await expect(page.getByText("Reviving Mia")).toBeAttached();
    await shoot(page, "revive-real-healing-375x667");
    await resizePhone(page, SIZES[1]);
    await shoot(page, "revive-real-healing-667x375");
    await resizePhone(page, SIZES[0]);
    await expect(place(mia)).toHaveAttribute("data-state", "standing", { timeout: 10_000 });
    expect(starts()).toBe(1);

    // Zoe falls. The paladin starts first, and the phone taps before it hears.
    await toastsGone(page);
    knockDown(zoe);
    const reviveZoe = line.getByRole("button", { name: "Revive Zoe" });
    await expect(reviveZoe).toBeVisible();
    hold(true);
    pal.socket.emit("revive_start", { targetId: zoe.id });
    await page.waitForTimeout(300);
    await reviveZoe.tap();
    await expect.poll(starts).toBe(2);
    await page.waitForTimeout(300);
    hold(false);
    const refused = page.locator("[data-sonner-toast]");
    await expect(refused).toHaveText([new RegExp(REFUSED("Zoe").replaceAll(".", "\\."))]);
    const refusedAt = Date.now();
    // The paladin falls, so the channel stops with Zoe still down.
    knockDown(pal);
    await expect(tag(zoe)).toContainText("Down");
    await expect(reviveZoe).toHaveCount(0);
    await expect(page.getByText("Cannot start revival")).toHaveCount(0);
    await shoot(page, "revive-real-refused-375x667");
    await resizePhone(page, SIZES[1]);
    await shoot(page, "revive-real-refused-667x375");
    await resizePhone(page, SIZES[0]);

    // The label comes back, and the same hero can be tapped again.
    await expect(reviveZoe).toBeVisible({ timeout: 5_000 });
    expect(Date.now() - refusedAt, "Revive came back early").toBeGreaterThan(2_500);
    await reviveZoe.tap();
    await expect(tag(zoe)).toContainText("Healing");
    await expect(place(zoe)).toHaveAttribute("data-state", "standing", { timeout: 10_000 });
    expect(starts()).toBe(3);

    // The paladin's window runs out, and you go down too.
    await expect(place(pal)).toHaveAttribute("data-state", "out", { timeout: 15_000 });
    await expect(tag(pal)).toContainText("Out");
    await emitFrom(page, "boss_damage_player", {
      playerId: await page.evaluate(async () => {
        const path = "/src/lib/stores/useGameState.tsx";
        const { useGameState } = await import(/* @vite-ignore */ path);
        return useGameState.getState().currentPlayer.id as string;
      }),
      damage: 1_000_000,
    });
    await expect(page.getByTestId("downed-overlay")).toBeVisible();
    await shoot(page, "revive-real-you-down-and-out-375x667");

    // Everyone votes, and the next ticket starts clean.
    await emitFrom(page, "submit_score", { score: 5 });
    raiders.forEach((r) => r.socket.emit("submit_score", { score: 5 }));
    await page.getByRole("button", { name: "Advance Now" }).click();
    const next = page.getByRole("button", { name: "Next Ticket" });
    await expect(next).toBeVisible({ timeout: 60_000 });
    await next.click();
    await expect(page.getByTestId("sprite-box")).toBeVisible({ timeout: 20_000 });
    await expect(line.getByTestId("hero-place")).toHaveCount(4);
    await expect(line.locator('[data-testid="hero-place"][data-state="standing"]')).toHaveCount(4);
    await expect(line.locator(".ph-tag")).toHaveCount(0);
    await expect(page.getByTestId("downed-overlay")).toHaveCount(0);
    // Winning a ticket can level you up, and that text covers the boss.
    await expect(page.getByTestId("level-up-tag")).toHaveCount(0, { timeout: 30_000 });
    await checkAt(page, SIZES[0], "next ticket");
    await shoot(page, "revive-real-next-ticket-375x667");
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await phone.close();
  }
});
