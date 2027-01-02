---
phase: 60-new-class-combat-items
plan: 18
subsystem: ui
tags: [art, sprites, checkpoint]

requires:
  - phase: 60-new-class-combat-items
    provides: cleanup script, approval sheet, claw block and browser specs (60-04, 60-05, 60-17)
provides:
  - Approved Artificer portrait and 4 x 4 sprite sheet
  - One claw, not two, when the Artificer blocks at the Simple table
  - Walking left faces left in battle and in the lobby, for every class
affects: [60-19, 68]

key-files:
  created:
    - .planning/phases/60-new-class-combat-items/60-APPROVALS.md
    - client/src/components/game/PlayerCharacter.facing.test.tsx
  modified:
    - client/public/images/avatars/artificer.png
    - client/public/images/sprites/artificer.png
    - client/src/components/game/simple/table/classMoves.ts
    - client/src/components/game/PlayerCharacter.tsx
    - client/src/hooks/useSpriteAnimation.ts

key-decisions:
  - "The user changed D-21: Claude generated the images with the user's local ComfyUI; the user picked the portrait and approved the result"
  - "The block move at the Simple table uses the standing side pose (2,0); battle keeps the claw pose (3,2)"
  - "Mirroring when walking left is per class: bard, rogue and wizard are drawn facing left in that row"

requirements-completed: [AVAT-02]
completed: 2027-01-01
---

# Phase 60 Plan 18: Artificer Art Summary

**The approved Artificer replaces the stand-ins, and walking left no longer looks like walking backwards.**

## Deviations

- **D-21 changed by the user.** See 60-APPROVALS.md.
- **Found when the user asked about the walk:** in battle the hit effect's `transform` replaced the sprite's mirroring, so most classes walked left facing right. In the lobby the mirroring worked, but bard, rogue and wizard are already drawn facing left, so they walked backwards there. Both are fixed and tested.

## Checks

- Neither image equals another class's file. `prepare_class_art.py` accepted the sheet (16 of 16 cells).
- `phone-wide.mjs artificer avatar`: passed with the approved art and the new pose.
- Recorded the Artificer, Warrior and Bard walking right, left and up in a real battle. The screenshots were kept outside the repo and are not archived.

## Known limits

- The drawn claw still covers the Artificer's face while it holds the item (about half a second). For the user to judge at the walkthrough.
- Walking up has one frame in every class sheet, so nobody's legs move. The side walk alternates a stride and a standing pose.
- The ten older sheets mix back views and attack poses into the walk-right row. After the user's "most of them walk backwards atm", walking right uses the mirrored walk-left row instead. Phase 68 redraws the sheets.
