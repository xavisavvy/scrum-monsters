---
phase: 60-new-class-combat-items
plan: 15
subsystem: server
tags: [server, balance, simulator]

requires:
  - phase: 60-new-class-combat-items
    provides: the Artificer's registration (60-05), the exposed boss (60-06), Weak Point applying it (60-11)
provides:
  - "computeBossMaxHp takes exposers; exposedFactor reads Weak Point's numbers (1.10, 1.20, capped at 1.25)"
  - "initializeCombat counts voters who have unlocked an exposing ability"
  - "CLASS_DPS.artificer = 6.8, held by server/sim/artificer.test.ts (21 cells)"
  - "60-BALANCE.md with the measured numbers"
affects: [60-18, 60-19]

tech-stack:
  added: []
  patterns:
    - A support ability's boss HP cost is read from its definition, not written a second time

key-files:
  created:
    - server/sim/artificer.test.ts
    - .planning/phases/60-new-class-combat-items/60-BALANCE.md
  modified:
    - server/domains/bossHp.ts
    - server/domains/bossHp.test.ts
    - server/domains/CombatManager.ts
    - server/domains/CombatManager.exposed.test.ts

key-decisions:
  - "CLASS_DPS.artificer is 6.8, below the measured 7.96, so that all 21 cells are in the band"
  - "baseDamage stays 18 and Weak Point stays +25% for 8 s on a 20 s cooldown"

requirements-completed: [AVAT-03]

duration: 18min
completed: 2026-12-31
---

# Phase 60 Plan 15: Artificer Balance Summary

**The boss now grows for players who can expose it, and all 21 measured Artificer cells are in the band with no exception, no wipes and no early kills.**

## Task Commits

1. **Task 1: boss HP factor for exposers** - `541a3b15` (feat)
2. **Task 2: measure, tune, record** - `5ccc100f` (feat)

Task 1's tests were written first and seen failing (5 failed, 27 passed). They share one commit with the code, because the pre-commit hook runs the full suite and would reject a failing-test commit.

## Measurements

The table and method are in `60-BALANCE.md`.

- Ranger method check: 18.71 against the recorded 18.79.
- Artificer solo: 7.96. At that value 19/21 cells passed (two-player Heisenbug and Meeting Lich missed).
- `CLASS_DPS.artificer` from 6.4 to 7.2 gave 21/21. 6.8 was taken; worst cell 2.7 points off.
- Three other seed sets at 200 seeds per cell: 21/21 each.
- Existing cells: 42/42.

## For later plans and the orchestrator

- **Two or more Artificers in a party of five or eight meet a tougher boss than other parties,** with about 6 to 10 points more HP left (measured with two of five and three of eight, no wipes). Without the factor those parties were on target. Their Weak Points are cast together in the simulator and do not stack, while the factor assumes they follow one another. The factor's values are the plan's, so they were not changed. Whether to lower the factor for a second Artificer is a call for the user; two-player Artificer pairs need it.
- Items are not simulated, so the Bomb and the other Supply Drop items are not in these numbers.

## Deviations from Plan

None to the code. Three files listed in the plan's `files_modified` were not touched (`shared/gameEvents.ts`, `shared/abilityTypes.ts`, `shared/abilityTypes.test.ts`, and also `server/domains/CombatManager.test.ts`), because tuning stopped at `CLASS_DPS` and base damage and the ability stayed as they were.

## Verification

All vitest runs used `VITEST_MAX_WORKERS=4`.

| Command | Result |
|---------|--------|
| `npx vitest run server/domains/bossHp.test.ts server/domains/CombatManager.exposed.test.ts server/sim/golden.test.ts server/sim/report.test.ts` (Task 1) | 4 files, 82 tests passed |
| `npm run check` (Task 1) | clean |
| `npx vitest run server/sim/artificer.test.ts` | 22 tests passed, 5.5 s |
| `npx vitest run server/sim shared/abilityTypes.test.ts server/domains/bossHp.test.ts server/domains/CombatManager.test.ts` | 10 files, 332 tests passed |
| `npm run sim -- --strict` | 42/42 cells on target |
| `git diff --stat` on golden.test.ts, report.ts, parties.ts | empty |
| `npm test` (pre-commit hook on `5ccc100f`) | 325 files, 5685 passed, 5 skipped |
| `npm run lint` | 0 errors, 75 warnings (none from lines this plan added) |
| `npm run lint:names` | passed |

## Not verified

- No live game or browser run. The factor is tested through `CombatManager` and the simulator.
- The Expert check uses a stand-in mastery manager, not `ClassMasteryManager` with stored XP.

## Self-Check: PASSED

`server/sim/artificer.test.ts` and `60-BALANCE.md` exist; commits `541a3b15` and `5ccc100f` are in `git log`.
