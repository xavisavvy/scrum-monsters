---
phase: 58-throwing
plan: 09
subsystem: ui
tags: [art, approval, checkpoint]

requires:
  - phase: 58-throwing plan 02
    provides: "Swapped ranger and rogue art, splat.wav"
  - phase: 58-throwing plan 04
    provides: "Item, splat, effect and mark grids, and the class move table"
provides:
  - "scripts/art/throw-contact-sheet.ts: one self-contained approval page drawn from the game's own registries"
  - "The user's approval of the art, the class swap and the splat sound"
  - "Redrawn shield, holyShield and shadow effects"
affects: [58-13, 58-16]

tech-stack:
  added: []
  patterns:
    - "Effects leave the middle of the 16 x 16 grid clear, because that is where the character stands"

key-files:
  created:
    - scripts/art/throw-contact-sheet.ts
  modified:
    - client/src/components/game/simple/table/throwArt.ts

key-decisions:
  - "The warrior's shield is held out in front, seen from the side"
  - "The paladin stands inside a hollow shield of light"
  - "The rogue's shadow has the shape of the rogue's pose and is drawn behind it"

requirements-completed: [THROW-01, THROW-08]

completed: 2026-12-24
---

# Phase 58 Plan 09: Art approval Summary

**The user approved the throwing art, the ranger and rogue swap and the splat sound on 2026-12-24, after three class effects were redrawn.**

`requirements-completed` is copied from the plan frontmatter. The class moves are not animated until plan 13.

## Approval

| Date | Question put to the user | Answer |
|------|--------------------------|--------|
| 2026-12-24 | "Approve the art, swap and sound, with the rogue, paladin and warrior effects redrawn?" | "Yes, redraw those" |
| 2026-12-24 | "Approve the redrawn warrior, paladin and rogue, so I can build the class-move animations?" | "Approve all three" |

The second question came with a note that the first answer was being treated as approval of everything else, sound included. The user did not say whether they had played the sound; the walkthrough in plan 16 should play it in the game.

## Requested changes

| Change | File |
|--------|------|
| `shield`: was a round shield covering the warrior; now seen from the side, in front of them | `client/src/components/game/simple/table/throwArt.ts` |
| `holyShield`: was a solid shield with a cross; now a hollow outline around the paladin | `client/src/components/game/simple/table/throwArt.ts` |
| `shadow`: was a scattered figure over the rogue; now a solid shape of the pose, behind them | `client/src/components/game/simple/table/throwArt.ts` |

No class changed its pose, its item fate or its joke. `classMoves.ts`, its test and the sound are unchanged.

## Task Commits

1. **Task 1: Contact sheet** - `chore(58-09): add the throwing art approval sheet`
2. **Task 2: Redraw after review** - `fix(58-09): redraw the warrior, paladin and rogue effects`

## For plan 13: what the approved pictures show

These win over the older UI-SPEC Surface 5 rows where they differ.

- **`shield` is drawn for a thrower on the right.** Flip it when the thrower is on the left, like `arrow`. It sits between the pose and the item.
- **`holyShield` is symmetrical** and never needs flipping. It fills the box; the item is drawn over it.
- **`shadow` is drawn behind the pose**, unmoved, where the rogue stood. It is drawn for the unmirrored pose, so mirror it whenever the pose is mirrored.
- **The rogue slides away from the thrower**, not always to the outer side. The slide is a sixth of the avatar's width: 8px at 48px, about 5px at 28px. The user was told it would be shorter on small screens.
- **`fireball` and `magicPuff` are drawn over the item, at the item.** Every other effect is centred on the avatar and under the item.
- **"Small" effects** are two thirds of the normal effect size.
- `ash` appears at the item; `puddle` has its bottom edge on the bottom edge of the box.

## Checks

- `throwArt`, `classMoves` and `useAudio.volume` tests: 74 passed.
- Full suite in the commit hook: 209 files, 3018 passed, 3 skipped.
- ESLint on `scripts/art`, `scripts/audio` and the table folder: exit 0.
- `gsd-sdk query check auto-mode --pick active` printed `false`. Nothing was pushed or merged.

## Self-Check: PASSED

- Both files are in the two commits above, and no generated page or picture is in the repo.
- Both answers are quoted from the user's own messages.
