---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 12
subsystem: server/estimation
tags: [estimation, estm-04, dead-code, ci-gate]
requires: [53-11, 53-08]
provides:
  - GameState free of disconnect/reconnect copy, duplicate host transfer and vote writes
  - EstimationManager.resetVotes
  - npm run lint:estimation (ESTM-04 grep gate) wired into CI
affects: [phase-62]
key-files:
  created:
    - scripts/ci/check-estimation-dead-paths.mjs
  modified:
    - server/gameState.ts
    - server/gameState.test.ts
    - server/websocket.autoAdvance.reconnect.test.ts
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - client/src/lib/socket/eventHandlers.ts
    - package.json
    - .github/workflows/ci.yml
metrics:
  tasks: 2
  completed: 2026-12-12
---

# Phase 53 Plan 12: Dead-path deletion and ESTM-04 gate Summary

GameState's unreachable disconnect/reconnect machinery is deleted, the last vote writes moved behind `EstimationManager.resetVotes`, and a CI grep gate keeps deleted paths and a second vote store from returning.

## Commits

- `f78f3f4` refactor(game): delete GameState's unreachable disconnect copy and vote writes
- `37055bd` chore(ci): add estimation dead-path grep gate

## What changed

1. Deleted from `server/gameState.ts`: `disconnectedPlayers`, `reconnectTokens`, `disconnectWatchdog`, grace/token constants (including the fallback `TOKEN_SECRET`), `processDisconnectedPlayers`, `generateReconnectToken`, `validateReconnectToken`, `promoteNewHost`, `handlePlayerDisconnect`, `attemptPlayerReconnect`, `cleanupExpiredTokens`, `removePlayer` (with its duplicate host transfer) and `removePlayerSessionFromCache`, plus the `opts.startWatchdogs` constructor parameter and now-unused imports. SessionManager's copies are untouched.
2. `abandonQuest` / `returnToLobby` now call `estimationManager.resetVotes(lobby.id)` (new, unit tested).
3. Tests: the MAINT-01 watchdog tests became one "constructor starts no intervals" test; `{ startWatchdogs }` arguments removed from callers.
4. Stale comment in `client/src/lib/socket/eventHandlers.ts` now names `EstimationManager.beginRound`.
5. Gate `scripts/ci/check-estimation-dead-paths.mjs`, npm script `lint:estimation`, CI step "Check estimation dead paths" right after the lint:names step (no runs-on or routing changes). Rules: `dead-path`, `gamestate-name`, `gamestate-write`, `vote-store`; comment lines and `estimation-gate-ok` lines are ignored.

## Self-test output

```
$ ESTIMATION_GATE_SELFTEST=1 node scripts/ci/check-estimation-dead-paths.mjs
Found 1 estimation dead-path violation(s):

  [selftest-hit] server/domains/EstimationManager.ts:194: export class EstimationManager {
exit=1
```
`[selftest-comment]` is not reported. The real run prints `check-estimation-dead-paths: OK` (exit 0).

## Deviations from Plan

**[Rule 1 - Bug] CRLF handling in the gate.** First version split git output on `\n`, so a trailing `\r` (Windows checkout) made every hit fail the line regex and the gate passed silently. Fixed to split on `\r?\n`; the self-test caught it.

Also removed the unused `Player` import from gameState.ts (lint warning) and fixed one orphan comment fragment above the deleted watchdog code.

## Verification

`npm run check` clean; `npm run lint` 0 errors; `lint:names`, `lint:estimation`, `lint:asyncapi-spec` pass; full `npm test`: 96 files, 1389 passed (one fewer than 1390: three watchdog tests became one, plus one new resetVotes test). No `it.fails` left in the two characterization suites.

## For verify-work

- ESTM-06 resolution needs user confirmation (see 53-07 SUMMARY): no join-triggered phase change exists; pinned by regression tests; reveal logs carry a `reason`.
- Not doing: players who join mid-battle are not registered in CombatManager (can vote, cannot attack or be hit); host `assign_team` does not trigger the spectator-to-voter minion kill. Phase 62 debt: unreachable GameState helpers (assignTeam, changeOwnTeam, selectAvatar, addTickets, removeTicket, healParty, addTicketsToLobby, trackPlayerPerformance) and `updateTeamCompetitionStats`.
- Manual (53-VALIDATION.md): countdown visible on ticket 2 with the timer enabled and hidden when off; combat quiet for 30 s during a split-vote discussion.

## Known Stubs

None.

## Self-Check: PASSED
