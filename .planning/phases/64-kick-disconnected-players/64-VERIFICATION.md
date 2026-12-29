---
phase: 64-kick-disconnected-players
verified: 2026-12-29T22:25:00Z
status: passed
score: 16/16 must-haves verified
overrides_applied: 0
---

# Phase 64: Kick Disconnected Players Verification Report

**Phase Goal:** The host can remove a disconnected player from the lobby instead of waiting for the 10-minute grace period to end
**Verified:** 2026-12-29, at commit f443273f on `feat/64-remove-offline-players`
**Status:** passed (no gap; three minor notes below)
**Re-verification:** No, initial verification

## Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC1 | The menu of an offline player offers removal wherever it appears | VERIFIED | One component, `PlayerActionsMenu`, at every call site: `Lobby.tsx` (desktop and phone), `Discussion.tsx`, `PhoneDiscussion.tsx`, `TableSeat.tsx` (both positions), `SpectatorBench.tsx`. The `canManage` gates on seat and bench are gone, so co-hosts get it too. Offline non-voters have a row in both discussion screens |
| SC2 | Gone for everyone at once, no longer counts | VERIFIED | `removePlayer` clears players, offline entry, grace record and tokens, then emits `session:player_left`; `eventHandlers.ts` drops the player from players, teams and offline list; the vote and discussion rechecks run off the same event. Socket tests: auto-reveal countdown starts, a removed dissenter leaves the team agreed |
| SC3 | Refused for a connected player and without permission | VERIFIED | `SessionManager.removeOfflinePlayer` checks permission, host, self, co-host, phase, then `disconnectedPlayers`. The actor comes from `socket.data`, the lobby searched is the actor's own. Socket test compares both lobbies unchanged |
| SC4 | A simultaneous reconnect ends removed or fully back | VERIFIED | Both server paths are synchronous. Reconnect first deletes the grace record, so removal throws `TARGET_ONLINE`; removal first revokes the tokens and answers `removed`. A late close of a superseded socket returns early (`liveElsewhere`), so a reconnected player is not marked offline. Socket test runs 20 rounds in both send orders |
| D-01 | Host and co-hosts | VERIFIED | `remove_offline_player` is not host-only; `canRemovePlayer` shared by client and server |
| D-02 | A co-host can't remove the host or a co-host | VERIFIED | Server refusals and `shared/permissions.test.ts`; an offline host keeps the role until the sweep |
| D-03 | At once, after confirming | VERIFIED | No waiting condition; "Remove Sam?" dialog, nothing sent until confirmed |
| D-04 | Not during the Battle fight | VERIFIED | `removalAllowedNow`: any phase in Simple, only lobby and discussion in Battle; four other phases tested as refused |
| D-05 | Rejoin under the same name, keeps hero and team | VERIFIED | `rememberRemovedPlayer`, `claimRemovedPlayer`; no role, vote or damage restored; "Sam (2)" handled by `nameForJoin`. See note 1 |
| D-06 | Friendly note and Rejoin, not "lobby ended" | VERIFIED | `RemovedScreen`; `removed` result; no toast, navigation or auto-join (`GamePage.removed.test.tsx`). See note 2 |
| D-07 | Battle lobby and discussion show who is offline | VERIFIED | Dimmed name and `OfflineLabel` in all four screens, not gated by role |
| D-08 | Short note for everyone | VERIFIED | `removedName` only on a removal; 5-second toast with a fixed id; a normal leave stays silent |

## Review Findings

| Finding | Fixed | Test that guards it |
|---|---|---|
| CR-01: ghost after a late reconnect | Yes. `attemptPlayerReconnect` no longer deletes the grace record on expiry | Five cases in `SessionManager.removeOffline.test.ts` (sweep removes once, host can remove, rejoin by name, host role passes on, host rejoins). Restoring the delete would leave the player in the lobby and fail them |
| WR-01: second tab got the old messages | Yes. `sentToken` and the in-memory snapshot token stand in for the shared one | Five "second tab" cases in `useWebSocket.reconnect.test.ts`, one test in `GamePage.removed.test.tsx` |
| WR-02: Back to menu still joined | Yes. `abandonJoin` detaches listeners, sends `leave_lobby` after the join, moves to a new socket | Four cases under "Back to menu after Rejoin was pressed", including after the 10-second timeout |
| WR-03: dialog text changed while closing | Yes. `lastConfirm` keeps the question | "the question reads the same while it closes", for all three questions, with a stubbed closing animation |

"Would fail if broken" was judged by reading the assertions; no code was mutated, because browser tests were using the checkout.

## Players Who Were Never Removed

`GamePage`'s auto-join now trusts `boundLobbyId` (set by `lobby_created`, `lobby_joined`, `lobby_sync` or a sent reconnect) instead of a stored snapshot. No regression found: `GamePage.menuRejoin.test.tsx` covers create, join by code (both event timings), reload (one request, one "Reconnected!"), menu Rejoin with and without a socket change, and join after leaving. Recurring rooms use the same events; removing the separate `disconnectedPlayers.delete` in room recreation is covered by the delete now inside `removePlayer`.

## Notes (not gaps)

1. **A cancelled Rejoin uses up the memory.** Sam presses Rejoin on a slow connection, then "Back to menu". The server has already given hero and team to the new player, and the leave discards them. Joining again later gives a warrior on Developers.
2. **Reload on the removed screen rejoins without asking.** The removal is held in memory only and the session is already cleared, so a reload of `/game/<code>` sends a join with the saved name. Sam is back in the game (hero restored) without pressing Rejoin.
3. **Account wiring is thinly tested.** `join_lobby` passing `socket.data.userId` is asserted on the source text only, and nothing tests the `getUserId` wiring in `server/domains/index.ts`. This protects a rule beyond D-05 (another account can't claim the record).

## Checks run

| Check | Result |
|---|---|
| Single unit test files, 18 in all (removal, socket, handlers, permissions, store, pages, menu, discussion, lobby, table, utilities) | all pass |
| `npm run check`, `npm run lint:names` | pass |
| Debt markers in added lines | none |
| Full unit suite, browser tests (`e2e/remove-offline-player.spec.ts`) | not run, by instruction; spec titles and part of the code read |

## Requirements Coverage

SC1, SC2, SC3, SC4: satisfied. All are the roadmap's success criteria.

## Human Verification

None outstanding. The user accepted all 7 walkthrough stops (`64-WALKTHROUGH.md`), including the double-tap guard and the shortened names added during it.

---

_Verifier: Claude (gsd-verifier)_
