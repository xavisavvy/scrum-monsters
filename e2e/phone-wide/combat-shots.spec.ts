import { expect, test, type Locator, type Page } from "@playwright/test";
import { PHONE_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { confirmAvatar } from "../helpers/lobby-flow";
import { openPhonePage, resizePhone } from "../helpers/phone";
import {
  BASE, beginBattle, checkAt, createPhoneLobby, dropRingShots, joinRaider, shoot, type Raider,
} from "../helpers/phone-battle";
import { seedName, seedTutorialSeen } from "../helpers/solo-battle";

/** Where other screens draw shots and emote bubbles from (66-22). */
test.skip(!process.env.E2E_PHONE_WIDE);

/**
 * A shot is first seen a few frames into its flight. The other places it could
 * start from (the middle of the boss box, the relayed point) are far further off.
 */
const SHOT_START = 70;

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

async function tapMiddle(page: Page, target: Locator): Promise<void> {
  const box = (await target.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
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

test("shots and bubbles start at the hero, or at +N", async ({ browser }) => {
  test.setTimeout(200_000);
  const phone = await openPhonePage(browser, PHONE_SIZES[0]);
  const { page } = phone;
  await dropRingShots(page);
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
    // Enough that some stand behind +N at every size.
    for (let i = 1; i <= 10; i++) raiders.push(await joinRaider(lobbyId, `Raider ${i}`));
    await beginBattle(page, ["FIGHT-1"]);
    const sprite = page.getByTestId("sprite-box");
    await expect(sprite).toBeVisible();

    // The desktop screen starts the phone player's shot at that hero.
    await resizePhone(page, PHONE_SIZES[0]);
    const hero = desktop.locator("div.cursor-crosshair[data-damaged]").filter({ has: desktop.getByText("Host", { exact: true }) });
    await expect(hero).toBeVisible();
    await watchShots(desktop);
    expect(await shotDistance(desktop, hero, () => tapMiddle(page, sprite))).toBeLessThan(SHOT_START);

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
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await context.close();
    await phone.close();
  }
});
