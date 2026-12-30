---
phase: 67-simple-table-on-phones
plan: 02
subsystem: client
tags: [client, hooks]
requires: ["67-01"]
provides:
  - "useSimpleHand, handLabel, everyOnlineVoterVoted (simple/useSimpleHand.ts)"
  - "useSimpleRound (simple/useSimpleRound.ts)"
  - "useThrowSwitch, useSimpleAnnouncements"
  - "optional hand prop on SimpleHand and ScoreSubmission"
affects: [67-08, 67-09, 67-11]
tech-stack:
  added: []
  patterns: ["rules in a hook, one look per layout"]
key-files:
  created:
    - client/src/components/game/simple/useSimpleHand.ts
    - client/src/components/game/simple/useSimpleHand.test.tsx
    - client/src/components/game/simple/useSimpleRound.ts
    - client/src/components/game/simple/useSimpleRound.test.tsx
    - client/src/components/game/simple/useThrowSwitch.ts
    - client/src/components/game/simple/useSimpleAnnouncements.ts
  modified:
    - client/src/components/game/simple/SimpleHand.tsx
    - client/src/components/game/simple/SimpleHostBar.tsx
    - client/src/components/game/simple/ThrowSwitch.tsx
    - client/src/components/game/simple/SimpleScreen.tsx
    - client/src/components/game/ScoreSubmission.tsx
key-decisions:
  - "useSimpleHand resets when the viewer stops or starts playing, because it can now outlive the hand on screen"
  - "SimpleHostBar mounts its content only for people with host rights"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 02: Shared Rules of the Simple Screen Summary

**The vote rules, the host's rules, the throwing switch and the announcements are four hooks with the planned signatures; the desktop components only draw them.**

C1 and C5 are not marked complete: the phone screen does not use the hooks yet, and the desktop comparison is still to be run.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 94a82e2d | useSimpleHand, `hand` prop on SimpleHand and ScoreSubmission |
| 2 | 9bba2a95 | useSimpleRound, thinner SimpleHostBar |
| 3 | the commit that adds this file | useThrowSwitch, useSimpleAnnouncements |

Each task is one commit with its tests, not a separate failing-test commit: every commit of this wave has to be green.

## Results

- All of `simple/`: 21 files, 523 tests pass. SimpleHand, simpleParts and SimpleScreen tests equal `main`.
- `npm run check` and `npm run lint:names` pass; `npm run lint` has 0 errors. The hook ran the whole unit suite for each commit.
- **Not run here:** `desktop-check.mjs --compare`. The orchestrator runs it after the wave.
- **Nudge button:** its markup, classes and conditions in SimpleHostBar are the same as before. The desktop comparison does not cover it.

## Deviations from Plan

**1. [Rule 1 - Bug] useSimpleHand also resets when `playing` changes**
- **Task:** 1
- **Issue:** on desktop a spectator never has the hand mounted. Held above the screen, the hook would run for spectators: one who joined a team in discussion would no longer count as joined late, and an old pick could come back.
- **Fix:** the reset effect also depends on `playing`, and presence in battle counts only while playing. Tested.

**2. [Rule 1 - Bug] SimpleHostBar checks the rights before it mounts its content**
- **Task:** 2
- **Issue:** the first commit attempt failed two SimpleScreen tests. The hook computes statuses and deck at once, and the old bar never did that for players without host rights. Those tests seed partial lobbies.
- **Fix:** an outer SimpleHostBar returns null without `run_round` and `end_game`. Other players also skip its countdown. The tests are unedited.

## For later plans

- `useSimpleRound()` computes everything on every call, for any player. It needs complete `teamStatuses` and a valid `scaleType`, so tests that seed partial lobbies for a non-host will throw.
- `finalize(n)` sends nothing when `n` is not a card of the deck. All three sends do nothing without `run_round`.
- `total` is partial while picks are missing; check `canFinalize` before showing it as final.
- `useThrowSwitch().toggle` does not check `canEdit` itself; hide the control without it.
- `keepPickOnTimeout` covers a first vote only. An unanswered re-vote in discussion goes back to the old vote without a toast, as on desktop.
- `react-hooks/exhaustive-deps` is not defined for `.ts` files here: a disable comment for it is itself a lint error.

## Self-Check: PASSED

The six new files and commits 94a82e2d and 9bba2a95 exist.
