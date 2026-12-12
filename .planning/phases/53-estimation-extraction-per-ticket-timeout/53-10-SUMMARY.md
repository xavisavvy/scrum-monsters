---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 10
subsystem: server/estimation
tags: [estimation, discussion, consensus-countdown, host-finalize, d-16]
requires: [53-09]
provides:
  - EstimationManager.updateDiscussionVote / evaluateDiscussion / advanceNow / hostFinalize
  - D-16 reveal roster (computeDiscussionAgreement roster parameter)
affects: [53-11, 53-12]
key-files:
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/gameState.ts
    - server/websocket.ts
    - server/websocket.handlers.ts
    - server/gameState.test.ts
    - server/gameState.discussionFinalize.test.ts
    - server/ticketProgression.test.ts
    - server/estimation.characterization.test.ts
    - server/estimation.consensus.characterization.test.ts
metrics:
  tasks: 2
  completed: 2026-12-12
---

# Phase 53 Plan 10: Discussion Cutover Summary

The whole discussion flow (re-votes, auto-advance countdown, Advance Now, host finalize) now lives in `EstimationManager`; GameState holds no estimation lifecycle code.

## Commits

- `72a59c6` feat(game): move discussion and consensus countdown into EstimationManager
- `2204c7e` refactor(game): route discussion, Advance Now and finalize through EstimationManager

## What changed

- `RoundState` gains `consensusCountdown` (interval handle) and `revealRoster` (player ids only, captured in `revealRound`; D-02).
- `computeDiscussionAgreement(lobby, roster?)`: with a roster, votes and team existence count only roster players on that team (D-16). `evaluateDiscussion` and `closeTicket` pass the round's roster.
- Countdown interval is guarded by the round token and phase; cleared by `beginRound`, `cleanupLobby`, `closeTicket`, `hostFinalize`, `advanceNow`, and `handlePhaseChanged` to any phase but discussion.
- `hostFinalize` keeps the exact reasons (not_in_discussion, not_host, invalid_estimate, not_on_deck); ESTM-05 (spectator host, all '?') is covered by "all question marks with spectator host finalizes".
- Handlers: `update_discussion_vote` calls the manager, emits `estimation:discussion_vote_updated`, then `evaluateDiscussion`; a joiner gets `game_error` "You joined during this ticket. You can vote on the next one."; the dead 2 s setTimeout branch is deleted. `advancePhaseNow` uses `advanceNow`. `handleFinalizeEstimate` deps are `{ estimationManager }`.
- GameState: deleted `updateDiscussionVote`, `checkDiscussionConsensus`, `startConsensusCountdown`, `clearConsensusCountdown`, `manualAdvancePhase`, `hostFinalizeEstimate`, `consensusCountdownIntervals` and the stale comment, plus now-unused imports.

## Tests

- New manager tests (18): discussion vote reasons, D-16 joiner (vote rejected, agreement unchanged, closeTicket unchanged), countdown start/close/custom seconds/autoAdvance gate/loss/cleanup/phase change, advanceNow, hostFinalize.
- Ports: discussionFinalize and ticketProgression cases now call the manager in place; the autoAdvance gate tests in gameState.test.ts call `evaluateDiscussion`. All cases kept, none deleted.
- D-16 characterization `it.fails` flipped to `it`; zero `it.fails` left in both characterization suites.
- `npm run check` clean, `npm run lint` 0 errors, `lint:names` pass, full `npm test`: 96 files, 1382 passed.

## Deviations from Plan

**[Rule 3 - Blocking] `revealRound` creates round state if absent.** Tests (and any path without `beginRound`) reveal without a RoundState, so the roster was silently dropped. It now creates the state.

**[Rule 3 - Blocking] discussionFinalize test fixture** also registers players in `SessionManager.playerToLobby` (manager resolves players through it), and the autoAdvance gate fixture registers in `SessionManager.lobbies`.

## Known Stubs

None.

## Notes for 53-11 / 53-12

- `teamBreakdown` in `closeTicket` is still "first numeric vote per team" (53-11, D-22).
- `closeTicket` and `evaluateDiscussion` use the reveal roster when one exists; lobbies reaching discussion without a manager reveal use the full roster.
- GameState disconnect/reconnect copy is left for 53-12. `consensusCountdown` on the lobby is still not sent to clients (unchanged).

## Self-Check: PASSED
