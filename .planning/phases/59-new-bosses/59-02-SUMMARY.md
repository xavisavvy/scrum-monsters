---
phase: 59-new-bosses
plan: 02
subsystem: api
tags: [contracts, types, copy, socket-io, asyncapi]

requires: []
provides:
  - "shared/bossTypes.ts: BossType, BOSS_SPRITES, bossTypeFromSprite, BossMechanicKind, BOSS_INTRO_MS"
  - "shared/bossCopy.ts: BOSS_NAMES, BOSS_INTRO_TEXT, BOSS_VICTORY_LINES, pickVictoryLine"
  - "PlayerDebuffType and BossEffectType in shared/abilityTypes.ts"
  - "combat:attack_missed event, mechanic fields on combat:boss_telegraph, missed on combo:triggered"
  - "Lobby.bossIntro, Lobby.seenBossIntros, CompletedTicket.bossSprite"
affects: [59-new-bosses server plans, 59-18 client asset map, 59-11 Heisenbug, 59-13 Meeting Lich]

tech-stack:
  added: []
  patterns:
    - "Per-boss data is a Record<BossType, ...>, so a missing entry fails npm run check"
    - "Optional wire fields are spread into the payload only when set"

key-files:
  created:
    - shared/bossTypes.ts
    - shared/bossCopy.ts
    - shared/bossCopy.test.ts
  modified:
    - shared/abilityTypes.ts
    - shared/comboTypes.ts
    - shared/gameEvents.ts
    - server/domains/boss-ai/types.ts
    - server/events/eventTypes.ts
    - server/events/ClientEventEmitter.ts
    - server/events/ClientEventEmitter.test.ts
    - specs/asyncapi.yaml

key-decisions:
  - "Task 2 is one commit, not separate RED and GREEN commits: the pre-commit hook runs the full suite, so a failing test cannot be committed with hooks on"

requirements-completed: [BOSS-07, BOSS-08, BOSS-10]

duration: 6min
completed: 2026-12-25
---

# Phase 59 Plan 02: Boss Contracts and Copy Summary

**Shared boss identity, mechanic event fields, the `combat:attack_missed` event and the approved-draft boss copy, with nothing a player sees changed.**

## Performance

- **Duration:** about 6 min
- **Started:** 2026-12-25T10:25Z
- **Completed:** 2026-12-25T10:31Z
- **Tasks:** 2
- **Files:** 11 (3 created, 8 modified)

## Task Commits

1. **Task 1: Shared types and event contracts** - `fea32585` (feat)
2. **Task 2: Boss copy with the D-22 test** - `c0a9947e` (feat)

## Verification

| Check | Result |
|-------|--------|
| `npx vitest run server/events/ClientEventEmitter.test.ts` | 77 passed |
| `npx vitest run shared/bossCopy.test.ts` | failed before `bossCopy.ts` existed, then 41 passed |
| `npm test` (pre-commit hook on the last commit) | 220 files, 3304 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings |
| `npx eslint` on the changed TypeScript files | exit 0 |
| `npm run lint:asyncapi-spec` | 0 errors, 11 warnings, 1 info |
| `npm run lint:names` | passed |
| `BOSS_INTRO_MS` declarations | one, `shared/bossTypes.ts` |

## Deviations from Plan

No code deviations. One process deviation: Task 2 is `tdd="true"`, and its tests were written and run failing first, but they share a commit with the implementation (see key-decisions).

## TDD Gate Compliance

There is no separate `test(...)` commit for Task 2, for the reason above.

## Notes for Later Plans

- All five `BOSS_INTRO_TEXT` entries are `null`, so the intro-text bans and the two-sentence limit have no real string to check until Heisenbug and Meeting Lich are added.
- `BossType` still has five members. 59-11 and 59-13 add theirs to `BossType`, `BOSS_SPRITES` and the three copy records together.
- The victory lines and intro drafts still await the user's final approval.
- `combat:attack_missed` is bridged but nothing emits it yet, and the client does not listen for it yet.

## Known Stubs

None. The `null` intro texts are intentional: the original five bosses have no intro card.

## Next Plan Readiness

Server and client plans can import these contracts.

## Self-Check: PASSED

`shared/bossTypes.ts`, `shared/bossCopy.ts` and `shared/bossCopy.test.ts` exist, and commits `fea32585` and `c0a9947e` are in the branch history.
