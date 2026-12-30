---
phase: 67-simple-table-on-phones
plan: 06
subsystem: client
tags: [client, throwing]
requires: ["67-01"]
provides:
  - "ThrowLayer prop layoutKey: a changed value measures everything on screen again"
  - "Lookup of [data-throw-overflow=team] for targets and throwers, and of [data-throw-anchor=spectators] as a start"
affects: ["67-07", "67-09", "67-11"]
tech-stack:
  added: []
  patterns: ["one fixed portal key per +N box, so splats survive when an older one ends"]
key-files:
  created:
    - client/src/components/game/simple/table/ThrowLayer.phone.test.tsx
  modified:
    - client/src/components/game/simple/table/ThrowLayer.tsx
key-decisions:
  - "The bard's item bob is part of the class move, so it is left out at +N too"
  - "A splat that moves from +N to a seat does not wobble late"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 06: Throw Layer Summary

**Throws reach people behind "+N", start at the watching button for spectators, and stay on their hero when `layoutKey` changes.**

C2 and C5 are not marked complete: the phone table is not mounted yet, and the desktop browser runs are still to come.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 9643f20d | "+N" and watching button lookup, with tests |
| 2 | 6b117e5f | `layoutKey`, with tests |

## Results

- Each task's new tests were run against the code before it: 8 of 15 failed for task 1, 4 of 7 for task 2. The others describe behaviour that must stay.
- `client/src/components/game/simple/table`: 414 tests pass. `ThrowLayer.test.tsx` is unchanged.
- `npm run check`, `npm run lint` and `npm run lint:names` pass. The pre-commit hook ran the whole unit suite for both commits.
- Not run here, left to the orchestrator after the merge: `simple-throw.spec.ts` and the desktop comparison.

## Deviations from Plan

- The bard's item bob is skipped at "+N". The plan named only the wobble and `ClassMoveFx`; UI-SPEC says "no class move", and the bob belongs to it.
- Tests and code are in one commit per task, not separate red and green commits: the hook runs the whole suite, so a failing test cannot be committed.
- The first commit attempt was refused by the hook: `server/auth/routes.test.ts` failed once with `listen ENOBUFS` (the PC was out of socket buffers). It passed alone and in the next full run.

## For later plans

- **07:** the "+N" box needs `seat-avatar-content` as a direct child of `seat-avatar-box`. Without it, throws at those people are dropped. Do not give "+N" a `data-player-id`.
- **07:** the "+N" box must have its own size: the layer picks item and splat sizes from its width.
- **11:** `layoutKey` must change in the same render that moves or resizes seats. Without that, a splat keeps its old size, or stays in a removed box. The layer must come after the seats in the same parent.

## Self-Check: PASSED
