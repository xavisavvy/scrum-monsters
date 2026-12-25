---
phase: 59-new-bosses
plan: 14
subsystem: api
tags: [timer, intro, combat, estimation]

requires:
  - phase: 59-new-bosses (plan 02)
    provides: BOSS_INTRO_MS, Lobby.bossIntro, Lobby.seenBossIntros
  - phase: 59-new-bosses (plan 09)
    provides: mechanicsStartTime and the phase-out cycle
  - phase: 59-new-bosses (plan 10)
    provides: boss picking by ticket number, DEV_FORCE_BOSS
provides:
  - "onRoundBegin returns { introMs } the first time a game meets a boss with unlockTicket above 1"
  - "Voting clock offset by the hold, and lobby.bossIntro for its length"
  - "initializeCombat opts.holdMs and CombatManager.isHeld"
affects: [intro card client plan, timer display, 59 walkthrough and verification]

tech-stack:
  added: []
  patterns:
    - "The round is offset, not deferred: everything is set up at once and the clocks start later"

key-files:
  created: []
  modified:
    - server/domains/EstimationManager.ts
    - server/domains/CombatManager.ts
    - server/domains/modes/battleProfile.ts
    - server/domains/modes/index.ts
    - server/bossFactory.ts
    - server/gameState.ts

key-decisions:
  - "The minion loop starts after the hold too, and spectator attack_player and client-reported boss hits are refused during it"
  - "The two damage modifier ramps are not shifted: neither can hurt a player during the hold"
  - "A round revealed during the hold reports votingStartedAt as just before now, so the consensus ultimate never shows a negative voting time"

requirements-completed: [BOSS-10]

completed: 2026-12-25
---

# Phase 59 Plan 14: Boss Introduction Hold Summary

**The first time a game meets a boss that unlocks after ticket 1, the voting clock and the boss both start `BOSS_INTRO_MS` later.**

## Task Commits

1. **Task 1: Decide when a boss needs an introduction, and hold the boss** - `3dad0378` (feat)
2. **Task 2: Start the voting clock after the hold** - `8e67930d` (feat)

## What each clock and loop does during the hold

| Clock or path | During the hold |
|---------------|-----------------|
| Voting timeout | Armed with the hold added. `durationMs` is unchanged. A re-arm with no votes doesn't add the hold again |
| `votingStartedAt`, `currentTimer.startedAt` | In the future by the hold |
| First boss attack | A vote during the hold: 3 s after the hold ends. A later vote: 3 s after the vote, as before |
| Phase-out clock (`mechanicsStartTime`) | Starts at the hold's end. The boss reads as solid before that |
| `canBossAttack` | False, so `attack_boss` starts no ring attack |
| `livePhaseOut`, `isPhasedOut` | Negative elapsed time, so solid. `landsInWindow` is only reached from a boss attack, which can't happen yet |
| Minion loop | First turn one full interval (4 s) after the hold |
| `attack_player` | Refused; the spectator gets `combat:attack_missed` |
| Client-reported boss hit | Refused |
| CombatManager modifier loop | Not shifted: starts at the first vote. It only raises the party's damage, and its first step is 10 s after the vote |
| Spectator modifier (`lobby.battleStartTime`) | Not shifted: counts from round start, as before |
| Players attacking the boss, spectator healing, votes | Allowed |

`battleStartTime` keeps its meaning (first vote).

## Verification

| Check | Result |
|-------|--------|
| `npm test` (pre-commit hook on `8e67930d`) | 233 files, 3865 passed, 3 skipped |
| `npm run check` | exit 0 |
| `server/sim/golden.test.ts` | 31 passed, unedited |
| `npm run lint:names` | passed |
| `npx eslint` on the changed files | 0 errors, 3 warnings on lines this plan did not add |
| Intro length written as a number | none; the two `3000` values added in tests are a phase-out window and the boss's first attack delay |
| New client-to-server events | none |

Existing tests are unedited; only new tests and imports were added. No game was played and nothing was checked in a browser. No registered boss that unlocks late is available yet, so the hold was tested on patched bosses.

## Deviations from Plan

**1. [Rule 2] Other ways to hurt a player are held**
- **Found during:** Task 1
- **Issue:** The plan delayed only the first attack and the phase-out clock. `attack_boss` could still start a ring attack, a client could report a boss hit, a spectator could attack a player, and the minion loop started at combat init (safe at 3 s, not at 4 s).
- **Fix:** `isHeld` gates `canBossAttack`, `applySpectatorAttack` and `bossDamagePlayer`; the minion loop's first delay includes the hold.
- **Committed in:** `3dad0378`

**2. [Rule 1] Negative voting times when everyone votes during the hold**
- **Found during:** Task 2
- **Issue:** `votingStartedAt` is in the future, so the consensus ultimate would have shown a negative "Team voted in" time, and the time-to-consensus metric would have dropped the round.
- **Fix:** The consensus event's `votingStartedAt` is capped at 1 ms before now (1 ms, not 0, because the client renders a zero as a stray "0"); the metric records 0.
- **Committed in:** `8e67930d`

**Process:** Both tasks' tests were run failing before the code. There are no separate `test(...)` commits, because the pre-commit hook runs the full suite.

## Notes for Later Plans

- **Timer display:** the server now sends `currentTimer.startedAt` in the future. `TimerDisplay.tsx` must cap the remaining time at `durationMs`, or it reads 3:03 during the hold. This plan doesn't touch the client.
- **Intro card:** `lobby.bossIntro` is removed on the server without an event, so the card needs its own `BOSS_INTRO_MS` timeout.
- **Fairness:** a player who dismisses the card can attack the boss while others are still reading.

## Known Stubs

None.

## Self-Check: PASSED

`3dad0378` and `8e67930d` are in the branch history, and `STATE.md` and `ROADMAP.md` are unchanged.
