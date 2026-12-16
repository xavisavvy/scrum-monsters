---
created: 2026-12-14T18:40:00.000Z
title: Make boss HP visibly drop during battle (HP scale and heal balance)
area: game
files:
  - server/domains/CombatManager.ts:159
  - server/domains/CombatManager.ts:460-470
  - server/domains/CombatManager.ts:198-204
  - server/domains/CombatManager.ts:900-915
---

## Problem

Feedback from a live prod game on 2026-12-14 (about 12 players, about 7
voters): players "didn't see the HP of the boss drop".

The metrics from that session:
- Boss max HP is `BASE_HP_PER_PLAYER (1000) × voters × ticketMultiplier ×
  levelMultiplier × hpMultiplier` (`CombatManager.ts:466`), so roughly 7,000+ HP
  with 7 voters. A typical hit is about 30 HP (`damage_dealt` 1,634 over 57
  recorded hits), under 0.5% of the bar.
- Spectator minions healed the boss 55 times at up to `MINION_BOSS_HEAL`
  (25) each, about 1,400 HP, cancelling much of the team's damage.
  Spectators' own attacks heal 1+modifier HP each (209 events, negligible).
- `boss_defeated_total` stayed 0. The battle ends through voting, not by
  killing the boss, so combat is cosmetic, but a bar that barely moves looks
  broken.
- Also confirm the client renders `combat:boss_damaged` / `combat:boss_healed`
  updates on the HP bar at all. Some players had WebGL context losses that
  session (see the separate todo); check that the HP bar is not tied to the 3D
  canvas.

## Solution

TBD, needs a balance decision:
1. Scale boss HP to the expected voting time, e.g. aim for the team to take
   the boss to about 10-30% by the time votes are in, instead of
   1,000 per voter.
2. Cap or cut the minion boss-heal (smaller heal, longer cooldown, or a total
   heal cap per round).
3. Optionally make the HP bar animate or flash on damage, so small hits still
   read as hits.
