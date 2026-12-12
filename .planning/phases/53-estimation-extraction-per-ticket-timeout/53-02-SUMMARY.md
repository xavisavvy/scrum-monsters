---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 02
subsystem: server-testing
tags: [characterization, testing, estimation]
requires: [53-01]
provides:
  - server/estimation.characterization.test.ts (round lifecycle characterization suite)
affects: [53-06, 53-07, 53-10]
key-files:
  created:
    - server/estimation.characterization.test.ts
metrics:
  tasks: 2
  completed: 2026-12-12
---

# Phase 53 Plan 02: Round lifecycle characterization suite Summary

One test file pins today's voting-round behaviour (timeouts, proceed_next_level, D-20 completion rules, joiners/leavers/switches) with 11 passing `it` cases and 9 `it.fails` cases that later plans flip.

## Commit
- ca3be7f test(53-02): characterize estimation round lifecycle, completion rules and mid-round joins

Both tasks live in one file and went in one commit (the two describe groups were written together).

## Verification
- `npm run check` clean, eslint clean on the file
- Pre-commit full suite: 1237 passed, 9 expected fail
- Each `it.fails` was temporarily run as plain `it` and fails on the intended assertion (not on an accident such as game_over)

## it.fails cases (flip owner)
- 53-06: ticket 2 unfinished vote reveals at 3 min; stale ticket-1 timer never reveals ticket 2; no-vote timeout re-arms (D-14); timer setting change applies next ticket (D-13)
- 53-07: all connected voters voted (SessionManager disconnect); D-18 leaver rechecks; D-18 switch-to-spectators rechecks; D-19 vote cleared and absent from reveal
- 53-10: D-16 discussion joiner vote rejected (isolated in local helper `discussionVote`, one line to edit)

## Deviations from Plan
- [Rule 3 - Blocking] Boss attack loops start on the first vote and down everyone by ~1:34, giving `game_over` before the 3 min timeout. The test helpers call `combatManager.stopAttackLoops(lobbyId)` after start/vote/proceed (53-04 API). Test-side only.
- [Rule 3 - Blocking] `GameState.io` is unset under the harness, so `emitRevealCascade` no-ops and a timeout reveal leaves phase `reveal`. The test sets `setGameStateIO({})` in beforeEach and resets it to undefined in afterEach. The wire is still captured by the harness emitter. Plan 06 should keep this in mind.
- Single commit instead of one per task (same file).
- The D-13 case includes only the first assertion that fails today; later assertions are written for the post-fix behaviour.

## Known Stubs
None.

## Self-Check: PASSED
