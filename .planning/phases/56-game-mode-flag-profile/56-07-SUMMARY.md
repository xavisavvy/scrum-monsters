---
phase: 56-game-mode-flag-profile
plan: 07
subsystem: client-ui
tags: [client, ui, end-screens, audio, simple-mode]
requires: ["56-01"]
provides:
  - SimpleReport (estimation-only session summary)
  - TicketCompleteScreen abandonLabel prop
  - useLobbyTheme hook
affects: [56-09, 56-10]
key-files:
  created:
    - client/src/components/game/simple/SimpleReport.tsx
    - client/src/components/game/simple/SimpleReport.test.tsx
    - client/src/lib/hooks/useLobbyTheme.ts
    - client/src/lib/hooks/useLobbyTheme.test.ts
  modified:
    - client/src/components/game/endScreens/TicketCompleteScreen.tsx
    - client/src/components/game/endScreens/TicketCompleteScreen.test.tsx
decisions:
  - "Thin SimpleReport component rather than a showCombat prop; SessionStatsCard untouched"
  - "Used Tailwind 3.4 min-[480px]:grid-cols-3 for the tile grid"
requirements: [SIMPLE-08]
metrics:
  tasks: 2
  completed: 2026-12-18
---

# Phase 56 Plan 07: Simple report, End Session label, lobby theme hook Summary

Estimation-only SimpleReport (Votes, Consensus, Avg. vote speed with real value or '--' for no votes), an optional abandonLabel on TicketCompleteScreen (default 'Abandon Quest'), and a shared useLobbyTheme(active) hook that starts and stops the tavern track.

## Commits
- b7115974: feat(56-07): add SimpleReport and abandonLabel on TicketCompleteScreen
- 76b28519: feat(56-07): add shared useLobbyTheme hook

## Verification
- SimpleReport, endScreens (including noEndScreensInBattle) and useLobbyTheme tests pass.
- `npm run check` and eslint on new files clean.

## Deviations from Plan
None. Plan executed as written. Lobby.tsx and EndScreenShell.tsx are unchanged. Nothing is mounted yet (plan 56-09 wires it).

## Self-Check: PASSED
