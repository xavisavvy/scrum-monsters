---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 04
subsystem: combat
tags: [combat, timers, D-21]
requires: []
provides:
  - "CombatManager.stopAttackLoops(lobbyId) seam (D-21) for plan 05's revealRound"
affects: [server/domains/CombatManager.ts]
key-files:
  modified:
    - server/domains/CombatManager.ts
    - server/domains/CombatManager.test.ts
requirements-completed: [ESTM-01]
completed: 2026-12-12
---

# Phase 53 Plan 04: CombatManager.stopAttackLoops Summary

Public `stopAttackLoops(lobbyId)` clears the boss attack, modifier and minion loops and sets a per-combat-state `loopsStopped` guard; `handleBattleComplete` now delegates to it.

## Commits
- 0017911: `feat(53-04): add CombatManager.stopAttackLoops seam` (implementation and tests in one green commit, as the plan specified)

## What changed
- `LobbyCombatState.loopsStopped?: boolean`; `stopAttackLoops` emits nothing and leaves countdown, boss HP, players, down timers and revival sessions alone. Idempotent; no-op for unknown lobbies.
- Guard checks in `startBossAttackLoop`, `startModifierLoop`, `startMinionAttackLoop` (and their recursive callbacks), `performBossAttack`, `scheduleNextAttack`.
- Untracked telegraph `setTimeout`s (boss pattern telegraph, area and single-target attacks) return without damage if the combat state object was replaced (new ticket) or `loopsStopped` is set. Player and ability damage paths are not guarded. Minion respawn timer left alone (no damage).
- 7 tests in a new top-level `describe('CombatManager.stopAttackLoops')` with fake timers; telegraph test mocks `BossAI.selectNextAction` for determinism.

## Verification
- CombatManager, battleCompleteNoDiscussion and gameFlow tests: 164 passed (3 consecutive runs). `npm run check` clean. eslint: 0 errors.

## Deviations
- The RED run (tests failing before implementation) was not performed separately: implementation was written before the tests, so there is no failing-output evidence. Tests do exercise the missing-method case trivially (method absent in base).
- Also guarded `performBossAttack` and `scheduleNextAttack` (not listed in the plan) so a stopped state cannot re-schedule.
- Tests placed in a separate top-level describe because the file's last describe is `canUseClassAbility` with its own setup.

## Known Stubs
None.

## Self-Check: PASSED
