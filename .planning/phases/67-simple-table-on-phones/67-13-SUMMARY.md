---
phase: 67-simple-table-on-phones
plan: 13
subsystem: testing
tags: [e2e, ci, a11y]
requires:
  - "67-11: PhoneSimple and the browser helpers"
  - "67-12: simple-measure.ts and the wide specs"
provides:
  - "Phone tests for the Simple screen that CI runs in Chromium and Firefox"
  - "Throwing on phones in real browsers: panel, hits, +N, watching button"
  - "Four wide specs for the states plan 12 left open"
affects: [67-14]
tech-stack:
  added: []
  patterns: ["a raw mouse click first waits until no message covers the page (clickPoint)"]
key-files:
  created:
    - e2e/helpers/simple-sixteen.ts
    - e2e/phone-wide/simple-16-even.spec.ts
    - e2e/phone-wide/simple-16-uneven.spec.ts
    - e2e/phone-wide/simple-16-one-team.spec.ts
    - e2e/phone-wide/simple-agreed.spec.ts
  modified:
    - e2e/simple-table.spec.ts
    - e2e/simple-throw.spec.ts
    - e2e/remove-offline-player.spec.ts
    - e2e/phone-wide/end-screens.spec.ts
    - e2e/phone-wide/nudge.spec.ts
    - scripts/perf/simple-throw.ts
    - scripts/perf/README.md
    - client/src/components/game/simple/phone/PhoneHeader.tsx
    - client/src/components/game/simple/phone/PhoneHeader.test.tsx
key-decisions:
  - "CI runs the two tests of every hit, block and miss upright only; the sideways size runs locally"
requirements-completed: []
completed: 2026-12-30
---

# Phase 67 Plan 13: Browser Specs for the New Phone Screen Summary

**The specs CI runs now describe the phone screen that exists. One accessibility defect was found and fixed. Desktop is unchanged.**

C1, C2, C4 and C5 are not marked complete here: the walkthrough of plan 14 follows.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 9707db71 | simple-table.spec.ts, and the ticket button's label |
| 2 | b3c95331 | simple-throw.spec.ts |
| 3 | 3c9a29df | Removal, end screens, nudge, speed script |
| 4 | dd45d3cc | The gaps of plan 12 |

## Results

| Run | Browsers | Result | Time |
|-----|----------|--------|------|
| simple-table | both | 32 passed | 4.9 min |
| simple-throw | both | 40 passed, with the PC at 100% CPU | 8.5 min |
| remove-offline-player | both | 22 passed, 2 skipped | 6.7 min |
| All six specs of the plan together | both | 115 passed, 8 skipped, **1 failed** | 12.3 min |
| accessibility, alone, 4 times | Firefox | 8 passed, 4 skipped | 25 s |
| 15 wide specs | Chromium | all passed | 31 to 81 s each |
| Desktop comparison | Chromium | "desktop is unchanged", 0 differences | 57 s |

- **The one failure:** "lobby creation form passes WCAG AA color contrast" in Firefox waited 30 s for the network to go quiet (`networkidle`), before the page was used. This phase does not touch that test or that form. It passed 4 of 4 times alone.
- No run used retries.
- Skips in Firefox: phone emulation there sends no pointerdown. The skipped menu page test was skipped before.
- The new phone tests of simple-table take about 52 s in Chromium and 80 s in Firefox, one after the other. **That is over the plan's minute in Firefox.**
- Unit suite in the last hook run: 5336 passed, 3 skipped. `check` and `lint:names` pass. Lint: 0 errors, 75 warnings, as before.
- The speed script measured once with 16 players and small settings, on a production build. With 32 players it stops with a clear message.

## The lost click (addition B)

**Cause:** the game's own message "Quality lowered to keep the game smooth" lay over the seat. It comes when the frame rate stays low, so only on a busy PC, and covers the table at 667x375 for about six seconds. The pictures and the video of the three recorded failures show it. A raw `mouse.click` hits whatever is on top; a locator's click waits.

- A fourth recorded failure, in `toastsGone`, had the same message on screen.
- It is not a lost click in the product: the message took it. My first idea, that the closing popover takes the focus back late, was wrong. 528 clicks right after closing, some with the page kept busy, all opened the popover.
- **Fix:** `clickPoint` waits until no message is up. No retry, no fixed wait, no changed expectation. I did not stage the message on purpose to watch the fix work.
- At 1280 the raw clicks never ran, only on the phone sizes. They now run at 780x800, a desktop window with the same small avatars.

## Fixed in the client

| Seen | Fix |
|------|-----|
| **[Rule 1 - Bug]** The ticket button shows `SIMPLE-1` and `1/4`, but its label said "ticket 1 of 4", so voice control could not find it by its text (axe, serious) | Label `SIMPLE-1 1/4. Show the ticket`, with a unit test. The UI-SPEC does not give this text |

## Removed tests, and what covers them now

| Removed | Now |
|---------|-----|
| simple-table: layout at 375x667 and 667x375 | "8 voters fit", "16 voters all have a seat"; every size in phone-wide/simple*.spec.ts |
| simple-table: layout at 640x900 | "8 voters fit, also in a narrow window" |
| simple-table: layout at 320x640 | Only that Cast Vote is on screen; not a size of the UI-SPEC |
| simple-table: 32 voters on phones | simple-teams (wide, local); "16 and 16" in simple-throw |
| simple-table: the table follows a phone rotation | "a picked card survives turning the phone"; simple-moves (wide) |
| simple-throw: layout at three phone sizes | "the player panel, the hint, and a throw by hand and by keyboard" |
| simple-throw: tap area of small avatars, on phones | The same checks at 780x800; on phones the whole seat is one button |
| simple-throw: class moves and reduced motion at three phone sizes | The same checks at 375x667 and 667x375 |
| simple-throw: a11y at three phone sizes | axe in the panel test and in simple-table |

- 320 and 812 high are no longer measured for throws. In the UI-SPEC's sizes, 390x844 is the nearest to the second.
- The double tap test was rewritten: `Cancel` lies over Reveal Cards, and `Remove player` over the voted line. Neither is pressed.

## What Task 4 added

- 16 voters as 8 and 8, 14 and 2, and 16 and 0: a voter and a spectator in every state, and reopened cards and everyone in for the host as well. All eight sizes and 360x560.
- The countdown for a host who votes; an agreed result for host, voter and spectator; the red timer for all three.
- With 14 and 2, "+3" shows at 667x325 for everyone. For the host it also shows at 375x548 always, and at 360x560 only while the cards are open. That is the UI-SPEC's rule of seven 44px lines.

## Open points (nothing changed)

- **Labels from the UI-SPEC that axe calls serious** (`label-content-name-mismatch`):
  - The "+N" button shows `+9` and `7 voted`, and its label is `9 more Developers, 7 have voted. Show all players`. Voice control cannot find it by "+9". A label such as `+9 Developers, 7 voted. Show all players` would. No test runs axe on this button.
  - After the reveal a seat shows `Mia` and `5`, and its label is `Mia, Developer, voted 5`. The label starts with the name, so this matters little. The test leaves out this one rule for seats and checks the name instead.
- With motion on, a miss flies past and leaves no mark, as on desktop. The miss mark shows with reduced motion only. The UI-SPEC's "+N" section reads as if it always showed.

## Not covered

- 16 and 16: reopened cards, everyone in as a state of its own, and any viewer but the host.
- The host's reveal and throws on a real phone, and Safari.
- Firefox with real taps; its phone tests use mouse clicks.
- How long these specs take on CI. The new throwing tests are fewer there, but nothing was measured.
- A throw by a spectator from their own phone. The test watches a spectator's throw from the host's phone.

## Notes for the merge of fix67-review

The new tests call `tapsCount` after opening a panel and before the next tap, so they should also pass when panels swallow taps for 500 ms. That was not run against the branch.

## Deviations from Plan

- Task 4 and the tests at 780x800 are additions.
- scripts/perf/README.md was changed too: its example used 32 players.
- One spec file was edited while an old run of mine was still going. That run was discarded and everything ran again.

## Known Stubs

None.

## Self-Check: PASSED

The created files and the four commits exist. No picture or throwaway script is in the repo.
