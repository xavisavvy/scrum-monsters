---
phase: 59-new-bosses
plan: 10
subsystem: api
tags: [selection, gate, boss, dev-tools]

requires:
  - phase: 59-new-bosses (plan 06)
    provides: pickBoss, BossBehavior.unlockTicket and available
  - phase: 59-new-bosses (plan 04)
    provides: end screens that read CompletedTicket.bossSprite
provides:
  - "createBossFromTickets(tickets, participants, { ticketNumber, previousSprite, rng })"
  - "Ticket gate and no-repeat on both Battle creation paths"
  - "CompletedTicket.bossSprite set by closeTicket"
  - "server/devForceBoss.ts: getForcedBoss, resolveForcedBoss (DEV_FORCE_BOSS)"
affects: [59-11, 59-12, phase 59 walkthrough and verification]

tech-stack:
  added: []
  patterns:
    - "Local-only server overrides: NODE_ENV allowlist of development and test, read at call time"

key-files:
  created:
    - server/devForceBoss.ts
    - server/devForceBoss.test.ts
  modified:
    - server/bossFactory.ts
    - server/bossFactory.test.ts
    - server/domains/modes/battleProfile.ts
    - server/domains/modes/modes.test.ts
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - .env.example

key-decisions:
  - "createBossFromTickets supplies pickBoss's rng, defaulting to a wrapped Math.random"
  - "getForcedBoss stays pure; resolveForcedBoss adds the logging, once per value per server process"

requirements-completed: [BOSS-09, BOSS-10]

duration: 6min
completed: 2026-12-25
---

# Phase 59 Plan 10: Boss Selection and Beaten Boss Summary

**Battle bosses are now picked by ticket number with no boss on two tickets in a row, closed tickets record the boss that was beaten, and DEV_FORCE_BOSS forces one in local development.**

## Performance

- **Duration:** about 6 min
- **Started:** 2026-12-25T11:08Z
- **Completed:** 2026-12-25T11:14Z
- **Tasks:** 3
- **Files:** 9 (2 created, 7 modified)

## Task Commits

1. **Task 1: Gate and no-repeat on both creation paths** - `7bf80f71` (feat)
2. **Task 2: Record the beaten boss** - `08487f94` (feat)
3. **Task 3: Local-only boss override** - `c5934dce` (feat)

## Verification

| Check | Result |
|-------|--------|
| Full suite (pre-commit hook on `c5934dce`) | 231 files, 3703 passed, 3 skipped, no failures |
| `npm run check` | exit 0 |
| `npm run lint:names` | passed |
| `npx eslint` on the eight changed TypeScript files | 0 errors, 1 warning (`missingPicks` unused in EstimationManager.ts, a line this plan did not touch) |
| Task 1 tests before the code | 7 failed, as intended |
| Task 2 tests before the code | 1 failed (the Battle one); the Simple one passes with or without the code |
| Task 3 tests before the code | failed (module missing, forced-boss tests red) |
| `server/sim`, `server/test`, `simpleProfile.ts`, package files | unchanged |
| `git grep DEV_FORCE_BOSS -- client shared .github k8s "Dockerfile*" "docker-compose*"` | nothing |

No game was played and nothing was checked in a browser.

## Deviations from Plan

None to the behavior. Two additions:

- `resolveForcedBoss` wraps the pure `getForcedBoss` so the factory can log without making the check impure.
- The new boss-pick tests stub `DEV_FORCE_BOSS` empty, so a developer's own setting can't change their results. Older tests are unedited.

## TDD Gate Compliance

There are no separate `test(...)` commits. The pre-commit hook runs the full suite, so failing tests can't be committed with hooks on. Each task's tests were run failing before the code.

## Known Stubs

None.

## User Setup Required

None. To force a boss locally, set `DEV_FORCE_BOSS=<boss type>` in `.env` (`npm run dev` loads it) or in the shell. The type must be in the boss registry, so Heisenbug and Meeting Lich work only once their plans register them.

## Next Plan Readiness

Ready. A new boss gets the gate by setting `unlockTicket: 3`, and stays out of real games while `available: false`. `REQUIREMENTS.md`, `STATE.md` and `ROADMAP.md` were not updated.

## Self-Check: PASSED

The two created files exist, and `7bf80f71`, `08487f94` and `c5934dce` are in the branch history.
