---
phase: 54-ability-effect-consumers-fight-simulator
plan: 02
subsystem: game-combat
tags: [effects, shields, buffs, socket-events, vitest]
requires: []
provides:
  - EffectStore class (buffs, layered shields, boss debuffs, reads, snapshot, events)
  - Effect constants and ActiveEffectType in shared/abilityTypes.ts
  - Wire events combat:player_dodged, effect_applied, effect_expired, effects_snapshot and isCrit on boss_damaged
affects: [54-03, 54-06, 54-07, fight simulator]
tech-stack:
  added: []
  patterns: [injectable clock, one timer per entry cleared on refresh, relative remainingMs in snapshots]
key-files:
  created:
    - server/domains/EffectStore.ts
    - server/domains/EffectStore.test.ts
  modified:
    - shared/abilityTypes.ts
    - shared/gameEvents.ts
    - server/events/eventTypes.ts
decisions:
  - "Shield summary entries use the summed value and the timing of the layer expiring last"
  - "Same-lobby snapshot filtering uses the lobbyId: key prefix (T-54-03)"
metrics:
  tasks: 2
  files: 5
  completed: 2026-12-12
---

# Phase 54 Plan 02: EffectStore and effect contracts Summary

Standalone EffectStore with per-source shield layers drained earliest-expiry first, refresh-not-stack buffs and boss debuffs, consumer reads, effect visibility events and a lobby-scoped snapshot, plus the shared wire/internal event contracts for the phase.

## Tasks

| Task | Commit | Notes |
| ---- | ------ | ----- |
| 1. Contracts (constants, types, wire events, payloads) | 18ed214 | abilityTypes imports made `import type`; no runtime behavior change |
| 2. EffectStore + tests | 45eb7e1 | 21 tests under fake timers |

## Verification

- `npm run check` exits 0; `npm run lint:names` clean; eslint clean on new files.
- `vitest run server/domains/EffectStore.test.ts`: 21 passed. `shared/` and `server/events` suites: 117 passed.
- Nothing is wired into production (plan 06 does that), so runtime behavior is unchanged.

## Deviations from Plan

None - plan executed as written. The worktree started off base 4e7daf7 and was reset to it per the startup check. Emit spy in the test file is cast loosely to satisfy `tsc` strict typing.

## Known Stubs

None.

## Self-Check: PASSED

- server/domains/EffectStore.ts, EffectStore.test.ts: present
- Commits 18ed214, 45eb7e1: present
