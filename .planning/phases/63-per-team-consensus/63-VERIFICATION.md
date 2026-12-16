---
phase: 63-per-team-consensus
verified: 2026-12-16T00:00:00Z
status: gaps_found
score: 3/4 roadmap success criteria verified (SC-1 partial)
overrides_applied: 0
gaps:
  - truth: "SC-1: With both teams present, the discussion countdown starts when each team agrees internally, even if the two teams' values differ"
    status: partial
    reason: "The countdown starts only from the update_discussion_vote handler (websocket.ts:856) and advanceNow. EstimationManager.revealRound never calls evaluateDiscussion. If every team already agrees at reveal (for example Dev 5,5,5 and QA 8,8, which D-04 now counts as agreement), no countdown starts. A re-submit of the same vote is rejected as 'unchanged', so nothing can trigger it. The client shows 'Consensus Reached! Auto-advancing soon...' even when autoAdvance is off. Team changes and disconnects during discussion also never re-evaluate. The old rule had the same hole, but the new per-team rule makes agreement at reveal the common case."
    artifacts:
      - path: "server/domains/EstimationManager.ts"
        issue: "revealRound (about L559-630) sets phase and revealRoster but never calls evaluateDiscussion"
      - path: "client/src/components/game/Discussion.tsx"
        issue: "L115-118 shows 'Auto-advancing soon...' regardless of estimationSettings.autoAdvance"
    missing:
      - "Call this.evaluateDiscussion(lobbyId) at the end of revealRound, after the phase and roster are set"
      - "Re-evaluate on team change and disconnect while in discussion"
      - "Show 'Auto-advancing soon' only when autoAdvance is on; otherwise 'Every team agreed. The host can advance.'"
      - "Add a test: both teams agree at reveal with autoAdvance on, so the countdown starts without any discussion vote"
deferred: []
---

# Phase 63: Per-team Consensus Verification Report

**Phase Goal:** Developers and QA each reach their own consensus and each team's value is recorded, so a ticket can carry a development estimate and a QA sub-task estimate.
**Status:** gaps_found (one partial truth, one-line fix). Initial verification.

## Success criteria

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Countdown starts when each team agrees internally, even if values differ | PARTIAL (gap) | The mid-discussion path is verified: `computeDiscussionAgreement` (EstimationManager.ts ~L173) no longer compares across teams. It uses `allParticipatingAgreed` from `shared/teamConsensus.ts`, so Dev 5 + QA 3 agrees. `evaluateDiscussion` starts the countdown only when `autoAdvance` is on, which is the existing D-20 gate. The at-reveal path is not covered: `revealRound` never calls `evaluateDiscussion`. See Gaps. |
| 2 | Each closed ticket shows both teams' values and the combined value is the sum | VERIFIED | `closeTicket` sets `storyPoints = sumTeamValues(values)` and writes `teamBreakdown.{developers,qa}.consensusScore`. `TicketResultRow` renders "Dev X + QA Y = total" and uses `ticket.storyPoints` as the total. The unit and component tests pass. |
| 3 | A one-team lobby still works as one shared value | VERIFIED | An absent team gets status `absent` and no pick, so `sumTeamValues` returns that team's value alone. `present:false` hides the missing team in `TicketResultRow` and `VictoryScreen` (D-15). The tests cover it. |
| 4 | Copy Results, team stats and victory totals use the same rule | VERIFIED for Copy Results and victory totals. Team stats are unit-level only (see Scope). | `formatResults.ts` reads `ticket.storyPoints` (the sum) and `sumStoryPoints`. `VictoryScreen` shows the total from the same sum. `teamStatsManager.ts` L48 reads the closed ticket's `storyPoints` (D-02) and L203 uses the team's own `consensusScore` (D-03). |

**Scope note (team stats):** D-02/D-03 are proven only by unit tests on static `teamStatsManager` methods. The live path is unwired until Phase 62. This is not claimed as live-observable behavior.

## Decision coverage (CONTEXT D-01..D-15)

| Decision | Status | Evidence |
|----------|--------|----------|
| D-01 sum | Met | `closeTicket` + `sumTeamValues` |
| D-02 same number everywhere | Met (team stats unit-only) | `formatResults`, `VictoryScreen`, `teamStatsManager` L48 |
| D-03 accuracy against own team | Met (unit-only) | `teamStatsManager` L203 |
| D-04 per-team agreement | Met in the vote path; at-reveal start missing (gap) | `teamConsensus.ts`, `computeDiscussionAgreement` |
| D-05 Advance Now waits | Met | Disabled until `allParticipatingAgreed` (Discussion.tsx); server `advanceNow` needs `agreedScore` |
| D-06 no lobby setting | Met | No setting was added |
| D-07 pick only for split teams | Met | `hostFinalize` loop: locked teams refuse a different pick |
| D-08 voted values only | Met | `votedValues.includes(pick)` |
| D-09 all-"?" deck pick | Met | `kind === 'deck'` with `isValidEstimationScore` |
| D-10 team rows + one Finalize button; payload and schema changed | Met | `TeamFinalizePanel`, strict `FinalizeEstimatePayloadSchema {developers?, qa?}`, `gameEvents.ts`, handler |
| D-11 "Dev 5 + QA 8 = 13" | Met | `TicketResultRow` |
| D-12 non-voting team adds 0 | Met for normal cases; WR-04 edge below | `skipped` never blocks when another team participates |
| D-13 Copy Results format | Met | `formatTicketResult` format unchanged, Z = sum |
| D-14 agreement badge | Met | `TeamAgreementBadge` |
| D-15 hide missing team | Met | `present` flag, `TicketResultRow`, `VictoryScreen` |

Folded todo "Finalize with a voted value" is gone from the client. The test file asserts the old heading is absent. I did not find the todo file in `pending/` or `done/`. Confirm that the orchestrator's move happened.

## Verification run

- `npx tsc --noEmit`: clean.
- `npx vitest run` on the server domains, consensus characterization, discussionFinalize, teamStatsManager, shared and client game component suites: 77 files, 1319 tests, all pass.
- 63-03 and 63-06 were landed together (b58c985 is not independently green) by user decision. I judged the final tree, which is green.

## Review warnings, judged against the code

- **WR-02 (a gap, see above).** I confirmed it: the only `evaluateDiscussion` callers are `update_discussion_vote` (websocket.ts:856) and `advanceNow`. This one counts against SC-1.
- **WR-04 (nobody-voted fallback): Warning, not a blocker.** `getPickKind` turns skipped teams into `deck` picks only when no team participates. Then the host must pick a value for every skipped team, and both are recorded as participated. D-12 says a non-voting team adds 0. A reveal with no voters is blocked (timeout re-arm and `no_votes`), so this state needs voters to leave or switch to spectators after reveal, which is rare. Without a fallback the host could not close the ticket. CONTEXT does not say how to handle an all-skipped ticket, so the exact rule (one pick vs. one per team) needs a user decision. It does not break SC-1 to SC-4 in normal use.
- **WR-01 (client vs. server roster): Warning.** The client computes statuses from `lobby.teams`; the server uses the reveal roster. A narrow case (a team emptied after reveal, plus a late joiner on the other team) leaves the host's Finalize unable to succeed. It is rare and recoverable (the joiner leaves). A fix is advised before wide use.
- **WR-03 (AsyncAPI still documents `{estimate}`): Warning.** `specs/asyncapi.yaml` is stale, so external consumers would get rejected. No runtime effect.
- Info items IN-01 to IN-07 are code quality only. Latent IN-03 (accuracy 0 when a team has no value) is unreachable until Phase 62.

## Anti-patterns

No TBD/FIXME/XXX markers were checked beyond the review's files. I found no stubs: the panel, badge and manager logic are substantive and wired into `Discussion.tsx` and the handlers.

## Gaps Summary

One real gap blocks a clean pass: SC-1 is not fully met because agreement already present at reveal never starts the countdown. It is a small, localized fix plus a test and a copy tweak. WR-01, WR-03 and WR-04 are warnings that need triage (WR-04 needs a product decision).

---

_Verified: 2026-12-16_
_Verifier: Claude (gsd-verifier)_
