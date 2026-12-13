---
phase: 54-ability-effect-consumers-fight-simulator
reviewed: 2026-12-13T07:20:41Z
depth: standard
files_reviewed: 54
files_reviewed_list:
  - client/src/components/game/BossDisplay.test.tsx
  - client/src/components/game/BossDisplay.tsx
  - client/src/components/game/BuffIconRow.test.tsx
  - client/src/components/game/BuffIconRow.tsx
  - client/src/components/game/FloatingDamage.test.tsx
  - client/src/components/game/FloatingDamage.tsx
  - client/src/components/game/FloatingDamageManager.tsx
  - client/src/components/game/PlayerCharacter.test.tsx
  - client/src/components/game/PlayerCharacter.tsx
  - client/src/lib/socket/eventHandlers.test.ts
  - client/src/lib/socket/eventHandlers.ts
  - client/src/lib/stores/useAbilities.test.ts
  - client/src/lib/stores/useGameState.tsx
  - package.json
  - server/bossFactory.test.ts
  - server/domains/AbilityEffectHandler.test.ts
  - server/domains/AbilityManager.test.ts
  - server/domains/AbilityManager.ts
  - server/domains/CombatManager.test.ts
  - server/domains/CombatManager.ts
  - server/domains/EffectStore.test.ts
  - server/domains/EffectStore.ts
  - server/domains/boss-ai/BossAI.test.ts
  - server/domains/boss-ai/BossAI.ts
  - server/domains/boss-ai/PatternSequencer.test.ts
  - server/domains/boss-ai/PatternSequencer.ts
  - server/domains/boss-ai/boss-definitions/bugHydra.ts
  - server/domains/boss-ai/boss-definitions/deadlineDragon.ts
  - server/domains/boss-ai/boss-definitions/scopeCreepBeast.ts
  - server/domains/boss-ai/boss-definitions/sprintDemon.ts
  - server/domains/boss-ai/boss-definitions/techDebtGolem.ts
  - server/domains/boss-ai/types.ts
  - server/domains/combatEffects.test.ts
  - server/domains/combatEffects.ts
  - server/domains/effectConsumers.integration.test.ts
  - server/domains/index.test.ts
  - server/domains/index.ts
  - server/events/ClientEventEmitter.test.ts
  - server/events/ClientEventEmitter.ts
  - server/events/eventTypes.ts
  - server/gameState.test.ts
  - server/sim/cli.ts
  - server/sim/fight.test.ts
  - server/sim/parties.ts
  - server/sim/report.test.ts
  - server/sim/report.ts
  - server/sim/rng.test.ts
  - server/sim/rng.ts
  - server/sim/runFight.ts
  - server/sim/simPlayer.ts
  - shared/abilityTypes.test.ts
  - shared/abilityTypes.ts
  - shared/classMasteryTypes.ts
  - shared/gameEvents.ts
findings:
  critical: 2
  warning: 7
  info: 6
  total: 15
status: issues_found
---

# Phase 54: Code Review Report

**Reviewed:** 2026-12-13T07:20:41Z
**Depth:** standard
**Files Reviewed:** 54
**Status:** issues_found

## Summary

I reviewed the Phase 54 diff (`4e7daf7..HEAD`). It covers the EffectStore extraction, the crit, dodge, layered-shield, attack-slow and cooldown-reduction consumers, the new client visuals, the headless simulator and the boss retune.

The EffectStore itself is solid. Each entry owns its timer, every read re-checks `expiresAt`, `cleanupLobby` clears every timer, snapshots are scoped to one lobby (custom lobby IDs cannot contain `:`, so the `${lobbyId}:` prefix match cannot cross lobbies), and the new client events go only through `emitToLobby`. The simulator is a dev tool: nothing in production imports `server/sim/*`, and it never imports the `domains/index.ts` singletons.

The main defect is in how bosses die. Phase 54 added a `combat:boss_defeated` emit to `applyAbilityDamageToBoss`. That method is also the re-entrant path for the damage-boost bonus hit (hook #8), which fires synchronously inside the caller's `combat:boss_damaged` emit. So one kill now emits `combat:boss_defeated` twice in three common cases. I confirmed all three with a tsx probe against the real `CombatManager`, `EffectStore` and `wireCombatEffects`: each printed `boss_defeated count = 2`. `StatsTracker.handleBossDefeated` has no dedup and persists `bossesDefeated` to the database for every player on every emit, so the double emit corrupts stored player stats.

## Critical Issues

### CR-01: A damage-boost bonus hit that kills the boss emits `combat:boss_defeated` twice

**File:** `server/domains/CombatManager.ts:610-664` and `server/domains/CombatManager.ts:1893-1932`, with `server/domains/combatEffects.ts:131-148`
**Issue:** `applyBasicDamageToBoss` and `applyAbilityDamageToBoss` both emit `combat:boss_damaged` *before* their own defeat check. Hook #8 (`onBossDamagedBuff`) listens synchronously to that event and calls `applyAbilityDamageToBoss` for the bonus. When the original hit leaves the boss alive and the bonus finishes it, two emits happen:
1. The nested bonus call sees `prevHp > 0 && hp <= 0` and emits `combat:boss_defeated`.
2. Control returns to the outer method, which sees `hp <= 0` and emits `combat:boss_defeated` again.

In the ability path the outer guard is `prevHp > 0`, where `prevHp` is the HP *before the outer hit*, so it does not catch this. The existing test (`CombatManager.test.ts:2714`) never wires hook #8, so it cannot see the problem.

Probe results:
- Basic hit plus bonus kill: 2 emits.
- Ability hit plus bonus kill: 2 emits.

Consequences:
- `StatsTracker.handleBossDefeated` increments and persists `bossesDefeated` twice for every player in the lobby.
- Clients get two sequenced `combat:boss_defeated` events.
- `gameplayMetrics` dedups, which hides the problem in Prometheus.

This will happen often: Inspire (+30%) and Berserker Rage (+50%) are party/self buffs that are up for much of a fight.
**Fix:** Make defeat a one-shot state on the boss, and route all four defeat sites (basic, team attack, ability, combo) through one helper:
```ts
// BossCombat: add `defeatEmitted?: boolean`
private markBossDefeated(lobbyId: string, combatState: LobbyCombatState): void {
  const boss = combatState.boss!;
  if (boss.hp > 0 || boss.defeatEmitted) return;
  boss.defeatEmitted = true;
  this.stopAttackLoops(lobbyId); // also covers WR-01
  this.eventBus.emit('combat:boss_defeated', { lobbyId, bossId: boss.bossId });
}
```
Replace each inline `if (boss.hp <= 0) { ...emit('combat:boss_defeated') }` with `this.markBossDefeated(lobbyId, combatState)`. Add an integration test that wires `wireCombatEffects`, sets a damage boost, and kills the boss through the bonus hit. It should assert exactly one emit for both the basic path and the ability path.

### CR-02: An ability kill followed by any basic attack emits `combat:boss_defeated` a second time

**File:** `server/domains/CombatManager.ts:583-664` and `server/domains/CombatManager.ts:1941-1979`, with `server/gameState.ts:587,611-616`
**Issue:** `applyBasicDamageToBoss` has no guard for a boss already at 0 HP. It subtracts, emits `combat:boss_damaged` with the full damage, and then unconditionally emits `combat:boss_defeated` when `hp <= 0`.

The only upstream guard is `gameState.attackBoss` checking `lobby.boss.currentHealth <= 0 || lobby.boss.defeated`. That projection is only written by the basic-attack path itself; ability damage (`applyAbilityDamageToBoss`) never updates it. Before Phase 54, ability kills emitted no defeat event, so the first basic attack afterwards produced the single emit. Now the ability kill emits once, and the next basic click (from any player) passes the stale projection check and emits again. Probe result: ability kill then basic attack gives 2 emits.

`applyComboMultiplier` has the same missing guard. Combo damage on a dead boss re-emits defeat; this predates Phase 54 but now stacks with the ability-path emit.
**Fix:** Return early when the boss is already dead in every boss-damage entry point. Use the CR-01 one-shot helper for the emit:
```ts
// applyBasicDamageToBoss, after fetching combatState
if (combatState.boss.hp <= 0) return { damage: 0, newHp: 0 };
// applyComboMultiplier / applyAbilityDamageToBoss
if (combatState.boss.hp <= 0) return;
```
Also sync the projection when an ability kills the boss: either listen for `combat:boss_defeated` in gameState and set `lobby.boss.defeated = true; lobby.boss.currentHealth = 0`, or have `attackBoss` read `combatManager.getCombatState(id)?.boss?.hp`.

## Warnings

### WR-01: Killing the boss does not stop pending telegraphed hits, so players can be damaged or downed after the boss is dead

**File:** `server/domains/CombatManager.ts:1105-1110`, `:653-664`, `:1923-1932`
**Issue:** The telegraph damage `setTimeout` only bails on `combatStates.get(lobbyId) !== combatState || combatState.loopsStopped`. The basic and ability defeat paths clear `boss.attackTimerHandle` but never set `loopsStopped`. A telegraph scheduled up to `telegraphDurationMs` before the kill therefore still lands. It emits `combat:player_damaged` and can call `downPlayer` (starting a 10 s down timer) after `combat:boss_defeated`. The new ability-path defeat inherits this; the basic path already had it.
**Fix:** Call `this.stopAttackLoops(lobbyId)` from the shared defeat helper (see CR-01). Also add `|| !combatState.boss || combatState.boss.hp <= 0` to the telegraph closure guard.

### WR-02: Abilities still deal (and crit) damage against a dead boss, which inflates damage stats and shows CRIT popups on the corpse

**File:** `server/domains/AbilityManager.ts:250-251`, `server/domains/CombatManager.ts:1887-1902`, `server/domains/combatEffects.ts:131-146`
**Issue:**
- `applyAbilityEffect` only checks `!combatState.boss`, not `boss.hp <= 0`.
- `applyAbilityDamageToBoss` then rolls a crit, emits `combat:boss_damaged` with the full (possibly doubled) damage at `bossHealth: 0`, and records threat.
- Hook #8 adds a further bonus `boss_damaged` on top.

All of these feed `StatsTracker.handleBossDamage` (persisted), `gameplayMetrics.recordDamage`, and the new client `showBossCrit`. The `prevHp > 0` guard only stops the defeat re-emit, not the damage emit.
**Fix:** Return early in `applyAbilityDamageToBoss` when `combatState.boss.hp <= 0` (before the crit roll). Optionally, reject damage abilities in `AbilityManager.useAbility` once the boss is dead, so no cooldown is spent.

### WR-03: Effects outlive the battle that created them and are never cleared on combat end, ticket change or player leave

**File:** `server/domains/index.ts:304-309`, `server/bossFactory.ts:66-79`
**Issue:** `effectStore.cleanupLobby` only runs on `session:lobby_destroyed`. `initializeCombatForTicket` calls `combat.cleanupLobby` but not the effect store. As a result:
- An Aura of Dread `attack_slow` cast on the previous boss is applied to the new boss's attack scheduling.
- Shields and dodge carry over into the next fight.
- Buffs of players who left stay in snapshots until they expire.

Durations are 15 s at most, so nothing leaks without bound, but effects cross fight boundaries. The comment in the task context ("timer/effect cleanup on combat end") is not met. Note that `EffectStore.cleanupLobby` is documented as "Emits nothing", so wiring it in naively leaves client icons visible until their local `expiresAt` passes.
**Fix:** Subscribe the store to `combat:cleanup_complete` (or `combat:battle_initialized`) and to `session:player_left`, clearing that scope. After clearing, emit `combat:effect_expired` for each removed entry, or send a fresh empty `combat:effects_snapshot`, so client state matches.

### WR-04: A weaker party buff overwrites a stronger active buff of the same type

**File:** `server/domains/EffectStore.ts:100-124`, `server/domains/combatEffects.ts:161-179`
**Issue:** Under D-07, a recast replaces the value, and `addBuff` keys only on `buffType`. Inspire (party, +30%) therefore replaces an active Berserker Rage (+50%) on the warrior, or an item's 1.5x, with 1.3x. A teammate's cast actively lowers the warrior's damage. Shields were moved to one layer per source for exactly this reason (the old code kept the larger shield); `damage_boost` has three sources and kept the downgrade.
**Fix:** Keep the stronger value on refresh, or key buffs per source like shields:
```ts
const old = map.get(buffType);
if (old && this.live(old) && old.value > value) return; // or: extend timer only
```
If D-07 really intends the downgrade, record that in the decision log, because it is user-visible.

### WR-05: The retuned boss `baseDamage` values (1-5) effectively disable level damage scaling, and the simulator excludes the damage sources that now dominate

**File:** `server/domains/boss-ai/boss-definitions/*.ts`, `server/domains/CombatManager.ts:1088-1089`, `:198`
**Issue:**
- **Level scaling:** `scaledDamage = Math.floor(pattern.baseDamage * (1 + (avgLevel - 1) * 0.05))`. With `baseDamage` of 1, the hit only reaches 2 at average level 21; a base of 2 reaches 3 at level 11. Level scaling (`LEVEL_DAMAGE_SCALING`) is now a no-op for most patterns at realistic levels.
- **Unchanged sources:** `MINION_ATTACK_DAMAGE` (15), spectator attacks and client-reported projectile/ring damage are untouched. One minion hit now equals 3-15 boss pattern hits, but `runFight` explicitly excludes minions, spectators and projectiles from the balance band (`report.ts` "Excluded" list). The CI-locked band therefore does not measure the incoming damage that now dominates in real lobbies.
**Fix:** Use `Math.round` (or `Math.max(1, Math.round(...))`), or move HP and damage to a larger integer scale so the 5% steps survive. Retune or simulate minion and projectile damage in the same pass, or document clearly that the band covers boss patterns only.

### WR-06: A bonus hit that crosses the phase-2 threshold suppresses `combat:boss_enraged` (pre-existing, made more likely by crits)

**File:** `server/domains/CombatManager.ts:1904-1920` vs `:624-649`
**Issue:**
1. The basic-attack path emits `combat:boss_enraged` when the new phase is 2; `applyAbilityDamageToBoss` does not.
2. The bonus hit runs nested inside the outer hit's `boss_damaged` emit, before the outer hit's own phase check. When the bonus is the hit that crosses 66%, the nested call consumes the transition (`BossAI.lastPhase` advances).
3. The outer basic-path check then sees no transition, and `combat:boss_enraged` is never emitted.

Crit-doubled bonus hits (bonus = floor(critDamage * (m-1))) make the bonus larger and so more likely to be the hit that crosses the threshold.
**Fix:** Extract one `applyPhaseTransition(lobbyId, combatState)` helper that emits both `boss_phase_transition` and (for phase 2) `boss_enraged`, and call it from all boss-damage paths.

### WR-07: Replayed `combat:effect_applied` events reuse a stale relative `remainingMs`, so a reconnecting client shows effects lasting longer than they do

**File:** `client/src/lib/socket/eventHandlers.ts:520-529`, `client/src/lib/stores/useGameState.tsx:85-92`, `server/websocket.ts:1219-1239`
**Issue:**
- `remainingMs` is frozen when the server emits the event. When `request_missed_events` replays buffered events through `replayDispatch`, `toEffectState` computes `expiresAt = Date.now() + remainingMs` at *replay* time, which overstates the time left by the length of the reconnect gap.
- The same happens with out-of-order events drained from `pendingEvents`.
- The `combat:effects_snapshot` that would correct this is only sent on the full-state fallback, not after a successful missed-events replay.
**Fix:** Have the server follow `system:missed_events` with `combat:effects_snapshot` for that socket (the same `getEffectsSnapshot(lobbyId)` call `sendFullState` makes). Alternatively, have the client ignore `remainingMs` on replayed events and wait for the snapshot.

## Info

### IN-01: `PendingDamageEvent.type` gained `'crit' | 'dodge'`, but nothing produces them

**File:** `client/src/lib/stores/useGameState.tsx:40`
**Issue:** The crit and dodge popups use the separate `bossCrit` and `dodges` slices; nothing calls `addPendingDamage` with `'crit'` or `'dodge'`. These are dead union members.
**Fix:** Revert to `'damage' | 'heal'`, or route the popups through the pending-damage queue.

### IN-02: BuffIconRow and SlowedChip keep a 250 ms interval while only expired entries remain

**File:** `client/src/components/game/BuffIconRow.tsx:44-49`, `client/src/components/game/BossDisplay.tsx:68-73`
**Issue:** The effect depends on `effects.length > 0` (or `slow` existing), not on a live entry. If `combat:effect_expired` is lost, every avatar keeps ticking at 4 Hz while rendering `null`.
**Fix:** Gate the interval on `hasLive`, and clear it once `now >= max(expiresAt)`.

### IN-03: The damage-boost bonus is computed from crit-doubled damage

**File:** `server/domains/combatEffects.ts:137`
**Issue:** The comment at `combatEffects.ts:153` and the CombatManager JSDoc say the bonus "never crits". In practice `bonusDamage = floor(payload.damage * (m - 1))` uses the already-doubled crit damage, so crit and boost multiply together. This may be intended, but it contradicts the documented D-02 wording and the sim's assumptions.
**Fix:** Decide which is intended. Either document the multiplicative stacking, or compute the bonus from `payload.damage / (payload.isCrit ? CRIT_DAMAGE_MULTIPLIER : 1)`.

### IN-04: Resurrection's definition comments describe behavior that does not exist

**File:** `shared/abilityTypes.ts:222-230`
**Issue:** The comments say "One downed ally" and "Revive at 50% HP". `getTargetIds('heal', 'single')` actually targets the lowest-HP *fighting* player, and the generated description ("Heals the lowest-HP fighting ally for 50 HP") correctly reflects that. The ability named Resurrection never revives anyone.
**Fix:** Fix the comments, or implement the revive.

### IN-05: Cooldowns still use the absolute server `expiresAt` on the client, while effects use relative timing

**File:** `client/src/lib/stores/useAbilities.ts:43-86`
**Issue:** Phase 54 adopted relative `remainingMs` for effects specifically to avoid clock skew (D-14). Cooldown readiness on the client still compares server `expiresAt` against the client's `Date.now()`, so a skewed client clock shows an incorrect countdown. This predates Phase 54; it is the same class of bug.
**Fix:** Send `durationMs` and derive the client-side expiry from receipt time, as the effects code does.

### IN-06: Tests tune balance by mutating the exported `BOSS_BEHAVIORS` singletons

**File:** `server/bossFactory.test.ts:38-50`, `server/gameState.test.ts:200-212`, `server/domains/CombatManager.test.ts:2704-2711`
**Issue:** The `hpMultiplier` values are overwritten and then restored, in `afterEach` or `finally`, which is correct today. Production definitions are mutable module state, though, so one missed restore leaks into every later test in that worker.
**Fix:** Inject the multiplier through `CombatManagerDeps` (e.g. `getHpMultiplier?: (bossType) => number`), or `Object.freeze` the behaviors and use a spy.

---

_Reviewed: 2026-12-13T07:20:41Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
