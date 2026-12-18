---
phase: 56-game-mode-flag-profile
plan: 06
subsystem: client-ui
tags: [client, ui, simple-mode]
requires: ["56-01"]
provides: ["SimpleTicketCard", "SimpleVoterList", "SimpleHostBar", "ScoreSubmission variant prop"]
affects: ["56-09 (composes these into SimpleScreen)"]
key-files:
  created:
    - client/src/components/game/simple/SimpleTicketCard.tsx
    - client/src/components/game/simple/SimpleVoterList.tsx
    - client/src/components/game/simple/SimpleHostBar.tsx
    - client/src/components/game/simple/simpleParts.test.tsx
  modified:
    - client/src/components/game/ScoreSubmission.tsx
    - client/src/components/game/ScoreSubmission.test.tsx
requirements-completed: [SIMPLE-02]
completed: 2026-12-18
---

# Phase 56 Plan 06: Simple screen parts Summary

Reusable, unmounted building blocks for the interim Simple screen: ticket card with safe Jira link, who-has-voted list (no vote values), a combat-free host bar, and a deck-only `simple` variant of ScoreSubmission.

## Tasks
1. Ticket card, voter list and ScoreSubmission `variant` prop. Commit 8c662407.
2. Host/co-host action bar (Force Reveal, Finalize Estimate, End Session via AbandonQuestModal). Commit 8c662407 (both tasks shipped in one commit because tests share one file).

## Decisions
- Force Reveal shows in the battle phase only. Finalize Estimate emits `advancePhaseNow` through `socket`, same as Discussion.tsx.
- The AbandonQuestModal is rendered outside the sticky nav so its z-index is not trapped in the nav stacking context.
- Controls use `min-h-[44px]`.

## Deviations from Plan
None. The only departure is that tasks 1 and 2 landed in a single commit.

## Verification
`npm run check`, eslint on touched files, `lint:estimation`, targeted tests (43 pass) and the full pre-commit suite (2353 pass) all passed.

## Known Stubs
None. Components are not mounted yet (plan 56-09 does that).

## Self-Check: PASSED
