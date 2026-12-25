---
phase: 59-new-bosses
plan: 01
subsystem: testing
tags: [simulator, combat, regression, balance]

requires:
  - phase: 55.1-live-playtest-fixes
    provides: class-aware boss HP and the voting-round simulator profile
provides:
  - simulator that runs one boss attack loop and one modifier loop per fight
  - golden table of the five original bosses (30 literal rows)
  - CORRECTED_MEDIANS, targetMedian, BALANCE_RULE and isCellOnTarget in server/sim/report.ts
affects: [59-03, 59-08, 59-17, boss tuning plans]

tech-stack:
  added: []
  patterns:
    - literal golden tables instead of Vitest snapshots

key-files:
  created:
    - server/sim/golden.test.ts
  modified:
    - server/domains/CombatManager.ts
    - server/domains/bossHp.ts
    - server/sim/runFight.ts
    - server/sim/fight.test.ts
    - server/sim/report.ts
    - server/sim/report.test.ts
    - server/sim/cli.ts

key-decisions:
  - "The five bosses keep their HP and damage; CI pins their corrected medians (D-25)"
  - "--strict is only valid at 30 seeds, because the pins were measured there"

requirements-completed: [BOSS-07, BOSS-08]

duration: 9min
completed: 2026-12-25
---

# Phase 59 Plan 01: Solid ground before the refactor Summary

**The simulator now plays one boss attack loop per fight, the five original bosses are recorded in a 30-row golden table, and CI pins their corrected medians in place of the 10-30% band.**

## Performance

- **Duration:** about 9 min
- **Completed:** 2026-12-25
- **Tasks:** 3
- **Files modified:** 8 (1 created, 7 modified)

## Task Commits

1. **Task 1: Branch check and the leave-during-a-warning crash** - no commit (nothing to change, see below)
2. **Task 2: Fix the simulator clock and record the golden table**
   - `b921cf72` fix(game): run one boss attack loop per simulated fight
   - `4a728a9b` test(game): record golden fights of the five original bosses
3. **Task 3: Replace the 10-30% band with pinned medians** - `1ac9366b` test(game)

## Task 1: which path was taken

The hotfix (PR 317, `b3bad01c`) is on `origin/main`. `git fetch origin` showed nothing on `origin/main` that was missing from the base, so no merge was needed. The hotfix and its two tests are kept as merged. They already cover both behaviors in the plan (one of several targets leaves; the only target leaves), so no case was added. With the `players.has(targetId)` line commented out, both tests fail; the line was then restored. `main` got no commit from this plan.

## Measured medians (boss HP left, 30 seeds)

| Boss | 2p bal | 2p rand | 5p bal | 5p rand | 8p bal | 8p rand |
|---|---|---|---|---|---|---|
| Bug Hydra | 0.3300 | 0.3278 | 0.4785 | 0.4844 | 0.5507 | 0.6199 |
| Sprint Demon | 0.3246 | 0.3278 | 0.4793 | 0.4844 | 0.5506 | 0.6199 |
| Deadline Dragon | 0.3342 | 0.3278 | 0.4766 | 0.4844 | 0.5508 | 0.6199 |
| Tech Debt Golem | 0.3330 | 0.3278 | 0.4775 | 0.4844 | 0.5513 | 0.6199 |
| Scope Creep Beast | 0.3246 | 0.3278 | 0.4787 | 0.4844 | 0.5494 | 0.6199 |

All are inside the plan's ranges. Early-kill and wipe rates are 0 in every cell.

All 30 golden fights (no round limit) end in a win, taking 51.8 s to 87.5 s.

## Verification

- `npm test` (run by the pre-commit hook on the last code commit): 220 files, 3302 passed, 3 skipped
- `npm run check`: exit 0
- `npm run sim -- --seeds 30 --strict`: exit 0, 30/30 cells on target
- `npm run sim -- --quick --strict`: exit 2, message names 30 seeds
- The one-attack-loop test fails with the old guard and `SIM_EPOCH_MS = 0` (5 loops instead of 1)
- `server/domains/bossHp.ts` diff is comments only; nothing under `boss-definitions` changed

## Deviations from Plan

**1. [Rule 3 - Blocking] The old band test was marked `it.fails` for two commits**
- **Found during:** Task 2
- **Issue:** The clock fix puts all cells outside the 10-30% band, and the pre-commit hook runs the full suite, so Task 2 could not be committed with hooks on.
- **Fix:** `b921cf72` marks that test `it.fails` with a comment. `1ac9366b` replaces it with the pinned-median test, so nothing is left marked.
- **Files modified:** server/sim/fight.test.ts

**2. Task 1 has no commit of its own**, because the merged hotfix already covers it.

## Notes for later plans

- As the plan specifies, `isCellOnTarget` judges a pinned boss on its median only. Early-kill and wipe limits apply to unpinned bosses. The old band test also checked those rates for the five.
- `docs/contributing/NEW_BOSSES.md` section 7 still describes the loop bug and the 10-30% target. It was left alone; 59-17 covers that document.

## Known Stubs

None.

## Self-Check: PASSED

`server/sim/golden.test.ts` exists; `b921cf72`, `4a728a9b` and `1ac9366b` are in the log.
