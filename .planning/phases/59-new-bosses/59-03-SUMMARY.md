---
phase: 59-new-bosses
plan: 03
subsystem: api
tags: [refactor, combat, boss-ai, effects, simulator]

requires:
  - phase: 59-new-bosses
    provides: corrected simulator clock and golden table (59-01), shared boss contracts (59-02)
provides:
  - CombatManager.landPattern, the one place a warned or instant boss attack lands
  - tracked landing timers, cleared by stopAttackLoops and cleanupLobby
  - createCombatEffectDeps in server/domains/combatEffects.ts, used by the live game and the simulator
affects: [59-new-bosses server plans, 59-08, boss harness, boss mechanics]

tech-stack:
  added: []
  patterns:
    - "Effect wiring for CombatManager and AbilityManager comes from one factory"
    - "Every boss attack timer keeps a handle and is cleared when the fight ends"

key-files:
  created: []
  modified:
    - server/domains/CombatManager.ts
    - server/domains/CombatManager.test.ts
    - server/domains/boss-ai/types.ts
    - server/domains/boss-ai/index.ts
    - server/domains/combatEffects.ts
    - server/domains/combatEffects.test.ts
    - server/domains/index.ts
    - server/sim/runFight.ts

key-decisions:
  - "Task 2 is one commit, not separate RED and GREEN commits: the pre-commit hook runs the full suite, so a failing test cannot be committed with hooks on"
  - "'inert' zeroes crit, dodge, slow and cooldown reduction only; shields still absorb, as in the simulator before"

requirements-completed: [BOSS-07, BOSS-08]

duration: 9min
completed: 2026-12-25
---

# Phase 59 Plan 03: One landing method and one wiring factory Summary

**Every boss attack now lands through `landPattern` with tracked timers, the live game and simulator share `createCombatEffectDeps`, and the dead attack code is gone, with the golden table unchanged.**

## Performance

- **Duration:** about 9 min
- **Completed:** 2026-12-25
- **Tasks:** 3
- **Files modified:** 8

## Task Commits

1. **Task 1: Delete the dead attack code** - `da61698c` (refactor)
2. **Task 2: One landing method with tracked timers** - `7cf2ac6e` (refactor)
3. **Task 3: One factory for effect wiring** - `39711840` (refactor)

## What was deleted

A search of `server`, `shared` and `client`, including tests, found no caller outside the deleted code.

- `CombatManager` private methods: `selectAttackType`, `isAoEAttack`, `selectThreatTarget`, `performAoEAttack`, `attackSingleTarget`, `getAttackDamage`
- `CombatManager` constants: `LIGHT_DAMAGE`, `HEAVY_DAMAGE`, `SPECIAL_DAMAGE`
- `PatternAction` (with `specialType`) in `boss-ai/types.ts`, and its export in `boss-ai/index.ts`

## Verification

| Check | Result |
|-------|--------|
| Merge of `origin/main` | nothing new; PR 317 was already in the base, so there is no merge commit |
| `git merge-base --is-ancestor origin/main HEAD` | exit 0 |
| `server/sim/golden.test.ts` after each task | passed, unedited; its log still shows one commit |
| Search for the deleted names | nothing |
| Landing tests before implementation | 5 failed, 1 passed (the downed-target test pins existing behavior) |
| `npm test` | 221 files, 3357 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings |

`players.has(targetId)` appears once, in `landPattern`. Both PR 317 tests and all earlier CombatManager tests pass unedited.

## Deviations from Plan

No code deviations. One process deviation: Task 2 is `tdd="true"`; its tests were written and run failing first, but they share a commit with the implementation (see key-decisions).

## TDD Gate Compliance

There is no separate `test(...)` commit for Task 2, for the reason above.

## Notes for Later Plans

- `landPattern` accepts `pattern` but does not read it yet; `onLand` effects go there.
- Instant attacks now pass the same guard as warned ones. `performBossAttack` already checks the same conditions first, so nothing changes in play.
- `createCombatEffectDeps` has no drain, silence or debuff dependencies yet. 59-MECHANICS.md puts them in this factory when those mechanics are built.
- The simulator still wraps the returned interceptor for telegraph avoidance.

## Known Stubs

None.

## Self-Check: PASSED

All eight modified files are in the diff from `ef72b222`, and `da61698c`, `7cf2ac6e` and `39711840` are in the branch history.
