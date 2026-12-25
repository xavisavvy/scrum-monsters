---
phase: 59-new-bosses
plan: 06
subsystem: testing
tags: [mechanics, pure-functions, boss-ai, tests, vitest]

requires:
  - phase: 59-new-bosses
    provides: shared boss identity and copy (59-02), createCombatEffectDeps and landPattern (59-03)
provides:
  - "LandingEffect, AttackPattern.onLand, PhaseOutConfig, BossBehavior.phaseOut/unlockTicket/available"
  - "server/domains/boss-ai/mechanics.ts: phaseOutAt, landsInWindow, pickDebuffTargets, applyDrain, pickBoss"
  - "server/test/bossHarness.ts: createBossHarness"
  - "server/domains/boss-ai/bossContract.test.ts over every registered boss"
affects: [59-09, 59-10, 59-11, 59-12, 59-13]

tech-stack:
  added: []
  patterns:
    - "Boss mechanic rules are pure functions; time and rng are passed in"
    - "Registry-wide contract tests instead of per-boss tests"

key-files:
  created:
    - server/domains/boss-ai/mechanics.ts
    - server/domains/boss-ai/mechanics.test.ts
    - server/test/bossHarness.ts
    - server/test/bossHarness.test.ts
    - server/domains/boss-ai/bossContract.test.ts
  modified:
    - server/domains/boss-ai/types.ts
    - server/domains/boss-ai/index.ts

key-decisions:
  - "pickBoss requires rng (no Math.random default), so mechanics.ts stays pure; the caller supplies it"
  - "The harness fakes only setTimeout, setInterval and Date, so the logger's own callbacks aren't counted as leftover timers"
  - "Each task with tests is one commit: the pre-commit hook runs the full suite, so a failing test can't be committed with hooks on"

requirements-completed: [BOSS-07, BOSS-08, BOSS-09]

duration: 20min
completed: 2026-12-25
---

# Phase 59 Plan 06: Mechanic rules, boss harness and contract test Summary

**The phase-out, debuff, drain and boss-pick rules are pure tested functions, and every registered boss now passes one contract test run through a real-manager fight harness.**

## Performance

- **Duration:** about 20 min
- **Completed:** 2026-12-25
- **Tasks:** 3
- **Files:** 7 (5 created, 2 modified)

## Task Commits

1. **Task 1: Mechanic data types and pure decisions** - `df1aba8d` (feat)
2. **Task 2: Boss harness** - `60d56fbf` (test)
3. **Task 3: Contract test over the registry** - `1a5d0380` (test), which also carries the harness timer fix

## Verification

| Check | Result |
|-------|--------|
| `npm test` (pre-commit hook on `1a5d0380`) | 227 files, 3586 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint:names` | passed |
| `npx eslint` on the new and changed files | exit 0 |
| `server/sim/golden.test.ts` | passed, unedited |
| Boss definitions | none changed |
| `Date.now`, `setTimeout`, `Math.random`, event bus in `mechanics.ts` | none |
| Harness imports `server/domains/index.ts` | no |

## Contract rules broken on purpose

Each rule was broken with a temporary block appended to the contract test, which was then removed (never committed). The unbroken control run passed.

| Rule | How it was broken | Result |
|------|-------------------|--------|
| Unique pattern ids | copied one boss's id onto another | failed |
| Shared identity | wrong name, sprite, type (one at a time) | failed |
| Intro text matches unlock ticket | unlockTicket 3 without text; text without unlockTicket | failed |
| Weight above 0 | weight 0 | failed |
| 2 patterns per HP phase | left 1 in phase 3 | failed |
| targetCount on `multi` | deleted it | failed |
| A warned damaging pattern | every warning set to 0 | failed |
| Landing effects | on a damaging pattern; warning of 1000 ms | failed |
| Drain percent | 0 and 100 | failed |
| Phase-out data | valid config passed; too long a window, 1000 ms warning, `highest_threat`, `lowest_hp` | failed (all but the valid one) |
| One attack loop | each vote restarts the loops; a second loop with no new battle start (gap 0 ms) | failed |
| Nothing after stop | `stopAttackLoops` does nothing | failed (pending timers) |
| No events after the end | same, with the timer count forced to 0 | failed (event counts grew) |
| Nothing after defeat | defeat no longer stops the loops | failed |
| Nothing after cleanup | `cleanupLobby` clears no timers | failed |

## Deviations from Plan

**1. `pickBoss` has no default rng**
- **Found during:** Task 1
- **Issue:** The plan asks for a default calling `Math.random`; the orchestrator's note says `mechanics.ts` must not use it.
- **Fix:** `rng` is a required option. 59-10 must pass one, for example by defaulting it in `createBossFromTickets`.

**2. [Rule 1 - Bug] The harness counted a logger callback as a leftover timer**
- **Found during:** Task 3
- **Issue:** `vi.useFakeTimers()` also fakes `setImmediate`, so the first `battle ended` log left one pending "timer".
- **Fix:** the harness fakes only the timers the game uses, the same list `runFight` fakes.
- **Files modified:** server/test/bossHarness.ts
- **Committed in:** `1a5d0380`

**Process:** Task 1 and Task 2 are `tdd="true"`. Task 1's tests were run failing (module missing) before the implementation. Task 2's test and harness were written together and had no separate failing run.

## TDD Gate Compliance

There is no separate `test(...)` commit ahead of the Task 1 implementation, for the reason in key-decisions.

## Notes for Later Plans

- **59-12:** the contract test expects no pending timers right after a fight ends. A silence or drain that lands in the first 10 s of the Meeting Lich fight leaves an `EffectStore` expiry timer, which `stopAttackLoops` does not clear (`cleanupLobby` on its own does not either). The check needs to allow for effect timers, or stopping has to clear them.
- `harness.stop()` returns `{ leftoverTimers }`. Two `CombatManager` timers have no handle (minion respawn, and the 500 ms delay before the team attack), so a test that triggers either will see them counted. Both predate this plan.
- `harness.forcePattern(null)` releases a forced pattern. A forced pattern ignores HP phase.
- `createBossHarness` takes `autoVote: false` when a test wants to start the fight itself.
- `patch` cannot change `sprite`.

## Known Stubs

None.

## Self-Check: PASSED

The five created files exist, and `df1aba8d`, `60d56fbf` and `1a5d0380` are in the branch history.
