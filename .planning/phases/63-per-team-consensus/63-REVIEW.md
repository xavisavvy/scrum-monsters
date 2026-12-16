---
phase: 63-per-team-consensus
reviewed: 2026-12-16T00:00:00Z
depth: standard
files_reviewed: 28
files_reviewed_list:
  - client/src/components/game/Discussion.tsx
  - client/src/components/game/Discussion.test.tsx
  - client/src/components/game/discussion/TeamAgreementBadge.tsx
  - client/src/components/game/discussion/TeamAgreementBadge.test.tsx
  - client/src/components/game/discussion/TeamFinalizePanel.tsx
  - client/src/components/game/discussion/TeamFinalizePanel.test.tsx
  - client/src/components/game/endScreens/TicketCompleteScreen.test.tsx
  - client/src/components/game/endScreens/TicketResultRow.tsx
  - client/src/components/game/endScreens/TicketResultRow.test.tsx
  - client/src/components/game/endScreens/VictoryScreen.tsx
  - client/src/components/game/endScreens/VictoryScreen.test.tsx
  - client/src/components/game/endScreens/formatResults.test.ts
  - server/coHostPermissions.test.ts
  - server/domains/EstimationManager.ts
  - server/domains/EstimationManager.test.ts
  - server/estimation.characterization.test.ts
  - server/estimation.consensus.characterization.test.ts
  - server/gameState.discussionFinalize.test.ts
  - server/teamStatsManager.ts
  - server/teamStatsManager.test.ts
  - server/websocket.handlers.ts
  - server/websocket.ts
  - shared/clientEventSchemas.contract.test.ts
  - shared/gameEvents.ts
  - shared/socket-schemas.ts
  - shared/socket-schemas.test.ts
  - shared/teamConsensus.ts
  - shared/teamConsensus.test.ts
findings:
  critical: 0
  warning: 4
  info: 7
  total: 11
status: issues_found
---

# Phase 63: Code Review Report

**Reviewed:** 2026-12-16
**Depth:** standard
**Files Reviewed:** 28
**Status:** issues_found

## Narrative Findings (AI reviewer)

## Summary

I reviewed the phase 63 diff (`89d9ceb..HEAD`) against the locked decisions D-01 to D-15 in `63-CONTEXT.md`. `npx tsc --noEmit` is clean, and the 22 affected test files pass (464 tests).

The core server path is sound:
- **Ticket value and finalize:** `closeTicket` sums the team values. `hostFinalize` validates each team's pick against that team's own votes or the deck, and the zod schema is strict.
- **Rewards and stats:** they still fire once per round. `teamStatsManager` now reads the closed ticket instead of the already-advanced `currentTicket`, which also fixes an older bug.
- **Shared rule:** the shared `teamConsensus.ts` module removes the client's old copy of the cross-team rule.

I found no blockers. The main problems:
- **Client and server disagree on who counts.** The client works out agreement from different inputs than the server. In one edge case, the host's finalize controls can never succeed.
- **No countdown at reveal.** Agreement that already exists at reveal never starts the auto-advance countdown, but the screen says "Auto-advancing soon". The new per-team rule makes this state much more common.
- **Stale contract doc.** The AsyncAPI contract still documents the old `{ estimate }` payload.

## Warnings

### WR-01: The client works out agreement from `lobby.teams`; the server uses the reveal roster. The finalize panel can deadlock

**File:** `client/src/components/game/Discussion.tsx:84-86` (with `shared/teamConsensus.ts:98-103`, `server/domains/EstimationManager.ts:179-183`)
**Issue:** The comment says "Same rule the server uses", and the rule is the same, but the inputs are not.
- `Discussion.tsx` passes `currentLobby.teams.developers/qa`, which includes players who joined after the reveal.
- The server filters `lobby.players` by `revealRoster` (D-16).

A post-reveal joiner has no vote, so in most cases the result is the same. It differs whenever "absent" and "skipped" matter.

Concrete deadlock:
1. Developers were on the roster but have no remaining votes. For example, the only Dev voter switched to Spectators mid-discussion; `change_own_team` has no phase guard.
2. QA was empty at reveal, and a QA player joins afterwards.
3. Client: Dev is `skipped` and QA is `skipped`. Nobody participates, so `getPickKind` returns `deck` for both. `TeamFinalizePanel` will not enable Finalize until both teams have a pick, and then sends `{ developers, qa }`.
4. Server: Dev is `skipped` (`deck`) and QA is `absent` (`none`). A QA pick is rejected with `team_locked`.

The host can't satisfy both sides, and Advance Now stays disabled. The ticket is stuck until the joiner leaves.

**Fix:** Drive the client from the same roster. Either have the server publish `teamStatuses` (or the roster ids) with the discussion state, or send the reveal roster with `estimation:votes_revealed` and filter before calling `computeTeamStatuses`:
```ts
const voters = currentLobby.players.filter((p) => revealRoster.has(p.id));
const statuses = computeTeamStatuses(voters);
```
As a quick extra safeguard, `hostFinalize` could ignore, rather than reject, a pick for a team whose kind is `none` when that team's status is `absent`.

### WR-02: Agreement that exists at reveal never starts the auto-advance countdown, yet the screen says "Auto-advancing soon..."

**File:** `server/domains/EstimationManager.ts:385-404, 559-630`; `client/src/components/game/Discussion.tsx:115-118`
**Issue:** Only two places call `evaluateDiscussion`: the `update_discussion_vote` handler (`server/websocket.ts:856`) and `advanceNow`. `revealRound` moves the lobby to `discussion` but never checks agreement.
- **Auto-advance on:** if every team already agrees at reveal, no countdown starts until someone actually changes a vote. `updateDiscussionVote` rejects an `unchanged` re-submit, so the ticket waits for Advance Now.
- **Auto-advance off (the default, `socket-schemas.ts:145`):** a countdown never runs, but the client still shows "Consensus Reached! Auto-advancing soon...".

D-04 says per-team agreement "is what starts the auto-advance countdown". Under the new rule, split-number agreement at reveal (Dev 5 / QA 8) now counts as agreement, so this state is the common case. Mid-discussion team changes and disconnects also never trigger a check, so agreement reached that way never starts a countdown either.
**Fix:** Call `this.evaluateDiscussion(lobbyId)` at the end of `revealRound`, after the phase and roster are set. Also call it from the `session:team_changed` and `session:player_disconnected` listeners when the phase is `discussion`. In `Discussion.tsx`, show "Auto-advancing soon..." only when `currentLobby.estimationSettings?.autoAdvance` is true; otherwise show something like "Every team agreed. The host can advance."

### WR-03: The AsyncAPI contract still documents the old `{ estimate }` payload

**File:** `specs/asyncapi.yaml:2117-2123` (and the message at 651-657)
**Issue:** `FinalizeEstimatePayload` still lists `estimate: number` as required. The real schema (`shared/socket-schemas.ts:452-455`) is now strict `{ developers?: number; qa?: number }` and rejects `estimate`. Anyone generating a client or tests from the spec will send a payload the server refuses. The spec also doesn't document the new `teamBreakdown.*.present` field on `CompletedTicket`.
**Fix:**
```yaml
FinalizeEstimatePayload:
  type: object
  additionalProperties: false
  properties:
    developers:
      type: number
    qa:
      type: number
```
Add `present: boolean` (optional) to the team breakdown schema too, if one is documented.

### WR-04: The "no participation" rule makes the host invent a value for every skipped team, which goes against D-12

**File:** `shared/teamConsensus.ts:98-103`, `server/domains/EstimationManager.ts:459-477`
**Issue:** D-12 says a team that didn't vote "adds 0" and never blocks. When no team participates, `getPickKind` turns every `skipped` team into `deck`, and `missingPicks`/`hostFinalize` require a pick for each one. In a two-team lobby the host must invent a Dev value and a QA value, and the ticket records their sum. Both teams are then marked `participated: true` with a `consensusScore` nobody voted for. That inflates the victory totals and Copy Results. For a fallback that exists only to prevent a deadlock, one host-chosen value is enough. This path is reachable when voters switch to Spectators or leave during discussion.
**Fix:** In the nobody-participated case, require at least one pick rather than every pick:
```ts
// missingPicks: when no team participates, only one deck pick is needed.
const anyParticipating = CONSENSUS_TEAMS.some((t) => isParticipating(statuses[t]));
if (!anyParticipating) {
  const deckTeams = CONSENSUS_TEAMS.filter((t) => getPickKind(statuses, t) === 'deck');
  return deckTeams.some((t) => picks[t] !== undefined) ? [] : deckTeams;
}
```
If both picks really are intended, record that as an explicit decision in CONTEXT, because the current code contradicts D-12 as written.

## Info

### IN-01: `DiscussionAgreement.teamScores` and `teamConsensus` are now dead, and two consensus implementations remain

**File:** `server/domains/EstimationManager.ts:162-188`
**Issue:** Nothing in production code reads `teamScores` or `teamConsensus` from `computeDiscussionAgreement` any more; every caller destructures only `teamStatuses`. `computeTeamScores` still has its own per-team rule, used by `roundConsensus` at reveal. That contradicts the `teamConsensus.ts` header, which says it is "the only place the per-team agreement rule lives". The two already differ: `roundConsensus` treats an all-"?" team as not voting, while `allParticipatingAgreed` treats it as blocking. D-09 wants that difference, but it lives in two files.
**Fix:** Drop `teamScores`/`teamConsensus` from `DiscussionAgreement`. Either build `roundConsensus` from `computeTeamStatuses` (with an explicit "unsure doesn't count" flag), or correct the header comment.

### IN-02: One `team_locked` message covers two different refusals, and the error depends on check order

**File:** `server/websocket.handlers.ts:371-379`, `server/domains/EstimationManager.ts:459-477`
**Issue:** "That team has already agreed or did not vote" is used both for an agreed team and for a skipped or absent team. The loop also returns the first failure in Developers→QA order, so with a stale QA pick and a missing Dev pick the host sees `pick_required`, and only after fixing that does the QA error appear. `gameState.discussionFinalize.test.ts` pins this order.
**Fix:** Split the reason into `team_agreed` and `team_not_voting`. Optionally, collect every error before returning.

### IN-03: Team-stats accuracy counts a team with no recorded value as 0, so every player scores 0

**File:** `server/teamStatsManager.ts:203`
**Issue:** `closed?.teamBreakdown?.[team]?.consensusScore ?? 0` scores every numeric vote against 0, so accuracy is 0. `teamStatsManager.test.ts` pins this ("uses 0 as baseline"). It can happen when a player's tracked team (taken at vote time) differs from the team breakdown, for example after a mid-discussion team switch. The live path doesn't call `trackPlayerPerformance` yet, so this is latent.
**Fix:** When `consensusScore` is undefined, skip the accuracy update for that team instead of scoring against 0.

### IN-04: A stale pick quietly comes back as selected in `TeamFinalizePanel`

**File:** `client/src/components/game/discussion/TeamFinalizePanel.tsx:37, 52-59`
**Issue:** `picks` state is never cleared when a pick becomes invalid; it's only hidden by `validPicks`. Example: QA is 5/8 and the host picks 5. QA re-votes to 8/13, so the pick is hidden. QA then goes back to 5/8, and the panel shows 5 selected again without the host clicking anything. The arithmetic label limits the harm. Also, if a custom T-shirt mapping gives two sizes the same points, both deck buttons highlight together.
**Fix:** In an effect keyed on `statuses`, drop picks that are no longer valid. Give the deck buttons distinct identities, for example by tracking the selected option label.

### IN-05: A client cached from before the deploy gets a generic "Invalid finalize_estimate payload"

**File:** `shared/socket-schemas.ts:452-455`
**Issue:** The strict schema rejects `{ estimate }` from a browser still running the pre-Phase-63 bundle. The host sees "Invalid finalize_estimate payload" and doesn't know to reload. This was intentional (the contract test pins it), but nothing tells the user what to do.
**Fix:** Optionally detect the `estimate` key in the handler wrapper and answer "Your game is out of date. Reload the page."

### IN-06: `TeamAgreementBadge` styles map is typed too loosely

**File:** `client/src/components/game/discussion/TeamAgreementBadge.tsx:18`
**Issue:** `Record<string, string>` loses the check that every non-absent `TeamStatus` has a style. A new status would render `className="... undefined"`.
**Fix:** `const STYLES: Record<Exclude<TeamStatus, 'absent'>, string> = { ... }`.

### IN-07: The Finalize button can be clicked twice and show an error toast

**File:** `client/src/components/game/discussion/TeamFinalizePanel.tsx:76-84`
**Issue:** `handleFinalize` doesn't guard against a second click. A double click sends two `finalize_estimate` events. The second arrives in `next_level` and shows the host "The estimate can only be finalized during team discussion." The old buttons behaved the same way, but this is the new single path.
**Fix:** Keep a local `submitting` flag that disables the button after the first emit, and reset it when `statuses` changes.

---

_Reviewed: 2026-12-16_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
