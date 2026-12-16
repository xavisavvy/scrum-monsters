---
phase: 63-per-team-consensus
plan: 10
subsystem: estimation
tags: [estimation, finalize, contract, gap-closure]
requires: [63-09]
provides:
  - "D-16 single host ticket pick when no team takes part (closes WR-04)"
affects: [shared/teamConsensus, finalize_estimate contract, EstimationManager, TeamFinalizePanel]
key-files:
  modified:
    - shared/teamConsensus.ts
    - shared/gameEvents.ts
    - shared/socket-schemas.ts
    - server/domains/EstimationManager.ts
    - server/websocket.handlers.ts
    - client/src/components/game/discussion/TeamFinalizePanel.tsx
decisions:
  - "When every present team is skipped the host sends { storyPoints }; per-team picks are refused (team_locked)"
  - "getPickKind returns 'none' for skipped teams in all cases"
metrics:
  tasks: 3
  completed: 2026-12-16
---

# Phase 63 Plan 10: Single host ticket pick (D-16) Summary

When nobody on any team voted, the host now picks one deck value for the ticket. It is recorded as `storyPoints`, and every team's `teamBreakdown` entry has `participated: false` with no `consensusScore`. The per-team deck fallback that inflated totals (WR-04) is gone.

## Commits
- aab3117 feat(api): accept a single ticket value in finalize_estimate (D-16). Added `FinalizePicks`, `needsTicketPick`, `finalizeStoryPoints` and `isFinalizeReady`, plus an optional `storyPoints` on the strict schema and the event type.
- b6c6fc0 fix(game): record one host-picked value when no team voted (D-16). `hostFinalize` and `closeTicket` handle the ticket pick. The refusals are `ticket_pick_required`, `ticket_pick_not_allowed`, `team_locked` and `not_on_deck`, each with a static message. The handler copies three keys.
- 58deb99 fix(ui): pick one ticket value when no team voted (D-16). The `getPickKind` flip, the single `finalize-row-ticket` panel row and their tests are in one commit.

## Deviations from Plan
None. The plan ran as written.

## Verification
- The pre-commit hook ran the full `npm test` on all three commits, and all passed.
- `npm run check` and `npm run lint:names` passed.
- The acceptance greps passed: no `anyParticipating ? 'none' : 'deck'` remains, `finalize-row-ticket` appears once, the old "Nobody voted. Pick any value:" copy is removed, and `Advance Now (Host)` appears once.

## Known Stubs
None.

## Self-Check: PASSED
