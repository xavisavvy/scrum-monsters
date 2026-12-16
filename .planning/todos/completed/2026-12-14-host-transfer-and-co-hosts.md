---
created: 2026-12-14T18:50:00.000Z
title: Let hosts promote another player to host and add co-hosts
area: game
files:
  - server/domains/SessionManager.ts:300-345
  - server/domains/SessionManager.ts:500-520
  - server/domains/EstimationManager.ts
  - server/gameState.ts
  - server/websocket.ts
  - server/websocket.handlers.ts
  - shared/gameEvents.ts
---

## Problem

Requested by the user on 2026-12-14 after a live game. Today a lobby has
exactly one host (`lobby.hostId` plus `player.isHost`). The host only changes
automatically:
- when the host leaves, the next player is promoted (`SessionManager.ts:507`,
  emits `session:host_changed`);
- on rejoin, a player can take host if there is no active host
  (`SessionManager.ts:311-340`).

A host cannot hand off the role on purpose (e.g. the facilitator has to leave
or wants someone else to run tickets), and there is no way to share host
powers (adding and removing tickets, starting a battle, finalizing estimates,
Jira settings).

## Solution

TBD. Likely shape:
1. **Promote to host:** a new `transfer_host { targetPlayerId }` event,
   allowed only for the current host and only to a connected,
   non-spectator-or-any player in the same lobby (decide which). It reuses the
   existing demote/promote logic and the `session:host_changed` emit. The UI is
   a "Make host" action on a player's row in the lobby and team panels, with a
   confirmation.
2. **Co-hosts:** add `lobby.coHostIds: string[]` with `add_co_host` /
   `remove_co_host` (host only) and a new `session:co_hosts_changed` event.
   Then decide, per host-only action, whether co-hosts may do it. Suggested
   split: co-hosts can add and remove tickets, start a battle, finalize an
   estimate, and advance phases; only the host can transfer host, manage
   co-hosts, change Jira settings, or end the game.
3. **Centralize permission checks:** the server has about 38 inline
   `hostId ===` / `isHost` checks across `EstimationManager`, `SessionManager`,
   `gameState`, `websocket.ts`, and `websocket.handlers.ts`. Replace them with
   one helper, e.g. `canPerform(lobby, playerId, action)`, so co-host
   permissions live in one place. About 10 client components gate host UI on
   `isHost`/`hostId` and need the same helper on the client.
4. **Auto-promotion:** when the host leaves, prefer a co-host over "next
   player".
5. **Reconnects:** host and co-host status must survive reconnects and
   full-state sync (`system:full_state`, `redactLobbyForWire`).
6. **Security:** the role changes and the permission helper need tests that
   a non-host or a forged `playerId` cannot promote itself. The same-name
   join takeover (noted 2026-12-14) would also let someone take over a host or
   co-host slot, so fix or note that alongside this.
