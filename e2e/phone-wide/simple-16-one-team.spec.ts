import { test } from "@playwright/test";
import { sixteenVoters } from "../helpers/simple-sixteen";

/**
 * 16 voters, all in one team, for a host, a voter and a spectator (Phase 67).
 * Local only: scripts/e2e/phone-wide.mjs simple-16-one-team.
 */
test.skip(!process.env.E2E_PHONE_WIDE);
test.use({ actionTimeout: 20_000 });

test("16 Developers and nobody in QA, for three viewers", async ({ browser }) => {
  test.setTimeout(240_000);
  await sixteenVoters(browser, { developers: 16, qa: 0 });
});
