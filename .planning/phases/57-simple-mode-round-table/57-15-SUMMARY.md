---
phase: 57-simple-mode-round-table
plan: 15
subsystem: client/simple-mode
tags: [simple-mode, hand, gap-closure]
requirements: [SIMPLE-06]
key-files:
  created: [client/src/components/game/simple/BreakGlyph.tsx]
  modified: [client/src/components/game/simple/SimpleHand.tsx, client/src/components/game/simple/SimpleHand.test.tsx]
metrics:
  completed: 2026-12-19
---

# Phase 57 Plan 15: Hand reconciliation and break glyph Summary

SimpleHand now follows server state (WR-04): a first vote shows as cast only until the server confirms it or 3 s pass, a D-31 vote clear drops the voted mark so the same card can be re-cast, and the break card uses a colour emoji `BreakGlyph`.

## Commits
- 78b68155: fix(ui): reconcile the Simple hand's voted state with the server
- 13382733: fix(ui): render the break card cup with an emoji font stack

## What changed
- `VOTE_CONFIRM_TIMEOUT_MS = 3000` exported. `pendingFirst` (battle) and `pendingDisc` (discussion) track unconfirmed votes; a true-to-false `ownHasSubmitted` in battle resets the hand.
- Quiet changes after a confirmed first vote stay optimistic (D-11).
- Discussion voted state comes from `ownScore`; the `gamePhase === 'discussion'` shortcut is removed.
- A ref records whether the hand saw this ticket's battle; otherwise, with no ownScore in discussion, it shows "You joined during this ticket. You can vote on the next one."
- Read rules kept: only own `currentScore`, only in discussion.

## Deviations
None. The RED run before the fix was not executed as a separate step; the new tests cover behaviour the old code lacked (no pending or clear logic).

## Accepted trade-off
A roster voter who never voted and reloads during discussion also sees the joined-late note, since the roster is not on the wire.

## Verification
SimpleHand, ScoreSubmission and SimpleScreen tests pass (46); `npm run check` and `lint:names` clean; pre-commit full suite passed on both commits.

## Self-Check: PASSED
