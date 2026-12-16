---
phase: 63-per-team-consensus
plan: 08
subsystem: estimation
tags: [estimation, discussion, countdown, gap-closure]
requires: [63-01..63-07]
provides:
  - D-17 awaitingTeamAttack gate with 20 s safety timer in EstimationManager
  - reveal-time and roster-change agreement re-evaluation (SC-1 / WR-02)
  - Discussion.tsx agreement copy gated on autoAdvance
affects: [server/domains/EstimationManager.ts, server/domains/index.ts, client/src/components/game/Discussion.tsx]
key-files:
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/domains/index.ts
    - server/domains/index.test.ts
    - server/domains/battleCompleteNoDiscussion.test.ts
    - server/estimation.consensus.characterization.test.ts
    - client/src/components/game/Discussion.tsx
    - client/src/components/game/Discussion.test.tsx
decisions:
  - "D-17 gate lives in evaluateDiscussion (awaitingTeamAttack) so re-votes and roster changes cannot start the countdown early; Advance Now unchanged"
  - "Roster re-checks share one private recheckDiscussion helper (guarded)"
metrics:
  tasks: 3
  completed: 2026-12-16
---

# Phase 63 Plan 08: Auto-advance at reveal waits for the team attack Summary

Agreement present at reveal now starts the auto-advance countdown (immediately with no team attack pending, otherwise after `combat:battle_complete`, about 15 s), roster changes in discussion re-check agreement, and the client only promises auto-advance when it is on.

## Commits
- 95e9804 fix(game): let auto-advance wait for the consensus team attack (Task 1)
- cf835bd fix(game): start the discussion countdown when teams already agree at reveal (Task 2)
- 9ec07da fix(ui): only promise auto-advance when it is turned on (Task 3)

## What changed
- EstimationManager: `awaitingTeamAttack` flag, guarded `handleTeamAttackStarted` (arms 20 s roundId-guarded safety timer), `handleTeamAttackResolved`; cleared by beginRound, handlePhaseChanged (leaving discussion) and cleanupLobby. `revealRound` ends with a guarded `evaluateDiscussion`; `handleTeamChanged` / `handlePlayerLeft` / `handlePlayerDisconnected` re-evaluate in discussion.
- index.ts wires `combat:countdown_started` and `combat:battle_complete`, removed in `dispose()`.
- Integration test: team_attack at ~10.5 s on the current ticket, close at ~15.5 s with storyPoints 13, each of full_consensus_reached / team_attack / discussion_ended exactly once, team_attack ordered before discussion_ended.

## Deviations from Plan
- Minor: the plan's acceptance grep expects the literal `'discussion re-check'` three times; the three handlers share one `recheckDiscussion` helper, so it appears once. Behavior (guarded re-evaluation in all three) is as specified.
- Task 2 test for "beginRound clears flag" restores votes after beginRound (it resets them), so only the flag could hold the countdown.
- Task 3: the "not agreed" client test passes `scaleType: 'fibonacci'` because the split-team finalize panel needs a full estimation scale.

No stubs. No new threat surface beyond the plan's threat model.

## Self-Check: PASSED
Three commits exist; full suite (pre-commit hook) and `npm run check` / `lint:names` green.
