---
created: 2026-12-14T18:08:24.287Z
title: Re-sync active spell effects when a player rejoins a lobby
area: game
files:
  - server/websocket.ts:375-410
  - server/domains/SessionManager.ts:257-290
  - server/events/ClientEventEmitter.ts:604-628
  - server/websocket.handlers.ts:185
  - server/domains/index.ts:48
  - client/src/lib/socket/eventHandlers.ts:801
---

## Problem

Seen in prod on 2026-12-14 during a live game (lobby `TWENAI`). After a player
rejoined the lobby, active spell effects stopped showing. Spells (buffs and
debuffs) that were on players before the rejoin were no longer drawn, both for
the player who rejoined and, as reported, for the other clients. The server
still holds the effects in `effectStore`; the clients have lost the visual
state.

The rejoin that day went through the same-name `join_lobby` path
("join_lobby called for already-present connected player; returning existing",
`SessionManager.ts:257`). Grace-period reconnects (`reconnect_with_token`) also
happened in that session.

## Where to look

- The only place that sends the effects snapshot is
  `ClientEventEmitter.sendFullState`, which follows `system:full_state` with
  `combat:effects_snapshot` (D-14). It has a single caller,
  `websocket.handlers.ts:185`.
- The `join_lobby` handler (`websocket.ts:375-410`) emits `lobby_joined`, plus
  phase events for late joiners. It never calls `sendFullState`, so a socket
  that rejoins this way gets no `combat:effects_snapshot`.
- Check whether `reconnect_with_token` reaches `sendFullState`, or has the same
  gap.
- Check the "other clients lose effects too" part. A rejoin may emit something
  to the whole lobby (`lobby_sync`, `session:player_joined`, or a player record
  replaced with a fresh object) that makes other clients clear or re-create
  that player's entity and drop its effect visuals.
- Effects in the lobby phase (not only in battle) may be held or cleared on a
  different code path from battle effects. Confirm which store holds them.

## Solution

TBD. Likely shape:
1. Every path that (re)attaches a socket to a lobby (`join_lobby` for a new or
   already-present player, the disconnected-rejoin path, and
   `reconnect_with_token`) sends that socket `combat:effects_snapshot`, or goes
   through `sendFullState` directly.
2. Lobby-wide events caused by one player's rejoin must not reset other
   players' effect visuals on the other clients.
3. Add a regression test: apply an effect, disconnect and rejoin one player,
   then check that both the rejoiner and an observer still have the effect.
