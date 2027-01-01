---
phase: 60-new-class-combat-items
plan: 16
subsystem: server
tags: [server, websocket, items]

requires:
  - phase: 60-new-class-combat-items
    provides: ItemManager rules and Supply Drop (60-14), supplyRefusal and the CombatManager item operations (60-11), ITEM_REFUSED_CODE and item:inventory (60-01), the client item store (60-08)
provides:
  - All seven items and Supply Drop working on the live server
  - item_refused code on every use_item refusal
  - item counts and running ability cooldowns sent again to a joining, reconnecting or far-behind socket
  - DEV_START_ITEMS, a local-only item grant at every battle start
affects: [60-17, 60-18, 60-19]

tech-stack:
  added: []
  patterns:
    - sendPlayerCombatItems is the one place that sends a socket its own combat state again

key-files:
  created:
    - server/devStartItems.ts
    - server/devStartItems.test.ts
    - server/websocket.items.test.ts
  modified:
    - server/domains/index.ts
    - server/domains/index.test.ts
    - server/websocket.ts
    - server/websocket.handlers.ts
    - server/websocket.handlers.test.ts
    - server/estimation.characterization.test.ts
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
    - client/src/lib/stores/useAbilities.tsx
    - .env.example

key-decisions:
  - "Cooldowns are sent again as ability:cooldown_started, to one socket, with the time left, the original expiresAt and the sequence number of the full state"
  - "They are sent during battle only, because the client clears cooldowns when it leaves battle"
  - "Not in a lobby and Unknown item type also carry item_refused"

requirements-completed: [ITEM-05, ITEM-06, AVAT-03]

duration: 15min
completed: 2026-12-31
---

# Phase 60 Plan 16: Live Wiring Summary

**The seven items and Supply Drop now work over a real socket, refusals carry one code, and a reload keeps both the item counts and the running ability cooldowns.**

## Task Commits

1. **Task 1: wire the domains** - `200d663a` (feat)
2. **Task 2: coded refusals and the resend** - `78c8346e` (feat)
3. **Added: client keeps the resent cooldowns** - `b5e8d9fb` (fix)

Each commit holds its tests. The tests were run and seen failing before the code (Task 1: 5 failed and the devStartItems file did not import; Task 2: 12 of 16 wire tests failed; client: 1 of 2 failed, and the other guards behaviour the change could have broken). There is no separate RED commit, since the pre-commit hook runs the full suite.

## What was built

- `ItemManager` has its combat, ability, effect and party dependencies; `AbilityManager` has `supplyRefusal`. `getParty` reads offline state from `lobby.offlinePlayerIds`.
- The Supply Drop listener is in `wireDomains`, so the simulator ignores Supply Drop.
- `use_item` refusals carry `item_refused`; the wrong-phase text is `Items only work during a battle.`; the item name is checked as an own key.
- `sendPlayerCombatItems` (in `websocket.handlers.ts`) runs after `sendFullState` on `join_lobby`, token reconnect and a full-state answer to `request_missed_events`. It sends nothing in a Simple lobby, and uses the server's player id only.
- `DEV_START_ITEMS` is read in `server/devStartItems.ts`, called from `wireDomains`. It works only when `NODE_ENV` is `development` or `test`.
- The ability error path still sends plain text, as the plan allows.

## Deviations from Plan

**1. [Orchestrator addition] Running cooldowns are sent again**
- **Issue:** after a reload the client had no cooldowns, so Cold brew read as "nothing cooling down" and sent nothing.
- **Fix:** the server sends `ability:cooldown_started` for each of the player's running cooldowns, before `item:inventory`, to that socket only.
- **Commit:** `78c8346e`

**2. [Rule 3] Two small client changes the resend needed, outside `files_modified`**
- The only client listener for `ability:cooldown_started` was in `useAbilitySync`, mounted by the lazy `BattleScreen`. On a reload the event arrives before that. `eventHandlers.ts` now stores your own cooldown too, the same way it handles `item:inventory`.
- `startCooldown` ignores a cooldown with an `expiresAt` it already has, so a socket reconnect without a reload doesn't restart the ring.
- Only `startCooldown` is called: no toast, sound or animation.
- **Commit:** `b5e8d9fb`

## Verification

| Command | Result |
|---------|--------|
| `npx vitest run server/domains/index.test.ts server/devStartItems.test.ts server/devForceBoss.test.ts` | 3 files, 62 tests passed |
| `npx vitest run` on websocket.items, websocket.handlers, websocket.rejoinEffects, estimation.characterization, throwPrivacy.contract, voteSecrecy.contract | 6 files, 95 passed, 3 skipped |
| `npx vitest run client/src/lib client/src/pages client/src/components/game` | 191 files, 2951 tests passed |
| Full suite, pre-commit hook on `b5e8d9fb` (stands for `npm test`) | 328 files, 5791 passed, 5 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | exit 0, 75 warnings, 0 errors |
| `npm run lint:names` | passed |
| `git grep -n "in ITEM_DEFINITIONS" -- server/websocket.ts` | no match |

### Live run

Local development server with in-memory storage and `DEV_START_ITEMS=bomb:2,cold_brew:1`, driven by Playwright in Chromium at 1280x800, solo Artificer with a dev-granted Master tier.

- Bomb: boss HP **841 before, 741 after**.
- Weak Point used, then the page reloaded: the server sent the cooldown (17974 ms left) and `{"bomb":1,"cold_brew":1}`; the button showed 15s left; the only toast was `Reconnected!`; no `request_missed_events` was sent.
- Cold brew then sent `use_item`, got `ability:cooldowns_reset`, and the countdown disappeared. No `game_error`.

## Not verified

- No phone viewport, Safari or real device. Supply Drop was tested over real sockets, not in a browser.
- A production server was not started. The `NODE_ENV` allowlist is covered by unit tests for `production`, unset and other values.

## Found, not fixed

- **A reload loses the class mastery display for a player who is not signed in.** In the live run the ability buttons showed `Expert` / `Master` locks after the reload, because `class_mastery:sync` is sent to signed-in users only. The server still has the tier. The running countdown shows behind the lock, but the locked button can't be pressed. This is not from this plan.
- **The client may keep `revivedBy` between tickets** (reported by 60-13). The server deletes it without an event, and `proceed_next_level` sends no `battle_started` lobby. I found no client handler that clears it; not reproduced.
- After a gap too large to replay, or a socket reconnect, a cooldown the server ended while the client was away stays on screen until it expires. The resend adds cooldowns and clears none.

## For later plans

- Browser checks can start the server with `DEV_START_ITEMS=revive_token:1,bomb:2`. `scripts/e2e/server.mjs` passes the variable through from the shell.

## Self-Check: PASSED

The three created files exist; commits `200d663a`, `78c8346e` and `b5e8d9fb` are in `git log`.
