---
phase: 57-simple-mode-round-table
plan: 16
subsystem: ui
tags: [simple-mode, layout, mobile, gap-closure]
requires: ["57-13"]
provides:
  - SimpleTable box sized from getTableExtentPct and TABLE_TOP_CLEARANCE_PX
  - Shorter phone oval for few players
affects: [57-18, 57-19]
key-files:
  modified:
    - client/src/components/game/simple/table/SimpleTable.tsx
    - client/src/components/game/simple/table/SimpleTable.test.tsx
requirements-completed: [SIMPLE-11, SIMPLE-03]
completed: 2026-12-19
---

# Phase 57 Plan 16: Table box sizing Summary

SimpleTable now sizes its box from the tested geometry (`getTableExtentPct`, `TABLE_TOP_CLEARANCE_PX`) and shrinks the phone oval to the occupied rim rows, with seats never moving.

## Tasks

1. Box height from getTableExtentPct and shared top clearance - commit 8a5392d6. Removed `extraPct`/hard-coded 14 % tail and `mb-8`/`mb-2`; label row (wide) and centre text (portrait) use inline `marginBottom` from `TABLE_TOP_CLEARANCE_PX`. scale = bottomPct / 100; aspect ratio and coordinate-group height keep the existing scheme so seats keep their percent positions.
2. Shorter phone oval - commit 507623be. Oval background (`data-testid="table-oval"`) height = `ovalPct`%; the Round table group is `pointer-events-none` (seats keep `pointer-events-auto`). 60svh cap kept; no dvh anywhere in the file.

Tests added: stool-row and rim-only box ratio, clearance margins, seat stability when a join grows the box and when the phone oval grows (4 to 5 per team), oval at most 75 % for 4 per team, full height for 6 per team / stool seat / empty / wide, and the pointer-events class.

## Deviations from Plan

- The worktree was created from an older commit; I ran `git reset --hard 9c287e36` as the startup check instructs, before any work.
- Reworded a code comment so the file contains no "dvh" substring (acceptance grep requires 0).
- Portrait team labels keep a fixed 4px bottom margin (replacing `mb-1`) as the plan said to keep a small gap there.

## Known Stubs

None.

## Self-Check: PASSED

Both commits exist; `npx vitest run client/src/components/game/simple/table/`, `npm run check` and `npm run lint:names` pass; pre-commit full suite passed (2778 tests). STATE.md and ROADMAP.md untouched.
