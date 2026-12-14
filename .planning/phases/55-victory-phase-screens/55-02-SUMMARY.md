---
phase: 55-victory-phase-screens
plan: 02
subsystem: client-ui
tags: [react, layout, session]
requires: []
provides:
  - EndScreenShell (scroll container, sticky Actions bar, backdrop, music, fade)
  - EndScreenSlotProps, getEndScreenFade
  - useLeaveGame, LEAVE_GAME_DESTINATION
affects: [55-01, 55-03]
key-files:
  created:
    - client/src/components/game/endScreens/EndScreenShell.tsx
    - client/src/components/game/endScreens/EndScreenShell.test.tsx
    - client/src/components/game/endScreens/useLeaveGame.ts
    - client/src/components/game/endScreens/useLeaveGame.test.tsx
decisions:
  - "Leave flow uses clearSession() plus snapshot reset, not clearReconnectionState(), to keep the heartbeat alive"
  - "Store cleared in an unmount cleanup so GamePage auto-join cannot re-join"
metrics:
  tasks: 2
  files: 4
  completed: 2026-12-13
---

# Phase 55 Plan 02: End-screen shell and leave hook Summary

A viewport-height scroll shell with a sticky bottom Actions bar plus a tested non-host leave hook (one `leave_lobby` emit, session cleared, replace-navigate to `/`, store cleared after unmount).

## Tasks

1. EndScreenShell + tests (commit feat(55-02): add EndScreenShell scroll container with sticky action bar)
2. useLeaveGame + tests (commit feat(55-02): add useLeaveGame non-host leave flow)

## Deviations from Plan

- **Test-only adjustments (Rule 3):** happy-dom drops the `dvh` unit from inline styles, so the 100dvh check reads the source file instead of `style.height`. framer-motion's `motion.div` is mocked to a plain div in the shell test because happy-dom throws unhandled `AbortError` on animation cancel at unmount.
- **Environment:** the fresh worktree had no `node_modules`; a junction to the main checkout's `node_modules` was created (git-ignored, not committed). The worktree was also reset to the expected base 6cb9646 per the startup check.

## Verification

`npx vitest run client/src/components/game/endScreens` passes (11 tests); `npm run check` and `npm run lint:names` pass.

## Known Stubs

None.

## Self-Check: PASSED
