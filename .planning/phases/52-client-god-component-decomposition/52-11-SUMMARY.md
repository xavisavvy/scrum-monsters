---
phase: 52-client-god-component-decomposition
plan: 11
subsystem: game
tags: [uat-gap, class-abilities, mastery, buffs, shields, walkthrough]
requires: [52-06, 52-07, 52-08, 52-09, 52-10]
provides: [live UAT verdicts for Tests 7 and 8, gap closure in 52-UAT.md]
affects: [client/src/components/game/BattleScreen.tsx, server/domains/CombatManager.ts, server/domains/index.ts]
key-files:
  created: [client/src/components/game/abilityBarMounted.test.ts]
  modified: [client/src/components/game/BattleScreen.tsx, server/domains/CombatManager.ts, server/domains/CombatManager.test.ts, server/domains/index.ts, server/domains/AbilityEffectHandler.test.ts, .planning/phases/52-client-god-component-decomposition/52-UAT.md, .planning/phases/52-client-god-component-decomposition/52-WALKTHROUGH.md]
requirements: [UAT-52-GAP-class-xp, UAT-52-GAP-downed, UAT-52-GAP-flow, UAT-52-GAP-healer-threat]
metrics:
  tasks: 3
  completed: 2026-12-10
---

# Phase 52 Plan 11: Live re-run of UAT Tests 7 and 8 Summary

Tests 7 and 8 passed live with the dev class-XP grant, after four fixes that the re-run turned up. Before them, no player could use any class ability at any class XP. All four 2026-12-10 gaps are closed in 52-UAT.md.

## Walkthrough (4 stops, user verdicts)

| Stop | Ability | Lobby | Verdict | Evidence |
|------|---------|-------|---------|----------|
| 1 | Bard Inspire | A `EL4W7P` | Pass | +30% to the party: Bard 13 → 13 + 3, Warrior 15 → 15 + 4, back to 13 after 10s. `uat-gap-stop1-inspire.jpg` |
| 2 | Warrior Berserker Rage | A `EL4W7P` | Pass | +50% to self only: 18 → 18 + 9; the Bard's hit stayed 13. `uat-gap-stop2-berserker-rage.jpg` |
| 3 | Paladin Holy Shield, Divine Intervention | B `G7J5W0` | Pass | Holy Shield absorbed exactly 40; Divine Intervention took both players' next hits to 0 (temporary server log, not committed). `uat-gap-stop3-paladin-shields.jpg` |
| 4 | Oathbreaker Aura of Dread | B2 `HP8N4K` | Pass (fires, stored) | 8s attack_slow debuff stored, toast, 25s cooldown, no error. Nothing reads the slow yet. `uat-gap-stop4-aura-of-dread.jpg` |

Hits were sent as `attack_boss` over each page's own socket: with the app window closed the pane was hidden, rAF stopped, and Ctrl projectiles never landed. The server applies buffs the same way for both paths.

## Fixes made during the re-run (deviations)

| Commit | Bug |
|--------|-----|
| 519fd3a | The ability bar (and the 52-09 DEV grant buttons) was mounted only by `phases/BattlePhase`, which the live app never renders. BattleScreen now mounts it and `useAbilitySync`; a source guard test keeps it there. |
| d6516ee | Tiers unlock slots (`class_ability_1/2`) but `canUseClassAbility` compared them with real ids (`bard_inspire`), so every class ability was "Ability not unlocked". The id is now mapped to its slot. |
| 0fb6daf | Ability power (30 = +30%) was stored as a x30 multiplier; the bonus hit re-ran the boost on itself until "Maximum call stack size exceeded" in `attack_boss`; party buffs reached only the caster. |
| 700073b | Divine Intervention (party shield) shielded only the caster; refreshing a buff left the old expiry timer, which removed the new buff early. |

The handler tests had sent ready-made multipliers (1.3, 1.5) rather than the power AbilityManager sends, which is why none of this showed in unit tests. They now send the real values.

## Found, not fixed (recorded in 52-UAT.md and 52-WALKTHROUGH.md)

- Shield absorption is invisible: `combat:shield_absorbed` never reaches clients.
- Lobby `G7J5W0` got stuck in discussion after a voting timeout with both players downed ("No active estimation", no host control). Lead, not reproduced on purpose.
- Boss HP reads a few points high during a damage boost (event order). Display only.
- Divine Intervention replaces a stronger Holy Shield (shields refresh, don't stack). Design question.

## Self-Check: PASSED

52-UAT.md: Tests 7 and 8 no longer blocked; all four 2026-12-10 gaps `status: resolved` with `resolved_by`; summary counts 12 passed, 0 blocked; status complete. Four screenshots in the phase folder. Dev server stopped.
