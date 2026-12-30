import { test } from "@playwright/test";
import { sixteenVoters } from "../helpers/simple-sixteen";

/**
 * 16 voters, 14 and 2, for a host, a voter and a spectator (Phase 67).
 * Local only: scripts/e2e/phone-wide.mjs simple-16-uneven.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

test("14 Developers and 2 QA, for three viewers", async ({ browser }) => {
  test.setTimeout(240_000);
  await sixteenVoters(browser, {
    developers: 14,
    qa: 2,
    // 14 people two to a line need seven lines of 44px (67-UI-SPEC "Which shape, and how many
    // seats"). On short screens that leaves 11 seats and "+3", and 2 for QA.
    seats: (who, state) => (size) => {
      const cardsOpen = state === "voting" || state === "reopened";
      const short =
        size.name === "667x325" ||
        // Only the host has a row of buttons under the cards or the voted line.
        (who === "host" && (size.name === "375x548" || (size.name === "360x560" && cardsOpen)));
      return short ? { seats: 13, more: ["+3"] } : { seats: 16, more: [] };
    },
  });
});
