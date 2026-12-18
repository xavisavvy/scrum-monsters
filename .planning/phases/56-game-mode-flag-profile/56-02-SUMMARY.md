---
phase: 56-game-mode-flag-profile
plan: 02
subsystem: server-domains
tags: [server, strategy, game-mode, combat]
requires: ["56-01"]
provides:
  - "server/domains/modes: GameModeProfile, ModeProfileDeps, createModeProfiles, selectModeProfile"
  - "ComboManagerDeps.hasCombat"
affects: [56-03, 56-04]
key-files:
  created:
    - server/domains/modes/index.ts
    - server/domains/modes/battleProfile.ts
    - server/domains/modes/simpleProfile.ts
    - server/domains/modes/modes.test.ts
  modified:
    - server/domains/index.ts
    - server/domains/index.test.ts
    - server/domains/ComboManager.ts
    - server/domains/ComboManager.test.ts
decisions:
  - "Registry typed Record<GameMode, GameModeProfile> so a new mode without a profile is a tsc error"
  - "hasCombat uses the mode's usesCombat, keeping Battle identical to before"
  - "hasCombat guard sits before the consensusUsed guard so the ultimate is not spent in Simple"
metrics:
  tasks: 2
  completed: 2026-12-18
---

# Phase 56 Plan 02: Game mode profiles Summary

Battle and Simple behaviour now live in one `GameModeProfile` registry plugged into the Phase 53 `battle` seam. Simple creates no boss and no combat, cleans stale combat at round start, awards no ticket items (D-19) and emits no consensus ultimate or combos (D-20). Battle bodies were moved verbatim.

## Commits
- 39da3a26: profile registry with Battle and Simple profiles (Task 1)
- a12e3977: seam, item-drop and ComboManager routing (Task 2)

## Deviations from Plan
None. `wireDomains` could see the module-level `modeProfiles`, so `selectModeProfile` was used there rather than `isSimpleMode`. The tests were written alongside the implementation rather than as a separate RED commit.

## Verification
`tsc --noEmit`, `lint:estimation`, `lint:names` pass; domains and Battle characterization suites pass (83 tests); the full `npm test` ran in each commit hook.

## Known Stubs
None.

## Self-Check: PASSED
