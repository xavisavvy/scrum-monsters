---
phase: 59-new-bosses
verified: 2026-12-27T03:25:41Z
status: passed
score: 5/5 roadmap success criteria verified (85 plan must-have truths: 82 verified, 3 overridden)
overrides_applied: 3
overrides:
  - must_have: "D-15: the first time a new boss appears in a game, the voting timer starts 3 seconds later, so nobody loses voting time"
    reason: "The hold is 4 seconds (BOSS_INTRO_MS = 4000). The user approved 4 instead of 3 (59-APPROVALS.md)"
    accepted_by: "user"
    accepted_at: "2026-12-26T00:00:00Z"
  - must_have: "D-15: the first time a new boss appears, everyone sees its name, art and hint for 3 seconds, and any player can tap it away for themselves"
    reason: "Same approval: the card shows for 4 seconds"
    accepted_by: "user"
    accepted_at: "2026-12-26T00:00:00Z"
  - must_have: "The boss card never changes size, and the existing five bosses' card looks the same as before"
    reason: "On phones every boss's card now shows the short name, so it is lower than before. The user asked for this at walkthrough Stop 8"
    accepted_by: "user"
    accepted_at: "2026-12-26T00:00:00Z"
browser_run_result: "passed 2026-12-26 through scripts/e2e/forced-boss.mjs: heisenbug 29, meeting-lich 27, bug-hydra 5 (two Heisenbug intro checks failed in a first run on a busy machine and passed on the rerun)"
---

# Phase 59: New Bosses Verification Report

**Phase Goal:** Players can face Heisenbug and Meeting Lich after a gate, with approved art
**Verified:** 2026-12-27 UTC (HEAD b533453c, branch `feat/59-new-bosses`)
**Status:** passed (the browser run finished green after this report was written)
**Re-verification:** No, initial verification

The goal is achieved in the code. Both bosses are registered without `available: false`, the server decides every miss, silence and drain, and the client shows each one. I found no gap that blocks the goal. Three smaller doubts are listed below.

**Condition:** if the pending browser run fails on a phase 59 test, this status no longer holds.

## Goal Achievement

### Observable Truths (roadmap success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Heisenbug targets at random and phases out for short windows where it cannot be hit | VERIFIED | `heisenbug.ts`: all nine patterns use `random`, `multi` (a seeded shuffle) or `all`; `phaseOut` is 3 s of every 15 s with a 2 s warning. `phaseOutAt` in `mechanics.ts` decides from elapsed time. `CombatManager.missIfPhasedOut` guards basic attacks, abilities (including the damage-boost bonus) and combos. The only other place boss HP drops is `applyTeamAttack`, which lands by design (D-05). `landPattern`, minions, spectator attacks, client-reported hits and ring attacks are blocked too (D-04). Client: `combat:attack_missed` becomes a `boss_miss` popup; `phased_out` drives the fade and the "Phased out Ns" chip. |
| 2 | Meeting Lich debuffs players and silences abilities | VERIFIED | `meetingLich.ts`: three silences (1, 1 and 2 targets, 5 s) and three drains (25%, 6 s), each warned 2 s ahead. `performBossAttack` picks targets with `pickDebuffTargets`; `applyLandingEffects` checks again on landing that someone keeps their abilities. The server refuses the cast in `AbilityManager.useAbility` (reached from `use_ability`) and in `CombatManager.healParty` (reached from `heal_party`), before any cooldown or heal. `drained()` lowers a player's own hits before the crit roll. Client: `AbilityBar` and `AbilityButton` lock with a countdown, and the Cleric's Q is blocked in `PlayerController`. |
| 3 | Neither appears from the first ticket; both appear only after the gate | VERIFIED | Both have `unlockTicket: 3`. `battleProfile.ts` passes `completedTickets.length + 1` on both paths that create a boss (round start and ticket close). `gameState.startBattle` clears `completedTickets`, so the count restarts. My own probe on the real registry, with `NODE_ENV=production` and `DEV_FORCE_BOSS=heisenbug` set: 14,000 picks each at tickets 1 and 2 gave only the original five; at tickets 3, 4 and 7 all seven came up about equally. 3,000 games of 8 tickets had no early new boss and no repeat, and the override was ignored. |
| 4 | Each has its own approved sprite, boss display and victory lines | VERIFIED | All four images exist, are distinct files, and have the right format (1024x1024 RGBA, 1408x768 RGB). I looked at both boss sprites: they match D-18 and D-19. `BOSS_ASSETS`, `BOSS_NAMES`, `BOSS_INTRO_TEXT` and `BOSS_VICTORY_LINES` are typed by `BossType`. Objective Complete and Victory read the beaten boss from `CompletedTicket.bossSprite`, which `closeTicket` sets before the next boss replaces it. 59-APPROVALS.md records approval of all art and text, and neither changed after the release commit 8df6f51c. |
| 5 | Simulator shows both bosses within 5 points of the existing five's corrected medians at 2, 5 and 8 players | VERIFIED (simulation run by the caller) | `isCellOnTarget` applies the D-25 rule: 5 points for new bosses, 0.5 points for the pinned five, at most 10% early kills and wipes. `fight.test.ts` asserts it for every boss with 30 seeds. 59-BALANCE.md shows 42/42; the furthest new-boss cell is Heisenbug with 8 random players, 64% against 62%. That file predates the last `CombatManager` change (6995647f), but the caller's strict simulation at the current code is also 42/42. The five older definition files are unchanged from `main`. |

**Score:** 5/5 roadmap truths verified.

### Plan must-haves

| Plan | Truths | Status | Notes |
|------|--------|--------|-------|
| 59-01 simulator and pins | 4 | 4 VERIFIED | A target who leaves during a warning is skipped in `landPattern` |
| 59-02 shared types and copy | 4 | 4 VERIFIED | |
| 59-03 refactor | 4 | 4 VERIFIED | The unchanged golden table rests on the caller's full suite |
| 59-04 victory lines | 4 | 4 VERIFIED | |
| 59-05 client store | 4 | 4 VERIFIED | |
| 59-06 pure rules, harness, contract | 5 | 5 VERIFIED | |
| 59-07 warnings and phase-out look | 4 | 3 VERIFIED, 1 PASSED (override) | Shorter card on phones, by user request |
| 59-08 silence and Drained on screen | 4 | 4 VERIFIED | |
| 59-09 phase-out engine | 5 | 5 VERIFIED | |
| 59-10 boss selection | 6 | 6 VERIFIED | |
| 59-11 Heisenbug | 6 | 6 VERIFIED | It was hidden when added (0995b73f), then released in 59-17 |
| 59-12 debuffs on the server | 5 | 5 VERIFIED | |
| 59-13 Meeting Lich | 6 | 6 VERIFIED | |
| 59-14 intro hold | 5 | 4 VERIFIED, 1 PASSED (override) | 4 s instead of 3 s |
| 59-15 intro card | 5 | 4 VERIFIED, 1 PASSED (override) | 4 s instead of 3 s |
| 59-16 browser checks and art tools | 4 | 3 VERIFIED, 1 PENDING | "Playable in a real browser at five sizes" passed in the plan's recorded run; the final run is pending |
| 59-17 release | 7 | 7 VERIFIED | Approvals and walkthrough are taken from their records. No remote-tracking branch contains HEAD |
| 59-18 typed asset map | 3 | 3 VERIFIED | |

### Required Artifacts and Key Links

I checked every plan's `must_haves` with a script: 37 artifacts and 28 key links. All exist and match except one artifact pattern, `BOSS_INTRO_MS = 3000` in `shared/bossTypes.ts`, which is 4000 by user approval.

### Data-Flow Trace

| Artifact | Data | Source | Status |
|----------|------|--------|--------|
| `BossStatusRow`, `BossStatusStrip` | `specialWarning` | `combat:boss_telegraph` with a `kind`, from `CombatManager` | FLOWING |
| `BossDisplay` | `activeEffects.boss` (`phased_out`) | `EffectStore.setPhasedOut`, sent as `combat:effect_applied` | FLOWING |
| `BossDisplay` MISS | `attackAnimations` (`boss_miss`) | `combat:attack_missed` for your own id | FLOWING |
| `AbilityBar`, `BuffIconRow` | own `silenced` and `drained` | `EffectStore.addPlayerDebuff` through `createDebuffApplier` | FLOWING |
| `BossIntroCard` | `currentLobby.bossIntro` | `EstimationManager.holdForIntro` | FLOWING |
| `BattleTicketHeadline`, `BattleVictoryHeadline` | last `completedTickets` entry | `EstimationManager.closeTicket` | FLOWING |

### Do the tests assert the criteria?

| # | Tests | Judgement |
|---|-------|-----------|
| 1 | `CombatManager.phaseOut.test.ts`, `bossContract.test.ts` | Yes. Real fights on fake timers check HP, events, cooldown, both sides unhurt while out and hurt while solid. The contract test works out the window itself |
| 2 | `CombatManager.debuffs.test.ts`, `bossContract.test.ts` | Yes. The real Lich is tested for 1 and 2 targets; refused casts and heals, a 20-damage hit becoming 15, and never silencing a whole group are all asserted |
| 3 | `modes.test.ts`, `bossFactory.test.ts`, `mechanics.test.ts` | Mostly. The rule is tested over 500 games on both paths, but on a patched Scope Creep Beast. See doubt 1 |
| 4 | `bossAssets.test.ts`, `bossCopy.test.ts`, `battleSlots.test.tsx`, `BossIntroCard.test.tsx` | Yes. Image files on disk, each beaten boss's picture, and the line staying the same after a remount |
| 5 | `fight.test.ts`, `report.test.ts` | Yes. A boss off target fails the suite |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Mechanics, contract, boss pick, local override | `npx vitest run` on 7 files | 369 passed | PASS |
| Art, copy, end screens, boss display, intro card, ability bar | `npx vitest run` on 6 files | 216 passed | PASS |
| Intro hold, wiring, client events, warnings, silence controls | `npx vitest run` on 9 files | 419 passed | PASS |
| Gate, odds and no-repeat on the real registry | throwaway script outside the repo | see criterion 3 | PASS |
| Full unit suite | reported by the caller | 4053 passed, 3 skipped | not re-run |
| Types and lint | reported by the caller | clean | not re-run |
| Strict simulation | reported by the caller | 42/42 on target | not re-run |
| Full browser run | run by the caller | in progress | PENDING |

Step 7c (probes): none declared.

### Requirements Coverage

| Requirement | Source plans | Status | Evidence |
|-------------|--------------|--------|----------|
| BOSS-07 | 01-03, 05-07, 09, 11, 16, 17 | SATISFIED | SC-1, SC-5 |
| BOSS-08 | 01-03, 05-08, 12, 13, 16, 17 | SATISFIED | SC-2, SC-5 |
| BOSS-09 | 06, 10, 11, 13, 17 | SATISFIED | SC-3 |
| BOSS-10 | 02, 04, 07, 10, 11, 13-18 | SATISFIED | SC-4 |

No orphaned requirements.

### Anti-Patterns Found

No `TBD`, `FIXME`, `XXX` or `HACK` in the changed source files. Three `TODO` comments in `PlayerController.tsx` (lines 1131, 1137, 1138) are about syncing remote avatars' movement, not about this phase. No stubs found.

## Doubts (none blocks the goal)

1. **WARNING: no unit test pins the real unlock ticket.** The gate tests patch another boss to `unlockTicket: 3`. The contract test only checks that a boss with an intro text unlocks after ticket 1. Changing Heisenbug or Meeting Lich from 3 to 2 would break D-12, and I found no test that would fail. One assertion on the two real definitions closes this.
2. **WARNING: the new-boss browser tests don't run by themselves.** Nothing in `.github` or `package.json` starts `scripts/e2e/forced-boss.mjs`, and without it all of `e2e/new-bosses.spec.ts` skips. Check that the pending run includes the launcher; an ordinary Playwright run would report these tests as skipped, not failed.
3. **INFO: 59-BALANCE.md is older than the last combat change.** The caller's later strict run agrees with it, so only the saved file's date is behind.

Also noted:

- In normal play the reveal already ends a live phase-out, about 10 s before the team attack lands (`revealRound` stops the boss loops). The attack still lands in full, and a test covers a reveal inside a window.
- One review finding stays open (SV-IN-02): reloading in the last moments of the intro shows the card for another 4 s. The server's clock is right and nothing is lost.
- The user finds the whole phone battle screen "not usable" and wants it reworked in a later phase. This goes beyond the new bosses. I found no roadmap phase for it.

## Human Verification Required

None. The user covered the visual and play checks in the 8-stop walkthrough, and every stop is recorded as accepted.

## Gaps Summary

No gaps. The one open item is the pending browser run.

---

_Verified: 2026-12-27_
_Verifier: Claude (gsd-verifier)_
