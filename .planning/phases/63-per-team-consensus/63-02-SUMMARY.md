---
phase: 63-per-team-consensus
plan: 02
subsystem: server
tags: [estimation, team-stats, server]
requirements: [D-02, D-03]
key-files:
  modified: [server/teamStatsManager.ts]
  created: [server/teamStatsManager.test.ts]
metrics:
  completed: 2026-12-16
---

# Phase 63 Plan 02: Team stats from the closed ticket Summary

Team stats now read the closed ticket, but this is proven only by unit tests on the static methods in `server/teamStatsManager.test.ts`. No live game updates `teamCompetition` totals or accuracy until Phase 62 wires `trackPlayerPerformance`, so verify-work and UAT must not claim team stats as observed in a running lobby.

## What changed

- D-02: `updateTeamCompetitionStats` adds `lobby.completedTickets.at(-1).storyPoints` (the summed ticket value) to each team's `totalStoryPoints`. The old `currentTicket.storyPoints` read is gone.
- D-03: `calculatePerformanceData` measures each team's accuracy against `completedTickets.at(-1).teamBreakdown[team].consensusScore`, with a `?? 0` baseline. Dev 5 + QA 8 now scores accuracy 1 for a developer voting 5 and a QA player voting 8, where the old code compared both with 13.
- No `currentTicket` reads remain in the file. `gameState.ts` and `socketHandlers.ts` are untouched.

## Commits

- 05e6938: D-02 totals plus the new test file
- 963327d: D-03 per-team accuracy

## Verification

- `vitest run server/teamStatsManager.test.ts`: 9 passed. RED was confirmed first (6 of 9 failed on the old code).
- No tsc errors in `server/teamStatsManager`; `npm run lint:names` passes.

## Deviations from Plan

Task 1 committed all the tests at once (including the D-03 tests), so Task 2's commit contains only the source change. A comment was reworded to avoid the literal `currentTicket` so the zero-count grep passes. `npm ci --ignore-scripts` was run in the worktree because `node_modules` was missing.

## Known Stubs

None.

## Self-Check: PASSED
