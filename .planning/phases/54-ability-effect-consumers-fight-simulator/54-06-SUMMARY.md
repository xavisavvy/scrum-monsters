---
phase: 54-ability-effect-consumers-fight-simulator
plan: 06
subsystem: server/domains
tags: [combat, effects, dodge, shields]
requires: [54-02]
provides: [combatEffects module, production EffectStore, dodge roll, layered shields]
affects: [server/domains/index.ts]
key-files:
  created: [server/domains/combatEffects.ts, server/domains/combatEffects.test.ts]
  modified: [server/domains/index.ts, server/domains/index.test.ts, server/domains/AbilityEffectHandler.test.ts]
requirements: [ABIL-06, ABIL-09]
metrics:
  tasks: 2
  completed: 2026-12-12
---

# Phase 54 Plan 06: combatEffects and production EffectStore Summary

Damage interceptor (dodge, then layered shields, then HP) and the item, damage-boost and ability effect hooks now live in an importable `server/domains/combatEffects.ts`, backed by `EffectStore` in production.

## Commits
- 1a8c9aa: combatEffects.ts + tests (13 tests)
- 30e4f87: index.ts rewired onto EffectStore/combatEffects; shield tests rewritten for D-08

## What changed
- `createDamageInterceptor`: dodge rolled first (no rng call at 0%), a dodge emits `combat:player_dodged` and touches neither HP nor shields; then `absorbShield` and `combat:shield_absorbed` with summed total.
- `wireCombatEffects` / `applyHealEffect` ported; shields keyed by `abilityId` or `ITEM_SHIELD_SOURCE`; buff, shield and debuff default durations come from shared constants.
- index.ts: `effectStore` constructed before `combatManager`; module-private buff/debuff store deleted; `WireDomainsContext.effectStore`; lobby cleanup via `effectStore.cleanupLobby`; `effectStore` exported.
- Tests: Holy 40 + Divine 30 now stack (hit 38 leaves 32; hit 100 passes 30 through).

## Deviations from Plan
None, apart from removing the now-unused `DomainEventMap` import in index.ts (lint).

## Verification
`npm run check`, `npm run lint:names` clean; full `vitest run` 1457 passed (100 files). Per-plan eslint on touched files clean.

## Self-Check: PASSED
