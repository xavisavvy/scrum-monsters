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
| Lobby `CNRMAK` with three players (Juno joined at Stop 5) and four tickets | Created through the UI | Done: dev server stopped 2026-12-12, so the in-memory lobby is gone |

## Stops

| # | Screen | Route / how to reach | Feedback | Outcome |
|---|--------|----------------------|----------|---------|
| 1 | Ticket 1 battle, timer on | Host creates lobby, enables timer (2 min), Begin Battle | None | Pass: TIMER box top-left counting down from 2:00 (01:46 at screenshot); server log `Round begun ... timeoutMs: 120000` |
| 2 | Ticket 2 battle, countdown reset | UAT-1 revealed by timeout (Preston 3, Mira no vote), Mira updates to 3 in discussion, consensus auto-advance, Next Level | Downed carry-over is intended (user) | Pass: no timer during discussion; ticket 2 timer fresh at 01:58, roundId 2, timeoutMs 120000; yellow under 60 s |
| 3 | Split-vote discussion, combat quiet | UAT-2: Preston 2, Mira 8, reveal `all_voted`; 30 s sampled; Preston changes to 8 | Consensus should be per team, not across teams (user) | Pass for the phase: boss HP 2217/2592 unchanged over 30 s, no combat log lines, no timer in discussion; ticket closed `reason: consensus`, 8 points. Feedback: Deferred to Phase 63 ([deferred-items.md](deferred-items.md)) |
| 4 | Timer off, no countdown | Abandon Quest, Settings: timer off, Begin Battle (restarts at UAT-1) | | Pass: no `voting-timer` element on either client; server still arms the default safety timeout (`roundId: 3, timeoutMs: 180000`) |
| 5 | Mid-battle joiner (ESTM-06) | Preston votes 5 on UAT-1 (1 / 2), then Juno (Rogue) joins from a fresh browser context | ESTM-06 closure: pending user | Pass: Juno lands in battle on Developers; phase stays `battle` on all three clients; progress 1 / 3; log `Late joiner advanced to battle phase`, `currentPhase: battle` |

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
- Lobby Settings (timer, scale, auto-advance) open only from the pre-battle lobby screen, so turning the timer off
  mid-session needs Abandon Quest, which resets progress to ticket 1. Pre-existing UI, not Phase 53.
- With the timer off there is no countdown, but the server still auto-reveals after the default 3 minutes (Phase 53's
  "timeout on every ticket"). Nothing on screen says so while the timer is off.
