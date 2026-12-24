---
phase: 58-throwing
plan: 01
subsystem: api
tags: [contracts, socket, zod, simple-mode]

requires:
  - phase: 57-simple-mode-round-table
    provides: Simple-mode table and seats that throwing will target
provides:
  - "shared/throwableTypes.ts: items, names, THROW_RULES, ThrowOutcome, ThrowTitle"
  - "Client events throw_item and set_throw_preference with strict schemas"
  - "Server events simple:item_thrown and simple:throw_missed"
  - "EstimationSettings.throwingEnabled (optional, no default)"
  - "stats:session_summary.throwTitle (optional)"
  - "SimpleItemThrownPayload domain event"
affects: [58-throwing wave 2 and 3 server and client plans]

tech-stack:
  added: []
  patterns:
    - "Every tunable throw number lives in one frozen THROW_RULES object"

key-files:
  created:
    - shared/throwableTypes.ts
    - shared/throwableTypes.test.ts
  modified:
    - shared/gameEvents.ts
    - shared/socket-schemas.ts
    - shared/socket-schemas.test.ts
    - shared/clientEventSchemas.contract.test.ts
    - server/events/eventTypes.ts

key-decisions:
  - "THROW_RULES and its blockChance map are frozen at runtime as well as typed as const"

patterns-established:
  - "Throw events go on the wire unsequenced so they never replay after a gap"

requirements-completed: [THROW-01, THROW-03, THROW-04, THROW-05, THROW-07]

duration: 7min
completed: 2026-12-24
---

# Phase 58 Plan 01: Throwing Shared Contract Summary

**Throwable registry, throw limits, two client and two server socket events, strict payload schemas and the host's throwing switch, with no runtime behaviour yet.**

`requirements-completed` is copied from the plan frontmatter as the template asks. This plan only defines their contract. None of those requirements works in the app yet, so they should not be ticked off on the strength of this plan alone.

## Task Commits

1. **Task 1: Throwable registry and rules** - `8ba4d010` (feat)
2. **Task 2: Event maps, schemas and contract tests** - `da2732d8` (feat)

Tests were written first and seen to fail in both tasks. Each task is a single commit (tests and implementation together).

## Final exports

`shared/throwableTypes.ts`

```ts
export const THROWABLE_IDS = ['tomato', 'pie', 'snowball', 'mug'] as const;
export type ThrowableId = (typeof THROWABLE_IDS)[number];
export const THROWABLE_NAMES: Record<ThrowableId, string>;   // 'Tomato' | 'Pie' | 'Snowball' | 'Mug'
export type ThrowOutcome = 'hit' | 'blocked';
export type ThrowTitle = { names: string[]; count: number };
export const THROW_RULES: {
  cooldownMs: 2000; serverCooldownMs: 1800;
  hitLimit: 5; hitWindowMs: 10_000;
  flipLockMs: 1500; unlockTickets: 3;
  blockChance: { Novice: 0.25; Expert: 0.3; Master: 0.35 };
  lobbyBurst: 16; lobbyPerSecond: 8;
};
```

`shared/socket-schemas.ts`

- `ThrowItemPayloadSchema`: `{ targetId: string (1..64), throwableId: ThrowableId }`, strict
- `SetThrowPreferencePayloadSchema`: `{ allowThrows: boolean }`, strict
- Both are registered in `ClientEventSchemas` (52 entries) as `throw_item` and `set_throw_preference`
- `EstimationSettingsSchema.throwingEnabled`: optional boolean, no default

`shared/gameEvents.ts`

```ts
// EstimationSettings
throwingEnabled?: boolean;   // Simple only; absent means on; may change mid-game
// ClientToServerEvents
throw_item: (data: { targetId: string; throwableId: ThrowableId }) => void;
set_throw_preference: (data: { allowThrows: boolean }) => void;
// ServerToClientEvents (neither is Sequenced<>)
'simple:item_thrown': (data: { throwId: string; fromId: string; targetId: string;
  throwableId: ThrowableId; outcome: ThrowOutcome; blockerClass?: AvatarClass }) => void;  // lobby
'simple:throw_missed': (data: { targetId: string; throwableId: ThrowableId }) => void;    // thrower only
// 'stats:session_summary' gains
throwTitle?: ThrowTitle;
```

`gameEvents.ts` imports the throw types with `import type` and does not re-export them. Import `ThrowableId`, `ThrowOutcome`, `ThrowTitle`, `THROWABLE_IDS` and `THROW_RULES` from `@shared/throwableTypes`.

`server/events/eventTypes.ts`

- `SimpleItemThrownPayload`: `lobbyId`, then `throwId`, `fromId`, `targetId`, `throwableId`, `outcome`, `blockerClass?`
- `DomainEventMap['simple:item_thrown']`

## Notes for later plans

- Nothing handles `throw_item` or `set_throw_preference`, and nothing bridges `simple:item_thrown` in `ClientEventEmitter`. Both are for the server plans.
- `throwingEnabled` absent must be read as on (`!== false`).
- Neither client event is in `WS_RATE_LIMITS` or `COMBAT_ONLY_EVENTS`, as planned.
- `simple:throw_missed` has no domain event in `DomainEventMap`; the plan asks only for `simple:item_thrown`.

## Deviations from Plan

No code deviations. One process note: the executor rules give a `Claude Opus 5.6` co-author line, but these commits use `Claude Sonnet 5.6`, the model that wrote them and the line the session's attribution instruction gives.

## Known Stubs

None.

## Self-Check: PASSED

- Files: `shared/throwableTypes.ts` and `shared/throwableTypes.test.ts` exist and are committed; the five modified files are in `da2732d8`.
- Commits: `8ba4d010` and `da2732d8` are in `git log`.
- `npx vitest run shared/`: 13 files, 245 tests passed.
- Pre-commit full suite on `da2732d8`: 202 files, 2810 passed, 3 skipped.
- `npm run check`: exit 0. ESLint on the seven touched source files: exit 0. `npm run lint:names`: exit 0.
- Plan acceptance greps: all matched; `throw_item` and `set_throw_preference` do not appear in `server/websocket.ts` or `shared/gameMode.ts`.
- Not verified: no server or browser was run; the plan has no runtime behaviour to exercise.
