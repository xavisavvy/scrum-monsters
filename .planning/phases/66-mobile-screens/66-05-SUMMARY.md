---
phase: 66-mobile-screens
plan: 05
subsystem: client
tags: [client, refactor, estimation, hooks]
requires:
  - phase: 66-01
    provides: "desktop-check reference screens"
provides:
  - "useVoteSubmission: picked value, submit, own submitted state, team counts"
  - "useDiscussion: statuses, votes and tallies by team, own pick, updateVote, advance, finalize"
  - "useVotingTimeLeft and formatTimeLeft: the voting countdown without the desktop box"
affects: [66-mobile-screens phone voting, discussion and timer panels]
tech-stack:
  added: []
  patterns: ["panel rules live in hooks; desktop and phone panels only draw"]
key-files:
  created:
    - client/src/lib/hooks/useVoteSubmission.ts
    - client/src/lib/hooks/useVoteSubmission.test.ts
    - client/src/lib/hooks/useDiscussion.ts
    - client/src/lib/hooks/useDiscussion.test.ts
    - client/src/lib/hooks/useVotingTimeLeft.ts
    - client/src/lib/hooks/useVotingTimeLeft.test.ts
  modified:
    - client/src/components/game/ScoreSubmission.tsx
    - client/src/components/game/Discussion.tsx
    - client/src/components/game/TimerDisplay.tsx
key-decisions:
  - "useDiscussion builds vote options only for developers and QA, as the desktop grid did"
requirements-completed: [MOBL-05]
duration: 22min
completed: 2026-12-27
---

# Phase 66 Plan 05: Voting, discussion and timer hooks Summary

**The voting, discussion and countdown rules moved into three tested hooks that the desktop components now use, with no visible desktop change.**

## Task Commits

1. Task 1, useVoteSubmission: `4196b2e7`
2. Task 2, useDiscussion: `ca611206`
3. Task 3, useVotingTimeLeft: `3ec56c23`
4. Lint fix: `de8d1c4f`

## Verification

- Full Vitest suite (pre-commit, last commit): 243 files, 4099 passed, 3 skipped.
- `npm run check`: clean.
- `npm run lint`: the one error was in `useVoteSubmission.ts` and is fixed in `de8d1c4f`. ESLint on the hooks and the three components then exited 0. The full run was not repeated; its other findings were warnings.
- `npm run lint:names`: clean.
- `node scripts/e2e/desktop-check.mjs --compare`: exit 0, 0 element differences in all nine states.
- `ScoreSubmission.test.tsx`, `Discussion.test.tsx` and `TimerDisplay.test.tsx` pass unedited.
- The wave-wide browser specs in the plan's verification section were not run; they belong to the merged wave.

## For later plans

- `useVoteSubmission` and `useDiscussion` keep the picked value in local state. Call each once per panel and pass values down. A second instance (for example a separate voted line) does not see the pick: `submittedLabel` is null there. A remount, such as a layout swap on rotation, also loses it.
- `useVoteSubmission().options` is `{ value, label }`, where `value` is the deck entry and `'?'` is last. `select` takes that value.
- `useDiscussion().options` is `{ option, value, label }`, where `value` is story points and matches `selected`, `ownVote` and the tally values. Use `option` as the key. The list is empty for spectators.
- `useDiscussion` does not return the estimation settings, Jira base URL or roster sizes; read those from the store.
- `updateVote` ignores spectators. `advance` ignores a split team or another phase. Show `advance` and `finalize` only when `canRunRound`.
- `useVotingTimeLeft` returns null when the timer is off; `formatTimeLeft` gives `4:12`.

## Deviations from Plan

**1. [Rule 3 - Blocking] Removed a lint directive carried over from ScoreSubmission.tsx**
- The `eslint-disable-next-line react-hooks/exhaustive-deps` comment names a rule the config does not load, which ESLint reports as an error. The original file had it too.
- Commit `de8d1c4f`.

**2. [Rule 1 - Bug] Vote options built only for voters**
- Building them for everyone crashed for a spectator host when settings had no scale type, as four existing Discussion tests seed them.

**3. Commit trailer** uses `Claude Sonnet 5.6`, the model that ran, per the harness attribution reminder, not the `Opus 5.6` line in the shared executor rules.

## Known Stubs

None.

## Self-Check: PASSED
