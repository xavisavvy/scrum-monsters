---
phase: 58-throwing
plan: 08
subsystem: api
tags: [server, socket, privacy, simple-mode]

requires:
  - phase: 58-throwing
    provides: "58-01: event maps, schemas and throw types; 58-03: ThrowManager"
provides:
  - "throw_item and set_throw_preference handled, with a silent per-socket limiter"
  - "simple:item_thrown broadcast unsequenced; simple:throw_missed to the thrower only"
  - "throwTitle on stats:session_summary, at completion and on the reload re-send"
  - "Real-socket privacy contract test and whole-game flow tests"
affects: [58-throwing client plans]

tech-stack:
  added: []
  patterns:
    - "emitTransient: a lobby broadcast with no seq and no replay buffer, for moments that must not replay"

key-files:
  created:
    - server/throwThrottle.ts
    - server/throwThrottle.test.ts
    - server/websocket.throwHandlers.ts
    - server/websocket.throwHandlers.test.ts
    - server/throwPrivacy.contract.test.ts
    - server/test/throwFlow.test.ts
  modified:
    - server/websocket.ts
    - server/domains/index.ts
    - server/gameState.ts
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts

key-decisions:
  - "The shared event bus listener limit is 20: ThrowManager is the eleventh session:lobby_destroyed listener"

patterns-established:
  - "Privacy is tested against captured real-socket payloads, and each refusal must be exactly one event to one client"

requirements-completed: [THROW-01, THROW-02, THROW-03, THROW-04, THROW-06, THROW-07]

duration: 15min
completed: 2026-12-24
---

# Phase 58 Plan 08: Throwing Socket Wiring Summary

**Throws now run over real sockets: hits and blocks reach the lobby unsequenced, a refusal reaches only the thrower, the most-hit title travels with the session summary, and a contract test proves the opt-out never reaches the wire.**

`requirements-completed` is copied from the plan frontmatter. This is the server half; nothing is visible in the app until the client plans land.

## Task Commits

1. **Task 1: Handlers, silent limiter and wiring** - `121bcff5` (feat)
2. **Listener limit fix** - `14a17e28` (fix)
3. **Task 2: Transient broadcast and title in the summary** - `b5a60ecc` (feat)
4. **Task 3: Privacy contract and full flow tests** - `25f53ee8` (test)

The tests of tasks 1 and 2 were written first and seen to fail. Task 3 tests code that already existed, so it was checked by breaking that code (below).

## The privacy contract was checked against deliberate leaks

Each was applied alone, made `server/throwPrivacy.contract.test.ts` fail, and was reverted with `git checkout --` on the two source files:

| Leak | What failed |
|------|-------------|
| `reason` added to the opt-out miss only | the miss was no longer exactly `{ targetId, throwableId }` |
| `allowThrows` written onto the `Player` object | the scan found it in 25 events, starting with `player_joined` |
| an opted-out target silently ignored instead of missed | the thrower got nothing where a miss was expected |

The flow test was also run without the `throwManager.resetSession` line in `gameState.startBattle`; it failed, and the line was restored.

## Opt-out across disconnect and reconnect

`ThrowManager` keeps the opt-out by player id and drops it on `session:player_left`.

| What happens | Player id | Server's opt-out |
|---|---|---|
| Disconnect, token reconnect inside the grace window (including a page reload) | same | kept: no `session:player_left` fires. The contract test proves a throw is still a miss before any preference is sent again |
| Duplicate `join_lobby` from the same socket | same | kept |
| Grace expires, explicit leave, or a same-name rejoin that replaces a stale record | new on return | dropped, and only restored when the client sends it again |

The last row depends on the client re-sending `set_throw_preference` on every `lobby_sync` (planned in 58-06). A new record has not voted, so it cannot be thrown at before the preference arrives. Until 58-06 lands, no client sends the preference at all. This row was read from `SessionManager` and not run.

## What the client plans need to know

- `simple:item_thrown` has no `seq` or `timestamp`, so it must not go through the sequence check. It is never replayed.
- `simple:throw_missed` is exactly `{ targetId, throwableId }`.
- `stats:session_summary.throwTitle` is absent (no key) when nobody was hit. The reload re-send includes it.
- A refused or ineligible throw never produces `game_error`. Only a malformed payload does, from the shared validation wrapper.
- The throw limiter allows 3 in a burst, then 2 per second; the preference limiter allows 10, then 5 per second. Both drop silently, and both are off under `NODE_ENV=test`. A preference toggled faster than that would leave the server behind until the next `lobby_sync`.
- On the server, `/metrics` counts `set_throw_preference` by event name only, with no player and no value. A valid payload is not logged.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Listener limit warning on the shared bus**
- **Found during:** Task 1
- **Issue:** constructing `ThrowManager` took `session:lobby_destroyed` to 11 listeners, so every server start would print `MaxListenersExceededWarning`.
- **Fix:** `eventBus.setMaxListeners(20)` in `server/domains/index.ts`.
- **Commit:** `14a17e28`

The server test run still prints one such warning for `estimation:vote_cast`. It comes from `server/events/EventBus.test.ts` (line 244), which adds the listeners itself.

Task 2's commit was amended once, before anything was pushed, to fix a lint error in its new test (`structuredClone` is not a known global).

## Known Stubs

None.

## Self-Check: PASSED

- Files: the six created files exist and are committed; `throwPrivacy.contract.test.ts` is over the 100-line minimum.
- Commits: `121bcff5`, `14a17e28`, `b5a60ecc` and `25f53ee8` are in `git log` on `worktree-agent-a1adf95390f661954`, on top of `15d13858`.
- `npx vitest run server`: 76 files, 1483 passed, 3 skipped.
- `npx vitest run server/throwPrivacy.contract.test.ts server/test/throwFlow.test.ts server/voteSecrecy.contract.test.ts`: 14 passed, 3 skipped. The contract file takes about 11 s.
- `npm run check`: exit 0. `npm run lint`: 0 errors, 70 warnings, none in the new files. `npm run lint:names`: exit 0.
- Pre-commit full suite on `25f53ee8`: 208 files, 2913 passed, 3 skipped.
- Acceptance greps: no `game_error` or `emitGameError` in the handlers; one `throwManager.resetSession` in `gameState.ts`; `throw_item` in `websocket.ts` only at the registration and its limiter check; no per-player hit counts in the stats types or tracker.
- No environment variable or test-only branch that changes throw outcomes was added.
- Not verified: no dev server or browser was run, and the per-socket limiter was not exercised over a socket (it is off under test; only the class is unit tested).
