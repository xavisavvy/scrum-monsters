---
phase: 60-new-class-combat-items
plan: 14
subsystem: api
tags: [server, items]

requires:
  - phase: 60-new-class-combat-items
    provides: ITEM_REFUSALS, the seven-item registry and weighted selectRandomItemType (60-01), the Cleanse, cooldown, Bomb and Revive token operations (60-11)
provides:
  - ItemManager.useItem in one order (check, take, apply) for all seven items
  - ItemManager.supplyRefusal and supplyDrop
  - ItemManager.topUp and awardItem's fromPlayerId
affects: [60-16]

tech-stack:
  added: []
  patterns:
    - A private refusalFor decides every refusal before the item is taken, and changes nothing

key-files:
  created:
    - server/domains/ItemManager.supplyDrop.test.ts
  modified:
    - server/domains/ItemManager.ts
    - server/domains/ItemManager.test.ts

key-decisions:
  - "A spectator or a player who joined mid-ticket is refused with the notInBattle sentence"
  - "An item whose dependency is not wired is also refused with notInBattle, and kept"
  - "item:effect_applied names the user in targetIds, except for a Revive token, which names the revived player"

requirements-completed: []

duration: 12min
completed: 2026-12-31
---

# Phase 60 Plan 14: ItemManager Rules and Supply Drop Summary

**The server now checks an item before taking it, applies all seven, and hands out Supply Drops. The new dependencies are not wired into the live game yet (60-16).**

## Task Commits

1. **Task 1: Check, take, apply** - `70656ae8` (feat)
2. **Task 2: Supply Drop** - `966f206c` (feat)

Each task is one commit with its tests. The tests were run and seen failing before the code was written; there is no separate RED commit, since the pre-commit hook runs the full suite.

## What was built

- `useItem` refuses in this order: downed or out, no battle, none held, then the item's own reason. Only then is the count lowered, `item:used` emitted and the effect applied, all synchronously.
- Every sentence comes from `ITEM_REFUSALS`. The three old error texts are gone from `ItemManager`.
- Bomb reports the final damage in `value`; Cleanse lists what it ended in `removed`.
- `supplyDrop` gives one item each to the connected allies first in line (fighting, then downed, then out or not in the fight; fewest items; lobby order) and the rest to the caster.
- `supplyRefusal` returns the bags-full sentence only when neither the caster nor a connected ally has room. It rolls nothing.
- Ticket drops are unchanged, including a roll onto a full stack being lost.

## Deviations from Plan

**1. [Test fixtures] Old tests used a Heal Potion at full HP**
- **Issue:** four tests in `ItemManager.test.ts` used a player at 100 of 100 HP, which D-14 now refuses.
- **Fix:** the mock player in those two blocks starts at 50 HP. Their assertions are unchanged. The three tests for the old error texts now expect the `ITEM_REFUSALS` sentences.
- **Commit:** `70656ae8`

## Verification

All run in the worktree with `VITEST_MAX_WORKERS=4`.

| Command | Result |
|---------|--------|
| `npx vitest run server/domains/ItemManager.test.ts server/domains/CombatManager.debuffs.test.ts server/domains/combatEffects.test.ts` | 3 files, 106 tests passed |
| `npx vitest run server/domains/ItemManager.supplyDrop.test.ts server/domains/ItemManager.test.ts` | 2 files, 71 tests passed |
| `npm run check` | exit 0 |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| Full suite, pre-commit hook on `966f206c` (stands for `npm test`) | 325 files, 5709 passed, 5 skipped |

gitleaks is not installed on this machine, so the hook skipped local secret detection.

## Not verified

- No live game or browser run.

## For 60-16

- Wire into `server/domains/index.ts`: the four `combatManager` methods, `abilities`, `effects`, `getParty` and the `supplyDrop` / `supplyRefusal` callers. `abilities.hasActiveCooldown` is `getActiveCooldowns(...).length > 0`.
- Until then, the live game refuses Bomb, Revive token, Cold brew and Cleanse with `Items only work during a battle.` and keeps them. Without `getParty`, a Supply Drop would give the caster all three.
- A Heal Potion at full HP is already refused in the live game.
- `useItem` returns only the sentence. `server/websocket.ts` still sends it without the `item_refused` code, and its wrong-phase check still says `Items only usable in battle phase`.
- A Bomb that defeats the boss emits the damage and defeat events before its `item:effect_applied`.
- ITEM-05, ITEM-06 and AVAT-03 are not complete with this plan.

## Self-Check: PASSED

`server/domains/ItemManager.supplyDrop.test.ts` exists; commits `70656ae8` and `966f206c` are in `git log`.
