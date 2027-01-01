---
phase: 60-new-class-combat-items
plan: 03
subsystem: testing
tags: [server, simulator, balance]

requires: []
provides:
  - "SIM_CLASS_POOL: the simulator's random parties draw only from the original ten classes"
  - "medianClassDps: an unknown class counts as the median of the original ten"
affects: [artificer registration, artificer balance tests]

tech-stack:
  added: []
  patterns: ["Balance baselines use literal class lists, not the live registry"]

key-files:
  created: [server/sim/parties.test.ts]
  modified: [server/sim/parties.ts, server/domains/bossHp.ts, server/domains/bossHp.test.ts]

key-decisions:
  - "The median is exposed as medianClassDps(table) so the behavior with extra entries can be tested; the id list stays local to bossHp.ts"

requirements-completed: [AVAT-03]

duration: 12min
completed: 2026-12-31
---

# Phase 60 Plan 03: Frozen simulator pool and median DPS Summary

**The simulator's random parties and the unknown-class median DPS are now computed from literal lists of the original ten classes, so adding an 11th class can't shift them.**

`requirements-completed` copies the plan's frontmatter. This plan only prepares the balance baseline for AVAT-03; it does not add the Artificer.

## Task Commits

1. **Task 1: Freeze the random party pool** - `bb198764` (fix)
2. **Task 2: Median over the original ten** - `80d3b5c5` (fix)

Each task is a single commit (test and code together), because the pre-commit hook runs the full suite and rejects a failing test on its own.

## Random parties, before and after

Printed with a temporary script that calls `randomParty`, before the change and again after it. Both runs gave:

```
2 ["cleric","warrior"]
5 ["sorcerer","cleric","monk","wizard","paladin"]
8 ["sorcerer","monk","paladin","cleric","oathbreaker","wizard","warrior","rogue"]
```

## Verification

- `npx vitest run server/sim/parties.test.ts` before the change: 1 passed (party literals), 1 failed (`SIM_CLASS_POOL` did not exist yet).
- `npx vitest run server/sim/parties.test.ts server/sim/golden.test.ts server/sim/report.test.ts server/sim/rng.test.ts` after: 4 files, 57 tests passed.
- `git diff --stat -- server/sim/golden.test.ts server/sim/report.ts`: empty.
- `npx vitest run server/domains/bossHp.test.ts` before the change: the pinned HP 1752 (one null-class voter, default round length) passed; 9 passed, 1 failed (`medianClassDps` did not exist yet). After: 10 passed.
- `npm run sim -- --strict`: exit 0, 42/42 cells on target.
- `npm run check`: passed.
- `npm test` (run by the pre-commit hook on the second commit, `VITEST_MAX_WORKERS=4`): 311 files, 5400 passed, 3 skipped.
- `npm run lint`: 0 errors, 75 warnings; `eslint` on the four touched files reports nothing.
- `bossHp.ts` imports nothing from `server/sim`.

## Deviations from Plan

None in behavior. The one addition is the exported `medianClassDps` function noted under key decisions.

## Notes for later plans

- `server/domains/bossHp.test.ts` still asserts `Object.keys(CLASS_DPS)` has length 10. The plan that registers the Artificer has to update that count.
- Artificer parties are not in `randomParty` or `BALANCED_PARTIES`; measure them in their own test.

## Self-Check: PASSED

`server/sim/parties.test.ts` exists, and commits `bb198764` and `80d3b5c5` are in the branch history.
