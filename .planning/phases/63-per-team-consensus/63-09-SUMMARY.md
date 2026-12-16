---
phase: 63-per-team-consensus
plan: 09
subsystem: estimation
tags: [estimation, discussion, events, gap-closure]
requires: [63-08]
provides:
  - estimation:discussion_status event and Lobby.discussionStatus (roster-based per-team statuses)
  - Discussion.tsx renders badges, Advance Now and finalize panel from server statuses
affects: [shared/gameEvents.ts, server/events/*, server/domains/EstimationManager.ts, client/src/lib/socket/eventHandlers.ts, client/src/components/game/Discussion.tsx]
key-files:
  modified:
    - shared/gameEvents.ts
    - server/events/eventTypes.ts
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
    - client/src/components/game/Discussion.tsx
    - client/src/components/game/Discussion.test.tsx
decisions:
  - "Publish statuses (not roster ids): the client renders what the server decided, with a local-computation fallback only until the first publication for the current ticket"
  - "Status also stored on lobby.discussionStatus so system:full_state restores it on rejoin"
  - "Cleared in beginRound and on any phase change away from discussion (vote secrecy, T-63-34)"
metrics:
  tasks: 2
  completed: 2026-12-16
---

# Phase 63 Plan 09: Roster-based discussion status Summary

Closes WR-01: the server now publishes the per-team statuses it computes from the reveal roster, and Discussion.tsx renders from them, so a late joiner can no longer make the host's required finalize picks unsatisfiable.

## Commits
- ac69feb feat(game): publish the roster-based team statuses during discussion (Task 1)
- 59ff5a7 fix(ui): drive discussion statuses from the server's reveal roster (Task 2)

## What changed
- Shared: `DiscussionStatus`, `Lobby.discussionStatus`, wire event `estimation:discussion_status`.
- Server: `evaluateDiscussion` stores and emits the statuses (guarded; only in discussion); cleared in `beginRound` and `handlePhaseChanged` away from discussion; bridged in `ClientEventEmitter` with `_BRIDGE_COVERAGE` entry.
- Client: synced lobby handler writes `discussionStatus`; Discussion uses it when `ticketId` matches the current ticket.
- Tests: reveal emit order, late QA joiner stays absent, re-vote split, no emit in battle, clearing rules, bridge payload, client handler and seq gate, deadlock case, stale-ticket fallback.

## Deviations from Plan
- The revealRound wire test now asserts `session:phase_changed` was emitted and the last bus emit is `estimation:discussion_status` (planned change).
- Own test bug fixed: `beginRound` takes a ticket index.

Otherwise executed as written. Verification: targeted vitest suites, `npm run check`, `npm run lint:names` pass; pre-commit full `npm test` passed on both commits.

## Known Stubs
None.

## Self-Check: PASSED
