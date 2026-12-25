---
phase: 59-new-bosses
plan: 13
subsystem: content
tags: [boss, meeting-lich, silence, drain, balance, copy]

requires:
  - phase: 59-new-bosses (plan 11)
    provides: the shape of a new boss and the tuning method
  - phase: 59-new-bosses (plan 12)
    provides: onLand silence and drain, FightResult.silences and FightResult.drains
provides:
  - "MEETING_LICH_BEHAVIOR, registered last, hidden (available: false), unlockTicket 3"
  - "'meeting-lich' in BossType, sprites, names, intro text, victory lines and asset map"
affects: [59-15, 59-16, 59-17]

tech-stack:
  added: []
  patterns:
    - "A test ties the number in a boss's intro text to the data it describes"

key-files:
  created:
    - server/domains/boss-ai/boss-definitions/meetingLich.ts
  modified:
    - server/domains/boss-ai/boss-definitions/index.ts
    - server/domains/CombatManager.debuffs.test.ts
    - shared/bossTypes.ts
    - shared/bossCopy.ts
    - shared/bossCopy.test.ts
    - client/src/lib/bossAssets.ts

key-decisions:
  - "hpMultiplier 5.55: the smallest worst-cell distance from target among those swept"
  - "Drain lasts 6 seconds; debuff warnings are 2 seconds"
  - "Silence and drain weights and all damage numbers were left at their first values, because one multiplier put every cell on target"

requirements-completed: [BOSS-08, BOSS-09, BOSS-10]

duration: about 10 min
completed: 2026-12-25
---

# Phase 59 Plan 13: Meeting Lich Summary

**Meeting Lich is registered and tuned: it silences 1 player (2 in its last HP phase) for 5 seconds, drains players for 25% less damage for 6 seconds, and stays hidden from the boss pick until its art and wording are approved.**

## Task Commits

1. **Task 1: Define and register Meeting Lich** - `ef14d264` (feat)
2. **Task 2: Tune Meeting Lich** - `ac2d067b` (feat)
3. **Follow-up: two warning messages** - `96a0dbe0` (fix)

## Balance (30 seeds, hpMultiplier 5.55)

Median boss HP left at round end. The limit is 5 points either way.

| Players | Party | Meeting Lich | Target | Difference | Early kills | Wipes |
|---------|-------|--------------|--------|------------|-------------|-------|
| 2 | balanced | 34.5% | 33.0% | +1.5 | 0% | 0% |
| 2 | random | 33.7% | 32.8% | +1.0 | 0% | 0% |
| 5 | balanced | 47.8% | 47.9% | -0.1 | 0% | 0% |
| 5 | random | 48.5% | 48.4% | +0.1 | 0% | 0% |
| 8 | balanced | 53.8% | 55.1% | -1.3 | 0% | 0% |
| 8 | random | 60.8% | 62.0% | -1.2 | 0% | 0% |

- `npm run sim -- --seeds 30 --strict`: exit 0, 42/42 cells on target.
- All six Lich cells are on target from 5.2 to 5.8. At 5.0 all six were 5 to 7 points low.
- `hpMultiplier` was the only number tuned. The 5 seconds, 25%, target counts, simulator, `SIZE_FACTORS` and other bosses are unchanged.

## Silences and drains per fight

Counted once per player hit, mean of 30 fights (range in brackets).

| Players | Party | Silences | Drains |
|---------|-------|----------|--------|
| 2 | balanced | 4.3 (2-7) | 9.0 (2-14) |
| 2 | random | 4.4 (2-7) | 7.5 (2-12) |
| 5 | balanced | 3.2 (0-6) | 8.0 (2-14) |
| 5 | random | 4.0 (2-6) | 9.1 (4-14) |
| 8 | balanced | 3.9 (1-7) | 5.7 (2-12) |
| 8 | random | 2.9 (0-5) | 5.9 (0-10) |

Total over 180 fights: 682 silences, 1356 drains. Each of the other six bosses: 0 and 0.

## Wording for approval

### Copied from 59-CONTEXT.md, character for character

| Where | Text |
|-------|------|
| Intro card | This meeting ended years ago and nobody left. Its silence locks your abilities for 5 seconds. |
| Victory line 1 | The recurring invite has been deleted. |
| Victory line 2 | A thousand years of Thursdays, returned to the people. |

### Written in this plan

| Kind | HP phase | Targets | Name | Message |
|------|----------|---------|------|---------|
| Attack | 1 | random | Quick Sync | This will only take a minute. |
| Attack | 1 | highest threat | Action Item | Someone is getting an action item. |
| Silence | 1 | 1 random | You're on Mute | Someone is about to be muted. |
| Drain | 1 | 2 players | Status Update | A status update is starting. |
| Attack | 2 | random | Parking Lot | Your point is going in the parking lot. |
| Attack | 2 | everyone | Around the Room | Everyone has to say something. |
| Silence | 2 | 1 random | Talked Over | Someone else started speaking. |
| Drain | 2 | 2 players | Next Slide | There are forty slides to go. |
| Attack | 3 | everyone | Running Over | The next meeting is waiting at the door. |
| Attack | 3 | highest threat | One More Thing | It has one more thing for you. |
| Silence | 3 | 2 players | Take It Offline | Let us discuss that later. |
| Drain | 3 | everyone | Follow-up Meeting | A follow-up is being booked for everyone. |
| Phase change | 2 | | | The meeting has been extended by an hour. |
| Phase change | 3 | | | It is dark outside and there is a new agenda item. |
| Description | | | | The 10 o'clock that is still going |

The messages in this table are probably not drawn on screen today. Ordinary attack messages are behind `SHOW_ORDINARY_WARNINGS = false`, and silence and drain warnings use the client's own text in `bossMechanicsUi.ts` ("Silencing ...", "Draining ...").

## Verification

| Check | Result |
|-------|--------|
| Task 1 targeted tests (boss-ai, debuffs, bossFactory, bossCopy, bossAssets) | 10 files, 450 passed |
| Contract test debuff checks on `meeting-lich` | passed |
| Real boss with 5 players: phase 1 silences 1, phase 3 silences 2 | passed |
| `npm test` (pre-commit hook on `96a0dbe0`) | 233 files, 3896 passed, 3 skipped |
| `npx vitest run server/sim` (on the final multiplier) | 5 files, 87 passed |
| `server/sim/golden.test.ts` | passed, unedited |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings |
| `npm run lint:names` | passed |
| `getForcedBoss` with `DEV_FORCE_BOSS=meeting-lich` in development | returns `meeting-lich` |

`check`, `lint` and `lint:names` ran on `ac2d067b`; `96a0dbe0` changes only two strings. No game was played and nothing was checked in a browser. No images were committed.

## Extension design (D-23, D-24)

Compared with 59-11, no extra kind of file had to change. The two test files touched hold this boss's own checks. One small thing: `shared/bossCopy.test.ts` now imports a server boss definition, to compare the intro text with the real silence length.

## Deviations from Plan

**1. [Rule 3 - Blocking] Task 1 needed a tuned-enough number**
- The pre-commit hook rejects a registered boss that is off target. The multiplier was swept before Task 1 was committed (5.3 there, 5.55 in Task 2).

**2. [Rule 1 - Bug] Two messages gave a head count**
- "Two of you ..." is wrong in a small group, where fewer are hit. Reworded in `96a0dbe0`, after Task 2.

**Test helper:** `warn()` in `CombatManager.debuffs.test.ts` got an optional `then` argument, because a real boss has no patched `quiet` pattern.

**Process:** the worktree started at `5734c0ba`, behind the expected base. It was reset to `f13b8712` before any edit.

## For later plans

- The backtick developer menu lists every `BOSS_ASSETS` key, so "Meeting Lich" with no art would show there if this merged now (the same gap 59-11 noted for Heisenbug).
- 59-17: add `'meeting-lich'` to `BOSSES_WITH_ART` in `bossAssets.test.ts` once the art is in.
- The `['a patched bug-hydra', ...]` entry in the contract test's `DEBUFFING` list is now optional (59-12). Not removed; that file is outside this plan.
- With 2 players, the phase 3 silence takes only 1, because one player always stays unsilenced.

## Known Stubs

None in code. `/images/bosses/meeting-lich.png` and `/images/lairs/boardroom-lair.png` are referenced but not yet made.

## Self-Check: PASSED

`meetingLich.ts` exists, and `ef14d264`, `ac2d067b` and `96a0dbe0` are in the branch history.
