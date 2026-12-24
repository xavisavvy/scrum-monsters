---
phase: 58-throwing
plan: 13
subsystem: ui
tags: [ui, animation, simple-mode, framer-motion, portal]

requires:
  - phase: 58-throwing plan 09
    provides: "Approved effect art and the notes on what the stills show"
  - phase: 58-throwing plan 10
    provides: "seat-avatar-sprite inside a relative, clipping seat-avatar-box"
  - phase: 58-throwing plan 11
    provides: "ThrowLayer, its avatar portal and the block mark"
provides:
  - "ClassMoveFx: class pose, effect art and seven item fates for every blocked throw"
  - "The bard's two bobs in flight"
affects: [58-14, 58-15, 58-16]

tech-stack:
  added: []
  patterns:
    - "Keyframes are written as [ms, value] pairs over the whole 700 ms move; a repeated time is a step"

key-files:
  created:
    - client/src/components/game/simple/table/ClassMoveFx.tsx
    - client/src/components/game/simple/table/ClassMoveFx.test.tsx
    - client/src/components/game/simple/table/resolveMove.ts
  modified:
    - client/src/components/game/simple/table/ThrowLayer.tsx
    - client/src/components/game/simple/table/ThrowLayer.test.tsx

key-decisions:
  - "The thrower's side is worked out once, when the throw is measured, and drives the mirroring, flips, bounce, slip and slide"
  - "An unknown or missing blockerClass renders no move and leaves the sprite visible"

requirements-completed: [THROW-08]

completed: 2026-12-24
---

# Phase 58 Plan 13: Class moves Summary

**A blocked throw now swaps the target's sprite for the class pose, plays the approved effect and takes the item through one of seven fates, all inside the avatar box.**

`requirements-completed` is copied from the plan frontmatter. Nothing has been seen in a browser.

## Task Commits

1. **Task 1: Pose swap, effects and the still version** - `de551c09` (feat)
2. **Task 2: Seven item fates** - `51616ce8` (feat)

## Deviations from Plan

- **Props:** `ClassMoveFx` takes one `side` (1 or -1), not `side` plus `throwerOnRight`, and also `size` and the `stop` point. The team fallback is applied in `ThrowLayer`.
- **`resolveMove.ts` added** (not in `files_modified`): both `ThrowLayer` (the bard's bob) and `ClassMoveFx` need the lookup that refuses an unknown class. `classMoves.ts` is unchanged.
- **Tests were written after the code**, so there was no failing-test (RED) step or `test` commit. Task 1's commit was made by cutting the fates and the bob out of the finished files.
- **The arrow changes z-order at 200 ms:** under the item on its way, over it once pinned, as the two stills show. It is a `zIndex` keyframe, the one animated property besides transform and opacity.
- **Numbers the UI-SPEC does not give:** the bounce rises 10% before it drops; the notes rise 10%; the two tomato halves part by 20% of the item each way along the arrow.
- **The portal's bob wrapper** has `data-testid="throw-bob"`; the item inside it is still the `throw-item`.

## Worth looking at on screen

1. **Sprite to pose and back:** the pose is a plain sheet cell at avatar size. Check that the character does not jump in size or position against the idle `SpriteRenderer`, and keeps bobbing with the seat.
2. **The hand-over at 520 ms:** the item should not move or blink as the flying one is replaced by the one in the box.
3. **Facing:** block from the left, from the right and from straight across the oval, for a Developer and a QA target. The warrior, paladin, ranger, rogue and arrow show a wrong side most clearly.
4. **Rogue:** the item should pass through the shadow and behind the sliding rogue.
5. **Ranger + tomato:** whether the two halves read as split on the arrow. They were not on the approval sheet.
6. **Sorcerer:** the ash appears at 200 ms under a fireball that lasts to 400 ms. Check that it still reads.
7. **Phone size (28px):** the 32px effects are clipped by the box, and the bounce leaves it partly.
8. **Bard:** the two bobs on the way in.

## Not verified

- No server or browser. Tests mock `motion.div`. A temporary test rendered every class and item with the real framer-motion and saw no errors other than happy-dom's animation-cancel rejections; it was not committed and does not show what is painted.
- Playback of the stepped keyframes (repeated `times`) is untested in a real browser.

## Change after filming it in the real app (2026-12-24)

- **The block mark covered the character.** UI-SPEC Surface 4 put it at the top centre, 32px wide on a 48px avatar, so it hid the head for the whole move. It is now a small badge (12px on phones, 16px elsewhere: `THROW_SIZES.badge`) in the top corner behind the character. The rogue steps into that corner, so its badge takes the other one. The miss mark is unchanged.
- All fourteen moves were filmed in Chromium at 1280x800 and 375x812, on Low quality and with reduced motion: every sprite came back, no move was left over, no horizontal scroll and no console errors.
- Not filmed: 320x640, 667x375, Firefox, a real phone.

## Self-Check: PASSED

- The three new and two modified files are in `de551c09` and `51616ce8`.
- `npx vitest run client/src/components/game/simple`: 19 files, 478 tests passed.
- `npm run check`: exit 0. `npm run lint`: exit 0, 0 errors, 70 warnings. `npm run lint:names`: exit 0.
- Full suite in the task 2 commit hook: 217 files, 3234 passed, 3 skipped.
- `grep -n "Record<ItemFate" ClassMoveFx.tsx`: line 100.
