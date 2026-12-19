---
phase: 57-simple-mode-round-table
reviewed: 2026-12-19T17:46:54Z
depth: standard
files_reviewed: 74
files_reviewed_list:
  - client/src/components/game/Discussion.tsx
  - client/src/components/game/LobbySettingsDialog.test.tsx
  - client/src/components/game/LobbySettingsDialog.tsx
  - client/src/components/game/ScoreSubmission.test.tsx
  - client/src/components/game/ScoreSubmission.tsx
  - client/src/components/game/TeamPerformanceTracker.tsx
  - client/src/components/game/simple/SimpleHand.test.tsx
  - client/src/components/game/simple/SimpleHand.tsx
  - client/src/components/game/simple/SimpleHostBar.tsx
  - client/src/components/game/simple/SimpleScreen.test.tsx
  - client/src/components/game/simple/SimpleScreen.tsx
  - client/src/components/game/simple/simpleParts.test.tsx
  - client/src/components/game/simple/table/PlayerNameplate.tsx
  - client/src/components/game/simple/table/SeatCard.test.tsx
  - client/src/components/game/simple/table/SeatCard.tsx
  - client/src/components/game/simple/table/SimpleTable.test.tsx
  - client/src/components/game/simple/table/SimpleTable.tsx
  - client/src/components/game/simple/table/SpectatorBench.tsx
  - client/src/components/game/simple/table/SrVoterList.tsx
  - client/src/components/game/simple/table/TableSeat.tsx
  - client/src/components/game/simple/table/TeamHalfResult.test.tsx
  - client/src/components/game/simple/table/TeamHalfResult.tsx
  - client/src/components/game/simple/table/finalizePicksStore.ts
  - client/src/components/game/simple/table/table.css
  - client/src/components/game/simple/table/tableGeometry.test.ts
  - client/src/components/game/simple/table/tableGeometry.ts
  - client/src/components/game/simple/table/tablePrimitives.test.tsx
  - client/src/components/game/simple/table/useTableLayout.test.tsx
  - client/src/components/game/simple/table/useTableLayout.ts
  - client/src/lib/estimationScale.test.ts
  - client/src/lib/estimationScale.ts
  - client/src/lib/hooks/useRevealCountdown.test.ts
  - client/src/lib/hooks/useRevealCountdown.ts
  - client/src/lib/socket/eventHandlers.test.ts
  - client/src/lib/socket/eventHandlers.ts
  - client/src/lib/utils/lobbySettingsStorage.test.ts
  - client/src/lib/utils/lobbySettingsStorage.ts
  - client/src/lib/utils/voteSummary.ts
  - client/src/styles/retro.css
  - e2e/helpers/simple-table.ts
  - e2e/simple-table.spec.ts
  - server/coHostPermissions.test.ts
  - server/domains/EstimationManager.test.ts
  - server/domains/EstimationManager.ts
  - server/domains/SessionManager.seats.test.ts
  - server/domains/SessionManager.test.ts
  - server/domains/SessionManager.ts
  - server/domains/index.ts
  - server/domains/modes/battleProfile.ts
  - server/domains/modes/estimationRules.ts
  - server/domains/modes/index.ts
  - server/domains/modes/modes.test.ts
  - server/domains/modes/simpleProfile.ts
  - server/events/ClientEventEmitter.test.ts
  - server/events/ClientEventEmitter.ts
  - server/events/eventTypes.ts
  - server/gameState.ts
  - server/gameState.voteCast.test.ts
  - server/metrics.ts
  - server/socketErrors.ts
  - server/teamStatsManager.ts
  - server/test/simpleModeFlow.test.ts
  - server/voteSecrecy.contract.test.ts
  - server/websocket.handlers.ts
  - server/websocket.ts
  - shared/gameEvents.ts
  - shared/nearestCard.test.ts
  - shared/nearestCard.ts
  - shared/socket-schemas.test.ts
  - shared/socket-schemas.ts
  - shared/teamConsensus.test.ts
  - shared/teamConsensus.ts
  - shared/types/EstimationState.ts
  - shared/voteValue.ts
findings:
  critical: 0
  warning: 7
  info: 6
  total: 13
status: issues_found
---

# Phase 57: Code Review Report

**Reviewed:** 2026-12-19T17:46:54Z
**Depth:** standard
**Files Reviewed:** 74
**Status:** issues_found

## Narrative Findings (AI reviewer)

## Summary

The review covered the Phase 57 diff (`2a8a6c6a^..HEAD`) across the server estimation domain, the wire redaction, the shared vote and nearest-card maths, and the new Simple round-table UI.

**Vote secrecy before the reveal (the most sensitive area) holds.** Every server-to-client payload that carries a `Lobby` or a `Player` was traced:
- `lobby_joined`, `player_joined`, `lobby_sync` (join and token reconnect), `battle_started` (late join), `quest_abandoned` and `system:full_state` all go through `redactLobbyForWire` / `redactPlayerForWire`.
- `lobby.teams.*` is now redacted along with `players`.
- `estimation:vote_cast` still carries only `hasVoted`.
- `discussionStatus` (which holds `votedValues`) is cleared at `beginRound` and whenever the lobby leaves discussion, so it cannot reach clients during `battle`.
- `'break'` is one literal value, so it is redacted like any other vote.
- `computeTeamAgreement`, `computeTeamScores` and `TeamStatsManager` filter on `typeof === 'number'`, so the break card never enters the maths.
- `voteSecrecy.contract.test.ts` exercises the join, late-join, duplicate-join, reconnect, team-change and full-state paths over real sockets.

No blocker was found. The defects are robustness and consistency gaps:
- In the auto-reveal timing: the reconnect-grace recheck is lost at round boundaries, a dead countdown is not cancelled, and settings can change mid-round.
- In the client's optimistic hand state.
- In how the countdown is anchored to the clock after a full-state sync.
- In the layout of large tables.
- In one e2e helper that uses a fixed sleep.

## Warnings

### WR-01: Reconnect-grace recheck is dropped at round boundaries, so an auto-reveal round can stall

**File:** `server/domains/EstimationManager.ts:1013-1033` (with `beginRound` at 232-270 and `revealRound` at 711-714)
**Issue:** In Simple mode, `isAbsent` treats a disconnected voter as present for `reconnectGraceMs` (15 s) after `disconnectedAt`. The only thing that re-checks completion once the grace runs out is the one-shot timer from `scheduleGraceRecheck`. That timer is skipped in two cases:
- It is skipped entirely when the disconnect happens outside `battle`: line 1016 returns early in `discussion`, `next_level` and `lobby`.
- It is cleared by `clearGraceRechecks` at every round boundary (`beginRound`, `revealRound`, `handlePhaseChanged`).

Scenario: a voter drops during discussion, and the host finalizes and starts the next ticket within 15 s. Everyone else votes. `checkCompletion` returns `null` because the dropped voter is still within grace. When the grace expires, nothing re-runs the check, so with `autoReveal` on the round never auto-reveals. It stays stuck until the host reveals by hand or somebody changes their vote. The same thing happens when a voter drops in `battle` less than 15 s before a reveal and is still gone when the next round starts.
**Fix:** In `beginRound`, after the reset, re-arm a grace recheck for each voter who is still disconnected, using the time left on their grace. Alternatively, let `scheduleGraceRecheck` arm in any phase and validate the round only when the timer fires:
```ts
// in beginRound, after this.armVotingTimeout(...)
const grace = this.rules(lobby).reconnectGraceMs;
if (grace > 0) {
  for (const p of lobby.players) {
    if (p.team === 'spectators' || !this.deps.isPlayerDisconnected(p.id)) continue;
    const since = this.disconnectedAt.get(p.id);
    const remaining = since === undefined ? grace : since + grace - this.now();
    if (remaining > 0) this.scheduleGraceRecheckIn(lobbyId, remaining + 1);
  }
}
```

### WR-02: A dead auto-reveal countdown keeps running and hides the host's Reveal button

**File:** `server/domains/EstimationManager.ts:972-987`, `877-889`; `client/src/components/game/simple/SimpleHostBar.tsx:95`
**Issue:** Once `startRevealCountdown` has started, it is cancelled only when it fires (`onRevealCountdown`) or at a reveal or phase change. Completion can be lost during the 3 s window in several ways:
- a voter joins;
- a voter is moved and their vote is cleared (D-31);
- a disconnected voter's absence flips back.

In each case `scheduleCompletionRecheck` returns at `if (!rule) return;` without cancelling. Every client keeps showing "Revealing in 3… 2… 1…" for a reveal that will not happen, then gets a `remainingMs: null` cancel. During that time `SimpleHostBar` renders the Reveal button only when `countdown === null`, so the host cannot force a reveal.
**Fix:** In `scheduleCompletionRecheck`, cancel the countdown when completion no longer holds, and call the recheck from `handlePlayerJoined` as well:
```ts
const rule = this.checkCompletion(lobby);
if (!rule) {
  if (current.revealCountdown) this.cancelRevealCountdown(lobbyId, true);
  return;
}
```

### WR-03: The server accepts `autoReveal` (and every other estimation setting) mid-round

**File:** `server/domains/SessionManager.ts:989-998`, `server/websocket.ts:1224-1237`; UI gate at `client/src/components/game/LobbySettingsDialog.tsx:254`
**Issue:** The new toggle is disabled in the UI unless `gamePhase === 'lobby'`, but `updateEstimationSettings` only checks the permission. A host or co-host client, or a stale dialog, can flip `autoReveal` during `battle`:
- **true to false:** a countdown that has already started still reveals, because `onRevealCountdown` never re-reads the rules.
- **false to true after everyone has voted:** nothing starts a countdown. The client hides the "Everyone has voted, reveal when you're ready" prompt and the button pulse (`pulse = allVoted && !autoReveal`), so the room waits on a reveal that never comes.

The comment in `SimpleHostBar` says "Client gating is UX; the server re-checks permissions", but here the server does not check the phase.
**Fix:** Reject `autoReveal` changes (or all estimation-setting changes) outside `lobby` in `SessionManager.updateEstimationSettings`. Or, when `autoReveal` changes during `battle`, have `EstimationManager` re-run `onCompletion` / `cancelRevealCountdown(lobbyId, true)`.

### WR-04: SimpleHand marks a vote as cast before the server accepts it, and never reconciles

**File:** `client/src/components/game/simple/SimpleHand.tsx:52, 69-74, 81-91`
**Issue:** `confirm()` calls `setVoted(selected)` straight after `emit`. After that, `baseline`, `hasVoted`, the `data-voted` highlight and the "Change vote" label all come from that local state, never from the server. Reachable cases:
- **A player who joins during discussion.** They are not on the reveal roster, but `SimpleScreen` still shows them the hand (`showHand` includes `discussion`). The server rejects their vote with `joined_mid_ticket` and a toast, yet the hand shows the card as voted.
- **A D-31 vote clear.** The server clears a vote on a mid-round team switch, and the client mirrors that by setting `hasSubmittedScore` to false. `voted` stays set, so the hand still says "Change vote". Picking the same card again is blocked, because `confirmDisabled` is true when `selected === baseline`. The only way to re-cast that value is to vote for a different card and then change back. Meanwhile the round cannot complete.
- **A voter who did not vote before the reveal.** In discussion, `hasVoted` is forced true (`|| gamePhase === 'discussion'`), so they see "Change vote" for a vote they never cast.

**Fix:**
- Derive `voted` from server state: in battle, `voted` only counts while `ownHasSubmitted` is true; in discussion, use `ownScore`. Reset `voted` when `ownHasSubmitted` goes from true to false.
- Hide the hand in discussion for players who were not on the reveal roster, for example when `currentScore === undefined && !hasSubmittedScore`.
```ts
useEffect(() => { if (!ownHasSubmitted && gamePhase === 'battle') setVoted(null); }, [ownHasSubmitted, gamePhase]);
const hasVoted = gamePhase === 'discussion' ? ownScore !== undefined : !!ownHasSubmitted;
```

### WR-05: The reveal countdown from a full-state sync is read on the server clock

**File:** `client/src/lib/hooks/useRevealCountdown.ts:22-24`; `server/domains/EstimationManager.ts:865` (`lobby.revealCountdown = { startedAt: this.now(), ... }`)
**Issue:** The `estimation:reveal_countdown` handler re-anchors the countdown on the client clock when the event arrives (`eventHandlers.ts:198-202`), which is right. But `Lobby.revealCountdown` also arrives in `lobby_sync`, `lobby_joined` and `system:full_state` with the server's `startedAt`, and the hook subtracts the client's `Date.now()` from it:
- If the client clock runs a few seconds ahead, a player who reloads mid-countdown sees no countdown, and the host's Reveal button reappears.
- If it runs behind, the countdown shows longer than 3 s.

The hook's doc comment ("anchored to the client clock at receipt") is therefore only true for one of the two paths. A replayed buffered `reveal_countdown` also restarts at the full 3000 ms.
**Fix:** Send a remaining duration instead of a wall-clock start. Compute `remainingMs = startedAt + durationMs - now()` on the server when serializing the lobby, or redact `revealCountdown` to `{ remainingMs }` in `redactLobbyForWire`. Re-anchor it on the client when it arrives in the full-state handlers, as the event handler already does.

### WR-06: Stool-ring seats on the wide table spill above the table box onto the team labels

**File:** `client/src/components/game/simple/table/tableGeometry.ts:114-121`; `client/src/components/game/simple/table/SimpleTable.tsx:150-155`
**Issue:** Wide-layout rings 1 and 2 use `fy = 1.25` and `1.5`, so the top stools sit at y ≈ -8.7% and -25.7% of the box (about -26 px and -77 px on a 300 px-tall oval), and ring 2's outer x reaches about -12%. `SimpleTable` grows the box only for `maxY > 100` (`extraPct`) and never for a negative `minY`. The label row's `mb-8` was sized for rim seats ("about 25px above the rim"). From the 7th player on a team, top stools overlap the Developers/QA labels and the status line above them. From the 17th, they also pass the `px-6` gutter sideways. The e2e spec says 32-voter tables still overlap (57-WALKTHROUGH Stop 1), but nothing in the code guards against it.
**Fix:** Compute `minY` and `minX`/`maxX` from `seated` the same way as `maxY`. Then add top padding (`paddingTop: max(0, -minY)%` of the box height) and clamp or compress the stool rings so they stay inside the gutter. Alternatively, reduce `RING_FY` so ring 2 stays at or above y = 0.

### WR-07: The e2e bot helper relies on a fixed 150 ms sleep for the team change and seat order

**File:** `e2e/helpers/simple-table.ts:94-107`
**Issue:** `connectBot` emits `change_own_team` and resolves after `setTimeout(..., 150)`, assuming the server has applied the move by then. The seat-stability, overlap and per-team result tests all depend on deterministic seats. A bot joins as Developers, takes a seat, then moves. On a loaded CI runner (the shared self-hosted pool), 150 ms is not guaranteed. If the next bot joins before the move lands, seat indices change, which makes those tests flaky.
**Fix:** Wait for the server's confirmation instead of sleeping:
```ts
socket.on('session:team_changed', (d) => {
  if (d.playerId === myId && d.newTeam === spec.team) { clearTimeout(timer); resolve(bot); }
});
```
Take `myId` from the `lobby_joined` payload (`player.id`). For bots that join as `developers`, resolve right away, since no `team_changed` event is emitted.

## Info

### IN-01: The countdown reveal always reports `all_voted`, and manual Simple reveals never record the voting-complete metric

**File:** `server/domains/EstimationManager.ts:883-885`, `846-856`
**Issue:**
- `onRevealCountdown` passes `'all_voted'` even when completion was `'all_connected_voted'` or `'recheck'`, so logs and the wire `reason` misreport why the round revealed.
- With `revealOnCompletion: 'never'`, `onCompletion` returns before `recordVotingComplete`. As a result, manual-reveal Simple rounds never add a voting-duration sample.

**Fix:** Pass through the reason `checkCompletion` returns. Record `recordVotingComplete` when completion is first reached, whatever the mode.

### IN-02: `RevealReasonWire` duplicates `RevealReason` by hand

**File:** `shared/gameEvents.ts:14`; `server/domains/EstimationManager.ts:51-57`
**Issue:** The two unions are copies kept in sync manually ("mirrors EstimationManager's RevealReason"). A new server reason would go onto the wire without the type ever listing it.
**Fix:** Declare the union once in `shared/` and have `EstimationManager` use `export type RevealReason = RevealReasonWire;`.

### IN-03: Stale and wrong docs in `estimationRules.ts`

**File:** `server/domains/modes/estimationRules.ts:20-25`
**Issue:**
- `clearVoteOnTeamSwitch` is documented as "whether moving to Spectators clears the player's vote", but it clears the vote on any team change. Moves to Spectators clear it in both modes anyway.
- Several fields still say "(consumed by 57-09)", although that plan has landed.

**Fix:** Change the doc to "D-31: any mid-round team change clears the vote" and drop the plan references.

### IN-04: Mechanical import insertion put imports above module headers, and one JSDoc now dangles

**File:** `server/domains/EstimationManager.ts:1`, `server/websocket.handlers.ts:1`, `server/events/eventTypes.ts:1`, `server/socketErrors.ts:1`, `server/metrics.ts:1`, `server/gameState.ts:1`; `server/domains/SessionManager.ts:668-698`
**Issue:**
- `import type { VoteValue }` was inserted above each file's header doc block.
- In `SessionManager`, the new `assignSeat` JSDoc was placed between `applyTeamChange`'s doc ("Shared team move…") and its function. `applyTeamChange` has now lost its doc, and `assignSeat` carries two stacked comment blocks.

**Fix:** Move the imports below the header comments, and move the "Shared team move" block back above `applyTeamChange`.

### IN-05: The break glyph is hardcoded instead of using `BREAK_VOTE_GLYPH`

**File:** `client/src/components/game/simple/table/SrVoterList.tsx:15`; `client/src/components/game/simple/table/SimpleTable.tsx:169`
**Issue:** `describe()` finds a break vote by comparing the rendered label to the literal `'☕'`, and the table centre hardcodes the same glyph. If the glyph constant changes, screen readers would announce "voted <glyph>" instead of "need a break".
**Fix:** Pass a `isBreak` flag (computed with `isBreakVote(p.currentScore)`) into `TableVoter`, and use `BREAK_VOTE_GLYPH` in the centre text.

### IN-06: `disconnectedAt` entries are never removed on reconnect or lobby cleanup

**File:** `server/domains/EstimationManager.ts:214`, `998-1006`, `690-698`
**Issue:** Entries are deleted only by `handlePlayerLeft`. A reconnect leaves a stale timestamp behind. It is harmless today, because `isAbsent` checks `isPlayerDisconnected` first and the next disconnect overwrites the entry. But `cleanupLobby` keeps every player's entry, and any future caller that reads the map directly would see stale data.
**Fix:** Delete the entry on `session:player_reconnected`, and in `cleanupLobby` for that lobby's players.

---

_Reviewed: 2026-12-19T17:46:54Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
