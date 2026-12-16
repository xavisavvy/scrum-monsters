---
phase: 63-per-team-consensus
plan: 11
subsystem: api-contract
tags: [contract, docs, gap-closure, phase-gate]
requires: [63-09, 63-10]
provides:
  - AsyncAPI spec matching shipped finalize_estimate, discussion_status and teamBreakdown.present
key-files:
  modified:
    - specs/asyncapi.yaml
    - client/src/components/game/endScreens/TicketResultRow.test.tsx
    - client/src/components/game/endScreens/formatResults.test.ts
requirements-completed: [WR-03, D-10, D-16, WR-01, ESTM-01, ESTM-05]
metrics:
  completed: 2026-12-16
---

# Phase 63 Plan 11: AsyncAPI contract and phase gate Summary

The spec now documents the strict `finalize_estimate` payload (`developers?`, `qa?`, `storyPoints?`, `additionalProperties: false`, no `estimate`), the `estimation:discussion_status` server message, `Lobby.discussionStatus`, and `teamBreakdown.present`. D-16 result output is pinned by tests.

## Tasks

1. Spec update plus D-16 tests: commit 0bb42f7. Added schemas TeamAgreement, TeamStatuses, DiscussionStatus, EstimationDiscussionStatusPayload; the message `estimationDiscussionStatus` and its channel ref. Spec matches shared/socket-schemas.ts and shared/gameEvents.ts as shipped. New tests: "Dev N/A + QA N/A = 5 Story Points" and "Developers voted N/A QA voted N/A, with a combined sprint value of 5" both passed without component changes.
2. Phase gate (no files changed): `npm test` (2313 passed, run by the commit hook), `npm run check`, `npm run lint` (0 errors, 41 pre-existing warnings), `npm run lint:names`, `npm run lint:asyncapi-spec` (0 errors; 11 warnings and 1 info are pre-existing, unrelated to these edits) all exit 0.

e2e not run: the plan allows skipping when no local stack is started; no dev server was started in this sequential run.

## Deviations from Plan

None. The four never-stage paths were not staged and keep their pre-existing status.

## Self-Check: PASSED
