---
phase: 60-new-class-combat-items
plan: 04
subsystem: assets
tags: [art, pixel-art, python, pillow, scripts]

requires: []
provides:
  - Portrait and sprite sheet image prompts for the Artificer, with a row-by-row fallback
  - scripts/art/prepare_class_art.py (background removal, cell alignment, checks)
  - scripts/art/class-approval-sheet.ts (one self-contained approval page)
affects: [60 art checkpoint]

tech-stack:
  added: []
  patterns: ["prepare_class_art.py imports the magenta removal from prepare_boss_art.py"]

key-files:
  created:
    - .planning/phases/60-new-class-combat-items/60-IMAGE-PROMPTS.md
    - scripts/art/prepare_class_art.py
    - scripts/art/class-approval-sheet.ts
  modified: []

key-decisions:
  - "Blobs under 0.05% of a sheet cell (32px at 256) are dropped as noise before the edge check"
  - "A portrait is cropped to the figure, scaled to fit and set on the bottom edge"
  - "Row files are brought to the same cell width, then all 16 poses share one scale"

patterns-established: []

requirements-completed: []

completed: 2026-12-31
---

# Phase 60 Plan 04: Class art prompts and tools Summary

**Two ready-to-paste Artificer image prompts, a cleanup script that turns generated pictures into the game's 1024px files, and a one-page approval sheet, both tools run on the Monk art.**

## Action for the orchestrator

**Give the user `.planning/phases/60-new-class-combat-items/60-IMAGE-PROMPTS.md` now**, not at the art checkpoint. Making the images takes the user's time and no code waits for them.

AVAT-02 is listed in the plan's `requirements`, but this plan only prepares the art. It is not complete until the art is approved, so it is not claimed here.

## Task Commits

1. **Task 1: Image prompts** - `1a9dc98a` (docs)
2. **Task 2: Cleanup script and approval page** - `003643b3` (feat)

## When the images arrive

```bash
python -I scripts/art/prepare_class_art.py --kind portrait --in <folder>/portrait.png --out <scratch>/artificer-portrait.png
python -I scripts/art/prepare_class_art.py --kind sheet --in <folder>/sheet.png --out <scratch>/artificer-sheet.png
npx tsx scripts/art/class-approval-sheet.ts --portrait <scratch>/artificer-portrait.png --sheet <scratch>/artificer-sheet.png --out <scratch>/class-sheet.html
```

For row images, pass `--in row1.png row2.png row3.png row4.png`. After approval, copy the two files into `client/public/images/`, or rerun with `--out` there and `--force`.

## Verification results

Test inputs and outputs were in the session scratchpad. Nothing was written under `client/public` (`git status --short client/public` is empty).

| Run | Result |
|---|---|
| Monk sheet on magenta, unchanged | Rejected, exit 1: poses at row 1, columns 1, 2 and 3 touch their cell edge |
| Monk sheet with each cell shrunk to 225px inside its cell | 1024x1024 RGBA, 16 of 16 cells filled, 62.2% transparent, 0 near-magenta pixels |
| The same as four row files | Same numbers |
| One pose moved over its cell edge | Rejected, exit 1: "the pose at row 0, column 1 touches its cell edge" |
| Monk portrait | 1024x1024 RGBA, 47.4% transparent, 0 near-magenta pixels |
| `--out client/public/images/avatars/artificer.png` without `--force` | Refused, exit 1 |
| Approval page from the Monk files | Written; the top of the page was screenshotted in Chromium and looked right |
| `prepare_boss_art.py` on `heisenbug.png`, BASE copy and current | Both `cd4642a54ddea7d721117f55b7f6a0e1fae349a76156827084c3df95bc5ba5bd`; the file is unchanged |
| Task 1 verify command (greps) | Passed |
| `npm run lint` | 0 errors, 75 warnings, none from the new files listed in the output tail |
| `npm run lint:names` | Passed |
| Pre-commit hook, both commits | 310 files, 5396 tests passed, 3 skipped |

## Deviations from Plan

**1. [Rule 1] The Monk round trip needed a spaced copy.** The existing Monk sheet has three poses whose feet run into the row below, so the edge check the plan asks for correctly rejects it. The passing round trip used a copy with each cell shrunk inside its own cell. No repo file was changed.

**2. [Rule 2] Noise specks are dropped and hidden colour is cleared.** The Monk sheet has stray 1 to 30px blobs that would otherwise count as "touching the edge" and shift the baseline. The outputs also set fully transparent pixels to zero, so no unseen picture content is shipped (T-60-05).

**3. Small wording fix in the prompts, in the Task 2 commit.** The existing portraits turned out to be transparent; the blurred backdrop is hidden colour that some tools show.

## Not verified

- No Artificer art exists yet, so the tools have not seen real generator output. A generated sheet whose poses stray over the grid will be rejected and need regenerating or the row fallback.
- With row files, poses are not resized per row. If the tool draws one row's character larger, it stays larger; the approval page will show it.
- The walk animation and the lower part of the approval page were not checked by eye.

## Known Stubs

None.

## Self-Check: PASSED

The three created files exist and commits `1a9dc98a` and `003643b3` are in the branch history.
