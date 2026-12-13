# Phase 54: Ability-Effect Consumers & Fight Simulator - Pattern Map

**Mapped:** 2026-12-12
**Files analyzed:** 27 (new and modified)
**Analogs found:** 24 / 27 (3 have no in-repo analog: the sim harness trio)

All paths are relative to the repo root. Line numbers were read in this session (before any Phase 54 edit; Phase 53 merges into `server/domains/index.ts` may shift them).

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `server/domains/EffectStore.ts` (new) | service/store | event-driven + timers | `server/domains/index.ts` L262-401 (the code being extracted) | exact (extraction) |
| `server/domains/EffectStore.test.ts` (new) | test | fake timers | `server/domains/AbilityManager.test.ts`, `CombatManager.test.ts` (L499 `vi.useFakeTimers`) | role-match |
| `server/domains/index.ts` (mod) `createDamageInterceptor`, `wireCombatEffects` split | wiring | event-driven | itself, `wireDomains` L452-684 | exact |
| `server/domains/CombatManager.ts` (mod) rng, crit, slow, defeat check | service | request-response + timers | itself (`applyBasicDamageToBoss` L570, `scheduleNextAttack` L1278, `applyAbilityDamageToBoss` L1852) | exact |
| `server/domains/AbilityManager.ts` (mod) effective cooldown | service | request-response | itself (`useAbility` L71-140) | exact |
| `server/domains/boss-ai/BossAI.ts`, `PatternSequencer.ts`, `ThreatEvaluator.ts` (mod) optional rng | service | transform | `CombatManagerDeps` optional-dep style (CombatManager L38-55) | role-match |
| `server/domains/boss-ai/types.ts` + `boss-definitions/*.ts` (mod) `hpMultiplier` | config | static data | `BossBehavior` L95-102, `bugHydra.ts` | exact |
| `server/events/eventTypes.ts` (mod) | model/types | event-driven | `CombatBossDamagedPayload` L165, `DomainEventMap` L444-456 | exact |
| `server/events/ClientEventEmitter.ts` (mod) bridge + `_BRIDGE_COVERAGE` | bridge | pub-sub | `combat:shield_absorbed` bridge L233-239, coverage L627 | exact |
| `shared/gameEvents.ts` (mod) new/extended wire events | model | event-driven | `combat:boss_damaged` L457, `combat:shield_absorbed` L471 | exact |
| `shared/abilityTypes.ts` (mod) powers, doc, `describeAbility` | config/utility | transform | itself (`CLASS_ABILITY_CONFIGS` L61-310) | exact |
| `shared/classMasteryTypes.ts` (mod) description duplicate | config | static data | itself (description fields ~L82-102) | exact |
| `shared/abilityTypes.test.ts` (mod) | test | transform | itself L1-50 (loops over `CLASS_ABILITY_CONFIGS`) | exact |
| `server/websocket.ts` (mod) snapshot on join/reconnect | controller | request-response | `lobby_sync` emit L419-430 | exact |
| `server/sim/rng.ts` (new) | utility | transform | RESEARCH mulberry32 | no analog (use research) |
| `server/sim/parties.ts` (new) | config | static data | `AVATAR_CLASSES` in `shared/gameEvents.ts` | partial |
| `server/sim/simPlayer.ts` (new) | service | event-driven (timers) | none | no analog |
| `server/sim/runFight.ts` (new) | service | batch/event-driven | `AbilityEffectHandler.test.ts` setup + `server/domains/index.ts` manager construction L60-260 | partial |
| `server/sim/report.ts`, `cli.ts` (new) | utility / CLI | batch | `scripts/ci/check-app-name.mjs` (CLI exit-code style); `tests/profiling/run-profile.ts` (tsx script) | partial |
| `server/sim/fight.test.ts` (new) | test | batch | `AbilityEffectHandler.test.ts` | role-match |
| `package.json` (mod) `sim` script, devDep | config | n/a | `"profile": "tsx tests/profiling/run-profile.ts"` | exact |
| `client/src/components/game/FloatingDamage.tsx` (mod) crit/dodge | component | event-driven | itself (`blocked` variant) | exact |
| `client/src/lib/stores/useGameState.tsx` (mod) | store | event-driven | `shieldBlocks` / `showShieldBlock` | exact |
| `client/src/lib/socket/eventHandlers.ts` (mod) | handler | event-driven | `combat:shield_absorbed` L497-503, `combat:boss_damaged` L360-372 | exact |
| `client/src/components/game/PlayerCharacter.tsx` (mod) dodge popup + buff icon row | component | event-driven | itself (shield block L70-87, L209-218) | exact |
| `client/src/components/game/BossDisplay.tsx` (mod) Slowed icon, crit popup anchor | component | event-driven | itself (HealthBar L374-378, L433) | role-match |
| `client/src/components/game/AbilityButton.tsx` (verify only) | component | n/a | itself | exact |

---

## Pattern Assignments

### `server/domains/EffectStore.ts` (service/store, timers)

**Analog:** the module-private store in `server/domains/index.ts` L262-401. Extract into a class with injectable `now`/`rng`, keyed storage, and per-source shield layers.

**Existing data shape to preserve** (L267-281):
```typescript
interface ActiveBuff {
  playerId: string; lobbyId: string;
  buffType: BuffType | 'shield';
  value: number;            // damage_boost: multiplier, shield: remaining absorption HP
  expiresAt: number;
  timeoutHandle: NodeJS.Timeout;
}
const activeBuffs = new Map<string, ActiveBuff[]>(); // key: `${lobbyId}:${playerId}`
function getBuffKey(lobbyId: string, playerId: string) { return `${lobbyId}:${playerId}`; }
```

**Same-type refresh (D-07), keep for non-shield buffs only** (L292-301). Note it clears the old timer; copy that:
```typescript
const filtered = buffs.filter(b => {
  if (b.buffType !== buff.buffType) return true;
  clearTimeout(b.timeoutHandle);
  return false;
});
const handle = setTimeout(() => removeBuff(lobbyId, playerId, buff.buffType), buff.expiresAt - Date.now());
filtered.push({ ...buff, timeoutHandle: handle });
```

**What to REPLACE (D-08):** L286-291 keep-the-bigger rule, and `reduceShield` L335-345 (single shield) / `removeBuff(..., 'shield')` L343 (removes every shield, Pitfall 2). New: `Map<source, {value, expiresAt, timer}>` per player; `absorb(damage)` sorts live layers by `expiresAt` ascending and drains in order; `removeShield(source)` removes one layer.

**Expiry double-guard (keep):** every read checks `b.expiresAt > Date.now()` (L323, L331, L339) in addition to the `setTimeout`. With the fake clock both are faked, so either works; keep both.

**Debuff store (boss, lobby-scoped)** L371-401: copy `addDebuff` (refresh-by-type, own timer) and `cleanupDebuffs` into the class. Read API to add: `getAttackSlowPercent(lobbyId)`, `getCritChance(lobbyId, playerId)`, `getCooldownReductionPercent(lobbyId, playerId)`, `getDamageMultiplier`, `getShieldTotal`, `snapshot(lobbyId)`, `cleanupLobby(lobbyId)` (merge `cleanupBuffs` L347-354 + `cleanupDebuffs`).

**Source for shields:** `ability:effect_applied` payload `abilityId` (verify the field exists on `AbilityEffectAppliedPayload`, `shared/abilityTypes.ts` ~L364-375) and the literal `'item:shield'` from the `item:effect_applied` branch (index.ts L552-561).

**Dodge/crit roll style** (RESEARCH Pattern 3): `pct > 0 && this.rng() * 100 < pct`, rng injected, default `Math.random` (D-17).

---

### `server/domains/index.ts` (wiring: `createDamageInterceptor`, `wireCombatEffects`)

**Analog:** itself.

**Interceptor to extract** (L121-145), current inline closure, order is shield only. New order is dodge roll, then shield layers, then `applyFn`:
```typescript
damageInterceptor: (lobbyId, playerId, damage, applyFn) => {
  const remainingDamage = reduceShield(lobbyId, playerId, damage);
  if (remainingDamage <= 0) {
    eventBus.emit('combat:shield_absorbed', { lobbyId, playerId, absorbed: damage, shieldRemaining: getShieldAbsorption(lobbyId, playerId) });
    return;
  }
  if (remainingDamage < damage) {
    eventBus.emit('combat:shield_absorbed', { lobbyId, playerId, absorbed: damage - remainingDamage, shieldRemaining: getShieldAbsorption(lobbyId, playerId) });
  }
  applyFn(lobbyId, playerId, remainingDamage);
},
```
Export `createDamageInterceptor({ effectStore, eventBus, rng })` from `EffectStore.ts` (or a sibling file) so production and the sim share it. Dodge branch emits `combat:player_dodged { lobbyId, playerId }` and returns without calling `applyFn` and without touching shield.

**`wireCombatEffects` split:** `WireDomainsContext` is at L452-461; `wireDomains` registers hooks #7 (item effects, L538-563), #8 damage-boost bonus (L565-587), #9 ability effects (L589-664). Split #7-#9 (and `onLobbyDestroyedItems`'s `cleanupBuffs`/`cleanupDebuffs`, L495-501) into `export function wireCombatEffects(ctx: { eventBus; combatManager; effectStore; abilityManager? }): { dispose(): void }` which `wireDomains` calls. Keep the named-const + `bus.off` dispose style (L466-468, L666-683).

**Hook #8 pattern to keep** (re-entrancy guard + `combo:` skip, L569-587):
```typescript
let applyingBuffBonus = false;
const onBossDamagedBuff = (payload: DomainEventMap['combat:boss_damaged']) => {
  if (applyingBuffBonus) return;
  if (payload.playerId.startsWith('combo:')) return;
  const multiplier = getDamageMultiplier(payload.lobbyId, payload.playerId);
  if (multiplier > 1.0) {
    const bonusDamage = Math.floor(payload.damage * (multiplier - 1.0));
    if (bonusDamage > 0) {
      applyingBuffBonus = true;
      try { ctx.combatManager.applyAbilityDamageToBoss(payload.lobbyId, payload.playerId, bonusDamage); }
      finally { applyingBuffBonus = false; }
    }
  }
};
```
Bonus call stays WITHOUT `canCrit` (Pitfall 1). Hook #9 damage branch (L591-594) passes `{ canCrit: true }`.

**Buff branch** (L601-624): replace the "TODO: consumer" comment block (L605-608) with real consumers; `power` conversions: `damage_boost` uses `1 + value/100` (L613); crit/dodge/cooldown store raw percent. Emit new `combat:effect_applied` after `addBuff`/`addDebuff` (L646-652) and on expiry.

**Construction wiring:** build `effectStore` before `combatManager` (L60-146). Pass `getCritChance`, `getAttackSlowPercent` into `CombatManager` and `getCooldownReductionPercent` into `AbilityManager` (constructed L209-222) as closures, the same style as `classMasteryManager`/`progressionManager` deps at L105-120.

---

### `server/domains/CombatManager.ts` (service)

**Analog:** itself. Add optional deps (all optional; existing tests build `new CombatManager({ eventBus, getPlayerTeam, getPlayerClass })`, `CombatManager.test.ts` L12-33).

**Deps interface to extend** (L38-55):
```typescript
export interface CombatManagerDeps {
  eventBus: ScopedEventBus;
  getPlayerTeam?: ...; getPlayerClass?: ...; classMasteryManager?: {...}; progressionManager?: {...};
  damageInterceptor?: (lobbyId, playerId, damage, applyFn) => void;
  // add: rng?: () => number; getCritChance?(lobbyId, playerId): number; getAttackSlowPercent?(lobbyId): number;
}
```
**Constructor default pattern** (L206-213): `this.damageInterceptor = deps.damageInterceptor ?? ((l,p,d,fn) => fn(l,p,d));` Mirror: `this.rng = deps.rng ?? Math.random`.

**Crit in basic attack** (L583-599). Insert after L587 `const damage = ...`; emit `isCrit` in the L594 emit; threat (L605) should use the dealt damage:
```typescript
const damage = Math.floor(baseDamage * combatState.battleModifier);
boss.hp = Math.max(0, boss.hp - damage);
this.eventBus.emit('combat:boss_damaged', { lobbyId, playerId, damage, bossHealth: boss.hp });
```
**Ability damage** (L1852-1863) signature becomes `(lobbyId, playerId, damage, opts?: { canCrit?: boolean })`. This method has no defeat check (Pitfall 4): copy the `boss_defeated` handling from `applyBasicDamageToBoss` (read L615+ before editing; not excerpted here).

**Slow in `scheduleNextAttack`** (L1306-1308, replace `Math.random()` with `this.rng()` and multiply):
```typescript
const variance = (Math.random() * 2 - 1) * this.BOSS_ATTACK_VARIANCE; // Range: -0.3 to +0.3
const interval = Math.floor(baseInterval * (1 + variance));
```
Intervals constants live at ~L169-177 (5000/3000/2000, variance 0.3 at L171). Telegraph durations untouched (D-06).

**rng sites in the live fight path** (replace `Math.random` with `this.rng()`): L856, L864, L896, L967 (minion/respawn), L1307 (variance). L1112, L1131, L1156, L1160, L1170 belong to dead code (Pitfall 6); leave them.

**HP formula** (L451): `Math.floor(this.BASE_HP_PER_PLAYER * activePlayerCount * ticketMultiplier * levelMultiplier)`. Multiply by `behavior.hpMultiplier ?? 1` here (A3).

**Damage interceptor use** (L1323-1326): unchanged. `applyDamageToPlayer` is the single choke point for boss attacks, minion hits and client-reported hits.

---

### `server/domains/AbilityManager.ts` (service)

**Analog:** itself. Current order (L115-137): apply effect (sync emit, hook #9 adds the buff), then `startCooldown(... abilityDef.cooldownMs)`, then emit `ability:cooldown_started` with a second `Date.now()`.

```typescript
// 6. Apply ability effect
this.applyAbilityEffect(lobbyId, playerId, playerClass, abilityDef);
// 7. Start cooldown
this.startCooldown(lobbyId, playerId, abilityId, abilityDef.cooldownMs);
...
this.eventBus.emit('ability:cooldown_started', {
  lobbyId, playerId, abilityId,
  durationMs: abilityDef.cooldownMs,
  expiresAt: Date.now() + abilityDef.cooldownMs,
});
```
Change: before step 6, `const pct = this.deps.getCooldownReductionPercent?.(lobbyId, playerId) ?? 0; const effectiveMs = Math.round(abilityDef.cooldownMs * (1 - pct/100));` then pass `effectiveMs` to `startCooldown` and the emit, and reuse one `expiresAt` (Pitfall 3, Open Question 1). Add the dep to `AbilityManagerDeps` (L27-34) as optional, matching its style.

Client side needs no change if `useAbilities` handles `durationMs`/`expiresAt` (handler registered at `client/src/lib/stores/useAbilities.tsx` L158; verify `AbilityButton` progress uses the store cooldown not `CLASS_ABILITY_CONFIGS.cooldownMs`, A5).

---

### `server/domains/boss-ai/{BossAI,PatternSequencer,ThreatEvaluator}.ts` (optional rng)

**Analog:** `CombatManagerDeps` optional-dep pattern. `BossAI` constructor (L41-45) takes `(bossType)`; add `rng: () => number = Math.random` as an optional second parameter, and thread it to `PatternSequencer`/`ThreatEvaluator` where they are constructed.

Sites: `BossAI.ts` L120, L128, L132, L142; `PatternSequencer.ts` L52 (`Math.random() * totalWeight`); `ThreatEvaluator.ts` L128, L132, L142.

**Fix for shuffle bias** (`BossAI.ts` L142), replace with rng Fisher-Yates:
```typescript
const shuffled = [...alivePlayers].sort(() => Math.random() - 0.5);
```
Also `BossStateMachine` uses `Date.now()` (Pitfall 5); with `@sinonjs/fake-timers` faking `Date` this needs no code change.

Tests: extend `BossAI.test.ts` / `PatternSequencer.test.ts` with a seeded-rng case (existing tests already use fake timers).

---

### `server/domains/boss-ai/types.ts` + `boss-definitions/*.ts` (`hpMultiplier`)

**Analog:** `BossBehavior` (types.ts L95-102):
```typescript
export interface BossBehavior {
  bossType: BossType; name: string; sprite: string; description: string;
  patterns: AttackPattern[];
  phaseTransitionMessages: Record<BossPhaseNumber, string>;
}
```
Add `hpMultiplier?: number` (default 1). Per-boss definition files: `bugHydra.ts`, `deadlineDragon.ts`, `scopeCreepBeast.ts`, `sprintDemon.ts`, `techDebtGolem.ts` (note camelCase names). Damage is per-pattern `baseDamage` (e.g. `bugHydra.ts` L9-22); tuning edits only numbers, not patterns (D-21).

---

### `server/events/eventTypes.ts` and `server/events/ClientEventEmitter.ts` (bridge)

**Internal payload** (`eventTypes.ts` L165-170): add `isCrit?: boolean` to `CombatBossDamagedPayload`; add `CombatPlayerDodgedPayload { lobbyId; playerId }` and entries in `DomainEventMap` (L444-456 region), plus `combat:effect_applied` / `combat:effect_expired` payloads.

**Bridge pattern** (`ClientEventEmitter.ts` L172-178 and L233-239):
```typescript
this.eventBus.on('combat:boss_damaged', (payload) => {
  this.emitToLobby(payload.lobbyId, 'combat:boss_damaged', {
    playerId: payload.playerId, damage: payload.damage, newHp: payload.bossHealth,
    // add: isCrit: payload.isCrit
  });
});
this.eventBus.on('combat:shield_absorbed', (payload) => {
  this.emitToLobby(payload.lobbyId, 'combat:shield_absorbed', {
    playerId: payload.playerId, absorbed: payload.absorbed, shieldRemaining: payload.shieldRemaining,
  });
});
```
Copy the second shape for `combat:player_dodged` and the effect events. **Parity guard** (`_BRIDGE_COVERAGE`, L611-660): add `'combat:player_dodged': true,` (and effect events) next to `'combat:shield_absorbed': true,` at L627; tsc (`npm run check`) fails if missed.

---

### `shared/gameEvents.ts` (wire contract)

**Analog** (L457, L471):
```typescript
'combat:boss_damaged': (data: Sequenced<{ playerId: string; damage: number; newHp: number }>) => void;
'combat:shield_absorbed': (data: Sequenced<{ playerId: string; absorbed: number; shieldRemaining: number }>) => void;
```
Add `isCrit?: boolean` to the first. Add `'combat:player_dodged': (data: Sequenced<{ playerId: string }>) => void;` and `'combat:effect_applied'` / `'combat:effect_expired'` (+ a snapshot shape) beside it. Check `shared/gameEvents.test.ts` and `shared/clientEventSchemas.contract.test.ts` for schema parity tests that need new entries (server-to-client only, no Zod client schema needed per RESEARCH ASVS V5).

---

### `shared/abilityTypes.ts` (powers, docs, `describeAbility`)

**Analog:** itself. Edit `power` values: Shadow Step L233 `power: 0` to 50; Time Warp L281 `power: 0` to 30; Aura of Dread L133 `power: 0` to 40. Keep the trailing-comment style:
```typescript
power: 40,                   // +40% crit chance
buffType: 'crit_boost',
durationMs: 10000,           // 10 second active buff duration
```
Document on `AbilityDefinition.power` (L51): `attack_slow` power = percent added to boss attack interval; `dodge`/`crit_boost` = percent chance; `cooldown_reduction` = percent shorter.

**`describeAbility(def: AbilityDefinition): string`:** new pure function in this file, switch on `effectType`/`buffType`/`debuffType`, building text from `power` and `durationMs / 1000`. Target copy: "Shadow Step: 50% chance to dodge each hit for 10s", "Holy Shield: absorbs 40 damage for 15s, stacks with other shields" (shield duration is the 15s default from index.ts L559/L637; if not in the definition, add `durationMs: 15000` to the shield definitions, or read the constant from one shared const).

**Duplicate registry:** `shared/classMasteryTypes.ts` has a second `description` set (L82-102 etc., consumed by `AbilityButton.tsx` L101 `title={`${ability.name}: ${ability.description}`}`). Add a test that all 20 ability descriptions equal `describeAbility(...)`, or derive one from the other (Open Question 6).

**Test pattern** (`shared/abilityTypes.test.ts` L12-50): iterate `Object.values(CLASS_ABILITY_CONFIGS)` and `[classDef.ability_1, classDef.ability_2]`. Copy that loop for the all-20 description test and a retune test (clone def, change `power`, expect text change).

---

### `server/websocket.ts` (snapshot on join/reconnect, D-14)

**Analog:** `lobby_sync` emit (L419-425), followed by the `sendFullState` call:
```typescript
socket.emit('lobby_sync', { lobby: wireLobby, yourPlayer: player, reconnectToken, pendingActions: {}, stateChanges: {} });
const emitter = getClientEventEmitter();
emitter.sendFullState(lobby.id, lobby, socket.id);
```
Add a one-socket `combat:effects_snapshot` emit (or optional field) after this, from `effectStore.snapshot(lobby.id)` using `remainingMs` (Pitfall 9). Look at `sendFullState` in `ClientEventEmitter.ts` for the per-socket (not lobby-wide) emit helper; use it. The reconnect path goes through `handleReconnectWithToken` (rewrites `lobbySync`); attach there as well. Snapshot is scoped to the requesting socket's lobby only.

---

### `server/sim/*` (new): `rng.ts`, `parties.ts`, `simPlayer.ts`, `runFight.ts`, `report.ts`, `cli.ts`, `fight.test.ts`

**No close in-repo analog for a headless fight driver.** Use RESEARCH sections "Seeded rng" and "Fake-clock fight loop".

**Closest partial analogs:**

1. **Stack construction without singletons** (`runFight.ts`): do NOT import `server/domains/index.ts` (instantiates storage/singletons). Build from classes like the module does at L60-260 and the unit tests do (`CombatManager.test.ts` L12-33):
```typescript
const eventBus = new ScopedEventBus();
const combatManager = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass, damageInterceptor, rng, getCritChance, getAttackSlowPercent });
```
   `AbilityManager` deps shape: `{ eventBus, combatManager: { getCombatState, canUseClassAbility }, getPlayerClass }` (index.ts L209-222). `canUseClassAbility` can be `() => true` for the sim or mastery-seeded.

2. **Driving a fight via events** (RESEARCH L288): the first `estimation:vote_cast` `{lobbyId, playerId, vote}` starts the boss loops (`handleVoteCast`, CombatManager L322-360). `initializeCombat(lobbyId, players, 0, bossSprite)` (L422) seeds combat. Fighting-player setup from `AbilityEffectHandler.test.ts` L27-40:
```typescript
combatManager.initializeCombat(LOBBY, [{ id: playerId, team: 'developers' as TeamType }], 0);
const state = combatManager.getCombatState(LOBBY);
const ps = state.players.get(playerId); ps.combatState = 'fighting';
```
3. **Wipe predicate:** reimplement `gameState.checkGameOver` (every combat player `isDowned || combatState === 'ghost'`); cite it in a code comment (Pitfall 8).

4. **CLI style** (`cli.ts`): `package.json` L24 `"profile": "tsx tests/profiling/run-profile.ts"` for script wiring; `scripts/ci/check-app-name.mjs` for exit-code discipline (non-zero on failure). Add `"sim": "tsx server/sim/cli.ts"`; set `LOG_LEVEL=silent` inside the CLI. Add `--quick`.

5. **Clock install/teardown:** `@sinonjs/fake-timers` `install({ now: 0, toFake: ['setTimeout','clearTimeout','setInterval','clearInterval','Date'] })` BEFORE constructing managers; in `finally` call `combatManager.cleanupLobby`, `effectStore.cleanupLobby`, `clock.uninstall()` (Pitfall 10).

6. **Determinism guard test** (`fight.test.ts`): `vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('unseeded Math.random in fight path') })` during a run; twice-same-seed deep-equal; band test with N seeds (suggest 30) over 2/5/8 x 5 bosses x parties. Use `vitest` globals style from `CombatManager.test.ts` (`describe/it/expect/vi`).

7. **Install gate:** `@sinonjs/fake-timers` as devDependency must be behind a `checkpoint:human-verify` (RESEARCH A1).

---

### `client/src/components/game/FloatingDamage.tsx` (component)

**Analog:** itself, the `blocked` variant (L1-63). Extend the union and the three ternaries:
```typescript
const BLOCKED_COLOR = '#5DADE2';
type?: 'damage' | 'heal' | 'blocked';   // add 'crit' | 'dodge'
...
const color = type === 'heal' ? HEAL_COLOR : type === 'blocked' ? BLOCKED_COLOR : DAMAGE_COLOR;
const label = type === 'heal' ? `+${amount}` : type === 'blocked' ? `BLOCKED ${amount}` : `-${amount}`;
fontSize: type === 'blocked' ? '0.75rem' : '1.4rem',
```
Add `CRIT_COLOR` (gold/amber), `DODGE_COLOR` (white/silver); crit label `CRIT! -${amount}`, larger font; dodge label `DODGE` with no number (so `amount` can be 0/ignored). Restructure the ternary chains into a lookup table keyed by type to avoid a 5-way nested ternary.

Related widening (RESEARCH L294): `PendingDamageEvent.type` in `useGameState.tsx` L40 (`'damage' | 'heal'`) and `FloatingDamageManager.tsx`'s local `ActiveDamage.type` must accept `'crit'`. Tests: copy the style of `FloatingDamageManager.test.tsx`.

---

### `client/src/lib/stores/useGameState.tsx` (store)

**Analog:** `shieldBlocks` slice. Event type (L43-47), state field (L75-76), action signature (L108), implementation (L216-217):
```typescript
export interface ShieldBlockEvent { id: string; amount: number; }
shieldBlocks: Record<string, ShieldBlockEvent>;
showShieldBlock: (playerId: string, evt: ShieldBlockEvent) => void;
showShieldBlock: (playerId, evt) =>
  set((s) => ({ shieldBlocks: { ...s.shieldBlocks, [playerId]: evt } })),
```
Add `dodges: Record<string, { id: string }>` + `showDodge`, and `activeEffects: Record<playerId | 'boss', ActiveEffectState[]>` with `applyEffect`/`expireEffect`/`hydrateEffects(snapshot)`. Effect entries store `startedAt`/`durationMs` computed from `remainingMs` at receipt (avoids clock skew). Initial values in the `create` initializer next to `shieldBlocks: {}`; test reset like `useGameState.setState({ shieldBlocks: {}, pendingDamageEvents: [] })` (eventHandlers.test.ts L296).

---

### `client/src/lib/socket/eventHandlers.ts` (handlers)

**Analog (dodge popup)** L497-503:
```typescript
registerSyncedHandler(socket, 'combat:shield_absorbed', (data) => {
  if (data.absorbed <= 0) return;
  useGameState.getState().showShieldBlock(data.playerId, {
    id: `shield-${data.playerId}-${data.seq ?? Date.now()}`,
    amount: data.absorbed,
  });
});
```
Copy for `combat:player_dodged` -> `showDodge(playerId, { id: `dodge-${playerId}-${data.seq ?? Date.now()}` })`. Same for `combat:effect_applied/expired` and the snapshot event.

**Crit handler** (extend existing `combat:boss_damaged`, L360-372): after the HP mirror, `if (data.isCrit) addPendingDamage({... type: 'crit' })` or a dedicated `bossCrit` store slice, whichever matches the boss popup anchor chosen in `BossDisplay` (Open Question 5/A4). Existing mixed-handler template for `addPendingDamage` is `combat:player_healed` (~L505-520).

**Test pattern** (`eventHandlers.test.ts` L295-333): `makeMockSocket()` + `setupEventHandlers(socket)` + `handlers.get('combat:shield_absorbed')!({..., seq: 1, timestamp: 0})`, asserting store state. Copy for crit (viewer is not attacker), dodge, effect events, snapshot hydrate.

---

### `client/src/components/game/PlayerCharacter.tsx` (dodge popup, buff icon row)

**Analog:** itself, shield-block popup. State plumbing (L70-87):
```typescript
const shieldBlock = useGameState(s => (playerId ? s.shieldBlocks[playerId] : undefined));
const [activeShieldBlock, setActiveShieldBlock] = useState<typeof shieldBlock>(undefined);
const seenShieldBlockIdRef = useRef(shieldBlock?.id);
useEffect(() => {
  if (shieldBlock && shieldBlock.id !== seenShieldBlockIdRef.current) {
    seenShieldBlockIdRef.current = shieldBlock.id;
    setActiveShieldBlock(shieldBlock);
  }
}, [shieldBlock]);
const activeShieldBlockId = activeShieldBlock?.id;
const handleShieldBlockDone = useCallback(() => {
  setActiveShieldBlock(cur => (cur?.id === activeShieldBlockId ? undefined : cur));
}, [activeShieldBlockId]);
```
Render (L209-218):
```tsx
{activeShieldBlock && (
  <FloatingDamage key={activeShieldBlock.id} amount={activeShieldBlock.amount} type="blocked" centered
    startPosition={{ x: characterSize / 2, y: -56 }} duration={SHIELD_BLOCK_MS} onComplete={handleShieldBlockDone} />
)}
```
Duplicate for dodge with `type="dodge"`. Buff row: a new small component (e.g. `BuffIconRow.tsx`) rendered under the avatar, reading `activeEffects[playerId]` from the store; draining ring via CSS `conic-gradient`, same technique as `AbilityButton.tsx` L108-118 (cooldown overlay). Smooth-progress loop pattern: `AbilityButton.tsx` L31-64 (ref-based animation frame).

---

### `client/src/components/game/BossDisplay.tsx` (Slowed icon, crit popup anchor)

**Analog:** itself. Health bar is rendered at L374-378 and L433-434 (two variants; both need the icon):
```tsx
<div style={{ width: '300px' }} className="mx-auto" data-hint-target="boss-health">
  <HealthBar value={boss.currentHealth} max={boss.maxHealth} ... />
```
Place a small "Slowed" chip beside it, driven by `activeEffects['boss']` containing `attack_slow`, with remaining seconds from `startedAt/durationMs`. The crit "CRIT!" popup over the boss needs a pixel anchor; no existing code shows damage numbers over the boss (RESEARCH L295). This is the one UI unknown: anchor inside `BossDisplay`'s container with `position: relative` and `FloatingDamage` `centered`.

---

## Shared Patterns

### Optional-dependency injection with a safe default
**Source:** `server/domains/CombatManager.ts` L38-55 (interface), L206-213 (constructor default).
**Apply to:** every new manager dep (`rng`, `getCritChance`, `getAttackSlowPercent`, `getCooldownReductionPercent`, BossAI `rng`). All optional, default no-op/`Math.random`, so the existing partial-dep tests in `CombatManager.test.ts` / `AbilityManager.test.ts` keep passing.

### Named-const listeners with `dispose()`
**Source:** `server/domains/index.ts` L463-684.
**Apply to:** `wireCombatEffects`.
```typescript
const onItemEffectApplied = (payload: DomainEventMap['item:effect_applied']) => { ... };
bus.on('item:effect_applied', onItemEffectApplied);
return { dispose() { bus.off('item:effect_applied', onItemEffectApplied); ... } };
```

### Fine-grained event end to end
**Source:** `combat:shield_absorbed` across: `eventTypes.ts` (DomainEventMap) -> `ClientEventEmitter.ts` L233-239 + `_BRIDGE_COVERAGE` L627 -> `shared/gameEvents.ts` L471 -> `eventHandlers.ts` L497 -> `useGameState.tsx` `showShieldBlock` -> `PlayerCharacter.tsx` L70-87/L209. **Apply to:** `combat:player_dodged`, `combat:effect_applied/expired`, snapshot. Every hop is mandatory (tsc enforces the bridge hop).

### Server-authoritative gameplay randomness
**Source:** `.planning/PROJECT.md` decision plus RESEARCH Pitfall 5. Production default `Math.random`; never `crypto`. Only fight-path sites listed above get the injected rng; dead code at CombatManager L1111-1260 is left alone.

### Test setup
**Source:** `server/domains/CombatManager.test.ts` L1-33 (fresh `ScopedEventBus` per test, mocked `getPlayerTeam`/`getPlayerClass`), `vi.useFakeTimers()` for timer behavior (L499, L957, L1287). **Apply to:** `EffectStore.test.ts`, new CombatManager/AbilityManager cases (`-t crit`, `-t slow`).
Integration-through-singletons style (`import { eventBus, combatManager } from './index'`, `AbilityEffectHandler.test.ts` L19-40) remains valid for hook #9 tests but cannot be used by the simulator.

### Repo gates to run per plan
`npm run check` (tsc, includes `_BRIDGE_COVERAGE`), `npm run lint`, `npm run lint:names` (do not write the retired app name anywhere, including report text), `npm run lint:estimation`, `npm test`.

---

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `server/sim/simPlayer.ts` | service | timer-driven behavior model | No headless client/bot exists; design from RESEARCH Balance facts and document the attack rate in the report |
| `server/sim/runFight.ts` | harness | batch | No code builds the manager stack outside `server/domains/index.ts`; construct from classes per the partial analogs above |
| `server/sim/rng.ts` | utility | transform | No seeded RNG in repo; use RESEARCH `mulberry32` verbatim |

## Metadata

**Analog search scope:** `server/domains/`, `server/domains/boss-ai/`, `server/events/`, `server/websocket.ts`, `shared/`, `client/src/components/game/`, `client/src/lib/{socket,stores}/`, `scripts/`, `package.json`
**Files scanned/read (full or targeted):** about 25
**Pattern extraction date:** 2026-12-12
**Not read (planner must read before editing):** `CombatManager.ts` L615-700 (defeat handling to copy into the ability path), `ClientEventEmitter.sendFullState`, `useAbilities.tsx` cooldown handler body, `HealthBar` props, `tests/profiling/run-profile.ts`.
