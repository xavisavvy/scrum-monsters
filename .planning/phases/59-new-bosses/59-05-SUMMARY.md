---
phase: 59-new-bosses
plan: 05
subsystem: ui
tags: [client, store, events, zustand]

requires:
  - phase: 59-new-bosses (plan 02)
    provides: "BossMechanicKind, PlayerDebuffType, combat:attack_missed, telegraph mechanic fields, missed on combo:triggered"
provides:
  - "client/src/lib/bossMechanicsUi.ts: WARNING_TEXT and EFFECT_UI"
  - "useGameState.specialWarning with setSpecialWarning / clearSpecialWarning"
  - "useGameState.debuffPopups with showDebuffPopup"
  - "attackAnimations of kind 'boss_miss'"
  - "FloatingDamage types miss, silenced, drained"
  - "MISS in ComboNotification"
affects: [59-07, 59-08]

tech-stack:
  added: []
  patterns:
    - "Mechanic wording and looks are a Record keyed by the shared union, so a missing entry fails npm run check"
    - "The special-warning clear timer is owned by the store, so replace, clear and clearAll all cancel it"

key-files:
  created:
    - client/src/lib/bossMechanicsUi.ts
    - client/src/lib/bossMechanicsUi.test.ts
    - client/src/components/game/ComboNotification.test.tsx
  modified:
    - client/src/lib/gameTypes.ts
    - client/src/lib/stores/useGameState.tsx
    - client/src/lib/stores/useComboState.tsx
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
    - client/src/components/game/FloatingDamage.tsx
    - client/src/components/game/FloatingDamage.test.tsx
    - client/src/components/game/ComboNotification.tsx

key-decisions:
  - "setSpecialWarning takes the warning's length as a second argument and owns the clear timer"
  - "WarningContext lists the targets other than the viewer (otherTargetNames), so 'you and Sam' can be built without matching names"
  - "One commit per task: the pre-commit hook runs the full suite, so a failing test can't be committed with hooks on"

requirements-completed: [BOSS-07, BOSS-08]

duration: 10min
completed: 2026-12-25
---

# Phase 59 Plan 05: Client Store and Mechanic UI Map Summary

**The client now receives mechanic warnings, misses and player debuffs and holds them in the store, with every mechanic's words, glyphs and colors in one typed map. No new screen element draws the warnings or debuff popups yet.**

## Performance

- **Duration:** about 10 min
- **Completed:** 2026-12-25T10:47Z
- **Tasks:** 3
- **Files:** 11 (3 created, 8 modified)

## Task Commits

1. **Task 1: Mechanic map and popup variants** - `93b20cba` (feat)
2. **Task 2: Special warnings that ordinary attacks can't touch** - `4f9c7a2c` (feat)
3. **Task 3: Misses for attacks and combos** - `584e5c1c` (feat)

## Verification

| Check | Result |
|-------|--------|
| Each task's new tests, run before the implementation | failed (Task 1: 2 files, Task 2: 12 tests, Task 3: 7 tests) |
| `bossMechanicsUi.test.ts` and `FloatingDamage.test.tsx` | 30 passed |
| `eventHandlers.test.ts` and `ComboNotification.test.tsx` | 92 passed |
| `npm test` at the end | 223 files, 3386 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run check` with `phase_out` removed from `WARNING_TEXT` | failed with TS2741, then restored |
| `npx eslint` on the changed files, `npm run lint:names` | no findings |
| Mutation: ordinary telegraph also writes the warning field | the "unchanged through an ordinary attack" test fails |
| Mutation: replaced timer not cancelled and clears by no id | the overlapping-warnings test fails |

The plan says the first two behavior tests should fail if both kinds share one field. Only the first depends on that. The second (two overlapping special warnings) guards the ID and timer handling, which the second mutation covers.

Existing tests in `eventHandlers.test.ts` and `FloatingDamage.test.tsx` were not edited.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Combo fade timer was never cleared**
- **Found during:** Task 3
- **Issue:** `ComboNotification` cleared its 2500 ms timer but not the 500 ms fade timer inside it. It outlived an unmount, and a combo arriving during the fade was dismissed by the previous one's timer.
- **Fix:** the effect cleanup clears both. Two tests cover it.
- **Commit:** `584e5c1c`

### Shape choices that differ from the plan text

- `setSpecialWarning(warning, durationMs)`: the plan lists `setSpecialWarning(warning)` and has the handler clear the ID. The timer lives in the store so that `clearAll` and teardown cancel it too. The warning still clears its own ID after exactly `delayMs`.
- `WarningContext.otherTargetNames` excludes the viewer; `viewerIsTarget` says whether they are included.
- `EFFECT_UI` entries have `label` (accessible name), `caption` (visible "Silenced 4s", "Phased out 2s") and `popup` (null for `phased_out`).

## TDD Gate Compliance

There are no separate `test(...)` commits, for the reason under key-decisions.

## Notes for Later Plans

- 59-07: build `WarningContext` from `specialWarning.targetIds`: take the viewer out of `otherTargetNames`, set `seconds` to `effectDurationMs / 1000` and `everyoneTargeted` from the fighting players.
- 59-08: `PlayerCharacter` excludes only `boss_hit` from the red flash, so a `boss_miss` would flash your avatar until 59-08 adds it. Nothing emits `combat:attack_missed` yet.
- `debuffPopups` entries stay in the store until replaced or reset, as `dodges` does, so seed the popup against remounts.

## Known Stubs

None.

## Self-Check: PASSED

`bossMechanicsUi.ts`, `bossMechanicsUi.test.ts` and `ComboNotification.test.tsx` exist, and commits `93b20cba`, `4f9c7a2c` and `584e5c1c` are in the branch history.
