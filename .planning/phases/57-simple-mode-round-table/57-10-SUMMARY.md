---
phase: 57-simple-mode-round-table
plan: 10
subsystem: client-ui
tags: [client, ui, table, simple-mode]
requires: [57-02, 57-03, 57-07]
provides: [SimpleTable, TeamHalfResult, useTableLayout, finalizePicksStore]
affects: [57-11]
key-files:
  created:
    - client/src/components/game/simple/table/finalizePicksStore.ts
    - client/src/components/game/simple/table/TeamHalfResult.tsx
    - client/src/components/game/simple/table/TeamHalfResult.test.tsx
    - client/src/components/game/simple/table/useTableLayout.ts
    - client/src/components/game/simple/table/SimpleTable.tsx
    - client/src/components/game/simple/table/SimpleTable.test.tsx
decisions:
  - Host finalize picks are staged in a zustand store keyed by ticket; nothing is emitted from a half (D-28)
  - Team results render below the table in a grid on both layouts, not inside each half's bottom third
metrics:
  tasks: 2
  completed: 2026-12-18
---

# Phase 57 Plan 10: Round Table Composition Summary

DOM round table seated purely from server `seatIndex`, with face-down cards while voting, staggered flips, per-team spread and consensus/nearest after reveal, and host per-team finalize picks staged client-side.

## Commits
- e48ed202 feat(ui): add team half result and staged finalize picks store
- 9bebbc8f feat(ui): compose round table with seats, flips, team results and bench

## What was built
- `finalizePicksStore.ts`: `useFinalizePicks` (per-ticket picks, reset on ticket change), `selectTeamStatuses`, `buildDeck`, `getValidPicks`, `buildFinalizePayload`.
- `TeamHalfResult.tsx`: spread, "Consensus"/"Nearest"/"No estimate", host select + `Finalize {N}` / `Picked: N` / `Change`, 150 ms result cross-fade.
- `useTableLayout.ts`: wide/portrait from container width via ResizeObserver (guarded).
- `SimpleTable.tsx`: oval, seats via `getSeatPosition`, flip delays via `getFlipRanks`/`getFlipDelayMs`, centre text, break line, team results, ticket-mode `TeamFinalizePanel`, `SpectatorBench`, `SrVoterList`, empty state, 15 s offline dimming, bob pause at reveal and while the tab is hidden.

## Verification
- `npx vitest run client/src/components/game/simple/table/ client/src/components/game/canvasIndependence.test.ts`: 68 passed.
- `npm run check`: clean. Pre-commit full suite: 2677 passed.

## Deviations from Plan

**1. [Rule 1 - Spec inconsistency] Nearest card for [5,5,5,8]**
- The plan's behavior example says nearest is 8 and the button is `Finalize 8`. The shared `computeNearestCard` (D-18, median rounded up) gives 5 for that set. I kept the shared helper as the source of truth and wrote the test for 5 (choosing 8 manually then stores 8).
- This appeared as the only failing run before the test was corrected. A true RED-first run was not recorded: tests and implementation for each task were written together and committed together, per the parallel-executor instructions.

**2. [Layout] Team results placement**
- Results render in a grid below the table (stacked under 480 px) on wide as well as portrait, instead of overlaying each half's bottom third on wide. Avoids overlapping stool rows; the DOM contract (one result per team) is unchanged.

**3. [Implementation note] Seat player ids**
- `TableSeat` has no player-id attribute and is outside this plan's files, so each seat is wrapped in a `display: contents` div carrying `data-player-id`.

## Known Stubs
None.

## Self-Check: PASSED
All six files exist; commits e48ed202 and 9bebbc8f present. STATE.md, ROADMAP.md and REQUIREMENTS.md untouched.
