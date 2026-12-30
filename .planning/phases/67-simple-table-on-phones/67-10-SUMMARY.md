---
phase: 67-simple-table-on-phones
plan: 10
subsystem: ui
tags: [client, panels]
requires:
  - "67-03: usePlayerActions, useThrowItems"
  - "67-04: SeatAvatar"
  - "67-05: seatOrder"
provides:
  - "PlayerPanel: name, role, items to throw, reason, host actions"
  - "PlayersList: everyone at the table by team"
  - "WatchingList: everyone who watches"
affects: [67-11]
tech-stack:
  added: []
  patterns: ["a closing sheet keeps its last content, and the panel's buttons are dead while it closes"]
key-files:
  created:
    - client/src/components/game/simple/phone/PlayerPanel.tsx
    - client/src/components/game/simple/phone/PlayerPanel.test.tsx
    - client/src/components/game/simple/phone/PlayersList.tsx
    - client/src/components/game/simple/phone/WatchingList.tsx
    - client/src/components/game/simple/phone/PlayerRow.tsx
    - client/src/components/game/simple/phone/playerLists.test.tsx
    - client/src/components/game/simple/phone/phone-panels.css
  modified: []
key-decisions:
  - "Opening the players list for a team also focuses that team's first row"
  - "After the reveal an offline player's row shows the vote, and only its screen reader label still says offline"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 10: Player Panels Summary

**Three bottom sheets for the phone's Simple table: one player with throws and host actions, everyone at the table by team, and everyone who watches.**

C4 is not marked complete: nothing mounts these sheets before plan 11.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | c1c9d805 | PlayerPanel, its styles and tests |
| 2 | 573e33e8 | PlayersList, WatchingList, PlayerRow, their styles and tests |

## Results

- 40 tests in PlayerPanel.test.tsx and 23 in playerLists.test.tsx pass.
- The whole unit suite passed in the pre-commit hook of both commits.
- `npm run check` and `npm run lint:names` pass; `npm run lint` has 0 errors.
- T-67-28: scores planted for everyone are nowhere in the list's HTML before the reveal, nor while the list closes at the reveal.
- T-67-29: the HTML for a player who opted out is the same apart from name and id.
- T-67-30: actions come only from `usePlayerActions`; tested for host, co-host and player.
- T-67-31: names are React text; tested with markup in the panel.

## Not checked here

No browser run. Sizes in pixels are CSS rules (56px items, 16px reason line, 48px rows). A test reads the first two from the file; none was measured on a screen.

## For plan 11

- Keep all three mounted and close them with `null` or `open={false}`, or the slide-out is cut.
- A row calls `onClose` and then `onPick` in the same event; the panel calls `onClose` and then `onAsk`. With one `panel` state, `onPick` must set the new panel last.
- Focus: a panel opened from a list row remembers that row, which goes away with the list. Pass `onCloseAutoFocus` to send focus to the seat, the "+N" or the watching button. While one sheet opens as the other closes, the closing one must not take the focus back.
- Pass a stable `onClose` if you can; the effects that close a sheet by themselves depend on it.
- These sheets close by themselves without `ignoreTapsBriefly` when the player leaves, the phase changes or nobody is left, since nobody tapped.
- The sheets are portals, but their clicks still bubble through React to the parents of the component.

## Deviations from Plan

- The tests are in the same commits as the code, not in failing commits before it, because every commit has to be green. They were not seen failing first.
- Added: opening the players list focuses the tapped team's first row. Otherwise focus lands on the first Developer, who may be scrolled away.
- Added: the players list also closes when nobody is left at the table.
- `PlayerRow.tsx` also holds `PlayerListSheet`, the sheet both lists share.

## Known Stubs

None.

## Self-Check: PASSED

The seven files and both commits exist.
