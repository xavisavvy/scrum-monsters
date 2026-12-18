---
phase: 56-game-mode-flag-profile
plan: 08
subsystem: server-tests
tags: [server, integration-test, game-mode, reconnect]
requires: ["56-02", "56-03", "56-04"]
provides:
  - gameMode option on createEstimationHarness
  - server/test/simpleModeFlow.test.ts (7 tests)
  - server/websocket.gameModeReconnect.test.ts (4 real-socket tests)
affects: [57, 58]
key-files:
  created:
    - server/test/simpleModeFlow.test.ts
    - server/websocket.gameModeReconnect.test.ts
  modified:
    - server/test/estimationHarness.ts
requirements: [SIMPLE-02, SIMPLE-08, SIMPLE-01]
completed: 2026-12-18
---

# Phase 56 Plan 08: Simple mode integration proof Summary

End-to-end tests prove a 3-ticket Simple game runs to victory with no boss, no CombatState and no combat/combo/boss wire events, and that the mode survives reconnect, late join and live switching over real sockets.

## What was built
- Harness: `gameMode?: GameMode` option passed to `sessionManager.createLobby`.
- `simpleModeFlow.test.ts`: Simple run to victory (3 `discussion_ended`, `battle_started` without boss); no combat events after 10 minutes of fake time; XP sources only `vote`/`consensus`; session summary has votes and consensus with zero damage, bosses, revives and deaths, and `incrementUserStat` sees `totalVotes` but not `bossesDefeated` or `totalDamageDealt`; D-24 averages exactly 1500 ms (Ana) and 2500 ms (Bo) with a re-vote not double-counted; Battle round -> abandon -> switch to Simple leaves no CombatState and no combat events; Battle regression still creates a boss and CombatState.
- `websocket.gameModeReconnect.test.ts`: create with `initialSettings.gameMode`, join, host switch broadcasts `session:settings_updated` with `changedByName` and clears Ready (both directions), token reconnect mid-round carries `gameMode: 'simple'` in `lobby_sync`, `reconnect_response.lobbySync.lobby` and `system:full_state`, late join carries it, and mid-round `update_game_mode` is refused with `game_mode_locked` with no broadcast.

## Deviations from Plan
None. All tests passed against plans 56-02..04 on first run; no production code was changed. Minor: the real-socket spec uses a local `collect` helper and a short settle delay for fire-and-forget emits.

## Verification
`npm run check`, eslint on new files, `lint:names`, `lint:estimation` clean; full `npm test` ran green in both commit hooks.

## Commits
- e232c56a: test(56-08): Simple mode run, rewards and stale-combat cleanup (Task 1)
- 2aae01e4: test(56-08): reconnect, late join and live switch over real sockets (Task 2)

## Known Stubs
None.

## Self-Check: PASSED
