import { expect, type Browser, type Page } from "@playwright/test";
import type { PhoneSize } from "./layout-checks";
import { expectFits, joinSimple, openSimpleGame, SIMPLE_SIZES, turnTo, UPRIGHT, type SimplePhone } from "./simple-measure";
import { castVote, revealCards, tapsCount } from "./simple-table";

/** Smaller than the sizes to check, but the UI-SPEC gives its seats ("Measured with 16 voters"). */
const SMALLEST: PhoneSize = { name: "360x560", width: 360, height: 560, notch: "none" };
const SIZES = [...SIMPLE_SIZES, SMALLEST];

type Seats = (size: PhoneSize) => { seats: number; more: string[] };
type State = "voting" | "voted" | "reopened" | "everyone in" | "discussion";

/**
 * One round with 16 voters, seen by a host who votes, a voter without rights and a
 * spectator, side by side (Phase 67). simple-16.spec.ts has the host's voting, voted
 * and discussion at the usual sizes, so here the host adds only the smallest one.
 * `seats` says who has a seat, where that is not everyone.
 */
export async function sixteenVoters(
  browser: Browser,
  { developers, qa, seats }: { developers: number; qa: number; seats?: (who: string, state: State) => Seats },
): Promise<void> {
  let voter!: SimplePhone;
  let spectator!: SimplePhone;
  const host = await openSimpleGame(browser, {
    developers, qa, minutes: 5, watchers: 0,
    joining: async (lobbyId) => {
      voter = await joinSimple(browser, lobbyId, "Vera Longname Here", "developers");
      spectator = await joinSimple(browser, lobbyId, "Wendy", "spectators");
      return { phones: [voter, spectator], developers: 1, qa: 0 };
    },
  });
  const phones = { host, voter, spectator };
  const fits = (state: State, viewers: Partial<Record<keyof typeof phones, readonly PhoneSize[]>>) =>
    Promise.all(
      Object.entries(viewers).map(([who, sizes]) =>
        expectFits(phones[who as keyof typeof phones].page, `${developers} and ${qa}, ${who} ${state}`, {
          voters: 16, sizes, seats: seats?.(who, state),
        }),
      ),
    );
  const line = (page: Page) => page.getByTestId("voted-line");
  try {
    host.voters.slice(0, 7).forEach((b) => b.vote(5));
    await expect(line(spectator.page)).toHaveText("Watching, waiting for 9", { timeout: 15_000 });
    await fits("voting", { host: [SMALLEST], voter: SIZES, spectator: SIZES });
    // Someone is behind "+N" only where the table has no room for a line of 44px for every two.
    await turnTo(host.page, SMALLEST);
    const table = (await host.page.getByTestId("table-area").boundingBox())!;
    const places = Math.floor(table.height / 44) * 2;
    await expect(host.page.getByTestId("more-seat")).toHaveCount(qa > 0 && Math.max(developers, qa) > places ? 1 : 0);

    for (const { page } of [host, voter]) {
      await turnTo(page, UPRIGHT);
      await castVote(page, "8");
    }
    await fits("voted", { host: [SMALLEST], voter: SIZES });
    for (const { page } of [host, voter]) {
      await line(page).tap();
      await expect(page.getByTestId("keep-vote")).toHaveText("Keep 8");
    }
    await fits("reopened", { host: SIZES, voter: SIZES });
    for (const { page } of [host, voter]) {
      await tapsCount(page);
      await page.getByTestId("keep-vote").tap();
    }

    host.voters.forEach((b) => b.vote(3));
    await expect(line(host.page)).toHaveText("You voted 8, everyone is in");
    await expect(line(voter.page)).toHaveText("You voted 8, waiting for the host");
    await fits("everyone in", { host: SIZES, voter: SIZES, spectator: SIZES });

    await turnTo(host.page, UPRIGHT);
    await revealCards(host.page);
    for (const { page } of [voter, spectator]) {
      await expect(page.getByTestId("phone-status")).toHaveText("Votes are in. Discuss.");
    }
    await fits("discussion", { host: [SMALLEST], voter: SIZES, spectator: SIZES });
  } finally {
    await host.end();
  }
}
