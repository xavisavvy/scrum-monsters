---
phase: 58-throwing
plan: 12
subsystem: ui
tags: [react, zustand, a11y, simple-mode]
requires:
  - phase: 58-throwing (plan 04)
    provides: PixelArt and SPLAT_ART
  - phase: 58-throwing (plan 05)
    provides: throwStore announcement, useThrowPrefs, useGameState.throwTitle
  - phase: 58-throwing (plan 06)
    provides: hasVoted
  - phase: 58-throwing (plan 08)
    provides: stats:session_summary.throwTitle
provides:
  - One-time throwing hint and reserved status height in SimpleScreen
  - throw-announcement live region
  - ThrowTitleCard in the Simple victory and game_over report slot
affects: [58-10 picker (must call dismissHint), phase 58 UAT]
tech-stack:
  added: []
  patterns: [store-subscribing leaf component for a live region]
key-files:
  created:
    - client/src/components/game/simple/ThrowTitleCard.tsx
    - client/src/components/game/simple/ThrowTitleCard.test.tsx
  modified:
    - client/src/components/game/simple/SimpleScreen.tsx
    - client/src/components/game/simple/SimpleScreen.test.tsx
    - client/src/pages/GamePage.tsx
    - client/src/pages/GamePage.simple.test.tsx
key-decisions:
  - "A repeated throw outcome within 3 s is left as the store has it: the UI-SPEC's 3 s clear only, no extra re-announce trick"
patterns-established: []
requirements-completed: [THROW-01, THROW-07]
duration: about 10min
completed: 2026-12-24
---

# Phase 58 Plan 12: Throwing hint, result line and Tomato Magnet Summary

**Waiting voters get a one-time hint, screen-reader users hear what their own throw did, and the Simple end screens name the most-hit player or players.**

## Performance

- **Duration:** about 10 min (09:54Z to 10:04Z)
- **Tasks:** 2 of 2
- **Files:** 6

## Task Commits

1. **Task 1: Hint and throw announcement** - `6f311270` (feat)
2. **Task 2: Tomato Magnet card** - `1e911952` (feat)

Tests were written first and seen failing for both tasks. Each task is one commit (executor rules), so there is no separate `test(...)` commit.

## For plan 58-10: who dismisses the hint

This plan only reads `useThrowPrefs.hintDismissed`. **Nothing in this branch calls `dismissHint()`.** The call belongs to `client/src/components/game/simple/table/ThrowPicker.tsx` (plan 58-10, Task behaviour: "A ready click emits throw_item once, starts the cooldown, dismisses the hint and calls onThrown"), imported from `@/lib/settings/throwPrefs`. If 58-10 lands without it, the hint never goes away (D-04). Check after the merge:

```
grep -rn "dismissHint()" client/src --include=*.tsx
```

## Behaviour notes

- **The hint needs three online voters in practice.** It shows only where the status would be "Waiting for the others…" and another online player has voted. With only two voters, both being in means either "Everyone has voted…" (auto-reveal off) or the countdown (auto-reveal on). This follows the plan and UI-SPEC; UAT needs at least three voters to see it.
- **Repeated outcomes may be silent.** `throwStore` clears the announcement 3 s after the latest one (UI-SPEC Surface 11). The cooldown is 2 s, so the same outcome at the same target can repeat first; the text then does not change and a screen reader may say nothing. Each repeat also restarts the 3 s. I followed the UI-SPEC and added nothing on top.
- **Title and opt-outs (D-21).** The card shows only the names and the shared count the server sent. Nothing lists other players or zero counts.

## Deviations from Plan

None in the code. The test seed for the hint adds a third voter who has not voted, for the reason above.

## Issues Encountered

The first commit attempt for Task 1 was rejected by the pre-commit hook: 3 tests in 2 files failed out of 3062. One was `client/src/App.sessionTeardown.test.tsx` (not touched here; it passes alone). The output was truncated, so I did not identify the other file. A full `npm test` run right after passed (213 files), as did the hook on the retry and on Task 2 (214 files). I treat it as intermittent under load; my changes are not shown to be the cause.

## Known Stubs

None.

## Not verified

No server or browser was run. Not checked by eye: that the status line, table and hand stay still when the hint appears or goes at 320, 375, 667x375 and 1280; the card's layout with long names at 320px; and what a real screen reader says.

## Self-Check: PASSED

- Files exist: `ThrowTitleCard.tsx`, `ThrowTitleCard.test.tsx` (both in commit `1e911952`)
- Commits exist: `6f311270`, `1e911952`
- Plan's four vitest files: 4 files, 60 tests passed
- Pre-commit full suite on `1e911952`: 214 files, 3074 passed, 3 skipped
- `npm run check`: exit 0
- `npm run lint`: 0 errors, 70 warnings
- `npm run lint:names`: exit 0
- `grep -c "<ThrowTitleCard" client/src/pages/GamePage.tsx`: 2
- `SimpleReport.tsx` unchanged against BASE; no `currentPlayer.hasSubmittedScore` or `currentScore` read in `SimpleScreen.tsx`
