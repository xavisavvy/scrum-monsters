# Phase 63: Per-team Consensus - Research

**Researched:** 2026-12-16
**Domain:** Server estimation rule (EstimationManager), finalize socket contract, Discussion and end-screen UI (TypeScript, Socket.IO, zod 4, React, Vitest)
**Confidence:** HIGH (all findings come from reading this repo's code; no new libraries are involved)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
(Copied from `.planning/phases/63-per-team-consensus/63-CONTEXT.md`, D-01..D-15.)

**Combined ticket value**
- **D-01: The ticket's number is the sum of the team values.** Developers 5 + QA 8 = 13. A 5/5 agreement now records **10**, not 5 as before. Each team's own value is still stored in `teamBreakdown.developers/qa.consensusScore`. A team that didn't take part on the ticket (D-12) adds nothing. A one-team lobby records that team's value alone (success criterion 3).
- **D-02: Every consumer uses the same number.** Victory "Total Story Points", the per-ticket and victory Copy Results text, and `server/teamStatsManager.ts` (`totalStoryPoints`, L45) all read the summed `storyPoints`. The Dev and QA split totals on the victory screen (Phase 55 D-09) keep summing each team's own `consensusScore`.
- **D-03: Team-stats accuracy compares each player to their own team's value.** In `teamStatsManager.ts` (~L200), `finalScore` becomes that team's consensus value (or the host's pick for that team), not the combined sum. With a sum, the combined number would almost never match anyone's vote.

**Agreement rule**
- **D-04: A ticket is agreed when every team that took part has internal consensus.** In `computeDiscussionAgreement`, drop the cross-team equality `devScoreValues[0] === qaScoreValues[0]`. `teamsAgree` means every participating team in the reveal roster has consensus. That is what starts the auto-advance countdown. It then matches the reveal-time `roundConsensus` rule, which is already per team.
- **D-05: Partial agreement waits.** While one team agrees and another is split, no countdown runs. **Advance Now stays disabled until all participating teams agree.** On a split, the host's only way forward is the per-team finalize (D-07).
- **D-06: No lobby setting for the old "both teams must match" rule.** Teams that want one number put everyone on one team, as the user said on 2026-12-12.

**Host finalize on a split**
- **D-07: The host picks a value only for each team that is split.** A team that agreed keeps its value, locked, and the host cannot override it. Example: Dev agreed on 3, QA split 5 vs 8. The host picks QA's value, and the ticket records 3 + the pick.
- **D-08: The choices for a split team are only the numbers that team voted.** QA voted 5 and 8, so the buttons are 5 and 8. This is today's "only voted values" rule, applied per team instead of to the union of both teams.
- **D-09: A team whose members all voted "?" needs a host pick from any deck value.** This is today's all-"?" escape hatch (ESTM-05), applied per team. The ticket waits for that pick.
- **D-10: Finalize controls are team rows plus one Finalize button.** The discussion screen shows a "Developers" row and a "QA" row in team colours. An agreed team shows its locked value; a split team shows its pick buttons. After the picks, one button shows the arithmetic, e.g. "Finalize ticket: 3 + 5 = 8", and closes the ticket. There are no instant per-team closes. The `finalize_estimate` payload changes from one `estimate` to per-team values. Update the shared type, the zod schema in `shared/socket-schemas.ts` and the server validation together.

**What the screens show**
- **D-11: Ticket-complete line.** Replace "Final Score: N Story Points" with "Dev 5 + QA 8 = 13 Story Points" under the existing Dev and QA blocks. In a one-team lobby, show just that team's value as the total.
- **D-12: A team that didn't vote at all is skipped.** This is a team with members at reveal but no votes of any kind, for example after a timeout. It doesn't block the countdown, shows N/A, and adds 0. This is distinct from all-"?" (D-09).
- **D-13: Copy Results keeps the Phase 55 D-08 format.** The format stays "{title} - Developers voted X QA voted Y, with a combined sprint value of Z", with Z now the sum. The victory text still ends "Total Story Points: N".
- **D-14: Discussion shows each team's agreement status.** Each team block gets a small badge, "Agreed: 3" or "Split", so everyone can see which team still needs to settle.
- **D-15: One-team lobby hides the missing team's block** on the result screens (TicketResultRow, victory list and totals), instead of showing an N/A column.

### Claude's Discretion
- Exact badge styling, copy for the finalize rows, and where the summed line sits, within the Phase 55 UI-SPEC conventions.
- Whether `hostFinalize` gets a new name or signature, and how `closeTicket` receives per-team picks.
- How to fold the duplicated agreement logic in `client/src/components/game/Discussion.tsx` (`hasConsensus`, L5-12 of the component body) into one shared helper, or drive it from server state.
- The new copy for the "Finalize with a voted value:" heading.
- Consensus rewards (XP, combo ultimate, stats) already fire from the per-team reveal rule (`roundConsensus`). Keep them exactly once per round (ESTM-03), and don't add a second reward at discussion agreement.

### Deferred Ideas (OUT OF SCOPE)
None. (Reviewed-not-folded todos: haste/slow afterimages, weak-machine perf, lobby movement, spectator minion damage, volume control, WebGL context loss, game_error logging, boss HP drop, promote host/co-hosts, spell re-sync on rejoin.) Not in scope: new estimation modes, new settings, Simple-mode screens (Phase 57), any combat change.

### Folded Todo
`.planning/todos/pending/2026-12-14-clarify-discussion-finalize-buttons.md` is resolved by D-07..D-10. Move it to done when the phase ships.
</user_constraints>

<phase_requirements>
## Phase Requirements

No REQ-IDs are mapped. The spec is `deferred-items.md` plus D-01..D-15; the roadmap success criteria are used as the requirements.

| ID | Description | Research Support |
|----|-------------|------------------|
| SC-1 | Countdown starts when each participating team agrees internally, values may differ | `computeDiscussionAgreement` rewrite (Pattern 1); `evaluateDiscussion` needs no logic change |
| SC-2 | Each closed ticket shows both teams' values; combined value is the confirmed sum | `closeTicket` sum + new `teamBreakdown` fields; `TicketResultRow` (Pattern 4) |
| SC-3 | One-team lobby = one shared value | Shared helper marks the other team `absent`; sum has one term; D-15 hides its block |
| SC-4 | Copy Results, team stats and victory totals use the same rule | Blast-radius table below; team stats is dead code in live play (Pitfall 1) |
</phase_requirements>

## Summary

The change is smaller and more contained than the CONTEXT suggests, because there is one server writer of `CompletedTicket.storyPoints` (`EstimationManager.closeTicket`, L256-273) and all client readers take the number straight from `ticket.storyPoints` (`formatResults.ts`, `TicketResultRow.tsx`). Switching to a sum therefore needs no client change to the totals: once `closeTicket` stores the sum, Victory "Total Story Points", Copy Results Z and the compact-row total are already correct. The Dev/QA split tiles keep summing `consensusScore`. The real work is (a) the agreement rule, (b) the per-team `finalize_estimate` contract, (c) the Discussion rebuild, and (d) giving the result screens enough data to tell "team absent" (hide, D-15) from "team skipped" (N/A, D-12), which `teamBreakdown.participated` cannot do today.

Three findings change the plan. First, **the client has no server-derived agreement state**: `lobby.consensusCountdown` is never sent as a fine-grained event, and `Discussion.tsx` recomputes agreement locally from `players[].currentScore` (which the `estimation:votes_revealed` and `estimation:discussion_vote_updated` handlers keep in sync). The cheapest correct fix is one pure helper in `shared/` imported by both the server and `Discussion.tsx`, so no new wire event is needed. Second, **`teamStatsManager` is unreachable in live play**: `playerPerformanceMap` is only filled by `trackPlayerPerformance`, which only the unimported `server/socketHandlers.ts` calls (comment at `gameState.ts` L714-717). Its `lobby.currentTicket?.storyPoints` also reads `JiraTicket.storyPoints` (never set) and `currentTicket` has already advanced to the next ticket when `discussion_ended` fires. D-02/D-03 can only be satisfied by changing the source to `lobby.completedTickets.at(-1)`. Third, **several tests pin behaviour that D-12 deliberately flips**, notably the G7J5W0 case ("one team has no vote, so Advance Now refuses") now closes with the voting team's value.

**Primary recommendation:** Add `shared/teamConsensus.ts` (pure per-team status function, roster-filterable). Have `computeDiscussionAgreement`, `closeTicket`, `hostFinalize` and `Discussion.tsx` all call it. Change `finalize_estimate` to `{ developers?: number; qa?: number }` carrying picks only for teams that are not already agreed. Store the sum in `storyPoints` and add a `present` flag per team to `teamBreakdown`.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Per-team agreement rule (agreed/split/unsure/skipped/absent) | API / Backend (`shared/` pure fn, called by `EstimationManager`) | Browser (same fn for display only) | Server owns the rule and closes tickets; the client renders from the same function so there is no second rule |
| Countdown start/stop, Advance Now gate | API / Backend (`EstimationManager.evaluateDiscussion`, `advanceNow`) | Browser (disabled state) | Server is authoritative; client only mirrors the gate |
| Finalize validation (locked teams, voted-only picks, deck for all-"?") | API / Backend (`hostFinalize`) | Browser (offers only valid buttons) | Never trust client; server re-derives statuses at close time |
| Sum rule and `CompletedTicket` record | API / Backend (`closeTicket`) | — | Single writer of `storyPoints` and `teamBreakdown` |
| Wire contract (`finalize_estimate`) | Shared (`gameEvents.ts` type + `socket-schemas.ts` zod) | API (handler) | Contract lives in `shared/`, validated at the `on()` gateway |
| Discussion team rows, badges, arithmetic button | Browser (`Discussion.tsx`) | — | Presentation of server-derived statuses |
| Result lines, hiding absent team, totals | Browser (`TicketResultRow`, `VictoryScreen`, `formatResults`) | — | Read `completedTickets` from `session:phase_changed` |
| Team stats accuracy baseline | API / Backend (`teamStatsManager`) | — | Server-only (and currently unreachable) |

## Standard Stack

No new dependencies. Everything uses the existing stack.

| Library | Version | Purpose | Source |
|---------|---------|---------|--------|
| zod | ^4.6.7 | `FinalizeEstimatePayloadSchema` | [VERIFIED: package.json] |
| vitest | ^5.1.2 (happy-dom) | server/shared/client tests | [VERIFIED: package.json, vitest.config.ts] |
| @testing-library/react | existing | `Discussion.test.tsx` style | [VERIFIED: Discussion.test.tsx imports] |
| socket.io | existing | `finalize_estimate` transport | [VERIFIED: server/websocket.ts] |

**Installation:** none.

## Package Legitimacy Audit

No external packages are installed by this phase. Slopcheck is not applicable.

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
 reveal (battle -> discussion)                       discussion
 ------------------------------                      ----------------------------------------------------
 submit_score / timeout / force                      update_discussion_vote (player)
        |                                                   |
        v                                                   v
 revealRound --computeTeamScores--> roundConsensus   updateDiscussionVote -> emit estimation:discussion_vote_updated
        |   (per team, UNCHANGED: rewards once)             |                         |
        |   stores revealRoster                              v                         v
        v                                            evaluateDiscussion         client store: players[].currentScore
 estimation:votes_revealed x team                           |                         |
                                                            v                         v
                                          shared/teamConsensus.ts  <-----------  Discussion.tsx (same fn)
                                          per team: agreed | split | unsure | skipped | absent
                                                            |
                         every participating team agreed? --+-- no --> clear countdown (D-05)
                                                            |
                                                           yes --> start countdown (autoAdvance) / enable Advance Now
                                                                         |
 host: finalize_estimate {developers?, qa?} -> zod -> handleFinalizeEstimate -> hostFinalize(picks)
        validate per team: agreed=locked, split=voted value, unsure=deck, skipped/absent=reject
                                                            |
                                                            v
                                     closeTicket(picks?) : values = agreed value ?? pick
                                     storyPoints = SUM(values of participating teams)
                                     teamBreakdown.{team} = { participated, present, consensusScore }
                                                            |
              estimation:discussion_ended { finalEstimate = sum }  +  session:phase_changed { completedTickets }
                                                            |
                    TicketCompleteScreen / VictoryScreen / formatResults read ticket.storyPoints (already the sum)
```

### Recommended Project Structure

```
shared/
├── teamConsensus.ts            # NEW: pure per-team status + sum; used by server AND client
└── teamConsensus.test.ts       # NEW
server/domains/EstimationManager.ts   # computeDiscussionAgreement, closeTicket(picks), hostFinalize(picks)
server/websocket.handlers.ts          # handleFinalizeEstimate + FINALIZE_REJECTIONS
server/websocket.ts                   # on('finalize_estimate', ...) type
server/teamStatsManager.ts            # source from completedTickets.at(-1)
client/src/components/game/Discussion.tsx
client/src/components/game/endScreens/{TicketResultRow.tsx,formatResults.ts,VictoryScreen.tsx}
```

### Blast radius (every reader/writer of the number)

| Site | Today | Change |
|------|-------|--------|
| `EstimationManager.closeTicket` L248-286 | single writer: `storyPoints = finalEstimate ?? agreedScore`; `participated = exists && numberVotes>0`; `consensusScore` = team consensus or undefined | writer of the sum; `closeTicket(lobbyId, picks?)` |
| `EstimationManager.hostFinalize` L447-467 | one `estimate` checked against union of voted numbers | per-team picks |
| `computeDiscussionAgreement` L164-193 | cross-team equality (L182) | D-04 |
| `advanceNow` L434-441 | `agreement.agreedScore === undefined` gate | gate stays, `agreedScore` now means the sum |
| `estimation:discussion_ended.finalEstimate` (`eventTypes.ts` L175, `ClientEventEmitter` L194, `gameEvents.ts` L473) | = storyPoints | keep, now the sum. Consumers: item award listener ignores the value; client handler is seq-guard only [VERIFIED: grep] |
| `shared/gameEvents.ts` L149-155 `CompletedTicket` | `{participated, consensusScore?}` per team | add `present`; see Pattern 3 |
| `shared/gameEvents.ts` L353 `finalize_estimate`; `socket-schemas.ts` L450, L618, L742; `websocket.ts` L1280 | `{estimate:number}` | `{developers?, qa?}` |
| `formatResults.ts` L12, L17 | reads `ticket.storyPoints` | no code change needed (already the sum); L26-27 `sumTeamStoryPoints` keeps summing `consensusScore` |
| `TicketResultRow.tsx` L94-95, L113-119, L142 | two blocks, "Final Score", compact total | D-11, D-15 |
| `VictoryScreen.tsx` L41-43, L80, L84-93, L141 | total from `sumStoryPoints`; Dev/QA tiles | hide absent team tile (D-15) |
| `TicketCompleteScreen.tsx` L55 | `formatTicketResult` + row | no change beyond row |
| `teamStatsManager.ts` L45-46, L200 | reads `lobby.currentTicket?.storyPoints` | Pitfall 1 |
| `gameState.ts` L714-721 | `discussion_ended` -> `updateTeamCompetitionStats` | dead path (no-op) |
| `Discussion.tsx` L82-111, L140, L172-189, L203, L243 | local cross-team `hasConsensus`, union finalize buttons | rebuild |
| `e2e/helpers/solo-battle.ts` L97 | `getByRole('button', {name: 'Advance Now (Host)'})` | keep this exact accessible name; a disabled button is fine (Playwright waits for actionable) |
| e2e text "Finalize with a voted value" | **no e2e matches** [VERIFIED: grep of e2e/ and tests/] | todo's e2e-selector note is moot; only unit tests match it |

Other `storyPoints` hits are fixtures only (`ticketProgression.test.ts` L23, `TicketCompleteScreen.test.tsx`, `VictoryScreen.test.tsx`, `formatResults.test.ts`, `TicketResultRow.test.tsx`). `JiraTicket.storyPoints?` (`gameEvents.ts` L142, `socket-schemas.ts` L168) is a different, unused field. `CompletedTicket` is not persisted to Postgres and not in any REST type [VERIFIED: `completedTickets` grep in server/shared].

### Pattern 1: One pure per-team status function (server and client)

**What:** `shared/teamConsensus.ts` exports `computeTeamStatuses(players, opts)`. Input: `{id, team, currentScore?}[]` already filtered to the reveal roster (server) or `currentLobby.players` (client). Output per team (`developers`, `qa`):

```ts
export type TeamStatus = 'agreed' | 'split' | 'unsure' | 'skipped' | 'absent';
export interface TeamAgreement {
  status: TeamStatus;
  value?: number;          // agreed value
  votedValues: number[];   // unique, ascending, numbers only (D-08 button source)
}
// absent  : no roster member on that team (one-team lobby, D-15)
// skipped : members, zero votes of any kind (D-12), never blocks, adds 0
// unsure  : >=1 vote, all "?" (D-09), blocks until host picks any deck value
// agreed  : numeric votes all equal ("?" voters ignored, as in computeTeamScores)
// split   : numeric votes differ
export function sumAgreedValues(values: Array<number | undefined>): number | undefined;
export function allParticipatingAgreed(t: {developers: TeamAgreement; qa: TeamAgreement}): boolean;
// = at least one team in {agreed,split,unsure} AND none of them is split/unsure
```

`teamsAgree` = `allParticipatingAgreed`. `agreedScore` (rename to `combinedScore` if the planner prefers) = sum of agreed values, undefined when not agreed. Keep `computeTeamScores` untouched: it drives `roundConsensus` and rewards (ESTM-03).

**Why shared:** Today `Discussion.tsx` L85-96 duplicates the server rule and drifted into "must match across teams". The client already has everything it needs (`players[].currentScore` is kept current by `estimation:votes_revealed` L301 and `estimation:discussion_vote_updated` L356 in `eventHandlers.ts`). A new fine-grained event is not needed, and would add an ordering/sequence hazard with the existing seq guard.
**Roster note:** pass `players` pre-filtered by the reveal roster on the server (`computeDiscussionAgreement` already does this at L166). A late joiner can never hold a vote (`updateDiscussionVote` rejects `joined_mid_ticket`; `beginRound` clears votes only for non-spectators at round start), so the client's unfiltered list gives the same statuses. Derive team presence from `players[].team`, not `lobby.teams` (the client rebuilds `teams` from `players` anyway). One consequence: the existing test "no teams means no agreement" (EstimationManager.test.ts L763-767) empties `lobby.teams` but leaves `players`; it must be rewritten to remove players.

### Pattern 2: `finalize_estimate` contract and validation

```ts
// shared/gameEvents.ts
finalize_estimate: (data: { developers?: number; qa?: number }) => void;
// shared/socket-schemas.ts (zod 4)
export const FinalizeEstimatePayloadSchema = z.object({
  developers: z.number().optional(),
  qa: z.number().optional(),
});
```

- **Client sends picks only for teams that are `split` or `unsure`.** An agreed team is locked (D-07); omit its key. `{}` is legal when every team already agrees (equivalent to Advance Now).
- **Server `hostFinalize(lobbyId, playerId, picks)`** re-derives statuses from the roster and checks each team:
  - `split`: pick required, must be in `votedValues` -> else `invalid_estimate`; missing -> `pick_required`.
  - `unsure`: pick required, must satisfy `isValidEstimationScore` -> else `not_on_deck`; missing -> `pick_required`.
  - `agreed`: no pick allowed. Recommended: accept a pick equal to the agreed value (stale-UI race: another player re-votes while the host's finalize is in flight), reject any different value with `team_locked`. [ASSUMED - discretion; strict reject is also valid]
  - `skipped` / `absent`: any pick -> `team_locked` (message: that team has nothing to set).
  - Zero participating teams and no deck-needing team (everyone voted nothing, or only spectators): refuse. See Open Question 1.
- Extend `HostFinalizeResult.reason` with `pick_required | team_locked`, extend `FINALIZE_REJECTIONS` (`websocket.handlers.ts` L370-375). It is typed `as const` and indexed by `result.reason`, so TypeScript enforces exhaustiveness. Existing message strings are pinned by tests ("Pick one of the values your team voted for." -> becomes team-specific, "Pick a value from the estimation deck."); update tests with the copy.
- Order of checks stays: `not_in_discussion`, `not_host` (via `canPerform(lobby, playerId, 'run_round')`, co-hosts allowed), then picks.
- A stale browser tab still sending `{estimate}` fails the zod gateway with "Invalid finalize_estimate payload" (`websocket.ts` L325-332). Acceptable: client and server ship in the same deploy. Note it for the verification checklist.
- Update the handler's `data` type in `handleFinalizeEstimate` (L384) and the `on('finalize_estimate', (data: {estimate:number}) ...)` annotation (`websocket.ts` L1280); prefer `z.infer`/`FinalizeEstimatePayload` (already exported at `socket-schemas.ts` L618). `shared/clientEventSchemas.contract.test.ts` exists; run it after the change.
- Log line `socketLogger.info({ lobbyId, estimate: data.estimate }, ...)` (L400) must log the picks.

### Pattern 3: `closeTicket` and `teamBreakdown`

`closeTicket(lobbyId, picks?: {developers?: number; qa?: number})`:
1. `agreement = computeDiscussionAgreement(lobby, roster)`.
2. Per team value = agreed value, else `picks[team]` (validated by `hostFinalize`, but `closeTicket` must also refuse if a participating team has neither; the countdown tick calls `closeTicket(lobbyId)` with no picks).
3. `storyPoints = sum of values of participating teams`; `undefined` -> `warn` and `return false` (keeps the "never close without points" guard; this protects the victory totals from NaN, see the Advance Now history in `gameState.discussionFinalize.test.ts` L195-205).
4. Record:

```ts
teamBreakdown: {
  developers: { participated: v.developers !== undefined, present: dev.status !== 'absent', consensusScore: v.developers },
  qa:         { participated: v.qa !== undefined,         present: qa.status  !== 'absent', consensusScore: v.qa },
}
```

   `participated` becomes "recorded a value" (true for a host-picked split/all-"?" team too). This keeps `TeamBlock` and `sumTeamStoryPoints` working unchanged. `consensusScore` is now the agreed value or the host's pick; it is `undefined` only when skipped/absent. The D-22 "undefined for a split team" comment and its three tests (EstimationManager.test.ts L822-860) are superseded by D-07; update them deliberately with a D-07 comment.
5. `present` is new and optional on the type (`present?: boolean`) so old fixtures compile; consumers treat `undefined` as present. Derive it from the roster, not `lobby.teams` (today L264-265 uses live `lobby.teams`, which would make a post-reveal joiner on an empty team look like an N/A column instead of an absent one).
6. `reason = picks applied ? 'host_finalized' : 'consensus'` for the `discussion_ended` emit; `finalEstimate` field = the sum.
7. Keep the commit-phase-before-side-effects ordering and the try/catch wrappers exactly as they are (WR-01 exactly-once tests).

### Pattern 4: Discussion screen

- Compute `const teams = computeTeamStatuses(currentLobby.players)` and `allAgreed = allParticipatingAgreed(teams)`; delete the local `devConsensus`/`qaConsensus`/`hasConsensus`/`uniqueVotedValues` block (L85-99). Reuse `devConsensus`-style green highlighting from `teams.developers.status === 'agreed'`.
- Badges (D-14): `Agreed: {value}` / `Split` / `All unsure` / `No votes` in each team card title row. Do not rely on colour alone (UI-SPEC L181): text is the signal.
- Advance Now: render for `canRunRound` always, `disabled={!allAgreed}` (D-05). Keep the visible text `Advance Now (Host)` exactly (e2e helper). Keep the "Consensus Reached! Auto-advancing soon..." line only when `allAgreed`; consider hiding "Auto-advancing" wording when `estimationSettings.autoAdvance` is false (pre-existing inaccuracy, optional).
- Finalize area (only when `canRunRound && !allAgreed`): one row per team with status `agreed` (locked value, no buttons), `split` (buttons from `votedValues`), `unsure` (deck buttons, reuse the existing `getScoringOptions` + `isValidEstimationScore` filter and `toSubmittedScore`, L104-111); `skipped`/`absent` rows are not shown (or a muted "No votes: adds 0" for skipped). Selection state is local `{developers?: number, qa?: number}`; clear a team's pick when its status or `votedValues` no longer contains it (re-votes arrive live). One button: `Finalize ticket: 3 + 5 = 8` (one team: `Finalize ticket: 5`), disabled until every `split`/`unsure` team has a pick, emits only the picks for split/unsure teams. Keep `min-h-[44px]` touch targets (UI-SPEC L47).
- Existing helpers to reuse: `getScoringOptions`, `getScoreDisplayText`, `toSubmittedScore` (`@/lib/estimationScale`). Note the current buttons label a tshirt-scale voted value as raw points; leave as is unless the planner wants display text.

### Pattern 5: Result screens

- `TicketResultRow` detail: keep the two `TeamBlock`s but skip a block when `breakdown?.present === false` (D-15). Replace L116-120 with a line like `Dev 5 + QA 8 = 13 Story Points` (accent yellow only for the number per UI-SPEC L98; Label for "Dev"/"QA" in team colours). One present team: show only that team's value as the total (`5 Story Points`). A skipped team (present, not participated): show `QA N/A` in the grey chip and omit it from the arithmetic (`Dev 5 = 5`? prefer `Dev 5 + QA N/A = 5`, discretion). Derive the total from `ticket.storyPoints`, not by re-summing on the client.
- Compact variant: hide the absent team's chip the same way; the big number stays `ticket.storyPoints`.
- `VictoryScreen`: show a team's tile only if any ticket has that team `present !== false` (D-15). If both tiles hide/one shows, adjust the `grid-cols-2` so a single tile does not look broken.
- `formatTicketResult` (D-13) needs no change: it already prints `consensusScore ?? 'N/A'` and `storyPoints`.
- Fixtures in `TicketResultRow.test.tsx`, `VictoryScreen.test.tsx` (`sp` helper, L45), `formatResults.test.ts`, `TicketCompleteScreen.test.tsx` use `storyPoints` inconsistent with team scores (e.g. `storyPoints: 5` with dev 5 / qa 3). Make them consistent (sum) or the new "Dev 5 + QA 3 = 5" line reads wrong in assertions.

### Anti-Patterns to Avoid
- **Re-deriving the sum on the client** (second source of truth). Read `ticket.storyPoints`.
- **A second reward at discussion agreement.** Rewards stay in `revealRound` (`roundConsensus`). `closeTicket` must still emit exactly one `discussion_ended` (item awards).
- **Using `lobby.teams` for presence** on the server or in the shared helper (diverges from the roster and from the client's rebuilt `teams`).
- **Using `participated` to mean "team had members"** (that is what `present` is for).
- **Letting `closeTicket` store `NaN`/`undefined` points** when no team has a value.
- **Deleting characterization cases** instead of updating them (CONTEXT: update deliberately with a D-04 comment).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Per-team agreement on the client | A second copy in `Discussion.tsx` | `shared/teamConsensus.ts` | The current duplicate already drifted from the server; one function ends that |
| Payload validation | Manual `typeof` checks in the handler | zod `FinalizeEstimatePayloadSchema` via the existing `on()` gateway (`websocket.ts` L312-333) | Gateway already rate-limits, validates and answers `invalid_payload` |
| Score validity | New deck lists | `isValidEstimationScore` (`shared/gameEvents.ts` L671) | Already covers all scales, tshirt mapping, NaN/Infinity |
| Permission check | Host id compare | `canPerform(lobby, id, 'run_round')` | Covers co-hosts (coHostPermissions tests) |
| Real-time sync of statuses | New `estimation:*` event | Existing `discussion_vote_updated` + shared fn | Votes already mirror to clients; statuses are a pure function of votes |

**Key insight:** every status the UI shows is a pure function of per-player `currentScore` and team, which the client already holds. Add the function once, not a wire event.

## Runtime State Inventory

Not a rename/migration phase. Included only because `CompletedTicket` changes shape:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `completedTickets` lives only on the in-memory `Lobby`; not in Postgres/Drizzle schema, not in `api-types.generated.ts` [VERIFIED: grep] | None. `present?` is optional so old in-flight lobbies at deploy time still render |
| Live service config | None | None |
| OS-registered state | None | None |
| Secrets/env vars | None | None |
| Build artifacts | None | None |

In-flight lobbies during a deploy lose state anyway (server restart); tickets without `present` are treated as present.

## Common Pitfalls

### Pitfall 1: Team stats are unreachable and read the wrong object
**What goes wrong:** D-02/D-03 name `teamStatsManager.ts` L45 and L200, but `updateTeamCompetitionStats` is a no-op in live play: `playerPerformanceMap` is filled only by `trackPlayerPerformance`, called only from the unimported `server/socketHandlers.ts` (`gameState.ts` L714-717 comment, confirmed by grep). Even if it ran, `lobby.currentTicket?.storyPoints` is `JiraTicket.storyPoints` (never set), and `closeTicket` has already moved `currentTicket` to the next ticket (L296) before `discussion_ended` fires.
**How to avoid:** Implement D-02/D-03 against `lobby.completedTickets.at(-1)`: `totalStoryPoints += closed.storyPoints` (D-02, literal) and in `calculatePerformanceData` use `closed.teamBreakdown[team].consensusScore` as `finalScore` (D-03). Add unit tests that call the static methods directly (no live path exists). Do not try to wire `trackPlayerPerformance` (that is Phase 62's dead-code sweep).
**Warning signs:** a test that passes only because `currentTicket.storyPoints` is hand-set.

### Pitfall 2: D-12 flips existing "refuses" tests
**What goes wrong:** `gameState.discussionFinalize.test.ts` L208-212 ("refuses when one team has no vote") and the client test "shows the host the voted values" (`Discussion.test.tsx` L89-110, Dev never voted, host QA voted 3) encode the old rule. Under D-12 the no-vote team is skipped and QA's 3 is agreed, so Advance Now closes with 3 and no finalize UI shows.
**How to avoid:** Rewrite those cases deliberately: skipped + agreed closes; to test host finalize use a split team or an all-"?" team. Also `gameState.discussionFinalize.test.ts` L100-112 (finalize 3 with Dev no vote -> expects `developers.participated:false`, still true under the new rule since skipped, but now reachable via `{}`), L117-125, L255-282 (spectator host, all-"?" dev -> now `{developers: 5}`), and L286-342 (reward ordering; `finalEstimate: 3` unchanged for one-team/skipped cases, but 8 with dev 8 + qa 3 becomes 11).
**Warning signs:** green tests that still send `{estimate: n}`; the zod gateway would reject them, but the handler is called directly in these tests, so they would fail only at type-check.

### Pitfall 3: 5/5 now records 10
**What goes wrong:** every test asserting `storyPoints: 5` after all-5 votes with two teams now sees 10. Affected: `EstimationManager.test.ts` L795-801 (also `finalEstimate: 5` in the emit), L995, L1124, L1133 (`closeTicket ignores a post-reveal joiner`: only QA present -> stays 5), L1156-1158, `gameState.discussionFinalize.test.ts` L233, L242 (devVote 3 + host 3 -> 6), L270, `estimation.consensus.characterization.test.ts` L273-276, `estimation.characterization.test.ts` (finalize helper L77-78 used at L122, 156, 170, 186, 252 and others), `ticketProgression.test.ts` (fixture only).
**How to avoid:** update expected values with a `D-01` comment; do not loosen to `toBeGreaterThan`.

### Pitfall 4: Absent vs skipped
**What goes wrong:** `participated:false` today covers three different things (no members, no votes, all "?"). D-12 (N/A chip) and D-15 (hide) need them apart; the all-"?"+pick case must read as participated.
**How to avoid:** the `present` flag plus `participated = recorded a value` (Pattern 3). Test all four combinations at `closeTicket` and in `TicketResultRow`.

### Pitfall 5: Stale finalize picks (race with live re-votes)
**What goes wrong:** the host selects QA 5, then a QA player re-votes and QA becomes agreed on 8 (or the voted set changes). The client sends a pick that is now locked or not voted.
**How to avoid:** client clears picks when status/`votedValues` change; server rejects (or tolerates an equal-to-agreed pick, see Pattern 2) and tells the host via `game_error`. Test both sides.

### Pitfall 6: Countdown start/stop with partial agreement
**What goes wrong:** Dev agreed, QA skipped -> countdown starts; a QA player then votes split -> countdown must clear. `evaluateDiscussion` already clears when `!teamsAgree` (L401-403); it only needs the new `teamsAgree`. A countdown tick that fires `closeTicket(lobbyId)` after agreement was lost returns false and clears (L428); keep that.
**How to avoid:** tests: skipped team votes mid-countdown (clears), split team re-votes to agreement mid-discussion (starts), `autoAdvance` off (no countdown, Advance Now enabled).

### Pitfall 7: Client `lobby.teams` vs `players`
**What goes wrong:** `Discussion.tsx` renders vote cards from `currentLobby.teams.*` while the new statuses use `players`. The event handlers re-derive `teams` from `players`, so they agree, but test fixtures set them independently (Discussion.test.tsx fixtures put the same objects in both).
**How to avoid:** derive statuses from `teams.developers` / `teams.qa` arrays in the client (they carry `currentScore`) or from `players`, and keep fixtures consistent. Pick one and use it in both the helper call and the card list.

### Pitfall 8: Naming lint and PR scope
`npm run lint:names` must stay green (do not reintroduce the retired product name in new copy/tests). PR titles allow only scopes `auth/game/ui/api/db/infra/deps/ci` (use `game` for server/shared, `ui` for client) [CITED: MEMORY pr-title-scopes; CLAUDE.md commit rules].

## Code Examples

### Status function sketch (pure, shared)

```ts
// shared/teamConsensus.ts (sketch; no I/O, no imports from server)
type P = { id: string; team: string; currentScore?: number | '?' };
export function computeTeamAgreement(players: readonly P[], team: 'developers' | 'qa'): TeamAgreement {
  const members = players.filter(p => p.team === team);
  if (members.length === 0) return { status: 'absent', votedValues: [] };
  const votes = members.filter(p => p.currentScore !== undefined);
  if (votes.length === 0) return { status: 'skipped', votedValues: [] };
  const nums = votes.map(p => p.currentScore).filter((s): s is number => typeof s === 'number');
  if (nums.length === 0) return { status: 'unsure', votedValues: [] };
  const unique = [...new Set(nums)].sort((a, b) => a - b);
  return unique.length === 1
    ? { status: 'agreed', value: unique[0], votedValues: unique }
    : { status: 'split', votedValues: unique };
}
```

Source: derived from `computeTeamScores` (EstimationManager.ts L115-150) so "?" voters are ignored for agreement exactly as today.

### closeTicket sum core (sketch)

```ts
const values = {
  developers: dev.status === 'agreed' ? dev.value : picks?.developers,
  qa: qa.status === 'agreed' ? qa.value : picks?.qa,
};
// a participating team (agreed|split|unsure) without a value => refuse
const needs = (t: TeamAgreement, v?: number) => ['agreed','split','unsure'].includes(t.status) && v === undefined;
if (needs(dev, values.developers) || needs(qa, values.qa)) return false;
const parts = [values.developers, values.qa].filter((v): v is number => v !== undefined);
if (parts.length === 0) return false;
const storyPoints = parts.reduce((a, b) => a + b, 0);
```

### Discussion finalize button label

```tsx
const parts = (['developers','qa'] as const).filter(t => teams[t].status !== 'skipped' && teams[t].status !== 'absent');
const vals = parts.map(t => teams[t].status === 'agreed' ? teams[t].value : picks[t]);
const ready = vals.every(v => v !== undefined);
const label = ready ? `Finalize ticket: ${vals.join(' + ')}${vals.length > 1 ? ` = ${sum}` : ''}` : 'Pick a value for each team';
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Cross-team equality gates the countdown (port of `checkDiscussionConsensus`) | Every participating team agrees internally | This phase (D-04) | Matches reveal-time `roundConsensus`; removes the rule disagreement noted in deferred-items.md |
| One ticket value picked by host from the union of votes | Per-team values, host picks only for split/unsure teams, ticket = sum | This phase | Resolves the 2026-12-14 todo |

**Deprecated/outdated in this phase:** `agreedScore` meaning "the shared value"; `HostFinalizeResult` single-estimate semantics; `FINALIZE_REJECTIONS.invalid_estimate` copy "your team".

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Accept a finalize pick equal to an agreed team's value (race tolerance) instead of rejecting every pick for a locked team | Pattern 2 | Low. Strict rejection is also compliant with D-07; only changes error frequency |
| A2 | Zod 4 `z.number()` rejects Infinity/NaN by default (also covered by `isValidEstimationScore`'s `Number.isFinite`) | Pattern 2 | None in practice; server-side check is authoritative |
| A3 | `present` should be derived from the reveal roster, not live `lobby.teams` | Pattern 3 | Low; a post-reveal joiner on an empty team could otherwise show a stray N/A block |
| A4 | Team stats `totalStoryPoints` for both teams gets the full summed value (literal D-02) | Pitfall 1 | Low; code is unreachable in live play today. User may prefer per-team values (see Open Question 2) |

## Open Questions (RESOLVED)

1. **Zero participating teams (nobody voted at all, or only spectators present) in discussion.**
   - What we know: reveal needs at least one vote (`forceReveal` `no_votes`, timeout re-arm), so a normal reveal always has one participating team. Today a spectator host can finalize any deck value when nobody voted a number (ESTM-05).
   - What's unclear: the state where no team is participating (e.g. the only voters left or moved to spectators) and what finalize should do.
   - Recommendation: if no team is participating but at least one team is `skipped`, treat all skipped teams as needing a deck pick so the lobby can never deadlock; if none is present at all, refuse with the deck message and leave the lobby in discussion (it cannot occur from a normal reveal). Needs a unit test either way.
   - RESOLVED: 63-01 (`getPickKind` gives every skipped team pick kind 'deck' when no team participates, unit-tested in `shared/teamConsensus.test.ts`) and 63-03 (`hostFinalize` requires a deck pick per skipped team, and refuses a lobby with nobody on Developers or QA with `no_teams`, leaving it in discussion).

2. **Team stats: each team's `totalStoryPoints` gets the full combined sum (D-02 literal) while accuracy uses own-team values (D-03).**
   - What's unclear: whether the user intended per-team totals to be own-team values.
   - Recommendation: follow D-02 literally (it is locked) and note in the plan that the path is unreachable; do not expand scope.
   - RESOLVED: 63-02 follows D-02 literally (each team's `totalStoryPoints` adds `completedTickets.at(-1).storyPoints`) and D-03 (accuracy against the team's own `consensusScore`), tested on the static methods only; the plan records that the path is not live until Phase 62.

3. **Badge copy for `unsure` and `skipped` teams** is not in D-14 (only "Agreed: N" and "Split"). Recommendation: "All unsure" and "No votes" (discretion area).
   - RESOLVED: 63-05 `TeamAgreementBadge` uses "Agreed: N", "Split", "All unsure" (all '?') and "No votes" (skipped), and renders no badge for an absent team.

## Environment Availability

Step 2.6 skipped (no external dependencies: code/test changes only; Node, Vitest and Playwright already in the repo).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ^5.1.2, happy-dom (server, shared and client tests in one config) [VERIFIED: package.json, vitest.config.ts] |
| Config file | `vitest.config.ts` |
| Quick run command | `npx cross-env NODE_ENV=test vitest run <file>` (CLAUDE.md shows `npx vitest run <file>`; `cross-env NODE_ENV=test` matches `npm test` and the Phase 53 plans) |
| Full suite command | `npm test` (plus `npm run check` for types and `npm run lint`, `npm run lint:names`) |
| E2E | `npm run test:e2e` (Playwright); only `e2e/helpers/solo-battle.ts` touches discussion (Advance Now button) |

### Phase Requirements -> Test Map

| Decision | Behavior | Test Type | Automated Command | File |
|----------|----------|-----------|-------------------|------|
| D-04 | `teamsAgree` true when each participating team agrees on different values; false when any is split | unit | `npx vitest run server/domains/EstimationManager.test.ts -t "computeDiscussionAgreement"` | exists, update L743-746 |
| D-04/D-05 | countdown starts on per-team agreement; cleared when a team splits; none while partial; autoAdvance off starts none | unit (fake timers) | `... EstimationManager.test.ts -t "consensus countdown"` | exists, add cases |
| D-05 | `advanceNow` false on partial agreement (one agreed, one split) and true when all agree | unit | `... -t "Advance Now"` | exists (L1102 case flips to true: 5 vs 3 now agrees) |
| D-01 | closeTicket stores the sum; 5/5 = 10; one-team = that value; `finalEstimate` on `discussion_ended` = sum | unit | `... -t "closeTicket"` | exists, update L795-801, L995, L1124 |
| D-12 | no-vote team skipped: closes with other team's value, `participated:false`, `present:true` | unit | new case in `EstimationManager.test.ts` + `gameState.discussionFinalize.test.ts` | update L208-212 deliberately |
| D-15 | absent team: `present:false` | unit | new case | new |
| D-07/D-08 | host picks only for split team, voted values only, agreed team locked; pick recorded as that team's `consensusScore` | unit | `... -t "hostFinalize"` | exists, rewrite signature |
| D-09 | all-"?" team needs deck pick; non-deck value -> `not_on_deck`; ticket waits (no pick -> `pick_required`) | unit | `... -t "hostFinalize"` and `gameState.discussionFinalize.test.ts -t "nobody gave a number"` | exists, rewrite |
| D-10 | zod schema accepts `{developers?, qa?}`, rejects `{estimate}`, strings, extra garbage | unit | `npx vitest run shared/socket-schemas.test.ts shared/clientEventSchemas.contract.test.ts` | exists, add cases |
| D-10 | handler refusal messages incl. new reasons; picks logged; permissions (co-host ok, player refused) | unit | `npx vitest run server/websocket.handlers.test.ts server/coHostPermissions.test.ts` | check file name (`websocket.handlers.test.ts` referenced in CONTEXT); update `hostFinalize(...)` call at coHostPermissions L90 |
| D-06 | no setting added | n/a | review check: `shared/socket-schemas.ts` settings unchanged | - |
| shared helper | statuses for absent/skipped/unsure/agreed/split, `"?"` ignored, unique sorted values | unit | `npx vitest run shared/teamConsensus.test.ts` | new (Wave 0) |
| D-14, D-10 | Discussion badges, team rows, locked value, voted-only buttons, deck for all-"?", arithmetic label, button disabled until picks complete, emits only needed picks, Advance Now disabled until all agree, picks cleared on re-vote | component | `npx vitest run client/src/components/game/Discussion.test.tsx` | exists, rewrite finalize describe blocks (L68-170) |
| D-11, D-15 | "Dev 5 + QA 8 = 13 Story Points"; one-team shows single value; absent block hidden, skipped shows N/A | component | `npx vitest run client/src/components/game/endScreens/TicketResultRow.test.tsx` | exists, update |
| D-02, D-13 | victory total, split tiles (absent tile hidden), Copy text Z is the sum, ends "Total Story Points: N" | component/unit | `npx vitest run client/src/components/game/endScreens/VictoryScreen.test.tsx client/src/components/game/endScreens/formatResults.test.ts client/src/components/game/endScreens/TicketCompleteScreen.test.tsx` | exist, make fixtures consistent |
| D-02/D-03 | team stats total uses summed value from `completedTickets.at(-1)`; accuracy vs own team's value | unit (static methods) | `npx vitest run server/teamStatsManager.test.ts` | new (no test file exists today) |
| ESTM-03 | rewards exactly once; no new reward at agreement | integration | `npx vitest run server/estimation.consensus.characterization.test.ts` | exists; keep green, update only storyPoints values and the `finalize` helper |
| e2e smoke | solo battle still closes via "Advance Now (Host)" | e2e | `npx playwright test e2e/battle.spec.ts` (needs running stack; not a unit gate) | exists, unchanged |

### Sampling Rate
- **Per task commit:** the single test file(s) the task touches (commands above).
- **Per wave merge:** `npx cross-env NODE_ENV=test vitest run server shared client/src/components/game` plus `npm run check`.
- **Phase gate:** `npm test`, `npm run check`, `npm run lint`, `npm run lint:names` green before `/gsd:verify-work`.

### Wave 0 Gaps
- [ ] `shared/teamConsensus.ts` and `shared/teamConsensus.test.ts` (the shared helper must exist before server and client tasks)
- [ ] `server/teamStatsManager.test.ts` (no coverage today)
- [ ] Type changes first (`CompletedTicket.present?`, `finalize_estimate` type, zod schema) so downstream tasks type-check; the zod/contract tests are the earliest red/green signal
- [ ] Shared test fixtures: a `makeLobby` variant with `devVote/qaVote` combos is already in `EstimationManager.test.ts` (L23-50); reuse, do not duplicate

## Security Domain

`security_enforcement` is not set in `.planning/config.json` (treated as enabled).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Socket identity already from `socket.data.playerId` |
| V3 Session Management | no | unchanged |
| V4 Access Control | yes | `canPerform(lobby, playerId, 'run_round')` in `hostFinalize`; identity from the authenticated socket, never the payload (see the H-2 comment at `websocket.ts` L1066-1075) |
| V5 Input Validation | yes | zod `FinalizeEstimatePayloadSchema` at the `on()` gateway; plus server-side `isValidEstimationScore` and voted-value membership; picks for locked/absent teams rejected |
| V6 Cryptography | no | n/a |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Non-host forges a finalize / overrides an agreed team | Elevation / Tampering | `canPerform` check first; agreed team locked server-side (D-07) regardless of client UI |
| Out-of-scale, NaN or huge pick inflates the sum and victory totals | Tampering | `isValidEstimationScore` for deck picks; voted-set membership for split picks (T-53-19 / M-1 precedent) |
| Pick for a team that did not vote (injects a value) | Tampering | `skipped`/`absent` -> `team_locked`; never record a value for a team without a vote |
| Closing a ticket with no value (undefined/NaN totals) | Tampering / DoS of UI | `closeTicket` refuses when no participating team has a value (existing guard, kept) |
| Error text leaking ids or lobby codes | Info disclosure | Keep `FINALIZE_REJECTIONS` static strings with no ids (existing comment L369) |
| Rapid duplicate finalize (double close) | Tampering | Existing phase-commit-before-side-effects ordering and `'discussion'` guard (WR-01) |

## Sources

### Primary (HIGH confidence, this repo at HEAD 1e5aa4f)
- `server/domains/EstimationManager.ts` (whole file): `computeTeamScores`, `computeDiscussionAgreement`, `closeTicket`, `evaluateDiscussion`, `advanceNow`, `hostFinalize`, `revealRound`
- `server/websocket.handlers.ts` L369-405; `server/websocket.ts` L312-333 (gateway), L844-863, L1066-1105, L1275-1282
- `shared/gameEvents.ts` L95-155, L340-353, L460-476, L671-693; `shared/socket-schemas.ts` L450, L618, L742
- `server/teamStatsManager.ts`; `server/gameState.ts` L551-577, L714-721; `server/domains/index.ts` L346-357; `server/events/{eventTypes,ClientEventEmitter}.ts`
- `client/src/components/game/Discussion.tsx`; `client/src/components/game/endScreens/{TicketResultRow,formatResults,VictoryScreen}.tsx/.ts`; `client/src/lib/socket/eventHandlers.ts` L295-375
- Tests: `server/domains/EstimationManager.test.ts`, `server/gameState.discussionFinalize.test.ts`, `server/estimation.consensus.characterization.test.ts`, `server/estimation.characterization.test.ts`, `server/coHostPermissions.test.ts`, `client/src/components/game/Discussion.test.tsx`
- `e2e/helpers/solo-battle.ts`; grep of `e2e/` and `tests/` for finalize/Advance Now/storyPoints
- `.planning/phases/63-per-team-consensus/63-CONTEXT.md`, `53-estimation-extraction-per-ticket-timeout/deferred-items.md`, `55-victory-phase-screens/55-UI-SPEC.md`, `.planning/ROADMAP.md` Phase 63, the folded todo

### Secondary / Tertiary
- None. No external sources were needed; the phase uses no new library.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH (no change)
- Architecture: HIGH (all code paths read directly; one writer of `storyPoints`)
- Pitfalls: HIGH for test and dead-code findings (grep-verified); MEDIUM for UI race handling (design recommendation)

**Research date:** 2026-12-16
**Valid until:** 2027-01-15 or until Phase 55.1 / 62 touch `Discussion.tsx`, `TicketResultRow.tsx` or `teamStatsManager.ts`
