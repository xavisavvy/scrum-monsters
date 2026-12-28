import { test } from "@playwright/test";
import { simpleTableTest } from "../helpers/simple-measure";

/**
 * Simple mode on a phone with 8 voters (Phase 66, D-21, D-22). Local only:
 * scripts/e2e/phone-wide.mjs simple.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

simpleTableTest(8);
