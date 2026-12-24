---
phase: 58-throwing
plan: 11
subsystem: ui
tags: [ui, animation, simple-mode, framer-motion, portal]

requires:
  - phase: 58-throwing plan 04
    provides: "Item, splat and mark art, THROW_SIZES, PixelArt"
  - phase: 58-throwing plan 05
    provides: "throwStore, THROW_TIMING and the flight geometry"
provides:
  - "ThrowLayer: flights, splats, wobble, private miss and block/miss marks on the Simple table"
  - "The lockForFlip call on the change to discussion (D-05)"
affects: [58-13, 58-14, 58-15]

tech-stack:
  added: []
  patterns:
    - "One overlay finds seats in the DOM and portals into their avatar boxes, so seats never re-render"

key-files:
  created:
    - client/src/components/game/simple/table/ThrowLayer.tsx
    - client/src/components/game/simple/table/ThrowLayer.test.tsx
    - client/src/components/game/simple/table/Splat.tsx
    - client/src/components/game/simple/table/splatPlace.ts
    - client/src/components/game/simple/table/OutcomeMark.tsx
  modified:
    - client/src/components/game/simple/table/SimpleTable.tsx
    - client/src/components/game/simple/table/SimpleTable.test.tsx

key-decisions:
  - "A hit's flight end and its splat both come from splatPlace, so they cannot drift apart"
  - "The miss item spins like any other flight"

requirements-completed: [THROW-01, THROW-02, THROW-04]

completed: 2026-12-24
---

# Phase 58 Plan 11: Throw layer Summary

**An overlay on the Simple table that arcs thrown items to the target's avatar, leaves a fading splat, wobbles the avatar, sails a refused throw off the table and shows the block and miss marks.**

`requirements-completed` is copied from the plan frontmatter. Throws still need plan 10's buttons to be started from the UI, and nothing has been seen in a browser.

## Task Commits

1. **Task 1: Layer mount, splats and marks** - `3a921050` (feat)
2. **Task 2: Flight, wobble and the private miss** - `031a4f0c` (feat)

## What it relies on from plan 10

- `[data-player-id] [data-testid="seat-avatar-box"]`, which plan 10 gives `relative`. **Without `relative` the splats and marks are not positioned or clipped to the avatar.** The box exists in BASE; the class does not.
- `data-throw-anchor={id}` on the bench sprite, for a spectator thrower's start point. Without it the throw starts at the bottom centre.

Tests build their own DOM with these names. Nothing here reads `seat-avatar-sprite` yet.

## For plan 13: where class moves plug in (all in ThrowLayer.tsx)

- **Render `ClassMoveFx` inside the per-avatar portal**, in the `createPortal` fragment between `splats.map(...)` and `marks.map(...)`, for the entries in `marks` with `kind === 'blocked'`. Key it by `entry.throwId`, so a second block restarts the move. The store already replaces the first blocked entry and removes the second after `markMs` (900 ms).
- **Stacking:** splats have `zIndex: 1` and the mark `zIndex: 3`. Give the pose cell 0 and the effect and item 2, and do not give `throw-move` a z-index or transform of its own, or the two can't straddle the splats.
- **Data already there:** `scene.avatarPx`, `scene.size`, `scene.from` and `scene.centre` (layer px). `throwerOnRight` is `scene.from.x > scene.centre.x`. `reduced` and `lowQuality` are in the component. `side` is not: read the target's `team` from `players`.
- **Stop point in box coordinates:** `stopPoint({ x: avatarPx / 2, y: avatarPx / 2 }, { x: from.x - centre.x + avatarPx / 2, y: from.y - centre.y + avatarPx / 2 }, THROW_SIZES[size].stopPx)`. This matches where the flight ends in `buildFlight`.
- **With reduced motion, or over the flight cap,** a block starts at `result` with no flight first.
- **Bard:** the item's two 6 px bobs during flight are not built. They belong in `buildFlight`, which has no `blockerClass` handling today.

## Behaviour notes

- A target with no seat (a bench spectator, or a voter without a seat index) has its entry dropped. The store has already played the splat sound by then if that hit skipped its flight.
- Positions are measured once, when the entry appears. A resize during a throw leaves that one where it was measured.
- The measuring function is the optional `measure` prop. The avatar size prefers `offsetWidth`, which a wobble in progress does not inflate.

## Deviations from Plan

- **`splatPlace.ts` added** (not in `files_modified`): the flight end and `Splat` share it, and a helper exported from `Splat.tsx` would mix a function into a component file.
- **Miss spin:** UI-SPEC Surface 4 does not say whether a miss turns. It does here, except on Low.
- **Commit trailer:** `Claude Sonnet 5.6`, the model that wrote the code.
- **Tests stub `element.animate`.** happy-dom rejects an unhandled promise when an animation is cancelled; browsers mark that rejection handled. Product code is unchanged for it.

## Known Stubs

A block shows only its mark until plan 13 adds the poses, as the plan states.

## Not verified

- No server or browser was run. Positions, arcs, the real framer-motion animation, the wobble and the absence of horizontal scroll are untested on screen. Tests use a mocked `motion.div` and supplied rectangles.
- "No horizontal scroll" and "no layout shift" rest on the classes (`absolute`, `overflow-hidden`, `pointer-events-none`, `!mt-0`).
- Not run against plan 10's `TableSeat` or `SpectatorBench`.

## Self-Check: PASSED

- The five new files and two modified files are committed in `3a921050` and `031a4f0c`.
- `npx vitest run client/src/components/game/simple/table`: 12 files, 280 tests passed.
- `npm test`: 210 files, 3048 passed, 3 skipped.
- `npm run check`: exit 0. `npm run lint`: 0 errors, 70 warnings. `npm run lint:names`: passed. ESLint on the new files printed no errors.
- Greps: no `splatSpot(` in `ThrowLayer.tsx` or `Splat.tsx`; `!mt-0` present; no `onAnimationComplete`; `git diff package.json` empty.
