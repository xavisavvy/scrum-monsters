---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 01
subsystem: server-websocket
tags: [refactor, testing, estimation]
requires: []
provides:
  - handleStartBattle, handleSubmitScore, handleProceedNextLevel, handleForceReveal (server/websocket.handlers.ts)
  - EstimationHandlerDeps
  - createEstimationHarness / buildEstimationDeps (server/test/estimationHarness.ts)
affects: [53-02, 53-03, 53-06]
tech-stack:
  patterns: [explicit handler deps object, real-singleton harness with fake io wire recorder]
key-files:
  created:
    - server/test/estimationHarness.ts
    - server/test/estimationHarness.test.ts
  modified:
    - server/websocket.handlers.ts
    - server/websocket.ts
    - server/websocket.handlers.test.ts
decisions:
  - "Pure move: no-op teamsAgree blocks kept in submit/force handlers (removed in plan 05)"
  - "Harness wire is a Proxy over an array refreshed on access so tests can read h.wire live"
metrics:
  tasks: 3
  completed: 2026-12-12
---

# Phase 53 Plan 01: Extract estimation handlers and add harness Summary

The four estimation handlers (start_battle, submit_score, proceed_next_level, force_reveal) now live as exported functions in `server/websocket.handlers.ts` with an explicit `EstimationHandlerDeps`. `websocket.ts` delegates through one shared `estimationDeps` object. A real-singleton harness records the ordered wire stream for later characterization tests.

## Commits
- 57dedc9 refactor(53-01): extract estimation round handlers for testing
- ff179f6 test(53-01): cover extracted estimation round handlers
- 81999ce test(53-01): add shared estimation integration harness

## Verification
- `npm run check` clean; eslint on touched files clean (repo-wide lint: 0 errors, 5 pre-existing warnings in client files)
- Full server/client suite via pre-commit hook: 92 files, 1219 tests pass
- websocket.handlers.test.ts: 17 new tests (31 total); harness test: 5 tests

## Deviations from Plan
None in behavior. Worktree was reset to the specified base e6b1426 at start, as the startup check required.

## Notes for later plans
- The harness initialises the ClientEventEmitter singleton at import with a fake io; test files must import it before anything else initialises the emitter.
- `buildEstimationDeps()` is the single place to swap deps when handlers move to EstimationManager.

## Self-Check: PASSED
