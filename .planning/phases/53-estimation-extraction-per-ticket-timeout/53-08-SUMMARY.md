---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 08
subsystem: client-ui
tags: [timer, socket, estimation]
requires: [53-06]
provides: [battle-gated voting countdown, estimation:timer_updated client handler, D-19 client vote clear]
affects: [client/src/components/game/TimerDisplay.tsx, client/src/lib/socket/eventHandlers.ts]
key-files:
  modified:
    - client/src/components/game/TimerDisplay.tsx
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
  created:
    - client/src/components/game/TimerDisplay.test.tsx
decisions:
  - "timer_updated uses registerSyncedLobbyHandler; teardown is automatic via the shared registry"
metrics:
  completed: 2026-12-12
requirements: [ESTM-02]
---

# Phase 53 Plan 08: Client timer gating and D-19 vote clear Summary

TimerDisplay now renders only when the host timer is enabled and the lobby is in `battle`; the client applies `estimation:timer_updated` (D-14 re-arm, null clears) and clears a switched voter's vote marker on `session:team_changed` to spectators during battle (D-19).

## Commits
- c8734f0 feat(ui): show the voting countdown only during battle (7 tests, `data-testid="voting-timer"`)
- 4be8d3c feat(ui): apply timer re-arms and clear switched voters' votes (5 new tests)

## Deviations from Plan
None. The `session:team_changed` handler also now builds the new-team entry from the vote-cleared player, so `teams.spectators`, `players[]` and `currentPlayer` all agree.

## Verification
- `npx vitest run` on both test files: 48 passed; pre-commit full suite: 95 files, 1315 passed.
- `npm run check` exit 0; `npm run lint` 0 errors (7 pre-existing warnings).

## Known Stubs
None.

## Self-Check: PASSED
