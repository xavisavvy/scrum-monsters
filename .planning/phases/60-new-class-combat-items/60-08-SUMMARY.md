---
phase: 60-new-class-combat-items
plan: 08
subsystem: ui
tags: [client, items, stores, hooks]

requires:
  - phase: 60-new-class-combat-items
    provides: ITEM_REFUSALS, ITEM_REFUSED_CODE, item:inventory, fromPlayerId, removed, ability:cooldowns_reset (60-01)
provides:
  - useItemStore that survives refusals, dropped sockets and reloads, with gift toasts and a live-region announcement
  - Cooldown display that follows only your own events
  - useItemRefusals and useCountPulse for the phone panel and desktop bar
affects: [60-12, 60-13, 60-16]

tech-stack:
  added: []
  patterns:
    - Early refusals are a display hint; the server repeats every check

key-files:
  created:
    - client/src/lib/stores/useItemStore.test.ts
    - client/src/lib/hooks/useItemRefusals.ts
    - client/src/lib/hooks/useItemRefusals.test.ts
    - client/src/lib/hooks/useCountPulse.ts
    - client/src/lib/hooks/useCountPulse.test.ts
    - client/src/pages/GamePage.items.test.tsx
  modified:
    - client/src/lib/stores/useItemStore.tsx
    - client/src/lib/stores/useAbilities.tsx
    - client/src/lib/stores/useAbilities.test.ts
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
    - client/src/pages/GamePage.tsx

key-decisions:
  - "Your own item outcomes and refusals share the toast id item; gifts, Supply Drop and being revived have their own ids so they are not replaced"
  - "useItemRefusals returns the noneHeld sentence for an item you hold none of"

requirements-completed: [ITEM-05, AVAT-03]

duration: 20min
completed: 2026-12-31
---

# Phase 60 Plan 08: Client Item and Ability Stores Summary

**A refused or unanswered item no longer blocks the next one, gifts and successes each get one sentence, and two hooks tell both layouts when to grey out an item.**

## Task Commits

1. **Task 1: item store, toasts, inventory event** - `9f6ce112` (feat)
2. **Task 2: cooldown reset and second toast** - `7018b3e2` (feat)
3. **Task 3: early refusals and count pulse** - `5a3c662c` (feat)

## What was built

- `pendingItem` clears on `game_error`, on `disconnect` and after 5 s. The last two show `Couldn't use the item. Try again.` once.
- `GamePage` toasts `item_refused` with id `item` for 2.5 s.
- `item:inventory` is handled with the global socket handlers; only your own id, known item types and counts 1 to 5 are accepted.
- `shouldResetInventory` keeps counts on a join or reload and clears them when you leave a lobby.
- `ability:cooldowns_reset` and `ability:cooldown_started` are filtered by your player id. `ability:used` with `supply` has no generic toast.
- `useItemRefusals()` and `useCountPulse(count)` as in the plan. `useItemStore` also has `announcement`.

## Deviations from Plan

**1. [Rule 3] One new test file outside `files_modified`**
- `client/src/pages/GamePage.items.test.tsx` counts the refusal toast: the toast lives in `GamePage`, so a store test cannot prove it. Commit `9f6ce112`.

**2. Where the previous lobby id is kept**
- It is a module variable in `GamePage.tsx`, not a ref. A ref is lost when the page unmounts, and counts from one lobby would then carry into the next.

**3. Choices the plan did not cover**
- Supply Drop splits missing from the UI-SPEC are worded the same way: `you got a {item}, and {name} got one`, `you got a {item}`, `you got 2 items`.
- `announcement` empties after 3 s, so the same gain can be read out again.
- A Cleanse that reports nothing removed shows no toast.
- `ability:used` from a teammate still shows the "Activated!" toast as before, but no longer ends your own wait.

No existing test relied on the missing player id filter.

## Verification

All run in the worktree with `VITEST_MAX_WORKERS=4`.

| Command | Result |
|---------|--------|
| `npx vitest run client/src/lib/stores/useItemStore.test.ts client/src/lib/socket client/src/pages client/src/components/game/phone` | 29 files, 482 tests passed |
| `npx vitest run client/src/lib/stores/useAbilities.test.ts` | 1 file, 12 tests passed |
| `npx vitest run client/src/lib/hooks/useItemRefusals.test.ts client/src/lib/hooks/useCountPulse.test.ts` | 2 files, 20 tests passed |
| `npm run check` | exit 0 after each task |
| Full suite, pre-commit hook on `5a3c662c` (stands for `npm test`) | 317 files, 5512 passed, 3 skipped |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `npm run lint:names` | exit 0 |

Tests and code were committed together, one commit per task, so there is no separate RED commit.

## Not verified

- No browser check. The toasts and live region have not been seen or heard, and no component renders `announcement` or calls the two hooks yet.
- The server does not send `item:inventory`, gifts or cooldown resets yet (60-14, 60-16); tests use emitted events.

## For later plans

- **60-12 and 60-13:** render `useItemStore(s => s.announcement)` in a polite live region that is always mounted. An early-refusal tap should toast the sentence with `{ id: 'item', duration: 2500 }` and send nothing.
- **60-12 and 60-13:** `useItemRefusals` returns full sentences; use `refusalReason` for the short row text.
- **60-16:** send `item:inventory` after `lobby_joined` or `lobby_sync`, as its plan does after the full state. The client drops it while it does not yet know its own player id.
- After a reload the client does not know running cooldowns, so Cold brew reads as "nothing cooling down" until an ability is used again. The ability buttons show the same. A phase change out of battle also clears them on the client.

## Self-Check: PASSED

The created files exist and the three task commits are in `git log`.
