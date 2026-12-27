---
phase: 66-mobile-screens
plan: 12
subsystem: ui
tags: [client, ui, avatar, mobile]
requires:
  - phase: 66-02
    provides: "checkLayout, openPhonePage, resizePhone, phone-wide.mjs"
  - phase: 66-07
    provides: "phone-primary, phone-bar, phone-focus"
  - phase: 66-09
    provides: "PHONE_PILL_PADDING, usePhoneToastArea"
provides:
  - "Phone avatar screen: ten classes in a 5 by 2 radio group, details, Confirm in a bottom bar"
  - "components/game/phone/AvatarGrid.tsx"
  - "confirmAvatar picks by radio name where the radio group exists"
affects: [66-mobile-screens walkthrough, later phone plans with a bottom bar]
key-files:
  created:
    - client/src/components/game/phone/AvatarGrid.tsx
    - client/src/components/game/phone/phone-avatar.css
    - client/src/components/game/AvatarSelection.phone.test.tsx
    - e2e/phone-wide/avatar.spec.ts
  modified:
    - client/src/components/game/AvatarSelection.tsx
    - e2e/helpers/lobby-flow.ts
key-decisions:
  - "CharacterDetailsPanel is reused and restyled from phone-avatar.css, so stats have one source"
  - "data-testid=phone-bar sits on the bar's content box, not on the painted bar that fills the safe areas"
requirements-completed: []
duration: 15min
completed: 2026-12-27
---

# Phase 66 Plan 12: Phone Avatar Screen Summary

**On phones all ten classes show at once under (or beside) the picked class's picture and details, with a gold Confirm Avatar in a bottom bar.** It is live on every phone, with no preview flag.

MOBL-01 and MOBL-05 are not marked complete.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 6999fd7d | phone layout, AvatarGrid, CSS, five tests |
| 2 | 11d083a6 | wide spec, confirmAvatar |

## Acceptance results

Task 1:
- Tests cover ten radios, arrow keys, the tier in the name, the Warrior default, one `select_avatar` with the picked class, and phone to desktop and back keeping the pick. The targeted run had 22 passed; `npm run check` is clean.
- There were no earlier AvatarSelection tests, and no existing test was edited.

Task 2:
- `phone-wide.mjs avatar`: 8 passed (six sizes, and both notched sizes turned).
- `run.mjs e2e/overlays.spec.ts e2e/battle.spec.ts` (2 workers): 9 passed, 1 skipped.
- `desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states.

Plan: full Vitest (commit hook) 4185 passed, 3 skipped; `npm run lint` 0 errors, 70 warnings; `lint:names` passes.

Not run: the wave-wide browser run in the plan's verification section, which needs the merged wave.

## Deviations from Plan

- The first browser run failed on the notched sizes: `phone-bar` was marked on the painted bar, which reaches into the safe area. The mark moved to an inner content box.
- The class name is white with no glow on phones, and the specialty text is white, to follow the text token rule.
- Picking another class scrolls the details back to the picture.
- Commit messages name Claude Sonnet 5.6, the model that did the work.

## For later plans

- A phone bar marked `data-testid="phone-bar"` fails check 2 on notched sizes if the marked element includes the safe padding. Mark an inner box, and put the side safe padding on the outer one (plan 19's PhoneBar).
- At 667x325 and 375x548 only the picture, name and first stat show before scrolling.
- With `E2E_SHOT_DIR` set, `avatar.spec.ts` saves one screenshot per size.

## Known Stubs

None.

## Self-Check: PASSED

The four created files exist and commits 6999fd7d and 11d083a6 are in the log.
