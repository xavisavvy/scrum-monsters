---
phase: 54-ability-effect-consumers-fight-simulator
source: 54-REVIEW.md
fixed: [CR-01, CR-02, WR-01, WR-02, WR-03, WR-04]
deferred: [WR-05, WR-06, WR-07, IN-01, IN-02, IN-03, IN-04, IN-05, IN-06]
status: partial
---

# Phase 54 review fixes

The user approved fixing the two critical findings and the closely related warnings
(2026-12-13). Applied inline in the orchestrator session, with regression tests.

## Fixed

| Finding | Fix | Where |
| --- | --- | --- |
| CR-01 bonus hit double defeat | `combat:boss_defeated` now has one emit site, `CombatManager.markBossDefeated`, one-shot per boss via `BossCombat.defeatEmitted`. The basic, team-attack, ability and combo paths all call it. | `server/domains/CombatManager.ts` |
| CR-02 basic attack after ability kill | `applyBasicDamageToBoss` returns `{ damage: 0, newHp: 0 }` for a dead boss and `applyComboMultiplier` returns early. gameState marks `lobby.boss` defeated on `combat:boss_defeated` (battle phase only), and `initializeCombatForTicket` resets the flag for the new ticket's live boss. | `CombatManager.ts`, `server/gameState.ts`, `server/bossFactory.ts` |
| WR-01 telegraphed hit after the kill | `markBossDefeated` calls `stopAttackLoops`; the three delayed boss-damage closures also bail when the boss is dead. | `CombatManager.ts` |
| WR-02 abilities hit a dead boss | `applyAbilityDamageToBoss` returns before the crit roll when the boss is dead. The team attack skips damage on a dead boss but still completes the battle. | `CombatManager.ts` |
| WR-03 effects cross fights | New `EffectStore.clearLobbyEffects` (on `combat:battle_initialized`) and `clearPlayerEffects` (on `session:player_left`), both wired in `wireCombatEffects` and both emitting `combat:effect_expired` so client icons clear. `cleanupLobby` (lobby destroyed) stays silent. | `server/domains/EffectStore.ts`, `server/domains/combatEffects.ts` |
| WR-04 weaker buff overwrites stronger | Buffs keep one entry per source (ability id, or `ITEM_BUFF_SOURCE`), like shields (D-09). Reads, events and snapshots use the strongest live entry; when it expires the next one takes over and clients get its value. Same-source recasts still refresh (D-07). | `EffectStore.ts`, `combatEffects.ts`, `shared/abilityTypes.ts` |

Regression tests: `server/domains/effectConsumers.integration.test.ts` (two new describe
blocks, 8 tests through the production singletons) and `server/bossFactory.test.ts` (stale
defeat flag reset). `server/domains/index.test.ts` listener counts updated for the two new
hooks.

## Deferred

- **WR-05** (level damage scaling floors to nothing at boss damage 1-6; minion and projectile
  damage not in the sim): a balance question for the post-UAT playtest, together with the
  5.8x HP / 12% damage tuning.
- **WR-06** (no `combat:boss_enraged` when a bonus hit crosses into phase 2): predates Phase 54.
- **WR-07** (replayed `effect_applied` reuses a stale `remainingMs`): cosmetic on reconnect.
- **IN-01..IN-06**: informational.
