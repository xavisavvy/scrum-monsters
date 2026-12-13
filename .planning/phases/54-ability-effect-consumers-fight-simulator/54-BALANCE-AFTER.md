# Phase 54 Balance Report: After tuning (live effects)

Seeds per cell: 30 (equals SIM_CI_SEEDS in server/sim/fight.test.ts, so CI reproduces this report exactly).

## Comparison against 54-BALANCE-BEFORE.md

- Before (inert effects, telegraph avoidance 50% re-baseline): 0/30 cells in band. Original model before the D-18 amendment: 0/30.
- After (live effects, tuned numbers): all 30 cells in band.

## Tuning changes

Only D-21 levers changed: each boss's hpMultiplier and per-pattern baseDamage (pattern order as in the file). The Phase 54 effect values (Eagle Eye, Shadow Step, Time Warp, Aura of Dread, CRIT_DAMAGE_MULTIPLIER) were not changed. The simulator's behavior model was not changed during tuning.

| File | Constant | Old -> New | Reason |
| --- | --- | --- | --- |
| boss-definitions/bugHydra.ts | hpMultiplier (Bug Hydra) | unset (1) -> 5.8 | At 1x every party wiped within 20-30s; TTK median had to reach 60-150s at every party size (8 players kill fastest, 2 players slowest) |
| boss-definitions/bugHydra.ts | baseDamage per pattern (Bug Hydra) | 15, 18, 12, 28, 22, 16, 35, 40, 32 -> 2, 2, 1, 3, 3, 2, 4, 5, 4 (about 12%) | With 5.8x HP fights last about 5x longer, so incoming damage had to drop to keep the wipe rate under 10%; the wipe cliff sits near 20% (grid-searched at 10 and 30 seeds) |
| boss-definitions/sprintDemon.ts | hpMultiplier (Sprint Demon) | unset (1) -> 5.8 | At 1x every party wiped within 20-30s; TTK median had to reach 60-150s at every party size (8 players kill fastest, 2 players slowest) |
| boss-definitions/sprintDemon.ts | baseDamage per pattern (Sprint Demon) | 14, 16, 24, 18, 30, 26, 32, 42, 36 -> 2, 2, 3, 2, 4, 3, 4, 5, 4 (about 12%) | With 5.8x HP fights last about 5x longer, so incoming damage had to drop to keep the wipe rate under 10%; the wipe cliff sits near 20% (grid-searched at 10 and 30 seeds) |
| boss-definitions/deadlineDragon.ts | hpMultiplier (Deadline Dragon) | unset (1) -> 5.8 | At 1x every party wiped within 20-30s; TTK median had to reach 60-150s at every party size (8 players kill fastest, 2 players slowest) |
| boss-definitions/deadlineDragon.ts | baseDamage per pattern (Deadline Dragon) | 20, 32, 18, 38, 30, 20, 45, 50, 40 -> 2, 4, 2, 5, 4, 2, 5, 6, 5 (about 12%) | With 5.8x HP fights last about 5x longer, so incoming damage had to drop to keep the wipe rate under 10%; the wipe cliff sits near 20% (grid-searched at 10 and 30 seeds) |
| boss-definitions/techDebtGolem.ts | hpMultiplier (Technical Debt Golem) | unset (1) -> 5.8 | At 1x every party wiped within 20-30s; TTK median had to reach 60-150s at every party size (8 players kill fastest, 2 players slowest) |
| boss-definitions/techDebtGolem.ts | baseDamage per pattern (Technical Debt Golem) | 28, 16, 14, 26, 30, 34, 38, 44, 33 -> 3, 2, 2, 3, 4, 4, 5, 5, 4 (about 12%) | With 5.8x HP fights last about 5x longer, so incoming damage had to drop to keep the wipe rate under 10%; the wipe cliff sits near 20% (grid-searched at 10 and 30 seeds) |
| boss-definitions/scopeCreepBeast.ts | hpMultiplier (Scope Creep Beast) | unset (1) -> 5.8 | At 1x every party wiped within 20-30s; TTK median had to reach 60-150s at every party size (8 players kill fastest, 2 players slowest) |
| boss-definitions/scopeCreepBeast.ts | baseDamage per pattern (Scope Creep Beast) | 15, 18, 25, 35, 20, 30, 40, 50, 35 -> 2, 2, 3, 4, 2, 4, 5, 6, 4 (about 12%) | With 5.8x HP fights last about 5x longer, so incoming damage had to drop to keep the wipe rate under 10%; the wipe cliff sits near 20% (grid-searched at 10 and 30 seeds) |

Lever distance: hpMultiplier moved from 1 to 5.8 (bosses have 5.8x the HP). baseDamage was scaled to 12% of the original (integers rounded, minimum 1, so heavy and light attacks are now close together). 12% was chosen for margin below the cliff at roughly 20-25%.

---

## Simulator output

- Effects mode: live
- Seeds per cell: 30
- Generated: 2026-12-13T07:09:10.834Z
- Band: median time to kill 60-150s, wipe < 10% (timeouts count against the cell)

## Behavior model

- Basic attack every 1000ms per player. Source: PlayerController.tsx enforces no cooldown on basic shots (only the Q special has a 5s one), so one deliberate attack per second is assumed; abilities fire as soon as they are ready.
- Ability policy: both class abilities fire as soon as they are off cooldown (checked every 250ms), first action after 1500ms.
- Mastery tier: Master for every player.
- Telegraph avoid chance: 50% per targeted player per telegraphed hit (untelegraphed hits are never avoided).
- Party mixes:
  - 2 players, balanced: paladin, ranger
  - 2 players, random: cleric, warrior
  - 5 players, balanced: oathbreaker, cleric, ranger, rogue, wizard
  - 5 players, random: sorcerer, cleric, monk, wizard, paladin
  - 8 players, balanced: paladin, oathbreaker, cleric, bard, ranger, rogue, wizard, sorcerer
  - 8 players, random: sorcerer, monk, paladin, cleric, oathbreaker, wizard, warrior, rogue

## Excluded from the simulation

- Spectators and minions
- Items
- Combos
- Consensus team attack and countdown
- Estimation flow
- Progression and levels (all level 1, ticket 1)
- Revives
- Client-reported projectile and ring damage (incoming damage is therefore understated)

## Results

| Boss | Size | Party | Runs | Win | Wipe % | Timeouts | TTK median | TTK p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Band |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Bug Hydra | 2 | balanced | 30 | 30 | 0% | 0 | 111.8s | 111.5s-113.6s | 23.7 | 0.0 | 38.1 | in |
| Bug Hydra | 2 | random | 30 | 30 | 0% | 0 | 137.5s | 137.5s-137.5s | 0.0 | 0.0 | 44.9 | in |
| Bug Hydra | 5 | balanced | 30 | 30 | 0% | 0 | 80.6s | 79.7s-80.9s | 18.9 | 5.6 | 112.9 | in |
| Bug Hydra | 5 | random | 30 | 30 | 0% | 0 | 79.8s | 79.8s-79.8s | 0.0 | 0.0 | 117.3 | in |
| Bug Hydra | 8 | balanced | 30 | 30 | 0% | 0 | 63.1s | 62.8s-63.6s | 16.2 | 6.9 | 161.9 | in |
| Bug Hydra | 8 | random | 30 | 30 | 0% | 0 | 68.8s | 68.8s-68.8s | 0.0 | 9.0 | 189.1 | in |
| Sprint Demon | 2 | balanced | 30 | 30 | 0% | 0 | 111.8s | 111.5s-113.6s | 24.2 | 0.0 | 26.5 | in |
| Sprint Demon | 2 | random | 30 | 30 | 0% | 0 | 137.5s | 137.5s-137.5s | 0.0 | 0.0 | 30.9 | in |
| Sprint Demon | 5 | balanced | 30 | 30 | 0% | 0 | 80.6s | 79.7s-80.7s | 18.9 | 4.2 | 62.1 | in |
| Sprint Demon | 5 | random | 30 | 30 | 0% | 0 | 79.8s | 79.8s-79.8s | 0.0 | 0.0 | 62.5 | in |
| Sprint Demon | 8 | balanced | 30 | 30 | 0% | 0 | 62.9s | 62.8s-63.5s | 16.6 | 3.8 | 77.2 | in |
| Sprint Demon | 8 | random | 30 | 30 | 0% | 0 | 68.8s | 68.8s-68.8s | 0.0 | 5.2 | 92.4 | in |
| Deadline Dragon | 2 | balanced | 30 | 30 | 0% | 0 | 111.8s | 110.6s-113.6s | 23.9 | 0.0 | 29.5 | in |
| Deadline Dragon | 2 | random | 30 | 30 | 0% | 0 | 137.5s | 137.5s-137.5s | 0.0 | 0.0 | 35.5 | in |
| Deadline Dragon | 5 | balanced | 30 | 30 | 0% | 0 | 80.5s | 79.7s-80.6s | 18.7 | 3.9 | 64.5 | in |
| Deadline Dragon | 5 | random | 30 | 30 | 0% | 0 | 79.8s | 79.8s-79.8s | 0.0 | 0.0 | 67.1 | in |
| Deadline Dragon | 8 | balanced | 30 | 30 | 0% | 0 | 63.1s | 62.8s-63.5s | 16.0 | 2.6 | 80.2 | in |
| Deadline Dragon | 8 | random | 30 | 30 | 0% | 0 | 68.8s | 68.8s-68.8s | 0.0 | 3.4 | 96.7 | in |
| Technical Debt Golem | 2 | balanced | 30 | 30 | 0% | 0 | 112.5s | 110.6s-113.6s | 24.9 | 0.0 | 42.5 | in |
| Technical Debt Golem | 2 | random | 30 | 30 | 0% | 0 | 137.5s | 137.5s-137.5s | 0.0 | 0.0 | 49.8 | in |
| Technical Debt Golem | 5 | balanced | 30 | 30 | 0% | 0 | 80.5s | 79.7s-80.7s | 19.2 | 5.9 | 118.9 | in |
| Technical Debt Golem | 5 | random | 30 | 30 | 0% | 0 | 79.8s | 79.8s-79.8s | 0.0 | 0.0 | 127.4 | in |
| Technical Debt Golem | 8 | balanced | 30 | 30 | 0% | 0 | 62.9s | 62.8s-63.6s | 15.9 | 5.5 | 166.3 | in |
| Technical Debt Golem | 8 | random | 30 | 30 | 0% | 0 | 68.8s | 68.8s-68.8s | 0.0 | 8.4 | 194.4 | in |
| Scope Creep Beast | 2 | balanced | 30 | 30 | 0% | 0 | 112.5s | 110.6s-114.5s | 23.8 | 0.0 | 40.5 | in |
| Scope Creep Beast | 2 | random | 30 | 30 | 0% | 0 | 137.5s | 137.5s-137.5s | 0.0 | 0.0 | 49.1 | in |
| Scope Creep Beast | 5 | balanced | 30 | 30 | 0% | 0 | 80.5s | 79.7s-81.5s | 19.0 | 5.8 | 111.2 | in |
| Scope Creep Beast | 5 | random | 30 | 30 | 0% | 0 | 79.8s | 79.8s-79.8s | 0.0 | 0.0 | 120.4 | in |
| Scope Creep Beast | 8 | balanced | 30 | 30 | 0% | 0 | 63.1s | 62.8s-63.6s | 15.8 | 4.6 | 157.4 | in |
| Scope Creep Beast | 8 | random | 30 | 30 | 0% | 0 | 68.8s | 68.8s-69.7s | 0.0 | 7.0 | 185.1 | in |

30/30 cells in band

