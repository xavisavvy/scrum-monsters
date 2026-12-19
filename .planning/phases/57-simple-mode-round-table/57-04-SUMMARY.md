---
phase: 57-simple-mode-round-table
plan: 04
subsystem: server
tags: [server, seats, simple-mode]
requires: ["57-01", "57-03"]
provides:
  - "SessionManager.assignSeat (server-owned stable seats)"
  - "seatIndex on session:player_joined and session:team_changed (bus + wire)"
affects: [client seat rendering]
key-files:
  created:
    - server/domains/SessionManager.seats.test.ts
  modified:
    - server/domains/SessionManager.ts
    - server/domains/SessionManager.test.ts
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts
    - server/events/eventTypes.ts
requirements: [SIMPLE-03, SIMPLE-07]
completed: 2026-12-18
---

# Phase 57 Plan 04: Server seat assignment Summary

Every Developers/QA player gets the lowest free seat on their team, assigned only by the server. The seat never shifts when others join or leave. Spectators have none, and seatIndex now reaches clients on both session events and on every snapshot.

## What was built
- `private assignSeat(lobby, player, preferred?)` in SessionManager. "Used" seats are derived from `lobby.players`, so a seat freed by leaving or moving team is reused with no side table.
- Call sites: `joinLobby` (a stale same-name rejoin on the same team asks for its old seat), and `applyTeamChange` (only when the team actually changed). `createLobby`'s host emit carries `seatIndex` (undefined). `attemptPlayerReconnect` is untouched, since the same Player object keeps its seat.
- `ClientEventEmitter` copies `seatIndex` for `session:player_joined` and `session:team_changed`. `redactLobbyForWire` keeps it in `players[]` and `teams[*]`, and a test locks that.
- Tests: the new `SessionManager.seats.test.ts` has 10 tests, including a seeded 200-operation stability property. `ClientEventEmitter.test.ts` has 4 added tests.

## RED evidence
Tests were written first, then the implementation was reverted to HEAD to confirm failure. Result: 12 failed (10 in seats.test.ts, 2 bridge tests). They pass with the implementation.

## Deviations
- **[Rule 3] `server/events/eventTypes.ts`** is outside the plan's `files_modified`. The bus payload types `SessionPlayerJoinedPayload` and `SessionTeamChangedPayload` lacked `seatIndex`, which 57-03 had only added to the wire types. Added the optional field to both.
- **[Rule 1] `SessionManager.test.ts`**: the existing "join emits session:player_joined" assertion now expects `seatIndex: 0`.
- Worktree base was behind the expected base (57-03 missing), so I reset to 8816a31d per the startup check. `npm ci` was run.

## Verification
`npm run check` is clean. The full `npm test` run passed (2566 tests) via the pre-commit hook. The vote-secrecy contract test was not run separately; it is covered by the full suite.

## Commit
- cef004c6 feat(game): assign stable server-side table seats and carry seatIndex to clients

## Threat flags
None. Seats come only from `assignSeat`, no client event carries a seatIndex, and the `manage_teams` check still guards `assignTeam`.

## Self-Check: PASSED
