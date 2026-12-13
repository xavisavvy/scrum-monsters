---
phase: 54-ability-effect-consumers-fight-simulator
plan: 05
subsystem: server/combat
tags: [crit, attack-slow, CombatManager, ABIL-05, ABIL-08]
requires: [54-01, 54-02]
provides:
  - CombatManagerDeps.getCritChance / getAttackSlowPercent
  - applyAbilityDamageToBoss opts.canCrit
affects: [54-09 (production wiring)]
key-files:
  modified:
    - server/domains/CombatManager.ts
    - server/domains/CombatManager.test.ts
decisions:
  - isCrit is spread onto combat:boss_damaged only on crits, so existing exact-payload matchers still pass
  - rollCrit skips the rng entirely when chance is 0, keeping seeded sequences unchanged
metrics:
  completed: 2026-12-12
---

# Phase 54 Plan 05: Crit and Aura of Dread consumers in CombatManager Summary

CombatManager now reads crit chance (Eagle Eye) and boss attack slow (Aura of Dread) through optional injected deps. Production wiring is left to plan 09.

## What was built
- `rollCrit` rolls `rng() * 100 < chance` and never touches the rng at chance 0.
- `applyBasicDamageToBoss` doubles the hit on a crit (`CRIT_DAMAGE_MULTIPLIER`) before emitting. The event, threat record and return value all carry the doubled damage, and the event carries `isCrit: true`.
- `applyAbilityDamageToBoss(lobbyId, playerId, damage, opts?: { canCrit })` rolls a crit only when `canCrit` is true. The damage-boost bonus hit (hook #8) keeps calling it with 3 args, so it never crits.
- `scheduleNextAttack` multiplies the interval by `(1 + slowPct/100)`. At 40% the intervals are 7000 / 4200 / 2800 ms for phases 1 / 2 / 3. The percent is sampled each time an attack is scheduled. Telegraph timing is untouched.
- Tests: `Phase 54: crit` (8 cases, including the 2000-roll distribution, compounding and defeat-once) and `Phase 54: attack slow` (5 cases).

## Verification
`server/domains/` (650 tests), the full suite (1456 tests), `npm run check` and eslint on the changed files all pass.

## Deviations from Plan
- Tasks 1 and 2 share the same two files and were committed together in one commit (1f8ef8a) instead of two.
- The worktree was reset to the expected base ae1479f, as the startup branch check required.
- The new tests sit inside the first top-level `describe('CombatManager')`, which owns the `eventBus` and lookup fixtures.
- The commit body had to be split into short lines to satisfy commitlint's 100-character body limit.

## Known Stubs
None.

## Self-Check: PASSED
