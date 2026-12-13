---
phase: 53-estimation-extraction-per-ticket-timeout
fixed_at: 2026-12-12T00:00:00Z
review_path: .planning/phases/53-estimation-extraction-per-ticket-timeout/53-REVIEW.md
iteration: 1
findings_in_scope: 5
fixed: 5
skipped: 0
status: all_fixed
---

# Phase 53: Code Review Fix Report

**Source review:** 53-REVIEW.md (IN-01 and IN-02 left out of scope by request)
**Iteration:** 1

## Fixed Issues

### CR-01: Throws on timer, interval and microtask paths terminate the server
**Files:** `server/domains/EstimationManager.ts`, `server/domains/EstimationManager.test.ts`
**Commit:** 9acc7d0
**Fix:** `guard()` helper logs via gameLogger with lobbyId and never rethrows; wraps the voting timeout, countdown tick and recheck microtask. `revealRound` guards the `full_consensus_reached` and `phase_changed` emits. Phase still moves before emits, so no double reveal. `server/index.ts` untouched. Status: fixed, requires human verification (error-handling logic).

### WR-01: closeTicket not atomic
**Commit:** b35855f
**Fix:** phase and `currentTicket` are committed right after the ticket push, before any emit. `onTicketClosed` and `phase_changed` are guarded. A retry now hits the `discussion` guard. Status: fixed, requires human verification.

### WR-02: hostFinalize reports success on failed close
**Commit:** cab07c8
**Fix:** returns `{ ok: false, reason: 'not_in_discussion' }`; the existing handler sends `game_error`.

### WR-03: Countdown stuck active
**Commit:** ce7261a
**Fix:** the tick calls `clearCountdown` when `closeTicket` returns false, so `evaluateDiscussion` can restart it. Status: fixed, requires human verification.

### WR-04: start_battle accepted in any phase; beginRound failure ignored
**Files:** `server/gameState.ts`, `server/websocket.handlers.ts`, `server/websocket.handlers.test.ts`, `server/gameState.startBattlePhase.test.ts` (new)
**Commit:** 7e6846d
**Fix:** `GameState.startBattle` returns `{ error }` unless phase is `lobby` (handler already forwards it as `game_error`). `start_battle` and `proceed_next_level` check `beginRound`'s result and catch throws: phase restored, timers cleared via `handlePhaseChanged`, `game_error` sent, nothing announced. `handlePhaseChanged` added to the handler deps `Pick`. Status: fixed, requires human verification.

## Skipped Issues

None.

## Out of scope (judged)
- WR-03's optional suggestion to re-run `evaluateDiscussion` from `handleTeamChanged` / `handlePlayerLeft` during discussion was not done; the stuck state is fixed at its source.
- If `onTicketClosed` throws, the next boss may not be pre-created (logged only); a deeper recovery belongs with the battle seam.

## Verification
`npm run check` clean; `npm run lint` 0 errors (6 warnings); `npm run lint:estimation` OK; `npm test` 97 files, 1403 tests passed.

_Fixer: Claude (gsd-code-fixer)_
