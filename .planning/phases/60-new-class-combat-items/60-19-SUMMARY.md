---
phase: 60-new-class-combat-items
plan: 19
subsystem: verification
tags: [walkthrough, release, checkpoint]

requires:
  - phase: 60-new-class-combat-items
    provides: plans 60-01 to 60-18
provides:
  - All nine walkthrough stops accepted by the user
  - Full names and readable numbers in battle, on desktop and phone
  - Class promotions announced again, in every class
  - A smaller claw that leaves the Artificer's face clear
affects: [68]

key-files:
  created:
    - .planning/phases/60-new-class-combat-items/60-WALKTHROUGH.md
    - .planning/phases/60-new-class-combat-items/60-REVIEW.md
  deleted:
    - client/src/components/game/TierUpToast.tsx

key-decisions:
  - "Revive Token and Cold Brew are written with two capitals, like the other items"
  - "Bombs give class XP; the boss has 10% more HP per Weak Point Artificer, up to 25%"
  - "Damage Boost and Shield Charm are refused and kept once the boss is dead (D-14)"
  - "Framer Motion ignores zIndex keyframes, so the claw changes layer with a timer"

requirements-completed: [AVAT-02, AVAT-03, AVAT-04, ITEM-05, ITEM-06]
completed: 2027-01-02
---

# Phase 60 Plan 19: Final Checks and Walkthrough Summary

**The user saw and accepted all nine stops. Results of every check are in 60-VALIDATION.md.**

## Changed during the walkthrough

- **Stop 2, 3:** full ability names; damage numbers in white with an outline, apart from XP numbers.
- **Stop 5:** Revive Token and Cold Brew.
- **Stop 8:** the combo line stays readable on phones. Promotions had been silent in production since 2026-12-11 (`0c25e4d3` stopped mounting the component that showed them); they are toasts now.
- **Stop 9:** the claw is a third smaller, grips at the waist, and starts behind her.

## Also fixed

- `main` was merged, with the late-joiner fix (PR 332). Its new test used a random item, which this phase's refusals could reject; it uses a fixed one now.
- The code review found 16 points, none critical. Nine are fixed; the other seven are listed in 60-REVIEW.md with the reason.

## What is not proven

- **Mastery in production.** That it is saved is proven by a test against real Postgres, not seen in production: sign-in is off there, so nobody's mastery is saved until it is turned on.
- **Real phones, Safari and screen readers.** The real-phone checks (thumb reach, mis-taps, emoji on iPhone and Android) were offered and not taken up, so they are untested.
- Windows narrower than 1024px at 500px high.
- Field Upgrade was seen live with a Warrior; the Rogue and Monk pairs are covered by unit tests. Cleanse on Drained is covered by unit tests only.

## Noticed, not changed

- The Ranger's arrow at the Simple table (Phase 58) also relies on zIndex keyframes, so it is probably drawn over the item too early.
- Two or more Artificers in a party of 5 or 8 leave the boss 6 to 10 points more HP at the end of a ticket than the target.

Merging puts the class live. It is the user's to do.
