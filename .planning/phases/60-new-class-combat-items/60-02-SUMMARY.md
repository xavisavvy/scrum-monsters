---
phase: 60-new-class-combat-items
plan: 02
subsystem: ui
tags: [simple-mode, animation, pixel-art, framer-motion]

requires:
  - phase: 58-throwing
    provides: class block moves (classMoves.ts, ClassMoveFx.tsx, throwArt.ts)
provides:
  - "'claw' effect: 16 x 16 mechanical claw grid, copper and teal palette entries"
  - "'toss' item fate: held, lifted, flung up and toward the thrower"
  - claw motion, reduced-motion still and Low quality fallback
affects: [60-05]

tech-stack:
  added: []
  patterns:
    - A class effect that has to come from behind the sprite is rendered before the pose and rises in z-index mid-move

key-files:
  created: []
  modified:
    - client/src/components/game/simple/table/throwArt.ts
    - client/src/components/game/simple/table/throwArt.test.ts
    - client/src/components/game/simple/table/classMoves.ts
    - client/src/components/game/simple/table/ClassMoveFx.tsx
    - client/src/components/game/simple/table/ClassMoveFx.test.tsx
    - scripts/art/throw-contact-sheet.ts

key-decisions:
  - "The claw's motion lives in EFFECT_TRACKS.claw and the item's in FATES.toss; the shared 30% lift is the constant TOSS_LIFT"
  - "The claw starts half an avatar to the side away from the thrower and slightly high, steps at 100 ms and 200 ms, and draws behind the sprite until it grips"

patterns-established: []

requirements-completed: [AVAT-02]

duration: 12min
completed: 2026-12-31
---

# Phase 60 Plan 02: Claw Block Move Summary

**A mechanical claw block move (new `claw` effect and `toss` item fate) that no class uses yet; 60-05 switches it on with one `CLASS_MOVES` line.**

`requirements-completed` is copied from the plan's frontmatter. This plan delivers only the block-move part of AVAT-02; the Artificer class itself is not added here.

## Performance

- **Duration:** about 12 min
- **Completed:** 2026-12-31
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- `claw` grid: three fingers, short arm, copper joint, teal light, 5 colours, outlined, points right.
- Timing as in UI-SPEC Surface 6: in over two steps to 200 ms, hold to 300 ms, lift to 500 ms, item flung and fading 550-700 ms while the claw retracts and fades.
- Reduced motion shows one still claw at the stop point; Low quality keeps the claw.

## Task Commits

1. **Task 1: Claw art and the toss fate type** - `84fd0feb` (feat)
2. **Task 2: Motion, reduced motion, Low quality and the contact sheet** - `b36b9d3d` (feat)

## For 60-05

- Add `artificer: { cell: { row: 3, col: 2 }, faces: 'right', effect: 'claw', fate: 'toss' }` to `CLASS_MOVES`.
- Update the three tests in `ClassMoveFx.test.tsx` that assume no such class: the unknown-class list contains `'artificer'`, the fate list in "gives every fate a piece to draw" lacks `'toss'`, and the Low quality case `it.each(CLASSES)` expects no effect art for every class.
- The `claw and toss` block at the end of that file borrows the wizard through a `resolveMove` mock; it can point at the real class once it exists.
- `classMoves.test.ts` needs the Artificer row and the "ten classes" wording changed. It was not edited here.
- The contact sheet has `toss` and `claw` words but no "Then:" frame for the toss in `withItem`, and `CLASS_WORDS` needs an `artificer` entry.

## Deviations from Plan

- `classMoves.test.ts` is listed in Task 2's files but needed no change.
- `ItemFate` gained `'toss'` in Task 1 while its `FATES` entry arrived in Task 2, so `npm run check` would fail on commit `84fd0feb` alone. It passes on `b36b9d3d`. This follows the plan's task split.

No auto-fixed issues.

## Verification

| Command (with `VITEST_MAX_WORKERS=4`) | Result |
|---------------------------------------|--------|
| `npx vitest run .../throwArt.test.ts .../classMoves.test.ts` | 2 files, 57 tests passed |
| `npx vitest run client/src/components/game/simple/table` | 18 files, 500 tests passed |
| `npm run check` | no errors |
| `npm run lint` | 0 errors, 75 warnings |
| `npm test` (pre-commit hook on `b36b9d3d`) | 310 files, 5407 passed, 3 skipped |
| `npx tsx scripts/art/throw-contact-sheet.ts --out <scratchpad>/sheet-60-02.html` | exit 0, page contains the claw entry |

**Not verified:** the move has not been watched in a browser; its motion is covered by keyframe tests only (framer-motion is mocked). The claw art was checked as an enlarged still and has not had the user's approval.

## Self-Check: PASSED

Both task commits and all six modified files exist.
