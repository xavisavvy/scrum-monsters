---
phase: 53-estimation-extraction-per-ticket-timeout
reviewed: 2026-12-12T00:00:00Z
depth: standard
files_reviewed: 18
files_reviewed_list:
  - server/domains/EstimationManager.ts
  - server/domains/index.ts
  - server/domains/CombatManager.ts
  - server/domains/SessionManager.ts
  - server/bossFactory.ts
  - server/gameState.ts
  - server/websocket.handlers.ts
  - server/websocket.ts
  - server/ticketProgression.ts
  - server/gameplayMetrics.ts
  - shared/gameEvents.ts
  - shared/socket-schemas.ts
  - specs/asyncapi.yaml
  - client/src/components/game/TimerDisplay.tsx
  - client/src/lib/socket/eventHandlers.ts
  - scripts/ci/check-estimation-dead-paths.mjs
  - package.json
  - .github/workflows/ci.yml
findings:
  critical: 1
  warning: 4
  info: 2
  total: 7
status: issues_found
---

# Phase 53: Code Review Report

**Reviewed:** 2026-12-12
**Depth:** standard
**Files Reviewed:** 18 (tests skimmed only)
**Status:** issues_found

## Summary

The extraction is mostly sound. `revealRound` is phase-guarded and moves the phase before any wire emit, so exactly-once reveal holds on the normal paths. Round tokens correctly invalidate stale voting timeouts and countdown ticks. The new wire event `estimation:timer_updated` is consistent across `shared/gameEvents.ts`, asyncapi and the client handler. Host checks on finalize, advance-now, proceed-next-level and force-reveal use the socket identity. I found no leftover runtime references to deleted GameState methods.

The main concern is error containment on timer-driven paths. Several smaller state-consistency bugs sit around `closeTicket`.

## Critical Issues

### CR-01: Throws on timer, interval and microtask paths terminate the whole server

**File:** `server/domains/EstimationManager.ts:454-476, 388-403, 676-691, 541-568, 306-311`
**Issue:** `onVotingTimeout`, the consensus-countdown `setInterval` callback and the `queueMicrotask` recheck all call `revealRound` or `closeTicket` with no try/catch.

Inside those methods, the following calls are unguarded:
- `eventBus.emit('estimation:full_consensus_reached')`
- `eventBus.emit('session:phase_changed')` (in both `revealRound` and `closeTicket`)
- `deps.battle.onTicketClosed` / `createBossFromTickets`

`EventBus.emit` is a plain `EventEmitter.emit`, so a throwing listener propagates. `server/index.ts:15` installs an `uncaughtException` handler that calls `process.exit(1)`. A single listener or seam bug in one lobby therefore kills every lobby.

The comment in `revealRound` claims a throwing emitter cannot leave the lobby stuck. That holds only for `emitToLobby`. When `full_consensus_reached` throws, the phase is already `discussion` but `votes_revealed` and `phase_changed` are never emitted. Clients stay on the battle screen while the server is in discussion.

**Fix:** Wrap the two emits in `revealRound` and the `phase_changed` emit in `closeTicket` in try/catch, as is already done for `discussion_ended`. Also add a top-level guard in each timer entry point.

```ts
this.timeoutGuard(lobbyId, 'voting timeout', () => this.onVotingTimeout(...))
// timeoutGuard: try { fn(); } catch (err) { gameLogger.error({ err, lobbyId }, `${what} failed`); }
```

## Warnings

### WR-01: `closeTicket` is not atomic, so a throw in the battle seam repeats rewards

**File:** `server/domains/EstimationManager.ts:287-304`
**Issue:** `completedTickets.push` and the `discussion_ended` emit (which awards items and progression) happen before `battle.onTicketClosed` and before `gamePhase` leaves `'discussion'`. If `onTicketClosed` throws (`createBossFromTickets` on a bad ticket slice), the phase stays `discussion` with the ticket already pushed and rewards already emitted. The next countdown tick, host finalize or advance-now pushes a duplicate `CompletedTicket` and re-emits `discussion_ended`. This breaks the exactly-once reward emission.
**Fix:** Wrap `onTicketClosed` in try/catch, or compute the next phase and boss first and commit `gamePhase` before emitting. At minimum, set `lobby.gamePhase` before `discussion_ended` so a retry hits the phase guard.

### WR-02: `hostFinalize` reports success when the ticket did not close

**File:** `server/domains/EstimationManager.ts:437-439`
**Issue:** The return value of `closeTicket` is ignored and `{ ok: true }` is always returned. `closeTicket` returns false when `lobby.boss` or `lobby.currentTicket` is missing (`:250`). The host then sees no error, and no state changes.
**Fix:**
```ts
if (!this.closeTicket(lobbyId, estimate)) return { ok: false, reason: 'not_in_discussion' };
return { ok: true };
```
Consider adding a dedicated reason, and an entry in `FINALIZE_REJECTIONS`.

### WR-03: Consensus countdown can get stuck "active" and never restart

**File:** `server/domains/EstimationManager.ts:399-402, 367-374`
**Issue:** When the countdown reaches 0, the tick clears the interval handle and calls `closeTicket`, which can return false. That happens when agreement was lost between ticks. A player leaving or moving to Spectators in discussion does not call `evaluateDiscussion`, because `handleTeamChanged` only acts in `battle`. In that case `lobby.consensusCountdown` is left as `{ isActive: true, remainingSeconds: 0 }` with no interval. Later `evaluateDiscussion` skips the restart because of `if (!lobby.consensusCountdown?.isActive)`. Auto-advance is then dead for that ticket. Clients also see a frozen countdown.
**Fix:** When `closeTicket` returns false inside the tick, call `this.clearCountdown(lobbyId)`. Also re-run `evaluateDiscussion` from `handleTeamChanged` and `handlePlayerLeft` when the phase is `discussion`.

### WR-04: `start_battle` is accepted in any phase, and `beginRound` failure is ignored

**File:** `server/websocket.handlers.ts:488-512` (`handleStartBattle`), `server/gameState.ts:262-283`
**Issue:** Neither `handleStartBattle` nor `GameState.startBattle` checks `gamePhase`. A host can send `start_battle` mid-game (discussion, next_level, victory). `beginRound(lobbyId, 0)` then resets `ticketIndex` to 0 and recreates the boss and combat, but keeps `completedTickets` and does not emit `phase_changed`. `beginRound`'s boolean result is also discarded, so `battle_started` is emitted even when no round or timeout was armed.
**Fix:** Reject unless `lobby.gamePhase === 'lobby'`. Check the result of `beginRound` and emit `game_error` on false. The same applies to `handleProceedNextLevel` (`:~555`). It sets `gamePhase = 'battle'` before `beginRound`, so a throw in the seam leaves a battle with no armed timeout and no recovery. Set the phase after `beginRound` succeeds, or revert in the catch block.

## Info

### IN-01: Timer duration validation is inconsistent between client and server

**File:** `client/src/lib/utils/lobbySettingsStorage.ts:126-130`, `shared/socket-schemas.ts:104-113`
**Issue:** Locally stored settings accept any `durationMinutes` from 1 to 60. The server schema now silently coerces everything outside `[1,2,3,5,10,15]` to 3 (`.catch`). A stored value such as 30 is accepted client-side, but the lobby runs a 3-minute timeout. The dialog `<select>` has no matching option, so the UI shows a wrong value. The dialog also shows "auto-reveal when timer expires" only when enabled, but a 3-minute timeout always runs when the timer is disabled (D-10). That is intended, but undocumented in the UI.
**Fix:** Import `TIMER_DURATION_MINUTES` in `lobbySettingsStorage.ts` and validate against it.

### IN-02: Host check differs between handlers

**File:** `server/domains/EstimationManager.ts:722` vs `:423`
**Issue:** `forceReveal` checks `player.isHost`, while `hostFinalize`, `advancePhaseNow` and `proceed_next_level` check `lobby.hostId`. After a host transfer, if the two ever diverge, force-reveal and finalize disagree on who is host.
**Fix:** Use `lobby.hostId === playerId` consistently.

---

_Reviewed: 2026-12-12_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
