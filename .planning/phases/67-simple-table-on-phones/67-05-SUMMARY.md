---
phase: 67-simple-table-on-phones
plan: 05
subsystem: client
tags: [client, geometry]
requires: ["67-01"]
provides:
  - "planSeats, seatOrder, seatParts and fitName in simple/phone/phoneSeatPlan.ts"
  - "PhoneRoundState, PhoneViewer and PhonePanel in simple/phone/types.ts"
affects: [67-07, 67-10, 67-11]
tech-stack:
  added: []
  patterns: ["pure layout module with a table-driven test, like heroLineSlots.ts"]
key-files:
  created:
    - client/src/components/game/simple/phone/types.ts
    - client/src/components/game/simple/phone/phoneSeatPlan.ts
    - client/src/components/game/simple/phone/phoneSeatPlan.test.ts
  modified: []
key-decisions:
  - "In rows from 52px the card is 40px high even beside a 32px hero, as the UI-SPEC says; the mockup drew 32"
  - "bob in pairs needs 4px of spare height, so a centred hero has 2px above it"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 05: Phone Seat Plan Summary

**For any table size and any teams, pure functions say who sits where, who is behind "+N", and how large hero, card and name lines are.**

C2 and C4 are not marked complete: this is their arithmetic, and nothing is drawn yet.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 616040b0 | types.ts, planSeats, seatOrder and tests |
| 2 | 94b97413 | seatParts, fitName and tests |

## Results

- 95 tests in phoneSeatPlan.test.ts pass: the UI-SPEC table (nine sizes, four splits), and 0 to 32 voters per team at ten areas without an overlap, a box outside the area or a seat under 44px.
- `npm run check` and `npm run lint:names` pass; `npm run lint` has 0 errors. The whole unit suite passed in the pre-commit hook of both commits.
- The desktop table files are unchanged.

## For the plans that draw the seats

- **Pairs: centre the hero between the seat's top edge and the name.** `bob: true` counts on that: half the spare height is then above the hero. A hero at the very top edge would leave its seat by 2px while it bobs.
- `planSeats` returns null below 44px of height too, not only at 0, because no line fits.
- `seatOrder` keeps players with the same seat number together, sorted by id. `planSeats` moves the repeated one to the end. The server should never send two equal numbers, so this only shows with broken data.
- `fitName` counts characters as people see them. An emoji is one character but wider than 12px, so the clipping by CSS is still needed.
- With a card 40px wide, the hero in the narrowest pair (78px) is 30px.

## Deviations from Plan

- The tests were written with the code and committed together, not as separate failing commits: the executor rules ask for 2 to 3 commits, each green.
- The UI-SPEC and the mockup disagree on the card beside a 32px hero in rows from 52px (40 or 32 high). The UI-SPEC was followed.

## Known Stubs

None.

## Self-Check: PASSED

The three files and both commits exist.
