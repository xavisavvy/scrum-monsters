---
phase: 54-ability-effect-consumers-fight-simulator
plan: 07
subsystem: server-events
tags: [socket.io, bridge, effects, snapshot]
requires: ["54-02"]
provides:
  - wire bridges for isCrit, combat:player_dodged, combat:effect_applied, combat:effect_expired
  - optional getEffectsSnapshot dep + combat:effects_snapshot emitted in sendFullState
affects: [54-09 production wiring of getEffectsSnapshot]
key-files:
  modified:
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts
decisions:
  - "Snapshot is unsequenced and unbuffered, sent to the same target as system:full_state"
metrics:
  tasks: 2
  completed: 2026-12-12
---

# Phase 54 Plan 07: Effect event bridges and snapshot Summary

Crit flag, dodge, effect applied/expired events now reach the whole lobby, and every `sendFullState` (join, reconnect, gap recovery) is followed by a `combat:effects_snapshot` when a `getEffectsSnapshot` dep is supplied.

## What changed
- `combat:boss_damaged` bridge forwards `isCrit: true` only on crits (D-11).
- New bridges (sequenced + buffered via `emitToLobby`, no `lobbyId` on the wire): `combat:player_dodged`, `combat:effect_applied`, `combat:effect_expired`; added to `_BRIDGE_COVERAGE`.
- `ClientEventEmitterDeps.getEffectsSnapshot?` added; `sendFullState` emits `combat:effects_snapshot { effects }` after full_state to the same socket or room, including an empty list (T-54-03: only the caller's lobbyId is passed).
- 11 new tests (44 total in file pass); full suite 1454 passing; `npm run check` and eslint clean.

## Deviations from Plan
- Both tasks touch only the same two files and were committed together in one commit (10dea17) rather than two.
- A first commit attempt was rejected by commitlint (body line over 100 chars); message was shortened. No code impact.

## Notes
- Production wiring of `getEffectsSnapshot` is plan 09 (as designed); until then the snapshot is not emitted.
- STATE.md and ROADMAP.md untouched per orchestrator instruction.

## Self-Check: PASSED
