---
phase: 58-throwing
plan: 03
subsystem: api
tags: [server, simple-mode, rate-limit, privacy]

requires:
  - phase: 58-throwing
    provides: "58-01: THROW_RULES, throw types and the simple:item_thrown domain event"
provides:
  - "server/domains/ThrowManager.ts: every throw decision, the limits, opt-outs, class-move blocks and the most-hit title"
affects: [58-08 socket wiring]

tech-stack:
  added: []
  patterns:
    - "All per-lobby throw state sits in one map entry, so destroying a lobby drops it in one step"

key-files:
  created:
    - server/domains/ThrowManager.ts
    - server/domains/ThrowManager.test.ts
  modified: []

key-decisions:
  - "Per-player state is nested under the lobby, so session:lobby_destroyed clears it without relying on player_left first"
  - "A refusal (miss) uses the thrower's cooldown and a lobby token, the same for both causes"

patterns-established:
  - "An opt-out and the hit limit share one if statement and one return value; ThrowManager writes no logs"

requirements-completed: [THROW-01, THROW-02, THROW-03, THROW-04, THROW-05, THROW-06, THROW-07, THROW-08]

duration: 6min
completed: 2026-12-24
---

# Phase 58 Plan 03: ThrowManager Summary

**A server class that decides every throw (eligibility, cooldown, flood and hit limits, private opt-outs, class-move blocks and the most-hit title), tested with an injected clock and random source and not yet wired to sockets.**

`requirements-completed` is copied from the plan frontmatter as the template asks. Nothing calls this class yet, so none of those requirements works in the app and they should not be ticked off on this plan alone.

## Task Commits

1. **Task 1: Eligibility, limits and refusals** - `f961e70c` (feat)
2. **Task 2: Class-move unlock, block roll, title and cleanup** - `ecc5fc95` (feat)

In both tasks the tests were written first and seen to fail. Each task is one commit (tests and implementation together).

## Final public interface

`server/domains/ThrowManager.ts`

```ts
export interface ThrowManagerDeps {
  eventBus: ScopedEventBus;
  getPlayerLobby: (playerId: string) => Lobby | null;
  getLobby: (lobbyId: string) => Lobby | null;
  getMasteryTier: (lobbyId: string, playerId: string, c: AvatarClass) => MasteryTier;
  now?: () => number;   // default () => Date.now()
  rng?: () => number;   // default () => Math.random()
}
export interface ThrowAttempt { targetId: string; throwableId: ThrowableId }
export interface ThrowResult { outcome: 'ignored' | 'miss' | 'hit' | 'blocked' }

export class ThrowManager {
  constructor(deps: ThrowManagerDeps);
  attempt(throwerId: string, data: ThrowAttempt): ThrowResult;
  setPreference(playerId: string, allowThrows: boolean): void;
  getTitle(lobbyId: string): ThrowTitle | undefined;
  resetSession(lobbyId: string): void;
}
```

## Notes for plan 58-08

- `attempt` emits `simple:item_thrown` itself for `hit` and `blocked`. The handler must not emit it again; `ClientEventEmitter` still has to bridge it.
- `miss`: send `simple:throw_missed { targetId, throwableId }` to the thrower's socket only, unsequenced. `ignored`: send nothing. Do not log, count in metrics or label either by cause, and do not send a `game_error`.
- `throwerId` must come from the socket session, never the payload. `attempt` trusts `throwableId`, so the payload has to pass `ThrowItemPayloadSchema` first.
- `setPreference` does nothing for a player who is in no lobby, so call it after the join has completed.
- `getMasteryTier` calls `this.curve` inside `ClassMasteryManager`: pass an arrow function or a bound method.
- Call `resetSession(lobby.id)` beside `statsTracker.resetSession` on a new game.
- Create one instance on the shared event bus, with the others, so it hears `estimation:vote_cast` from the first round. It reads `currentTicket.id` inside that listener; a vote with no current ticket is not counted.
- The class subscribes to `session:phase_changed`, `estimation:vote_cast`, `session:player_left` and `session:lobby_destroyed` in its constructor. The 1500 ms flip lock depends on the reveal emitting `session:phase_changed` with `newPhase: 'discussion'`; with no recorded time the window counts as open.
- With fake timers, the default clock and random source can be faked (`vi.setSystemTime`, `vi.spyOn(Math, 'random')`).

## Deviations from Plan

No code deviations. The co-author line is `Claude Sonnet 5.6` (the model that wrote the commits), not the `Opus 5.6` fallback in the executor rules.

## Known Stubs

None.

## Self-Check: PASSED

- Files: `server/domains/ThrowManager.ts` (225 lines) and `server/domains/ThrowManager.test.ts` (407 lines) exist and are committed.
- Commits: `f961e70c` and `ecc5fc95` are in `git log` on `worktree-agent-ab3ed3b847335d224`, on top of `a617bed22b4c4fc0e5e69157f731a21fa51599df`.
- `npx vitest run server/domains/ThrowManager.test.ts`: 50 passed.
- `npm run check`: exit 0. ESLint on both files: exit 0. `npm run lint:names`: exit 0.
- Pre-commit full suite on `ecc5fc95`: 203 files, 2860 passed, 3 skipped.
- Acceptance greps (hard-coded numbers; ItemManager, combat and XP names) print nothing. A grep for loggers and `console.` also prints nothing.
- Not verified: no socket, server or browser run. What other clients can observe on the wire can only be tested once 58-08 wires the class.
