---
phase: 57-simple-mode-round-table
plan: 02
subsystem: shared, client
tags: [shared, client, pure-functions, simple-mode, tdd]
requires: []
provides:
  - "BREAK_VOTE literal and VoteValue type (shared/voteValue.ts)"
  - "voteLabel, formatVoteSpread, computeNearestCard, describeTeamResult, countBreakVotes (shared/nearestCard.ts)"
  - "getTableLayout, getSeatPosition, getFlipRanks, getFlipDelayMs (tableGeometry.ts)"
affects: [57-03, 57-04, 57-05]
tech-stack:
  added: []
  patterns: ["pure helpers over structural inputs", "geometry as pure function of (index, team, layout)"]
key-files:
  created:
    - shared/voteValue.ts
    - shared/nearestCard.ts
    - shared/nearestCard.test.ts
    - client/src/components/game/simple/table/tableGeometry.ts
    - client/src/components/game/simple/table/tableGeometry.test.ts
  modified: []
key-decisions:
  - "Break card is the vote literal 'break' (single value to redact and reveal)"
  - "Numeric nearest = smallest card >= median, else largest card; T-shirt = index floor(n/2) of sorted size indices"
  - "Seat geometry is total: NaN/negative/Infinity map to index 0, index clamped at 10000"
requirements-completed: [SIMPLE-03, SIMPLE-05, SIMPLE-11]
duration: 15 min
completed: 2026-12-18
---

# Phase 57 Plan 02: Break literal, result maths and seat geometry Summary

Pure, tested helpers for the round table: the break-card literal, spread/nearest-card/consensus maths (D-12, D-18, D-19, D-30) and overlap-free seat geometry for up to 64 seats per team in both layouts.

## Tasks

| Task | Commit | Files |
| ---- | ------ | ----- |
| 1. Break literal and result maths | c58e3f0e | shared/voteValue.ts, shared/nearestCard.ts, shared/nearestCard.test.ts |
| 2. Seat geometry and flip stagger | a19f4c29 | tableGeometry.ts, tableGeometry.test.ts |

## TDD evidence

The pre-commit hook runs the full suite, so a failing commit was not possible; test and implementation were committed together per the execution instructions. RED state: before the implementation files existed, both test files failed to import (module not found). GREEN: 18 tests in nearestCard.test.ts and 10 in tableGeometry.test.ts pass; full suite 2542 passed; `npm run check` clean.

## Geometry constants

- Wide: rim ellipse centre (50,50), radii 50/50 percent; rim seats at -70 + 28*i degrees around each half (Developers centre 180, QA centre 0, index 0 at top). Stool rings 1 and 2: 10 per half at 140/9 degree step, radius factors fx = 1 + 0.12*ring, fy = 1 + 0.25*ring. Index 26+: rows below the table, 7 per row, x from 6 to 44 percent (mirrored for QA), first row y = 135, row step 16.
- Portrait: rim x = 4 (QA 96), y = 15 + 14*i; stool column x = -10 (QA 110), y = 22 + 14*j (half-step stagger); index 12+: rows of 3 at x = 10/25/40 (mirrored), first row y = 112, row step 12.
- Flip: 300 ms beat, delay = rank * min(40, 600/n); 32 seats start last card at 881 ms.

## Deviations from Plan

None in behavior. Commit message body lines are limited to 100 characters by commitlint, so the first commit attempts were rejected and reworded (no code change).

## Known Stubs

None.

## Self-Check: PASSED

All five files exist; commits c58e3f0e and a19f4c29 exist.
