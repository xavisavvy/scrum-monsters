---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 11
subsystem: server/estimation
tags: [estimation, d-22, battle-clock, team-breakdown, advance-now]
requires: [53-10]
provides:
  - per-ticket battleStartTime/battleModifier reset (single writer in battle.onRoundBegin)
  - truthful CompletedTicket.teamBreakdown.consensusScore
  - Advance Now rejection pinned by tests
affects: [53-12]
key-files:
  modified:
    - server/domains/index.ts
    - server/gameState.ts
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/estimation.characterization.test.ts
metrics:
  tasks: 3
  completed: 2026-12-12
---

# Phase 53 Plan 11: D-22 Small Bug Fixes Summary

Three small bugs inside the moved estimation code, each fixed (or pinned) with its own test and commit.

## Commits

- `7f37f86` fix(game): reset battle clock and modifier on every ticket
- `f2896e5` fix(game): record team consensus score only when the team agreed
- `9dc065d` test(game): pin Advance Now rejection without consensus

## Bugs

1. **Round clocks**: `battleStartTime`/`battleModifier` were only set in `GameState.startBattle` (ticket 1). `battle.onRoundBegin` now sets both on every round and the `startBattle` writer is removed. Test: characterization "resets the battle clock and modifier on every ticket" (failed before: kept the ticket-1 time).
2. **teamBreakdown.consensusScore** was the first numeric vote. It now comes from `computeDiscussionAgreement().teamConsensus.<team>.score`, so it is `undefined` on a split team. Client readers (`BattleScreen.tsx`) already use `?? '—'` / `?? 'N/A'` / `?? 0`, so no client change. Three tests (split, unanimous + absent team, all '?').
3. **Advance Now without consensus**: code already rejected it; no code change. The guard was added in `d8af579` "fix(game): only let Advance Now close a ticket the teams agree on" and carried into `EstimationManager.advanceNow` in `2204c7e`. Pinned by 4 new tests (split 3/5, teams disagree 5 vs 3, all '?', agree with qa absent closes).

## Deviations from Plan

None - plan executed as written. (Task 3 matched the "already fixed" branch, so test-only commit.)

## Verification

`npm run check` clean, `npm run lint` 0 errors, full `npm test`: 96 files, 1390 passed.

## Known Stubs

None.

## Notes for 53-12

- `participated` in `teamBreakdown` still uses `lobby.teams` existence (not the reveal roster); unchanged.
- GameState disconnect/reconnect copy remains for 53-12.

## Self-Check: PASSED
