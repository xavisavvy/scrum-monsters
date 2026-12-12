---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 07
subsystem: server/estimation
tags: [estimation, voting, completion, recheck, session]
requires: [53-06]
provides:
  - EstimationManager.castVote / checkCompletion / scheduleCompletionRecheck / handlePlayerLeft / handlePlayerDisconnected / handleTeamChanged
  - SessionManager.isPlayerDisconnected
  - session:team_changed emitted on host assign_team
affects: [53-08, 53-09, 53-10]
key-files:
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/SessionManager.ts
    - server/domains/index.ts
    - server/gameState.ts
    - server/websocket.handlers.ts
    - server/estimation.characterization.test.ts
metrics:
  tasks: 3
  completed: 2026-12-12
---

# Phase 53 Plan 07: Voting and Completion Cutover Summary

Vote submission and completion now live only in `EstimationManager`; leaving, disconnecting or moving to Spectators mid-round rechecks completion on a deferred microtask, and host `assign_team` emits `session:team_changed`.

## Commits

- `151069a` fix(game): emit session:team_changed on host team assignment (Task 1; `applyTeamChange` shared by `changeOwnTeam` and `assignTeam`, new public `isPlayerDisconnected`)
- `09f6da0` feat(game): move voting and completion into EstimationManager (Task 2; not yet called)
- `91b778c` refactor(game): route submit_score and mid-round rechecks through EstimationManager (Task 3; cutover)

## What changed

- `castVote(playerId, score)`: port of `GameState.submitScore`. First votes only record the metric and emit `estimation:vote_cast` inside try/catch. When `checkCompletion` returns a reason it records voting time and calls `revealRound(lobbyId, reason)`.
- `checkCompletion(lobby)`: D-20 rules. `all_voted`; `all_connected_voted` (at least one connected voter and every connected voter has voted, reading `SessionManager.isPlayerDisconnected`); `majority` (at least 2 connected, 30 s elapsed, 75%).
- `scheduleCompletionRecheck(lobbyId)`: one `queueMicrotask` per lobby (`recheckQueued` in round state); no round state, no recheck; never reveals with zero votes; no-op after the round has revealed. Reveals with reason `recheck`.
- `handleTeamChanged`: only in `battle` and only for `newTeam === 'spectators'`: clears `currentScore` / `hasSubmittedScore` (D-19, no XP reversal), then schedules the recheck.
- `wireDomains`: `onPlayerLeftEstimation`, `onTeamChangedEstimation`, `onPlayerDisconnectedEstimation` registered and removed in `dispose()`.
- `RevealReason` is now `'all_voted' | 'all_connected_voted' | 'majority' | 'timeout' | 'host_force' | 'recheck'`; `revealRound` accepts only phase `battle` (the transient `reveal` phase is gone).
- Deleted from `GameState`: `submitScore`, `checkVotingCompletion`, `isPlayerDisconnected`, and the unused `recordVote` / `recordVotingComplete` import.
- `handleSubmitScore` is now `recordPlayerActivity` + `castVote`. `EstimationHandlerDeps.gameState` Pick no longer has `submitScore`; the manager Pick gains `castVote`.

## Flipped `it.fails` (now `it`, "fixed in 53-07")

1. all connected voters voted reveals when another voter is disconnected
2. D-18: a leaver completing the vote reveals
3. D-18: a switch to spectators completing the vote reveals
4. D-19: a switched-away voter loses their vote and is absent from the reveal

The 53-10 D-16 discussion-joiner case is still `it.fails`. The ESTM-06 and D-15 `it` cases stayed green unchanged.

## Wire contract

`session:team_changed` payload is unchanged: `{ playerId, oldTeam, newTeam }` (plus the `Sequenced` seq/timestamp), bridged by `ClientEventEmitter`. What changed is that it now fires for host `assign_team` moves too, and only when the team actually changed. No new client or server events, so `shared/socket-schemas.test.ts` was untouched. Clients that previously updated only on `session:team_changed` from self-service moves will now see host moves as well; 53-08's handler should treat both identically.

## ESTM-06 resolution (for user confirmation at verify-work)

No join-triggered phase change exists in the code. This is pinned by regression tests (join with 0 votes, join after one vote, stale-name rejoin, and a manager-level stale-rejoin simulation). The timer token/clear fixes (53-06) and the deferred recheck remove the plausible causes, and reveal log lines now carry a specific `reason` (all_voted | all_connected_voted | majority | timeout | host_force | recheck) so a recurrence can be diagnosed.

## Not doing (Phase 62)

Players who join mid-battle are not registered in CombatManager, so they can vote (D-15) but cannot attack or be hit. Host `assign_team` does not trigger the spectator-to-voter minion kill that `change_own_team` does.

## Test notes

- `server/gameState.voteCast.test.ts` and the voting case in `server/metrics.recording.test.ts` were kept and converted to `estimationManager.castVote` (not deleted). They now also register the injected lobby and its players in `SessionManager` (`lobbies` and `playerToLobby`), since the manager reads through it.
- Added a `wireDomains` routing test and a `SessionManager` set (assign_team event, no-op on same team, non-host throws silently, `isPlayerDisconnected` lifecycle).
- Full `server` suite: 849 passed, 1 expected fail (D-16). `npm run check`, `npm run lint` (0 errors; pre-existing warnings) and `lint:names` pass.

## Deviations from Plan

None to the plan's behavior. Minor: `estimationManager` import in `server/gameState.ts` was already unused before this plan (lint warning, left alone).

## Known Stubs

None.

## Self-Check: PASSED
