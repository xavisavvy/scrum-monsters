---
created: 2026-12-14T18:20:00.000Z
title: Make it clear what the discussion Finalize buttons set
area: ui
files:
  - client/src/components/game/Discussion.tsx:95-110
  - client/src/components/game/Discussion.tsx:165-190
  - server/websocket.handlers.ts:375-400
---

> **Target phase: 63 (Per-team Consensus), NOT 55.1.** Phase 63 rebuilds this
> screen for per-team values. When running discuss-phase for 55.1, list this
> todo as reviewed, not folded (the matcher scores it high for every phase).

## Problem

Feedback from a live prod game on 2026-12-14. On the Team Discussion screen,
the host sees "Finalize with a voted value:" followed by plain buttons
(e.g. `3` `5` `8`). Developers and QA Engineers voted differently (devs: 3, 3,
3; QA: 5, 8), and it is not clear what clicking a number changes: the
developers' estimate, QA's, or the whole ticket.

What it actually does: `finalize_estimate` sets **one** final estimate for the
whole ticket (`EstimationManager.hostFinalize`). The buttons are the union of
dev and QA votes (`uniqueVotedValues = new Set([...devScores, ...qaScores])`,
`Discussion.tsx:96`), with no team attribution. Nothing on screen says the
choice is ticket-wide, or which team proposed each value.

## Solution

TBD. Options (pick in UI review):
1. Reword the heading to say what is being set, e.g. "Set the ticket's final
   estimate (applies to both teams):".
2. Label each button with who voted for it, e.g. `3 · Dev ×3`, `5 · QA ×1`,
   `8 · QA ×1`, or a small Dev/QA chip in each team's colour, so the host can
   see each team's position at a glance.
3. After a value is clicked, confirm the result ("Ticket estimated at 5"), if
   the next screen doesn't already make it obvious.
4. Wording only, no change in what the button does, unless we decide teams
   should get separate final estimates (that would be a game-design change, not
   this fix).

Keep within the existing Discussion phase UI-SPEC copy conventions, and update
any e2e selectors that match the "Finalize with a voted value" text.

## Resolution

Resolved by Phase 63 (Per-team Consensus, D-07..D-10, D-14): the discussion screen now shows a Developers row and a QA row in team colours with each team's status badge; an agreed team shows its locked value, a split team offers only its own votes, and one button states the arithmetic it records (e.g. 'Finalize ticket: 3 + 5 = 8'). No e2e selector matched the old 'Finalize with a voted value' text.
