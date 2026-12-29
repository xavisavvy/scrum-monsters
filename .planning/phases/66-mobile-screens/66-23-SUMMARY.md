---
phase: 66-mobile-screens
plan: 23
subsystem: ui
tags: [client, ui, mobile, simple, e2e]
requires:
  - phase: 66-mobile-screens plans 02, 07, 09, 13, 21
    provides: layout checks, phone-primary, usePhoneToastArea, phone lobby and end screens
provides:
  - "Phone Simple table: host bar stuck to the bottom, one gold button, toasts below the corner buttons"
  - "e2e/phone-wide/simple.spec.ts"
affects: [66-mobile-screens wave check, walkthrough]
key-files:
  created:
    - e2e/phone-wide/simple.spec.ts
  modified:
    - client/src/components/game/simple/SimpleScreen.tsx
    - client/src/components/game/simple/SimpleHostBar.tsx
    - client/src/components/game/simple/SimpleHand.tsx
    - client/src/components/game/simple/ThrowSwitch.tsx
    - client/src/components/game/simple/table/SimpleTable.tsx
key-decisions:
  - "On phones main clips sideways overflow instead of being an overflow-y box, so the host bar really sticks"
  - "Seat nameplates stay 18px tall: the avatar above opens the same popover with a 44px tap area"
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 23: Phone Simple Table Summary

**On phones the Simple host bar now stays at the bottom of the screen, so End Session is no longer cut off, and the screen has one gold-bordered button.**

## The cut-off End Session

`main` had `overflow-y-auto`. It never scrolls (the page does), but it made the `sticky bottom-0` host bar stick to `main` rather than the screen, so the bar simply sat at the end of the content. On notched sizes the bar also read `env(safe-area-inset-*)` instead of `--safe-*`. The spec checks every host button is wholly on screen at the top and end of the page. Desktop has the same `overflow-y-auto` and was left as it was (not measured on desktop).

## Violations before the fixes

From the first report run, 56 entries (7 states, 4 sizes, 8 and 16 voters).

| State | Size | Elements | Fix |
|-------|------|----------|-----|
| voting, voted, revealed, finalize | all four | Reveal cards, Advance Now, Finalize ticket, End Session, On: off screen at the top of the page (up to 1063px) | bar sticks |
| voting, voted, revealed, finalize | 390x844, 844x390 | host buttons in the bottom inset (26px, 13px) | `--safe-bottom` |
| voting, voted, revealed, finalize | 390x844 | Sound, Settings under the top inset (26, 30px) | `--safe-top` |
| voting, voted, revealed, finalize | 844x390 | Throwing switch in the left inset (39px) | `--safe-left` |
| voting to finalize (table) | 375x667, 390x844 | `Developers`, `QA` labels 10px | 12px |
| voting to finalize (table) | all four | seat and bench nameplates 72x18 (94x18), under 44x44 | not changed, see below |
| voting, voted | all four | timer and corner controls "covering" the Throwing switch or host button | artifact of the first spec (bar set to `static`); spec fixed |
| voting, voted (end of page) | 375x667, 390x844 | Player actions "covered" by the same seat's nameplate | artifact: button mostly scrolled off the top; spec hides those in that pass |
| throw-popover, results, session-ended | all four | none beyond the rows above | - |

Also found after the fixes, at 16 voters: the "Quality lowered" toast covered Sound and Settings, and its button crossed the right inset sideways. Simple now sets a phone toast area 80px below the top inset, and the spec checks a toast rests below the corner buttons and inside the insets.

## Acceptance results

- Report: 56 entries, all 7 states at all 4 sizes, each with `checked` above 0. Violations before the fixes are listed above; after them, 0.
- `phone-wide.mjs simple` (failing mode): 2 passed (8 and 16 voters).
- `vitest run client/src/components/game/simple`: 481 passed. Full suite (commit hook): 4425 passed, 3 skipped.
- `run.mjs e2e/simple-table.spec.ts e2e/simple-throw.spec.ts` (unedited): 47 of 47 on the first run with the fixes. On the final code 46 of 47: `class moves 667x375` timed out in `startSimpleTable` (a lobby toast, `Host switched to Simple mode`, never left). Alone it failed once of one, then 2 of 3. With this plan's client files put back to base it also failed 1 of 3, so it is flaky on base, not from this plan.
- `desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states, `simple-voting` included.
- `npm run check`, lint (0 errors, 70 warnings) and `lint:names`: clean.
- The wave-wide run in the plan was not run.

## Deviations from Plan

- **[Rule 3]** `ThrowSwitch.tsx` (not in the plan): `env(safe-area-inset-left)` to `var(--safe-left)`, one line.
- **[Rule 2]** Phone toast area (executor rules, 66-09), see above.
- `SimpleTicketCard.tsx`, `TeamHalfResult.tsx` and `table.css` needed no change.
- Gold button: `Cast vote` until the host has a next step (everyone voted, or discussion), then `Reveal cards` or `Advance Now`. A spectator host has it on `Reveal cards` throughout.
- Simple cannot reach session ended by play (no health), so the spec hands the page the server's `game_over` phase event.
- Commit messages name Claude Sonnet 5.6, the model that did the work.

## Not fixed, tell the user in the walkthrough

- Nameplates are under 44x44. Making them taller needs a change to the Phase 57 seat geometry. The bench nameplate (spectators) has no larger equivalent; it only shows the full name.
- Upright, the host bar is two rows (three in a split discussion) and, now that it sticks, covers that much of the table until scrolled.
- Long names truncate to two or three letters at 667x375 (Phase 57 nameplate width).

## For later plans

- `simple-table.ts` `startSimpleTable` is flaky below 768px wide (toast that never leaves, see above).
- Screenshots: the spec writes them to `E2E_SHOT_DIR`.

## Known Stubs

None.

## Self-Check: PASSED

`e2e/phone-wide/simple.spec.ts` exists; commits b36ced83, de2a41fa and 27f085ac are in the log.
