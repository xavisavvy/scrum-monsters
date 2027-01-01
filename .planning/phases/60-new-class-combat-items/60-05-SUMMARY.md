---
phase: 60-new-class-combat-items
plan: 05
subsystem: api
tags: [shared, client, server, class]

requires:
  - phase: 60-new-class-combat-items
    provides: exposed and supply effect types (60-01), claw effect and toss fate (60-02), frozen simulator pool and median (60-03)
provides:
  - "artificer as the 11th, last entry of AVATAR_CLASSES (role dps, baseDamage 18, teal #2DD4BF)"
  - "abilities artificer_weak_point and artificer_supply_drop"
  - "AvatarClassSchema derived from AVATAR_CLASSES"
  - stand-in portrait and sprite sheet (copies of the Monk files)
affects: [60-06, 60-09, 60-10, 60-14, 60-15, 60-17, 60-18]

tech-stack:
  added: []
  patterns:
    - The socket class list is built from the class registry, so there is no second list to keep

key-files:
  created:
    - client/public/images/avatars/artificer.png
    - client/public/images/sprites/artificer.png
  modified:
    - shared/gameEvents.ts
    - shared/abilityTypes.ts
    - shared/socket-schemas.ts
    - server/domains/bossHp.ts
    - client/src/components/game/simple/table/classMoves.ts
    - client/src/components/game/phone/abilityIcons.ts
    - specs/asyncapi.yaml
    - README.md

key-decisions:
  - "CLASS_DPS.artificer is the prototype value 8.0 and baseDamage 18; 60-15 measures and confirms them"
  - "The claw tests use the real Artificer class, so the resolveMove mock that borrowed the wizard is gone"

requirements-completed: [AVAT-02, AVAT-03, AVAT-04]

duration: 25min
completed: 2026-12-31
---

# Phase 60 Plan 05: Register the Artificer Summary

**The Artificer is a pickable 11th class with stats, two ability definitions, icons, the claw block move and stand-in art.**

`requirements-completed` is copied from the plan's frontmatter. This plan only covers the registration part of AVAT-02 to AVAT-04: the art is a stand-in, the ability effects and the combo come from later plans, and mastery persistence is not tested here.

## Task Commits

1. **Task 1: derive the socket class list** - `b045c9b0` (feat)
2. **Task 2: register the class** - `b44aaa09` (feat)
3. **Task 3: hand-kept lists** - `c3842733` (chore)

Each task is one commit with its tests. The pre-commit hook runs the full suite, so there is no separate failing-test commit.

## The oathbreaker comparison

Files that name `oathbreaker` but not `artificer` (outside `.planning` and `migrations`), after Task 3:

| File | Why it is left out |
|------|--------------------|
| `client/src/lib/hooks/useSpecialAttack.ts` | Plan says leave it: the number is cosmetic and the server ignores it |
| `e2e/simple-throw.spec.ts` | A chosen sample of class and item blocks, not a full class list; 60-17 works with this spec |
| `server/domains/AbilityEffectHandler.test.ts` | Tests particular abilities, not the class list |
| `server/domains/AbilityManager.test.ts` | Tests particular classes' abilities |
| `server/domains/ClassMasteryManager.test.ts` | Owned by 60-09 |
| `server/domains/boss-ai/bossContract.test.ts` | Fixed sample party |
| `server/domains/effectConsumers.integration.test.ts` | Tests particular abilities |
| `server/gameState.discussionFinalize.test.ts` | Fixed test players |
| `server/sim/parties.ts`, `parties.test.ts` | The simulator pool is frozen to the original ten on purpose (60-03) |
| `shared/comboTypes.ts` | Field Upgrade is 60-09 |

## Deviations from Plan

**1. [Rule 3 - Blocking] Alias in `socket-schemas.ts`**
- The file already exports its own `AvatarClass` type, so the registry type is imported as `RegisteredClass`. Commit `b045c9b0`.

**2. [Rule 1 - Bug] `DebuffType` test list**
- `shared/abilityTypes.test.ts` listed only `attack_slow` as a used debuff type. Added `exposed`, which Weak Point now uses. Commit `b44aaa09`.

## Verification

Run in the worktree with `VITEST_MAX_WORKERS=4`.

| Command | Result |
|---------|--------|
| `npx vitest run shared/socket-schemas.test.ts server/throwPrivacy.contract.test.ts` | 2 files, 75 tests passed |
| Task 2 targeted run (`shared`, bossHp, CombatManager, abilityIcons, simple/table, AvatarSelection.phone, golden, report) | 1 failed of 1138 (the `DebuffType` list above); `shared/abilityTypes.test.ts` then passed 23/23 |
| `npm test` (pre-commit hook on `c3842733`) | 313 files, 5462 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `npm run lint:names` | exit 0 |
| `npm run lint:specs` | 0 errors, 11 warnings, 1 info |
| `npx tsx scripts/art/throw-contact-sheet.ts --out <scratchpad>/sheet-60-05.html` | exit 0, has the Artificer claw card |

The golden table and report tests were not edited. Both `artificer.png` files are 1024x1024 RGBA. `'artificer'` does not appear in `useReviveByTap.ts` or `DownedOverlay.tsx`.

## Not verified

- Nothing was opened in a browser: the picker with 11 classes, the claw move and the stand-in art have not been seen. The contact sheet was generated and checked by text only.
- The e2e suite and the perf scripts were not run.

## For later plans

- Weak Point applies an `exposed` boss effect but changes no damage until 60-06.
- Supply Drop starts its cooldown and gives no items until 60-14.
- The phone and desktop pickers still lay out for ten; `AvatarGrid.tsx` still says "all ten portraits" (60-10).
- The stand-in art is the Monk's, so the two look identical until 60-18.
- `CLASS_DPS.artificer` (8.0) is unmeasured (60-15).

## Self-Check: PASSED

Both image files exist; commits `b045c9b0`, `b44aaa09` and `c3842733` are in `git log`.
