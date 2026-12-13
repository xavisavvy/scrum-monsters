# Phase 53 deferred items

## Walkthrough feedback (user, 2026-12-12)

### Per-team consensus: Developers and QA estimate separately

**Status:** moved to its own phase, **Phase 63: Per-team Consensus** (user, 2026-12-12).

**What the user wants:**
- Consensus is per team. Developers agree among Developers, QA among QA. The two teams do **not** need the same
  value.
- Record both values. The Developers' value is the development effort; the QA value is the QA sub-task on the same
  ticket. Example from the user's own team: one value for development, plus a point value for the QA sub-task.
- Keep it adaptable, but separate by default. A team that wants one value for everything puts everyone on one team
  (Developers only, or QA only); it doesn't need both teams.

**What the code does today (unchanged by Phase 53, which only moved it):**
- `computeDiscussionAgreement` in `server/domains/EstimationManager.ts`: with both teams present, `teamsAgree`
  requires dev consensus, QA consensus **and** `devScoreValues[0] === qaScoreValues[0]`. It's a port of
  `GameState.checkDiscussionConsensus` (line 1464 at base `e6b1426`).
- The reveal-time rule (`roundConsensus` in the same file) is already per team, so the two rules disagree today.
- Each closed ticket already stores both values (`teamBreakdown.developers/qa.consensusScore`), and the victory
  screen already totals each team separately (`BattleScreen.tsx` ~L419-425).

**What needs to change:**
1. `computeDiscussionAgreement`: `teamsAgree` = every team that voted (in the reveal roster) has internal
   consensus. Drop the cross-team equality. That starts the auto-advance countdown and enables Advance Now.
2. The ticket's single `storyPoints` ("combined sprint value" in the copy text, summed into victory "Total Story
   Points"): define it when the teams differ. The natural reading of "separate efforts on one ticket" is the
   **sum** of the teams' values (Developers 5 + QA 8 = 13). That also turns today's 5/5 agreement into 10.
   **Needs the user's confirmation.**
3. `BattleScreen.tsx` OBJECTIVE COMPLETE: the "Final Score: N Story Points" line. Show both values, or the combined
   value under the new rule. Copy Results text (per ticket and victory) to match.
4. `server/teamStatsManager.ts` reads `lobby.currentTicket?.storyPoints` (L45, L200). Check it against the new
   combined value.
5. Host finalize (`hostFinalize`) picks one value today. Decide whether the host picks per team when the teams
   split.
6. Tests: the characterization tests pin the old cross-team rule
   (`server/estimation.consensus.characterization.test.ts`, `EstimationManager.test.ts`); update them deliberately.
7. Optional (only if "adaptable" calls for it): a lobby setting such as "Developers and QA must agree on one
   value", off by default, to keep the old behaviour for teams that want it.
