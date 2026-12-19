---
phase: 57-simple-mode-round-table
plan: 03
subsystem: shared, server, client
tags: [shared, contracts, types, simple-mode]
requires: ["57-01", "57-02"]
provides:
  - "Player.seatIndex and seatIndex on session:player_joined / session:team_changed"
  - "VoteValue (incl. 'break') across vote types, zod ScoreValueSchema accepts 'break'"
  - "EstimationSettings.autoReveal (zod default false)"
  - "Lobby.revealCountdown, Lobby.revealReason, estimation:reveal_countdown event, votes_revealed.reason"
affects: [57-04, 57-05, 57-06, 57-07, 57-08, 57-09]
key-files:
  modified:
    - shared/gameEvents.ts
    - shared/socket-schemas.ts
    - shared/teamConsensus.ts
    - shared/types/EstimationState.ts
    - server/events/eventTypes.ts
    - server/domains/EstimationManager.ts
    - server/gameState.ts
    - server/metrics.ts
    - server/socketErrors.ts
    - server/teamStatsManager.ts
    - server/websocket.handlers.ts
    - client/src/lib/estimationScale.ts
    - client/src/lib/utils/voteSummary.ts
    - client/src/lib/socket/eventHandlers.ts
    - client/src/components/game/Discussion.tsx
    - client/src/components/game/TeamPerformanceTracker.tsx
key-decisions:
  - "'break' stays rejected by isValidEstimationScore (fail closed) until plan 57-09 adds the Simple-only gate"
  - "voteSummary compareVotes orders numbers, then '?', then 'break'"
requirements-completed: [SIMPLE-03, SIMPLE-06, SIMPLE-10]
completed: 2026-12-18
---

# Phase 57 Plan 03: Shared contracts and vote type rollout Summary

One compile-checked contract for seats, the break vote, auto-reveal, the reveal countdown and the reveal reason, with every downstream vote type widened to `VoteValue`. `npm run check` is clean and the full suite passes (2551 tests); no behaviour change for numeric votes.

## Tasks

| Task | Commit | Notes |
| ---- | ------ | ----- |
| 1. Shared contracts and schemas | c01540bb | gameEvents, socket-schemas, teamConsensus, EstimationState + tests |
| 2. Server vote types | 0c59a9d7 | types only; no logic change |
| 3. Client vote types | fb4f4aab | toSubmittedScore passthrough, compareVotes |

The shared-only commit (task 1) does not pass `tsc` on its own; the pre-commit hook runs tests only, so it was committed separately and tsc is green from the task 2/3 commits onward.

## TDD evidence

The pre-commit hook runs the full suite, so tests and implementation were committed together. RED state before the implementation: the new schema tests failed (ScoreValueSchema rejected 'break', autoReveal was stripped, seatIndex unknown/stripped) and `toSubmittedScore('break')` returned 0. GREEN: shared tests 92 passed, full suite 2551 passed.

## vote_cast listener audit (Pitfall 7)

None of these read the vote value, so none needed a change:

| File | Changed | Why |
| ---- | ------- | --- |
| server/domains/ClassMasteryManager.ts | no | awards XP on the event only, never reads `vote` |
| server/domains/CombatManager.ts | no | countdown logic, no vote value |
| server/domains/ProgressionManager.ts | no | awards fixed XP per vote |
| server/domains/StatsTracker.ts | no | increments counts and timing, no vote value |
| server/teamStatsManager.ts | type only | already filters `typeof score === 'number'` |
| server/gameState.ts | type only | `score` type widened; passed through |
| server/metrics.ts | type only | `recordVote` already observes numbers only |

## Deviations from Plan

- [Rule 3] `server/gameState.voteCast.test.ts` had a local `vote: number | '?'` listener type that no longer matched the widened payload; widened it.
- Acceptance grep `number | '?'` is not zero in shared: `isValidEstimationScore`'s `score is number | '?'` type guard is intentionally kept (D-13), as the plan states.
- `create_lobby` initialSettings autoReveal is verified by a test; the estimationSettings schema is shared so no extra change was needed.

## Known Stubs

None.

## Self-Check: PASSED

Commits c01540bb, 0c59a9d7, fb4f4aab exist; `npm run check` and `npm test` pass.
