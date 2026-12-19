---
phase: 57-simple-mode-round-table
plan: 06
subsystem: client-store-settings
tags: [client, store, settings, simple-mode]
requires: [57-03]
provides:
  - seatIndex mirrored into the client store (players[] and teams[*])
  - Simple vote clear on any team change during battle (D-31)
  - lobby.revealCountdown / lobby.revealReason and the useRevealCountdown hook
  - Simple-only autoReveal setting (dialog + presets)
affects: [57-10, 57-11]
key-files:
  modified:
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
    - client/src/lib/utils/lobbySettingsStorage.ts
    - client/src/lib/utils/lobbySettingsStorage.test.ts
    - client/src/components/game/LobbySettingsDialog.tsx
    - client/src/components/game/LobbySettingsDialog.test.tsx
  created:
    - client/src/lib/hooks/useRevealCountdown.ts
    - client/src/lib/hooks/useRevealCountdown.test.ts
requirements: [SIMPLE-03, SIMPLE-09, SIMPLE-10]
metrics:
  tasks: 2
  completed: 2026-12-18
---

# Phase 57 Plan 06: Client store and settings wiring Summary

The client store now carries seat indices, the 3-2-1 reveal countdown and the reveal reason. Hosts of Simple lobbies get an "Auto-reveal when everyone has voted" toggle that no other settings edit can reset.

## Commits
- 4394bb08 feat(game): store seats, Simple vote clear and reveal countdown
- 59eff5d4 feat(game): add Simple-only auto-reveal setting that survives other edits

## What changed
- `eventHandlers.ts`: `seatIndex` copied on `session:player_joined` and `session:team_changed` (players, teams, currentPlayer). Simple lobbies clear the vote on any team change during `battle`; Battle keeps the spectators-only rule. New `estimation:reveal_countdown` handler anchors `startedAt` to the client clock at receipt. `votes_revealed` stores `revealReason`.
- `useRevealCountdown()`: returns 3/2/1 then null; null outside `battle`.
- `LobbySettingsDialog.tsx`: Simple-only auto-reveal row (default off, disabled unless host/co-host in the lobby phase). Every `onEstimationUpdate` call (scale, auto-advance, T-shirt values, auto-reveal) now spreads the current `estimationSettings`. This also fixes a pre-existing drop of `autoAdvance` on scale and T-shirt edits. The timer section was already ungated, so it shows in Simple lobbies (SIMPLE-09).
- `lobbySettingsStorage.ts`: `autoReveal` default false; loaded only when boolean.

## TDD / RED evidence
Tests were written alongside the implementation. RED was verified by reverting the implementation files and re-running: `eventHandlers.test.ts` gave 5 failed / 62 passed; the dialog and storage tests gave 9 failed / 35 passed. With the implementation restored all pass, and `npm run check` is clean.

## Deviations from Plan
- [Rule 3] The worktree started behind the expected base (HEAD ca276a01, no 57-03 work), so I reset it to 8816a31d as the worktree check prescribes, then ran `npm ci`.
- [Rule 1] In the team_changed handler, `teams[newTeam]` now filters out an existing entry for the moved player before appending, and the appended copy carries the new `team` value. This avoids duplicates when the seat event replays.
- [Rule 3] The dialog test's `sonner` mock gained `dismiss` because the GameModeToggle calls `toast.dismiss`.
- The dialog test for non-host disabling uses a non-lobby phase instead, because non-host viewers get no dialog at all.

## Known Stubs
None.

## Self-Check: PASSED
Both commits exist; the targeted test files pass, and the pre-commit full `npm test` passed on both commits.
