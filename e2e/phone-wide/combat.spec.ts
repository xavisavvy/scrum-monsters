import { expect, test, type Locator, type Page } from "@playwright/test";
import { PHONE_SIZES } from "../helpers/layout-checks";
import { openPhonePage, resizePhone } from "../helpers/phone";
import {
  beginBattle, createPhoneLobby, dropRingShots, emitFrom, joinRaider, type Raider, type Sent,
} from "../helpers/phone-battle";

/**
 * Tap to attack (66-22). Other players' shots are in combat-shots.spec.ts.
 *
 * The boss's ring shots are kept from the phone: how they hurt a phone player is
 * waiting for a balance decision, so nothing here counts hits or health lost.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

const bossHp = async (page: Page) =>
  Number(await page.getByTestId("boss-hp").locator("[aria-valuenow]").getAttribute("aria-valuenow"));

async function tapMiddle(page: Page, target: Locator): Promise<void> {
  const box = (await target.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** The middle and near each corner: each is one shot, one attack and less boss health. */
async function tapsAttack(page: Page, sent: () => Sent, label: string): Promise<void> {
  // A toast rests over the top of the boss and takes the taps on it. One under
  // the pointer never times out, so move the pointer away first.
  await page.mouse.move(0, 0);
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

test("a tap on the boss attacks, a tap anywhere else does not", async ({ browser }) => {
  test.setTimeout(300_000);
  const phone = await openPhonePage(browser, PHONE_SIZES[0]);
  const { page } = phone;
  const sent = await dropRingShots(page);
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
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
    await phone.close();
  }
});
