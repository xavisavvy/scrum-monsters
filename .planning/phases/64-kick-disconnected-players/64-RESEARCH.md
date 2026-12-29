# Phase 64: Kick Disconnected Players - Research

**Researched:** 2026-12-29
**Domain:** Socket.IO session lifecycle, permissions, React/Zustand client (existing codebase, no new packages)
**Confidence:** HIGH (all findings read from source on `feat/64-remove-offline-players`; `git fetch` showed no commits on `origin/main` missing from the branch)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Who can remove
- **D-01:** **Host and co-hosts.** This follows Phase 55.1 D-16. Co-hosts get the "⋯" menu on offline players, with only Remove in it. Make host and co-host management stay host only.
- **D-02:** **A co-host can't remove the host or another co-host.** The host can remove an offline co-host. An offline host keeps the role until the 10 minutes are over, as today.

#### When
- **D-03:** **At once, after confirming.** Remove appears as soon as the player is offline, with no waiting time. A short question ("Remove Sam?") guards against a slip, because a page reload also shows someone as offline for a moment.
- **D-04:** **Not during the Battle fight.** Its screen gets no player menu. Offline players already don't hold up the vote there. On the Simple table it works at any time, voting included.

#### Coming back
- **D-05:** **A removed player can rejoin with the invite link or code, under the same name, and keeps their hero and team.** Votes, damage and any co-host role are gone.
- **D-06:** **The removed player sees a friendly note and a Rejoin button:** "You were offline, so the host removed you from the game." Rejoin takes them straight back in. It must not say that the lobby has ended, as a failed reconnect does today.

#### What the others see
- **D-07:** **Battle's lobby and discussion show who is offline, to everyone:** the name is dimmed with a small "Offline" label. The Simple table keeps its own dimming.
- **D-08:** **A short note for everyone when someone is removed:** "Sam was offline and has been removed." It disappears by itself.

#### Already fixed by the roadmap
- The player leaves the table and lists for everyone at once and no longer counts toward the vote.
- The server refuses a request for a connected player and from anyone without permission.
- If the player reconnects at the same moment, they are either removed or back in the game, never half of each.

### Claude's Discretion
- The menu item's wording and the confirmation text, in the style of the existing dialogs. On phones the button isn't red (Phase 66 D-22 keeps red for ending the game).
- Where the note with Rejoin appears, and how long hero and team are remembered after a removal (at most as long as the lobby lives).
- What the person who asked sees if the player came back first, for example "Sam is back online."
- Whether the note in D-06 says "the host" when a co-host did it. Naming the person isn't needed.

### Deferred Ideas (OUT OF SCOPE)
- Removing offline players during the Battle fight, from a "Players" entry in the battle menu (offered, not chosen)
- A co-host removing an offline host to pass the role on early (offered, not chosen)
</user_constraints>

<phase_requirements>
## Phase Requirements

From `.planning/ROADMAP.md` "Phase 64" success criteria (not in REQUIREMENTS.md).

| ID | Description | Research Support |
|----|-------------|------------------|
| SC1 | The player menu of an offline player offers a way to remove them, wherever that menu appears, in Battle and Simple | Q3 (permission helper), Q7 (five menu call sites and their gates) |
| SC2 | A removed player leaves the table and player list for everyone at once and no longer counts toward the vote | Q1 (`removePlayer` and every `session:player_left` listener) |
| SC3 | The server refuses the request for a connected player and from anyone without permission | Q3 (server checks, error replies, rate limit) |
| SC4 | A reconnect at the same moment leaves them either removed or back in, never half | Q2 (no `await` between check and mutation; all orderings) |
</phase_requirements>

## Summary

The server side is small. `SessionManager.removePlayer` (`server/domains/SessionManager.ts:557-624`) already does nearly everything: it splices the player out, deletes combat state and position, revokes reconnect tokens, emits `session:player_left` (which all domain listeners handle), cleans co-host and offline lists and rebuilds teams. The one leftover is the `disconnectedPlayers` entry. A new `removeOfflinePlayer(lobbyId, actorId, targetId)` method that checks, records a small "removed" memory and calls `removePlayer` is all the domain needs. The race (SC4) is solved by construction: the whole reconnect path and the whole removal path are synchronous. [VERIFIED: source]

Most of the work and risk is on the client. Today a failed reconnect shows two toasts (one from `useWebSocket.tsx`, one from `GamePage.tsx`) and navigates to `/play`. Worse, once the removed player's session is cleared and the page stays put, GamePage's auto-join effect would silently re-join them with their saved name, which breaks D-06. A new `removed` reconnect result, a store flag that the auto-join effect checks first, and a Rejoin panel solve this. Co-host access also needs work: two Simple components gate the menu with `manage_co_hosts` outside `PlayerActionsMenu`. Battle discussion lists only players who voted, so an offline non-voter has no row at all (open question 1).

**Primary recommendation:** Add one `remove_player` event, one `SessionManager.removeOfflinePlayer` method with a per-lobby removed-player memory, a `'removed'` value in `ReconnectResult`, and a target-aware `canRemovePlayer` helper in `shared/permissions.ts` used by both server and client.

## Project Constraints (from CLAUDE.md)

- Never write the app's retired name in code, config or `.planning/`; `npm run lint:names` fails on it.
- New socket events: interface in `shared/gameEvents.ts`, handler on the server (CLAUDE.md names `server/socketHandlers.ts`; the session events this phase touches are registered in `server/websocket.ts` with bodies in `server/websocket.*Handlers.ts`, so follow those), emit/listen in the client. [VERIFIED: source]
- State changes broadcast as fine-grained domain events through `eventBus.emit(...)`; `ClientEventEmitter` adds seq and timestamp. No full-lobby update event.
- Tests are Vitest, located next to source; E2E is Playwright. Aliases `@` and `@shared`.
- Conventional Commits. PR title scopes are limited to auth/game/ui/api/db/infra/deps/ci (use `game`).
- Push to `main` auto-deploys; merging is the user's call.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Permission, offline and phase checks | API / Backend (`SessionManager`) | Shared (`shared/permissions.ts`), client for display only | Client checks only hide UI |
| Removal and vote recount | API / Backend | none | Existing event-bus listeners |
| Removed-player memory (D-05) | API / Backend, in memory | none | Never on the `Lobby` object, which goes over the wire |
| "You were removed" detection (D-06) | API / Backend (reconnect result) | Browser (store flag, panel) | Only the token holder may learn it |
| Menu, confirm, Offline label, toast | Browser / Client | none | Presentation |

No database, CDN or SSR work.

## Standard Stack

No new libraries. Reuse Socket.IO, Zod (`shared/socket-schemas.ts`), Zustand, Radix dropdown/alert dialog (via `@/components/ui`), `sonner`. **Package Legitimacy Audit:** not applicable, nothing is installed.

## Q1. Server removal path

### What `removePlayer` does, in order [VERIFIED: `SessionManager.ts:557-624`]
1. Returns null if `playerToLobby` has no entry or the player is not in the lobby.
2. Splices `lobby.players`; deletes `playerCombatStates[id]`, `playerPositions[id]`, `playerToLobby`, `playerActivity`; revokes all reconnect tokens.
3. Emits `session:player_left {lobbyId, playerId}` (synchronous listeners).
4. If the lobby is empty: destroys it, emits `session:lobby_destroyed`.
5. `dropFromCoHosts` (emits `session:co_hosts_changed`), `dropFromOffline` (**silent**, no `player_connection_changed`).
6. Host hand-off if the removed player was host (unreachable here, the host cannot be removed).
7. `updateTeamAssignments`.

### Listeners on `session:player_left` [VERIFIED: source]

| Listener | Where | Effect for a removed offline player |
|----------|-------|--------------------------------------|
| Estimation | `server/domains/index.ts:338-341`, `EstimationManager.ts:1053-1057` | Deletes `disconnectedAt`, rechecks discussion at once and round completion on a microtask |
| Combat | `CombatManager.ts:274, 444-480` | Cancels revivals, clears down timer, threat and combat entry |
| Effects | `combatEffects.ts:343-346` | Clears buffs/shields |
| Lobby spell log | `LobbySpellLog.ts:36` | Drops their entries |
| Throwing | `ThrowManager.ts:86-88` | Drops per-player state |
| Wire bridge | `server/events/ClientEventEmitter.ts:152-156` | Sends `session:player_left {playerId}` |

No listener in metrics: lobby and player gauges are recomputed every 5 s (`websocket.ts:244-258`). `StatsTracker`, `ItemManager`, `AbilityManager`, progression and class mastery do not listen; their per-player entries stay until the lobby is destroyed, the same as after `leave_lobby`. No new metric is needed.

### Left behind or done twice
- **Left behind:** `disconnectedPlayers[id]` (`removePlayer` never deletes it). Consequences until the sweeper runs (30 s interval, `websocket.ts:217-226`, acts only after `graceExpiresAt`): `isPlayerDisconnected(id)` stays true and the sweeper later calls `removePlayer` again (returns null) and deletes the entry. Nothing is emitted twice. **Fix:** delete the entry inside `removePlayer`. This also closes the same leftover in `reapIdleLobbies`. Deleting from a Map while iterating it in the sweeper is safe.
- **Legacy `gameState.playerToLobby`** keeps the removed id (filled by `syncPlayerToLobby`; `removePlayer` does not touch it). The id is never reused and permission checks find no such player, so it is inert. Same as `leave_lobby` today.
- **Client `offlinePlayerIds` and `coHostIds`:** co-hosts get an event; offline does not. The client's `session:player_left` handler (`client/src/lib/socket/eventHandlers.ts:88-98`) should also filter `offlinePlayerIds`.

### Phases and modes
- Server gate (D-04): `isSimpleMode(lobby) || lobby.gamePhase === 'lobby' || lobby.gamePhase === 'discussion'`. Use `isSimpleMode` from `shared/gameMode` (never `lobby.boss`). In Simple, `gamePhase 'battle'` means "round in progress" (comment on `Lobby.gameMode`, `shared/gameEvents.ts`), so the mode test must come first. An allow-list also refuses `next_level`/`victory`/`game_over` in Battle, which have no menu. Put it in `shared/` so the client hides the item with the same rule.
- `lobby`: nothing to recount (player leaves ready counts and teams).
- Simple voting: recheck runs; with auto-reveal the 3 s countdown can start; without it nothing reveals. A removed player's seat is free (`assignSeat` derives from `lobby.players`).
- Discussion (both modes): agreement recomputed; removing the only dissenter can make teams agree and, with `autoAdvance`, start the advance countdown. That is correct per SC2; test it.
- Removed player's vote disappears from the ticket result because results are computed from `lobby.players` (D-05 "votes gone").

## Q2. The race (SC4)

- `attemptPlayerReconnect` (`SessionManager.ts:1270-1420`) is synchronous. `handleReconnectWithToken` (`websocket.handlers.ts:~260`) is declared `async`, but it calls it first and sets `socket.data` and joins the room with no `await`; the only awaits are fire-and-forget XP loads afterwards. [VERIFIED]
- `join_lobby` (`websocket.ts`, `on('join_lobby', ...)`) is synchronous. The central `on()` gateway is synchronous. The only middleware is `io.engine.use(sessionMiddleware)`, which runs at handshake and touches no lobby state. No `io.use`, no socket adapter. [VERIFIED: grep]
- Estimation rechecks are microtasks and run after the removal returns.

**Conclusion:** Node runs one handler to completion, so no half state is possible. The only rule is: keep `removeOfflinePlayer` synchronous (check and remove in one call, no `await`, no deferral).

| Order | Outcome | What to build |
|-------|---------|---------------|
| Removal, then reconnect | Token revoked, lobby exists, so today `invalid_token` | Return `'removed'` |
| Reconnect, then removal | `disconnectedPlayers` entry gone; removal refused | Refuse with `TARGET_ONLINE`, "Sam is back online." |
| Half-open socket (server still thinks connected) | Player is not offline; no menu item; server refuses | Nothing new |
| Client reconnects on a new socket before the server notices the old one died | Success via the "never disconnected" branch; the later old `disconnect` is ignored by the `liveElsewhere` check (`websocket.handlers.ts` `handleDisconnect`) | Nothing new |
| Old socket noticed dead first, then removal, then reconnect | Removed; client gets `'removed'` | Covered by row 1 |
| Second tab, same token | Both sockets bind to one player; offline only when both are gone. A tab holding a superseded token still has a valid signature and the same `playerId`, so it also gets `'removed'` | Nothing new |

- Test "offline" with `this.disconnectedPlayers.has(targetId)`, **not** `isPlayerDisconnected()`, which returns false for an expired-but-unswept entry (`SessionManager.ts:744-748`). This matches `transferHost` and `addCoHost`.
- A removed player with no live socket needs no eviction: a player is marked offline only when no socket in the room carries their id. If a removed id's socket ever did disconnect later, `handlePlayerDisconnect` returns null and the fallback `removePlayer` is a harmless no-op.
- Pre-existing and out of scope (LOW): a socket that joins a second lobby without `leave_lobby` overwrites `socket.data`, leaving the first record "connected" with no socket. It would not be removable.

## Q3. Permissions (D-01, D-02)

`canPerform(lobby, playerId, action)` (`shared/permissions.ts`) is actor-only; `HOST_ONLY_ACTIONS` lists exceptions. Add the action and a target-aware helper beside it, keeping one source of truth:

```typescript
export type HostAction = /* existing */ | 'remove_offline_player'; // host + co-hosts

/** D-01/D-02: who may remove whom. Offline and phase are checked separately. */
export function canRemovePlayer(
  lobby: { hostId: string; coHostIds?: readonly string[] } | null | undefined,
  actorId: string | null | undefined,
  targetId: string,
): boolean {
  if (!canPerform(lobby, actorId, 'remove_offline_player')) return false;
  if (!lobby || targetId === actorId || targetId === lobby.hostId) return false;
  return lobby.hostId === actorId || !isCoHost(lobby, targetId);
}
```

Server method order (inside `SessionManager`, using `requireActorLobby` / `requireTarget`, lines ~940-955): actor in lobby, permission (`PlayerNotHostError`), phase (`SessionError`), target exists (`PlayerNotFoundError`), target offline (`SessionError('TARGET_ONLINE')`), record memory, `removePlayer`.

Handler: add `handleRemovePlayer` in `server/websocket.hostHandlers.ts`. The shared `run()` maps every non-`PlayerNotHostError`/`PlayerNotFoundError` error to one generic copy (lines 36-68), so add a branch that passes the "is back online" message for `TARGET_ONLINE` (the handler has the lobby through `getLobby` for the name). Also add `remove_player` to `HostEvent`, `HostHandlerDeps`, `ClientToServerEvents`, `ClientEventSchemas` with the existing strict `TargetPlayerPayloadSchema`, `on('remove_player', ...)` in `websocket.ts`, and `WS_RATE_LIMITS` with `{ capacity: 10, refillPerSec: 1 }` (a host may remove several in a row). Rate limits are skipped under `NODE_ENV=test`. Reasons `not_host`, `not_found`, `rejected` already exist in `GAME_ERROR_REASONS`. The existing schema test loops over event names (`websocket.hostHandlers.test.ts:113-119`); extend it. The co-host copy "Only the host can do that" should be checked for the co-host-removing-co-host refusal.

## Q4. Rejoin memory (D-05)

### What `joinLobby` restores today [VERIFIED: `SessionManager.ts:250-440`]
Only for a same-name record that is still in the lobby, past its grace period and not host/co-host: `avatarClass` (only when not `'warrior'`), `team`, `seatIndex` (if same team and free), and `hasSelectedAvatar = preservedAvatar !== undefined`. Everything else is fresh: new `playerId`, HP 100, random position, no votes. A connected or in-grace same name gives the joiner "Name (2)" (55.1 D-19). Account identity is not part of the record: `socket.data.userId` comes from the HTTP session and XP/mastery reload from storage on every join. Throw opt-out is re-sent by the client on `lobby_sync`.

### Recommended memory
In `SessionManager`, not on `Lobby`:

```typescript
interface RemovedPlayer {
  name: string; avatar: AvatarClass; team: TeamType; seatIndex?: number;
  hasSelectedAvatar: boolean; userId?: number; claimed: boolean;
}
private removedPlayers = new Map<string /*lobbyId*/, Map<string /*old playerId*/, RemovedPlayer>>();
```

- **Write** only in `removeOfflinePlayer`. `leave_lobby`, the grace sweep and the stale same-name path write nothing.
- **Store no role**: no `isHost`, no co-host flag, no vote, no stats (55.1 D-19).
- **Bound:** 50 entries per lobby, oldest dropped. **Cleanup:** delete the lobby's map wherever `this.lobbies.delete(lobbyId)` happens (`removePlayer` destroy path and `reapIdleLobbies`), so a recreated recurring room starts clean.
- **Restore** in `joinLobby`: newest unclaimed record whose `name` equals the requested `playerName`. Use avatar, team, seat and `hasSelectedAvatar` (store the flag, so a warrior also skips avatar selection). Mark `claimed` (restore once) but **keep the entry** so the old token still answers `'removed'`. An existing stale record takes precedence.
- **Identity:** the name (D-05 asks for "under the same name" via link or code, possibly from another device). The Rejoin button sends the display name from the client's token, so "Sam (2)" comes back as "Sam (2)". Match on the requested name, so a taken name still restores and becomes "Name (2)".
- **Account guard:** if the record has a `userId` and the joiner has a different one, do not restore. `joinLobby` needs `userId` passed in from `socket.data.userId` (new optional argument).
- **Abuse:** someone who already has the code and types the name gets only a hero and a team, both of which they could choose anyway. No role, vote or XP. The only harm is that the real player then gets defaults. This is no weaker than today's stale-rejoin rule. Accept.

## Q5. The removed player's client (D-06)

### Current flow [VERIFIED]
- Storage: `localStorage` keys `scrum-monsters-reconnect-token`, `-lobby-snapshot`, `-last-lobby` (`lib/utils/sessionStorage.ts`), shared by all tabs.
- Reload on `/game/:id`: `lastLobbySnapshot` is hydrated at module load (`useWebSocket.tsx:~100`); GamePage renders from the snapshot (`GamePage.tsx:179-192`); on `connect`, `shouldAutoReconnect` emits `reconnect_with_token`.
- Live tab, dropped socket: `disconnect` leads to `attemptReconnection` (12 attempts, backoff to 30 s), a new socket, then the same `connect` path.
- Failure: **two** handlers fire on `reconnect_response`. `useWebSocket.tsx` shows `toast.warning('Lobby session ended')`, clears the session, sets `status: 'failed'`. `GamePage.tsx` shows `toast.error('Your previous session expired.')`, clears and navigates to `/play`.

### Server: telling the client
`validateReconnectToken` fails for a revoked token; `attemptPlayerReconnect` already decodes the signed payload to answer `lobby_closed` (`SessionManager.ts:~1275`). Extend that branch:

```typescript
if (signed && this.lobbies.has(signed.lobbyId) &&
    this.removedPlayers.get(signed.lobbyId)?.has(signed.playerId)) {
  return { result: 'removed', message: 'Removed while offline' };
}
```

Only someone holding a server-signed token for that exact player id can learn this. Remember it for the lobby's life; store no token. Add `'removed'` to `ReconnectResult` (`shared/gameEvents.ts:321`). A server restart loses all lobbies anyway.

### Client design
1. `useWebSocket` `reconnect_response`: on `'removed'`, read `lobbyId` and `playerName` with `decodeReconnectToken(token)` **before** `clearSession()`; set store field `removal: {lobbyId, playerName}`; set `lastLobbySnapshot: null`; keep connection status `'connected'` (the `'failed'` status makes `ConnectionIndicator` show "Offline"); no toast.
2. `GamePage` `onReconnectResponse`: return early for `'removed'` (no toast, no navigate).
3. **GamePage auto-join effect must bail while `removal` matches the URL**, and `removal` must be in its deps. `setIsAttemptingJoin(false)` re-runs it, and with the session cleared it would emit `join_lobby` with the saved name.
4. Render the panel (note plus Rejoin) before every other branch of `renderGamePhase`, and also suppress `TutorialOverlay`, `BossIntroCard`, `YoutubeAudioPlayer`. Call `useGameState.getState().clearAll()` so no stale lobby, sounds or screens remain.
5. Rejoin: `emit('join_lobby', {lobbyId, playerName})`; no schema change. Clear `removal` when `lobby_sync` arrives. The normal join path (`lobby_joined`, `lobby_sync`, `system:full_state`) takes them straight to the current phase. Disable the button while the socket is down or a join is pending.
6. If the lobby is gone by the click, the existing `'Lobby not found'` `game_error` branch navigates to `/play`; clear `removal` there. Offer a way back to the menu in the panel too, and clear `removal` when leaving the page.

### Opening the invite link again
- Same browser, session already cleared (after seeing the note): GamePage auto-joins with the saved name, or sends a nameless visitor to `/play?join=CODE`. The server restores hero and team by name. No note, which is right: opening the link is a rejoin.
- Same browser, never reconnected since removal: the coherent snapshot leads to `reconnect_with_token`, `'removed'`, the note and Rejoin. `CODE` comparison must be upper-cased (`lobbyId.toUpperCase()`).
- Menu page (`/play`): no auto reconnect there (`shouldAutoReconnect`); a join by code restores by name.
- A second lobby's page: `reconnectToLobby` refuses a mismatched token and clears it.

The store lives in memory, so reloading while the panel is up loses it and the page auto-joins. That is acceptable (a reload is a deliberate return).

## Q6. The notes to others (D-08)

- Nothing is shown on `session:player_left` today; the only client listener is the state handler (`eventHandlers.ts:88`). `Lobby.tsx` listens to legacy `player_joined` for a drop animation only. So there is no duplicate. [VERIFIED: grep]
- Extend the existing event, not a second one: `removePlayer(playerId, removed?: { playerName: string })` puts `removed`/`playerName` on the bus payload (`server/events/eventTypes.ts:84-87`), the bridge copies it, and `shared/gameEvents.ts:531` types it as optional. `leave_lobby` and the sweep omit it, so no note there. One event keeps sequence numbers, buffering and `_BRIDGE_COVERAGE` unchanged.
- Show the toast from a `GamePage` listener on `session:player_left` (like `onSettingsUpdated`), only when the flag is set, with a fixed id `player-removed-${playerId}` so a replay replaces rather than stacks. Remove only that handler reference in cleanup (`socket.off(event, handler)`); a bare `off` would strip the state handler.
- Replay: `replayDispatch` calls all socket listeners (`eventHandlers.ts:969-972`), so missed events replay through both.
- A client that is offline at the time gets the state from `system:full_state` and no note. Correct.
- The person who removed also sees the note ("for everyone").

## Q7. Client offline state and the menu (D-07, D-01)

- Flow: `lobby.offlinePlayerIds` arrives in lobby snapshots and is patched by `session:player_connection_changed` (`eventHandlers.ts:123-129`). It is ordinary store state, so it is available in every Battle screen. [VERIFIED]

### Player lists

| Place | File:line | Who is listed | Offline label needed | Menu |
|-------|-----------|---------------|----------------------|------|
| Battle lobby, desktop team chips | `Lobby.tsx:1290-1316` | all, by team | yes | yes (1314) |
| Battle lobby, phone party tab | `Lobby.tsx:1970-1997` | all, by team | yes | yes (1995) |
| Lobby scene sprites (desktop and phone tavern) | `Lobby.tsx:~1668` | all | D-07 says "name"; UI-SPEC decides | no |
| Discussion, desktop | `Discussion.tsx:142-166`, `185-209` | **only players with a vote**, developers and QA | yes | yes (165, 208) |
| Discussion, phone | `PhoneDiscussion.tsx:94-103` | **only players with a vote** | yes | yes (102) |
| Simple table seats | `TableSeat.tsx:161-190` | seated | already dims | yes |
| Simple spectator bench | `SpectatorBench.tsx` | spectators | already dims | yes |

`withVotes` (`lib/hooks/useDiscussion.ts:34-41`) is why non-voters and spectators are absent from Discussion (open question 1). `EveryoneList`/`HeroLine` belong to the fight and are out of scope.

Phone rows: the lobby row is `flex` with `min-w-0` name; add the label as `shrink-0` text, not colour or opacity alone. Dim the name, not the whole row, so the "⋯" button keeps contrast.

### Gates to change
- `PlayerActionsMenu.tsx:36-48` returns null unless `manage_co_hosts`. New rule: `canManage || canRemove`, where `canRemove = targetOffline && phaseAllowsRemoval && canRemovePlayer(...)`. Co-host sees only Remove (D-01). Host keeps the existing items.
- `SimpleTable.tsx:46` computes `canManage` and passes it to `TableSeat` (`canManage &&` at lines 161, 185) and `SpectatorBench` (line 46 of that file). Replace those outer gates with a shared per-player `useHasPlayerActions(playerId)` or simply always render `PlayerActionsMenu` and let it return null (the wrapper spans then need no width: the `seat-actions` span is zero-size when empty, but e2e layout checks query `[data-testid="seat-actions"] button`, so that stays valid).
- **Dialog lifetime:** the confirm lives inside the menu component. If the target comes back online while a co-host has the dialog open and the component returns null, the dialog vanishes without a word and would reappear if they drop again (state survives). Keep rendering while `confirm !== null`, or close it in an effect and toast "Sam is back online."
- Keep the `stop` propagation wrapper (lobby chips change team on click).
- Confirm button variant: `isMobile ? 'secondary' : 'accent'`, as for Remove co-host.
- Removing also unmounts the row holding the trigger, so `onCloseAutoFocus` targets a gone element; focus falls to body. UI-SPEC may name a target.
- `lobbyPermissions.static.test.ts` asserts `Lobby.tsx` has no `isHost` checks and no menu nested in a button; keep both true.

## Architecture Patterns

```
Menu "Remove" -> confirm -> emit remove_player {targetPlayerId}
  -> on() gateway (rate limit, zod) -> handleRemovePlayer (actor = socket.data.playerId)
    -> SessionManager.removeOfflinePlayer
         refuse: not allowed | fight | unknown | online -> game_error to requester
         else: remember -> removePlayer(id, {playerName})
                 -> session:player_left -> vote/discussion recheck, combat, throws...
                 -> wire: player_left {removed} -> state update + toast (all clients)
Removed client returns -> reconnect_with_token -> 'removed' -> panel -> Rejoin
  -> join_lobby {lobbyId, name} -> restore hero/team -> normal join events
```

Suggested plan slices: (1) shared permissions and phase rule, server method, memory, handler, tests; (2) client menu and Offline labels; (3) reconnect result, Rejoin panel, removal toast; (4) integration and e2e.

**Anti-patterns:** trusting an actor id from the payload; storing the memory on `Lobby`; calling `removePlayer` from the handler without going through the checked method; optimistic client removal (the menu is documented "No optimistic UI"); checking `player.isHost` instead of `lobby.hostId`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead |
|---------|-------------|-------------|
| Cleanup across domains | Per-domain removal calls | `removePlayer` and `session:player_left` |
| Permission checks | `isHost` tests in components | `canPerform` / new `canRemovePlayer` |
| Payload validation | Manual checks | `TargetPlayerPayloadSchema` |
| Token parsing on client | New base64 parsing | `decodeReconnectToken` |
| Confirm dialog, menu | New components | `PlayerActionsMenu` |

## Common Pitfalls

1. **Silent auto-rejoin after removal** (`GamePage.tsx:171-230`). The panel flag must gate the effect. Test that no `join_lobby` is emitted on `'removed'`.
2. **Two or three messages.** Both `reconnect_response` handlers must treat `'removed'` separately.
3. **Clearing the session before reading the token** loses the name and lobby id for Rejoin.
4. **Using `isPlayerDisconnected`** as the offline test.
5. **Outer `canManage` gates** in the Simple components hide the menu from co-hosts even after the menu is fixed.
6. **Confirm dialog unmounting** when the target reconnects.
7. **Forgetting the `disconnectedPlayers` delete.**
8. **Recording memory for every removal** would give the note to players who left or timed out. Only the manual path records.
9. **Discussion rows:** a test that seeds only voters will miss that offline non-voters have no row.
10. **Harness singletons:** `server/test/estimationHarness.ts` initialises the emitter once per worker; import it first.

## Security Domain

| ASVS | Applies | Control |
|------|---------|---------|
| V2 Authentication | no change | guest token model unchanged |
| V3 Session Management | yes | tokens revoked on removal; `'removed'` only for a valid signature |
| V4 Access Control | **yes** | `canRemovePlayer` server-side; actor from `socket.data` only; lobby from `socket.data.lobbyId`; target looked up only inside that lobby |
| V5 Input Validation | yes | strict zod schema, `targetPlayerId` 1-64 chars |
| V6 Cryptography | no change | existing HMAC |

| Threat | STRIDE | Mitigation |
|--------|--------|------------|
| Ordinary player emits `remove_player` | Elevation | `PlayerNotHostError` |
| Co-host targets host or co-host | Elevation | target rule (D-02) |
| Cross-lobby target id (IDOR) | Tampering | `requireTarget(lobby, id)` |
| Removing a connected player | Tampering | offline check |
| Forged token probing for removal | Info disclosure | signature check first |
| Name squatting to claim hero/team | Spoofing | one-time restore, no role or vote, `userId` guard; residual accepted |
| Memory growth | DoS | cap per lobby, cleared with lobby; lobbies capped at `MAX_LOBBIES` |
| Player names in toasts | XSS | React escaping; never `dangerouslySetInnerHTML` |

Banning is out of scope: a removed player can rejoin by design (D-05).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (happy-dom; server socket tests use `// @vitest-environment node`), Playwright |
| Config | `vitest.config.ts`, `playwright.config.ts` |
| Quick run | `npx cross-env NODE_ENV=test vitest run <files>` |
| Full suite | `npm test`, plus `npm run check`, `npm run lint`, `npm run lint:names` |
| E2E | `npx playwright test e2e/simple-table.spec.ts --project=chromium` (starts `npm run dev` if nothing is on :5000) |

Commands come from `package.json`; I did not run the suite in this research.

### Nearest existing tests and harnesses
| Part | Files |
|------|-------|
| Domain | `server/domains/SessionManager.test.ts`, `.coHosts.test.ts`, `.joinTakeover.test.ts`, `.seats.test.ts` |
| Handler/permissions | `server/websocket.hostHandlers.test.ts` (with `server/test/makeMockSocket.ts`), `server/coHostPermissions.test.ts` |
| Real sockets | `server/websocket.sameNameJoin.test.ts` (in-process server; `createLobby`, `join`, `waitForDisconnect` helpers), `server/websocket.rejoinEffects.test.ts` |
| Vote recount | `server/test/estimationHarness.ts`, `server/test/simpleModeFlow.test.ts`, `server/domains/EstimationManager.test.ts` |
| Client | `PlayerActionsMenu.test.tsx`, `Discussion.test.tsx`, `phone/PhoneDiscussion.test.tsx`, `phone/PhoneLobby.test.tsx`, `simple/table/SimpleTable.test.tsx`, `pages/GamePage.roles.test.tsx` (fake socket), `GamePage.invite.test.tsx`, `lib/stores/useWebSocket.reconnect.test.ts`, `lib/socket/eventHandlers.test.ts`, `lobbyPermissions.static.test.ts` |
| E2E | `e2e/simple-table.spec.ts` with `e2e/helpers/simple-table.ts` (socket bots with `disconnect()`, ideal for making a player offline); `e2e/helpers/a11y-fixture.ts` |

### Requirements to tests
| Req | Behavior | Type | File (new unless noted) |
|-----|----------|------|--------------------------|
| SC1 | Menu shows Remove for offline, host and co-host; co-host sees only Remove; hidden in Battle fight | component | extend `PlayerActionsMenu.test.tsx`, `SimpleTable.test.tsx` |
| SC1/D-07 | Offline label in lobby and discussion | component | extend `Discussion.test.tsx`, `PhoneDiscussion.test.tsx`, `PhoneLobby.test.tsx` |
| SC2 | Gone from lists; Simple round completes or countdown starts; discussion re-agrees | integration | `server/websocket.removePlayer.test.ts` |
| SC3 | Refuses connected target, ordinary player, co-host against host/co-host, self, Battle fight, other lobby | unit | `server/domains/SessionManager.removeOffline.test.ts`, extend `websocket.hostHandlers.test.ts` |
| SC4 | Both orders, superseded token, gives `'removed'` or success plus refusal | integration (real sockets) | `server/websocket.removePlayer.test.ts` |
| D-05 | Hero, team, seat restored once; no role or vote; cleared with lobby; not recorded on leave or expiry | unit | `SessionManager.removeOffline.test.ts` |
| D-06 | `'removed'` shows one panel, no toast, no auto `join_lobby`; Rejoin emits it | component | `pages/GamePage.removed.test.tsx`, extend `useWebSocket.reconnect.test.ts` |
| D-08 | One toast, only with the removal flag | component | same GamePage test |
| End to end | Host removes a disconnected bot; removed page sees note and rejoins | e2e | `e2e/simple-table.spec.ts` or a new spec |

For the e2e removed-page case, `context.setOffline(true)` may not close an open WebSocket (ASSUMED); closing the page or navigating it to `about:blank` and back to `/game/:id` in the same context is deterministic and keeps `localStorage`.

### Sampling
- Per task: quick run on touched files and `npm run check`.
- Per wave: `npm test`, `npm run lint`, `npm run lint:names`.
- Phase gate: full suite plus the chosen e2e specs; then a visual walkthrough UAT (user preference).

### Wave 0 Gaps
The four new test files above. No framework or config changes.

## Runtime State Inventory / Environment Availability

Not a rename or migration. No new external dependencies; the memory is in-process and there is no schema change. Both sections skipped.

## Assumptions Log

| # | Claim | Risk if wrong |
|---|-------|---------------|
| A1 | `context.setOffline` may leave an open WebSocket alive in Playwright | Flaky e2e; use page close instead |
| A2 | A cap of 50 remembered removals per lobby is generous enough | A very old removal loses hero/team and shows the generic expiry message |

## Open Questions (RESOLVED)

1. **Offline players with no vote (and offline spectators) have no row in Battle discussion, so no label and no menu.**
   - Recommendation: under each team in both discussion panels, list offline players without a vote as dimmed rows with "Offline", a dash for the value and the menu. Do not add spectators (they are never listed there; they can be removed in the lobby). Confirm against 64-UI-SPEC.
   - **RESOLVED:** yes, dimmed rows on desktop and phone as the UI-SPEC says; totals unchanged (64-03).
2. **Should the Lobby scene sprites also look offline?** Recommendation: no; D-07 is about names in the lists.
   - **RESOLVED:** no, the sprites stay as they are.
3. **Name-only restore versus sending the old token with `join_lobby`.** Recommendation: name plus `userId` guard; no schema change.
   - **RESOLVED:** name plus account guard; `join_lobby` is unchanged (64-01).
4. **Does a removed player's past damage stay in the end-of-game Battle Report?** `StatsTracker` keeps their entry, as for anyone who leaves. I did not check how the report renders an unknown id. Recommendation: verify in one task; keep behaviour unless a nameless row appears.
   - **RESOLVED:** no change needed. `BattleReport` and `SimpleReport` show only the viewer's own summary, so no nameless row can appear.
5. **Host item for an offline player: keep the disabled "Make host"/"Make co-host"?** The server also allows removing an offline co-host's role, though the menu disables it. Recommendation: for offline targets show only "Offline" and Remove (plus nothing else); that matches the user's screenshot complaint. UI-SPEC decides.
   - **RESOLVED:** the host keeps the disabled role items, as the UI-SPEC says (64-03).
6. **D-06 wording when a co-host removed them.** Recommendation: keep the locked sentence "the host removed you" for both.
   - **RESOLVED:** yes, the same sentence for both (64-04).

## Sources

Primary (HIGH): repository source cited inline; `64-CONTEXT.md`, `ROADMAP.md` Phase 64, `STATE.md`, `CLAUDE.md`. No web research (not needed).

**Valid until:** while the cited files are unchanged (re-check line numbers after any merge into `main`).
