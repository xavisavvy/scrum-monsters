# 60 Artificer balance (plan 15, D-02)

Measured 2026-12-31 with the real code (server/sim). All 21 Artificer cells are in the band, with no named exception, and `npm run sim -- --strict` shows 42/42 for the existing cells.

## Final numbers

| Number | Value | Changed by measuring |
|--------|-------|----------------------|
| `CLASS_DPS.artificer` | 6.8 | Yes. Prototype 8.0, measured solo 7.96, then lowered |
| `baseDamage` | 18 | No |
| Weak Point | +25% for 8 s, 20 s cooldown | No (D-02), so 60-UI-SPEC's example text still holds |
| Boss HP factor | `1 + 0.25 x min(1, exposers x 8 / 20)`: 1.10, 1.20, then capped at 1.25 | New, read from the ability's definition |

An exposer is a voter who has unlocked an ability that exposes the boss (Expert or higher). Spectators and Novices don't count.

## Solo DPS

Method (55.1): one player, voting-round profile, 90 s, boss HP too large to kill, Master tier, mean damage per second over Bug Hydra, Sprint Demon and Deadline Dragon x 4 seeds. 55.1 doesn't name its three bosses; these are the first three in the registry.

- Method check: the Ranger measures 18.71 against the recorded 18.79 (0.4% off, inside the 5% limit), so nothing is scaled.
- Artificer: 7.96 (4 seeds and 100 seeds per boss both give 7.96).

## Why 6.8 and not 7.96

At 7.96 with the factor, 19 of 21 cells pass. The two misses are two-player fights: Heisenbug 40.6% against a target of 33.0%, and Meeting Lich 38.0%. Base damage 18 with 30 seeds, by `CLASS_DPS.artificer`:

| CLASS_DPS | 7.96 | 7.6 | 7.2 | 6.8 | 6.4 | 6.0 | 5.6 |
|-----------|------|-----|-----|-----|-----|-----|-----|
| Cells in band | 19 | 20 | 21 | 21 | 21 | 16 | 15 |

6.8 is the middle of the passing range; its worst cell is 2.7 points from target. The solo figure includes the boost the Artificer's own Weak Point gives its own hits, which the party factor then counts again. That is a likely reason the number had to come down, but it was not measured separately.

## Artificer cells

30 seeds per cell, seeds `deriveSeed('fight', boss, size, 'artificer', i)`, as in `server/sim/artificer.test.ts`. Parties: paladin + artificer; the balanced 5 with artificer for rogue; the balanced 8 with artificer for sorcerer. Rule: median boss HP left within 5 points of the target, wipe and early-kill rates at most 10%.

| Boss | Size | Median HP left % | Target % | Off by (points) | HP left p10-p90 % | Wipe % | Early kill % |
|------|------|------------------|----------|-----------------|-------------------|--------|--------------|
| Bug Hydra | 2 | 30.3 | 33.0 | -2.7 | 30-30 | 0 | 0 |
| Bug Hydra | 5 | 47.4 | 47.9 | -0.5 | 46-49 | 0 | 0 |
| Bug Hydra | 8 | 56.0 | 55.1 | +0.9 | 55-57 | 0 | 0 |
| Sprint Demon | 2 | 30.3 | 33.0 | -2.7 | 30-30 | 0 | 0 |
| Sprint Demon | 5 | 46.9 | 47.9 | -1.0 | 46-48 | 0 | 0 |
| Sprint Demon | 8 | 56.0 | 55.1 | +1.0 | 55-57 | 0 | 0 |
| Deadline Dragon | 2 | 30.3 | 33.0 | -2.7 | 30-30 | 0 | 0 |
| Deadline Dragon | 5 | 47.4 | 47.9 | -0.4 | 46-48 | 0 | 0 |
| Deadline Dragon | 8 | 56.1 | 55.1 | +1.0 | 55-57 | 0 | 0 |
| Technical Debt Golem | 2 | 30.3 | 33.0 | -2.7 | 30-30 | 0 | 0 |
| Technical Debt Golem | 5 | 47.5 | 47.9 | -0.4 | 46-49 | 0 | 0 |
| Technical Debt Golem | 8 | 56.0 | 55.1 | +1.0 | 56-57 | 0 | 0 |
| Scope Creep Beast | 2 | 30.3 | 33.0 | -2.7 | 30-30 | 0 | 0 |
| Scope Creep Beast | 5 | 47.3 | 47.9 | -0.5 | 46-48 | 0 | 0 |
| Scope Creep Beast | 8 | 56.2 | 55.1 | +1.1 | 56-57 | 0 | 0 |
| Heisenbug | 2 | 35.2 | 33.0 | +2.2 | 35-35 | 0 | 0 |
| Heisenbug | 5 | 49.0 | 47.9 | +1.2 | 47-50 | 0 | 0 |
| Heisenbug | 8 | 55.7 | 55.1 | +0.6 | 55-57 | 0 | 0 |
| Meeting Lich | 2 | 33.2 | 33.0 | +0.2 | 30-36 | 0 | 0 |
| Meeting Lich | 5 | 46.2 | 47.9 | -1.6 | 45-48 | 0 | 0 |
| Meeting Lich | 8 | 54.7 | 55.1 | -0.4 | 54-56 | 0 | 0 |

The same 21 cells with 200 seeds each on three other seed sets were all in the band too: worst miss 2.7 points, no wipes, no early kills.

## Existing cells

`npm run sim -- --strict` (30 seeds): 42/42 cells on target. Golden table, pinned medians and `BALANCED_PARTIES` are unedited.

## Outside the acceptance parties

Extra runs, 30 seeds, 7 bosses, with the final numbers. "No factor" switches the exposer count off in the measurement script only.

| Party | Median off target, points (with factor) | No factor |
|-------|-----------------------------------------|-----------|
| The three planned parties | -2.7 to +2.2 | -9.7 to -3.3 (9 of 21 in band) |
| ranger + artificer | -1.8 to +0.6 | -7.6 to -5.5 |
| sorcerer + artificer | -3.4 to +1.6 | -10.5 to -4.3 |
| artificer + artificer | +1.4 to +6.2 | -11.7 to -6.0 |
| 5: oathbreaker, cleric, ranger, 2 artificers | +6.1 to +8.5 | -2.6 to -0.4 |
| 8: paladin, oathbreaker, cleric, bard, ranger, 3 artificers | +7.7 to +9.7 | -1.8 to +0.9 |

No wipes and no early kills in any of them.

**Known limit:** with two or more Artificers in a party of five or eight, the boss is tougher than for other parties, by about 6 to 10 points of HP left. The factor assumes their Weak Points follow one another. The simulated players cast as soon as the ability is ready, so the casts overlap, and a recast only refreshes. A team that takes turns would get more from them than these runs show.

## Not modelled

- Items, including the ones Supply Drop hands out (a Bomb from it is damage the boss HP does not account for)
- Combos, including Field Upgrade
- Consensus team attack, revives, spectators, client-reported projectile damage
- Players timing Weak Point around each other or around combos
- Levels and mastery below Master. `CLASS_DPS` is a Master figure for every class
