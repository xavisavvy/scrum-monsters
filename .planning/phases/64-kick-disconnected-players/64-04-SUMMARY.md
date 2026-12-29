---
phase: 64-kick-disconnected-players
plan: 04
subsystem: client
tags: [client, reconnect]
requires: ["64-01"]
provides:
  - store fields removal and boundLobbyId in useWebSocket
  - nameForJoin, rememberRejoinName, clearRejoinName (rejoinNameStorage.ts)
  - RemovedScreen on /game/:lobbyId
  - note for everyone on session:player_left with removedName
affects: [64-05]
tech-stack:
  added: []
  patterns:
    - a socket is in a lobby only when boundLobbyId says so, never because a stored copy exists
key-files:
  created:
    - client/src/lib/utils/rejoinNameStorage.ts
    - client/src/lib/utils/rejoinNameStorage.test.ts
    - client/src/components/game/RemovedScreen.tsx
    - client/src/pages/GamePage.removed.test.tsx
    - client/src/pages/GamePage.menuRejoin.test.tsx
  modified:
    - client/src/lib/utils/sessionStorage.ts
    - client/src/lib/utils/sessionStorage.test.ts
    - client/src/lib/stores/useWebSocket.tsx
    - client/src/lib/stores/useWebSocket.reconnect.test.ts
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
    - client/src/pages/GamePage.tsx
    - client/src/components/game/LobbyJoin.tsx
    - client/src/components/game/RoomJoin.tsx
key-decisions:
  - "removal is cleared only by lobby_sync (and by a page load)"
  - "A failed reconnect no longer resets isAttemptingJoin, so no join_lobby can be sent while the page leaves"
requirements-completed: []
duration: about 14 min
completed: 2026-12-29
---

# Phase 64 Plan 04: The removed player's screen and the note for everyone Summary

A removed player gets one screen with Rejoin and is back under their in-game name with one tap; everybody else reads who was removed.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 346fefee | `removed` handling, rejoin name, `boundLobbyId`, UTF-8 tokens, offline list |
| 1 | 6e7dbd4c | Lint fix for `TextDecoder` |
| 2 | d1a324c2 | Removed screen, note, auto-join order, join forms |

## Verification

- Full unit suite after d1a324c2: 287 files, 4702 passed, 3 skipped.
- `npm run check` and `npm run lint:names` pass. `npm run lint`: 0 errors, 70 warnings.
- The existing GamePage tests pass unchanged.
- `removal` is set to null in two places: the initial state and `lobby_sync`.
- Task 1 tests run before the code: 3 failed and 2 files could not import `rejoinNameStorage`.
- Task 2 tests were written after the code. Against the previous GamePage, LobbyJoin and RoomJoin, 27 of 36 failed and 9 passed.
- No dev server or browser run; plan 05 does those.

## Deviations from Plan

1. **[Rule 1] Failed reconnect no longer calls `setIsAttemptingJoin(false)`** (`GamePage.tsx`). The menu's Rejoin now asks the server with an empty game store. On `invalid_token`, resetting the flag would have let the auto-join effect send `join_lobby` with the saved name before the navigation to `/play` landed. All these failures leave the page. Covered by a test. Commit d1a324c2.
2. **[Rule 3] `TextDecoder` failed ESLint (`no-undef`)**; now `globalThis.TextDecoder`. The pre-commit hook does not lint, so it was found afterwards. Commit 6e7dbd4c.
3. `onReconnectResponse` returns early for `removed` only when the store holds `removal`. Without a readable token it is handled like `invalid_token`, as the behaviour list requires.
4. One `feat` commit per TDD task, with no separate `test` commit: the hook runs the full suite.

## For plan 05

- The "one toast" behaviour of the note rests on the fixed sonner id; the unit test checks the id, not the rendered toaster.
- Check the removed screen's look at 375x667 and 667x375; unit tests cannot.
- While `removal` is set, joining that lobby again through a form can show the removed screen for the moment between `lobby_joined` and `lobby_sync`. Not seen in a browser.

## Known Stubs

None.

## Self-Check: PASSED

The five created files exist and commits 346fefee, 6e7dbd4c and d1a324c2 are in the log.
