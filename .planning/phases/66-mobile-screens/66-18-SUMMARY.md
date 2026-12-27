---
phase: 66-mobile-screens
plan: 18
subsystem: ui
tags: [client, phone, abilities, ui]
requires:
  - phase: 66-04
    provides: useSpecialAttack
  - phase: 66-10
    provides: PhoneBattle slots, .pb-actions box
  - phase: 66-15
    provides: TicketDetails with the YourButtons place
provides:
  - "ActionButtons: six round buttons and the caption line"
  - "YourButtons: the same six with descriptions in Ticket details"
  - "AbilityButton variant 'round', RoundButton, ABILITY_ICONS"
affects: [66-24]
key-files:
  created:
    - client/src/components/game/phone/abilityIcons.ts
    - client/src/components/game/phone/abilityIcons.test.ts
    - client/src/components/game/phone/ActionButtons.test.tsx
    - client/src/components/game/phone/phone-actions.css
  modified:
    - client/src/components/game/phone/ActionButtons.tsx
    - client/src/components/game/phone/YourButtons.tsx
    - client/src/components/game/AbilityButton.tsx
    - client/src/components/game/AbilityBar.tsx
key-decisions:
  - "Round buttons use aria-disabled, not disabled, so a press on a locked one still names it"
  - "The two tutorial wrappers are real flex boxes, not display: contents, so the spotlight can measure them"
  - "Buttons stay enabled while you are down, as on desktop; the server refuses the action"
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 18: Phone Action Buttons Summary

**After voting, phone players get six round buttons (two abilities, Special, three items) with a caption line, and their descriptions in Ticket details.**

## Task Commits

1. Round ability button and icons: `7fd2dd1e`
2. Row, grid, caption and list: `cd0c792c`

## Verification

- A test checks an icon for all 20 abilities of the ten classes, different within a class.
- `AbilityBar.test.tsx` passes unedited.
- `ActionButtons.test.tsx` covers order and count per class, a locked ability at Novice, an empty item, a double tap, a silenced Cleric and Warrior, a Bard with a downed teammate (`attack_boss`, no `revive_start`) and the 1.5s caption.
- No text under 12px in `phone-actions.css`.
- Full suite (pre-commit): 265 files, 4303 passed, 3 skipped. `npm run check` and `lint:names` pass. `npm run lint`: 0 errors, 70 warnings.
- `desktop-check.mjs --compare`: exit 0, 0 element differences in all nine states, after each task.
- Throwaway browser spec (preview flag on, then deleted) at 375x667, 667x375, 320x568 and 667x320: six buttons at 48px (44px at 320 wide), a row upright, 3 by 2 sideways, `checkLayout` returned no lines. Screenshots were legible, including the cooldown, the lock, the two-line caption and Ticket details. The voted state was set through the game store with a made-up second voter.
- The wave-wide browser specs were not run here.

## Deviations from Plan

- **Downed:** the plan says all six are disabled while you are down, and also to check desktop and follow it. Desktop disables nothing (only the server refuses), so the phone does the same.
- **Icon map type:** ability ids are plain `string` in `shared/`, so `AbilityId` is a union written out in `abilityIcons.ts`. The type check fails when an id in the union has no icon; a new ability missing from the union is caught by the test.
- The commit trailer is `Claude Sonnet 5.6`, the model that ran.

## For later plans

- Playwright treats `aria-disabled` buttons as not enabled: `click()` on a locked, empty or cooling button waits until timeout. Use `click({ force: true })`. A real tap works.
- Test ids: `action-button` (6), `ability-caption`. The hint targets `ability-bar` (abilities and Special) and `item-bar` are on the two groups.

## Known Stubs

None.

## Self-Check: PASSED

The created files exist, and `7fd2dd1e` and `cd0c792c` are in the log.
