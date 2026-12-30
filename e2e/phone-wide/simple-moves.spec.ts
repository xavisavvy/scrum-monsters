/* global getComputedStyle */
import { expect, test, type Page } from "@playwright/test";
import {
  boxOf, joinSimple, openSimpleGame, SIDEWAYS, SIMPLE_SIZES, turnTo, UPRIGHT, type SimplePhone,
} from "../helpers/simple-measure";
import { castVote, revealCards, tapsCount } from "../helpers/simple-table";

/**
 * What moves on the phone's Simple screen and what must not: turning, the
 * reveal and motion (67-UI-SPEC checks 6 and 7). Local only: scripts/e2e/phone-wide.mjs simple-moves.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

const card = (page: Page, option: string) => page.locator(`[data-testid="vote-button"][data-option="${option}"]`);

test("turning the phone keeps the pick, the host's number and an open panel", async ({ browser }) => {
  test.setTimeout(120_000);
  const game = await openSimpleGame(browser, { developers: 4, qa: 4 });
  const { page, voters, wire } = game;
  try {
    await card(page, "8").tap();
    await turnTo(page, SIDEWAYS);
    await expect(card(page, "8")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("vote-submit").tap();
    await expect.poll(() => wire.sent.filter((s) => s.event === "submit_score")).toEqual([{ event: "submit_score", data: { score: 8 } }]);

    voters.forEach((b, i) => b.vote(i % 2 ? 3 : 8));
    await expect(page.getByTestId("voted-line")).toHaveText("You voted 8, everyone is in");
    await revealCards(page);
    await page.getByTestId("use-nearest").first().tap();
    await page.getByTestId("change-vote").tap();
    await expect(page.getByTestId("keep-vote")).toBeVisible();
    await tapsCount(page);
    await page.locator(`[data-player-id="${voters[0].playerId}"]`).tap();
    await expect(page.getByTestId("player-panel")).toBeVisible();
    await turnTo(page, UPRIGHT);
    await expect(page.getByTestId("player-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("player-panel")).toBeHidden();
    await expect(card(page, "8")).toHaveAttribute("aria-pressed", "true");
    await tapsCount(page);
    await page.getByTestId("keep-vote").tap();
    await expect(page.getByTestId("use-nearest").first()).toHaveAttribute("aria-pressed", "true");
  } finally {
    await game.end();
  }
});

test("the table keeps its box through the reveal", async ({ browser }) => {
  test.setTimeout(120_000);
  let voter!: SimplePhone;
  let spectator!: SimplePhone;
  const game = await openSimpleGame(browser, {
    developers: 4, qa: 4,
    joining: async (lobbyId) => {
      voter = await joinSimple(browser, lobbyId, "Vera", "developers");
      spectator = await joinSimple(browser, lobbyId, "Wendy", "spectators");
      return { phones: [voter, spectator], developers: 1, qa: 0 };
    },
  });
  const pages = [game, voter, spectator].map((phone) => phone.page);
  const boxes = () =>
    Promise.all(pages.map(async (page) => {
      const found: string[] = [];
      for (const size of SIMPLE_SIZES) {
        await turnTo(page, size);
        found.push(`${size.name}: ${await boxOf(page, "table-area")}`);
      }
      return found;
    }));
  try {
    game.voters.forEach((b, i) => b.vote(i % 2 ? 3 : 8));
    await castVote(game.page, "8");
    await castVote(voter.page, "5");
    await expect(game.page.getByTestId("voted-line")).toHaveText("You voted 8, everyone is in");
    const before = await boxes();
    await revealCards(game.page);
    for (const page of pages) await expect(page.locator('[data-testid="simple-screen"][data-state="discussion"]')).toBeVisible();
    expect(await boxes()).toEqual(before);
  } finally {
    await game.end();
  }
});

interface Frame {
  t: number;
  discussion: boolean;
  box: string;
  flipping: boolean;
}

/** Writes down the table's box in every frame, until the page is asked for it. Runs in the page. */
function record() {
  const frames: Frame[] = [];
  Object.assign(window, { simpleFrames: frames });
  const look = () => {
    const { left, top, width, height } = document.querySelector('[data-testid="table-area"]')!.getBoundingClientRect();
    frames.push({
      t: performance.now(),
      discussion: document.querySelector('[data-testid="simple-screen"]')!.getAttribute("data-state") === "discussion",
      box: [left, top, width, height].map((n) => n.toFixed(1)).join(" "),
      flipping: [...document.querySelectorAll<HTMLElement>('[data-testid="phone-seat"] [data-state="revealed"] > div')].some(
        (el) => Number(/rotateY\(([\d.]+)deg/.exec(el.style.transform)?.[1] ?? 0) > 0,
      ),
    });
    if (frames.length < 1200) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

test("with motion on: open cards at the reveal, the pulse and the heroes", async ({ browser }) => {
  test.setTimeout(150_000);
  let voter!: SimplePhone;
  const game = await openSimpleGame(browser, {
    developers: 14, qa: 2, reducedMotion: "no-preference",
    joining: async (lobbyId) => {
      voter = await joinSimple(browser, lobbyId, "Vera", "developers", { reducedMotion: "no-preference" });
      return { phones: [voter], developers: 1, qa: 0 };
    },
  });
  const { page, voters } = game;
  const pages = [page, voter.page];
  try {
    for (const each of pages) {
      // Auto lowers the quality on a busy machine, and that stops the motion.
      await each.evaluate(async () => {
        const path = "/src/lib/settings/qualitySettings.ts";
        const { useQuality } = await import(/* @vite-ignore */ path);
        useQuality.getState().setChoice("high");
      });
    }

    await test.step("heroes stay in their seats, in rows and in pairs", async () => {
      for (const size of [UPRIGHT, SIDEWAYS]) {
        await turnTo(page, size);
        const { out, moved, shapes } = await page.evaluate(async () => {
          let worst = -Infinity;
          let lift = 0;
          const seats = [...document.querySelectorAll('[data-testid="phone-seat"]')];
          const start = new Map<Element, number>();
          for (const until = performance.now() + 1500; performance.now() < until; ) {
            await new Promise(requestAnimationFrame);
            for (const seat of seats) {
              const place = seat.getBoundingClientRect();
              const hero = seat.querySelector('[data-testid="seat-avatar-box"]')!.getBoundingClientRect();
              worst = Math.max(worst, place.top - hero.top, hero.bottom - place.bottom, place.left - hero.left, hero.right - place.right);
              if (!start.has(seat)) start.set(seat, hero.top);
              lift = Math.max(lift, Math.abs(hero.top - start.get(seat)!));
            }
          }
          return { out: worst, moved: lift, shapes: [...new Set(seats.map((s) => s.getAttribute("data-shape")))].sort() };
        });
        expect(shapes, size.name).toEqual(["pairs", "rows"]);
        expect(moved, `${size.name}: they do bob`).toBeGreaterThan(0.5);
        expect(out, `${size.name}: how far a hero leaves its seat`).toBeLessThanOrEqual(0.5);
      }
    });

    await test.step("the table has its final box before the first card flips", async () => {
      await turnTo(page, UPRIGHT);
      voters.forEach((b, i) => b.vote(i % 2 ? 3 : 8));
      await expect(page.locator('[data-testid="team-label"][data-team="developers"]')).toHaveText("Developers 12/14");
      for (const each of pages) {
        await expect(each.getByTestId("vote-button")).toHaveCount(11);
        await each.evaluate(record);
      }
      await tapsCount(page);
      await page.getByTestId("reveal-cards").tap();
      for (const each of pages) {
        await expect(each.locator('[data-testid="simple-screen"][data-state="discussion"]')).toBeVisible();
        await each.waitForTimeout(1500);
        const frames = await each.evaluate(() => (window as unknown as { simpleFrames: Frame[] }).simpleFrames);
        const changed = frames.findIndex((f) => f.discussion);
        const last = frames[frames.length - 1].box;
        expect(frames[changed - 1].box, "the open cards took room").not.toBe(last);
        const settled = frames.findIndex((f, i) => i >= changed && f.box === last);
        const flip = frames.findIndex((f) => f.flipping);
        const times = `settled after ${Math.round(frames[settled].t - frames[changed].t)} ms, first flip after ${Math.round((frames[flip]?.t ?? NaN) - frames[changed].t)} ms`;
        test.info().annotations.push({ type: "reveal", description: times });
        expect(frames[settled].t - frames[changed].t, times).toBeLessThanOrEqual(300);
        expect(flip, "a card does flip").toBeGreaterThan(-1);
        expect(flip, times).toBeGreaterThan(settled);
        expect([...new Set(frames.slice(settled).map((f) => f.box))], "and it stays").toEqual([last]);
      }
    });

    await test.step("the pulse stays on the screen", async () => {
      // On the next ticket, where everyone votes.
      voters.forEach((b) => b.revote(5));
      await voteAfterReveal(page);
      await voteAfterReveal(voter.page);
      await expect(page.getByTestId("round-main")).toHaveText("Advance Now");
      await tapsCount(page);
      await page.getByTestId("round-main").tap();
      await page.getByRole("button", { name: "Next Ticket" }).tap();
      await expect(page.getByTestId("vote-submit")).toBeVisible();
      voters.forEach((b) => b.vote(5));
      await expect(voter.page.getByTestId("vote-submit")).toBeVisible();
      await castVote(voter.page, "5");
      await castVote(page, "5");
      const reveal = page.getByTestId("reveal-cards");
      await expect(reveal).toHaveAttribute("data-pulse", "true");
      for (const size of [UPRIGHT, SIDEWAYS]) {
        await turnTo(page, size);
        const { out, looks } = await reveal.evaluate(async (button) => {
          let worst = -Infinity;
          const seen = new Set<string>();
          for (let i = 0; i < 30; i++) {
            await new Promise(requestAnimationFrame);
            for (const el of [button, button.querySelector(".psc-ring")!]) {
              const box = el.getBoundingClientRect();
              worst = Math.max(worst, -box.left, -box.top, box.right - window.innerWidth, box.bottom - window.innerHeight);
            }
            seen.add(getComputedStyle(button.querySelector(".psc-ring")!).opacity);
          }
          return { out: worst, looks: seen.size };
        });
        expect(looks, `${size.name}: it does pulse`).toBeGreaterThan(5);
        expect(out, `${size.name}: how far the pulse leaves the screen`).toBeLessThanOrEqual(0);
      }
    });
  } finally {
    await game.end();
  }
});

/** The first vote of someone who had not voted at the reveal. */
async function voteAfterReveal(page: Page): Promise<void> {
  await tapsCount(page);
  await page.getByTestId("change-vote").tap();
  await castVote(page, "5");
}
