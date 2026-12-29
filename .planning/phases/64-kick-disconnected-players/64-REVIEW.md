---
phase: 64-kick-disconnected-players
reviewed: 2026-12-29T19:15:00Z
depth: standard
files_reviewed: 28
files_reviewed_list:
  - client/src/components/game/Discussion.tsx
  - client/src/components/game/Lobby.tsx
  - client/src/components/game/LobbyJoin.tsx
  - client/src/components/game/OfflineLabel.tsx
  - client/src/components/game/PlayerActionsMenu.tsx
  - client/src/components/game/RemovedScreen.tsx
  - client/src/components/game/RoomJoin.tsx
  - client/src/components/game/phone/PhoneDiscussion.tsx
  - client/src/components/game/phone/phone-discussion.css
  - client/src/components/game/simple/table/SimpleTable.tsx
  - client/src/components/game/simple/table/SpectatorBench.tsx
  - client/src/components/game/simple/table/TableSeat.tsx
  - client/src/lib/hooks/useDiscussion.ts
  - client/src/lib/socket/eventHandlers.ts
  - client/src/lib/stores/useWebSocket.tsx
  - client/src/lib/utils/rejoinNameStorage.ts
  - client/src/lib/utils/sessionStorage.ts
  - client/src/pages/GamePage.tsx
  - server/domains/SessionManager.ts
  - server/domains/index.ts
  - server/events/ClientEventEmitter.ts
  - server/events/eventTypes.ts
  - server/websocket.hostHandlers.ts
  - server/websocket.ts
  - shared/gameEvents.ts
  - shared/permissions.ts
  - shared/playerNames.ts
  - shared/socket-schemas.ts
findings:
  critical: 1
  warning: 3
  info: 0
  total: 4
status: issues_found
---

# Phase 64: Code Review Report

**Depth:** standard, with cross-file tracing of the reconnect and rejoin paths
**Range:** `101d17e8..6f2f0a97` (`server shared client`, test files not reviewed for findings)
**Status:** issues_found

## Summary

The permission rules hold: the actor comes from `socket.data`, the server re-checks role, target, phase and offline state, and the removal is synchronous, so a reconnect cannot land half way through. One state leaves an offline player who can never be removed. The other three findings are client edge cases.

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: A player who reconnects just after the grace period becomes a ghost that cannot be removed

**File:** `server/domains/SessionManager.ts:1447-1453` (with `:703-706`)

**Issue:** When the token arrives after `graceExpiresAt` but before the 30 s sweep, this branch deletes the `disconnectedPlayers` entry and leaves the player in `lobby.players` and `lobby.offlinePlayerIds`. The sweep only walks `disconnectedPlayers`, so nothing ever removes them. The clients still show "Offline" and offer "Remove from game", but `removeOfflinePlayer` tests only `disconnectedPlayers` and answers "Sam is back online." The client that reconnected has cleared its session, so Sam comes back as "Sam (2)" next to the ghost. The ghost lasts until the whole lobby is reaped.

Scenario: Sam's laptop sleeps and wakes 10:10 after the disconnect.

Confirmed with a script against `SessionManager`: reconnect returns `grace_expired`, after the sweep the lobby still holds `['Host','Sam']` with Sam offline, and `removeOfflinePlayer` throws `TARGET_ONLINE`.

The branch predates this phase, and the window is narrow (up to 30 s), but the result is permanent and the new Remove action cannot clear it. If the ghost is the host, deleting the entry also loses `wasHost`, so no host transfer ever happens.

**Fix:** Do not delete the entry here. Leave it for the sweep, which already does the host transfer and the removal:

```ts
if (disconnectedPlayer.graceExpiresAt < Date.now()) {
  this.reconnectTokens.delete(tokenString);
  return { result: 'grace_expired', message: 'Reconnection grace period expired' };
}
```

Add a test: expired reconnect, then sweep, leaves no player behind.

## Warnings

### WR-01: A removed player's second tab gets the old "session ended" messages or is left on a dead game

**File:** `client/src/lib/stores/useWebSocket.tsx:304-326`, `:637-643`; `client/src/pages/GamePage.tsx:193-201`

**Issue:** Both the reconnect and the `removed` handler read the token from `localStorage`, which all tabs share. The first tab to get `removed` clears it. Scenario: two tabs on the same game, the laptop sleeps, the host removes the player, the laptop wakes.

- If the second tab has already sent its token, its `removed` response finds no stored token, `decoded` is null, and it falls through to "Lobby session ended" plus GamePage's "Your previous session expired." and goes to `/play`. D-06 forbids both.
- If it has not sent yet, `reconnectToLobby` returns false. `boundLobbyId` is null, the stale lobby is still in the game store, so GamePage returns at `currentLobbyId === code`. The tab shows a game it is not in, and its actions are ignored.

**Fix:** Fall back to what the tab holds in memory. In `reconnectToLobby`, use `getStoredReconnectToken() ?? lastLobbySnapshot?.reconnectToken` (only when the snapshot is for `expectedLobbyId`). In the `removed` branch, fall back to `lastLobbySnapshot.lobby.id` and `.player.name` when there is no stored token. Note that the `lobby_sync` snapshot is the in-memory copy that survives the other tab's `clearSession()`.

### WR-02: "Back to menu" during a pending Rejoin still joins, leaving an online player who is not there

**File:** `client/src/components/game/RemovedScreen.tsx:53-61`, `:84-90`

**Issue:** Scenario: on a slow connection the player presses Rejoin, then "Back to menu" while it reads "Rejoining..." (the spec keeps that button usable). `join_lobby` has already been sent. The server adds the player, `lobby_sync` stores the session, and no page navigates, because nothing on `/play` listens. The player sits on the menu while the lobby shows them online. They cannot be removed (they are online), and as a voter with no vote they hold up the round until that tab closes. Their removal record is also used up.

**Fix:** Cancel the join when leaving while it is pending. Socket.IO keeps the order, so the leave runs after the join:

```tsx
onClick={() => {
  if (pending) emit('leave_lobby');
  navigate('/play');
}}
```

Check that the late `lobby_sync` does not then restore a dead session, for example by ignoring it after a cancel or clearing the session.

### WR-03: The remove dialog turns into "Remove X as co-host?" while it closes

**File:** `client/src/components/game/PlayerActionsMenu.tsx:172-188`, `:273`

**Issue:** `copy` falls back to the co-host text when `confirm` is null, and `AlertDialogContent` has an exit animation (`overlay-shell`, 200 ms) during which it re-renders with the new props. After "Remove player" (or Cancel), the fading dialog reads "Remove Sam as co-host? ... They stay in the game." with a "Remove co-host" button, which says the opposite of what was just confirmed. The flash existed for "Make host"; this phase adds it to the destructive action.

**Fix:** Keep the last question for the exit animation:

```ts
const lastConfirm = useRef<Exclude<Confirm, null>>('remove_co_host');
if (confirm) lastConfirm.current = confirm;
const shown = confirm ?? lastConfirm.current;
```

Use `shown` for `copy` and `isHostConfirm`.

## Checked with no finding

- Permissions: a co-host cannot remove the host or a co-host, nobody can remove themselves, and the Battle fight is refused.
- `session:player_left` consumers, and the vote and discussion rechecks.
- Removal memory is capped at 50 per lobby and dropped with the lobby.
- Simple table for ordinary players: the now always-rendered `seat-actions` wrappers are empty and add no width or height (the row has no gap).
- A same-name newcomer can receive an anonymous removed player's hero and team. This follows from D-05 ("same name").

---

_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
