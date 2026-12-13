---
phase: 54-ability-effect-consumers-fight-simulator
plan: 12
subsystem: server/sim
tags: [simulator, balance-report, cli]
requires: [54-11]
provides: [BALANCE_BAND, runMatrix, isCellInBand, formatReport, npm run sim, 54-BALANCE-BEFORE.md]
affects: [54-13, 54-14]
key-files:
  created:
    - server/sim/report.ts
    - server/sim/report.test.ts
    - server/sim/cli.ts
    - .planning/phases/54-ability-effect-consumers-fight-simulator/54-BALANCE-BEFORE.md
  modified:
    - package.json
decisions:
  - "Baseline captured in inert mode, 30 seeds per cell, before any effect power or boss number changed"
metrics:
  tasks: 2
  files: 5
  completed: 2026-12-12
requirements: [BAL-02]
---

# Phase 54 Plan 12: Balance report, sim CLI and baseline Summary

`npm run sim` prints a markdown balance report over 5 bosses x 2/5/8 players x balanced/random
parties (30 cells), judges each cell against the D-19 band, and the inert-mode baseline is committed.

## Tasks

1. Matrix runner, band evaluation, markdown report (9 tests) - 39473f9
2. `npm run sim` CLI (`--quick --seeds --baseline --out --json --strict`) and baseline - 4674214

## Baseline result (before)

**0 of 30 cells in band.** All 900 fights (30 cells x 30 seeds) ended in a team wipe: 0 wins, 0 timeouts.
Dominant failure mode is wipes, at about 17-28s (band needs a 60-150s kill). At the wipe the boss
still had roughly 40-65% HP (e.g. Bug Hydra 2p: wipe 19.4s, boss 1043/2000 left; 8p: 17.6s, 3320/8000).
Matrix runs in about 1.2s.

## Simulator-model suspects for plan 14

- No revives: a downed player is out for the rest of the fight, and the wipe predicate ends the fight
  when the last one drops. Real parties revive.
- Players start at 100 HP (CombatManager PLAYER_MAX_HP); total damage taken at wipe is only about
  100-150 per player, so boss output is lethal very fast relative to 100 HP.
- Players deal roughly 50% of boss HP in 20s, so even surviving, TTK would be ~40s for balanced
  parties: the boss number and the player HP/damage both look off, not one alone.
- Attack rate is a flat 1/s basic attack (SIM_BEHAVIOR); no healing from heal abilities keeps
  anyone up in inert mode, and the cleric/bard heals in the parties do not offset boss damage.
- Random parties show 0 crits in live mode, since they may not contain crit sources; balanced ones show 3-5.
- Incoming damage excludes client-reported projectile/ring damage, so real incoming damage is higher,
  which would make real wipes worse, not better: the likely culprit is boss damage/attack cadence
  against 100 HP, or the sim not modelling dodging/positioning (players never avoid telegraphs).
- Player positioning/telegraph avoidance is not modelled at all, which is the most likely source of
  unrealistic lethality.

## Deviations from Plan

- The worktree HEAD was at c03c9fd rather than f43ad9f; reset to f43ad9f per the startup check.
- `formatReport` renders a single `-` instead of `----` for p10-p90 when there are no wins (found
  while running the quick report).
- The baseline-notes paragraph sits above the generated title (prepended after generation, as planned).

## Verification

`vitest run server/sim/` 28 tests pass; `npm run check`, `npm run lint` (0 errors), `npm run lint:names`
pass; `npm run sim -- --quick` exits 0 and prints the table; baseline file has 32 table lines.

## Known Stubs

None.

## Self-Check: PASSED
