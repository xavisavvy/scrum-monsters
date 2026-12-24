---
phase: 58-throwing
plan: 16
subsystem: testing
tags: [walkthrough, uat, simple-mode]

requires:
  - phase: 58-throwing
    provides: "Plans 01 to 15: the finished throwing feature, its approved art, browser tests and speed numbers"
provides:
  - "58-WALKTHROUGH.md: eight stops, each with the user's words and an outcome"
  - "58-REVIEW.md: 12 findings, 7 fixed"
  - "THROW-01 to THROW-08 accepted"
affects: []

tech-stack:
  added: []
  patterns:
    - "Browser tests count the pieces they have seen, not how many are on screen at once"

key-files:
  created:
    - .planning/phases/58-throwing/58-WALKTHROUGH.md
    - .planning/phases/58-throwing/58-REVIEW.md
  modified:
    - client/public/images/avatars/rogue.png
    - client/public/images/sprites/rogue.png
    - client/src/components/ui/SettingsPopover.tsx
    - client/src/components/game/RoleBadge.tsx
    - client/src/components/game/simple/ThrowSwitch.tsx
    - client/src/components/game/simple/table/PlayerNameplate.tsx
    - client/src/components/game/simple/table/ThrowLayer.tsx
    - client/src/components/game/simple/table/throwStore.ts
    - client/src/lib/settings/throwPrefs.ts
    - server/domains/ThrowManager.ts
    - e2e/helpers/simple-table.ts
    - e2e/simple-throw.spec.ts

key-decisions:
  - "The user accepted throwing's measured speed, although the 58-15 bar was missed in 3 of 4 set-ups"
  - "The rogue wears a dark hood and mask instead of the ranger's old look (user)"
  - "Low quality keeps hiding flights, although Auto puts nearly every Android phone on Low (D-26, confirmed by the user)"
  - "The wait, hit limit and block chances stay as built (user)"

requirements-completed: [THROW-01, THROW-02, THROW-03, THROW-04, THROW-05, THROW-06, THROW-07, THROW-08]

completed: 2026-12-24
---

# Phase 58 Plan 16: Walkthrough Summary

**The user went through all eight stops and accepted them. Nothing has been pushed.**

## What changed during the walkthrough

| Found at | Change | Commit |
|----------|--------|--------|
| Checks before Stop 1 | Lobby toasts no longer block the table tests | `a6044729` |
| Stop 1 | The rogue got a hooded, masked look | `de202f31` |
| Stop 4 | "Off" stays inside the settings panel | `a1cd7fd7` |
| Before Stop 7 | A co-host's name shows at the table, with a `+` | `0993a885` |
| Code review | Four warnings and three small findings fixed | the `fix(58-16)` commit after it |

## Checks

3240 unit tests pass, 3 skipped. Lint, types, names and build are clean. Browser tests: see "Checks after the walkthrough"
in `58-WALKTHROUGH.md`.

## Deviations from the plan

- **The phone stops were only partly done on a real phone.** The user's Android phone (Chrome 159) joined at Stop 7 and
  the user said it looks fine, but it shows no flights, because Low quality hides them. No phone was connected at Stop 8:
  the user judged pictures from a simulated one. So flights and sideways touch are untested on real hardware.
- **The new rogue was not looked at in Battle mode**, which uses the same art.

## Next

Ask the user before any push: pushing `main` puts it live.
