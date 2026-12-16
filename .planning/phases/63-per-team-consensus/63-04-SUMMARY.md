---
phase: 63-per-team-consensus
plan: 04
subsystem: ui
tags: [ui, end-screens, estimation]
requires: [63-01]
provides:
  - Per-ticket arithmetic line "Dev 5 + QA 8 = 13 Story Points"
  - Absent-team hiding in detail row, compact chips and victory tiles
key-files:
  modified:
    - client/src/components/game/endScreens/TicketResultRow.tsx
    - client/src/components/game/endScreens/TicketResultRow.test.tsx
    - client/src/components/game/endScreens/VictoryScreen.tsx
    - client/src/components/game/endScreens/VictoryScreen.test.tsx
    - client/src/components/game/endScreens/formatResults.test.ts
    - client/src/components/game/endScreens/TicketCompleteScreen.test.tsx
requirements-completed: [D-02, D-11, D-12, D-13, D-15]
completed: 2026-12-16
---

# Phase 63 Plan 04: End-screen sum display Summary

TicketResultRow shows both team values and the server-provided total (`ticket.storyPoints`), skipped teams stay N/A, and teams with `present === false` disappear from the row, chips and victory tiles.

## Tasks
1. TicketResultRow `SumLine` + `visibleTeams` - commit c0194ce
2. VictoryScreen `showTeam` tiles and single-column grid; fixtures use summed storyPoints - commit fb99738
3. Follow-up: test title wording so no "Final Score" string remains in endScreens (committed with the summary)

## Verification
- vitest endScreens: 116 passed; tsc no endScreens errors; lint:names passes
- formatResults.ts untouched (D-13)

## Deviations from Plan
- Detail-variant tests use getAllByText for '—' and 'N/A' because the sum line repeats them.
- No other deviations. No stubs.

## Self-Check: PASSED
