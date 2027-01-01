---
phase: 60-new-class-combat-items
plan: 12
subsystem: ui
tags: [client, phone, items]

requires:
  - phase: 60-new-class-combat-items
    provides: useItemRefusals, useCountPulse, useItemStore.announcement (60-08), ITEM_ORDER and the refusal sentences (60-01)
provides:
  - One phone Items button with the total held
  - ItemsPanel, the sheet that lists held items and uses them
  - ItemAnnouncer, the phone's live region for an item you got
affects: [60-13, 60-17]

tech-stack:
  added: []
  patterns:
    - Rows ignore pointer taps for 500 ms after they appear or move; keyboard is not delayed

key-files:
  created:
    - client/src/components/game/phone/ItemsPanel.tsx
    - client/src/components/game/phone/ItemsPanel.test.tsx
    - client/src/components/game/phone/ItemAnnouncer.tsx
    - client/src/components/game/phone/ItemAnnouncer.test.tsx
  modified:
    - client/src/components/game/phone/ActionButtons.tsx
    - client/src/components/game/phone/ActionButtons.test.tsx
    - client/src/components/game/phone/YourButtons.tsx
    - client/src/components/game/phone/phone-actions.css
    - client/src/components/game/AbilityButton.tsx
    - client/src/pages/GamePage.tsx
    - e2e/phone-wide/actions.spec.ts

key-decisions:
  - "The phone's item announcement lives in GamePage, not ActionButtons, which is gone when a ticket drop arrives"
  - "A refused row shows its toast with toast.error and id item; the toast is the announcement"

requirements-completed: [ITEM-05]

duration: 35min
completed: 2026-12-31
---

# Phase 60 Plan 12: Phone Items Button and Panel Summary

**Phones now have four action buttons: one Items button with the total held, which opens a sheet listing each held item with its count and effect.**

## Task Commits

1. **Task 1: the Items panel** - `d8e6ee80` (feat)
2. **Task 2: the Items button and ticket details** - `2d64360e` (feat)
3. **Task 3: browser spec** - `5fd7305a` (test)

Tests and code were committed together, so there is no separate RED commit.

## What was built

- `ItemsPanel` covers the states of UI-SPEC Surface 2: held rows in `ITEM_ORDER`, ready, unavailable with its reason, pending, downed banner, empty, and closing when the phase leaves battle. Focus starts on the dialog and returns to the Items button. Sideways it is size `md` with two columns.
- `RoundButton` takes `aria-haspopup`, `dimmed` (faded but working, for `x0`) and `className` (the `pa-pulse` animation).
- `ITEM_BORDERS`, `ITEM_TYPES` and `.pa-item-icon` are gone.
- Ticket details list the two abilities, the Special and the held items, or one `Items` row with the empty sentence.

## Deviations from Plan

**1. [Rule 1] The live region is in GamePage, not in ActionButtons**
- **Issue:** ActionButtons is mounted only after you vote in battle. A ticket drop is awarded as the ticket closes, when it is not there, so the announcement would never be read.
- **Fix:** new `ItemAnnouncer.tsx` with its test, rendered once in `GamePage.tsx`. It renders nothing on desktop (`useIsMobile`, the same switch BattleScreen uses), so 60-13's desktop region cannot double it.
- **Files:** neither `GamePage.tsx` nor the new files are in another wave 3 plan.

**2. The empty items line in ticket details is a row**
- It uses the same row layout as the others, so a player with no items sees four `.pa-row` entries: three buttons and the empty Items row.

## Verification

Vitest runs and commits used `VITEST_MAX_WORKERS=3`.

| Command | Result |
|---------|--------|
| `npx vitest run client/src/components/game/phone/ItemsPanel.test.tsx` | 1 file, 12 tests passed |
| `npx vitest run client/src/components/game/phone client/src/pages client/src/components/game/AbilityButton` | 28 files, 360 tests passed |
| `npm run check` | exit 0 |
| Full suite, pre-commit hook on `2d64360e` and on the spec commit (stands for `npm test`) | 321 files, 5593 passed, 3 skipped, both times |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `E2E_PORT=5112 node scripts/e2e/phone-wide.mjs actions --jobs 1` | bug-hydra and meeting-lich passed, 2 tests each |

The browser spec covers the four buttons at 375x667, 667x375, 390x844, 844x390, 375x548, 667x325 and 320x568 (44px there), and the empty panel at 375x667, 667x375 and 667x325. I looked at the pictures at 375x667 and 667x375.

## Not verified

- The panel with items in it has not been seen in a browser: row layout, two columns, scrolling at 325px high and the downed banner are left to 60-17.
- The pulse has not been watched, and no screen reader was used.
- No real phone: thumb reach, mis-taps and emoji rendering on iPhone and Android.

## For later plans

- **60-13:** the desktop live region planned for `BattleScreen` has the same problem as the phone's would have had: BattleScreen is not mounted when a ticket drop arrives, so `You got a {item}` is not read on desktop. The fix is to drop the `isMobile` check in `ItemAnnouncer` and add no region to BattleScreen. If BattleScreen has one already, remove it in the same change, or desktop announces twice during a battle.
- **60-17:** the panel rows are `.items-row` inside `.items-panel`. A row ignores pointer taps for 500 ms after the panel opens.

## Self-Check: PASSED

The created files exist and the task commits are in `git log`.
