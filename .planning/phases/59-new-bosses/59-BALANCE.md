# Fight Simulator Balance Report

Rule used: 59 D-25, stated in full under Balance rule below.
The five older bosses were not retuned: each is held to its own earlier median, and only Heisenbug and Meeting Lich were tuned.

- Effects mode: live
- Seeds per cell: 30
- Generated: 2026-12-26T10:31:57.416Z
- Balance rule (59 D-25): a boss with pinned medians must stay within 0.5 points of its own median HP left (pins hold for 30 seeds only). Any other boss must be within 5.0 points of the pinned bosses' median for the same size and party, with early-kill rate <= 10% and wipe rate <= 10%

## Behavior model

- Voting-round profile: round 90s, basic attack every 4000ms per player. Source: Live game 2026-12-14: players vote and talk during the round, so far fewer than one basic attack per second; 4 s per attack (15 per minute) is assumed, abilities still fire when ready. Round = half the default 3-minute voting timer.
- Flat-out profile (not used for the balance rule): basic attack every 1000ms. Source: PlayerController.tsx enforces no cooldown on basic shots (only the Q special has a 5s one), so one deliberate attack per second is assumed; abilities fire as soon as they are ready.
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

- Spectators and minions (the simulator can add them via the spectators option)
- Items
- Combos
- Consensus team attack and countdown
- Estimation flow
- Progression and levels
- Revives
- Client-reported projectile and ring damage (incoming damage is therefore understated)

## Results

| Boss | Size | Party | Runs | Early kill % | Wipe % | HP left median | HP left p10-p90 | Crits/fight | Dodges/fight | Avoided/fight | Target |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Bug Hydra | 2 | balanced | 30 | 0% | 0% | 33% | 30%-35% | 4.1 | 0.0 | 12.3 | on target |
| Bug Hydra | 2 | random | 30 | 0% | 0% | 33% | 33%-33% | 0.0 | 0.0 | 14.0 | on target |
| Bug Hydra | 5 | balanced | 30 | 0% | 0% | 48% | 47%-49% | 5.9 | 1.9 | 13.1 | on target |
| Bug Hydra | 5 | random | 30 | 0% | 0% | 48% | 48%-48% | 0.0 | 0.0 | 13.4 | on target |
| Bug Hydra | 8 | balanced | 30 | 0% | 0% | 55% | 54%-56% | 6.4 | 0.3 | 10.3 | on target |
| Bug Hydra | 8 | random | 30 | 0% | 0% | 62% | 62%-62% | 0.0 | 0.4 | 4.7 | on target |
| Sprint Demon | 2 | balanced | 30 | 0% | 0% | 32% | 31%-34% | 4.3 | 0.0 | 4.9 | on target |
| Sprint Demon | 2 | random | 30 | 0% | 0% | 33% | 33%-33% | 0.0 | 0.0 | 5.3 | on target |
| Sprint Demon | 5 | balanced | 30 | 0% | 0% | 48% | 47%-49% | 5.7 | 1.7 | 3.6 | on target |
| Sprint Demon | 5 | random | 30 | 0% | 0% | 48% | 48%-48% | 0.0 | 0.0 | 4.4 | on target |
| Sprint Demon | 8 | balanced | 30 | 0% | 0% | 55% | 54%-55% | 7.0 | 0.4 | 2.7 | on target |
| Sprint Demon | 8 | random | 30 | 0% | 0% | 62% | 62%-62% | 0.0 | 0.4 | 1.8 | on target |
| Deadline Dragon | 2 | balanced | 30 | 0% | 0% | 33% | 31%-35% | 3.6 | 0.0 | 7.5 | on target |
| Deadline Dragon | 2 | random | 30 | 0% | 0% | 33% | 33%-33% | 0.0 | 0.0 | 8.1 | on target |
| Deadline Dragon | 5 | balanced | 30 | 0% | 0% | 48% | 47%-49% | 6.1 | 2.1 | 4.8 | on target |
| Deadline Dragon | 5 | random | 30 | 0% | 0% | 48% | 48%-48% | 0.0 | 0.0 | 6.4 | on target |
| Deadline Dragon | 8 | balanced | 30 | 0% | 0% | 55% | 54%-56% | 6.5 | 0.4 | 4.5 | on target |
| Deadline Dragon | 8 | random | 30 | 0% | 0% | 62% | 62%-62% | 0.0 | 0.3 | 3.1 | on target |
| Technical Debt Golem | 2 | balanced | 30 | 0% | 0% | 33% | 30%-35% | 3.9 | 0.0 | 12.9 | on target |
| Technical Debt Golem | 2 | random | 30 | 0% | 0% | 33% | 33%-33% | 0.0 | 0.0 | 13.0 | on target |
| Technical Debt Golem | 5 | balanced | 30 | 0% | 0% | 48% | 47%-49% | 6.0 | 1.6 | 13.3 | on target |
| Technical Debt Golem | 5 | random | 30 | 0% | 0% | 48% | 48%-48% | 0.0 | 0.0 | 15.5 | on target |
| Technical Debt Golem | 8 | balanced | 30 | 0% | 0% | 55% | 54%-56% | 6.5 | 0.6 | 11.1 | on target |
| Technical Debt Golem | 8 | random | 30 | 0% | 0% | 62% | 62%-62% | 0.0 | 0.4 | 5.4 | on target |
| Scope Creep Beast | 2 | balanced | 30 | 0% | 0% | 32% | 30%-34% | 4.6 | 0.0 | 11.5 | on target |
| Scope Creep Beast | 2 | random | 30 | 0% | 0% | 33% | 33%-33% | 0.0 | 0.0 | 12.7 | on target |
| Scope Creep Beast | 5 | balanced | 30 | 0% | 0% | 48% | 47%-49% | 5.8 | 1.7 | 11.7 | on target |
| Scope Creep Beast | 5 | random | 30 | 0% | 0% | 48% | 48%-48% | 0.0 | 0.0 | 14.3 | on target |
| Scope Creep Beast | 8 | balanced | 30 | 0% | 0% | 55% | 54%-55% | 6.9 | 0.3 | 9.1 | on target |
| Scope Creep Beast | 8 | random | 30 | 0% | 0% | 62% | 62%-62% | 0.0 | 0.4 | 4.5 | on target |
| Heisenbug | 2 | balanced | 30 | 0% | 0% | 32% | 29%-33% | 2.7 | 0.0 | 8.6 | on target |
| Heisenbug | 2 | random | 30 | 0% | 0% | 31% | 31%-31% | 0.0 | 0.0 | 8.3 | on target |
| Heisenbug | 5 | balanced | 30 | 0% | 0% | 48% | 47%-49% | 5.1 | 0.8 | 8.1 | on target |
| Heisenbug | 5 | random | 30 | 0% | 0% | 48% | 48%-48% | 0.0 | 0.0 | 10.0 | on target |
| Heisenbug | 8 | balanced | 30 | 0% | 0% | 56% | 55%-57% | 5.1 | 0.5 | 6.9 | on target |
| Heisenbug | 8 | random | 30 | 0% | 0% | 64% | 64%-64% | 0.0 | 0.4 | 1.4 | on target |
| Meeting Lich | 2 | balanced | 30 | 0% | 0% | 34% | 29%-37% | 4.5 | 0.0 | 5.8 | on target |
| Meeting Lich | 2 | random | 30 | 0% | 0% | 34% | 30%-36% | 0.0 | 0.0 | 7.5 | on target |
| Meeting Lich | 5 | balanced | 30 | 0% | 0% | 48% | 45%-49% | 6.1 | 1.2 | 8.0 | on target |
| Meeting Lich | 5 | random | 30 | 0% | 0% | 49% | 47%-50% | 0.0 | 0.0 | 8.9 | on target |
| Meeting Lich | 8 | balanced | 30 | 0% | 0% | 54% | 53%-54% | 6.5 | 0.6 | 8.4 | on target |
| Meeting Lich | 8 | random | 30 | 0% | 0% | 61% | 61%-61% | 0.0 | 0.6 | 4.0 | on target |

42/42 cells on target

