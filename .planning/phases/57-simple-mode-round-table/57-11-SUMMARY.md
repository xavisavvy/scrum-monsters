---
phase: 57-simple-mode-round-table
plan: 11
subsystem: client-ui
tags: [client, ui, integration, simple-mode]
requires: [57-06, 57-08, 57-09, 57-10]
provides:
  - SimpleHostBar with Reveal cards (pulse, countdown-aware), Advance Now, Finalize ticket
  - SimpleScreen composing SimpleTable, hand, status copy, live announcements, error boundary
affects: [simple-mode screen]
key-files:
  modified:
    - client/src/components/game/simple/SimpleHostBar.tsx
    - client/src/components/game/simple/simpleParts.test.tsx
    - client/src/components/game/simple/SimpleScreen.tsx
    - client/src/components/game/simple/SimpleScreen.test.tsx
  deleted:
    - client/src/components/game/simple/SimpleVoterList.tsx
requirements: [SIMPLE-05, SIMPLE-06, SIMPLE-07, SIMPLE-10, SIMPLE-11]
completed: 2026-12-18
---

# Phase 57 Plan 11: Simple screen integration Summary

The Simple screen now runs vote, reveal, discussion and finalize on the round table. The host bar drives manual reveal (with a pulse once everyone has voted) and one `finalize_estimate` that carries all staged team picks.

## Commits
- eed9f07a: host bar (Task 1)
- 081dfd1e: screen swap and SimpleVoterList removal (Task 2)

## What was built
- Host bar: "Reveal cards" replaces "Force Reveal". It is disabled with "Nobody has voted yet." until a vote arrives, carries `data-pulse` plus `ring-2 ring-green-400` when all online voters voted and autoReveal is off, and is hidden during the countdown. The scale loop is skipped under reduced motion.
- Discussion: "Advance Now" is enabled when every team agrees. Its hints are "Advance Now unlocks when every team agrees." or "No team is taking part. Finalize the ticket on the table." "Finalize ticket" shows only when teams disagree. It enables once picks staged for the current ticket pass `getValidPicks`, and it emits one `finalize_estimate`.
- Screen: the column is `max-w-3xl lg:max-w-5xl`. `SimpleTable` sits in an `ErrorBoundary` with the specified fallback, and the hand (`ScoreSubmission variant="simple" layout="hand"`) shows for non-spectators during voting and discussion. Status copy follows the UI-SPEC. The "Changed your mind?" line shows for voters in discussion. An sr-only polite region announces vote progress at 25% steps or completion, and the reveal result on entering discussion.
- `SimpleVoterList` is deleted along with its tests.

## Decisions
- The old non-host "Waiting for host…" line was dropped. The host bar and status copy replace it, and no test needed it.
- Advance Now uses the store `emit('advancePhaseNow', ...)` rather than `socket.emit`. The store `emit` wraps `socket.emit`.
- The reveal announcement builds each team result from `votedValues` (unique votes), so the nearest-card figure is approximate when duplicate votes would shift the median. It is announcement text only.

## Deviations from Plan
- **TDD ordering:** The implementation was written before the new tests were run, so there is no RED capture. The tests were written to the plan's behaviours and pass. One test fixture needed a full `estimationSettings` (`scaleType: 'fibonacci'`), because `buildDeck` throws on a partial one.
- The "TimerDisplay and MusicControls before SimpleTicketCard" DOM-order check is not asserted. TimerDisplay is mocked to null in tests. The order is unchanged from before in the source.

## Deferred Issues
- `npx eslint` reports 1 error in `table/TeamHalfResult.test.tsx:54` (`HTMLSelectElement` is not defined). It comes from plan 57-10, is out of scope here, and was not fixed. The remaining lint output is warnings only.

## Verification
- `npx vitest run client/src/components/game/simple/`: 110 passed. Full `npm test` passed in both pre-commit runs (198 files, 2695 tests).
- `npm run check` and `npm run lint:names` are clean.
- `grep -c Discussion SimpleScreen.tsx` prints 0, and no `SimpleVoterList` references remain.

## Known Stubs
None.

## Self-Check: PASSED
