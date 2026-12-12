---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 09
subsystem: server/estimation
tags: [estimation, ticket-close, boss-factory, battle-seam]
requires: [53-07]
provides:
  - EstimationManager.closeTicket / computeDiscussionAgreement
  - EstimationManagerDeps.battle seam (onRoundBegin, onTicketClosed)
  - server/bossFactory.ts (createBossFromTickets, initializeCombatForTicket)
affects: [53-10, 53-12]
key-files:
  created:
    - server/bossFactory.ts
    - server/bossFactory.test.ts
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/domains/index.ts
    - server/gameState.ts
    - server/gameState.test.ts
    - server/websocket.handlers.ts
    - server/websocket.handlers.test.ts
    - server/ticketProgression.test.ts
metrics:
  tasks: 3
  completed: 2026-12-12
---

# Phase 53 Plan 09: Ticket Close and Battle Seam Summary

Ticket close now lives in `EstimationManager.closeTicket`, boss creation and per-ticket combat init live in `server/bossFactory.ts`, and the manager reaches them only through an injected `battle` seam.

## Commits

- `33ed389` refactor(game): add bossFactory for boss creation and combat init
- `82ccc63` feat(game): add EstimationManager.closeTicket behind a battle seam
- `69a4008` refactor(game): close tickets in EstimationManager with boss changes behind a seam (cutover)

## What changed

- `bossFactory.ts`: `createBossFromTickets` and `initializeCombatForTicket(lobby, ticketIndex, combat)` moved verbatim; imports neither gameState nor domains/index.
- `computeDiscussionAgreement(lobby)`: pure port of the checkDiscussionConsensus math (no countdown side effects).
- `closeTicket(lobbyId, finalEstimate?)`: boss-agnostic port of completeConsensus. Guards: no lobby, boss, currentTicket, or phase other than `discussion` returns false (the phase guard also makes a double close impossible, T-53-27). Order: completed ticket pushed, `estimation:discussion_ended` once (try/catch), `battle.onTicketClosed`, phase `next_level`/`victory`, `session:phase_changed` with completedTickets.
- `beginRound` order: reset votes, clocks, arm timeout, then `battle.onRoundBegin(lobby, ticketIndex)`.
- Seam in `domains/index.ts`: `onRoundBegin` creates the boss when `ticketIndex === 0` or no boss exists, then inits combat; `onTicketClosed` sets `currentHealth = 0` / `defeated = true` and pre-creates the next boss when `hasNext`. Reproduces the old boss lifecycle.
- GameState: `startBattle` returns `{ lobby }` and no longer creates the boss; countdown tick, `manualAdvancePhase` and `hostFinalizeEstimate` call `estimationManager.closeTicket` (3 sites). Deleted `completeConsensus`, `createBossFromTickets`, `initializeCombatForCurrentTicket`, `proceedNextLevel`, `startGame`, `proceedToNextPhase` (D-24).
- Handlers: `handleStartBattle` calls `beginRound(lobby.id, 0)` then emits `battle_started { lobby, boss: lobby.boss }`; both handlers dropped their `initializeCombatForCurrentTicket` calls. `EstimationHandlerDeps.gameState` is now `Pick<'startBattle'>`.
- `updateTeamCompetitionStats` is now public and called from a module-bottom `estimation:discussion_ended` listener in gameState.ts. It is a provable no-op (the performance map is only filled by `trackPlayerPerformance`, called only from the unimported server/socketHandlers.ts); left for Phase 62 with that dead code.

## Tests

New: bossFactory (5), computeDiscussionAgreement (6), closeTicket (7), beginRound seam order (1). The gameState.test.ts attack-path cases were kept and now use `initializeCombatForTicket`. Full `npm test`: 1366 passed, 1 expected fail (D-16 for 53-10). `npm run check`, `npm run lint` (0 errors) and `lint:names` pass.

## Deviations from Plan

**[Rule 3 - Blocking] `server/ticketProgression.test.ts` injects its lobby only into `gs.lobbies`.** The manager reads SessionManager, so closeTicket returned false. The fixture now also registers the lobby in `SessionManager.lobbies` (same pattern as the 53-07 note). Stale `completeConsensus` mentions in comments of ticketProgression.ts, websocket.ts and two tests were reworded to `closeTicket`.

**Behavior note:** `closeTicket` guards `gamePhase === 'discussion'` explicitly; the old code got this implicitly because `checkDiscussionConsensus` returned null outside discussion.

## Known Stubs

None.

## Notes for 53-10

- `GameState.checkDiscussionConsensus`, the countdown (`startConsensusCountdown`, `clearConsensusCountdown`, `consensusCountdownIntervals`), `manualAdvancePhase` and `hostFinalizeEstimate` are still in GameState and now call `estimationManager.closeTicket`. They can move into the manager using `computeDiscussionAgreement`.
- Tests that inject lobbies into `gs.lobbies` must also set `SessionManager.lobbies` for `closeTicket` to see them.
- `makeDeps()` in EstimationManager.test.ts now passes a `battle` stub (`deps.battle.onRoundBegin/onTicketClosed` are vi.fn).
- `teamBreakdown` is still "first numeric vote per team" (plan 11 / D-22).

## Self-Check: PASSED
