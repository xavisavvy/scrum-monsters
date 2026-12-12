---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 05
subsystem: server-estimation
tags: [estimation, reveal, D-01, D-05, D-21, D-23]
requires: [53-02, 53-03, 53-04]
provides:
  - "EstimationManager.revealRound / forceReveal / computeTeamScores (server/domains/EstimationManager.ts)"
  - "estimationManager exported from server/domains/index.ts and passed into wireDomains"
affects: [53-06, 53-07, 53-09, 53-10]
key-files:
  created:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
  modified:
    - server/domains/index.ts
    - server/gameState.ts
    - server/websocket.ts
    - server/websocket.handlers.ts
    - server/test/estimationHarness.ts
    - shared/gameEvents.ts
    - shared/socket-schemas.ts
    - specs/asyncapi.yaml
  deleted:
    - server/gameState.consensusRewards.test.ts
requirements-completed: [ESTM-01, ESTM-03, ESTM-04]
decisions:
  - "revealRound sets gamePhase to discussion before any wire emit, and wraps each emit so a throwing emitter cannot leave the lobby stuck"
  - "emitToLobbyIfReady in domains/index.ts no-ops until the ClientEventEmitter exists, so the timeout reveal works without Socket.IO"
completed: 2026-12-12
---

# Phase 53 Plan 05: EstimationManager reveal cutover Summary

One `revealRound(lobbyId, reason)` now owns every reveal (submit, 3-minute timeout, host force): it stops combat loops, scores, emits full consensus once, moves battle to discussion, emits the wire cascade and logs a `reason`. GameState's reveal code, the dead host-timer family and `forceVotingProgression` are gone.

## Commits
- c8fd96c `feat(game): add EstimationManager reveal and force reveal` (manager, 26 tests, inert wiring, metrics test port, consensusRewards test deleted after porting)
- 8361023 `refactor(game): route all reveals through EstimationManager` (the D-05 cutover)
- af12dc6 `refactor(game): remove unused forceVotingProgression event`

## it.fails flipped (both in server/estimation.consensus.characterization.test.ts)
1. D-21 "stops boss, minion and modifier events once a split vote reveals"
2. D-23 "rejects the force reveal and stays in battle"

The file now has zero `it.fails`. The 9 remaining expected failures are in `server/estimation.characterization.test.ts` (plans 06, 07, 10).

## Verification
- `npm run check` clean; `npm run lint` 0 errors; `npm run lint:names` and `npm run lint:asyncapi-spec` pass (0 errors).
- Pre-commit full suite on the last commit: 1272 passed, 9 expected fail.

## Deviations from Plan
- [Rule 3] `server/metrics.recording.test.ts`: the fabricated lobby also needed a `teams` object because `revealRound` reads `lobby.teams`.
- [Rule 3] `shared/socket-schemas.test.ts` hard-coded "47 client events"; changed to 46 after removing the event. Not in the plan file list; found by the pre-commit suite, so the Task 3 commit was redone with it included.
- `gameState.discussionFinalize.test.ts`: removed the `vi.mock('./domains/index.js')` factory entirely (it only stubbed `getClientEventEmitter`, now irrelevant) and registers the lobby in SessionManager instead of `gs.io`. The real `estimationManager` is used.
- Stale `revealScores` mentions remain in comments in `server/events/eventTypes.ts`, `server/gameplayMetrics.ts`, `server/integration/gameFlow.test.ts` and the discussionFinalize test (outside this plan's file list; comment-only).

## Notes for plan 53-06
- `handleVotingTimeout` in GameState still owns `votingTimeouts` and calls `estimationManager.revealRound(lobbyId, 'timeout')`. The timeout test reach-in (`votingTimeouts`) in `server/metrics.recording.test.ts` is yours.
- Tests that inject a lobby into `gs.lobbies` must also register it in SessionManager (`(sessionManager as unknown as { lobbies: Map }).lobbies.set(...)`) because the manager reads through `sessionManager.getLobby`.
- `EstimationManagerDeps` is built in `makeDeps()` in `EstimationManager.test.ts`; add new deps there.
- `RevealReason` is `'votes_complete' | 'timeout' | 'host_force'` (plan 07 widens it).
- The handler `EstimationHandlerDeps` now includes `estimationManager`; the harness `buildEstimationDeps()` passes the real instance.
- The removed GameState quirk tests (lobby stuck in `reveal` without io) are gone; the timeout reveal moves to `discussion` with no io.

## Known Stubs
None.

## Threat Flags
None. T-53-10 (host check, unit tested), T-53-11 (forceVotingProgression deleted), T-53-12 (emit after phase moves), T-53-13 (no_votes rejection), T-53-14 (single consensus emitter) are mitigated as planned.

## Self-Check: PASSED
