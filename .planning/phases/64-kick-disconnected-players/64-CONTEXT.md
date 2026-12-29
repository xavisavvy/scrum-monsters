# Phase 64: Kick Disconnected Players - Context

**Gathered:** 2026-12-29
**Status:** Ready for planning

<domain>
## Phase Boundary

The host and co-hosts can remove an offline player from the game at once, instead of waiting for the 10-minute grace period. It works wherever the player menu already appears: Battle's lobby and discussion, and the Simple table and its spectator bench. Removing connected players, and banning, are not part of this phase.

</domain>

<decisions>
## Implementation Decisions

### Who can remove
- **D-01:** **Host and co-hosts.** This follows Phase 55.1 D-16. Co-hosts get the "⋯" menu on offline players, with only Remove in it. Make host and co-host management stay host only.
- **D-02:** **A co-host can't remove the host or another co-host.** The host can remove an offline co-host. An offline host keeps the role until the 10 minutes are over, as today.

### When
- **D-03:** **At once, after confirming.** Remove appears as soon as the player is offline, with no waiting time. A short question ("Remove Sam?") guards against a slip, because a page reload also shows someone as offline for a moment.
- **D-04:** **Not during the Battle fight.** Its screen gets no player menu. Offline players already don't hold up the vote there. On the Simple table it works at any time, voting included.

### Coming back
- **D-05:** **A removed player can rejoin with the invite link or code, under the same name, and keeps their hero and team.** Votes, damage and any co-host role are gone.
- **D-06:** **The removed player sees a friendly note and a Rejoin button:** "You were offline, so the host removed you from the game." Rejoin takes them straight back in. It must not say that the lobby has ended, as a failed reconnect does today.

### What the others see
- **D-07:** **Battle's lobby and discussion show who is offline, to everyone:** the name is dimmed with a small "Offline" label. The Simple table keeps its own dimming.
- **D-08:** **A short note for everyone when someone is removed:** "Sam was offline and has been removed." It disappears by itself.

### Already fixed by the roadmap
- The player leaves the table and lists for everyone at once and no longer counts toward the vote.
- The server refuses a request for a connected player and from anyone without permission.
- If the player reconnects at the same moment, they are either removed or back in the game, never half of each.

### Claude's Discretion
- The menu item's wording and the confirmation text, in the style of the existing dialogs. On phones the button isn't red (Phase 66 D-22 keeps red for ending the game).
- Where the note with Rejoin appears, and how long hero and team are remembered after a removal (at most as long as the lobby lives).
- What the person who asked sees if the player came back first, for example "Sam is back online."
- Whether the note in D-06 says "the host" when a co-host did it. Naming the person isn't needed.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

- `.planning/ROADMAP.md` (Phase 64): goal and success criteria
- `.planning/phases/55.1-live-playtest-fixes/55.1-CONTEXT.md`: D-16 to D-19, co-host rights, the single permission helper, and why a same-name join must not take over a role
- `.planning/phases/57-simple-mode-round-table/57-CONTEXT.md`: D-08, D-09, D-33, roles and the seat menu
- `.planning/phases/58-throwing/58-CONTEXT.md`: D-27, offline players show as "Away" for throwing
- `.planning/phases/66-mobile-screens/66-CONTEXT.md`: D-13 and D-22, phone rules and button colors
- `CLAUDE.md`: how to add socket events, avatar selection flow

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `client/src/components/game/PlayerActionsMenu.tsx`: the "⋯" menu with its confirm dialog. It returns nothing unless the viewer has `manage_co_hosts`, which only the host has, so D-01 needs a new condition. Used in `Lobby.tsx`, `Discussion.tsx`, `phone/PhoneDiscussion.tsx`, `simple/table/TableSeat.tsx` and `SpectatorBench.tsx`; the last two also check permission themselves
- `shared/permissions.ts`: `canPerform` and `HOST_ONLY_ACTIONS`
- `server/websocket.hostHandlers.ts`: handler pattern for actions on another player, with error replies; rate limits are in `server/websocket.ts`
- `SessionManager.removePlayer`: already removes the player, revokes their tokens, updates teams and emits `session:player_left`, which rechecks the vote and the discussion
- `lobby.offlinePlayerIds` with `session:player_connection_changed`: the offline state on the client

### Watch out for
- `removePlayer` does not delete the `disconnectedPlayers` entry; the grace sweep does that itself. A removal must clear it too
- After a removal the token is revoked, so the client's reconnect gets `invalid_token`. `useWebSocket.tsx` then says "Lobby session ended" and `GamePage.tsx` says "Your previous session expired." D-06 needs an answer of its own, and only one message
- `joinLobby` keeps hero, team and seat only for a stale player still in the lobby. A removed player is gone by then, so D-05 needs a small memory. It must not restore a role (55.1 D-19)
- Battle treats an offline voter as absent at once; Simple waits 15 seconds (`server/domains/modes/estimationRules.ts`)

</code_context>

<specifics>
## Specific Ideas

- The request came with a screenshot: on the Simple table, the menu of an offline player shows only a disabled "Make host" and "Make co-host".

</specifics>

<deferred>
## Deferred Ideas

- Removing offline players during the Battle fight, from a "Players" entry in the battle menu (offered, not chosen)
- A co-host removing an offline host to pass the role on early (offered, not chosen)

</deferred>

---

*Phase: 64-kick-disconnected-players*
*Context gathered: 2026-12-29*
