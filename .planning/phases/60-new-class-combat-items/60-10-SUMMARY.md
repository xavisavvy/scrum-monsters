---
phase: 60-new-class-combat-items
plan: 10
subsystem: ui
tags: [client, layout, avatar, class]

requires:
  - phase: 60-new-class-combat-items
    provides: artificer as the 11th class (60-05)
provides:
  - "phone avatar grid: 6 + 5 upright, 4 + 4 + 3 sideways, last row centred"
  - "desktop avatar cards: 4 + 4 + 3, last row centred"
  - browser checks of the avatar screen at every phone size, 320 wide and three desktop sizes
affects: [60-18]

tech-stack:
  added: []
  patterns:
    - Wrapping, centred flex rows with a fixed basis where a count does not divide evenly

key-files:
  created: []
  modified:
    - client/src/components/game/phone/AvatarGrid.tsx
    - client/src/components/game/phone/phone-avatar.css
    - client/src/styles/retro.css
    - client/src/components/game/AvatarSelection.phone.test.tsx
    - e2e/phone-wide/avatar.spec.ts

key-decisions:
  - "The desktop rule is scoped with `not all and (max-width: 699px)`, the exact complement of the carousel query, so fractional widths between 699 and 700 are covered"
  - "Desktop class names shrink with their card (container units), with 4px side padding, so Oathbreaker stays inside its card at 1024 wide"

requirements-completed: [AVAT-02]

completed: 2026-12-31
---

# Phase 60 Plan 10: Avatar screen for eleven classes Summary

**The avatar screen lays out 11 classes in centred wrapping rows on phones and desktop, with no card alone.**

## Task Commits

1. **Task 1: grid rules** - `de361cbc` (feat)
2. **Task 2: browser measurement** - `79e8ff7a` (test), plus a one-line lint fix `00253e42` (fix)

## Measured cell sizes (phone picker, Chromium)

| Viewport | Cell | Rows |
|----------|------|------|
| 320x568 | 44px | 6 + 5 |
| 375x667 and 375x548 | 53.2px | 6 + 5 |
| 390x844 | 55.7px | 6 + 5 |
| 667x375, 667x325, 844x390 | 72px | 4 + 4 + 3 (grid 312px) |

Desktop cards are 4 + 4 + 3 at 1280x720, 1024x768 and 768x800, with no horizontal scroll.

## Deviations from Plan

**1. [Rule 1 - Plan wrong about the code] No screen reaches the card carousel**
- The app shows the phone picker below 768px (`useIsMobile`), with or without touch, so a 650-wide window never shows the carousel.
- The 650 case checks that the phone picker shows (6 + 5), then checks the carousel rules on 11 stand-in cards added to the same page: one row, 140px cards, scrolls sideways.
- The carousel block in `retro.css` is unchanged. It is unreachable CSS today; removing it was not part of this plan.

**2. [Rule 1 - Bug] "Oathbreaker" spilled over its card border at 1024x768**
- With four cards a row and `min-width: 0`, the card was 143px and the name 154px.
- Fix: 4px side padding on desktop cards and `font-size: min(0.875rem, 100cqw / 11)` on the name. The name is about 12px at 1024 wide and 14px where there is room. The spec now fails if a name is wider than its card.
- Commit `79e8ff7a`.

**3. Additions to the spec** - a 768x800 desktop case (the narrowest width that gets cards).

## Verification

`VITEST_MAX_WORKERS=3`.

| Command | Result |
|---------|--------|
| `npx vitest run client/src/components/game/AvatarSelection.phone.test.tsx` | 1 file, 6 tests passed |
| `E2E_PORT=5110 node scripts/e2e/phone-wide.mjs avatar --jobs 1` | 16 passed |
| `npm test` (pre-commit hook on `00253e42`) | 319 files, 5574 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run build` | exit 0 |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `git status --short e2e/visual` | empty |

The first `npm run lint` failed with 2 errors (`getComputedStyle` not defined in the spec). The fix adds a `/* global */` comment; the e2e spec was not run again after that comment.

## Not verified

- No real phone, Safari or Firefox: thumb reach and how the 53px portraits read are still open (UI-SPEC "Needs a real phone").
- `e2e/visual` was not run, and no snapshot was updated.
- The Artificer still uses the Monk's stand-in art, so the two look identical until 60-18.

## For later plans

- README's "10 classes" mentioned by the UI-SPEC was not in this plan's files; a search of `README.md` found no such phrase left.

## Self-Check: PASSED

Commits `de361cbc`, `79e8ff7a` and `00253e42` are in `git log`; all five modified files exist.
