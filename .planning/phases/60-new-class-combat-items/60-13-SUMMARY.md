---
phase: 60-new-class-combat-items
plan: 13
subsystem: ui
tags: [client, desktop, items]

requires:
  - phase: 60-new-class-combat-items
    provides: "60-01: ITEM_ORDER, item colours, refusalReason; 60-08: useItemRefusals, useCountPulse, useItemStore.announcement"
provides:
  - Desktop item bar that shows only held items and says why one can't be used
  - Downed banner that mentions Revive tokens, on desktop and phone
affects: [60-16, 60-17]

tech-stack:
  added: []
  patterns:
    - A component that returns null while empty stays mounted, so the first thing to appear counts as a change

key-files:
  created:
    - client/src/components/game/combat/ItemBar.test.tsx
  modified:
    - client/src/components/game/combat/ItemBar.tsx
    - client/src/components/game/BattleScreen.tsx
    - client/src/components/game/DownedOverlay.tsx
    - client/src/components/game/DownedOverlay.test.tsx
    - client/src/components/game/PlayerController.tsx
    - client/src/components/game/PlayerController.test.tsx
    - client/src/components/game/phone/PhoneBossArea.tsx
    - client/src/components/game/phone/PhoneBossArea.test.tsx
    - client/src/lib/stores/useTutorial.tsx
    - client/src/test/battleRenderScope.test.tsx

key-decisions:
  - "An unavailable cell's title adds only the reason (first sentence of the refusal); the click toast is the full sentence"
  - "The live region is ItemAnnouncement, exported by ItemBar.tsx and rendered in the desktop battle only, so phone and desktop cannot both announce"

requirements-completed: [ITEM-05]

duration: 30min
completed: 2026-12-31
---

# Phase 60 Plan 13: Desktop Item Bar and Downed Banner Summary

**The desktop bar shows only the items you hold and explains the ones you can't use, and a downed player is told that a Revive token works too.**

## Task Commits

1. **Task 1: desktop item bar** - `d1c7c920` (feat)
2. **Task 2: downed banner and tutorial text** - `39861b41` (feat)

## What was built

- `ItemBar`: held items in `ITEM_ORDER`, 3 columns of 56px (4 of 44px at a window height of 500px or less), colours inline from `hex`, count pulse, `title` and `aria-label` per Surface 3.
- Unavailable cells are `aria-disabled` and dimmed; a click toasts the sentence with id `item` and sends nothing. Pointer clicks wait 300 ms after the inventory changes; Enter and Space do not.
- Spectators already got no bar from `BattleScreen`; a test now covers it.
- `DownedOverlay` has `alreadyRevived`, passed from both mounts. Registry order gives `Bard, Paladin or Cleric`, the same as the UI-SPEC.
- `hint:first-item` reads `You got an item. Use it during a battle.` Nothing triggers this hint today, so nobody sees it yet. No trigger was added.

## Deviations from Plan

**1. [Rule 3] Two test files outside `files_modified`**
- `battleRenderScope.test.tsx` mocks `ItemBar.tsx`, so the mock needed the new `ItemAnnouncement` export (`d1c7c920`).
- `PlayerController.test.tsx` got two cases proving the desktop mount passes `alreadyRevived` (`39861b41`).

**Other notes**
- Each task is one commit with its tests; there is no separate RED commit, and the tests were not run against the old code first.

## Found, not fixed (outside this plan's files)

Both are from reading the code; neither was reproduced in a browser.

1. **The "You got a ..." announcement is probably never read out.** Random items are awarded when a ticket closes. `GamePage` then shows `TicketCompleteScreen` (or `VictoryScreen`), not `BattleScreen`, so no live region in the battle screen is mounted, and `announcement` empties after 3 s. A phone region inside the action buttons (60-12) would have the same gap. A likely fix is one region in `GamePage`, replacing both.
2. **The client does not seem to clear `revivedBy` between tickets.** The server deletes it (`resetCombatProjection`), but I found no client handler that does, short of a full lobby sync. A player revived on one ticket and downed on a later one would see the healer-only line, and `useItemRefusals` would treat a downed ally the same way (`noneRevivable`). `useReviveByTap` reads the same field. 60-16 or a follow-up should check this.

## Verification

Run in the worktree with `VITEST_MAX_WORKERS=3`.

| Command | Result |
|---------|--------|
| `npx vitest run client/src/components/game/combat/ItemBar.test.tsx` | 1 file, 10 tests passed |
| `npx vitest run` on `DownedOverlay.test.tsx`, `PhoneBossArea.test.tsx`, `PlayerController.test.tsx`, `useTutorial.test.ts` | 4 files, 79 tests passed |
| `npm run check` | exit 0 after each task |
| Full suite, pre-commit hook on `39861b41` (stands for `npm test`) | 320 files, 5594 passed, 3 skipped |
| `npm run lint` | 0 errors, 75 warnings |
| `npm run lint:names` | passed |

## Not verified

- Nothing was looked at in a browser: bar size and overlap, short windows (500px and 501 to 600px high), the pulse, and the banner at 320 wide. Positions are measured in 60-17.
- No screen reader was used.

## Self-Check: PASSED

`ItemBar.test.tsx` exists; commits `d1c7c920` and `39861b41` are in `git log`.
