## Baseline notes

"Before" report for phase 54, captured with `npm run sim -- --baseline --seeds 30` before any
effect power or boss number changed. Inert mode turns off crit, dodge, cooldown reduction and
attack slow, so this matches the pre-phase game except for shield stacking. Result: 0 of 30 cells
in band; every one of the 900 fights ended in a team wipe (no wins, no timeouts). Players die at
roughly 17-28s with the boss at about 40-65% HP. Plan 14 should treat this as a model question
as much as a boss-number question (no revives, 100 HP players, incoming damage from
non-projectile attacks only).

# Fight Simulator Balance Report

- Effects mode: inert
- Seeds per cell: 30
- Generated: 2026-12-13T06:45:42.560Z
- Band: median time to kill 60-150s, wipe < 10% (timeouts count against the cell)

## Behavior model

- Basic attack every 1000ms per player. Source: PlayerController.tsx enforces no cooldown on basic shots (only the Q special has a 5s one), so one deliberate attack per second is assumed; abilities fire as soon as they are ready.
- Ability policy: both class abilities fire as soon as they are off cooldown (checked every 250ms), first action after 1500ms.
- Mastery tier: Master for every player.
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

| Boss | Size | Party | Runs | Win | Wipe % | Timeouts | TTK median | TTK p10-p90 | Crits/fight | Dodges/fight | Band |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Bug Hydra | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Bug Hydra | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Bug Hydra | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Bug Hydra | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Bug Hydra | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Bug Hydra | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Sprint Demon | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Sprint Demon | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Sprint Demon | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Sprint Demon | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Sprint Demon | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Sprint Demon | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Deadline Dragon | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Deadline Dragon | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Deadline Dragon | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Deadline Dragon | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Deadline Dragon | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Deadline Dragon | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Technical Debt Golem | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Technical Debt Golem | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Technical Debt Golem | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Technical Debt Golem | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Technical Debt Golem | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Technical Debt Golem | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Scope Creep Beast | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Scope Creep Beast | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Scope Creep Beast | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Scope Creep Beast | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Scope Creep Beast | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |
| Scope Creep Beast | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | OUT |

0/30 cells in band



## Re-baseline after the D-18 amendment (telegraph avoidance 50%)

The original model (no telegraph avoidance) had 0/30 cells in band. This re-baseline adds the D-18 amendment (each targeted player avoids 50% of telegraphed boss hits; untelegraphed hits are never avoided) and keeps effects inert. It is the reference for the after report. Result: still 0/30 cells in band, so tuning is required. Nothing was tuned in this task.


> scrum-monsters@1.0.0 sim
> cross-env LOG_LEVEL=silent tsx server/sim/cli.ts --baseline --seeds 30

### Re-baseline report

- Effects mode: inert
- Seeds per cell: 30
- Generated: 2026-12-13T07:02:48.098Z
- Band: median time to kill 60-150s, wipe < 10% (timeouts count against the cell)

#### Behavior model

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

#### Excluded from the simulation

- Spectators and minions
- Items
- Combos
- Consensus team attack and countdown
- Estimation flow
- Progression and levels (all level 1, ticket 1)
- Revives
- Client-reported projectile and ring damage (incoming damage is therefore understated)

#### Results

| Boss | Size | Party | Runs | Win | Wipe % | Timeouts | TTK median | TTK p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Band |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Bug Hydra | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 8.7 | OUT |
| Bug Hydra | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 8.4 | OUT |
| Bug Hydra | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 19.7 | OUT |
| Bug Hydra | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 22.2 | OUT |
| Bug Hydra | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 40.0 | OUT |
| Bug Hydra | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 45.6 | OUT |
| Sprint Demon | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 6.2 | OUT |
| Sprint Demon | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 4.6 | OUT |
| Sprint Demon | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 11.4 | OUT |
| Sprint Demon | 5 | random | 30 | 1 | 97% | 0 | 26.7s | 26.7s-26.7s | 0.0 | 0.0 | 19.5 | OUT |
| Sprint Demon | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 29.5 | OUT |
| Sprint Demon | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 27.1 | OUT |
| Deadline Dragon | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 5.4 | OUT |
| Deadline Dragon | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 4.5 | OUT |
| Deadline Dragon | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 10.7 | OUT |
| Deadline Dragon | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 18.1 | OUT |
| Deadline Dragon | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 31.0 | OUT |
| Deadline Dragon | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 30.1 | OUT |
| Technical Debt Golem | 2 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 10.4 | OUT |
| Technical Debt Golem | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 7.7 | OUT |
| Technical Debt Golem | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 17.7 | OUT |
| Technical Debt Golem | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 27.8 | OUT |
| Technical Debt Golem | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 44.7 | OUT |
| Technical Debt Golem | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 41.9 | OUT |
| Scope Creep Beast | 2 | balanced | 30 | 3 | 90% | 0 | 33.6s | 33.6s-34.5s | 0.0 | 0.0 | 9.4 | OUT |
| Scope Creep Beast | 2 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 9.2 | OUT |
| Scope Creep Beast | 5 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 18.7 | OUT |
| Scope Creep Beast | 5 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 27.8 | OUT |
| Scope Creep Beast | 8 | balanced | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 47.0 | OUT |
| Scope Creep Beast | 8 | random | 30 | 0 | 100% | 0 | - | - | 0.0 | 0.0 | 46.7 | OUT |

0/30 cells in band

