---
phase: 64-kick-disconnected-players
plan: 01
subsystem: server, shared
tags: [server, shared, permissions, session]
requires: []
provides:
  - canRemovePlayer and removalAllowedNow (shared/permissions.ts)
  - MAX_PLAYER_NAME, numberedName, isNumberedVersionOf (shared/playerNames.ts)
  - remove_player client event, 'removed' reconnect result, removedName on session:player_left
  - SessionManager.removeOfflinePlayer and the memory of removed players
affects: [64-02, 64-03, 64-04]
tech-stack:
  added: []
  patterns:
    - check and mutate in one synchronous domain method
key-files:
  created:
    - shared/playerNames.ts
    - shared/playerNames.test.ts
    - server/domains/SessionManager.removeOffline.test.ts
  modified:
    - shared/permissions.ts
    - shared/permissions.test.ts
    - shared/gameEvents.ts
    - shared/socket-schemas.ts
    - shared/socket-schemas.test.ts
    - shared/clientEventSchemas.contract.test.ts
    - server/events/eventTypes.ts
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts
    - server/domains/SessionManager.ts
    - server/domains/index.ts
key-decisions:
  - "removePlayer now deletes the player's disconnectedPlayers entry for every way out"
  - "The removed-player memory lives in SessionManager, 50 records per lobby, deleted with the lobby"
requirements-completed: []
duration: about 10 min
completed: 2026-12-29
---

# Phase 64 Plan 01: Rules and server core for removing an offline player Summary

The server can remove an offline player in one synchronous call, gives them hero, team and seat back once when they rejoin, and answers `removed` to their old token.

No interface differs from the plan. All names and signatures are as listed under "What this plan creates".

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | ee311b69 | Shared rules and event contract |
| 2 | 2a08ed5e | Removal, memory and the `removed` answer |

## Verification

- Full unit suite (pre-commit hook on 2a08ed5e): 284 files, 4627 passed, 3 skipped.
- `npm run check` and `npm run lint:names` pass. `npm run lint` has 0 errors and 70 warnings; ESLint on the changed source files reports none.
- `SessionManager.removeOffline.test.ts` has 39 tests. Run before the implementation, 35 failed and 4 passed. The existing SessionManager tests are unchanged and pass.
- Task 1 tests were written after the code and were not run against the old code.
- `removedPlayers` appears nowhere in `shared/` or `client/`. The body of `removeOfflinePlayer` has no `async`, `await`, `setTimeout` or `queueMicrotask`.

## Deviations from Plan

1. **[Rule 3] `shared/socket-schemas.test.ts`** (not in the file list) asserts the number of client events. Raised from 53 to 54. Commit ee311b69.
2. **[Rule 2] `server/events/ClientEventEmitter.test.ts`** (not in the file list) got one test that the bridge sends `removedName` only when set. Commit ee311b69.
3. The abandoned-room branch in `createLobby` no longer deletes `disconnectedPlayers` itself, because `removePlayer` now does it. Commit 2a08ed5e.
4. Each TDD task has one `feat` commit, as the plan asks, with no separate `test` commit.

## For plans 02 to 04

- **Plan 02 must pass the account to `joinLobby`** as the 4th argument (`socket.data.userId`). Without it the account guard on restoring does nothing. `getUserId`, used at removal time, is already wired.
- `remove_player` is in the types and the schema registry, but has no handler and no rate limit yet.
- `removeOfflinePlayer` returns `'gone'` for a target that is not in the actor's lobby. It throws `LobbyNotFoundError` or `PlayerNotFoundError` for a missing lobby or actor, before the permission check.
- Refusal order: `PlayerNotHostError`, `'gone'`, `TARGET_IS_HOST`, `CANNOT_REMOVE_SELF`, `TARGET_IS_CO_HOST`, `WRONG_PHASE`, `TARGET_ONLINE`. A host naming themselves gets `TARGET_IS_HOST`.
- `canRemovePlayer` looks only at roles. It does not check that the target exists or is offline, or the phase; the client menu has to combine it with `removalAllowedNow` and `offlinePlayerIds`.
- The `session:player_left` bus payload and wire event carry `removedName` only for a removal.
- Until plan 04, the client has no special handling for the `removed` reconnect result.

## Known Stubs

None.

## Self-Check: PASSED

The three created files exist and commits ee311b69 and 2a08ed5e are in the log.
