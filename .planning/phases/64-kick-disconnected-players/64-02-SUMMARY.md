---
phase: 64-kick-disconnected-players
plan: 02
subsystem: server
tags: [server, socket]
requires:
  - SessionManager.removeOfflinePlayer (64-01)
  - remove_player client event and schema (64-01)
provides:
  - handleRemovePlayer (server/websocket.hostHandlers.ts)
  - remove_player registration and rate limit
  - join_lobby passes socket.data.userId to joinLobby
  - real-socket tests for SC2, SC3, SC4 and D-05
affects: [64-03, 64-04]
tech-stack:
  added: []
  patterns:
    - synchronous socket handler with its own error-to-copy mapping
key-files:
  created:
    - server/websocket.removePlayer.test.ts
  modified:
    - server/websocket.hostHandlers.ts
    - server/websocket.hostHandlers.test.ts
    - server/websocket.ts
key-decisions:
  - "A missing lobby or actor is logged as not_in_lobby; any other unknown failure as rejected"
requirements-completed: [SC2, SC3, SC4]
duration: about 10 min
completed: 2026-12-29
---

# Phase 64 Plan 02: Removal over the socket Summary

`remove_player` now reaches the checked removal, refusals are explained in the UI-SPEC's words, and tests with real clients cover the votes, the refusals and the reconnect race.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 68632ef6 | Handler, rate limit, account passed to `joinLobby` |
| 2 | 33ede834 | Real-socket tests |

## Verification

- Full unit suite (pre-commit hook on 33ede834): 285 files, 4650 passed, 3 skipped.
- `npm run check` and `npm run lint:names` pass. `npm run lint` has 0 errors and 70 warnings.
- `websocket.hostHandlers.test.ts`: 32 tests. Run before the implementation, 16 failed and 16 passed.
- `websocket.removePlayer.test.ts` (7 tests) with `websocket.sameNameJoin.test.ts` (5): 12 passed, three times in a row.
- Race test: a temporary print showed both orders happen, 10 rounds ending `removed` and 10 ending `success`. The test asserts the invariant for each round, not the split; the two fixed orders have their own tests.

## For plans 03 and 04

- Refusals arrive as `game_error`. Only "back online" carries a code, `target_online`.
- A request for somebody who is already gone gets no reply at all.

## Deviations from Plan

- Task 1 is marked TDD but has one `feat` commit: the pre-commit hook runs the whole suite, so a failing test can't be committed on its own.

No file outside the plan's list was changed, and no server behaviour differed from the plan.

## Limits

- That `join_lobby` passes the account is checked by reading the source of `websocket.ts`. No socket test signs a user in. The account rule itself is tested in `SessionManager.removeOffline.test.ts` (64-01).

## Known Stubs

None.

## Self-Check: PASSED

The test file exists and commits 68632ef6 and 33ede834 are in the log.
