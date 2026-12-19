---
phase: 57-simple-mode-round-table
plan: 14
subsystem: server-estimation
tags: [simple-mode, reveal, gap-closure]
requirements: [SIMPLE-10, SIMPLE-04]
key-files:
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/domains/index.ts
    - server/domains/SessionManager.ts
  created:
    - server/domains/SessionManager.estimationSettings.test.ts
metrics:
  completed: 2026-12-19
---

# Phase 57 Plan 14: Auto-reveal timing fixes Summary

Fixes WR-01, WR-02 and WR-03: grace rechecks are re-armed at each round start, a dead reveal countdown is cancelled at once, and autoReveal only changes in the lobby.

## Commits
- 998c6f0b fix(game): re-arm reconnect grace per round and cancel dead reveal countdown (WR-01, WR-02)
- 3d8cc3a5 fix(game): lock autoReveal changes outside the lobby phase (WR-03)

## What changed
- `beginRound` calls `rearmGraceRechecks`: one timer per still-disconnected voter for the remaining grace only (bounded, cleared at round boundaries).
- `scheduleCompletionRecheck` cancels a running countdown (`remainingMs: null`) when completion no longer holds, including when all votes are cleared.
- New `handlePlayerJoined` and `handlePlayerConnectionChanged`, wired in `domains/index.ts` (with matching `bus.off`).
- `SessionManager.updateEstimationSettings` throws `ESTIMATION_SETTINGS_LOCKED` for an autoReveal change outside 'lobby'.

## Verification
Each new test was run RED first (7 failing in EstimationManager, 1 in SessionManager), then green after the fix. EstimationManager, simpleModeFlow, voteSecrecy.contract, SessionManager and coHostPermissions suites pass; `npm run check` and `lint:names` pass.

## Deviations from Plan
- The worktree began at an older commit than the base; reset to da40da0f per the startup check.
- Cases WR-01c, WR-01d and the Battle join case passed before the fix (regression guards), as expected.

## Self-Check: PASSED
