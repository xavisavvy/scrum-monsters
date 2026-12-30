import { test } from "@playwright/test";
import { sixteenVoters } from "../helpers/simple-sixteen";

/**
 * 16 voters, 8 in each team, for a host, a voter and a spectator (Phase 67).
 * Local only: scripts/e2e/phone-wide.mjs simple-16-even.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

test("8 Developers and 8 QA, for three viewers", async ({ browser }) => {
  test.setTimeout(240_000);
  await sixteenVoters(browser, { developers: 8, qa: 8 });
});
