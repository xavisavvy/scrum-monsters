---
phase: 56-game-mode-flag-profile
plan: 10
subsystem: client-ui
tags: [client, ui, lobby, game-mode]
requirements-completed: [SIMPLE-01]
key-files:
  created:
    - client/src/components/game/GameModeBadge.tsx
    - client/src/components/game/GameModeBadge.test.tsx
    - client/src/components/game/GameModeToggle.tsx
    - client/src/components/game/GameModeToggle.test.tsx
  modified:
    - client/src/components/game/Lobby.tsx
    - client/src/components/game/LobbySettingsDialog.tsx
    - client/src/components/game/LobbySettingsDialog.test.tsx
metrics:
  completed: 2026-12-18
---

# Phase 56 Plan 10: Game mode picker UI Summary

Badge and hint for everyone, a server-confirmed Battle | Simple radiogroup for host and co-hosts (lobby header and Lobby Settings), mode-aware start button label, and lobby music on the shared hook.

## Commits
- ea0926f4: GameModeToggle, GameModeBadge, LobbyGameModeBar, getStartButtonLabel (tasks 1 and 2, committed together because the two files import each other)
- e3281385: Lobby.tsx, LobbySettingsDialog.tsx wiring and dialog tests (task 3)

## Notes
- Toggle selection follows the store; pending state ends on confirmation, a game_mode_* game_error, or a 3s timeout (toast "Couldn't change the game mode. Try again."). Confirmed switches call LobbySettingsStorage.updateGameMode (D-11).
- Locked dialog state (D-17) is component-tested only; not reachable in the current UI.
- Lobby.tsx no longer uses useAudio directly; the unused import and selectors were removed.
- Verification: full `npm test` (2472 passed, via commit hook), `npm run check`, `npm run lint` (0 errors), `lint:estimation`, `lint:names` all pass.

## Deviations from Plan
Tasks 1 and 2 share one commit (circular import of copy constants). Otherwise none.

## Visual baselines
e2e/visual/lobby.visual.spec.ts snapshots will change (extra badge/hint line under the lobby name). Not updated (Linux-only).

## Self-Check: PASSED
