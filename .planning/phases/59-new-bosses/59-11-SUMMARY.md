---
phase: 59-new-bosses
plan: 11
subsystem: content
tags: [boss, heisenbug, phase-out, balance, copy]

requires:
  - phase: 59-new-bosses (plan 09)
    provides: the phase-out cycle and miss gate
  - phase: 59-new-bosses (plan 10)
    provides: the ticket gate, available flag and DEV_FORCE_BOSS
  - phase: 59-new-bosses (plan 18)
    provides: BOSS_ASSETS
provides:
  - "HEISENBUG_BEHAVIOR, registered last, hidden (available: false), unlockTicket 3"
  - "'heisenbug' in BossType, sprites, names, intro text, victory lines and asset map"
affects: [59-12, 59-13, 59-15, 59-16, 59-17]

tech-stack:
  added: []
  patterns:
    - "A new boss is a definition file, a registry entry and four shared or client map entries"

key-files:
  created:
    - server/domains/boss-ai/boss-definitions/heisenbug.ts
  modified:
    - server/domains/boss-ai/boss-definitions/index.ts
    - server/domains/boss-ai/BossAI.test.ts
    - server/domains/CombatManager.phaseOut.test.ts
    - shared/bossTypes.ts
    - shared/bossCopy.ts
    - client/src/lib/bossAssets.ts

key-decisions:
  - "hpMultiplier 4.8: the value with the smallest worst-cell distance from target among those swept"
  - "Task 1 carries a first-pass 5.0, because the pre-commit hook rejects a registered boss that is off target"

requirements-completed: [BOSS-07, BOSS-09, BOSS-10]

completed: 2026-12-25
---

# Phase 59 Plan 11: Heisenbug Summary

**Heisenbug is registered and tuned: it phases out for 3 of every 15 seconds, picks targets only at random or all at once, and stays hidden from the boss pick until its art and wording are approved.**

## Task Commits

1. **Task 1: Define and register Heisenbug** - `0995b73f` (feat)
2. **Task 2: Tune Heisenbug** - `c09adc88` (feat)

## Balance (30 seeds, hpMultiplier 4.8)

Median boss HP left at round end. The limit is 5 points either way.

| Players | Party | Heisenbug | Target | Difference | Early kills | Wipes |
|---------|-------|-----------|--------|------------|-------------|-------|
| 2 | balanced | 31.7% | 33.0% | -1.3 | 0% | 0% |
| 2 | random | 30.9% | 32.8% | -1.9 | 0% | 0% |
| 5 | balanced | 47.7% | 47.9% | -0.1 | 0% | 0% |
| 5 | random | 48.4% | 48.4% | 0.0 | 0% | 0% |
| 8 | balanced | 56.3% | 55.1% | +1.2 | 0% | 0% |
| 8 | random | 64.4% | 62.0% | +2.5 | 0% | 0% |

- `npm run sim -- --seeds 30 --strict`: exit 0, 36/36 cells on target.
- At the starting 5.8, all six Heisenbug cells were off, 9 to 11 points high.
- All cells are on target from 4.6 to 5.1.
- `hpMultiplier` was the only number tuned. Phase-out timing, player model, `SIZE_FACTORS` and existing bosses are unchanged.
- Misses per simulated Heisenbug fight: 10 to 55, mean 31. The five original bosses: 0 in every one of 180 fights each.

## Wording for approval

### Copied from 59-CONTEXT.md, character for character

| Where | Text |
|-------|------|
| Intro card | It stops happening whenever someone looks. Attacks miss while it's gone. |
| Victory line 1 | Closed: could not reproduce. |
| Victory line 2 | It went away when we added logging. |

59-RESEARCH.md has a different second line in its suggestion table ("It stayed fixed while we were watching."). 59-CONTEXT.md is the later, canonical version, so it was used.

### Written in this plan

| Kind | HP phase | Name | Message |
|------|----------|------|---------|
| Attack | 1 | Works on My Machine | It runs fine over here. |
| Attack | 1 | Flaky Test | Failed once. Passed when you checked. |
| Attack | 1 | Stray Log Line | Something odd just showed up in the logs. |
| Attack | 2 | Off by One | It counted one too far and found you. |
| Attack | 2 | Stale Cache | Everyone is looking at yesterday's page. |
| Attack | 2 | Race Condition | The clicks arrived in the wrong order. |
| Attack | 3 | Only in Production | Now it is happening to real users. |
| Attack | 3 | Memory Leak | It has been getting slower since Tuesday. |
| Attack | 3 | Reopened Ticket | The ticket you closed is open again. |
| Phase-out warning | any | | Someone opened the debugger. It is leaving. |
| Phase change | 2 | | Now it happens on other machines too. |
| Phase change | 3 | | Nobody can say which change caused it. |
| Description | | | A bug that stops when you watch it |

None of the strings in this second table is drawn on screen today. Ordinary attack messages are behind `SHOW_ORDINARY_WARNINGS = false`, the phase-out warning uses the client's own text ("About to phase out" / "Attacks will miss"), and the store's `bossPhaseMessage` has no reader that a search of `client/src` found.

## Verification

| Check | Result |
|-------|--------|
| Task 1 targeted tests | 10 files, 373 passed |
| Contract test, Heisenbug phase-out checks at 1, 2, 5, 8 players | passed |
| `npm test` (pre-commit hook on `c09adc88`) | 232 files, 3785 passed, 3 skipped |
| `npx vitest run server/sim` | 5 files, 84 passed |
| `server/sim/golden.test.ts`, `server/bossFactory.test.ts` | passed, unedited |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings |
| `npm run lint:names` | passed |
| `getForcedBoss` with `DEV_FORCE_BOSS=heisenbug` in development | returns `heisenbug` |

No game was played and nothing was checked in a browser. The art does not exist yet, and no images were committed.

## Extension design (D-23, D-24)

No file outside the plan's list had to change. No gap found in the code.

## Deviations from Plan

**1. [Rule 3 - Blocking] Task 1 needed a tuned-enough number**
- **Found during:** Task 1
- **Issue:** `server/sim/fight.test.ts` requires every registered boss to be on target, and the pre-commit hook runs it. Registering at 5.8 could not be committed with hooks on.
- **Fix:** swept the multiplier before committing Task 1, committed it at 5.0, then set 4.8 in Task 2. Task 2 touches `heisenbug.ts` only.
- **For 59-13:** Meeting Lich will hit the same ordering.

## For the orchestrator and later plans

- **The name shows on the developer screen.** The backtick developer menu is not limited to development, and Boss Tools lists every `BOSS_ASSETS` key. So "Heisenbug", with no art, would appear there if this merged now. `available: false` only covers the boss pick. Not changed here (`BossTools.tsx` and `App.tsx` are outside this plan).
- **59-17:** add `'heisenbug'` to `BOSSES_WITH_ART` in `bossAssets.test.ts` once the art is in, if the art plan does not already.

## What docs/contributing/NEW_BOSSES.md gets wrong (for 59-17)

- Step 2.1 says `BossType` is in `server/domains/boss-ai/types.ts`. It is in `shared/bossTypes.ts`, and a new id also needs `BOSS_SPRITES`, `BOSS_NAMES`, `BOSS_INTRO_TEXT`, `BOSS_VICTORY_LINES` (all in `shared/`) and `BOSS_ASSETS`.
- Step 2 says registering puts a boss in the random pool at once. `available: false` keeps it out, and `unlockTicket` gates it.
- Step 3 lists hand-kept string maps that fail quietly. They are now one typed `BOSS_ASSETS`, and `BossTools` follows it. The marketing pages note still applies.
- Step 4 says attacks can only deal damage and mentions `specialType`. `onLand` and `phaseOut` exist, and `specialType` is gone.
- Step 2 says the client shows no warnings. Mechanic warnings are now shown; ordinary attack messages still are not.
- Step 7 still has the old "known problem" note and the 10-30% target. The rule is now within 5 points of the five bosses' pinned medians, with `--strict` needing 30 seeds. It should also say the test suite, and so the commit hook, rejects an untuned registered boss.
- Step 8 says to update the boss count in `BossAI.test.ts`. It now comes from the registry. The contract test and the copy bans in `shared/bossCopy.test.ts` are not mentioned.
- A phasing boss may not use `highest_threat` or `lowest_hp` (contract test).
- `DEV_FORCE_BOSS` is not mentioned.

## Known Stubs

None in code. `/images/bosses/heisenbug.png` and `/images/lairs/test-lab-lair.png` are referenced but not yet made; a later plan adds them.

## Self-Check: PASSED

`heisenbug.ts` exists, and `0995b73f` and `c09adc88` are in the branch history.
