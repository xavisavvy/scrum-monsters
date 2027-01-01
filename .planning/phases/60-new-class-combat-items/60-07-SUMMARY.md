---
phase: 60-new-class-combat-items
plan: 07
subsystem: ui
tags: [client, battle, accessibility, boss-effects]

requires:
  - phase: 60-new-class-combat-items
    provides: "60-01: the exposed debuff type, which the client already receives through the effect events"
provides:
  - useBossEffect(effectType), one ticking hook for timed boss effects
  - Exposed chip, HP bar outline and spoken sentence on desktop
  - Exposed in the phone warning line, and the outline on the phone HP bar
affects: [60-17]

tech-stack:
  added: []
  patterns:
    - A component that ticks holds the hook itself, so the sprite is not redrawn four times a second

key-files:
  created:
    - client/src/lib/hooks/useBossEffectSeconds.ts
    - client/src/lib/hooks/useBossEffectSeconds.test.ts
  modified:
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/BossDisplay.test.tsx
    - client/src/components/game/phone/WarningLine.tsx
    - client/src/components/game/phone/WarningLine.test.tsx
    - client/src/components/game/phone/PhoneBossArea.tsx
    - client/src/components/game/phone/PhoneBossArea.test.tsx

key-decisions:
  - "The spoken sentences are BOSS_EFFECT_SPOKEN, exported by the hook file, so desktop and phone share one copy"
  - "The percentage in the chip name and the spoken sentence is the effect's value from the server, not a fixed 25"

requirements-completed: [AVAT-03]

completed: 2026-12-31
---

# Phase 60 Plan 07: Exposed on Screen Summary

**An exposed boss now shows a teal HP bar outline, a counting chip on desktop or a line on phones, and one spoken sentence.**

## Task Commits

1. **Task 1: shared hook, desktop chips and outline** - `2b47b867` (feat)
2. **Task 2: phone warning line and outline** - `5c76f8c2` (feat)

## What was built

- `useBossEffect` returns `{ secondsLeft, durationMs, value }`, or null once the effect ends or the boss is defeated. It runs an interval only while the effect is live.
- Desktop: `SlowedChip` became `BossEffectChip`, used for both effects. Exposed sits above Slowed in an absolute column, 28px high with a 4px gap, to the right of the HP bar. Both `BossDisplay` branches use one `BossHpBar`.
- Phones: one `warning-line`, `Exposed 6s · Slowed 4s`, teal then indigo. Special warning, Silenced and Phased out still come first; the outline stays.

## Deviations from Plan

**1. [Rule 3 - Blocking] One existing Slowed test finds its live region another way**
- **Found during:** Task 1
- **Issue:** `announces the slow once, not every second` took the first `aria-live="polite"` element on the page. Exposed comes first in the column and has its own region.
- **Fix:** the test finds the region by its sentence and checks that it is polite. It still checks the same text before and after expiry.
- **Commit:** `2b47b867`

**Other notes**
- The Slowed chip now also goes when the boss is defeated, as the plan's hook behaviour says. It has `leading-4` and `shrink-0`, so each chip is 28px high.
- `usePhasedOutSeconds` in `BossStatusRow.tsx` was left as it is; that file is not in this plan.
- Each task is one commit with its tests. The new tests were run and failed before each implementation, but there is no separate RED commit, because the pre-commit hook runs the full suite.

## Verification

All run in the worktree with `VITEST_MAX_WORKERS=4`.

| Command | Result |
|---------|--------|
| `npx vitest run client/src/lib/hooks/useBossEffectSeconds.test.ts client/src/components/game/BossDisplay.test.tsx` | 2 files, 82 tests passed |
| `npx vitest run client/src/components/game/phone/WarningLine.test.tsx client/src/components/game/phone/PhoneBossArea.test.tsx client/src/components/game/phone/PhoneBattle.test.tsx` | 3 files, 38 tests passed |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 75 warnings |
| `npm run lint:names` | passed |
| Full suite, pre-commit hook on `5c76f8c2` (stands for `npm test`) | 314 files, 5469 passed, 3 skipped |

## Not verified

- Nothing was looked at in a browser. Real sizes are checked in 60-17. Worth a look there: the desktop chips stick out past the right side of the boss card, and the phone outline reaches 3px beyond the HP bar.
- No screen reader was used. A recast with the same length leaves the sentence unchanged, so it is not read again.
- Nothing applies `exposed` on the server in this plan; the tests set the effect in the store.

## Self-Check: PASSED

`useBossEffectSeconds.ts` and its test exist; commits `2b47b867` and `5c76f8c2` are in `git log`.
