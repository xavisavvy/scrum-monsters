import { expect, test, type Locator, type Page } from "@playwright/test";
import { PHONE_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openPhonePage, resizePhone } from "../helpers/phone";
import {
  BASE, beginBattle, checkAt, createPhoneLobby, emitFrom, joinRaider, shoot, type Raider,
} from "../helpers/phone-battle";
import { seedName, seedTutorialSeen } from "../helpers/solo-battle";

/**
 * Tap to attack, other players' shots and emote bubbles (66-22).
 *
 * The boss's ring shots are kept from the phone: how they hurt a phone player is
 * waiting for a balance decision, so nothing here counts hits or health lost.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

/**
 * A shot is first seen a few frames into its flight. The other places it could
 * start from (the middle of the boss box, the relayed point) are far further off.
 */
const SHOT_START = 70;

interface Sent {
  player_projectile: number;
  attack_boss: number;
}

/** Counts what the page sends, and drops the boss's ring shots on their way in. */
async function tapWire(page: Page): Promise<() => Sent> {
  const names: string[] = [];
  await page.routeWebSocket(/socket\.io/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const event = /^42\["([^"]+)"/.exec(String(message))?.[1];
      if (event) names.push(event);
      server.send(message);
    });
    server.onMessage((message) => {
      if (!String(message).startsWith('42["boss_ring_attack"')) ws.send(message);
    });
  });
  const of = (name: string) => names.filter((n) => n === name).length;
  return () => ({ player_projectile: of("player_projectile"), attack_boss: of("attack_boss") });
}

/** Remembers where each new shot on the page was first drawn, as its centre. */
async function watchShots(page: Page): Promise<void> {
  await page.evaluate(() => {
    const starts: { x: number; y: number }[] = [];
    (window as unknown as { shots: typeof starts }).shots = starts;
    new MutationObserver((records) => {
      for (const node of records.flatMap((r) => [...r.addedNodes])) {
        if (!(node instanceof HTMLElement)) continue;
        for (const el of [node, ...node.querySelectorAll<HTMLElement>(".text-6xl")]) {
          const at = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(el.style.transform);
          if (el.classList.contains("text-6xl") && at) starts.push({ x: Number(at[1]) + 30, y: Number(at[2]) + 30 });
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
}

/** Waits for one new shot and returns how far it started from the centre of `from`. */
async function shotDistance(page: Page, from: Locator, fire: () => void | Promise<void>): Promise<number> {
  const read = () => page.evaluate(() => (window as unknown as { shots: { x: number; y: number }[] }).shots);
  const before = (await read()).length;
  await fire();
  await expect.poll(async () => (await read()).length).toBeGreaterThan(before);
  const start = (await read())[before];
  const box = (await from.boundingBox())!;
  return Math.hypot(start.x - (box.x + box.width / 2), start.y - (box.y + box.height / 2));
}

const bossHp = async (page: Page) =>
  Number(await page.getByTestId("boss-hp").locator("[aria-valuenow]").getAttribute("aria-valuenow"));

async function tapMiddle(page: Page, target: Locator): Promise<void> {
  const box = (await target.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** The middle and near each corner: each is one shot, one attack and less boss health. */
async function tapsAttack(page: Page, sent: () => Sent, label: string): Promise<void> {
  // A toast rests over the top of the boss and takes the taps on it.
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });
  const box = (await page.getByTestId("sprite-box").boundingBox())!;
  const spots = [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]];
  for (const [across, down] of spots) {
    const before = sent();
    const hp = await bossHp(page);
    await page.touchscreen.tap(box.x + 6 + across * (box.width - 12), box.y + 6 + down * (box.height - 12));
    const at = `${label} tap at ${across},${down}`;
    await expect.poll(sent, { message: at }).toEqual({
      player_projectile: before.player_projectile + 1,
      attack_boss: before.attack_boss + 1,
    });
    await expect.poll(() => bossHp(page), { message: `${at}: boss health` }).toBeLessThan(hp);
  }
}

/** Taps everything else; the ones that open something are closed again. */
async function tapsElsewhere(page: Page, sent: () => Sent, voted: boolean, label: string): Promise<void> {
  const before = sent();
  const targets = [
    page.getByTestId("boss-name"),
    page.getByTestId("boss-hp"),
    page.getByTestId("warning-line"),
    page.getByTestId("hero-place").first(),
    page.getByTestId("phone-bar"),
    ...(voted
      ? [page.getByTestId("action-button").first(), page.getByTestId("action-button").last(), page.getByTestId("voted-line")]
      : [page.getByTestId("ticket-row"), page.getByTestId("vote-button").first()]),
  ];
  for (const target of targets) {
    await tapMiddle(page, target);
    // Close a dialog or popover, so the next tap lands on its own target.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // A shot is sent the moment it is fired, so the culprit is this target.
    await page.waitForTimeout(150);
    expect(sent().player_projectile, `${label}: a tap on ${await target.getAttribute("data-testid")} shot`).toBe(
      before.player_projectile,
    );
  }
  // Longer than a shot's flight.
  await page.waitForTimeout(900);
  expect(sent(), `${label}: a tap outside the boss shot or attacked`).toEqual(before);
}

async function emoteInside(page: Page, raider: Raider, message: string, size: PhoneSize): Promise<Locator> {
  raider.socket.emit("battle_emote", { message, x: 0, y: 0 });
  const bubble = page.getByTestId("emote-bubble").filter({ hasText: message });
  await expect(bubble).toBeVisible();
  const box = (await bubble.boundingBox())!;
  expect(box.x, `${size.name}: bubble left`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${size.name}: bubble top`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${size.name}: bubble right`).toBeLessThanOrEqual(size.width);
  expect(box.y + box.height, `${size.name}: bubble bottom`).toBeLessThanOrEqual(size.height);
  return bubble;
}

test("a tap on the boss attacks, a tap anywhere else does not", async ({ browser }) => {
  test.setTimeout(300_000);
  const phone = await openPhonePage(browser, PHONE_SIZES[0]);
  const { page } = phone;
  const sent = await tapWire(page);
  const context = await browser.newContext({
    baseURL: BASE(),
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  const desktop = await context.newPage();
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    await seedTutorialSeen(desktop);
    await seedName(desktop, "Desk");
    await desktop.goto(`/join/${lobbyId}`);
    await confirmAvatar(desktop);
    // Enough that some stand behind +N at every size. None of them votes.
    for (let i = 1; i <= 10; i++) raiders.push(await joinRaider(lobbyId, `Raider ${i}`));
    await beginBattle(page, ["FIGHT-1"]);
    const sprite = page.getByTestId("sprite-box");
    await expect(sprite).toBeVisible();

    for (const size of PHONE_SIZES) {
      await resizePhone(page, size);
      await expect(page.getByTestId("hero-overflow")).toBeVisible();
      await tapsAttack(page, sent, `${size.name} voting`);
      await tapsElsewhere(page, sent, false, `${size.name} voting`);
    }

    // The desktop screen starts the phone player's shot at that hero.
    await resizePhone(page, PHONE_SIZES[0]);
    const hero = desktop.locator("div.cursor-crosshair[data-damaged]").filter({ has: desktop.getByText("Host", { exact: true }) });
    await expect(hero).toBeVisible();
    await watchShots(desktop);
    expect(await shotDistance(desktop, hero, () => tapMiddle(page, sprite))).toBeLessThan(SHOT_START);
    await context.close();

    // A turn of the phone right after a tap breaks neither that shot nor the next.
    await page.waitForTimeout(900);
    const beforeTurn = sent();
    await tapMiddle(page, sprite);
    await resizePhone(page, PHONE_SIZES[1]);
    await tapMiddle(page, sprite);
    await expect.poll(sent).toEqual({
      player_projectile: beforeTurn.player_projectile + 2,
      attack_boss: beforeTurn.attack_boss + 2,
    });

    // The keyboard attacks once.
    const beforeKey = sent();
    await sprite.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1_200);
    expect(sent()).toEqual({
      player_projectile: beforeKey.player_projectile + 1,
      attack_boss: beforeKey.attack_boss + 1,
    });

    // A shot and an emote by a hero behind +N start at that button.
    await watchShots(page);
    for (const size of PHONE_SIZES) {
      // The hero line follows a turn a frame later; read who is in it once it has.
      await checkAt(page, size, "before emotes");
      const more = page.getByTestId("hero-overflow");
      await expect(more).toBeVisible();
      const places = page.getByTestId("hero-place");
      const shown = await places.evaluateAll((els) => els.map((el) => el.getAttribute("data-player-id")));
      const hidden = raiders.find((r) => !shown.includes(r.id))!;
      const seen = raiders.find((r) => shown.includes(r.id))!;

      const distance = await shotDistance(page, more, () => {
        hidden.socket.emit("player_projectile", { startX: 10, startY: 10, targetX: 50, targetY: 40, emoji: "*" });
      });
      expect(distance, `${size.name}: shot from behind +N`).toBeLessThan(SHOT_START);

      const bubble = await emoteInside(page, hidden, `Behind ${size.name}`, size);
      await expect(bubble).toContainText("Raider");
      const [b, m] = [(await bubble.boundingBox())!, (await more.boundingBox())!];
      expect(b.y + b.height, `${size.name}: bubble above +N`).toBeLessThanOrEqual(m.y + m.height / 2);
      // Over the button, or pushed in from the edge of the screen.
      expect(b.x, `${size.name}: bubble at +N`).toBeLessThanOrEqual(m.x + m.width);
      expect(b.x + b.width, `${size.name}: bubble at +N`).toBeGreaterThanOrEqual(m.x);
      await emoteInside(page, seen, `A longer emote from a hero in the line at ${size.name}, to wrap`, size);
      await checkAt(page, size, "emotes");
      await shoot(page, `emotes-${size.name}`);
      await expect(page.getByTestId("emote-bubble")).toHaveCount(0, { timeout: 10_000 });
    }

    // After voting: the vote panel is gone and the boss still takes taps.
    await resizePhone(page, PHONE_SIZES[0]);
    await page.getByRole("button", { name: "5", exact: true }).tap();
    await page.getByTestId("vote-submit").tap();
    for (const size of PHONE_SIZES) {
      await resizePhone(page, size);
      await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", "voted");
      await tapsAttack(page, sent, `${size.name} voted`);
      await tapsElsewhere(page, sent, true, `${size.name} voted`);
    }

    // Reveal is over in a moment, so it is set on the page first; then the real discussion.
    await resizePhone(page, PHONE_SIZES[0]);
    const quiet = sent();
    await page.evaluate(async () => {
      const path = "/src/lib/stores/useGameState.tsx";
      const { useGameState } = await import(/* @vite-ignore */ path);
      const { currentLobby, setLobby } = useGameState.getState();
      setLobby({ ...currentLobby, gamePhase: "reveal" });
    });
    await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", "reveal");
    await tapMiddle(page, sprite);
    await page.keyboard.press("Escape");
    await emitFrom(page, "force_reveal");
    await expect(page.getByTestId("phone-battle")).toHaveAttribute("data-state", "discussion", { timeout: 20_000 });
    for (const size of PHONE_SIZES) {
      await resizePhone(page, size);
      await tapMiddle(page, sprite);
    }
    await page.waitForTimeout(900);
    expect(sent(), "a tap in reveal or discussion shot or attacked").toEqual(quiet);
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await context.close();
    await phone.close();
  }
});
