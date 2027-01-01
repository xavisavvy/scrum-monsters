---
phase: 60-new-class-combat-items
plan: 09
subsystem: testing
tags: [server, combos, mastery, database, ci]

requires:
  - phase: 60-new-class-combat-items
    provides: the artificer class and its two abilities (60-05), combo damage reported as the boss took it (60-06)
provides:
  - "field_upgrade, the sixth and last entry of CLASS_COMBOS (208 damage, 25 s cooldown)"
  - tier tests for the Artificer
  - a Postgres round trip for artificer mastery, run in CI by validate-migrations
affects: [60-14, 60-15, 60-19]

tech-stack:
  added: []
  patterns:
    - A test that writes to a database takes its own TEST_DATABASE_URL and asks the driver which hosts it would connect to
    - The CI step reads the vitest JSON report and fails when any test was skipped

key-files:
  created:
    - server/storage.classMastery.pg.test.ts
  modified:
    - shared/comboTypes.ts
    - server/domains/ComboManager.test.ts
    - server/domains/ClassMasteryManager.test.ts
    - .github/workflows/ci.yml

key-decisions:
  - "The localhost check uses the postgres driver's parsed hosts, because new URL reads some URLs differently (?host=, #@)"

requirements-completed: [AVAT-04]

duration: 25min
completed: 2026-12-31
---

# Phase 60 Plan 09: Field Upgrade and Mastery Proof Summary

**The Artificer has its own combo, Field Upgrade (208 damage with a Rogue, Monk or Warrior), and CI now proves against real Postgres that its mastery saves and loads with the existing schema.**

**Production saves mastery for nobody until sign-in (Auth0) is turned on there (D-22).** Nothing here was seen working in production.

## Task Commits

1. **Task 1: Field Upgrade and the mastery tiers** - `0f590c7a` (feat)
2. **Task 2: Postgres proof and its CI step** - `1bdde2b9` (test)

## What was built

- `field_upgrade` is appended to `CLASS_COMBOS`: base 130, multiplier 1.6, cooldown 25000 ms, `gear_burst`. The five other entries are unchanged (the diff of `shared/comboTypes.ts` has no removed lines), so they keep priority.
- Nothing on the client switches on a combo's `visualEffect`. A search of `client/src` shows it is only stored (`eventHandlers.ts`, `useComboState.tsx`, `useGameState.tsx`). The one lookup by `visualEffect`, in `BossTelegraph.tsx`, is for boss telegraphs.
- Tests cover the three partners, the other seven classes and two Artificers, Crushing Assault priority, Supply Drop, and the tiers at 999, 1000 and 5000 XP through `canUseClassAbility`.
- `server/storage.classMastery.pg.test.ts` saves an artificer row twice through `PgStorage`, expects one row with the second values, and loads it into a new `ClassMasteryManager`. It deletes its user afterwards (the rows cascade).
- `validate-migrations` has a new step, "Prove class mastery persists", right after the migrations. No new secret, permission or action.

## Verification

All on this machine, `VITEST_MAX_WORKERS=3`.

| Command | Result |
|---|---|
| `npx vitest run server/domains/ComboManager.test.ts server/domains/ClassMasteryManager.test.ts` before the combo | 5 failed, 76 passed |
| same, after | 81 passed |
| `npm run db:migrate`, then `npx vitest run server/storage.classMastery.pg.test.ts` with `TEST_DATABASE_URL` at a throwaway `postgres:16-alpine` | 9 passed, 0 skipped |
| the CI step's own script, with the database | exit 0, "passed 9, skipped 0" |
| the CI step's own script, without the variable | exit 1, "passed 7, skipped 2" |
| `npm test` (pre-commit hook of `1bdde2b9`) | 320 files passed, 5591 tests passed, 5 skipped |
| `npm run check` | pass |
| `npm run lint` | 0 errors, 75 warnings |
| `npm run lint:names` | pass |
| `ci.yml` parsed with `js-yaml` | parses, new step follows "Apply migrations to fresh database" |

`migrations/` and `shared/schema.ts` are unchanged. The container (`sm-60-09-pg-22841`) and its anonymous volume were removed; no other container or volume was touched.

## TDD Gate Compliance

There is no separate `test(...)` RED commit: the pre-commit hook runs the full suite, so a failing test can't be committed. The combo tests were run and failed before the combo was added. The tier tests passed from the start, because tiers are generic for every class and 60-05 had registered the Artificer. The Postgres test also needed no product change.

## Deviations from Plan

None. The plan was executed as written.

## Not verified

- The CI step has not run on GitHub Actions. Its script was run locally in Git Bash, not on a Linux runner.
- Field Upgrade was not seen in a live game.

## Self-Check: PASSED
