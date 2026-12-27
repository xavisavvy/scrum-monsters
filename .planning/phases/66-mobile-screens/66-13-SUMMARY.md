---
phase: 66-mobile-screens
plan: 13
subsystem: ui
tags: [client, ui, mobile, results, e2e]
requires:
  - phase: 66-mobile-screens plans 02, 07, 09
    provides: layout checks, GameMenu and phone.css, usePhoneToastArea and PHONE_PILL_PADDING
provides:
  - "Phone end screens: one gold-bordered button in a 60px bar, live at once (no preview flag)"
  - "components/game/phone/ResultsMenu.tsx"
  - "e2e/phone-wide/end-screens.spec.ts"
affects: [66-mobile-screens wave check, desktop/phone walkthrough]
key-files:
  created:
    - client/src/components/game/phone/ResultsMenu.tsx
    - client/src/components/game/phone/phone-results.css
    - e2e/phone-wide/end-screens.spec.ts
  modified:
    - client/src/components/game/endScreens/EndScreenShell.tsx
    - client/src/components/game/endScreens/TicketCompleteScreen.tsx
    - client/src/components/game/endScreens/VictoryScreen.tsx
    - client/src/components/game/endScreens/GameOverScreen.tsx
    - "the four endScreens test files (phone cases added)"
key-decisions:
  - "On phones the content scrolls in its own box above the bar, so nothing is ever behind the bar"
  - "That box starts below the top inset, so the menu button cannot slide under the status bar"
  - "Toasts use a box of their own 56px down, which does not move with the scroll"
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 13: Phone End Screens Summary

**Ticket complete, victory and session ended now have one button in a slim bar on phones, with Copy beside the results and Abandon Quest or End Session in a menu.**

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 075e6e61 | shell, ResultsMenu, the three screens, phone unit cases |
| 2 | 2cde3ec5 | wide phone spec, plus the fixes it and the screenshots led to |

## Acceptance results

- Phone unit cases per screen (with and without the right, one bar button, Abandon only through the confirm, focus on the menu button after Cancel, End Session in Simple): pass. Existing cases unedited.
- `vitest run client/src/components/game`: 1113 passed. Full suite (commit hook): 4191 passed, 3 skipped.
- `phone-wide.mjs end-screens` (1 worker): 4 passed at 375x667, 667x375, 390x844, 844x390 and 667x325. The part is marked `long` (102s).
- `run.mjs e2e/endScreens.spec.ts e2e/simple-table.spec.ts`: 28 passed. No existing browser spec needed an update.
- `desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states.
- `npm run check`, lint (0 errors, 70 warnings) and `lint:names`: clean.
- The wave-wide run in the plan needs the merged wave and was not run.

## Deviations from Plan

- **[Rule 2] Toast area** (the known gap): `usePhoneToastArea` is called for the end screens. The spec injects a server error and checks the toast rests below the menu button.
- **[Rule 1] Glow text** (`retro-text-glow`) loses its black stroke and shadow on phones. Screenshots at phone sizes are legible.
- **[Rule 1]** A first rule that made every h3 16px ran the Battle Report column headings together. Only h2, panel titles and large text drop to 16px now.
- Headline sizes are set in `phone-results.css`, so `battleSlots.tsx` is unchanged.
- `Waiting for host...` on phones uses three dots, as the UI-SPEC writes it. Desktop keeps its ellipsis character.
- Simple has no way to reach session ended (no health), so that state is measured in Battle only.

## For later plans

- A phone spec that resizes must send a `resize` event after `resizePhone`: the stand-in notch lands after the viewport change, so `usePhoneToastArea` would keep the old insets (see `turnPhone`).
- Today's upright battle asks to turn the phone; the spec dismisses it with `addLocatorHandler`.
- `checkLayout` flags a toast that is still sliding; wait for toasts to go before measuring.
- Seen, not part of this plan: in a Simple round at 390x844 the host bar's `End Session` is cut off at the bottom edge.

## Known Stubs

None.

## Self-Check: PASSED

The three created files exist, and commits 075e6e61 and 2cde3ec5 are in the log.
