---
phase: 54-ability-effect-consumers-fight-simulator
plan: 08
subsystem: client
tags: [floating-damage, zustand, socket, crit, dodge, effects]
requires: ["54-02"]
provides:
  - FloatingDamage crit and dodge variants (FloatingDamageType)
  - useGameState dodges, bossCrit, activeEffects slices and BOSS_EFFECT_KEY
  - socket handlers for isCrit, combat:player_dodged, combat:effect_applied/expired, combat:effects_snapshot
affects: [54-10]
tech-stack:
  added: []
  patterns: [variant lookup table, client-clock effect timing]
key-files:
  created:
    - client/src/components/game/FloatingDamage.test.tsx
  modified:
    - client/src/components/game/FloatingDamage.tsx
    - client/src/components/game/FloatingDamageManager.tsx
    - client/src/lib/stores/useGameState.tsx
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
decisions:
  - "Effect timing uses Date.now() plus remainingMs, never a server timestamp"
  - "expireEffect deletes the key when its list empties"
metrics:
  tasks: 2
  files: 6
requirements: [ABIL-05, ABIL-06, ABIL-08]
completed: 2026-12-12
---

# Phase 54 Plan 08: Client crit/dodge popups and effect state Summary

FloatingDamage gains gold `CRIT! N` and silver `DODGE` variants via a style lookup table, and the client store and socket handlers now track boss crits, dodges and per-player/boss active effects (including the unsequenced late-join snapshot).

## Tasks

1. FloatingDamage variants and store slices (commit ea78d57).
2. Socket handlers and tests (commit 6f98857).

## Deviations from Plan

None to the implementation. Test note: new handler tests must use seq 1 for the first event in a fresh sync state, since a seq gap makes the guard buffer the event.

## Verification

- vitest on client/src/components/game and client/src/lib/socket: 153 passed
- `npm run check`: clean; `npm run lint`: 0 errors

## Known Stubs

None. Plan 10 renders from these slices.

## Self-Check: PASSED
