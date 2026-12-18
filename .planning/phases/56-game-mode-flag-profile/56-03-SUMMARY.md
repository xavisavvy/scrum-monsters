---
phase: 56-game-mode-flag-profile
plan: 03
subsystem: server
tags: [server, estimation, game-mode, stats]
requires: [56-01]
provides:
  - Boss-optional closeTicket and evaluateDiscussion for Simple lobbies
  - endBattleIfPartyDown short-circuit for Simple
  - Per-player voting speed (D-24) in StatsTracker, both modes
affects: [56-08]
key-files:
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/gameState.ts
    - server/gameState.test.ts
    - server/events/eventTypes.ts
    - server/domains/StatsTracker.ts
    - server/domains/StatsTracker.test.ts
requirements: [SIMPLE-02, SIMPLE-08]
completed: 2026-12-18
---

# Phase 56 Plan 03: Simple-mode estimation guards and voting speed Summary

Simple lobbies now close tickets and auto-advance without a boss, cannot reach game_over via downed state, and every player's session summary carries a real average voting speed.

## What changed
- `closeTicket` guard is `(!lobby.boss && !isSimpleMode(lobby))`; `evaluateDiscussion` auto-advance uses `(lobby.boss || isSimpleMode(lobby))`. Battle no-boss refusal is unchanged (the two Phase 53 tests pass untouched).
- `endBattleIfPartyDown` returns false for Simple.
- `estimation:vote_cast` payload gains optional `votingStartedAt` / `votedAt` (first vote only, so a changed vote adds no sample; never reaches the wire).
- `StatsTracker` keeps sum/count per player per lobby, `Math.round` average, ignores negative or missing timestamps, clears on `resetSession`, and persists `averageVotingSpeedMs` only when greater than 0.

## Tests
New: Simple describe block and vote_cast timestamp tests (EstimationManager), D-24 block (StatsTracker), Simple/Battle party-down pair (gameState). The existing vote_cast `toEqual` was updated to include the two new fields. 221 tests across the four target files pass; `npm run check`, `lint:estimation`, `lint:names` clean.

## Deviations from Plan
- Commits: the first per-task commit attempt (gameState only) was rejected by the pre-commit hook, and the second attempt had all files staged, so tasks 1-3 landed in one commit (`d8977ade`) instead of three. Content is as planned.
- Test-only: the gameState party-down test drives the public `handleCombatPlayerDowned` with a lobby-projection downed state (no combat state).

## Commits
- d8977ade: feat(game): boss-optional ticket close for Simple and per-player voting speed

## Self-Check: PASSED
