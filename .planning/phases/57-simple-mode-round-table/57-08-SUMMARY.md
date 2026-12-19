---
phase: 57-simple-mode-round-table
plan: 08
subsystem: client-ui
tags: [client, ui, deck, simple-mode]
requires: [57-01, 57-03]
provides: [SimpleHand, ScoreSubmission layout prop, .score-hand CSS]
affects: [client/src/components/game/ScoreSubmission.tsx, client/src/styles/retro.css]
key-files:
  created:
    - client/src/components/game/simple/SimpleHand.tsx
    - client/src/components/game/simple/SimpleHand.test.tsx
  modified:
    - client/src/components/game/ScoreSubmission.tsx
    - client/src/components/game/ScoreSubmission.test.tsx
    - client/src/styles/retro.css
decisions:
  - Hand delegated from ScoreSubmission (variant simple, layout hand) so the Battle deck stays byte-identical
  - Discussion preselect derives the card from the player's own currentScore only in discussion
metrics:
  tasks: 2
  completed: 2026-12-18
---

# Phase 57 Plan 08: Simple Hand Summary

Simple voters get a hand of cards: scale cards, '?', and a coffee break card that sends the literal 'break'. The hand stays open after voting so a vote can be changed quietly. In discussion, the same hand re-votes through `update_discussion_vote`. It fans on wide screens and becomes a 4-column, 44 px grid on phones.

## Tasks

1. SimpleHand behaviour and ScoreSubmission delegation (commit 60befad8).
2. Hand layout CSS: desktop fan, phone grid, reduced motion (committed with this summary).

## RED evidence

The tests and the implementation were committed together, as instructed. SimpleHand.test.tsx imports `./SimpleHand`, which did not exist before this plan, so the file could not load before implementation. The `layout="hand"` delegation test could not pass without the new `layout` prop.

## Verification

- `npx vitest run` on SimpleHand.test.tsx and ScoreSubmission.test.tsx: 25 passed. The existing ScoreSubmission tests are unedited.
- `npm run check` is clean.
- The full suite passed in the pre-commit hook (2568 tests).
- Real-viewport overflow at 320/375 px is left to the e2e in plan 57-12, as the plan states.

## Deviations from Plan

- On the 640-1023 px range the fan wraps (`flex-wrap: wrap`) and only becomes `nowrap` at 1024 px and above. The plan allowed wrapping there instead of horizontal scroll.
- The worktree base was fast-forwarded to 8816a31d, as the start-up check required.

## Known Stubs

None.

## Threat Flags

None. The mitigations in T-57-29 and T-57-30 hold. The hand reads only `selectOwnHasSubmitted` while voting, and there is no success toast that names the value.
