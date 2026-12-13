# Phase 53 walkthrough (UAT, visual)

- **Reviewed:** the 3 human-verification items in [53-HUMAN-UAT.md](53-HUMAN-UAT.md), run as a visual walkthrough
  (per the 2026-12-09 preference), after the code-review fixes (`cab07c8`..`7e6846d`).
- **Date:** 2026-12-12 (local afternoon).
- **Players:** Preston (host, Warrior, Developers) in the built-in browser pane; Mira (Cleric, QA Engineers) in a
  separate Playwright browser so the two players don't share localStorage.
- **Server:** `dev-inmemory` on :5002 (`.claude/launch.json`), in-memory storage. Lobby `CNRMAK` "Phase 53 UAT",
  tickets UAT-1..UAT-4. Lobby settings: estimation timer on, 2 minutes; auto-advance on consensus on.
- **Stops:** 5.

## Dev-data setup

| What | How | Undo |
|------|-----|------|
| Lobby `CNRMAK` with two players and four tickets | Created through the UI | In-memory: gone when the dev server stops |

## Stops

| # | Screen | Route / how to reach | Feedback | Outcome |
|---|--------|----------------------|----------|---------|
| 1 | Ticket 1 battle, timer on | Host creates lobby, enables timer (2 min), Begin Battle | None | Pass: TIMER box top-left counting down from 2:00 (01:46 at screenshot); server log `Round begun ... timeoutMs: 120000` |
| 2 | Ticket 2 battle, countdown reset | UAT-1 revealed by timeout (Preston 3, Mira no vote), Mira updates to 3 in discussion, consensus auto-advance, Next Level | Downed carry-over is intended (user) | Pass: no timer during discussion; ticket 2 timer fresh at 01:58, roundId 2, timeoutMs 120000; yellow under 60 s |
| 3 | Split-vote discussion, combat quiet | UAT-2: Preston 2, Mira 8, reveal `all_voted`; 30 s sampled; Preston changes to 8 | Consensus should be per team, not across teams (user) | Pass for the phase: boss HP 2217/2592 unchanged over 30 s, no combat log lines, no timer in discussion; ticket closed `reason: consensus`, 8 points. Feedback: Deferred to Phase 63 ([deferred-items.md](deferred-items.md)) |
| 4 | Timer off, no countdown | Host turns timer off, next ticket starts | | |
| 5 | Mid-battle joiner (ESTM-06) | A third player joins while voting is open | | |

## Notes

- **Downed state carries into the next ticket (by design).** Preston was downed during UAT-1 and was still
  `💀 DOWN` when UAT-2 began (both clients agreed). The user confirmed on 2026-12-12 that this is intended: it forces
  healers to revive, or the rest of the team to win the ticket. Not a finding.
- UAT-1 was revealed by the voting timeout, not by both players voting: Mira had not voted when the 2:00 ran out
  (server log `Round revealed ... reason: "timeout", voted: 1, total: 2`). The timeout path is covered as a result.
- UAT-2's first timeout found no votes and re-armed for another 2:00 (`Voting timeout re-armed: no votes yet`); the
  client timer restarted with it.
- **Feedback (user, 2026-12-12): consensus should be per team.** Today, with both teams present, the discussion
  countdown starts only when Developers agree, QA agree, *and* the two values are equal
  (`computeDiscussionAgreement` in `server/domains/EstimationManager.ts`). That cross-team equality predates
  Phase 53: it is a faithful port of `GameState.checkDiscussionConsensus` (line 1464 at base `e6b1426`). The
  reveal-time `roundConsensus` is already per team, so the two rules disagree today.
