---
phase: 57-simple-mode-round-table
plan: 05
subsystem: server
tags: [server, estimation, reveal-policy, simple-mode]
requires: [57-03]
provides:
  - EstimationRules seam (getEstimationRules on both mode profiles and EstimationManagerDeps)
  - Simple reveal policy: manual default, guarded 3 s auto-reveal countdown, 15 s reconnect grace, no majority rule
  - lobby.revealReason and reason on estimation:votes_revealed
key-files:
  created:
    - server/domains/modes/estimationRules.ts
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/domains/index.ts
    - server/domains/modes/index.ts
    - server/domains/modes/battleProfile.ts
    - server/domains/modes/simpleProfile.ts
    - server/domains/modes/modes.test.ts
    - server/coHostPermissions.test.ts
    - server/test/simpleModeFlow.test.ts
requirements: [SIMPLE-09, SIMPLE-10]
metrics:
  tasks: 3
  completed: 2026-12-18
---

# Phase 57 Plan 05: Simple reveal policy Summary

Reveal timing now sits behind `GameModeProfile.getEstimationRules`; Simple reveals only on host force_reveal, an enabled timer, or an opt-in guarded 3 s countdown, with a 15 s reconnect grace and no majority rule, while Battle behaves as before.

## Commits
- 7e3503b9 Task 1: EstimationRules seam (no behaviour change)
- e325ed38 Task 2: onCompletion dispatch, guarded countdown, majority gate, revealReason
- 07c35a18 Task 3: reconnect grace (D-24) and timer gates (D-26/D-27)

## RED evidence
- Task 2: 11 new tests in `reveal policy (Phase 57)` failed before implementation (e.g. `expected undefined to be 'host_force'`, `'majority'`).
- Task 3: 3 new tests failed before implementation (grace start, reconnect no-op, D-27 re-arm).
- Task 1: the modes.test.ts rule tests were written in the same commit as the implementation (not run separately red); they check values that did not exist before.

## Deviations from Plan

**1. [Rule 3 - Blocking] Worktree base was behind the required base.** HEAD started at ca276a01 (missing the 57-02/57-03 types). I saved my edits as a patch, ran the sanctioned `git reset --hard 8816a31d`, and re-applied them.

**2. [Rule 1 - Bug caused by this change] server/test/simpleModeFlow.test.ts** relied on Simple revealing on the last vote. Under D-22 it no longer does, so the two spots now call `forceReveal(hostId)` after the last vote (and assert the round stays in battle first). The pre-commit hook caught this.

No other deviations. Battle tests were not edited.

## Verification
`npm run check` clean; full `npm test` (2574 tests) passes via the pre-commit hook on each commit.

## Known Stubs
None.

## Self-Check: PASSED
