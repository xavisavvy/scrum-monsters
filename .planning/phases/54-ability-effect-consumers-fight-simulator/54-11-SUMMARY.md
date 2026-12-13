---
phase: 54-ability-effect-consumers-fight-simulator
plan: 11
subsystem: server/sim
tags: [simulator, determinism, fake-timers, balance]
requires: [54-01, 54-03, 54-04, 54-05, 54-06]
provides: [mulberry32, deriveSeed, simParties, SIM_BEHAVIOR, startSimPlayers, runFight]
affects: [54-12, 54-14]
tech-stack:
  added: []
  patterns: [seeded rng injection, virtual clock via @sinonjs/fake-timers]
key-files:
  created:
    - server/sim/rng.ts
    - server/sim/rng.test.ts
    - server/sim/parties.ts
    - server/sim/simPlayer.ts
    - server/sim/runFight.ts
    - server/sim/fight.test.ts
decisions:
  - "basicAttackIntervalMs = 1000: PlayerController enforces no cooldown on basic shots (only the Q special has 5s)"
  - "Wipe predicate mirrors gameState.checkGameOver"
metrics:
  tasks: 2
  files: 6
  completed: 2026-12-12
requirements: [BAL-02]
---

# Phase 54 Plan 11: Fight simulator core Summary

Deterministic headless fights on the real CombatManager, AbilityManager, EffectStore, BossAI and
shared `wireCombatEffects` / `createDamageInterceptor`, run under `@sinonjs/fake-timers` with one
mulberry32 stream. `runFight` returns outcome, duration, HP, crits, dodges, shield absorbed,
ability casts and an FNV-1a event-log hash.

## Tasks

1. Seeded rng, fixed balanced/random parties (2/5/8), SIM_BEHAVIOR and startSimPlayers - 86a595f
2. runFight plus determinism, Math.random-guard, inert-mode and timer-restore tests - 435d1ea

## Verification

- `vitest run server/sim/` 19 tests pass (every boss x 2/5/8 reproduces deep-equal; Math.random throwing stub does not break a fight)
- `npm run check`, `npm run lint` (0 errors, pre-existing warnings), `npm run lint:names` pass
- Nothing outside server/sim imports the simulator; server/domains/index.ts is not imported

## Deviations from Plan

None. Worktree base was reset to 4a30cf5 per the startup check; `npm ci` was run as node_modules was absent.

## Observations for plans 12/14

Seed-1 balanced-party fights currently all end in a wipe at roughly 17-26s (players start at 100 HP and
are never revived, per the documented exclusions), with 3-7 crits per fight and 0 dodges in the sampled
seed. Band tuning is plan 14's concern; the behavior model must not be used as a tuning knob.

## Known Stubs

None.

## Self-Check: PASSED
