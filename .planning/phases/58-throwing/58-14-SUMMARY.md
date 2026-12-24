---
phase: 58-throwing
plan: 14
subsystem: testing
tags: [e2e, playwright, a11y, simple-mode]

requires:
  - phase: 58-throwing
    provides: "Plans 07, 08, 10-13: throwing on server and client"
provides:
  - "e2e/simple-throw.spec.ts: throw flow, layout, motion, reduced motion, axe and keyboard checks"
  - "Bot playerId, throwAt, setAllowThrows and avatarClass in e2e/helpers/simple-table.ts"
  - "Two product fixes: the hit wobble stays in its box; the host switch's name holds its visible word"
affects: [58-15, 58-16, ci]

tech-stack:
  added: []
  patterns:
    - "Server events are injected with page.routeWebSocket; the table is then sampled on every animation frame"

key-files:
  created:
    - e2e/simple-throw.spec.ts
    - .planning/phases/58-throwing/deferred-items.md
  modified:
    - e2e/helpers/simple-table.ts
    - client/src/components/game/simple/table/TableSeat.tsx
    - client/src/components/game/simple/table/ThrowLayer.tsx
    - client/src/components/game/simple/ThrowSwitch.tsx

key-decisions:
  - "The wobble turns a new seat-avatar-content element; seat-avatar-box stays still and clips it"
  - "The host switch is named 'Throwing: On' / 'Throwing: Off' (was 'Throwing')"
  - "CI runs the size loops at 320x640 and 1280x800 only, as the plan's 10-minute rule says"

requirements-completed: [THROW-01, THROW-02, THROW-04, THROW-05, THROW-06, THROW-07, THROW-08]

completed: 2026-12-24
---

# Phase 58 Plan 14: End-to-end checks for throwing Summary

**Throwing is now checked in Chromium and Firefox at four screen sizes with real sockets, and the checks found two product bugs, both fixed.**

**CI:** the e2e job would likely have passed its 30-minute cutoff, so the limit is now 45 (see "CI time").

## Product bugs fixed

1. **A hit avatar's wobble left its box** (`0fa31a44`). The element that clips the avatar was also the one that rotated. Its corners dipped up to 1.8px into the player's own nameplate at 1280px, and at 320px rose about 0.5px into the nameplate of the seat above. The avatar's contents now turn inside a still box, with the same angles and timing. Corners that poked outside are now clipped.
2. **The host's throwing switch failed axe, serious** (`87257a7c`). It showed On or Off but was named only "Throwing" (WCAG 2.5.3, label in name). Its name is now "Throwing: On" or "Throwing: Off". Nothing changes on screen.

Each has a unit test that was seen to fail first (7 failures before the fix).

## Task Commits

1. **Task 1: Bot helpers and the throw flow** - `1b860e7a` (test)
2. **Fix: wobble** - `0fa31a44` (fix)
3. **Fix: switch name** - `87257a7c` (fix)
4. **Task 2: Layout, reduced motion, class moves and accessibility** - `ac2fbd45` (test)

## Results

| Run | Result |
|-----|--------|
| Both spec files, Chromium and Firefox, 2 workers (final) | 93 of 94; see the Firefox failure below |
| New spec, Chromium, `--repeat-each=2`, 2 workers | 44 of 44 |
| New spec, Chromium, 1 worker | 22 of 22 in 7.3 min |
| New spec, Firefox, 1 worker | 22 of 22 in 7.1 min |
| New spec with `CI=1`, both browsers, 1 worker | 28 of 28 in 9.4 min |

**The one failure:** `simple-table.spec.ts` "manual reveal" on Firefox. It failed once in the final run and in 2 of 3 runs right afterwards, then passed the next 21 times. The page showed "Scrum Monsters was updated", which catches any error thrown while a route renders. The cause was found after the plan landed: React can't read some Firefox events. It is older than this phase; see `deferred-items.md`.

## CI time

- The new spec takes 14.4 minutes on both browsers with one worker on this machine, so the plan's rule applied: CI runs the size loops at 320x640 and 1280x800 only, which takes 9.4 minutes here.
- The latest e2e job on `main` took 25.0 minutes (23.1 in the test step) against `timeout-minutes: 30`.
- **Estimate:** about 34 minutes with this spec, so the job would be cut off. The estimate adds a time from this machine to a CI time, so it is rough.
- Raised to 45 minutes in `.github/workflows/e2e.yml` after the plan landed.

## Deviations from Plan

- **[Rule 1] The two fixes above.** UI-SPEC Surface 3 says `seat-avatar-box` rotates, and Surface 5 calls the sprite wrapper the box's own first child. It is now the first child of `seat-avatar-content`. Surface 8 and the copy table give the switch the name `Throwing`.
- **Tap points are 4px in from the hit area's edges.** On compact tables the card starts 42px along (the UI-SPEC target there is 42 x 44). Chromium snapped a point at 41px onto the card.
- **The keyboard test reloads before pressing Tab.** After a vote, Tab carries on from the hand into the YouTube music frame.
- **Added beyond the plan:** a side-scroll check on the host's revealed view with Finalize ticket in the bar, and on the screen element as well as the page (the screen element scrolls, so the page alone would miss it).
- **The server for local runs was started without `AI_AGENT`, `CLAUDECODE` and `CLAUDE_CODE`.** With them set, Vite forwards browser console errors to the server, and `server/vite.ts` exits on them. It stopped one full run; see `deferred-items.md`.
- **Local runs used 1 or 2 workers.** With the default 6 the dev server was too slow to load pages within the helper's 15 s.

## The loose end: host view 1 to 8px too wide

Not reproduced. Neither the page nor the screen element scrolls sideways, in either browser, at 320, 375, 667 or 1280px: while voting, with the popover open, during throws and misses, and revealed with Finalize ticket showing. 8, 16 and 32 voters are covered for the page only, by the old spec.

## For later plans

- `seat-avatar-content` is where anything drawn on an avatar goes.
- A test that finds the switch should use `/^Throwing/` or a substring match.

## Not verified

- Safari or WebKit, and no real phone.
- The new spec inside the CI container.
- The wobble was measured by this plan, then looked at in still frames of its widest angles at 1280 and 320px after landing: no visible clipping, nameplates clear.
- Whether Tab also gets stuck in the music frame in a desktop Firefox (`deferred-items.md`).

## Known Stubs

None.

## Self-Check: PASSED

- `e2e/simple-throw.spec.ts` is 773 lines (minimum 200) and has no `waitForTimeout`; `throwAt` is in the helper.
- Commits `1b860e7a`, `0fa31a44`, `87257a7c` and `ac2fbd45` are in `git log` on top of `3fb3ac73`.
- No change under `server/` or `shared/`.
- `npm test`: 217 files, 3235 passed, 3 skipped. `npm run check`: exit 0. `npm run lint`: 0 errors, 70 warnings. `npm run lint:names`: exit 0.
- Ports 5014 and 5015 had no listener after the server was stopped. 5015 was never used.
- Task 2's "both spec files pass" criterion is met except for the intermittent Firefox failure above.
