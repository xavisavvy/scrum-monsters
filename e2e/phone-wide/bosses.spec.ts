// bosses: bug-hydra, sprint-demon, deadline-dragon, tech-debt-golem, scope-creep-beast, heisenbug, meeting-lich
import { expect, test, type Page } from "@playwright/test";
import { BOSS_NAMES } from "../../shared/bossCopy";
import type { BossMechanicKind, BossType } from "../../shared/bossTypes";
import { checkLayout, PHONE_SIZES, type PhoneSize } from "../helpers/layout-checks";
import { openPhonePage, resizePhone } from "../helpers/phone";
import { beginBattle, createPhoneLobby, joinRaider, shoot, type Raider } from "../helpers/phone-battle";
import { toastsGone } from "../helpers/simple-table";

/**
 * Every boss on every phone size, while voting and after (66-27).
 *
 * The warnings and effects are put into the page's own store, which is where the
 * socket events put them, so no state waits on a boss's dice. No vote is sent,
 * so the server's boss never starts to attack. That the real boss raises them on
 * a phone is checked by e2e/new-bosses.spec.ts.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

const BOSS = (process.env.E2E_FORCED_BOSS || "bug-hydra") as BossType;
const SHOTS = new Set(["375x667", "667x375"]);
/** Long enough to be cut in the warning line, which is one line of 375px. */
const LONG_NAME = "Bartholomew Featheringstonehaugh";

interface Mechanic {
  name: string;
  warning?: { kind: BossMechanicKind; target: "you" | "other" | "both" };
  effect?: "silenced" | "phased_out";
  /** What the one warning line says. */
  line: RegExp;
}

/** Every status text of the warning order that each boss can cause. "Phase N of M" is the quiet state. */
const MECHANICS: Partial<Record<BossType, Mechanic[]>> = {
  heisenbug: [
    { name: "warning-phase-out", warning: { kind: "phase_out", target: "you" }, line: /^About to phase out$/ },
    { name: "phased-out", effect: "phased_out", line: /^Phased out \d+s$/ },
  ],
  "meeting-lich": [
    { name: "warning-silence-you", warning: { kind: "silence", target: "you" }, line: /^Silencing you$/ },
    { name: "warning-silence-other", warning: { kind: "silence", target: "other" }, line: /^Silencing Bartholome…$/ },
    { name: "warning-drain-both", warning: { kind: "drain", target: "both" }, line: /^Draining everyone$/ },
    { name: "warning-drain-other", warning: { kind: "drain", target: "other" }, line: /^Draining Bartholome…$/ },
    { name: "silenced", effect: "silenced", line: /^Silenced \d+s$/ },
  ],
};

/** Sets or clears a mechanic in the page's store (the dev server serves its module). */
async function apply(page: Page, mechanic: Mechanic | null, otherId: string): Promise<void> {
  await page.evaluate(
    async ({ warning, effect, otherId }) => {
      const path = "/src/lib/stores/useGameState.tsx";
      const { useGameState, BOSS_EFFECT_KEY } = await import(/* @vite-ignore */ path);
      const state = useGameState.getState();
      state.clearSpecialWarning();
      useGameState.setState({ activeEffects: {} });
      if (warning) {
        const you = state.currentPlayer.id;
        state.setSpecialWarning(
          {
            id: "e2e-warning",
            kind: warning.kind,
            targetIds: warning.target === "you" ? [you] : warning.target === "other" ? [otherId] : [you, otherId],
            percent: 25,
            effectDurationMs: 5000,
            bossType: "",
          },
          600_000,
        );
      }
      if (effect) {
        state.applyEffect(effect === "phased_out" ? BOSS_EFFECT_KEY : state.currentPlayer.id, {
          effectType: effect,
          value: 0,
          durationMs: 600_000,
          remainingMs: 600_000,
        });
      }
    },
    { warning: mechanic?.warning ?? null, effect: mechanic?.effect ?? null, otherId },
  );
}

/** Shows the voted state without a vote, which would start the boss's clock. */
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

/** Every marked box on screen, in page order. */
const boxes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid="phone-battle"] [data-testid]')]
      // The wrapper jitters as a phase-out is announced; it is inside the sprite box.
      .filter((el) => el.dataset.testid !== "boss-phase-wrapper")
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${el.dataset.testid} ${[r.x, r.y, r.width, r.height].map(Math.round).join(" ")}`;
      }),
  );

/** UI-SPEC: the whole picture is inside the sprite box, in its own proportions, and the name is one line. */
async function expectBossDrawn(page: Page, label: string): Promise<void> {
  // The largest picture is 3MB and can still be on its way when the battle shows.
  await expect(page.getByTestId("sprite-box").locator("img.pb-boss")).toHaveJSProperty("complete", true, {
    timeout: 15_000,
  });
  const drawn = await page.getByTestId("sprite-box").evaluate((box) => {
    const img = box.querySelector<HTMLImageElement>("img.pb-boss")!;
    const inner = img.getBoundingClientRect();
    const outer = box.getBoundingClientRect();
    const name = document.querySelector<HTMLElement>('[data-testid="boss-name"]')!;
    const range = document.createRange();
    range.selectNodeContents(name);
    return {
      loaded: img.complete && img.naturalWidth > 0,
      fit: window.getComputedStyle(img).objectFit,
      out: Math.max(outer.left - inner.left, outer.top - inner.top, inner.right - outer.right, inner.bottom - outer.bottom),
      width: inner.width,
      height: inner.height,
      nameLines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
      nameCut: name.scrollWidth - name.clientWidth,
      name: name.textContent,
    };
  });
  expect(drawn.loaded, `${label}: the boss picture loaded`).toBe(true);
  // `contain` keeps the proportions and keeps the picture inside its element.
  expect(drawn.fit, label).toBe("contain");
  expect(drawn.out, `${label}: the picture sticks out of the sprite box`).toBeLessThanOrEqual(0.5);
  expect(Math.min(drawn.width, drawn.height), `${label}: the picture has a size`).toBeGreaterThan(60);
  expect(drawn.name, label).toBe(BOSS_NAMES[BOSS]);
  expect(drawn.nameLines, `${label}: name lines`).toBe(1);
  expect(drawn.nameCut, `${label}: the name is cut`).toBeLessThanOrEqual(0);
}

async function check(page: Page, size: PhoneSize, state: string): Promise<void> {
  await expect(async () => {
    expect(await checkLayout(page, { state: `${state} ${size.name}` })).toEqual([]);
  }).toPass({ timeout: 3_000 });
}

test(`${BOSS}: voting, voted and its warnings at every phone size`, async ({ browser }) => {
  test.setTimeout(120_000);
  const phone = await openPhonePage(browser, PHONE_SIZES[0]);
  const { page } = phone;
  const raiders: Raider[] = [];
  try {
    const lobbyId = await createPhoneLobby(page);
    // A second voter, so a warning can name someone else.
    raiders.push(await joinRaider(lobbyId, LONG_NAME));
    await beginBattle(page, ["BOSS-1"]);
    // The new bosses open with an intro card, which closes by itself.
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId("hero-place")).toHaveCount(2);
    await toastsGone(page);
    const warningLine = page.getByTestId("warning-line");

    for (const voted of [false, true]) {
      await setVoted(page, voted);
      const state = voted ? "voted" : "voting";
      for (const size of PHONE_SIZES) {
        await resizePhone(page, size);
        await apply(page, null, raiders[0].id);
        await expect(warningLine).toHaveText(/^Phase 1 of \d+$/);
        await check(page, size, state);
        await expectBossDrawn(page, `${state} ${size.name}`);
        if (SHOTS.has(size.name)) await shoot(page, `${BOSS}-${size.name}-${state}`);
        const quiet = await boxes(page);

        for (const mechanic of MECHANICS[BOSS] ?? []) {
          const label = `${state} ${mechanic.name}`;
          await apply(page, mechanic, raiders[0].id);
          await expect(warningLine, label).toHaveText(mechanic.line);
          await expect(page.getByTestId("boss-phase-wrapper"), label).toHaveCSS(
            "opacity",
            mechanic.effect === "phased_out" ? "0.35" : "1",
          );
          await check(page, size, label);
          await expectBossDrawn(page, `${label} ${size.name}`);
          // A warning appearing moves nothing by even 1px. Silenced and phased
          // out lock buttons, but leave them where they are.
          expect(await boxes(page), `${label} ${size.name}: something moved`).toEqual(quiet);
          if (SHOTS.has(size.name)) await shoot(page, `${BOSS}-${size.name}-${state}-${mechanic.name}`);
        }
      }
    }
    expect(phone.sent.filter((name) => /attack|submit_score/.test(name))).toEqual([]);
  } finally {
    raiders.forEach((r) => r.socket.disconnect());
    await phone.close();
  }
});
