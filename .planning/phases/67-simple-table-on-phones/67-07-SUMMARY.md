---
phase: 67-simple-table-on-phones
plan: 07
subsystem: ui
tags: [client, table]
requires: ["67-04", "67-05", "67-06"]
provides:
  - "PhoneTable: label line, seats, +N, empty state, layout key for ThrowLayer"
  - "PhoneSeat and MoreSeat, one button each"
affects: ["67-11"]
tech-stack:
  added: []
  patterns: ["one flat list of absolutely placed seats; rows and pairs differ in CSS only, so no card remounts"]
key-files:
  created:
    - client/src/components/game/simple/phone/PhoneTable.tsx
    - client/src/components/game/simple/phone/PhoneTable.test.tsx
    - client/src/components/game/simple/phone/PhoneSeat.tsx
    - client/src/components/game/simple/phone/MoreSeat.tsx
    - client/src/components/game/simple/phone/phone-seats.css
  modified: []
key-decisions:
  - "Pairs are a CSS grid on the same elements as rows, because a wrapper around hero and card would remount the card"
  - "The empty state shows whenever nobody sits at the table, also when people are watching"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 07: Phone Table Summary

**The phone's table draws itself for any size and number of voters, with every seat one button and everyone else counted behind "+N".**

C2 and C4 are not marked complete: nothing mounts the table until plan 11.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 7033e8dc | PhoneSeat, MoreSeat, styles, tests |
| 2 | 388ead5d | PhoneTable, tests |

## Results

- 48 tests in PhoneTable.test.tsx pass. Whole unit suite at 388ead5d: 5096 passed, 3 skipped.
- `npm run check` and `npm run lint:names` pass; `npm run lint` has 0 errors. SimpleTable.test.tsx is unchanged against main.
- T-67-18: scores planted for 32 players are nowhere in the HTML or the layout key before the reveal, and are found after it.
- T-67-20: one vote draws one seat again, not all.

## Not checked here

How it looks. happy-dom applies no layout, so the CSS (overlaps, text fit, mirrored pairs, the 2px bob) has never been seen in a browser.

## For plan 11

- Give PhoneTable a parent with a definite height: it is 100% high, and the seats never push it open.
- `layoutState` must change in the same render that changes the table's size.
- `onLayoutKey` is called in a layout effect, first with a key for an empty plan. Put it straight into state for ThrowLayer. The callbacks need not be stable.
- Seats slide for 200ms to a new place, so ThrowLayer measures them at the start of the slide. Look at throws during a join in the browser.
- The table takes focus itself when a focused seat goes away. When a panel is open, its own `onCloseAutoFocus` must do that.

## Deviations from Plan

- `PhoneTable` has no written `JSX.Element` return type: the global `JSX` namespace does not exist here. The inferred type is the same.
- Reduced motion comes from `useReducedMotion` through the data attribute, not from CSS, because the plan allows no media queries.
- On narrow seats "+N" wraps to two lines: `+12 see votes` is wider than a 163px seat.
- Tests were written with the code, not seen failing first: the wave's rules ask for green commits.

## Known Stubs

None.

## Self-Check: PASSED

The five files and both commits exist.
