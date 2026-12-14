---
created: 2026-12-14T18:40:00.000Z
title: Rebalance spectator minion damage (many players downed)
area: game
files:
  - server/domains/CombatManager.ts:160
  - server/domains/CombatManager.ts:198-204
  - server/domains/CombatManager.ts:875-935
---

## Problem

Feedback from a live prod game on 2026-12-14: "lots of people died", and
players wondered whether the spectators were the cause. Mostly they were.

Each spectator gets a minion that acts every `MINION_ATTACK_INTERVAL_MS` (4s).
Each action rolls one of three outcomes (`performMinionAction`):
- 50%: attack a random fighting player for `MINION_ATTACK_DAMAGE` (15);
  players have `PLAYER_MAX_HP` 100.
- 30%: heal the boss for 25.
- 20%: a visual-only debuff.

Session metrics: 332 `combat:minion_attack` events. About 237 of those were
real 15-damage attacks (attack vs. debuff is 50:20), roughly 3,500 damage, or
about 35 deaths' worth. There were 58 `combat:player_downed` in total; the
rest came from the boss (177 client-reported `boss_damage_player` hits plus 88
`boss_ring_attack`). Minion damage does not scale with the number of
spectators vs. voters, so a game with many spectators is overwhelming.

## Solution

TBD, needs a balance decision. Options:
1. Scale minion damage or frequency by the spectator:voter ratio, or cap the
   total minion damage per interval for the whole lobby.
2. Lower base damage (e.g. 15 → 5-8) or lengthen the interval with many
   spectators.
3. Make minion attacks avoidable or telegraphed, like boss attacks.
4. Consider making spectator participation more "chaos" than "lethal", e.g.
   debuffs and heals only.
Pair this with the boss HP todo; both change how a battle feels.
