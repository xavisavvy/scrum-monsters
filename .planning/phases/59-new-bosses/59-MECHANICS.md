# Phase 59 boss mechanics design (D-23)

**Date:** 2026-12-25. Combines two independent reviews, one of structure and one of testability. Where this file and 59-RESEARCH.md disagree, **this file wins**.

## Verified first-hand by the orchestrator

1. **Server crash (live).** A player who leaves during a telegraph makes the landing timer throw `PlayerNotInCombatError`, which is uncaught, so the process exits. Reproduced 3 of 3, controls survived 2 of 2. A separate hotfix session is running. If it hasn't merged when this phase runs, the first plan must include the fix and its test.
2. **The simulator does not play the real game.** `runFight.ts` starts its clock at 0, and `CombatManager.ts:374` tests `!battleStartTime`, so every vote starts another attack loop and modifier loop. The live game is unaffected. Measured with 30 seeds per cell:

| Players | Attack loops, now / fixed | Attacks per fight, now / fixed | Median HP left, now / fixed | Cells in band, now / fixed |
|---|---|---|---|---|
| 2 | 2 / 1 | 50 / 23 | 19-22% / 32-33% | 10 / 0 of 10 |
| 5 | 5 / 1 | 113 / 20 | 19-20% / 48% | 10 / 0 of 10 |
| 8 | 8 / 1 | 167 / 17 | 12-27% / 55-62% | 10 / 0 of 10 |

`SIZE_FACTORS` in `bossHp.ts` was fitted to the broken numbers.

**Balance rule for this phase (D-25, decided by the user):** don't retune the existing five. Replace the 10-30% band test with pinned corrected medians for the five, and tune each new boss to within 5 points of their corrected medians at the same size and party. This replaces the balance band in 59-VALIDATION.md and 59-RESEARCH.md. Keep any later retune to one place.

## Design

No plugin framework, hooks or generic `mechanics[]` list.

**Data**
- `AttackPattern.onLand?: LandingEffect[]`, a discriminated union: `{ kind: 'silence'; durationMs }` or `{ kind: 'drain'; percent; durationMs }`. Applied by one exhaustive `switch` with a `never` default. `onLand` patterns have `baseDamage: 0`, so a hit never rolls dodge twice.
- `BossBehavior.phaseOut?: PhaseOutConfig` (`periodMs`, `warnMs`, `durationMs`, `message`), plus `unlockTicket?` and `available?`. The intro card shows when `unlockTicket > 1`; there is no `introduces` flag.
- Delete `PatternAction` and with it the unused `specialType`.
- Effect types: `PlayerDebuffType = 'silenced' | 'drained'`. `phased_out` belongs to a separate boss effect type, **not** `DebuffType`, which player abilities use.

**Pure decisions** in `server/domains/boss-ai/mechanics.ts`:
- `phaseOutAt(cfg, elapsedMs)` returns `solid`, `warning` or `out` with the time remaining. Windows are half-open. This is the only source of truth for misses. Timers only announce, so a late timer can't make a boss invulnerable.
- `landsInWindow(cfg, elapsedMs, delayMs)`
- `pickDebuffTargets(...)`: skips players already silenced. With 2 or more fighting, at least one always stays unsilenced, **counting silences already running**. A solo player can be silenced. Recheck at landing.
- `applyDrain(rawDamage, percent)`: floors, before crit.
- `pickBoss({ ticketNumber, previousSprite, rng })`

**Imperative shell**
- One `landPattern()` in `CombatManager` used by both landing branches: skips players no longer in combat, does nothing while phased out, applies damage above 0, then applies `onLand`.
- One `missIfPhasedOut()` called by the basic, ability and combo methods before the crit roll. The team attack is not gated and ends the window (D-05).
- No new boss attack starts during the warning or the window.
- Nothing damages a player during the window (D-04, both sides pause): boss landings, ring attacks, `bossDamagePlayer`, minion attacks and spectator `attack_player` are all blocked. Healing stays allowed. A blocked spectator attack shows that spectator MISS; a blocked minion attack is silent.
- Every new timer keeps a handle, cleared in `stopAttackLoops` and `cleanupLobby`. The telegraph landing timer gets a handle too.
- Player debuffs use `EffectStore`'s existing `buffs` map, so expiry, snapshot and cleanup work unchanged.

**Shared wiring**
- One factory in `combatEffects.ts` builds the interceptor, crit, slow, drain, silence and debuff dependencies. `domains/index.ts`, `runFight.ts` and the test harness all call it.
- `initializeCombat` throws if a boss uses `onLand` or `phaseOut` and the mechanics dependency is missing.

**Client**
- Boss images, lairs, effect icons and labels are `Record`s keyed by shared union types, so a missing entry fails `npm run check`.

## Random numbers
A new roll happens only when the boss has the config for it. New payload fields stay absent on the existing five, so their recorded hashes don't change.

## Tests
- **Golden table**, recorded before any refactor on the corrected clock: five bosses at 2, 5 and 8 players, with 0 and 3 spectators, fought to the kill. A literal table with the hash, duration, damage taken and casts. Not a Vitest snapshot, so `-u` can't quietly accept a change. It doesn't cover combos, team attacks, items or ring attacks; the existing tests for those must pass unedited.
- **Contract test** over every registry boss: data checks (unique ids, positive weights, 2 or more patterns per phase, `targetCount` on `multi`, warnings of at least 1500 ms on debuffs, `warnMs + durationMs < periodMs`) and behavior checks at 1, 2, 5 and 8 players (nothing lands while out, every mechanic is warned, never everyone silenced in a group, every debuff expires, no boss activity after stop, defeat or cleanup, exactly one attack loop per fight).
- **Harness** `server/test/bossHarness.ts`: `advance`, `attack`, `cast`, `boss`, `player`, `events`, `setBossHp`, `forcePattern(id)`, `stop`.
- One behavior test for each debuff. The compiler can't tell that a stored debuff is never read.
- Abandon and wipe are tested through the real wiring.

## Order of work
1. Fix the simulator clock, change the guard to `=== undefined`, record the golden table, replace the band test.
2. Delete the dead attack code (`CombatManager.ts:1189-1354`; confirm it has no callers), extract `landPattern`, add the shared factory. The golden table must match after each step.
3. Pure functions, harness and contract test over the existing five.
4. Heisenbug, then Meeting Lich, each tuned in the plan that registers it.
5. Client work can run alongside once the shared types exist.

## Not in this phase
Merging the three boss-damage methods, breakable shields, boss-summoned adds, a second timed mechanic, an injected clock, and simulating combos, items or ring attacks.
