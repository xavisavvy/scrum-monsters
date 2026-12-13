---
phase: 54-ability-effect-consumers-fight-simulator
plan: 03
subsystem: server/domains, client/stores
tags: [abilities, cooldown, time-warp, ABIL-07]
requires: []
provides:
  - AbilityManagerDeps.getCooldownReductionPercent (optional; production wiring in plan 09)
  - compute-once effective cooldown shared by stored state and ability:cooldown_started
affects: [server/domains/AbilityManager.ts]
key-files:
  modified:
    - server/domains/AbilityManager.ts
    - server/domains/AbilityManager.test.ts
  created:
    - client/src/lib/stores/useAbilities.test.ts
decisions:
  - Reduction read before applyAbilityEffect so Time Warp never discounts itself
  - Percent clamped to [0,100]; running cooldowns are never shrunk
metrics:
  tasks: 2
  completed: 2026-12-12
---

# Phase 54 Plan 03: Cooldown reduction (Time Warp) Summary

AbilityManager now shortens newly started cooldowns by an injected, clamped reduction percent. It computes the duration once, so the stored cooldown and the `ability:cooldown_started` emit carry identical `durationMs` and `expiresAt`. A client test proves the on-screen countdown only follows those server values.

## Tasks

1. AbilityManager compute-once cooldown (commits 4aa156b, plus a follow-up type fix). Added optional `getCooldownReductionPercent` dep. The read happens before `applyAbilityEffect`. `startCooldown` returns the stored `CooldownState`, and the emit uses it. Six new tests cover no dep, 30% reduction (5600ms), isOnCooldown boundaries, pre-existing cooldown unchanged, call order, and clamping.
2. Client test `useAbilities.test.ts`: remaining seconds, 100ms early-ready buffer, progress at 50% from server durationMs, no fallback to the definition's 8000ms, and a source assertion that AbilityButton.tsx has no `cooldownMs`. No production client changes.

## Deviations from Plan

**[Rule 1 - Bug] Test listener type errors.** The first commit's test callbacks returned a number (`started.push`), which failed `tsc`. Fixed in a follow-up commit by wrapping the callbacks in braces.

Otherwise the plan was executed as written. At startup the worktree base differed from 4e7daf7, so `git reset --hard 4e7daf7` was run as the startup check prescribes.

## Verification

`npm run check` passes. The full vitest suite (run by the pre-commit hook) passed with 1413 tests. `npm run lint` was not run separately.

## Known Stubs

None. The `getCooldownReductionPercent` dep is intentionally unwired in production until plan 09.

## Self-Check: PASSED
