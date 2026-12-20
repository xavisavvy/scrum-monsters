---
phase: 57-simple-mode-round-table
plan: 19
subsystem: ui
tags: [walkthrough, mobile, simple-mode, gap-closure]
requires: ["57-13", "57-14", "57-15", "57-16", "57-17", "57-18"]
provides: ["Real-phone sign-off of the gap-closure table", "Tap-for-full-name on seat and bench nameplates"]
affects: [SIMPLE-11]
key-files:
  modified:
    - .planning/phases/57-simple-mode-round-table/57-WALKTHROUGH.md
    - .planning/phases/57-simple-mode-round-table/deferred-items.md
    - client/src/components/game/simple/table/PlayerNameplate.tsx
    - client/src/components/game/simple/table/TableSeat.tsx
    - client/src/components/game/simple/table/tablePrimitives.test.tsx
decisions:
  - "Stool rows below the oval are accepted in place of the outer ring of stools (D-04/D-34)"
  - "Empty oval after seat churn deferred: seats never compact, needs a design call"
  - "Full names open in a tap popover, because title never shows on touch screens"
metrics:
  completed: 2026-12-20
  tasks: 2
---

# Phase 57 Plan 19: Real-phone gap walkthrough Summary

The user checked all five gap-closure stops on a real phone and the desktop pane, and every stop passed with no changes. One piece of feedback after the last stop became a small fix: tapping a seat now shows the full name.

## Tasks

1. Setup: in-memory dev server on port 5002, a Simple lobby in the browser pane, and a scratchpad socket bot controller (join, add with long names, vote, re-vote, leave). The phone was away from the LAN, so a temporary ngrok tunnel to port 5002 carried it (user request). The record section was added in 281d0510.
2. Walkthrough, five stops (record in 57-WALKTHROUGH.md, commits c893da72 and 06b55748):
   - Stop 1 of 5, phone portrait with 4 voters per team: looks right.
   - Stop 2 of 5, address-bar scroll with 8+ seats: no resizing (60svh holds).
   - Stop 3 of 5, 16 long-named voters upright and sideways: both right; stool rows accepted.
   - Stop 4 of 5, desktop 1280 px with 32 voters revealed: no overlaps (bounding-box check), no sideways scroll.
   - Stop 5 of 5, revealed ☕ on the phone's seat and hand card, plus the Simple auto-advance wording: all right.

## Follow-up fix

After Stop 5 the user asked for the full name when tapping a player, since most names past four letters end in "…". The nameplate is now a button that opens a small popover with the full name (plus "(offline)"), and tapping the avatar opens it too. Escape or an outside tap closes it and focus returns to the nameplate. Spectator bench names get the same behaviour. Commit cc437967, with three new unit tests; the full suite passed (2797 tests).

## Deviations from Plan

- Lobby FCQHF5 was reaped while the machine slept overnight; Stops 4 and 5 used a new lobby, 43QW42.
- The lobby screen shows "Players: N / 32" counting spectators, so Stop 4 ran with the host plus 31 bots and no Watcher. The server does not enforce that number.
- The pane crops wide frames at devicePixelRatio 1.19, so the Stop 4 screenshots used a temporary `transform: scale(0.84)` on `<html>`; layout is unchanged by a transform.
- The cc437967 fix was not in the plan; it came from walkthrough feedback.

## Deferred

- Empty oval after churn: new players who join while old seats are still in their reconnect window sit on stools, and nobody moves up when those seats expire. Logged in deferred-items.md.

## Notes

- A phone left on a dead page still lets you tap cards with no sign the vote went nowhere; the user's first ☕ at Stop 5 was lost that way. Not filed as a defect; worth considering with the empty-oval item.
- Not pushed.

## Self-Check: PASSED
