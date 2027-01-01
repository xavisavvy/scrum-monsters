---
phase: 60-new-class-combat-items
plan: 06
subsystem: api
tags: [server, combat, effects]

requires:
  - phase: 60-new-class-combat-items
    provides: exposed debuff type and the item source field on combat:boss_damaged (60-01)
provides:
  - EffectStore.getExposedPercent(lobbyId), wired through createCombatEffectDeps
  - one exposed multiplier in CombatManager, applied once to each counted hit
  - applyAbilityDamageToBoss returns the damage dealt and takes source 'item'
  - combo:triggered reports the damage the boss took
affects: [60-11, 60-14]

tech-stack:
  added: []
  patterns:
    - A hit is boosted inside the CombatManager method that takes it off the boss, never from an event payload

key-files:
  created:
    - server/domains/CombatManager.exposed.test.ts
  modified:
    - server/domains/EffectStore.ts
    - server/domains/EffectStore.test.ts
    - server/domains/combatEffects.ts
    - server/domains/combatEffects.test.ts
    - server/domains/CombatManager.ts
    - server/domains/ComboManager.ts
    - server/domains/ComboManager.test.ts

key-decisions:
  - "Order for every hit: base x mastery x battle modifier, floored; Drained; crit x2; exposed x1.25, floored; then the Damage Boost bonus from that result"
  - "An item's hit gets exposed, but no crit, no Drained and no Damage Boost bonus"

requirements-completed: []

duration: 20min
completed: 2026-12-31
---

# Phase 60 Plan 06: Exposed on the Server Summary

**An exposed boss takes 25% more from basic hits, ability hits, item hits and class combos, each once; the team attack, consensus_ultimate and the Damage Boost bonus are not boosted.**

## Task Commits

1. **Task 1: the exposed percentage and its wiring** - `0ce235f9` (feat)
2. **Task 2: apply it once per hit, report the real combo damage** - `cce5f62c` (feat)

## What was built

- `EffectStore.getExposedPercent` reads the one boss entry per lobby, so a recast restarts the time and never stacks (D-02).
- `createCombatEffectDeps` returns it under `combat` (0 when effects are `'inert'`), so the live server and the simulator both get it.
- `CombatManager.exposed()` is called in three places: `applyBasicDamageToBoss`, `applyAbilityDamageToBoss` (only for `canCrit` or `source: 'item'`) and `applyComboMultiplier` (not `consensus_ultimate`). `applyTeamAttack` is unchanged.
- `source` is on `combat:boss_damaged` only for items, so ordinary events keep the same JSON. The Damage Boost hook skips item hits.

AVAT-03 is not complete with this plan: the ability that applies the effect belongs to other Phase 60 plans.

## Deviations from Plan

- Task 1's commit also holds the `getExposedPercent` line in `CombatManagerDeps` (`CombatManager.ts`, listed under Task 2), because `createCombatEffectDeps` does not type check without it.
- Each task is one commit with its tests. The tests were run and seen failing before the code was written, but there is no separate RED commit in git history, since the pre-commit hook runs the full suite.

## Verification

All run in the worktree with `VITEST_MAX_WORKERS=4`.

| Command | Result |
|---------|--------|
| `npx vitest run server/domains/EffectStore.test.ts server/domains/combatEffects.test.ts` | 2 files, 53 tests passed |
| `npx vitest run` on CombatManager.exposed, ComboManager, CombatManager, CombatManager.debuffs, effectConsumers.integration and sim/golden tests | 6 files, 305 tests passed |
| `npm run check` | exit 0 |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `npm run sim -- --strict` | exit 0, 42/42 cells on target |
| Full suite, pre-commit hook on `cce5f62c` (stands for `npm test`) | 314 files, 5466 passed, 3 skipped |

`server/sim/golden.test.ts` passes unedited.

## Not verified

- No live game or browser run. Nothing applies `exposed` in play until the Artificer's ability exists, so the tests apply it with `effects.addDebuff`.
- That the client's Special uses the basic attack path is taken from the plan and research; the client was not re-checked here.

## For later plans

- 60-11 and 60-14: deal item damage with `applyAbilityDamageToBoss(lobbyId, playerId, base, { source: 'item' })`. The return value is the damage dealt, 0 on a miss or a dead boss. A miss also emits `combat:attack_missed` for that player, so an item that must be refused and kept while the boss is phased out (D-10) has to check `isPhasedOut` first.
- `applyComboMultiplier` now returns the boosted damage. `combo:consensus_ultimate` is unchanged.

## Self-Check: PASSED

`server/domains/CombatManager.exposed.test.ts` exists (221 lines); commits `0ce235f9` and `cce5f62c` are in `git log`.
