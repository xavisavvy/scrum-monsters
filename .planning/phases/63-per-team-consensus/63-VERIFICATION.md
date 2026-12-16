---
phase: 63-per-team-consensus
verified: 2026-12-16T20:00:00Z
status: passed
score: 4/4 roadmap success criteria verified in code, tests and the live walkthrough (all 3 human checks passed 2026-12-16)
overrides_applied: 0
re_verification:
  previous_status: gaps_found
  previous_score: 3/4
  gaps_closed:
    - "SC-1: countdown starts when every team agrees at reveal (revealRound now calls evaluateDiscussion)"
    - "WR-01/WR-03/WR-04 of the first review (server-published discussion_status, AsyncAPI, single ticket pick D-16)"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "SC-1 / D-17: two-team lobby, Auto Advance on. Dev votes 5,5, QA votes 8. Reveal."
    expected: "Screen says 'Consensus Reached! Auto-advancing soon...'. The 10 s team-attack countdown runs and the attack hits this ticket's boss first. About 5 s later (about 15 s after reveal) the ticket closes by itself as 'Dev 5 + QA 8 = 13'. It must not close before the attack lands. With Auto Advance off the copy is 'Every team agreed. The host can advance.', the attack still lands, and the ticket waits for the host."
    why_human: "Needs a running stack with timers, combat and the socket path. The unit tests mock the event bus."
  - test: "D-16: after reveal, make every voter leave or switch to Spectators while some roster member who never voted remains on a team (all-skipped)."
    expected: "Host sees one 'Ticket' row; picking 5 closes the ticket; the result shows 'Dev N/A + QA N/A = 5 Story Points'."
    why_human: "Needs a live lobby with voters changing teams after reveal."
---

# Phase 63: Per-team Consensus Re-verification Report (after gap closure 63-08..63-11)

**Phase Goal:** Developers and QA each reach their own consensus and each team's value is recorded, so a ticket can carry a development estimate and a QA sub-task estimate.
**Status:** passed. The code and tests support every success criterion, the previous SC-1 gap is closed, and all three human checks passed in the live walkthrough on 2026-12-16 (see "Human verification result" below).
**Re-verification:** Yes, after gap closure.

## Automated evidence I ran myself

- `npx tsc --noEmit`: clean.
- `npx vitest run` on server/domains, shared, client/src/components/game, the consensus characterization test and gameState.discussionFinalize: all pass (1364 tests).
- No TBD/FIXME/XXX markers in `shared/teamConsensus.ts`, `EstimationManager.ts`, `Discussion.tsx` or the `discussion/` folder.

## Success criteria

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | With both teams present, the countdown starts when each team agrees internally, even if values differ | VERIFIED in code (live timing is a manual check) | `computeDiscussionAgreement` uses per-team agreement (`allParticipatingAgreed`). **Previous gap closed:** `revealRound` now calls `evaluateDiscussion` after `session:phase_changed` (EstimationManager.ts ~L728-731), inside `guard`. `evaluateDiscussion` is also called on team change, leave and disconnect during discussion (~L861). D-17 is wired: `combat:countdown_started` and `combat:battle_complete` are subscribed in `server/domains/index.ts` L349-355 (and removed on teardown L398-399). `handleTeamAttackStarted` sets `awaitingTeamAttack` plus a 20 s safety timer guarded by `roundId`. `evaluateDiscussion` holds the countdown while `awaitingTeamAttack` is set, and `handleTeamAttackResolved` or the safety timer releases it. The "Auto-advancing soon" copy is gated on `autoAdvance`. |
| 2 | Each closed ticket shows both teams' values; combined value is the sum | VERIFIED | `closeTicket` stores `storyPoints = sumTeamValues(...)` and per-team `consensusScore`; `TicketResultRow` renders "Dev X + QA Y = total". Tests pass. |
| 3 | A one-team lobby works as one shared value | VERIFIED | An absent team gets no pick, so `sumTeamValues` returns the other team's value; `present:false` hides it in results (D-15). |
| 4 | Copy Results, team stats and victory totals use the same rule | VERIFIED for Copy Results and victory totals. Team stats are unit-test only. | `formatResults` and `VictoryScreen` use `ticket.storyPoints` (the sum). `teamStatsManager` reads that sum (D-02) and the team's own value (D-03). **Not live-observable:** `trackPlayerPerformance` is unwired until Phase 62. |

## Decisions D-01..D-17

D-01 to D-15 stand as in the previous report (unchanged, tests pass). D-04 at-reveal start is now met. D-16 (single ticket pick when no team takes part) and D-17 (auto-advance waits for the team attack) are implemented and tested, with one edge case on D-16 below.

## Review warnings, judged

- **WR-01 (all roster members left or moved to Spectators): Warning, follow-up recommended. It does not break SC-1..SC-4.** I read `needsTicketPick` (`shared/teamConsensus.ts`). It requires at least one `skipped` team. A voter who leaves or moves to Spectators makes their team `absent`, not `skipped`, so the all-absent discussion has no Advance Now, no panel, `no_teams` from `hostFinalize` and no countdown. This is a real partial miss of D-16's stated intent ("voters left or became spectators after the reveal"), because D-16 only works for the case where a never-voting roster member is still on a team. The only exit is abandon or return to lobby, so no data is corrupted and the host is never silently wrong. It needs an unusual sequence (every voter leaves, or the host facilitates as a spectator and voters drop). The fix is small: make `needsTicketPick` true whenever no team participates, and put the check before the `no_teams` refusal. Pin the test that currently asserts `needsTicketPick(st([])) === false` and add a server test. I recommend a follow-up gap-closure plan or a decision to accept it. I did not mark it a blocker because the success criteria and the normal flow are met.
- **WR-02 (stale spectator vote carries into the next ticket): Warning, mostly pre-existing.** `beginRound` skips spectators when it resets votes. SC-1 makes keeping a spectator's vote through discussion deliberate, which widens the effect. It then affects an early reveal and the scores of the next ticket only if that player switches back to a team during the next battle. It does not break SC-1..SC-4 or a D-xx decision. The fix is a one-line change (reset all players' votes at round start) and is worth taking with WR-01.
- Info items are code quality only.

## Anti-patterns

No stubs found. The panel, badge and manager logic are substantive and wired.

## Gaps Summary

No blocking gaps. The previous SC-1 at-reveal gap is **closed**. Outstanding items:
1. Two manual checks in 63-VALIDATION.md (above); the D-17 check includes the ~15 s total and "attack first" ordering.
2. Warnings WR-01 and WR-02 as follow-ups.
3. Team stats remain unit-only until Phase 62.

---

_Verified: 2026-12-16_
_Verifier: Claude (gsd-verifier)_

## Post-verification fixes (2026-12-16)

Both gap-closure re-review warnings were fixed in `1671d2c` before the live checks, at the user's request:

- **WR-01 (stuck discussion): fixed.** `needsTicketPick` now holds whenever no team takes part, including every team being absent. So when all reveal-roster members leave or move to Spectators, the host gets the single ticket pick (D-16) instead of a `no_teams` refusal. The `no_teams` reason is gone. Covered by new tests in `EstimationManager.test.ts` (all absent, and every voter moving to Spectators after the reveal), `teamConsensus.test.ts` and `TeamFinalizePanel.test.tsx`.
- **WR-02 (stale spectator vote): fixed.** `beginRound` resets every player's vote, spectators included.

## Human verification result (2026-12-16)

All three human checks passed in the browser walkthrough (`63-WALKTHROUGH.md`, `63-HUMAN-UAT.md`): agreement at reveal closed SM-1 about 15.5 s after the reveal, after the team attack; the single Ticket pick gave "Dev N/A + QA N/A = 5"; the host closed a discussion everyone had left at 8. Status moved from `human_needed` to `passed`.

Found during the walkthrough and fixed afterwards: a production event-counter reset on every new boss (`ee51866`, not Phase 63 code) and copy and display points (`7d39e23`).
