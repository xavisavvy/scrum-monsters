---
phase: 55-victory-phase-screens
plan: 06
subsystem: ui
tags: [react, end-screens, game_over]
requires: [55-01, 55-02]
provides:
  - GameOverScreen (neutral shared game_over screen with slots and sticky bar)
affects: [55-07]
key-files:
  created:
    - client/src/components/game/endScreens/GameOverScreen.tsx
    - client/src/components/game/endScreens/GameOverScreen.test.tsx
decisions:
  - "Neutral 'Session ended' card; Battle defeat art/text arrive via art/headline/subhead slots (D-05)"
  - "Dead estimate form removed (D-15); host Back to Lobby, non-host Leave Game (D-06/D-07)"
requirements-completed: [FLOW-08, FLOW-09]
duration: ~15min
completed: 2026-12-13
---

# Phase 55 Plan 06: GameOverScreen Summary

Neutral shared game-over screen built on EndScreenShell: "Session ended" card with art/headline/subhead slots, a Current Objective card using TicketTitleLink, a report slot, and a sticky bar with Back to Lobby (host, emits `return_to_lobby`) or Leave Game (non-host, via `useLeaveGame`).

## Tasks

| Task | Commit |
|------|--------|
| 1. Content: neutral card, slots, Current Objective, report | e2153c0 |
| 2. Sticky bar: host Back to Lobby, non-host Leave Game | 6ab9e4c |

## Verification

- `npx vitest run client/src/components/game/endScreens`: 52 passed (9 new for GameOverScreen)
- `npm run check` passes; eslint shows warnings only (unused destructured mock props in the test).

## Deviations from Plan

- The worktree started at 1b9b9d1, an ancestor of the required base 026d7b1; fast-forwarded with the prescribed `git reset --hard` (clean tree, no work lost).
- The test mocks `framer-motion`'s `motion` with a cached Proxy because RetroButton uses `motion.button`; no production impact.

## Known Stubs

None. Old `phases/GameOverPhase.tsx` intentionally untouched (plan 07 deletes it).

## Self-Check: PASSED
