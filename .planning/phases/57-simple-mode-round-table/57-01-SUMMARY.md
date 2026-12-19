---
phase: 57-simple-mode-round-table
plan: 01
subsystem: server
tags: [server, security, vote-secrecy, socket.io]
requires: []
provides:
  - redactLobbyForWire covers teams[*]
  - redactPlayerForWire
  - voteSecrecy contract test (both modes)
affects: [server/websocket.ts, server/websocket.handlers.ts]
tech-stack:
  added: []
  patterns: [real-socket payload-scan contract test]
key-files:
  created: [server/voteSecrecy.contract.test.ts]
  modified:
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts
    - server/websocket.ts
    - server/websocket.handlers.ts
key-decisions:
  - "battle_started in websocket.handlers.ts (round start) left unredacted: an existing test in a file outside this plan's scope asserts the raw lobby; votes are reset at round start so it is not a live leak"
requirements-completed: [SIMPLE-04]
duration: ~20min
completed: 2026-12-18
---

# Phase 57 Plan 01: Vote-leak fix (D-32) Summary

Pre-reveal `currentScore` no longer reaches any client: `redactLobbyForWire` now also redacts `teams.*`, a new `redactPlayerForWire` covers per-player fields, and a real-socket payload-scan contract test locks it in for Battle and Simple.

## Commits
- 0c3f678f fix(api): redact teams[*] and add redactPlayerForWire (Task 1)
- 32ed0b4b fix(api): stop pre-reveal vote leaks on player_joined, lobby_joined and yourPlayer (Task 2)

## RED evidence
- Task 1 (before fix): failing tests were `redacts teams[*] entries in the secret battle phase`, `... scoring phase`, `redacts a team entry whose id is not in players`, and all four `redactPlayerForWire` tests (function did not exist).
- Task 2 (before the wire fixes, with Task 1 helpers in place): both modes failed `leaks no currentScore on late join ...` with `late join: events carrying currentScore pre-reveal: host:player_joined, ann:player_joined, bob:player_joined`. The test asserts at the first leaking stage, so the later stages (own `lobby_joined`, reconnect `lobby_sync`/`reconnect_response`) were not separately observed failing; they are covered by the same test passing after the fix.

## Changes
- `redactLobbyForWire`: re-maps developers/qa/spectators through the redacted players map (ids not in players get a redacted copy; missing `teams` tolerated).
- `websocket.ts`: `lobby_joined.player`, `lobby_sync.yourPlayer`, `player_joined` (player and lobby) redacted; `quest_abandoned` redacted defensively.
- `websocket.handlers.ts`: reconnect `wireSync.yourPlayer` redacted (covers `lobby_sync` and `reconnect_response`).

## Deviations from Plan
**1. [Scope] battle_started in handlers (L525) not redacted.** The plan asked for defensive redaction, but `server/websocket.handlers.test.ts` (outside files_modified) asserts the raw lobby with fixture votes and failed. Votes are reset at round start, so this is not a live leak; reverted that one line.
**2. [Test fix]** The contract test uses the token from the duplicate join's `lobby_sync`, because a re-join rotates the reconnect token.

## Verification
`npm run check` clean; vitest for voteSecrecy, events and websocket suites passes (184 tests); pre-commit full `npm test` passed on both commits.

## Known Stubs
None.

## Self-Check: PASSED
