---
phase: 52-client-god-component-decomposition
plan: 08
subsystem: client-ui
tags: [estimation-scale, discussion, gap-closure]
requires: []
provides:
  - client/src/lib/estimationScale.ts (getScoringOptions, getScoreDisplayText, toSubmittedScore)
affects: [Discussion, ScoreSubmission]
key-files:
  created:
    - client/src/lib/estimationScale.ts
    - client/src/lib/estimationScale.test.ts
    - client/src/components/game/Discussion.test.tsx
  modified:
    - client/src/components/game/Discussion.tsx
    - client/src/components/game/ScoreSubmission.tsx
decisions:
  - "'?' label handled in getScoreDisplayText so the discussion grid shows plain '?'"
metrics:
  completed: 2026-12-10
---

# Phase 52 Plan 08: Discussion re-vote uses the lobby scale Summary

The discussion re-vote picker now reads the lobby's estimation scale through one shared helper, also used by the battle picker (ScoreSubmission), instead of a hardcoded Fibonacci list.

## Reproduction

Reproduced before the fix. Discussion.test.tsx, run against the unchanged Discussion.tsx:

- doubling lobby: picker showed `1, 2, 3, 5, 8, 13, 21, ?`. Expected `1, 2, 4, 8, 16, 32, 64, 128, 256, ?`.
- tshirt lobby: picker showed 8 buttons (`1, 2, 3, 5, 8, 13, 21, ?`), expected 6 (XS..XL plus ?).
- fibonacci default passed, as expected.

The cause was the local `FIBONACCI_NUMBERS = [1, 2, 3, 5, 8, 13, 21, '?']` in Discussion.tsx, which ignored `currentLobby.estimationSettings`.

## What changed

- `estimationScale.ts`: helpers moved verbatim from ScoreSubmission, plus `toSubmittedScore` (T-shirt size to points, `?` passes through).
- Discussion.tsx: the grid renders `getScoringOptions(settings)` plus `?`, labelled with `getScoreDisplayText`. Selection is stored as story points (same unit as `currentPlayer.currentScore`), so highlight and "No Change" still work. A T-shirt M re-vote emits `{ score: 5 }`.
- ScoreSubmission.tsx: its local helpers removed in favour of the shared ones. Rendered options, labels and submitted values are unchanged.

## Deviations from Plan

**1. [Process] RED and GREEN landed in one commit.** The repo pre-commit hook runs the full test suite and `--no-verify` is not allowed, so a commit containing the intentionally failing reproduction test was rejected. The failing run was observed and recorded above, then the test and fix were committed together (af4a406).

**2. [Rule 1 - Bug] `?` label.** `getScoreDisplayText('?')` would have produced `? (0pt)` for the string option. Fixed in the helper to return `?`. ScoreSubmission renders its `?` button separately, so it is unaffected.

**3. Fibonacci default deck.** With no estimationSettings the helper returns the shared `FIBONACCI_NUMBERS` (0..89), as ScoreSubmission always did. Discussion's default re-vote deck therefore widens from 1..21 to match the battle picker; this is the intended "same deck the team voted with". The default test asserts a subset plus a trailing `?`.

## Verification

- `npx vitest run client/src/lib/estimationScale.test.ts client/src/components/game/`: 13 files, 59 tests pass.
- `npm run check` and `npm run lint:names` exit 0; `npm run lint` 0 errors (4 pre-existing warnings).

## Commits

- af4a406 fix(ui): discussion re-vote picker uses the lobby estimation scale

## Self-Check: PASSED
