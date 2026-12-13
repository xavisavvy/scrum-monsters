---
phase: 54-ability-effect-consumers-fight-simulator
plan: 09
subsystem: server/domains
tags: [effects, wiring, integration-tests]
requires: [54-03, 54-05, 54-06, 54-07]
provides: [production EffectStore consumers wired, end-to-end tests ABIL-05..09]
affects: [server/domains/index.ts, server/domains/combatEffects.ts, server/domains/CombatManager.ts]
key-files:
  created: [server/domains/effectConsumers.integration.test.ts]
  modified: [server/domains/index.ts, server/domains/combatEffects.ts, server/domains/combatEffects.test.ts, server/domains/CombatManager.ts]
decisions:
  - "Default rng is late-bound (() => Math.random()) so spies on Math.random reach production singletons"
metrics:
  completed: 2026-12-12
---

# Phase 54 Plan 09: Wire effect consumers into production Summary

Production `index.ts` now injects EffectStore reads (crit chance, attack slow, cooldown reduction) into CombatManager and AbilityManager and passes the effect snapshot to ClientEventEmitter. Hook #9 ability damage passes `canCrit: true`; hook #8 bonus hit stays 3-arg. Thirteen integration tests prove ABIL-05..09 through the real singletons.

## Commits
- a486bec feat(game): wire EffectStore consumers into production, ability hits can crit
- second commit (see git log): test(game): end-to-end effect consumer tests through production singletons

## Deviations from Plan

**1. [Rule 3 - Blocking] Late-bound default rng**
- **Found during:** Task 2
- **Issue:** `deps.rng ?? Math.random` captured the function at construction, so `vi.spyOn(Math, 'random')` never reached the singletons.
- **Fix:** default is now `() => Math.random()` in CombatManager.ts and combatEffects.ts. Production behavior identical; no `rng:` passed in index.ts.
- **Files:** server/domains/CombatManager.ts, server/domains/combatEffects.ts

## Verification
npm run check, lint (0 errors), lint:names, full vitest (102 files, 1511 tests) pass.

## Known Stubs
None.

## Self-Check: PASSED
