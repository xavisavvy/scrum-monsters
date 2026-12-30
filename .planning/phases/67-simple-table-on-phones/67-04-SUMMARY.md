---
phase: 67-simple-table-on-phones
plan: 04
subsystem: ui
tags: [client, table, refactor]
requires:
  - "67-01: the desktop reference"
provides:
  - "SeatAvatar: a player's hero at any size, with the elements ThrowLayer draws into"
  - "useSeatStatus: offline, dimmed after 15 seconds, bob paused"
  - "SeatCard size fill: takes its wrapper's size"
affects: [67-07, 67-10]
tech-stack:
  added: []
  patterns: ["seat pieces take props only; the one hook with timers sits in the layout, not in each seat"]
key-files:
  created:
    - client/src/components/game/simple/table/SeatAvatar.tsx
    - client/src/components/game/simple/table/SeatAvatar.test.tsx
    - client/src/components/game/simple/table/useSeatStatus.ts
    - client/src/components/game/simple/table/useSeatStatus.test.tsx
  modified:
    - client/src/components/game/simple/table/TableSeat.tsx
    - client/src/components/game/simple/table/SeatCard.tsx
    - client/src/components/game/simple/table/SimpleTable.tsx
key-decisions:
  - "Code was moved, not rewritten: the desktop table renders the same elements, classes and styles"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 04: Seat Pieces Summary

**A seat's hero and card can be drawn at any size, and the 15 second dimming rule lives in one hook; the desktop table uses both with its old values.**

C2, C4 and C5 are not marked complete: this plan only provides pieces for them.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 30d10768 | SeatAvatar, SeatCard `fill`, TableSeat uses SeatAvatar |
| 2 | 0b113a2c | useSeatStatus, SimpleTable uses it |

## Results

- Whole unit suite at commit 0b113a2c: 293 files, 4858 tests passed, 3 skipped.
- 13 new tests in SeatAvatar.test.tsx, 6 in useSeatStatus.test.tsx.
- The existing table tests are unchanged against main and pass.
- `npm run check` passes; `npm run lint` has 0 errors.
- T-67-10: a label planted on a hidden `fill` card is nowhere in the DOM (tested).

## Not checked here

The desktop comparison of plan 01. The orchestrator runs it after merging the wave.

## For plans 07 and 10

- Call `useSeatStatus` once per layout and pass the values down. Each call starts its own 15 seconds at mount, so a layout that is mounted later dims a player later.
- The wrapper of a `fill` card needs a fixed width and height.
- Keep a SeatCard mounted through the reveal: its flip counter is inside it.
- `SeatAvatar` is not memoized; memoize the seat around it, as TableSeat does.

## Deviations from Plan

- No separate commits for failing tests: the wave's rules ask for 2 to 3 commits, each green. The tests were written together with the code and were not seen failing first.
- The `eslint-disable` comment for `react-hooks/exhaustive-deps` did not move along. ESLint loads that plugin for `.tsx` only, so in a `.ts` file the comment itself is an error.

## Self-Check: PASSED

Both commits and the four new files exist. The branch changes only the files in files_modified, plus this summary.
