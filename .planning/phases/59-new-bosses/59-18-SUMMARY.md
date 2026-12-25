---
phase: 59-new-bosses
plan: 18
subsystem: ui
tags: [client, assets, boss-art]

requires:
  - phase: 59-new-bosses (plan 02)
    provides: BossType, BOSS_SPRITES, bossTypeFromSprite, BOSS_NAMES
provides:
  - "client/src/lib/bossAssets.ts: BOSS_ASSETS, getBossImage, getLairBackground, getDefeatImage"
affects: [59-11 Heisenbug, 59-13 Meeting Lich, final phase 59 art plan]

tech-stack:
  added: []
  patterns:
    - "Boss art is a Record<BossType, { image, lair }>, looked up from the wire sprite through bossTypeFromSprite"

key-files:
  created:
    - client/src/lib/bossAssets.ts
    - client/src/lib/bossAssets.test.ts
  modified:
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/endScreens/battleSlots.tsx
    - client/src/components/utils/BossTools.tsx

key-decisions:
  - "The three lookups share the own-property check in bossTypeFromSprite instead of keeping their own sprite-keyed maps"

requirements-completed: [BOSS-10]

duration: 3min
completed: 2026-12-25
---

# Phase 59 Plan 18: One Typed Boss Asset Map Summary

**The three sprite-keyed image maps on the client are now one `Record<BossType, { image, lair }>`, so a boss without art entries fails the type check.**

## Performance

- **Duration:** about 3 min
- **Started:** 2026-12-25T10:37Z
- **Completed:** 2026-12-25T10:40Z
- **Tasks:** 1
- **Files:** 5 (2 created, 3 modified)

## Task Commits

1. **Task 1: One typed asset map on the client** - `84a7547e` (refactor)

## Verification

| Check | Result |
|-------|--------|
| `npx vitest run client/src/lib/bossAssets.test.ts client/src/components/game/BossDisplay.test.tsx client/src/components/game/endScreens` | 12 files, 155 passed |
| `npm test` (pre-commit hook on the task commit) | 222 files, 3360 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings |
| `npx eslint` on the five changed files | no output |
| Non-marketing, non-test files under `client/src` containing `/images/bosses/bug-hydra.png` | only `client/src/lib/bossAssets.ts` |
| Unknown sprite, `__proto__` and `constructor` against all three lookups | fallbacks returned |
| `BossDisplay.test.tsx` and `battleSlots.test.tsx` | unedited, passing |

Nothing was checked in a browser. The URLs are the same strings as before, and the tests confirm the files exist.

## Deviations from Plan

None - plan executed as written. `battleSlots.test.tsx` did not import `BOSS_IMAGE_MAP`, so no assertion had to move.

## Notes for Later Plans

- 59-11 and 59-13: adding a member to `BossType` now also requires a `BOSS_ASSETS` entry, or `npm run check` fails. The files do not have to exist yet.
- The final art plan adds the new bosses to `BOSSES_WITH_ART` in `bossAssets.test.ts`.
- `marketing/LandingPage.tsx` and `ui/CinematicBackground.tsx` still keep their own art path lists. The plan did not cover them.
- The developer screen (`BossTools`) no longer shows a description under the boss picker.

## Known Stubs

None.

## Next Plan Readiness

Ready. No blockers.

## Self-Check: PASSED

`client/src/lib/bossAssets.ts` and `client/src/lib/bossAssets.test.ts` exist, and commit `84a7547e` is in the branch history.
