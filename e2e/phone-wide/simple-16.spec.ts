import { test } from "@playwright/test";
import { simpleTableTest } from "../helpers/simple-measure";

/**
 * Simple mode on a phone with 16 voters (Phase 66, D-21, D-22). Local only:
 * scripts/e2e/phone-wide.mjs simple-16.
 */
test.skip(!process.env.E2E_PHONE_WIDE);

simpleTableTest(16);
