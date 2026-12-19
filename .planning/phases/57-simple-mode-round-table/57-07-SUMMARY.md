---
phase: 57-simple-mode-round-table
plan: 07
subsystem: client-ui
tags: [client, ui, simple-mode, framer-motion]
requires: ["57-01", "57-02", "57-03"]
provides: [SeatCard, TableSeat, PlayerNameplate, SpectatorBench, SrVoterList]
affects: []
key-files:
  created:
    - client/src/components/game/simple/table/SeatCard.tsx
    - client/src/components/game/simple/table/SeatCard.test.tsx
    - client/src/components/game/simple/table/PlayerNameplate.tsx
    - client/src/components/game/simple/table/TableSeat.tsx
    - client/src/components/game/simple/table/SpectatorBench.tsx
    - client/src/components/game/simple/table/SrVoterList.tsx
    - client/src/components/game/simple/table/tablePrimitives.test.tsx
    - client/src/components/game/simple/table/table.css
decisions:
  - "SeatCard rotation accumulates (180 + 360 per re-flip) so a label change keeps flipping forward."
  - "Card slot offset (36 px wide, 28 px portrait) is computed from SeatPosition.angle inside TableSeat; slideFrom is the negated offset."
metrics:
  completed: 2026-12-18
---

# Phase 57 Plan 07: Table primitives Summary

Prop-driven round-table parts: a 3D flip SeatCard (empty/hidden/revealed, re-flip, reduced motion), a memoised TableSeat with sprite, nameplate and card slot, a host-gated action menu, a SpectatorBench and an sr-only SrVoterList.

## Tasks

| Task | Commit | Notes |
| ---- | ------ | ----- |
| 1 SeatCard + table.css | 4de93967 | 10 tests |
| 2 Nameplate, TableSeat, SpectatorBench, SrVoterList | 7a965d04 | 23 tests |

## Verification

- Table tests: 33 passed; canvasIndependence test passes; `npm run check` clean; full pre-commit `npm test` passed on both commits (2575 tests).

## Deviations from Plan

- **TDD evidence:** RED and implementation were committed together (per the parallel-execution instruction). The SeatCard test file was first run against a missing module in effect (no `SeatCard.tsx` existed at the start; the worktree had only tableGeometry). In Task 2, the first test run against the implementation produced 2 failures: a wrong style assertion (`outline` serialises as `#ffd700 solid 2px`) and a test-data bug (spectator id did not match the viewer). Both were test fixes, not implementation changes.
- **[Rule 3]** The worktree started 1 commit behind the stated base (8816a31d); it was reset to it per the startup check, and `npm ci` was run.

## Known Stubs

None. Components are not yet wired into a screen (a later plan composes them).

## Self-Check: PASSED
