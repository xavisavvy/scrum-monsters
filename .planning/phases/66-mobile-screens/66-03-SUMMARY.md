---
phase: 66-mobile-screens
plan: 03
subsystem: combat
tags: [server, combat, client, use-is-mobile]
requires:
  - phase: 66-01
    provides: desktop-check.mjs and the desktop reference
provides:
  - Every round starts with clean lobby combat records
  - revivedBy on the server's lobby copy, so it survives a reload
  - useIsMobile is right on the first render; MOBILE_QUERY is exported
affects: [66-mobile-screens hero line, phone screens]
key-files:
  created:
    - client/src/hooks/use-is-mobile.test.tsx
  modified:
    - server/domains/modes/battleProfile.ts
    - server/gameState.ts
    - server/gameState.playerHp.test.ts
    - client/src/hooks/use-is-mobile.tsx
key-decisions:
  - "The round reset changes entries in place, because a disconnected player's saved combat state is the same object"
requirements-completed: []
duration: 15min
completed: 2026-12-27
---

# Phase 66 Plan 03: Combat State Between Tickets and First-Render Phone Check Summary

**The leftover downed state was real and is fixed: every ticket now starts with full-health, standing heroes, and a phone is recognised on the first render.**

MOBL-01 and MOBL-05 are not marked complete; later plans build the screens.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | c9b02bb2 | reset at round start, revivedBy on the server copy |
| 2 | 17aa8198 | synchronous phone check |

## The leftover reproduced

The first test, run on untouched source (a hero downed on ticket 1, then ticket 2 begins):

```
FAIL  server/gameState.playerHp.test.ts > ... > a hero downed on one ticket starts the next one standing after proceed_next_level
AssertionError: expected { hp: +0, maxHp: 100, …(3) } to match object { Object (hp, maxHp, ...) }
-   "hp": 100,
-   "isDowned": false,
+   "hp": 0,
+   "isDowned": true,
```

The other three new server tests also failed before the fix. The `start_battle` one failed only on a leftover `reviveEndsAt`, since its own loop already reset `hp` and `isDowned`.

The tests call the battle profile's `onTicketClosed` and `onRoundBegin` directly, not the socket handler.

## Acceptance results

Task 1:
- Failing output quoted above.
- `shared/gameEvents.ts` and `shared/socket-schemas.ts` unchanged.
- `npx vitest run server`: 1996 passed, 3 skipped.
- The task's targeted suites: 84 passed.

Task 2:
- First recorded render is `true` for a matching query (that test failed before the change).
- `MOBILE_QUERY` string unchanged.
- `desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states.

Plan: `npm test` (commit hook) 4083 passed, 3 skipped; `npm run check` clean; `npm run lint` 0 errors, 70 warnings; `npm run lint:names` passes.

Not run: the wave-level browser specs, which the plan runs after wave 2 is merged.

## Desktop changes (for the walkthrough)

- Heroes start each ticket with full health and standing (intended by the plan).
- After a reload, desktop now also knows a hero was already revived in this fight, so it no longer offers Revive for that hero (D-09).

## Deviations from Plan

`syncPlayerCombatProjection` now takes an options object (`{ reviveEndsAt, revivedBy }`) as its third argument instead of a positional `reviveEndsAt`.

Commit messages carry `Co-Authored-By: Claude Sonnet 5.6`, the model that did the work.

## Open issue, not fixed

Read in code, not reproduced. `SessionManager` saves the player's combat entry at disconnect and puts it back on reconnect. Any damage, heal or revive while they are away replaces the entry with a new object, so reconnecting restores the old one. A hero who disconnected while downed and was then revived could come back shown as downed, also on a later ticket. `server/domains/SessionManager.ts` is outside this plan.

## For later plans

- `isDowned`, `reviveEndsAt` and `revivedBy` in lobby snapshots can be trusted at the start of each round, apart from the reconnect case above.
- `useIsMobile()` returns the real value on the first render. Tests that stub `matchMedia` need the stub in place before rendering.

## Known Stubs

None.

## Self-Check: PASSED

The listed files exist, and commits c9b02bb2 and 17aa8198 are in the log.
