---
phase: 56-game-mode-flag-profile
plan: 05
subsystem: client-state
tags: [client, state, presets, game-mode]
requires: [56-01]
provides: [gameMode in lobby presets, store merge of gameMode, local Ready sync]
affects: [client/src/lib/utils/lobbySettingsStorage.ts, client/src/lib/socket/eventHandlers.ts]
key-files:
  modified:
    - client/src/lib/utils/lobbySettingsStorage.ts
    - client/src/lib/utils/lobbySettingsStorage.test.ts
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
requirements: [SIMPLE-01]
metrics:
  completed: 2026-12-18
---

# Phase 56 Plan 05: Client mode state Summary

Lobby presets now remember the host's last game mode (localStorage and a `sm-lobby-mode` cookie fallback, default and corrupt values load `battle`), `session:settings_updated` merges `gameMode` into `currentLobby`, and `session:player_ready_changed` also updates `currentPlayer.isReady` for the local player (D-16).

## Commits
- 59fb025c feat(ui): remember last game mode in lobby presets
- 2570adb3 feat(game): merge gameMode and sync local Ready flag from server

## Deviations from Plan
None in behavior. Tests were written alongside the implementation rather than as a separate RED commit. `registerSyncedHandler` has the same seq gate as `registerSyncedLobbyHandler` and setLobby already derives teams, so the switch needed no extra transform.

## Verification
- lobbySettingsStorage.test.ts: 12 pass; eventHandlers.test.ts: 59 pass; `npm run check` clean. Pre-commit hooks (full test suite) passed on both commits.

## Self-Check: PASSED
