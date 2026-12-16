---
phase: 63-per-team-consensus
plan: 03
subsystem: estimation
tags: [estimation, consensus, server, finalize]
requires: [63-01]
provides:
  - per-team agreement, countdown and Advance Now in EstimationManager
  - closeTicket stores the sum of team values with truthful teamBreakdown
  - hostFinalize takes per-team picks (pick_required, team_locked, no_teams reasons)
affects: [63-06, 63-07]
key-files:
  modified: [server/domains/EstimationManager.ts, server/domains/EstimationManager.test.ts]
requirements-completed: [D-01, D-04, D-05, D-07, D-08, D-09, D-12, D-15]
completed: 2026-12-16
---

# Phase 63 Plan 03: Per-team agreement and summed close Summary

`EstimationManager` now agrees per team (cross-team equality removed), records `storyPoints` as the sum of team values, and lets the host finalize only split or all-"?" teams with named refusal reasons.

## Provenance and landing

Implemented in a worktree by an earlier executor and parked as a patch. By user decision ("fold 63-03 into 63-06") it was landed via that patch inside the 63-06 run on main. Its commit (b58c985) is NOT independently green: on its own it turns 12 handler-driven tests red (the finalize handler and the handler-driven suites still used the old `{ estimate }` shape), and it also leaves tsc errors in `websocket.handlers.ts` and `coHostPermissions.test.ts`. It depends on 63-06's test and handler updates (commits 273cd6c, c0bca53, 7398089). The pre-commit hook ran against the whole working tree, which was green (2254 tests), so no `--no-verify` was used.

## Verification
- EstimationManager.test.ts: 121/121 passed
- Acceptance greps: cross-team equality removed (0 matches), `Phase 63 D-04` comments present (4)
- tsc before 63-06: only the expected websocket.handlers.ts and coHostPermissions.test.ts errors

## Commits
- b58c985 feat(game): per-team agreement and summed ticket close in EstimationManager (tasks 1 and 2 in one commit)

## Deviations from Plan
- Both tasks landed as a single commit because the patch touched the same two files; not independently green (see above).

## Known Stubs
None.
