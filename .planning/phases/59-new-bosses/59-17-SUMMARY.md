---
phase: 59-new-bosses
plan: 17
subsystem: game
tags: [bosses, art, walkthrough, balance, docs]

requires:
  - phase: 59-new-bosses
    provides: "both bosses, their mechanics, screens, browser checks and art tools (59-01 to 59-16, 59-18)"
provides:
  - "Heisenbug and Meeting Lich released with user-approved art and wording"
  - "A guide for adding a boss, tested by following it"
  - "Eight walkthrough stops accepted by the user"
affects: [phone battle layout, link previews]

key-decisions:
  - "The intro card shows for 4 seconds, not 3"
  - "Phones show only the boss's name; larger screens keep the ticket and player counts"
  - "Ordinary attack warnings stay off"

requirements-completed: [BOSS-07, BOSS-08, BOSS-09, BOSS-10]

completed: 2026-12-26
---

# Phase 59 Plan 17: Approval, release and walkthrough Summary

**Both new bosses are on in the branch with approved art, and the user accepted all eight walkthrough stops. Shipping is still the user's call.**

## Task commits

1. **Approvals and release:** `8df6f51c`
2. **Guide:** `8df6f51c`, `6263481d`
3. **Walkthrough:** fixes below, record in `59-WALKTHROUGH.md`

## The guide, tried out

A throwaway boss, "Scope Goblin", was built in a temporary worktree from the guide alone. It needed the boss id, six map entries (the build named exactly those six) and one definition file. All are steps in the guide. Types passed, 48 of 48 simulation cells were on target, and nothing from it was committed.

## Fixed during the walkthrough and review

- `5c9b8f92` MISS floats over the boss, not its health bar
- `36f1f0d9` Objective Complete pictures the beaten boss
- `9a39b57c` Meeting Lich sits lower, clear of the boss card
- `59db5c24` clicks pass through the level-up celebration (older bug)
- `1515d700` team attack effects stay off the next boss (older bug)
- `f4b39485` short boss title on phones; the rotate icon holds still with reduced animations
- `6995647f` six code review findings, see `59-REVIEW.md`

## Verification

- Full suite 4054 passed, 3 skipped. Types and lint clean. Strict simulation 42/42. The golden table is unedited.
- Browser runs passed for all three forced bosses. See `59-VALIDATION.md` for one failed run on a busy machine.
- PR 317 and PR 318 are in the branch.

## Left open

- The phone battle screen is crowded for every boss. The user calls it "not usable" and wants the mobile screens reworked in their own phase.
- The browser checks in `e2e/new-bosses.spec.ts` run only through `scripts/e2e/forced-boss.mjs`, not in CI.
- Reloading late in an intro shows the card for a fresh 4 seconds. A tap closes it.
- Battle report shows "Bosses Slain 0" when the host moves on before the boss's HP reaches zero.
- `heal_party` has no cooldown on the server.
