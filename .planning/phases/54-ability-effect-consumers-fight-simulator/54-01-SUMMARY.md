---
phase: 54-ability-effect-consumers-fight-simulator
plan: 01
subsystem: combat
tags: [rng, boss-ai, combat-manager, determinism]
requires: []
provides:
  - "BossAI(bossType, rng = Math.random)"
  - "PatternSequencer.selectPattern(..., rng)"
  - "BossBehavior.hpMultiplier?"
  - "CombatManagerDeps.rng"
  - "Defeat check in applyAbilityDamageToBoss"
affects: [simulator plans 11/12, balance tuning plan 14]
key-files:
  modified:
    - server/domains/boss-ai/BossAI.ts
    - server/domains/boss-ai/PatternSequencer.ts
    - server/domains/boss-ai/types.ts
    - server/domains/CombatManager.ts
    - server/domains/boss-ai/BossAI.test.ts
    - server/domains/boss-ai/PatternSequencer.test.ts
    - server/domains/CombatManager.test.ts
decisions:
  - "Dead-code Math.random sites in CombatManager and ThreatEvaluator left untouched (no live caller)"
metrics:
  completed: 2026-12-12
  tasks: 2
---

# Phase 54 Plan 01: Injectable rng, hpMultiplier, ability defeat Summary

Fight path (boss patterns, targets, attack interval variance, minion actions and respawn) now runs off an injectable rng (default Math.random); bosses carry an optional hpMultiplier; ability kills end the fight exactly once.

## Commits
- 4c4811d: BossAI/PatternSequencer rng, Fisher-Yates multi-target shuffle, BossBehavior.hpMultiplier
- 3c67c0d: CombatManager rng dep, hpMultiplier in initializeCombat, defeat check in applyAbilityDamageToBoss (prevHp > 0 guard)

## Deviations from Plan
- Base commit: worktree HEAD was behind the expected base 4e7daf7 (ancestor), so it was fast-forwarded with `git reset --hard 4e7daf7` per the startup check.
- Test adjustment: the first boss attack uses a 3000ms initial delay, so the interval test measures the gap between attack 1 and attack 2 (exactly 5000ms at rng 0.5) rather than from the first vote.
- The new CombatManager tests live in the trailing describe and use local eventBus/getPlayer* helpers.

## Verification
`npm run check`, `npm run lint:names` clean; lint 0 errors; `vitest run server/domains/` 610 passed.

## Known Stubs
None.

## Self-Check: PASSED
