---
phase: 63-per-team-consensus
plan: 05
subsystem: ui
tags: [ui, discussion, finalize]
requires: [63-01]
provides:
  - TeamAgreementBadge (D-14)
  - TeamFinalizePanel (D-07..D-10)
affects: [63-07]
tech-stack:
  added: []
  patterns: [presentational components, picks derived at render so stale picks never show]
key-files:
  created:
    - client/src/components/game/discussion/TeamAgreementBadge.tsx
    - client/src/components/game/discussion/TeamAgreementBadge.test.tsx
    - client/src/components/game/discussion/TeamFinalizePanel.tsx
    - client/src/components/game/discussion/TeamFinalizePanel.test.tsx
requirements-completed: [D-07, D-08, D-09, D-10, D-14]
duration: 15min
completed: 2026-12-16
---

# Phase 63 Plan 05: Discussion badge and finalize panel Summary

Presentational per-team status badge plus a host finalize panel: labelled Developers/QA rows, voted-only or deck choices, and one arithmetic button ("Finalize ticket: 3 + 5 = 8") that sends only split/unsure picks.

## Tasks
1. TeamAgreementBadge - commit dba8cd6 (5 tests)
2. TeamFinalizePanel - commit f4f6944 (11 tests, including re-vote races, tshirt deck, nobody-voted)

## Verification
- vitest client/src/components/game/discussion/: 16 passed
- tsc: no errors in discussion/; `npm run lint:names` passes
- Pre-commit full suite passed on both commits

## Deviations from Plan
None. Tests use `scaleType` for estimation settings (the real field name).

## Known Stubs
None. Components are not yet mounted; plan 07 wires them into Discussion.tsx.

## Self-Check: PASSED
