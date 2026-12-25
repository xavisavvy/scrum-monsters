---
phase: 59-new-bosses
plan: 12
subsystem: api
tags: [combat, mechanics, abilities, boss-ai, simulator]

requires:
  - phase: 59-new-bosses (plan 06)
    provides: LandingEffect, pickDebuffTargets, applyDrain and the boss harness
  - phase: 59-new-bosses (plan 09)
    provides: the mechanics dependency group and its check in initializeCombat
provides:
  - "EffectStore player debuffs: addPlayerDebuff, isSilenced, getDrainPercent, clearPlayerDebuffs"
  - "createDebuffApplier, wired as mechanics.applyLanding by createCombatEffectDeps"
  - "Silence enforced on use_ability and heal_party; drain on a player's own hits"
  - "FightResult.silences and FightResult.drains"
affects: [59-13, 59-14, 59-15, 59-16, 59-17]

tech-stack:
  added: []
  patterns:
    - "A debuff is one onLand entry on an attack pattern"
    - "Boss debuffs end with the fight that put them there"

key-files:
  created:
    - server/domains/CombatManager.debuffs.test.ts
  modified:
    - server/domains/CombatManager.ts
    - server/domains/EffectStore.ts
    - server/domains/combatEffects.ts
    - server/domains/AbilityManager.ts
    - server/errors/CombatErrors.ts
    - server/combatRejection.ts
    - server/sim/runFight.ts
    - server/domains/boss-ai/bossContract.test.ts
    - server/domains/EffectStore.test.ts
    - server/domains/combatEffects.test.ts
    - server/domains/AbilityManager.test.ts
    - server/combatRejection.test.ts
    - server/domains/CombatManager.minions.test.ts

key-decisions:
  - "Boss debuffs are cleared when the fight ends (stopAttackLoops and cleanupLobby); player buffs and shields are left alone"
  - "A pattern with both a silence and a drain is announced as a silence, and takes its targets by the silence rules"
  - "The four new BossMechanicDeps members are required, so a partial wiring fails the type check"

requirements-completed: [BOSS-08]

completed: 2026-12-25
---

# Phase 59 Plan 12: Silence and Drained Summary

**Any boss pattern can now silence or drain the players it lands on with one `onLand` entry, and the server enforces both.**

## Task Commits

1. **Task 1: Store player debuffs and apply them on landing** - `06cdc1df` (feat)
2. **Task 2: Enforce silence and Drained** - `e402d9eb` (feat)
3. **Task 3: Simulator counters and contract checks** - `b4ebcfa4` (test)

## Cast and heal paths

| Path | Reached by | While silenced |
|------|------------|----------------|
| `AbilityManager.useAbility` | `use_ability`, simulator players | Refused before any effect or cooldown |
| `CombatManager.healParty` | `heal_party` | Throws `PlayerSilencedError` after the class check, before any heal or revive |
| `ItemManager.useItem` | `use_item` | Allowed (D-08), including a heal potion |
| `CombatManager.startRevival` | `revive_start` | Allowed (D-08) |
| `applyBasicDamageToBoss`, `playerAttackMinion` | `attack_boss`, `attack_minion` | Allowed (D-08) |
| Voting | `submit_score` | Allowed (D-08) |
| `CombatManager.playerHealTeammate` | no production caller (tests only) | Not gated |
| `gameState.healParty` | no caller | Not gated |
| `applyHealEffect` | ability and item effects only | Behind the two gates above |

If `playerHealTeammate` or `gameState.healParty` is ever connected to a socket event, it needs the silence check. Deleting both would be better.

Both refusals use `SILENCED_MESSAGE`: "You are silenced. Abilities unlock in a few seconds."

## Drain

Applied once, before the crit roll, in the basic attack, an ability's own hit (`canCrit`) and minion hits. The damage-boost bonus is computed from the drained hit and not drained again. Combos, the consensus ultimate and the team attack are not drained.

## What happens to debuffs when a fight ends

59-06 predicted that a running debuff would leave an expiry timer after a fight. `stopAttackLoops` and `CombatManager.cleanupLobby` now call `mechanics.clearDebuffs`, which removes only `silenced` and `drained` and emits `effect_expired` for each live one.

- Chosen over loosening the contract test: the timer check is unchanged, and no debuff is shown past the fight.
- A new ticket was already clean, because `combat:battle_initialized` clears every effect.
- A downed player keeps their debuffs, so a revive within the time does not remove them.
- Leaving removes a player's effects, as before. A reconnect keeps them, with the time left in the snapshot.

## Verification

| Check | Result |
|-------|--------|
| `npm test` (pre-commit hook on `b4ebcfa4`) | 233 files, 3842 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings |
| `npm run lint:names` | passed |
| `server/sim/golden.test.ts` | passed after each task, unedited |
| `npm run sim -- --seeds 30 --strict` | 36/36 cells on target |
| Third `LandingEffect` kind without a case | `npm run check` failed: `'{ kind: "stun"; ... }' is not assignable to type 'never'`; reverted |
| Silence limit removed on purpose | 3 contract tests failed; reverted |
| Fight-end clearing removed on purpose | 12 contract tests failed; reverted |

No game was played and nothing was checked in a browser. No registered boss has `onLand` yet, so all debuff behavior is tested on a patched Bug Hydra.

## Extension design (D-23)

One file outside the plan's list changed: `CombatManager.minions.test.ts` builds its own `mechanics` object, so it needed the four new members. A later mechanic that adds a member will touch it again.

## Deviations from Plan

**1. [Rule 2] Debuffs end with the fight**
- Not in the plan's text; asked for by the orchestrator. Committed in `06cdc1df`.

**Process:** Tasks 1 and 2 are `tdd="true"`. Task 2's tests were run failing first (9 failures). Task 1's tests and implementation were written in one step, with no separate failing run. There are no separate `test(...)` commits, because the pre-commit hook runs the full suite.

**Found while testing:** the first draft of the contract test's ending checks read the patterns before the harness applied the patch, so they looped over nothing and passed. The clearing mutation caught it; fixed before `b4ebcfa4`.

## Notes for Later Plans

- **59-13:** the contract test picks up Meeting Lich by itself. The `['a patched bug-hydra', ...]` entry in `DEBUFFING` can go once a registered boss has `onLand`.
- **59-13:** dodge is rolled once per target per hit. A silence asks for `targetCount` players (default 1); a drain alone uses the pattern's `targetMode`.
- **Client plans:** warnings carry `kind`, `targetIds`, `effectDurationMs` and, for a drain, `effectPercent`. A refused `heal_party` arrives as a `game_error`; check that the Cleric's client does not show it as a successful heal (`PlayerController.tsx` plays the hit sound on press).
- **Existing gap, not changed:** `healParty` has no server-side cooldown, so a modified client can repeat `heal_party` at the socket rate limit.

## Known Stubs

None.

## Self-Check: PASSED

`CombatManager.debuffs.test.ts` exists, and `06cdc1df`, `e402d9eb` and `b4ebcfa4` are in the branch history.
