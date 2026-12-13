---
phase: 54-ability-effect-consumers-fight-simulator
plan: 14
subsystem: balance
tags: [simulator, balance, bosses, tuning]
requires: [54-09, 54-13]
provides: ["all 30 boss x size x party cells in the D-19 band with live effects", "CI band test", "before/after reports"]
key-files:
  modified:
    - server/sim/simPlayer.ts
    - server/sim/runFight.ts
    - server/sim/report.ts
    - server/sim/report.test.ts
    - server/sim/fight.test.ts
    - server/domains/boss-ai/boss-definitions/*.ts (all five)
    - server/domains/CombatManager.test.ts
    - server/bossFactory.test.ts
    - server/gameState.test.ts
    - .planning/phases/54-ability-effect-consumers-fight-simulator/54-BALANCE-BEFORE.md
    - .planning/phases/54-ability-effect-consumers-fight-simulator/54-BALANCE-AFTER.md
requirements-completed: [BAL-02]
duration: ~25 min
completed: 2026-12-13
---

# Phase 54 Plan 14: Balance tuning Summary

All three tasks done. The simulator now models telegraph avoidance (D-18 amendment), all 5 bosses at 2/5/8 players (balanced and random) are inside the band with live effects (30/30), and a CI test enforces it.

## Commits

- ffa9fa0 Task 0: telegraph avoidance in the simulator, re-baseline appended to 54-BALANCE-BEFORE.md
- b93c76f Task 1: tuning (hpMultiplier and baseDamage only)
- ecf7cd6 Task 2: band test in fight.test.ts and 54-BALANCE-AFTER.md

## Task 0

`SIM_BEHAVIOR.telegraphAvoidChance = 0.5`. runFight tracks `combat:boss_telegraph` events (landing time = now + delayMs, plus the single target if any) and wraps the damage interceptor: a hit landing at a telegraphed time rolls `avoidRng` (mulberry32 on `deriveSeed(seed, 'telegraph-avoid', 0xa701d)`, separate from the gameplay rng). Avoided hits deal nothing, do not count as dodges and emit nothing. Instant attacks are never avoided. `avoidedHits` is in FightResult and the report (Avoided/fight column, "Telegraph avoid chance: 50%"). `RunFightOptions.telegraphAvoidChance` is a test-only override. No production code changed (no CombatManager edits needed).

The re-baseline (inert effects, avoidance on) is still 0/30 in band; the original model was also 0/30.

## Task 1: lever distances (the thing to judge real feel by)

Only D-21 levers moved. Effect values and CRIT_DAMAGE_MULTIPLIER were not touched; effect strength was never the failing factor.

| Lever | Old | New | Distance |
| --- | --- | --- | --- |
| hpMultiplier (all 5 bosses, same value) | unset (1) | 5.8 | bosses have 5.8x the HP |
| baseDamage (every pattern, all 5 bosses) | 12-50 | 1-6 | scaled to 12% of original, rounded, minimum 1 |

Findings from grid search: at 1x HP every party wiped in 20-30s, so TTK needed about 5.5-6x HP (8 players kill fastest: 63s at hpMultiplier 5.7; 2 players random slowest: 137s). With fights about 5x longer, damage had to fall to 12%; the wipe rate has a cliff near 20-25% scaling. 12% gives a zero wipe rate with margin. Because baseDamage is an integer and the result is only 1-6, heavy and light attacks are now compressed together (e.g. 2 vs 5). Tuned bosses are not differentiated by TTK (identical hpMultiplier); differentiation is only through their (now small) damage shapes.

Caveat for the user: the simulator excludes client-reported projectile and ring damage, so incoming damage in real play is understated. 12% damage on top of that may make real fights feel nearly harmless, and 5.8x HP makes them long. Judge in play; the levers are single numbers per boss.

## Deviations from Plan

**1. [Rule 3 - Blocking] Existing tests assumed hpMultiplier 1**
- Found during: Task 1 commit (pre-commit full test run)
- Issue: tests in server/domains/CombatManager.test.ts, server/bossFactory.test.ts and server/gameState.test.ts assert base HP (1000 x players) for a randomly chosen boss.
- Fix: those describes now set every boss hpMultiplier to 1 in beforeEach and restore it afterEach (tests check the base formula, not the tuned values).
- Commit: b93c76f

None otherwise. No Task 1 stop rule was triggered: all cells reached the band using allowed levers.

## Verification

- `npm run sim -- --strict` exits 0 (30/30)
- `npm test` 107 files / 1565 tests pass; `npm run check`, `npm run lint` (0 errors), `lint:names`, `lint:estimation` pass
- Task 1 diff guard: only baseDamage/hpMultiplier lines changed in boss definitions; CombatManager.ts, parties.ts untouched after Task 0; simPlayer.ts and report.ts untouched in Task 1
- Band test runs in about 5s; whole server/sim suite about 7s

## Known Stubs

None.

## Self-Check: PASSED
