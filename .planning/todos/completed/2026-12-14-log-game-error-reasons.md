---
created: 2026-12-14T18:40:00.000Z
title: Log the reason whenever the server sends game_error
area: api
files:
  - server/websocket.ts
  - server/websocket.handlers.ts
---

## Problem

During the live prod game on 2026-12-14 the server sent 7 `game_error` events
to clients (`scrummonsters_websocket_messages_sent_total{event_type="game_error"}`),
but most of the emit sites don't log anything, so there is no way to tell from
the logs what failed, for whom, or in which phase. Monitoring that session
found zero warn/error log lines despite those errors.

## Solution

TBD. Route every `socket.emit('game_error', …)` through one helper that also
logs at `warn` with the message, event name, `lobbyId`, `playerId`, and current
`gamePhase` (no secrets or payload bodies). Optionally add a
`game_error_total{reason}` Prometheus counter with a small fixed set of reason
labels (keep cardinality bounded). Then `grep '"level":40'` during a live game
shows the actual failures.
