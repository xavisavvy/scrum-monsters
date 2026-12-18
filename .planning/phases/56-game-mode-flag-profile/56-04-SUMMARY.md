---
phase: 56-game-mode-flag-profile
plan: 04
subsystem: server
tags: [server, socket, access-control, game-mode]
requires: [56-01]
provides: [update_game_mode event, SessionManager.updateGameMode, combat-only event guard]
affects: [56-10 client toggle]
key-files:
  modified:
    - server/domains/SessionManager.ts
    - server/domains/SessionManager.gameMode.test.ts
    - server/websocket.handlers.ts
    - server/websocket.ts
  created:
    - server/websocket.gameMode.test.ts
    - server/websocket.combatGuard.test.ts
requirements: [SIMPLE-01, SIMPLE-02]
metrics:
  completed: 2026-12-18
---

# Phase 56 Plan 04: Mode switch and combat guard Summary

Host/co-host-only, lobby-phase-only `update_game_mode` with Ready clearing and fine-grained broadcasts, plus a single `isCombatEventBlocked` guard in the `on()` gateway that silently drops combat-only events in Simple lobbies.

## Commits
- de4d21c9 feat(game): add updateGameMode and handleUpdateGameMode (Task 1)
- Task 2 commit: feat(game): register update_game_mode and guard combat events in Simple lobbies

## What was built
- `SessionManager.updateGameMode`: permission (`lobby_settings`), `GAME_MODE_LOCKED` outside lobby phase, no-op on same mode, clears Ready and returns cleared ids.
- `handleUpdateGameMode` + `GAME_MODE_ERRORS`: broadcasts `session:settings_updated` and per-player `session:player_ready_changed`, calls `combatManager.cleanupLobby` when entering Simple, typed `game_mode_locked|forbidden|failed` errors.
- `websocket.ts`: rate limit (10, 1/s), registration, and one guard in `on()` before the handler.
- Tests: SessionManager unit tests, handler unit tests, real-socket guard tests (Simple drops attack_boss, Battle passes, toggle_ready allowed, broadcast and forbidden).

## Deviations from Plan
- Test correction: `toggle_ready` requires `{ ready: true }` payload; used that in the real-socket test. No source deviations.

## Verification
- New and existing websocket suites pass; `npm run check` clean; `lint` 0 errors; `lint:names` OK; `isSimpleMode` count in websocket.ts is 0. shared/permissions untouched.
- Full `npm test` runs in the commit hook.

## Self-Check: PASSED
