---
phase: 63-per-team-consensus
reviewed: 2026-12-16T18:30:00Z
depth: standard
files_reviewed: 26
files_reviewed_list:
  - client/src/components/game/Discussion.tsx
  - client/src/components/game/Discussion.test.tsx
  - client/src/components/game/discussion/TeamFinalizePanel.tsx
  - client/src/components/game/discussion/TeamFinalizePanel.test.tsx
  - client/src/components/game/endScreens/TicketResultRow.test.tsx
  - client/src/components/game/endScreens/formatResults.test.ts
  - client/src/lib/socket/eventHandlers.ts
  - client/src/lib/socket/eventHandlers.test.ts
  - server/domains/EstimationManager.ts
  - server/domains/EstimationManager.test.ts
  - server/domains/battleCompleteNoDiscussion.test.ts
  - server/domains/index.ts
  - server/domains/index.test.ts
  - server/estimation.consensus.characterization.test.ts
  - server/events/ClientEventEmitter.ts
  - server/events/ClientEventEmitter.test.ts
  - server/events/eventTypes.ts
  - server/gameState.discussionFinalize.test.ts
  - server/websocket.handlers.ts
  - shared/clientEventSchemas.contract.test.ts
  - shared/gameEvents.ts
  - shared/socket-schemas.ts
  - shared/socket-schemas.test.ts
  - shared/teamConsensus.ts
  - shared/teamConsensus.test.ts
  - specs/asyncapi.yaml
findings:
  critical: 0
  warning: 2
  info: 10
  total: 12
status: issues_found
---

# Phase 63: Code Review Report (re-review after gap closure)

**Reviewed:** 2026-12-16
**Depth:** standard
**Files Reviewed:** 26
**Status:** issues_found

## Narrative Findings (AI reviewer)

## Summary

This is a re-review of the gap-closure diff `48c8cdd..HEAD` (plans 63-08 to 63-11), checked against D-01 to D-17 in `63-CONTEXT.md`. I read `CombatManager.ts`, `SessionManager.ts` and `websocket.ts` as context for the D-17 gate and the roster paths. `npx tsc --noEmit` is clean, and the 14 affected test files pass (450 tests).

The four earlier warnings are fixed (table below). The D-17 gate is wired correctly:
- `CombatManager` and `EstimationManager` share the module-level `eventBus`.
- `combat:countdown_started` fires synchronously inside the `full_consensus_reached` emit, after `gamePhase` is already `discussion`, so `awaitingTeamAttack` is set before the reveal-time `evaluateDiscussion` runs.
- `teamsAgree` at reveal implies `roundConsensus`, so a team attack always starts when the countdown would otherwise start. The only exception is a lobby with no combat state, which then falls through to an immediate countdown, as it should.
- The 20 s safety timer is guarded by `roundId` and cleared by `beginRound`, the phase change and `cleanupLobby`.

There are no blockers. Two warnings remain:
- **All-absent deadlock.** The D-16 fallback covers the all-skipped case only. A discussion whose roster members have all left or moved to Spectators has no exit except abandoning the quest.
- **Stale vote leak.** A vote kept by a player who moved to Spectators during discussion carries into the next ticket's battle. This is older than the diff, but SC-1 now makes keeping that vote the designed behaviour.

### Status of the previous warnings

| ID | Status | Evidence |
|----|--------|----------|
| WR-01 (client/server agreement from different rosters) | **Fixed** | `evaluateDiscussion` publishes `lobby.discussionStatus` and emits `estimation:discussion_status` from the roster-filtered statuses (`EstimationManager.ts:457-466`). `Discussion.tsx:87-90` renders from it when `ticketId` matches. `system:full_state` spreads the lobby (`redactLobbyForWire`), so a rejoining host also gets it. `getPickKind` no longer gives skipped teams a pick, so the described Dev-skipped/QA-absent deadlock cannot occur any more. |
| WR-02 (no countdown for agreement at reveal; "Auto-advancing soon" shown with auto-advance off) | **Fixed** | `revealRound` calls `evaluateDiscussion` at `EstimationManager.ts:729-731`, after `session:phase_changed`. Team change, leave and disconnect re-check during discussion (`:857-882`). The copy is gated on `estimationSettings.autoAdvance` (`Discussion.tsx:92,123`). D-17 holds the reveal countdown until the team attack lands. |
| WR-03 (AsyncAPI documents the old `{ estimate }` payload) | **Fixed** | `FinalizeEstimatePayload` is now `{ developers?, qa?, storyPoints? }` with `additionalProperties: false`. The `estimation:discussion_status` message, `DiscussionStatus` on `Lobby`, and `teamBreakdown.*.present` are documented. One description is inaccurate (IN-04). |
| WR-04 (host must invent a value per skipped team) | **Fixed** (residual gap, see WR-01 below) | D-16: `needsTicketPick` → one `storyPoints` deck pick. `closeTicket` records it with `participated: false` on both teams. The panel shows one "Ticket" row. A residual gap remains: the all-**absent** case was left without any path (new WR-01). |

## Warnings

### WR-01: A discussion whose roster members have all left or moved to Spectators cannot be closed

**File:** `shared/teamConsensus.ts:138-141`, `server/domains/EstimationManager.ts:533-536`, `client/src/components/game/discussion/TeamFinalizePanel.tsx:48-49`, `client/src/components/game/Discussion.tsx:133,156`
**Issue:** D-16 is meant for the case "where voters left or became spectators after the reveal". `computeTeamAgreement` builds a team from roster players whose **current** `team` matches. So a voter who leaves (removed from `players`) or moves to Spectators makes their team `absent`, not `skipped`. The team is `skipped` only if a roster member who never voted is still on it. `needsTicketPick` requires at least one `skipped` team, so when every team is `absent`:
- `allParticipatingAgreed` is false, so Advance Now is disabled.
- `TeamFinalizePanel` returns `null` (no `voted`/`deck` kind and no ticket pick), and there is no explanatory text.
- `hostFinalize` returns `no_teams`.
- No auto-advance countdown can start.

The ticket can't be closed; the only way out is `abandon_quest` or `return_to_lobby`. The case is reachable without contrived steps:
1. A host who facilitates as a spectator (a common setup) runs a round.
2. The voters drop past the grace window and rejoin. `SessionManager.ts:305-361` gives a stale-name rejoiner a **new** id, which is not on the reveal roster.
3. Or every voter simply leaves.

`teamConsensus.test.ts` pins `needsTicketPick(st([])) === false`, which locks the gap in.
**Fix:** Let the host pick one ticket value whenever nobody participates, whether the teams are skipped or absent. Keep `no_teams` only for the case that can't reach discussion (no votes at all):
```ts
// shared/teamConsensus.ts
export function needsTicketPick(statuses: TeamStatuses): boolean {
  return !CONSENSUS_TEAMS.some((t) => isParticipating(statuses[t]));
}
```
```ts
// EstimationManager.hostFinalize: check needsTicketPick before the all-absent refusal
if (needsTicketPick(teamStatuses)) { /* existing D-16 branch */ }
```
`closeTicket` already records `present: false` for absent teams, so the result screens hide both blocks and show only the total. Update the pinned test and add a server test where all roster voters leave mid-discussion.

### WR-02: A vote kept through a mid-discussion move to Spectators counts as an already-cast vote on the next ticket

**File:** `server/domains/EstimationManager.ts:231-235, 876-891`; `server/websocket.ts:571-580`
**Issue:** SC-1 makes "the vote stays" the designed behaviour when a roster player moves to Spectators during discussion (`handleTeamChanged` returns early in discussion). The next ticket's `beginRound` resets votes only for non-spectators (`if (player.team === 'spectators') continue;`), so the spectator keeps `currentScore` and `hasSubmittedScore: true`. If they switch back to Developers or QA during the next battle:
- `handleTeamChanged` returns because `newTeam !== 'spectators'`.
- `change_own_team` only kills their minion.

Nothing clears the stale vote. As a result:
- `checkCompletion` counts them as having voted, which can trigger an early `all_voted`/`majority` reveal.
- `computeTeamScores` includes last ticket's number in this ticket's reveal and consensus rewards.
- Their client shows them as already voted.

The skip in `beginRound` predates this diff, but the diff now makes keeping the vote intentional and tests it ("moving the dissenting voter to spectators ... keeps their vote").
**Fix:** Reset every player's vote at round start; spectators can't vote, so this loses nothing:
```ts
for (const player of lobby.players) {
  player.currentScore = undefined;
  player.hasSubmittedScore = false;
}
```
As a second guard, clear the vote in `handleTeamChanged` when `oldTeam === 'spectators'` and the phase is `battle`. Add a test: vote, reveal, move to Spectators, close the ticket, begin the next round, switch back mid-battle, then assert `hasSubmittedScore === false`.

## Info

### IN-01: The new payload interface took the "discussion ends" JSDoc

**File:** `server/events/eventTypes.ts:172-173`
**Issue:** `EstimationDiscussionStatusPayload` was inserted between `/** Emitted when discussion phase ends */` and `EstimationDiscussionEndedPayload`. The status payload now carries the wrong doc, and the ended payload has none.
**Fix:** Move the new interface above the comment and give it its own JSDoc, multi-line like its neighbours.

### IN-02: `TEAM_ATTACK_SAFETY_MS` silently depends on CombatManager's private timings

**File:** `server/domains/EstimationManager.ts:108-109` (with `server/domains/CombatManager.ts:200, 331-333`)
**Issue:** The 20 s safety value is correct only while `COUNTDOWN_DURATION_SECONDS` (10, private) plus the 500 ms attack delay plus up to 1 s of tick skew stays well below 20 s. If someone lengthens the team-attack countdown, D-17 quietly reverts: the safety timer releases auto-advance before the attack lands, and the attack then hits the next ticket's boss projection. Nothing ties the two values together.
**Fix:** Export the countdown duration and attack delay from CombatManager, or a shared constants module, and derive `TEAM_ATTACK_SAFETY_MS` from them with a margin. Alternatively, add a test asserting `TEAM_ATTACK_SAFETY_MS > (COUNTDOWN + delay + 1 s)`.

### IN-03: The D-17 tests stand in for CombatManager; nothing pins the real event ordering

**File:** `server/domains/EstimationManager.test.ts:1492-1616, 1651`; `server/domains/index.test.ts` (the "combat events reach the estimation manager" test)
**Issue:** Every D-17 test calls `handleTeamAttackStarted` by hand ("Stands in for CombatManager's countdown_started"), and `index.test.ts` checks the wiring with mocks. The gate depends on `CombatManager.startCountdown` emitting `combat:countdown_started` **synchronously** inside `revealRound`'s `full_consensus_reached` emit, before the reveal-time `evaluateDiscussion`. A refactor that defers `startCountdown` (a microtask or timer), or that subscribes `CombatManager` lazily, would start the 5 s countdown immediately. All tests would still pass.
**Fix:** Add one integration test using the real `wireDomains` singletons, or a real `CombatManager` on a test bus: reveal with agreement and auto-advance on, then assert `lobby.consensusCountdown` is unset until `combat:battle_complete` fires.

### IN-04: The AsyncAPI description of `present` doesn't match the code

**File:** `specs/asyncapi.yaml:1447, 1458`
**Issue:** The description says "false when the team had no members at reveal". `closeTicket` actually computes `present` at **close** time, from the reveal roster intersected with each player's **current** team. A team whose members all moved to Spectators or left during discussion is also `present: false`, so D-15 hides it on the result screens.
**Fix:** "false when no reveal-roster member is on this team when the ticket closes (Phase 63 D-15)."

### IN-05: A mid-discussion Developers↔QA switch carries the vote to the other team

**File:** `server/domains/EstimationManager.ts:189-193, 876-881`
**Issue:** Statuses use the roster plus `players[].team`, and the vote is kept. A QA voter who switches to Developers during discussion brings their QA-subtask estimate into the Developers' agreement, which can flip Dev from `agreed` to `split` or change the recorded Dev value. Under D-01, a QA value and a Dev value mean different things.
**Fix:** Either lock team membership for counting at reveal (store `id → team` in `revealRoster`), or clear the vote on a Developers↔QA switch during discussion. Record the decision in CONTEXT.

### IN-06: Stale picks reappear as selected in `TeamFinalizePanel` (now also the ticket pick)

**File:** `client/src/components/game/discussion/TeamFinalizePanel.tsx:39-41, 58-69`
**Issue:** This extends the earlier IN-04. Neither `picks` nor the new `ticketValue` is ever cleared; both are only hidden by the `valid*` derivation. If the panel flips from ticket-pick mode to per-team mode and back (for example a roster member moves to Spectators and returns), the old ticket value shows as selected without a click.
**Fix:** Clear `picks`/`ticketValue` in an effect keyed on `needsTicketPick(statuses)` and on the team kinds.

### IN-07 (carried over from IN-01): `DiscussionAgreement.teamScores`/`teamConsensus` are still dead, and the header still says "only place"

**File:** `server/domains/EstimationManager.ts:172-198`, `shared/teamConsensus.ts:4-7`
**Issue:** Unchanged by gap closure. `computeTeamScores` still has its own per-team rule, used by `roundConsensus`.
**Fix:** As before.

### IN-08 (carried over from IN-02): one `team_locked` message covers several refusals

**File:** `server/websocket.handlers.ts:376`, `server/domains/EstimationManager.ts:540, 556-558`
**Issue:** D-16 adds a third use. Team picks sent when nobody took part also return `team_locked` ("That team has already agreed or did not vote"), which misleads in ticket-pick mode.
**Fix:** Return `ticket_pick_required` (or a dedicated reason) when team picks arrive in ticket-pick mode.

### IN-09 (carried over from IN-05): a pre-deploy client gets a generic "Invalid finalize_estimate payload"

**File:** `shared/socket-schemas.ts:452-456`
**Issue:** Unchanged.
**Fix:** As before.

### IN-10 (carried over from IN-07): the Finalize button can be double-clicked

**File:** `client/src/components/game/discussion/TeamFinalizePanel.tsx:90-102`
**Issue:** Unchanged. The D-16 branch has the same issue.
**Fix:** As before: a `submitting` flag reset when `statuses` changes.

**Not re-reviewed** (outside this file list): the earlier IN-03 (`teamStatsManager.ts` accuracy baseline of 0, now also reachable for every D-16 ticket) and IN-06 (`TeamAgreementBadge` styles typing).

---

_Reviewed: 2026-12-16_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
