---
phase: 60-new-class-combat-items
plan: 17
subsystem: testing
tags: [e2e, layout, accessibility, playwright]

requires:
  - phase: 60-new-class-combat-items
    provides: the item panel and bar, Exposed cues, avatar screen, claw block and live wiring (60-07, 60-09, 60-10, 60-12, 60-13, 60-16)
provides:
  - Local browser specs for UI-SPEC checks 1 to 6, 8 and 9 (check 7 is avatar.spec.ts)
  - "`// items:` header line for scripts/e2e/phone-wide.mjs"
  - Fixes for the desktop item bar, boss chips, Tab and item cell focus outline
affects: [60-18, 60-19]

tech-stack:
  added: []
  patterns:
    - phone-wide spec files set DEV_START_ITEMS with an `// items:` header line

key-files:
  created:
    - e2e/phone-wide/items.spec.ts
    - e2e/phone-wide/items-desktop.spec.ts
    - e2e/phone-wide/artificer.spec.ts
  modified:
    - scripts/e2e/server.mjs
    - scripts/e2e/phone-wide.mjs
    - e2e/new-bosses.spec.ts
    - e2e/helpers/phone-battle.ts
    - e2e/helpers/solo-battle.ts
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/PlayerController.tsx
    - client/src/components/game/PlayerController.test.tsx
    - client/src/components/game/combat/ItemBar.tsx
    - client/src/components/game/combat/ItemBar.test.tsx

key-decisions:
  - "Up to 600px high (was 500px) the desktop bar uses 44px cells"
  - "Up to 500px high the boss chips sit left of the HP bar and drop their glyph"
  - "Shift+Tab moves focus, and so does Tab from a control reached that way. Any other Tab still opens the controls window"

requirements-completed: [AVAT-02, AVAT-03, ITEM-05]

duration: 55min
completed: 2026-12-31
---

# Phase 60 Plan 17: UI-SPEC Browser Checks Summary

**UI-SPEC checks 1 to 9 are automated and pass in Chromium, after fixing four desktop problems they found.**

## Task Commits

1. **Task 1: items on phones, items for the launcher** - `c59677b5` (test)
2. **Task 2: desktop bar and the silence spec** - `499eebb9` (fix)
3. **Task 3: Exposed, downed, claw, text sizes** - `f5dff183` (test), `46325490` (lint fix in a unit test)

A last commit with this summary also drops an unused import from `artificer.spec.ts`.

## Product problems found and fixed

Each was seen failing in the browser first.

| Problem | Fix | File |
|---------|-----|------|
| At 1280x550 the seven-type bar ran under the bottom HUD | Compact 44px grid up to 600px high | `ItemBar.tsx` |
| In a 500px-high window the open voting panel covered both boss chips, leaving their icons | Chips go left of the HP bar. At 1024 wide they then hit Team Stats, so the glyph is hidden and padding narrowed there | `BossDisplay.tsx` |
| Every Tab opened the controls window, so no item cell could be reached by keyboard | Shift+Tab moves focus; Tab from a control reached that way does too | `PlayerController.tsx` |
| Item cells had the browser's default focus ring, not the 2px gold one | Added the outline classes | `ItemBar.tsx` |

The first two change UI-SPEC numbers or copy and need a look in the walkthrough: the 600px breakpoint, and the chip without its glyph on the left in short windows. The Tab rule changes a key binding (Shift+Tab used to open the controls window too).

## Checks that were wrong, and corrected

- **Full-HP Heal Potion:** the boss damages everyone every few seconds, so HP is rarely full. The spec heals right after a hit, then sends the refused potion. `heal_potion` starts at 5 for this.
- **Item counts:** `damage_boost` and `shield` start at 5, not 2, because a double tap uses one at each of seven sizes.
- **Boss chips:** first staged with 20 s, which the game never shows. Both effects last 8 s.
- **Low quality:** Low alone also turns on reduced motion, so the moving claw is checked with animations set back to full. The still frame is covered by the reduced runs.
- **Claw sides:** a phone table can have two columns, so the two sides are checked on two seats.

## Verification

| Command | Result |
|---------|--------|
| `npm test` (pre-commit hook on `46325490`) | 328 files, 5795 passed, 5 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 75 warnings |
| `node scripts/e2e/phone-wide.mjs items items-desktop actions artificer avatar revive --jobs 3` | all 8 parts passed |
| `node scripts/e2e/forced-boss.mjs` | meeting-lich 27 passed, bug-hydra 5 passed, heisenbug 28 passed and 1 failed |
| `node scripts/e2e/forced-boss.mjs heisenbug -- --grep "holds the timer"` | 10 passed, including the one that failed |
| overlays, battle, accessibility, phone-layout and smoke specs, chromium | 18 passed, 2 skipped |
| `git status --short e2e/visual` | empty |

The one failure was the intro card at 768x1024, reduced motion: the spec found no changed timer value to read. It passed on the rerun.

## Seen in screenshots, not fixed

- Greyed desktop item cells (40% opacity) are very faint, and so is the gold focus outline on them.
- At 1280x720 the desktop avatar screen's third card row puts `Confirm Avatar` at the window's bottom edge, with its lower border cut off.
- At 667x325 the items panel's X sits on the header line, and the last row needs scrolling (the UI-SPEC allows that).
- The existing ability toast (`Weak Point Activated!`) covers the top of the boss on phones.

## Not verified

- No real phone, Safari or Firefox. Thumb reach, emoji rendering and the 53px portraits are still open.
- No screen reader. The announcement was checked in the DOM only.
- Desktop windows narrower than 1024px and 500px high.
- From reading the code only: `PlayerController` prevents the default for Space (jump), so a focused item cell probably answers Enter but not Space.
- `revivedBy` possibly not cleared between tickets (reported in 60-13 and 60-16) was not checked.

## Self-Check: PASSED

The three new specs exist; commits `c59677b5`, `499eebb9`, `f5dff183` and `46325490` are in `git log`.
