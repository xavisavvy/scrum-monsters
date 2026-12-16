---
created: 2026-12-14T18:15:00.000Z
title: Smooth lobby movement when walking and jumping together
area: ui
files:
  - client/src/components/game/Lobby.tsx:456-500
  - client/src/components/game/Lobby.tsx:667-677
  - client/src/lib/hooks/useLobbyMovement.ts
---

## Problem

Seen in prod on 2026-12-14 during a live game. In the lobby, walking and
jumping at the same time looks laggy and choppy. Plain walking looks fine.

**Constraint: do NOT increase the rate at which clients send positions to the
server.** `lobby_player_pos` is already by far the busiest event: about 7.2k
received and 7.4k fanned out in roughly 22h with only 2-3 players
(`scrummonsters_websocket_messages_*_total`). The fix has to be on the client.

## Where to look

- Remote players: `handleLobbyPlayerPos` (`Lobby.tsx:456`) writes each
  incoming `x` straight into `playerPositions`, with no interpolation between
  updates, so remote players move in steps the size of the send interval. Jumps
  arrive as a separate `lobby_player_jump` event and run their own arc. When
  both happen together, the stepped horizontal position and the smooth
  vertical arc fall out of step, which makes the stutter more visible.
- Local player: `useLobbyMovement` runs movement on a 16ms `setInterval` and
  the jump arc on rAF. Two separate clocks driving one sprite can visibly judder
  while both are active. Check whether the two `setState` calls land in
  different frames.
- Both cases (judder on your own screen vs. on other players' screens) need to
  be ruled in or out first.

## Solution

TBD. Likely shape:
1. Remote: keep the last two received positions with timestamps, and render
   with a short interpolation buffer (lerp toward the target in rAF, e.g. about
   100ms behind). Optionally extrapolate along `direction`. No change to the
   send rate.
2. Local: drive horizontal movement and the jump arc from one rAF loop, or
   apply both in the same frame, instead of an interval plus a rAF.
3. Check by eye, side by side on two clients, holding a walk key and jumping
   repeatedly.
