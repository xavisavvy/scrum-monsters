---
phase: 60-new-class-combat-items
plan: 01
subsystem: api
tags: [shared, items, events, socket-io]

requires:
  - phase: 59-new-bosses
    provides: player debuff types (silenced, drained) that a Cleanse removes
provides:
  - Seven-item registry with weighted drops (ITEM_ORDER, selectRandomItemType with rng and allowed list)
  - shared/itemCopy.ts refusal sentences, ITEM_REFUSED_CODE, refusalReason
  - exposed debuff and supply ability effect types with generated descriptions
  - ability:cooldowns_reset, item:inventory, fromPlayerId, removed, boss-hit source typed
affects: [60-12, 60-13, 60-14]

tech-stack:
  added: []
  patterns:
    - ITEM_ORDER is derived from ITEM_DEFINITIONS, so there is one list of items

key-files:
  created:
    - shared/itemCopy.ts
    - shared/itemCopy.test.ts
    - shared/itemTypes.test.ts
  modified:
    - shared/itemTypes.ts
    - shared/abilityTypes.ts
    - shared/abilityTypes.test.ts
    - shared/gameEvents.ts
    - server/events/eventTypes.ts
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts
    - client/src/lib/stores/useItemStore.tsx
    - client/src/components/game/phone/ActionButtons.tsx
    - client/src/components/game/combat/ItemBar.tsx

key-decisions:
  - "ITEM_ORDER is Object.keys(ITEM_DEFINITIONS); the order definitions are written in is the display order"
  - "borderColor is now a whole Tailwind class, and hex holds the colour for inline styles"

requirements-completed: [ITEM-05, ITEM-06]

duration: 15min
completed: 2026-12-31
---

# Phase 60 Plan 01: Item Registry and Event Contracts Summary

**Seven registered combat items with weighted drops, shared refusal sentences, and typed, bridged events for cooldown resets and item gifts.**

## Task Commits

1. **Task 1: item registry, weighted roll, refusal text, display maps** - `0b551847` (feat)
2. **Task 2: effect types, event fields, bridge** - `9d8336d7` (feat)

## What was built

- `ItemType` has seven ids. Each definition has a `dropWeight` (2, except 1 for `revive_token` and `cleanse`), and descriptions are built from the same constants as `power` and `durationMs`.
- `selectRandomItemType(rng = Math.random, allowed = ITEM_ORDER)` is a cumulative weighted pick.
- `ITEM_REFUSALS` holds the eleven UI-SPEC sentences. `refusalReason` returns the first one, including its full stop.
- `getItemDisplayInfo` returns `icon`, `color`, `borderColor`, `hex`, `name` and `description` for all seven.
- `exposed` and `supply` have their own `describeAbility` text. Existing descriptions did not change.
- The bridge sends `ability:cooldowns_reset`, and `fromPlayerId` / `removed` only when set. `source` on `combat:boss_damaged` stays off the wire. The golden hash test is untouched and passes.

## Deviations from Plan

**1. [Rule 1 - Bug] One-line change in `ItemBar.tsx` (not in `files_modified`)**
- **Found during:** Task 1
- **Issue:** `ItemBar` built `border-${info.borderColor}`. With `borderColor` now a whole class, as the plan asks, that would produce `border-border-[...]` and lose the item borders. The type check does not catch it.
- **Fix:** use `${info.borderColor}`. Its item list is unchanged and still belongs to 60-13. No other wave-1 plan lists the file.
- **Commit:** `0b551847`

**Other notes**
- The three existing `ITEM_BORDERS` entries on phones keep their old classes. Only the four new entries use the UI-SPEC hex colours.
- Each task is one commit with its tests, not separate failing-test and implementation commits: the pre-commit hook runs the full suite and the executor brief asks for one commit per task. There is no RED commit in git history.

## Verification

All run in the worktree with `VITEST_MAX_WORKERS=4`.

| Command | Result |
|---------|--------|
| `npx vitest run shared/itemTypes.test.ts shared/itemCopy.test.ts client/src/components/game/phone/ActionButtons.test.tsx server/domains/ItemManager.test.ts` | 4 files, 67 tests passed |
| `npx vitest run shared/abilityTypes.test.ts server/events server/sim/golden.test.ts` | 5 files, 176 tests passed |
| `npm run check` | exit 0 |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `npm run lint:names` | exit 0 |
| Full suite, pre-commit hook on `9d8336d7` (stands for `npm test`) | 312 files, 5430 passed, 3 skipped |

## Not verified

- No browser or visual check. The new colour classes and emoji have not been seen on screen.

## For later plans

- Until 60-14, a dropped new item does nothing when used: it is consumed and only `item:effect_applied` is sent.
- `ItemBar.tsx` and `ActionButtons.tsx` (`ITEM_TYPES`) still list three items (60-13 and 60-12).
- `item:inventory` is in `ServerToClientEvents` only. Send it straight to the socket; the bridge does not carry it.
- `borderColor` from `getItemDisplayInfo` is a full class. Do not prefix it with `border-`.
- `supply` buttons take the default blue border from `abilityBorderColor`.

## Self-Check: PASSED

`shared/itemCopy.ts`, `shared/itemCopy.test.ts`, `shared/itemTypes.test.ts` exist; commits `0b551847` and `9d8336d7` are in `git log`.
