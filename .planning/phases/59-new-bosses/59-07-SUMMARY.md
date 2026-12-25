---
phase: 59-new-bosses
plan: 07
subsystem: ui
tags: [ui, combat, accessibility, mobile]

requires:
  - phase: 59-new-bosses (plan 05)
    provides: "specialWarning, WARNING_TEXT, EFFECT_UI, boss_miss animations, FloatingDamage 'miss'"
  - phase: 59-new-bosses (plan 18)
    provides: "getBossImage and getLairBackground"
provides:
  - "BossStatusRow: warning, phased-out chip or 'Phase N of M' in a fixed 32px row, plus useSpecialWarningText, usePhasedOutSeconds, useHasVoted and SHOW_ORDINARY_WARNINGS"
  - "BossStatusStrip: phone copy of the warning and chip"
  - "Phase-out jitter, glitch and fade on the boss sprite, and MISS popups"
affects: [59-15 intro card and sr-only intro text, 59-16 real-browser size checks]

tech-stack:
  added: []
  patterns:
    - "Sprite effects go on a wrapper, because the img's inline animation and opacity override classes"

key-files:
  created:
    - client/src/components/game/BossStatusRow.tsx
    - client/src/components/game/BossStatusRow.test.tsx
    - client/src/components/game/BossStatusStrip.tsx
    - client/src/components/game/BossStatusStrip.test.tsx
  modified:
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/BossDisplay.test.tsx
    - client/src/components/game/BattleScreen.tsx
    - client/src/styles/retro.css

key-decisions:
  - "The row's live region is role=status, not aria-live, because an existing test reads the first aria-live=polite element"
  - "Warning names are resolved once, when the warning arrives, so the spoken sentence cannot change and be read twice"
  - "One commit per task: the pre-commit hook runs the full suite, so a failing test can't be committed with hooks on"

requirements-completed: [BOSS-07, BOSS-08, BOSS-10]

duration: 11min
completed: 2026-12-25
---

# Phase 59 Plan 07: Boss Status, Phase-Out Look and Phone Strip Summary

**Players now see mechanic warnings and the phased-out countdown in the boss card and beside the phone ability buttons, the boss fades while phased out, and blocked hits show MISS. None of it has been checked in a real browser yet (59-16).**

## Performance

- **Duration:** about 11 min
- **Completed:** 2026-12-25
- **Tasks:** 3
- **Files:** 8 (4 created, 4 modified)

## Task Commits

1. **Task 1: Status row in the boss card** - `c94beffd` (feat)
2. **Task 2: Phase-out look and MISS popups** - `82cf1462` (feat)
3. **Task 3: Status strip on phones** - `2c9ecacc` (feat)

## Verification

| Check | Result |
|-------|--------|
| Task 1 tests before the component existed | failed to load |
| `BossStatusRow.test.tsx` and `BossDisplay.test.tsx` after Task 1 | 36 passed |
| Task 2 tests before the implementation | 22 failed, 24 passed |
| `BossDisplay.test.tsx` and `retroCssReduced.test.ts` | 49 passed |
| `BossStatusStrip.test.tsx` and `battleRenderScope.test.tsx` | 18 passed |
| `npm test` (pre-commit hook on the last task commit) | 226 files, 3462 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings (same count as earlier plans) |
| `npm run lint:names` | no findings |

Existing BossDisplay tests are unchanged and pass. Their `useAudio` mock was changed to return shared spies, so the new tests can assert that a miss plays no explosion. `battleRenderScope.test.tsx` needed no new mock.

## How it behaves

- The row is `h-8` with `w-0 min-w-full`, so a long line overflows evenly instead of widening the card.
- The warning's `#f5f5f5` border is an inset shadow, because a real border would add height.
- The developer (non-fullscreen) layout keeps its height: the margin under the title block went from `mb-4` to `mb-1`.
- The glitch draws two clipped copies of the sprite for 500 ms. It only plays if the phase-out started less than 500 ms ago, so a reconnect halfway through shows the fade alone.
- A return more than 300 ms before expiry (the team attack) takes 120 ms; otherwise 200 ms.
- The strip's panel width (`50vw`, or `max(35vw, 320px)` in short landscape) repeats the rule in `mobile.css`, so the two must change together.

## Deviations from Plan

None in scope. Task 3's tests and component were written in one step, so its tests were never run failing.

## TDD Gate Compliance

There are no separate `test(...)` commits, for the reason under key-decisions. Task 3 has no observed RED run.

## Threat mitigations

- T-59-12: names render as React text in the row, strip and live region; tests use a name containing markup.
- T-59-13: IDs are resolved to names, and an unknown ID shows "a teammate".

## Notes for Later Plans

- 59-15: the sr-only intro text in the boss card is not part of this plan.
- 59-16: check the card height, `--boss-card-bottom`, the strip against the item bar and voting panel, and the glitch look at real screen sizes.
- `SHOW_ORDINARY_WARNINGS` is false and its true path has no test. It is the open user choice in the UI-SPEC.

## Known Stubs

None.

## Self-Check: PASSED

The four created files exist, and commits `c94beffd`, `82cf1462` and `2c9ecacc` are in the branch history.
