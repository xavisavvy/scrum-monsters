---
phase: 54-ability-effect-consumers-fight-simulator
plan: 10
subsystem: client-ui
tags: [react, zustand, floating-damage, buffs]
requires: [54-08]
provides: [BuffIconRow, dodge popup, boss crit popup, SlowedChip]
affects: [PlayerCharacter, BossDisplay]
key-files:
  created:
    - client/src/components/game/BuffIconRow.tsx
    - client/src/components/game/BuffIconRow.test.tsx
    - client/src/components/game/BossDisplay.test.tsx
  modified:
    - client/src/components/game/PlayerCharacter.tsx
    - client/src/components/game/PlayerCharacter.test.tsx
    - client/src/components/game/BossDisplay.tsx
requirements: [ABIL-05, ABIL-06, ABIL-08]
metrics:
  completed: 2026-12-12
---

# Phase 54 Plan 10: Effect visuals Summary

Avatar buff icon row with draining conic-gradient rings, DODGE popup, boss CRIT! popup and a Slowed chip with countdown beside the boss health bar, all driven by shared store state.

## What was built
- `BuffIconRow`: icons in fixed order (crit_boost, dodge, cooldown_reduction, damage_boost, shield), aria-labelled with seconds left; 250ms interval only while entries exist, cleared on unmount; attack_slow and expired entries are skipped.
- `PlayerCharacter`: DODGE `FloatingDamage` using the shield-block seeded-ref pattern (no replay on remount); `BuffIconRow` under the avatar. Shield glow and BLOCKED popup untouched.
- `BossDisplay`: `bossCrit` popup (seeded ref, replay on new id) in both fullscreen and non-fullscreen sprite wrappers; `SlowedChip` rendered beside both HealthBar renders in a flex row (bar width stays 300px).

## Verification
- `vitest run client/src/components/game/`: 19 files, 113 tests pass; `npm run check` clean; `npm run lint` 0 errors (pre-existing warnings only).

## Deviations from Plan
None. Ran `npm ci --ignore-scripts` since node_modules was missing in the worktree.

## Commits
- ce34942: BuffIconRow and dodge popup
- 0c905f8: boss crit popup and Slowed chip

## Known Stubs
None.

## Self-Check: PASSED
