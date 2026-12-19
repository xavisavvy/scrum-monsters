---
phase: 57-simple-mode-round-table
plan: 09
subsystem: server-estimation
tags: [server, estimation, simple-mode]
requirements: [SIMPLE-04, SIMPLE-06]
key-files:
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/EstimationManager.test.ts
    - server/voteSecrecy.contract.test.ts
metrics:
  completed: 2026-12-18
---

# Phase 57 Plan 09: Simple estimation rules Summary

Simple lobbies now accept the break vote, let the host finalize a split team to any on-deck card, and clear a vote on any mid-round team change; Battle behavior is unchanged. All three read `EstimationRules` through the existing `rules(lobby)` seam, so no new `isSimpleMode(` calls were added.

## What changed
- `castVote` and `updateDiscussionVote`: a 'break' vote is accepted only when `rules.allowsBreakVote`. Otherwise it is rejected like an out-of-scale value (warn log without the value; `null` / `invalid_score`).
- `hostFinalize` 'voted' branch: with `finalizeSplitToAnyDeckValue`, any on-deck number is accepted (else `not_on_deck`). Battle keeps `invalid_estimate`.
- `handleTeamChanged`: with `clearVoteOnTeamSwitch`, any change during 'battle' clears the vote and rechecks completion. Discussion keeps the vote.
- D-11 already held (only the first vote emits `estimation:vote_cast`); now covered by a test.
- Contract test: break vote hidden pre-reveal and visible in `votes_revealed` (Simple); rejected with no vote_cast (Battle); vote cleared on a developers to qa switch (Simple).

## Deviations from Plan
- The worktree started on a base before waves 1-3; it was reset to the expected base `5f41bd57` per the branch check (nothing lost, tree was clean).
- Test-file `Vote` type widened to include 'break' (needed for `npm run check`).
- RED evidence: tests and implementation were written in one pass, so there is no separate RED run. The first test run after implementing exposed two test mistakes (autoReveal off meant no reveal; 4 is on some scale), fixed in the tests, not the implementation.
- `shared/teamConsensus.ts` / `computeTeamScores` needed no change: they already ignore non-numbers.

## Verification
- `npx vitest run server/domains/EstimationManager.test.ts` 185 passed; `server/voteSecrecy.contract.test.ts` 7 passed (3 mode-skipped); full `npm test` ran green in the pre-commit hook for task 1 (2661 passed); `npm run check` clean.

## Commits
- 7802e9ee feat(game): accept break vote, relax split finalize and clear vote on switch in Simple
- Task 2 commit: contract test and this summary

## Self-Check: PASSED
