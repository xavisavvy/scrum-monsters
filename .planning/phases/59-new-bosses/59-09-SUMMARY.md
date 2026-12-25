---
phase: 59-new-bosses
plan: 09
subsystem: api
tags: [combat, mechanics, boss-ai, effects, simulator]

requires:
  - phase: 59-new-bosses
    provides: phaseOutAt, landsInWindow and the boss harness (59-06), landPattern and the effect factory (59-03), the miss, telegraph and effect contracts (59-02)
provides:
  - "CombatManager phase-out cycle, miss gate, isPhasedOut, canBossAttack and applySpectatorAttack"
  - "BossMechanicDeps (setPhasedOut, clearPhasedOut), wired by createCombatEffectDeps"
  - "FightResult.misses in the simulator"
  - "Boss loops stop on a phase change to lobby or game_over"
affects: [59-11, 59-12, 59-13, 59-14]

tech-stack:
  added: []
  patterns:
    - "The server clock decides every miss; the one cycle timer only announces"

key-files:
  created:
    - server/domains/CombatManager.phaseOut.test.ts
  modified:
    - server/domains/CombatManager.ts
    - server/domains/EffectStore.ts
    - server/domains/combatEffects.ts
    - server/domains/ComboManager.ts
    - server/domains/index.ts
    - server/gameState.ts
    - server/sim/runFight.ts
    - server/domains/boss-ai/bossContract.test.ts
    - server/domains/CombatManager.minions.test.ts
    - server/domains/ComboManager.test.ts
    - server/domains/EffectStore.test.ts
    - server/domains/index.test.ts
    - server/gameState.test.ts

key-decisions:
  - "Boss mechanics stay on when effects are 'inert': a phase-out is part of the fight, not a player buff"
  - "The phase_out warning carries effectDurationMs (the window length) as well as delayMs"
  - "Spectators can still heal the boss during a window"
  - "One commit per task: the pre-commit hook runs the full suite, so a failing test cannot be committed with hooks on"

requirements-completed: [BOSS-07]

duration: 10min
completed: 2026-12-25
---

# Phase 59 Plan 09: Phase-out mechanic Summary

**Any boss with a `phaseOut` entry now warns, disappears and returns on schedule, nothing lands on either side while it is out, and the five existing bosses play exactly as before.**

## Performance

- **Duration:** about 10 min
- **Completed:** 2026-12-25
- **Tasks:** 3
- **Files:** 14 (1 created, 13 modified)

## Task Commits

1. **Task 1: Phase-out cycle and the miss gate** - `3fea236f` (feat)
2. **Task 2: Combos, and every other way to hurt a player** - `0c7aa318` (feat)
3. **Task 3: Stop with the fight, simulator and contract test** - `fae0479b` (feat)

## Paths that lower boss HP

| Path | Used by | While the boss is out |
|------|---------|-----------------------|
| `applyBasicDamageToBoss` | `attack_boss` | Misses: `{ damage: 0, missed: true }`, one `combat:attack_missed`, no crit roll or threat |
| `applyAbilityDamageToBoss` | ability damage, damage-boost bonus hit | Misses with `combat:attack_missed`; the cooldown has already started |
| `applyComboMultiplier` | class combos, consensus ultimate | Deals nothing and returns `missed: true`; no player miss. `combo:triggered` carries `missed` and damage 0 |
| `applyTeamAttack` | consensus team attack | Not gated: ends the window first, then hits in full (D-05) |

The other writes to boss HP are heals. `playerAttackMinion` damages minions only.

## Paths that damage a player

| Path | While the boss is out |
|------|-----------------------|
| `landPattern` (warned and instant boss attacks) | Nothing lands. No attack is started during the warning or window, or if it would land in the window |
| `gameState.bossDamagePlayer` (client-reported hits, including projectiles in flight) | Returns null |
| Minion attack (`performMinionAction`) | Silent: both rolls still happen, the damage cap is untouched |
| `attack_player` (`applySpectatorAttack`) | Returns false; the spectator gets `combat:attack_missed` |

These are the only callers of `applyDamageToPlayer`. Ring attacks are also not started during the warning or window.

## Verification

| Check | Result |
|-------|--------|
| `npm test` | 231 files, 3711 passed, 3 skipped |
| `npm run check` | exit 0 |
| `server/sim/golden.test.ts` | passed after each task, unedited |
| `npm run sim -- --seeds 30 --strict` | 30/30 cells on target |
| `npm run lint:names` | passed |
| `npx eslint` on the changed files | 0 errors, 3 warnings on lines this plan did not add |
| `'heisenbug'` in `CombatManager.ts` | not present |

Existing tests were not edited. `gameState.test.ts` gained two imports and `index.test.ts` gained `stopAttackLoops` on its mock. The minion "draws and emits what it did before" test uses values recorded from the code before the gate.

## Deviations from Plan

No code deviations. One process deviation: the tasks are `tdd="true"`; each task's tests were run failing first (the contract additions in Task 3 passed at once, because Tasks 1 and 2 had already built the gates), but they share a commit with the implementation.

## TDD Gate Compliance

There are no separate `test(...)` commits, for the reason in key-decisions.

## Not Changed

The two `CombatManager` timers without a handle (59-06) are on lines this plan did not need to touch, so both are as before:

- `completeCountdown`: the 500 ms delay before the team attack. A new round inside that delay still gets the old team attack. This plan adds nothing to it, since a new fight cannot be in a window yet.
- `killMinion`: the respawn timer can still fire early in the next round.

## Notes for Later Plans

- The consensus ultimate is only safe from the gate because `revealRound` stops the loops before it emits full consensus. If `stopAttackLoops` threw there (it is caught and logged), an ultimate inside a window would miss while `combo:consensus_ultimate` still reported its damage.
- After a window, the boss attacks again on its next normal interval, not at once. 59-11 should tune Heisenbug with that in the numbers.
- The client gets the warning as `combat:boss_telegraph` with `kind: 'phase_out'`, no target and no attack type, and the window as a boss effect `phased_out`.
- The cycle starts at the first vote (`mechanicsStartTime`); 59-14 adds the intro hold there.

## Known Stubs

None.

## Self-Check: PASSED

The created file exists, and `3fea236f`, `0c7aa318` and `fae0479b` are in the branch history.
