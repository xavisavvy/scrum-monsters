---
phase: 58-throwing
plan: 04
subsystem: ui
tags: [art, ui, simple-mode, svg, sprites]

requires:
  - phase: 58-throwing plan 01
    provides: ThrowableId and THROWABLE_IDS
  - phase: 58-throwing plan 02
    provides: swapped ranger and rogue sprite sheets (D-28)
provides:
  - "throwArt.ts: items, splats, effects and marks as string grids, with PALETTE and THROW_SIZES"
  - "classMoves.ts: CLASS_MOVES, SPECIAL_MOVES and resolveClassMove"
  - "PixelArt (grid to crisp inline SVG) and SpriteCell (one still sheet cell)"
affects: [58-05, 58-07, 58-09, 58-10, 58-11, 58-12, 58-13]

tech-stack:
  added: []
  patterns:
    - "Art is data under fixed keys; a grid's palette is derived from the characters its rows use"

key-files:
  created:
    - client/src/components/game/simple/table/throwArt.ts
    - client/src/components/game/simple/table/throwArt.test.ts
    - client/src/components/game/simple/table/PixelArt.tsx
    - client/src/components/game/simple/table/SpriteCell.tsx
    - client/src/components/game/simple/table/classMoves.ts
    - client/src/components/game/simple/table/classMoves.test.ts
  modified: []

key-decisions:
  - "Effect art is drawn with empty space around it, so the pose still shows at 32px on a 28px avatar"
  - "The tomato has a tall stalk and spread leaves so its silhouette differs from the snowball's"

requirements-completed: [THROW-01, THROW-08]

duration: 13min
completed: 2026-12-24
---

# Phase 58 Plan 04: Pixel art and class moves Summary

**Four throwable items, four splats, twelve class-move effects and two outcome marks as typed string grids, plus a move registry for all ten classes and the four special pairs. Nothing is shown to players yet.**

`requirements-completed` is copied from the plan frontmatter as the template asks. THROW-01 and THROW-08 do not work in the app yet, so they should not be ticked off on this plan alone. The user has not approved the art; that is plan 58-09.

## Task Commits

1. **Task 1: Items, splats and marks, and the SVG renderer** - `467ae5a0` (feat)
2. **Task 2: Effect art, class moves and pose cells** - `0c0af8ef` (feat)

## Exports

`table/throwArt.ts` (no React at run time)

```ts
export interface PixelGrid { rows: readonly string[]; palette: Readonly<Record<string, string>> }
export type EffectId = 'shield' | 'holyShield' | 'darkFlame' | 'lightRays' | 'notes' | 'arrow'
  | 'shadow' | 'fireball' | 'magicPuff' | 'strike' | 'ash' | 'puddle';
export type MarkId = 'block' | 'miss';
export const PALETTE;                                   // the UI-SPEC Surface 6 colours by name
export const ITEM_ART: Record<ThrowableId, PixelGrid>;  // tomato, pie, snowball, mug (12x12)
export const SPLAT_ART: Record<ThrowableId, PixelGrid>; // tomato, pie, snowball, mug (16x16)
export const EFFECT_ART: Record<EffectId, PixelGrid>;   // the twelve above (16x16)
export const MARK_ART: Record<MarkId, PixelGrid>;       // block, miss (16x16)
export const THROW_SIZES: Record<SeatSize, { item; splat; effect; mark; stopPx }>;
export function seatSizeFromAvatarPx(px: number): SeatSize; // <34 portrait, <44 compact, else wide
export function gridToRects(g: PixelGrid): Array<{ x; y; w; fill }>;
```

`table/classMoves.ts`

```ts
export type ItemFate = 'bounce' | 'burn' | 'light' | 'slip' | 'pin' | 'consume' | 'puddle';
export interface ClassMove { cell: { row; col }; faces: 'left' | 'right' | 'front';
  effect: EffectId; effectSmall?: boolean; fate: ItemFate }
export const CLASS_MOVES: Record<AvatarClass, ClassMove>;
export const SPECIAL_MOVES: Partial<Record<`${AvatarClass}:${ThrowableId}`, ClassMove>>;
  // keys: 'monk:mug', 'bard:pie', 'sorcerer:snowball', 'ranger:tomato'
export function resolveClassMove(c: AvatarClass, item: ThrowableId): ClassMove;
```

`table/PixelArt.tsx`: `PixelArt({ grid, size, flip? })`, memoised, `display: block`.
`table/SpriteCell.tsx`: `SpriteCell({ avatarClass, row, col, size, mirrored? })`.

## Pose cells

All ten sheets were viewed. Each cell and facing in the UI-SPEC Surface 5 table matches what the sheet draws, so the registry copies the table unchanged. The rogue's cell 3,2 is the least clear facing: the raised arm and dust puff are on the left, but the face is close to front-on.

## For later plans

- **Effects have padding inside their grid.** Draw each grid centred on its anchor at `THROW_SIZES[size].effect`; do not crop or scale up to fill.
- **`arrow` points right.** Flip it for the other direction.
- **`puddle` sits on the bottom rows of its grid** (rows 10 to 15). Align the grid's bottom with the foot of the avatar (plan 13).
- **`ash` is a heap in rows 4 to 12**, roughly centred, for placing where the item was.
- **`ranger:tomato` has the same data as the ranger's class move.** Splitting the tomato on the arrow is plan 13's drawing work.

## Drawings I am least sure about

1. **Warrior `shield`:** a small round banded shield. At 28px it could read as a wheel or a button.
2. **Rogue `shadow`:** a see-through violet outline. At 28px it reads as a haze more than a person.
3. **`ash`:** dim grey, low contrast on a dark backdrop.
4. **`lightRays`:** thin gold shafts that can read as a tent or a hat at 28px.
5. **Mug splat:** reads clearly as a wave; whether it reads as ale depends on the colour.
6. **Snow puff at 16px:** the loose flecks become single pixels.
7. **Effects over poses:** at 32px on a 28px avatar, `shield`, `holyShield`, `fireball` and `strike` still cover much of the character.

The items, the red and cream splats and the two marks are the ones I am most confident in.

## How the art was checked

Every grid was rendered on `#16213e` with Playwright, enlarged and at its three spec sizes, with flat white silhouette sheets for the items, splats and marks, and a sheet of every move over its pose cell at 28px and 48px, mirrored and not. Files are in `C:\Users\Preston\AppData\Local\Temp\claude\s\345097147442\scratchpad\art-58-04\`. Redrawn after looking: the tomato (same silhouette as the snowball) and nine effects (most hid the whole character).

## Deviations from Plan

- **Task 1 commit:** the effect grids were drawn at the same time as the rest, then taken out of `throwArt.ts` for the first commit so each task has its own.
- **`PALETTE` is exported**, which the plan did not ask for. The tests use it to check that no other colour appears.
- **`holyShield` has no black outline.** The UI-SPEC names only "shield and arrow" as solid props, so it was treated as a glow.
- **Commit trailer:** `Claude Sonnet 5.6`, the model that wrote the code, not the `Opus` line in the executor rules.

No auto-fixed issues.

## Issues Encountered

The auto mode classifier blocked the first `git reset --hard <BASE>`. After `git status` showed a clean tree with no commits missing from BASE, the same command was sent once more on its own, as the block message allowed, and it ran.

## Known Stubs

None.

## Not verified

- Nothing was seen in the running app; no server was started and no component uses the art yet.
- The move sheet centres each effect over its pose. The real offsets and timing are plan 13's, so the look in motion is unknown.

## Self-Check: PASSED

- All six files exist and are committed in `467ae5a0` and `0c0af8ef`.
- `npx vitest run client/src/components/game/simple/table`: 8 files, 180 tests passed.
- Pre-commit full suite on `0c0af8ef`: 204 files, 2871 passed, 3 skipped.
- `npm run check`: exit 0. `npm run lint`: exit 0 (0 errors, 70 warnings); ESLint on the six new files printed nothing. `npm run lint:names`: exit 0.
- The plan's grep for `useGameState|useSpriteAnimation` in `SpriteCell.tsx` and `PixelArt.tsx` printed nothing.
