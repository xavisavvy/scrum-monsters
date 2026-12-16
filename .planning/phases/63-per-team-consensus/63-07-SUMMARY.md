---
phase: 63-per-team-consensus
plan: 07
subsystem: ui
tags: [ui, discussion, finalize, consensus]
requires: [63-01, 63-05, 63-06]
provides:
  - Discussion screen driven by the shared per-team rule
affects: [client/src/components/game/Discussion.tsx]
key-files:
  modified:
    - client/src/components/game/Discussion.tsx
    - client/src/components/game/Discussion.test.tsx
  moved:
    - .planning/todos/completed/2026-12-14-clarify-discussion-finalize-buttons.md
key-decisions:
  - "Advance Now (Host) always rendered for host/co-host, disabled until allParticipatingAgreed"
requirements-completed: [D-04, D-05, D-07, D-10, D-12, D-14]
duration: 15min
completed: 2026-12-16
---

# Phase 63 Plan 07: Discussion on the per-team rule Summary

Discussion.tsx now uses `computeTeamStatuses` / `allParticipatingAgreed` from `@shared/teamConsensus` (same functions as the server), shows a per-team status badge on each card, gates Advance Now on per-team agreement, and mounts `TeamFinalizePanel`, which emits `finalize_estimate` with `{ developers?, qa? }`.

## Tasks
1. Discussion.tsx rewrite and tests: commit 6c38aba. The private consensus block and old `Finalize with a voted value:` UI are deleted. The `tsc` error from the old `{ estimate }` emit is gone.
2. Todo closed with a Resolution note: commit 9431dde.

## Verification
`npm test` (2257 passed), `npm run check`, `npm run lint` (0 errors, warnings only) and `npm run lint:names` all exit 0.

## Deviations from Plan
None. The test file keeps one `queryByText('Finalize with a voted value:')` negative assertion, so the plan's `grep` for that string in `client/src` prints that line. The old UI text is gone from the component.

## Known Stubs
None.

## Self-Check: PASSED
