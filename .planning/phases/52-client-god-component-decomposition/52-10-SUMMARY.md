---
phase: 52-client-god-component-decomposition
plan: 10
subsystem: server
tags: [websocket, combat, ticket-progression, uat-gap]
requires: [52-09]
provides: [handleReviveStart, findNextLevelTicket]
affects: [server/websocket.ts, server/domains/CombatManager.ts]
key-files:
  created: [server/ticketProgression.ts, server/ticketProgression.test.ts]
  modified: [server/websocket.handlers.ts, server/websocket.handlers.test.ts, server/websocket.ts, server/domains/CombatManager.ts]
requirements: [UAT-52-GAP-downed, UAT-52-GAP-flow]
metrics:
  tasks: 2
  completed: 2026-12-10
---

# Phase 52 Plan 10: Revive rejection mapping and ticket skip Summary

A refused revive_start now reaches the player as "Only healer classes can do that." (no player id), and Next Level after Advance Now starts the very next ticket instead of skipping one.

## Commits

- 3049342 fix(game): send refused revives through the combat rejection mapping
- 8ffb285 fix(game): start the first uncompleted ticket on Next Level

## Task 1: revive_start

- New `handleReviveStart` in `server/websocket.handlers.ts` with no try/catch, so `RevivalNotAllowedError` propagates to the `on()` gateway and goes through `notifyCombatRejection` (friendly, 3s throttle, no ids). A false return still emits `game_error` "Cannot start revival".
- `websocket.ts` `on('revive_start')` now just calls it; plan 52-09's `dev_grant_class_xp` registration is untouched.
- `CombatManager` downed event: `countdownSeconds: this.DOWN_TIMER_MS / 1000` (was literal 10).
- Tests: 4 cases in `websocket.handlers.test.ts` (throws CombatError with nothing emitted; mapped notice is the friendly message and lacks the id; false/true returns; missing player or lobby).

## Task 2: ticket skip

### Reproduction

Reproduced, test written first (`server/ticketProgression.test.ts`). 3-ticket lobby (UAT-1, UAT-2, UAT-3) in `discussion` on UAT-1, one developer with score 5. After `gameState.manualAdvancePhase`:

- `gamePhase` = `next_level`
- `currentTicket.id` = `UAT-2` (completeConsensus already advanced it)
- old proceed_next_level formula `tickets[findIndex(currentTicket) + 1]` = **UAT-3** (the skip)
- `findNextLevelTicket(lobby)` = **UAT-2** (after the fix)

Host-finalize path (completedTickets [UAT-1], currentTicket still UAT-1) gives UAT-2; all completed gives undefined; duplicate completed entries still give UAT-2.

### Fix

`server/ticketProgression.ts` `findNextLevelTicket` returns the first ticket whose id is not in `completedTickets`; `proceed_next_level` uses it. `completeConsensus` and the `discussion_ended` handler are unchanged.

## Verification

Full suite ran green in both pre-commit hooks (86 files / 1182 tests at commit 1). `npm run check`, `npm run lint` (0 errors, pre-existing warnings), `npm run lint:names` pass.

## Deviations from Plan

None. The RED state was captured as a passing reproduction assertion on the old formula (documents the bug) rather than a separate failing commit, since the pre-commit hook rejects red commits.

## Known Stubs

None.

## Self-Check: PASSED
