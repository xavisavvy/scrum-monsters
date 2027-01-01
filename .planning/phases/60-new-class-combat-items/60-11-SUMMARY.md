---
phase: 60-new-class-combat-items
plan: 11
subsystem: api
tags: [server, combat, items]

requires:
  - phase: 60-new-class-combat-items
    provides: ability:cooldowns_reset (60-01), the supply effect type and Supply Drop (60-05), item damage through applyAbilityDamageToBoss (60-06)
provides:
  - EffectStore.clearDebuffsFor(lobbyId, playerId)
  - AbilityManager.finishCooldowns(lobbyId, playerId) and the supplyRefusal dependency
  - CombatManager.applyItemDamageToBoss, tokenReviveCandidate and reviveByToken
affects: [60-14, 60-16]

tech-stack:
  added: []
  patterns:
    - The channel revive and the token revive share CombatManager.revivePlayer

key-files:
  created:
    - server/domains/CombatManager.items.test.ts
  modified:
    - server/domains/EffectStore.ts
    - server/domains/EffectStore.test.ts
    - server/domains/AbilityManager.ts
    - server/domains/AbilityManager.test.ts
    - server/domains/CombatManager.ts

key-decisions:
  - "A token that takes over a channel cancels it with the existing reason target_state_changed"
  - "The token revive records the same revival threat for the user as the channel does for the healer"
  - "applyItemDamageToBoss returns 0 on a phased-out boss without emitting a miss"

requirements-completed: []

duration: 17min
completed: 2026-12-31
---

# Phase 60 Plan 11: Server Operations for the New Items Summary

**The server can now remove one player's silence and Drained, finish their cooldowns, refuse Supply Drop before it cools down, bomb the boss and revive the ally who has been down longest. Nothing calls these in play yet.**

## Task Commits

1. **Task 1: Cleanse and cooldown operations** - `9b7aabee` (feat)
2. **Task 2: Bomb damage and the token revive** - `b6638686` (feat)

Each task is one commit with its tests. The tests were run and seen failing before the code was written; there is no separate RED commit, since the pre-commit hook runs the full suite.

## What was built

- `EffectStore.clearDebuffsFor` returns the debuff types it ended. `clearPlayerDebuffs` now calls it for each player, and its tests are unedited.
- `AbilityManager.finishCooldowns` clears that player's entries, emits one `ability:cooldowns_reset` and returns the count.
- `AbilityManagerDeps.supplyRefusal` is asked after the cooldown check, only for `effectType: 'supply'`.
- `CombatManager.tokenReviveCandidate` picks by lowest `downedAt`, ties by lobby order. Ghosts alone give `none_revivable`, not `nobody_down`.
- `CombatManager.reviveByToken` asks the candidate again, cancels any channel on that ally, then revives at 50% HP.
- `CombatManager.applyItemDamageToBoss` deals the hit with `source: 'item'`.

## Deviations from Plan

**1. [Rule 2 - Missing critical functionality] applyItemDamageToBoss checks isPhasedOut**
- **Issue:** `applyAbilityDamageToBoss` emits `combat:attack_missed` on a phased-out boss, and D-10 says the Bomb is refused and kept, with no miss shown.
- **Fix:** `applyItemDamageToBoss` returns 0 first. 60-14 still has to check `isPhasedOut` itself, so it can refuse and keep the item.
- **Commit:** `b6638686`

## Verification

All run in the worktree with `VITEST_MAX_WORKERS=3`.

| Command | Result |
|---------|--------|
| `npx vitest run server/domains/EffectStore.test.ts server/domains/AbilityManager.test.ts server/domains/CombatManager.debuffs.test.ts` | 3 files, 107 tests passed |
| `npx vitest run server/domains/CombatManager.items.test.ts server/domains/CombatManager.test.ts server/domains/CombatManager.phaseOut.test.ts server/gameState.test.ts` | 4 files, 242 tests passed |
| `npm run check` | exit 0 |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `npm run sim -- --strict` | exit 0, 42/42 cells on target |
| Full suite, pre-commit hook on `b6638686` (stands for `npm test`) | 320 files, 5600 passed, 3 skipped |

## Not verified

- No live game or browser run. No caller exists until 60-14, so nothing here is reachable in play.

## For later plans

- 60-14 has to wire `supplyRefusal` into the `AbilityManager` in `server/domains/index.ts`. It is not part of `createCombatEffectDeps`, so the simulator has no refusal either.
- None of the three CombatManager methods checks that the user is fighting. `ItemManager.useItem` does that today.
- `reviveByToken` returns null when nobody can be revived. Take the reason for the player from `tokenReviveCandidate`.
- `finishCooldowns` returns 0 when nothing is cooling down, which is the case for refusing and keeping a Cold brew (D-14). `clearDebuffsFor` returns an empty list for the same case with Cleanse.
- ITEM-05 and AVAT-03 are not complete with this plan.

## Self-Check: PASSED

`server/domains/CombatManager.items.test.ts` exists; commits `9b7aabee` and `b6638686` are in `git log`.
