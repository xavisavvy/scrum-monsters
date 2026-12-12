---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 06
subsystem: server-estimation
tags: [estimation, timeout, D-07, D-09, D-10, D-11, D-12, D-13, D-14]
requires: [53-05]
provides:
  - "EstimationManager.beginRound / getVotingTimeoutMs / handlePhaseChanged / cleanupLobby"
  - "estimation:timer_updated server event; TIMER_DURATION_MINUTES clamp"
affects: [53-07, 53-08]
key-files:
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/index.ts
    - server/websocket.handlers.ts
    - server/gameState.ts
    - shared/socket-schemas.ts
    - shared/gameEvents.ts
    - specs/asyncapi.yaml
requirements-completed: [ESTM-02, ESTM-04]
completed: 2026-12-12
---

# Phase 53 Plan 06: Per-ticket voting timeout Summary

`start_battle` and `proceed_next_level` now both call `EstimationManager.beginRound`, which resets votes, stamps `votingStartedAt` and arms one round-token-guarded voting timeout, so every ticket times out, stale timers are no-ops, and no-vote timeouts re-arm (D-14).

## Commits
- 5c18b26 `feat(game): clamp timer duration and add timer_updated event`
- cc489dc `feat(game): arm the voting timeout per round in EstimationManager`
- f88ea99 `fix(game): give every ticket a guarded voting timeout` (D-05 cutover; GameState `startVotingPhase`, `handleVotingTimeout`, `votingTimeouts` deleted)

## it.fails flipped to it (server/estimation.characterization.test.ts)
1. ticket 2: unfinished vote reveals at 3 min
2. stale ticket-1 timer never reveals ticket 2
3. no-vote timeout re-arms and stays in voting (D-14)
4. timer setting changed mid-ticket applies from the next ticket (D-13)

Added plain `it`: D-11 reconnect `lobby_sync` carries `currentTimer`. 5 `it.fails` remain (53-07 x4, 53-10 x1).

## Wire contract (for 53-08)
- New server event `estimation:timer_updated`: `Sequenced<{ currentTimer: TimerState | null }>`. Emitted only when the host's timer is enabled and a no-vote timeout re-arms (new `startedAt`, same `durationMs`). Carries no vote data.
- `lobby.currentTimer {startedAt, durationMs, isActive}` is set per round only when `timerSettings.enabled`; cleared at reveal and on leaving battle. It rides inside the lobby on `battle_started`, `session:game_reset`, and `lobby_sync`/reconnect snapshots. When the timer is disabled it is `undefined` (3-min silent safety net).
- `timerSettings.durationMinutes` is clamped at the zod gateway to 1, 2, 3, 5, 10, 15; anything else becomes 3 (no rejection). Applies to `create_lobby` initialSettings and `update_timer_settings`.
- Client event count unchanged (46). AsyncAPI spec updated.

## Decisions
- Timer length read only inside `armVotingTimeout` (D-13); `getVotingTimeoutMs` re-clamps defensively (D-10/D-12).
- `handlePhaseChanged` ignores `battle` and clears the timer on any other phase; `revealRound` also clears timer and `currentTimer`.
- Teardown via named `onLobbyDestroyedEstimation` / `onPhaseChangedEstimation` listeners in `wireDomains` with `bus.off` in dispose.

## Redis rehydration: not reachable (no reader of getCachedLobby)
`git grep getCachedLobby -- server` returns only its definition in `server/redis.ts`, so no path restores a battle lobby without a manager round.

## Deviations from Plan
None of substance. Harness `dispose()` now calls `estimationManager.cleanupLobby` so fake-timer tests leave no armed timers (harness is in the plan's file list). A stale comment in `gameState.ts`/`gameState.test.ts` naming `handleVotingTimeout` was updated.

## Verification
`npm run check` clean; `npm run lint` 0 errors; `lint:names` and `lint:asyncapi-spec` 0 errors; pre-commit full suite on last commit: 1303 passed, 5 expected fail.

## Notes for 53-07 / 53-08
- 53-07: `checkVotingCompletion` and `isPlayerDisconnected` remain in GameState; the timeout path no longer touches them. `onVotingTimeout` counts non-spectator `hasSubmittedScore` directly. `RevealReason` unchanged.
- 53-08: render the countdown from `lobby.currentTimer` (startedAt + durationMs) and listen for `estimation:timer_updated` (null clears it). On `session:game_reset` take `currentTimer` from the lobby.
- Tests injecting lobbies into `gs.lobbies` should call `estimationManager.cleanupLobby(id)` in afterEach.

## Known Stubs
None.

## Threat Flags
None. T-53-15 (clamp, tested), T-53-16 (payload is only currentTimer), T-53-17 (clear-before-arm, token guard, cleanup) mitigated.

## Self-Check: PASSED
