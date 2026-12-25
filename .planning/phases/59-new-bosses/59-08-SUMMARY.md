---
phase: 59-new-bosses
plan: 08
subsystem: ui
tags: [ui, abilities, accessibility]

requires:
  - phase: 59-new-bosses (plan 05)
    provides: "debuffPopups, EFFECT_UI, FloatingDamage types silenced and drained, attackAnimations of kind 'boss_miss'"
provides:
  - "Square Silenced and Drained icons, first in BuffIconRow"
  - "SILENCED / DRAINED popups on the avatar"
  - "useOwnEffect(type) and isOwnEffectLive(type)"
  - "Locked ability buttons with countdown, caption and spoken notice"
  - "Cleric Q and SPECIAL locked while silenced; MobileControls disabledCodes"
affects: [59-12, 59-13]

tech-stack:
  added: []
  patterns:
    - "useOwnEffect drives what is drawn (one re-render per second while live); event handlers read isOwnEffectLive"

key-files:
  created:
    - client/src/lib/hooks/useOwnEffect.ts
    - client/src/components/game/AbilityBar.test.tsx
  modified:
    - client/src/components/game/BuffIconRow.tsx
    - client/src/components/game/BuffIconRow.test.tsx
    - client/src/components/game/PlayerCharacter.tsx
    - client/src/components/game/PlayerCharacter.test.tsx
    - client/src/components/game/AbilityButton.tsx
    - client/src/components/game/AbilityBar.tsx
    - client/src/components/game/PlayerController.tsx
    - client/src/components/game/PlayerController.test.tsx
    - client/src/components/game/MobileControls.tsx

key-decisions:
  - "A disabled mobile button drops the press but still passes the release, so a button held when the silence lands isn't stuck"
  - "One commit per task: the pre-commit hook runs the full suite, so a failing test can't be committed with hooks on"

requirements-completed: [BOSS-08]

duration: about 17min
completed: 2026-12-25
---

# Phase 59 Plan 08: Silence and Drained on the Player Summary

**Silenced and drained players now get avatar icons and popups, and silence locks both ability buttons and the Cleric's Q heal with a countdown.**

## Task Commits

1. **Task 1: Icons and popups on the avatar** - `489b4c5a` (feat)
2. **Task 2: Lock the ability buttons** - `51180728` (feat)
3. **Task 3: The Cleric's Q heal** - `5f60df02` (feat)

## Verification

| Check | Result |
|-------|--------|
| Each task's new tests, run before the implementation | Task 1: 4 failed; Task 2: 7 of 8 failed; Task 3: 4 failed |
| `npm test` at the end | 225 files, 3428 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings (same count as in 59-02) |
| `npm run lint:names` | no findings |
| `git merge-base --is-ancestor origin/main HEAD` | exit 0 |

The new tests that passed before the change are the ones for behavior that must keep working: another player's silence, a silenced warrior's Q and a silenced Bard's or Paladin's revive.

No existing test case was edited. In `PlayerController.test.tsx` the shared mocks now keep one `playHit` spy, a settable phone flag (off by default) and the last `MobileControls` props. The PR 317 "timers stop on unmount" tests pass unedited.

## Deviations from Plan

- **No merge commit.** PR 317 was already in the base and `git fetch origin` brought nothing new, so there was nothing to merge. `cooldownIntervalRef`, `jumpTimersRef`, `scheduleLanding` and their cleanup are unchanged, and no timer was added to `PlayerController`.
- **`boss_miss` excluded from the damage flash** (from 59-05's note), with a test.
- `useOwnEffect.ts` also exports `isOwnEffectLive`, the live read for the key handlers.

## Not Checked

- Nothing was checked in a browser. The server applies no silence or drain yet (59-12), so the caption's place under the buttons and the popup positions are untested on screen.
- The lock is display only. The server refusal of casts while silenced is 59-12 (T-59-14, T-59-24).

## Known Stubs

None.

## Self-Check: PASSED

`useOwnEffect.ts` and `AbilityBar.test.tsx` exist, and commits `489b4c5a`, `51180728` and `5f60df02` are in the branch history.
