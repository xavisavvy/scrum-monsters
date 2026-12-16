# Phase 63: Per-team Consensus - Context

**Gathered:** 2026-12-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Developers and QA each reach their own consensus, and each team's value is recorded per ticket: the Developers' value is the development estimate, the QA value is the QA sub-task estimate on the same ticket. The ticket's single number (`CompletedTicket.storyPoints`) becomes the **sum** of the team values. Every consumer of that number (victory totals, Copy Results, team stats) follows the same rule. Host finalize, the discussion screen and the result screens change to match. A lobby with only one team keeps working as one shared value.

Not in scope: new estimation modes, new settings, Simple-mode screens (Phase 57 fills the Phase 55 slots), and any combat change. `storyPoints` has no combat reader today.

</domain>

<decisions>
## Implementation Decisions

### Combined ticket value
- **D-01: The ticket's number is the sum of the team values.** Developers 5 + QA 8 = 13. A 5/5 agreement now records **10**, not 5 as before. Each team's own value is still stored in `teamBreakdown.developers/qa.consensusScore`. A team that didn't take part on the ticket (D-12) adds nothing. A one-team lobby records that team's value alone (success criterion 3).
- **D-02: Every consumer uses the same number.** Victory "Total Story Points", the per-ticket and victory Copy Results text, and `server/teamStatsManager.ts` (`totalStoryPoints`, L45) all read the summed `storyPoints`. The Dev and QA split totals on the victory screen (Phase 55 D-09) keep summing each team's own `consensusScore`.
- **D-03: Team-stats accuracy compares each player to their own team's value.** In `teamStatsManager.ts` (~L200), `finalScore` becomes that team's consensus value (or the host's pick for that team), not the combined sum. With a sum, the combined number would almost never match anyone's vote.

### Agreement rule
- **D-04: A ticket is agreed when every team that took part has internal consensus.** In `computeDiscussionAgreement`, drop the cross-team equality `devScoreValues[0] === qaScoreValues[0]`. `teamsAgree` means every participating team in the reveal roster has consensus. That is what starts the auto-advance countdown. It then matches the reveal-time `roundConsensus` rule, which is already per team.
- **D-05: Partial agreement waits.** While one team agrees and another is split, no countdown runs. **Advance Now stays disabled until all participating teams agree.** On a split, the host's only way forward is the per-team finalize (D-07).
- **D-06: No lobby setting for the old "both teams must match" rule.** Teams that want one number put everyone on one team, as the user said on 2026-12-12.

### Host finalize on a split
- **D-07: The host picks a value only for each team that is split.** A team that agreed keeps its value, locked, and the host cannot override it. Example: Dev agreed on 3, QA split 5 vs 8. The host picks QA's value, and the ticket records 3 + the pick.
- **D-08: The choices for a split team are only the numbers that team voted.** QA voted 5 and 8, so the buttons are 5 and 8. This is today's "only voted values" rule, applied per team instead of to the union of both teams.
- **D-09: A team whose members all voted "?" needs a host pick from any deck value.** This is today's all-"?" escape hatch (ESTM-05), applied per team. The ticket waits for that pick.
- **D-10: Finalize controls are team rows plus one Finalize button.** The discussion screen shows a "Developers" row and a "QA" row in team colours. An agreed team shows its locked value; a split team shows its pick buttons. After the picks, one button shows the arithmetic, e.g. "Finalize ticket: 3 + 5 = 8", and closes the ticket. There are no instant per-team closes. The `finalize_estimate` payload changes from one `estimate` to per-team values. Update the shared type, the zod schema in `shared/socket-schemas.ts` and the server validation together.

### What the screens show
- **D-11: Ticket-complete line.** Replace "Final Score: N Story Points" with "Dev 5 + QA 8 = 13 Story Points" under the existing Dev and QA blocks. In a one-team lobby, show just that team's value as the total.
- **D-12: A team that didn't vote at all is skipped.** This is a team with members at reveal but no votes of any kind, for example after a timeout. It doesn't block the countdown, shows N/A, and adds 0. This is distinct from all-"?" (D-09).
- **D-13: Copy Results keeps the Phase 55 D-08 format.** The format stays "{title} - Developers voted X QA voted Y, with a combined sprint value of Z", with Z now the sum. The victory text still ends "Total Story Points: N".
- **D-14: Discussion shows each team's agreement status.** Each team block gets a small badge, "Agreed: 3" or "Split", so everyone can see which team still needs to settle.
- **D-15: One-team lobby hides the missing team's block** on the result screens (TicketResultRow, victory list and totals), instead of showing an N/A column.

### Gap closure (added 2026-12-16 after verification)
- **D-16: When no team is taking part at finalize, the host picks one value for the ticket.** This is the all-skipped case, where voters left or became spectators after the reveal. The host picks one deck value. It is recorded as the ticket's `storyPoints`, and every team shows N/A with `participated: false`. Each skipped team still adds 0 of its own (D-12). This replaces the earlier per-team deck pick for skipped teams (review WR-04), which invented a value for each team.
- **D-17: When teams already agree at reveal, auto-advance waits for the team attack.** With autoAdvance on, the discussion countdown at reveal starts only after the consensus team-attack countdown has completed and the attack has landed. The attack therefore always hits the current ticket's boss, and auto-advance takes about 15 s instead of 5 s. Closing the ticket early with Advance Now keeps its existing behaviour (user decision, 2026-12-16, plan-check warning on 63-08).

### Claude's Discretion
- Exact badge styling, copy for the finalize rows, and where the summed line sits, within the Phase 55 UI-SPEC conventions.
- Whether `hostFinalize` gets a new name or signature, and how `closeTicket` receives per-team picks.
- How to fold the duplicated agreement logic in `client/src/components/game/Discussion.tsx` (`hasConsensus`, L5-12 of the component body) into one shared helper, or drive it from server state.
- The new copy for the "Finalize with a voted value:" heading.
- Consensus rewards (XP, combo ultimate, stats) already fire from the per-team reveal rule (`roundConsensus`). Keep them exactly once per round (ESTM-03), and don't add a second reward at discussion agreement.

### Folded Todos
- **"Make it clear what the discussion Finalize buttons set"** (`.planning/todos/pending/2026-12-14-clarify-discussion-finalize-buttons.md`). From live prod feedback on 2026-12-14: the host saw the union of Dev and QA votes as plain buttons with no team attribution and couldn't tell what a click set. D-07 to D-10 replace these buttons with per-team rows, which resolves the todo. Update any e2e selectors that match "Finalize with a voted value". Move the todo to done when the phase ships.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Spec and origin
- `.planning/phases/53-estimation-extraction-per-ticket-timeout/deferred-items.md`: the original per-team consensus spec (user, 2026-12-12). It lists the 7 places that change; its open questions are answered by D-01 to D-15 above.
- `.planning/ROADMAP.md` § "Phase 63: Per-team Consensus": goal and the 4 success criteria.
- `.planning/todos/pending/2026-12-14-clarify-discussion-finalize-buttons.md`: the folded todo.

### Prior phase decisions that constrain this one
- `.planning/phases/53-estimation-extraction-per-ticket-timeout/53-CONTEXT.md`: EstimationManager owns consensus (D-01), exactly-once rewards (D-06, ESTM-03), the reveal roster for late joiners (D-16), and the truthful `teamBreakdown` (D-22).
- `.planning/phases/55-victory-phase-screens/55-CONTEXT.md`: the one shared `TicketResultRow` (D-04, "so Phase 63 has one place to change"), the Copy Results format (D-08), and victory section order with the Dev/QA split (D-09).
- `.planning/phases/55-victory-phase-screens/55-UI-SPEC.md`: copy and visual conventions for the end screens.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `computeTeamScores` (`server/domains/EstimationManager.ts` ~L114): already per team. It treats "?" votes as voters that don't count toward agreement, skips a team with no number votes, and computes `roundConsensus` per team. This is the model for D-04.
- `TicketResultRow` (`client/src/components/game/endScreens/TicketResultRow.tsx`): the single place for the Dev and QA blocks, the "Final Score" line (L117) and the victory total (L142).
- `formatResults.ts` (`client/src/components/game/endScreens/`): Copy Results text and the `sumStoryPoints` / per-team sums.

### Established Patterns
- **Server owns the rule.** `computeDiscussionAgreement` (L163) is the server's agreement check. The client's `Discussion.tsx` recomputes `hasConsensus` with the old cross-team equality, and that copy must change with it (or go).
- **Socket payloads are validated with zod** in `shared/socket-schemas.ts` (`FinalizeEstimatePayloadSchema`, L730), and typed in `shared/gameEvents.ts` (`finalize_estimate`, L345).
- **Characterization tests pin the old cross-team rule** (`server/estimation.consensus.characterization.test.ts`, `server/domains/EstimationManager.test.ts`). Update them deliberately, with a comment pointing at D-04, and don't just delete the cases.

### Integration Points
- `EstimationManager.closeTicket` (L246): computes `storyPoints = finalEstimate ?? agreedScore` and builds `teamBreakdown`. It moves to the sum and accepts the per-team picks.
- `EstimationManager.hostFinalize` (L446) and `server/websocket.handlers.ts` (~L367-400): finalize validation and the refusal messages.
- Countdown start/stop (`EstimationManager` ~L389-400): driven by `agreement.teamsAgree`.
- `server/teamStatsManager.ts` L45 (story-point totals) and ~L200 (accuracy baseline, D-03).
- `client/src/components/game/Discussion.tsx`: the finalize buttons (~L95-110), team blocks (~L165-190) and the Advance Now state.
- Tests: `client/src/components/game/Discussion.test.tsx`, the end-screen tests, and `websocket.handlers.test.ts`.

</code_context>

<specifics>
## Specific Ideas

- The user's real team gives each ticket one value for development plus a separate point value for the QA sub-task. That is why the values are kept apart and summed (deferred-items.md).
- The finalize button shows its arithmetic, e.g. "Finalize ticket: 3 + 5 = 8", so the host can see what will be recorded.
- From the prod feedback: Dev voted 3, 3, 3 and QA voted 5, 8. After this phase, Dev shows "Agreed: 3", QA shows "Split" with 5 and 8 to pick from, and Advance Now is disabled.

</specifics>

<deferred>
## Deferred Ideas

None. The discussion stayed within the phase scope.

### Reviewed Todos (not folded)
The todo matcher also flagged these. They matched on generic keywords ("game", "lobby", "live") and are not about per-team consensus, so they stay pending for their own work:
- Fix haste/slow afterimages that stay on screen after jumping or flying
- HIGH PRIORITY: Stop the game choking weaker machines
- Smooth lobby movement when walking and jumping together
- Rebalance spectator minion damage
- Add a saved volume control and default it to 75%
- Investigate WebGL context losses
- Log the reason whenever the server sends game_error
- Make boss HP visibly drop during battle
- Let hosts promote another player to host and add co-hosts
- Re-sync active spell effects when a player rejoins a lobby

</deferred>

---

*Phase: 63-per-team-consensus*
*Context gathered: 2026-12-15*
