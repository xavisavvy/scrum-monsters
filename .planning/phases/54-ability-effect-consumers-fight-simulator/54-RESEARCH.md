# Phase 54: Ability-Effect Consumers & Fight Simulator - Research

**Researched:** 2026-12-12
**Domain:** Server-authoritative combat effects (TypeScript, Socket.IO fine-grained events, Zustand client) and a deterministic headless fight simulator
**Confidence:** HIGH on code structure and integration points (all read in this session); MEDIUM on simulator balance outcomes (nothing has been run yet)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Effect numbers (starting values; the simulator may retune them, see D-20)**
- **D-01: Crit.** Players crit only while Eagle Eye is active, with a 40% chance per hit (its existing `power: 40`). A crit does **x2** damage. There is no base crit chance outside the buff.
- **D-02: Crit scope.** Basic attacks and damage abilities both roll, once per hit. The crit multiplies the base hit **before** `combat:boss_damaged` is emitted, so it compounds correctly with the damage-boost second hit (`wireDomains` hook #8).
- **D-03: Dodge.** Shadow Step gives a 50% chance per incoming hit. Change its `power` from 0 to 50, so the chance lives in the definition.
- **D-04: Dodge scope.** Every damage source rolls: boss attacks, ring attacks and spectator minion hits. They all already pass through the one `damageInterceptor` choke point. The dodge roll comes **before** shield absorption, so a dodged hit does not drain a shield.
- **D-05: Time Warp.** Cooldowns are 30% shorter. Change its `power` from 0 to 30. It applies only to cooldowns **started while the buff is active**; cooldowns already running are left alone. The effective duration is computed once and used for both the stored cooldown and the `ability:cooldown_started` emit, so the server and the `AbilityButton` countdown agree. No new "cooldown updated" event is needed.
- **D-06: Aura of Dread.** The boss's attack interval is 40% longer (5s becomes 7s; enraged 3s becomes 4.2s; phase-3 2s becomes 2.8s). Change its `power` from 0 to 40, and document in `AbilityDefinition` that `attack_slow` power means "percent added to the attack interval". Telegraph durations do not change.
- **D-07: The same effect cast twice refreshes; it does not stack.** This applies to two Auras, two Time Warps, Eagle Eye recast and so on, and matches how buffs already work. The second cast resets the timer and keeps the value. Shields are the only exception (D-08).

**Shield stacking**
- **D-08: Shields become layers.** Each shield source is its own layer with its own value and its own 15s timer. Holy Shield (40) plus Divine Intervention (30) absorb 70 in total. A hit drains the layer that **expires first**, then moves on to the next. This replaces the current keep-the-bigger rule from `435e365`.
- **D-09: One layer per source, and no global cap.** The three sources are Holy Shield, Divine Intervention and the Shield item, so the most a player can hold is 120. Recasting the same source refreshes that layer and adds no new one.
- **D-10: Shield UI stays as it is.** Keep the blue "BLOCKED N" popup and a single summed `shieldRemaining`. Layers are a server-side detail.

**How effects look in-game (everything below is visible to the whole lobby)**
- **D-11: Crit.** A FloatingDamage variant over the boss: a larger, gold/amber number with a "CRIT!" label. It is driven by a new `isCrit` flag on `combat:boss_damaged`, which needs the internal event type, the wire event and the client handler.
- **D-12: Dodge.** A "DODGE" popup over the dodging player's avatar. It mirrors the BLOCKED popup in a distinct white/silver color and shows no damage number. It comes from a new `combat:player_dodged` event. There is no sidestep animation.
- **D-13: Slowed boss.** A small "Slowed" status icon with its remaining time, next to the boss health bar, for as long as Aura of Dread lasts.
- **D-14: Buff icons.** A small row of icons under each avatar, one per active buff (Eagle Eye, Shadow Step, Time Warp, shield), each with a draining ring. Everyone sees them. The client needs buff applied/expired events, or an equivalent sync; there is none today. Players who reconnect or join late must see buffs that are already active.
- **D-15: Ability descriptions state the real effect, for every ability, not just the four changed ones.** For example "Shadow Step: 50% chance to dodge each hit for 10s" or "Holy Shield: absorbs 40 damage for 15s, stacks with other shields". Build the text from the definition's numbers so that retuning keeps it accurate. The current text is vague or wrong, e.g. "Holy Shield: Damage reduction".

**Fight simulator**
- **D-16: Engine.** It drives the **real** managers headless: CombatManager, AbilityManager, the effect store and BossAI, with a fake clock and a seeded RNG. Balance numbers therefore come from the shipping code. It is not a separate math model.
- **D-17: Injectable RNG.** Gameplay keeps using `Math.random` (PROJECT.md decision), but every new roll (crit, dodge) and the rolls the simulator depends on (attack-interval variance, boss targeting and patterns) go through an injectable random function. Production uses the default; tests and the simulator pass a seeded one.
- **D-18: Simulated players.** Each player basic-attacks at a fixed, human-like rate and fires each ability as soon as it is ready. Parties are seeded fixed mixes of the 10 classes: at least one balanced party and one random party per size (2, 5, 8), run against every existing boss (Bug Hydra, Deadline Dragon, Scope Creep Beast, Sprint Demon, Tech Debt Golem). The report states the behavior model.
- **D-19: Balance band.** Time to kill is 60-150s, and the team wipe rate is under 10%. It applies to every boss at 2, 5 and 8 players.
- **D-20: How it runs.** `npm run sim` prints the balance report on demand. A Vitest test checks two things and fails CI if either breaks: the same seed reproduces the same fight, and every boss at 2/5/8 stays inside the band.
- **D-21: Tuning scope.** If a boss falls outside the band, this phase may retune the new effect values **and** each boss's HP and damage constants. Attack patterns, intervals and mechanics stay as they are. Record a before/after balance report in the phase directory.

### Claude's Discretion
- The exact basic-attack rate and reaction model for simulated players, and the exact party mixes (balanced plus random per size), documented in the report.
- Whether the effect store is extracted into its own module (e.g. `server/domains/EffectStore.ts`, as the v6.1 research recommends) and the shape of the narrow read interfaces given to CombatManager and AbilityManager.
- Icon art and placement details for the buff row and the Slowed indicator, within the existing JRPG design tokens.
- The report format (table columns, and whether to also write a markdown or JSON artifact).

### Deferred Ideas (OUT OF SCOPE)
None. The discussion stayed within the phase scope. (Shrinking cooldowns that are already running under Time Warp was considered and rejected for now; it would need a new cooldown-updated event.) New bosses (Phase 59), the new class and items (Phase 60), and new effect types such as `taunt` or `vulnerable` are out of scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| ABIL-05 | Crit boost: sometimes crit, others see it | Crit consumer in `CombatManager.applyBasicDamageToBoss` / `applyAbilityDamageToBoss`; `isCrit` on `combat:boss_damaged` (internal `CombatBossDamagedPayload`, wire type, `ClientEventEmitter` bridge, client handler); guard against bonus-hit re-rolling (Pitfall 1) |
| ABIL-06 | Dodge: sometimes avoid a boss hit | Dodge roll in the `damageInterceptor` before shield absorption; new `combat:player_dodged` (internal + wire + `_BRIDGE_COVERAGE`) |
| ABIL-07 | Cooldown reduction, on-screen matches server | `AbilityManager.useAbility` compute-once effective cooldown; ordering trap with synchronous `ability:effect_applied` (Pitfall 3); client already trusts server `durationMs`/`expiresAt` |
| ABIL-08 | Aura of Dread visibly slows boss attacks | `CombatManager.scheduleNextAttack` reads `getAttackSlowPercent`; `power: 40`; boss-debuff wire event and Slowed icon |
| ABIL-09 | Divine Intervention never replaces stronger Holy Shield | Shield layers keyed by source in an extracted `EffectStore`; drain order by `expiresAt`; also fixes `removeBuff(..., 'shield')` removing every shield |
| BAL-02 | Seeded simulator, 2/5/8 players, every boss, balance report | `server/sim/` harness on real managers + `@sinonjs/fake-timers` + seeded RNG; `npm run sim`; Vitest determinism + band test |
</phase_requirements>

## Summary

The four "inert" effects are stored in a module-private store in `server/domains/index.ts` (`activeBuffs`, `activeDebuffs`) that `CombatManager` and `AbilityManager` cannot see. Only shield absorption reaches the combat code, through the `damageInterceptor` dependency closure. Every consumer therefore needs a read path into that store. The cleanest route, and a prerequisite for the simulator (because importing `domains/index.ts` instantiates global singletons, storage and `wireDomains`), is to extract the store into `server/domains/EffectStore.ts` as a class with injectable clock and rng, then give each manager a narrow read interface (`getCritChance`, `getCooldownReductionPercent`, `getAttackSlowPercent`). The `wireDomains` combat hooks (#8 damage-boost, #9 ability effects) also need to be reachable from the simulator without constructing session/estimation/item managers, so split them into an exported `wireCombatEffects(ctx)` that `wireDomains` calls.

The simulator is feasible against the shipping code: `CombatManager`, `AbilityManager` and `BossAI` construct from plain dependencies, all timing is `setTimeout`/`Date.now`, and `ScopedEventBus.emit` is a synchronous EventEmitter call. Determinism needs (a) a virtual clock, and (b) every `Math.random` in the fight path replaced by an injected rng. The fight-path random sites were enumerated (CombatManager minion/respawn/variance sites, BossAI target selection, PatternSequencer, ThreatEvaluator). `vitest` bundles `@sinonjs/fake-timers` internally but does not expose it, so an `npm run sim` CLI outside Vitest needs `@sinonjs/fake-timers` as a devDependency (flagged for human verification because slopcheck could not run).

Three facts change the plan relative to CONTEXT.md assumptions: (1) boss HP is authoritative in `CombatManager` (1000 x players x ticket x level); `bossFactory`'s sqrt number is overwritten by `initializeCombatForTicket`. HP is one global constant, so "each boss's HP" tuning needs a new per-boss multiplier on `BossBehavior`. (2) Players' incoming damage has two paths: server-driven `BossAI` attacks, and client-reported `boss_damage_player` (projectile collisions); both reach `applyDamageToPlayer`, so dodge covers both, but the simulator can only model the first. (3) Server attack rate is uncapped and client-reported damage values are ignored, so the simulator's "human-like attack rate" is a free parameter that effectively sets the time-to-kill band.

**Primary recommendation:** Extract `EffectStore` first (shield layers, rolls, snapshot), inject rng/clock into `CombatManager`/`BossAI`/`AbilityManager`, land the simulator harness and a baseline report before changing effect powers, then ship consumers, wire events and UI, then tune with the simulator and record before/after.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Crit roll and damage multiply | API / Backend (CombatManager) | Browser (popup only) | Server owns boss HP; client only renders `isCrit` |
| Dodge roll | API / Backend (damageInterceptor) | Browser (popup) | Must precede shield drain; server-authoritative |
| Cooldown reduction | API / Backend (AbilityManager) | Browser (countdown uses server `durationMs`/`expiresAt`) | Server validates cooldown; client display mirrors |
| Boss attack slow | API / Backend (CombatManager.scheduleNextAttack) | Browser (Slowed icon) | Timer lives server-side |
| Shield layering | API / Backend (EffectStore) | Browser (summed `shieldRemaining`) | Layers are server detail (D-10) |
| Buff/debuff visibility + late-join sync | API / Backend (events + snapshot) | Browser (Zustand store, icons) | Server is source of truth; snapshot on join/reconnect |
| Ability description text | Shared (`shared/abilityTypes.ts`) | Browser (renders) | Single generator from definition numbers |
| Fight simulator | Dev tooling (`server/sim/`) | Vitest CI | Drives real server managers headless; no network |

## Standard Stack

### Core (existing, no new runtime deps)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TypeScript / tsx | tsx `^4.23.15` | Run `npm run sim` | Already the repo's server runner (`dev` script) [VERIFIED: package.json] |
| Vitest | `^5.1.2` | Determinism + band tests; include glob already covers `server/**/*.test.ts` | Existing [VERIFIED: package.json, vitest.config.ts] |
| Node EventEmitter via `ScopedEventBus` | n/a | Synchronous `emit` ordering the design relies on | Existing [VERIFIED: server/events/EventBus.ts L55] |

### Supporting (new)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@sinonjs/fake-timers` | 15.5.0 (registry latest; Vitest pins 15.4.0 internally) | Virtual clock for `npm run sim` outside Vitest (fakes `setTimeout`, `setInterval`, `Date`) | CLI runner and, for one consistent mechanism, the sim test too [ASSUMED: slopcheck unavailable] |
| Hand-written `mulberry32` (about 8 lines) | n/a | Seeded rng | Do not add a seedrandom dependency |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `@sinonjs/fake-timers` devDep | Inject a `Clock {now, setTimeout, clearTimeout}` into every manager | No new dep, but touches ~10 `Date.now` and ~15 `setTimeout` sites in CombatManager plus BossStateMachine; much more invasive. Use only if the dep is rejected at the human-verify checkpoint |
| `vi.useFakeTimers()` only | Run the CLI through vitest | Works in tests, but `npm run sim` printing via a test runner is awkward; use `fake-timers` directly for both |

**Installation:**
```bash
npm install --save-dev @sinonjs/fake-timers
```

**Version verification:** `npm view @sinonjs/fake-timers version` returned `15.5.0`, repository `github.com/sinonjs/fake-timers` [VERIFIED: npm registry]. `node_modules/vitest/package.json` lists `@sinonjs/fake-timers: 15.4.0` as its own dev dependency [VERIFIED: local file], but it is not installed at top level (`node_modules/@sinonjs` absent).

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | slopcheck | Disposition |
|---------|----------|-----|-----------|-------------|-----------|-------------|
| @sinonjs/fake-timers | npm | long-lived (in Sinon org; Vitest depends on it) | very high | github.com/sinonjs/fake-timers | not run (the `pip install slopcheck` step was denied by the permission classifier) | [ASSUMED] - planner must gate install behind a `checkpoint:human-verify` |

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none
*slopcheck did not run; `postinstall` was not inspected. Treat as `[ASSUMED]`. The package name is corroborated by Vitest's own manifest, which is strong circumstantial evidence, but not a substitute for the checkpoint.*

## Architecture Patterns

### System Architecture Diagram

```
                      PRODUCTION                                   SIMULATOR (server/sim)
 socket attack_boss ─▶ gameState.attackBoss ─┐                  SimPlayer timers (virtual clock)
 socket use_ability ─▶ AbilityManager.useAbility                  │ basic attack / ability when ready
 socket boss_damage_player ─▶ gameState.bossDamagePlayer          ▼
                                   │                      same managers, same wireCombatEffects()
                                   ▼                              │
 CombatManager ◀── reads ── EffectStore (buffs, debuffs, shield layers, rolls via rng)
   │  applyBasicDamageToBoss / applyAbilityDamageToBoss(opts.canCrit)   ▲
   │    └ crit roll (rng) ─▶ emit combat:boss_damaged {damage, isCrit}  │ writes via
   │  scheduleNextAttack ── × (1 + slow%) ── interval ── setTimeout     │
   │  applyDamageToPlayer ─▶ damageInterceptor:                         │
   │      dodge roll ─▶ (hit) combat:player_dodged, STOP                │
   │      else shield layers drain (earliest expiry first) ─▶ shield_absorbed, remainder ─▶ applyFn
   ▼                                                                    │
 eventBus ('combat:*', 'ability:*') ──▶ wireCombatEffects (hooks #8 bonus hit, #9 effect_applied → EffectStore)
   │                                                                    │
   ├─▶ ClientEventEmitter ─▶ socket.io ─▶ client handlers ─▶ Zustand ─▶ popups / buff row / Slowed icon
   └─▶ (sim) report collector: boss_defeated, wipe, TTK, damage taken
 join / reconnect ─▶ EffectStore.snapshot(lobbyId) ─▶ one-socket snapshot event
```

### Recommended Project Structure
```
server/domains/
├── EffectStore.ts            # class: buffs, debuffs, shield layers, snapshot, rolls; EffectStore.test.ts
├── CombatManager.ts          # + rng dep, getCritChance, getAttackSlowPercent
├── AbilityManager.ts         # + getCooldownReductionPercent, effective cooldown
├── boss-ai/BossAI.ts         # + optional rng param
└── index.ts                  # builds EffectStore; wireCombatEffects(ctx) exported; wireDomains calls it
server/sim/
├── rng.ts                    # mulberry32(seed) -> () => number
├── parties.ts                # fixed seeded party mixes per size
├── simPlayer.ts              # behaviour model (documented in report)
├── runFight.ts               # one fight: build stack, install clock, run, collect result
├── report.ts                 # aggregate + format (table, json)
├── cli.ts                    # `npm run sim`
└── fight.test.ts             # determinism + band + no-Math.random guard
shared/abilityTypes.ts        # + describeAbility(def), power unit docs
shared/gameEvents.ts          # + isCrit, combat:player_dodged, combat:effect_applied/expired, snapshot
```

### Pattern 1: Narrow read interfaces (generalise the `damageInterceptor` injection)
**What:** `CombatManagerDeps` gains optional `rng?: () => number`, `getCritChance?(lobbyId, playerId): number` (percent), `getAttackSlowPercent?(lobbyId): number`. `AbilityManagerDeps` gains `getCooldownReductionPercent?(lobbyId, playerId): number`. All optional so the many existing tests that construct managers with partial deps keep passing (default 0 / `Math.random`). [VERIFIED: existing `CombatManager.test.ts` constructs `new CombatManager({ eventBus, getPlayerTeam, getPlayerClass })`]
**When to use:** every consumer.

### Pattern 2: Shield layers keyed by source
`ActiveBuff` has no source today. Add a `source` (the `abilityId` from `ability:effect_applied`, or `'item:shield'` from `item:effect_applied`). Layer map per player: `Map<source, {value, expiresAt, timer}>`. `absorb(damage)` sorts live layers by `expiresAt` ascending and drains in order; `removeShield(source)` removes one layer (the current `removeBuff(..., 'shield')` removes every shield buff and must not be reused). Recast of the same source replaces that layer (D-09).

### Pattern 3: Crit through the existing event ordering
```typescript
// CombatManager (sketch). Source for ordering: wireDomains hook #8 in server/domains/index.ts
private rollCrit(lobbyId: string, playerId: string): boolean {
  const pct = this.getCritChance?.(lobbyId, playerId) ?? 0;
  return pct > 0 && this.rng() * 100 < pct;
}
// in applyBasicDamageToBoss, after `const damage = Math.floor(baseDamage * battleModifier)`:
const isCrit = this.rollCrit(lobbyId, playerId);
const dealt = isCrit ? damage * CRIT_MULTIPLIER : damage;   // x2, a named constant
// emit combat:boss_damaged { damage: dealt, isCrit, ... } -> hook #8 bonus is computed from dealt
```
`applyAbilityDamageToBoss(lobbyId, playerId, damage, opts?: { canCrit?: boolean })`: hook #9 passes `canCrit: true`; hook #8 (bonus hit) and `combo:` ids pass false/omit.

### Pattern 4: Dodge in the interceptor
Extract the interceptor from the inline closure into an exported factory next to `EffectStore` (`createDamageInterceptor({effectStore, eventBus, rng})`) so production and the simulator share one implementation. Order: dodge roll, then shield layers, then `applyFn`.

### Anti-Patterns to Avoid
- **Importing `server/domains/index.ts` from the simulator.** It instantiates global singletons, storage and `wireDomains`; the buff store is module-private. Build the stack from classes.
- **Recomputing the cooldown in two places.** Compute once, reuse for storage and emit (D-05).
- **Using wall-clock or `Math.random` anywhere in the fight path.** Guard with a test (see Validation).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Virtual time for timers + `Date.now` | Custom event loop | `@sinonjs/fake-timers` (`install`, `tick`) | Orders nested timers correctly; the same engine Vitest uses |
| Seeded PRNG | `Math.sin` hacks | `mulberry32` (8 lines, well-known) | Deterministic, platform-independent integer math |
| Shield/buff expiry bookkeeping | Per-hook ad hoc maps | One `EffectStore` | Today expiry uses both `setTimeout` and an `expiresAt` check in four places |
| Ability text | Hand-typed strings per ability | `describeAbility(def)` generated from numbers | Retuning stays truthful (D-15) |
| Event bridge parity | New ad hoc emit | `_BRIDGE_COVERAGE` entry + `emitToLobby` | Compile-time guard in `ClientEventEmitter.ts` fails tsc if missed |

## Runtime State Inventory

Not a rename/refactor/migration phase. Omitted.

## Common Pitfalls

### Pitfall 1: Crit re-rolls on the damage-boost bonus hit
**What goes wrong:** Hook #8 calls `applyAbilityDamageToBoss` for the bonus hit, which emits another `combat:boss_damaged`. If that method rolls crit, a boosted crit can double-crit and `isCrit` on the bonus event confuses the client.
**How to avoid:** `canCrit` option (Pattern 3). The bonus is computed from the already-crit-multiplied `payload.damage`, so it compounds as D-02 requires. Existing `applyingBuffBonus` re-entrancy guard stays.
**Warning signs:** two "CRIT!" popups per hit; bonus damage differing from `floor(damage*(mult-1))`.

### Pitfall 2: `removeBuff('shield')` and "same type replaces" wipe sibling layers
**What goes wrong:** `addBuff` filters out any existing buff of the same `buffType`, and `removeBuff` removes by type. With two shields as separate entries, expiry of one removes both.
**How to avoid:** key shields by source and give them their own add/remove API; keep per-type replace logic for non-shield buffs only (D-07).

### Pitfall 3: Time Warp discounts its own cooldown (ordering)
**What goes wrong:** `AbilityManager.useAbility` calls `applyAbilityEffect` (synchronous `emit`, so hook #9 adds the buff immediately) before `startCooldown`. Reading the reduction at `startCooldown` time makes Time Warp's own 35s cooldown 24.5s, a self-bootstrapping loop; also, a party cast applies to the caster.
**How to avoid:** Read `getCooldownReductionPercent` before `applyAbilityEffect` (step 5.5), compute `effectiveMs` once, and pass it to `startCooldown` and the emit. This matches D-05 "cooldowns started while the buff is active" for every cast other than the buff's own. Flag for confirmation (Open Question 1). Also fix the emit's second `Date.now()` by using the stored `expiresAt`.

### Pitfall 4: Ability kills do not end the boss
**What goes wrong:** `applyAbilityDamageToBoss` never emits `combat:boss_defeated` or handles `hp <= 0` (only `applyBasicDamageToBoss` and `applyTeamAttack` do). A fight where the final damage comes from an ability stays "alive" until someone basic-attacks. A simulator that models ability-heavy parties would record a boss at 0 HP as still fighting (and skew TTK) unless it also basic-attacks.
**How to avoid:** Either add the defeat check to `applyAbilityDamageToBoss` (small, safe, and arguably a bug fix; recommended and tested), or define the simulator's win condition as `boss.hp <= 0`. Do not paper over it silently; note it in the plan.

### Pitfall 5: Determinism leaks
**What goes wrong:** same seed, different fight. Known leaks: `sort(() => Math.random() - 0.5)` in `BossAI.selectTargets` 'multi' mode; `Math.random` in `PatternSequencer`, `ThreatEvaluator`, `BossAI`; `Date.now()` in `BossStateMachine` and `boss-${lobbyId}-${Date.now()}`; pino logging cost; Map iteration order (deterministic in V8, fine).
**How to avoid:** Replace the shuffle with a rng-driven Fisher-Yates (a tiny production distribution change, since the comparator shuffle is biased; note it). Install the fake clock before constructing managers. In the test, `vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('unseeded Math.random in fight path') })` while a fight runs; any leak fails loudly. Set `LOG_LEVEL=silent` for the CLI.

### Pitfall 6: Dead random code in CombatManager
`selectAttackType`, `isAoEAttack`, `selectThreatTarget`, `performAoEAttack` (CombatManager ~L1111-1260) are not reachable from `performBossAttack` (which uses `BossAI.selectNextAction`) [VERIFIED: grep shows only `performAoEAttack` definition, no callers other than tests]. Their `Math.random` calls do not affect fights. Do not spend effort injecting rng there; either leave or delete in a separate cleanup. Note CONTEXT's "ring attacks" correspond to the client-reported `boss_damage_player` path plus `gameState` ring attack emit, not these methods.

### Pitfall 7: Two player-damage paths; simulator covers one
Real fights deal player damage through (a) server `BossAI` attacks and (b) client-reported `boss_damage_player` projectile hits (`gameState.bossDamagePlayer` → `combatManager.applyDamageToPlayer`). Both hit the interceptor, so dodge works for both. The simulator cannot model (b); the report must say so (it understates incoming damage). Spectator minion hits (`performMinionAction`) also use `applyDamageToPlayer`; the sim excludes spectators, so cover minions with a unit test.

### Pitfall 8: Wipe definition lives outside CombatManager
Game over is decided in `gameState.checkGameOver`: every combat player `isDowned || combatState === 'ghost'`. The simulator must reimplement exactly this predicate (cite it in the code). Downed players are revivable for 10s by healers, so an immediate-wipe predicate matches production but makes revival modelling optional.

### Pitfall 9: Reconnect has no buff sync
`SessionManager.attemptPlayerReconnect` returns `LobbySync { lobby, yourPlayer, reconnectToken, ... }` with no combat effects; `handleReconnectWithToken` rewrites `lobbySync` before sending. Join path is in `websocket.ts` (~L389-422). Cooldowns are not synced either (pre-existing; client clears them on lobby change), out of scope but worth one line in the plan notes.
**How to avoid:** `EffectStore.snapshot(lobbyId)` returning `{ playerId | 'boss', effectType, value, remainingMs, durationMs }[]`, attached in both paths (optional field on `LobbySync`, or a one-socket snapshot event). Use `remainingMs`, not absolute `expiresAt`, to avoid client/server clock skew.

### Pitfall 10: Timer leaks across fights in the sim
`EffectStore` timers, down timers and boss attack timers survive a finished fight. Between runs call `combatManager.cleanupLobby`, `effectStore.cleanupLobby`, and `clock.uninstall()` (or `clock.reset()`), else timers from run N fire in run N+1.

## Code Examples

### Seeded rng
```typescript
// server/sim/rng.ts  (mulberry32; standard public-domain PRNG)
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

### Slow in `scheduleNextAttack` (existing L1278-1313)
```typescript
const slowPct = this.getAttackSlowPercent?.(lobbyId) ?? 0;   // power = percent added to interval
const variance = (this.rng() * 2 - 1) * this.BOSS_ATTACK_VARIANCE;
const interval = Math.floor(baseInterval * (1 + slowPct / 100) * (1 + variance));
```
Note the slow is sampled when the next attack is scheduled, so a cast mid-wait takes effect from the following attack (up to one interval later). The first attack after battle start uses `BOSS_INITIAL_ATTACK_DELAY_MS` (3000) in `startBossAttackLoop` and is unslowed; acceptable, document it.

### Fake-clock fight loop (sketch)
```typescript
import FakeTimers from '@sinonjs/fake-timers';
const clock = FakeTimers.install({ now: 0, toFake: ['setTimeout','clearTimeout','setInterval','clearInterval','Date'] });
try {
  // build ScopedEventBus, EffectStore({rng}), CombatManager({rng,...}), AbilityManager(...), wireCombatEffects(...)
  // combat.initializeCombat(lobbyId, players, 0, bossSprite); emit estimation:vote_cast per player at t=0
  while (!done && clock.now < MAX_VIRTUAL_MS) clock.tick(100);   // outcome: win | wipe | timeout
} finally { clock.uninstall(); }
```
`handleVoteCast` starts the boss attack loop and modifier loop on the first vote [VERIFIED: CombatManager L322-360], so the simulator emits `estimation:vote_cast` for each player (payload `{lobbyId, playerId, vote}`) rather than calling private methods.

### Wire contract additions (names are recommendations)
- `combat:boss_damaged` internal payload `CombatBossDamagedPayload` (`server/events/eventTypes.ts` L165) + wire type (`shared/gameEvents.ts` L457): add `isCrit?: boolean`; update the bridge in `ClientEventEmitter.ts` L172-178 to pass it.
- `combat:player_dodged`: `{ playerId }` wire (+ `lobbyId` internal), `_BRIDGE_COVERAGE` entry (L611-660), `DomainEventMap` entry (`eventTypes.ts` ~L446-475).
- `combat:effect_applied` / `combat:effect_expired`: `{ targetKind: 'player'|'boss', playerId?: string, effectType: BuffType|'shield'|DebuffType, value, durationMs }` for D-13/D-14. Shields emit the summed total for display only.
- Client: register in `eventHandlers.ts` next to `combat:shield_absorbed` (L497) with `registerSyncedHandler`; add a `ShieldBlockEvent`-style store slice (`showDodge`) in `useGameState.tsx`; extend `FloatingDamage` `type` union (`'damage' | 'heal' | 'blocked'`) with `'crit'`; `PendingDamageEvent.type` and `FloatingDamageManager`'s local `ActiveDamage.type` are narrower (`'damage' | 'heal'`) and must be widened.
- Boss-side popup: `FloatingDamageManager` takes a pixel `position`; no existing code shows a number over the boss for `combat:boss_damaged`, so the planner must find the boss's screen anchor in `BattleScreen`/boss component (not located in this session).

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Single shield, keep-the-bigger (`435e365`) | Layered shields per source | This phase | Replaces the bandage fix for ABIL-09 |
| Buff store inline in `index.ts` | `EffectStore` class | This phase | Unblocks consumers and the simulator |

**Deprecated/outdated:** `GamePhase 'avatar_selection'` is legacy (irrelevant here). `attack_boss`'s `damage` argument is ignored server-side (`gameState.attackBoss(playerId, _damage)`); the server uses class `baseDamage` x mastery x `battleModifier`.

## Balance facts the simulator must respect (verified in code)

- Boss HP = `floor(1000 x activePlayers x (1 + 0.2*ticketIndex) x (1 + 0.08*(avgLevel-1)))` [VERIFIED: CombatManager L425-451]. Sim: ticketIndex 0, level 1 (no progressionManager dependency, so level multiplier 1). `createBossFromTickets`' sqrt HP is overwritten by `initializeCombatForTicket` [VERIFIED: bossFactory.ts L55-79]. So CombatManager is authoritative; `BASE_HP_PER_PLAYER` is global, not per boss.
- Basic hit = `floor(AVATAR_CLASSES[class].baseDamage x masteryMultiplier)` then `x battleModifier`; `battleModifier` starts 1.0 and gains +0.1 every 10s [VERIFIED: CombatManager L511, L787]. Fights therefore accelerate with time; sim must keep the modifier loop (it does if it uses the real manager).
- Base damages: tanks 15, DPS 20, glass cannons 25 (`shared/gameEvents.ts` tests). Player max HP 100, no passive regen.
- Boss attack interval: 5000 / 3000 (phase 2) / 2000 (phase 3) ±30%, first attack 3000ms [VERIFIED].
- Per-boss damage lives in `server/domains/boss-ai/boss-definitions/*.ts` as per-pattern `baseDamage` (e.g. Bug Hydra phase 1: 12-18, phase 3: 32-40; Deadline Dragon up to 50). Level damage multiplier 1 at level 1.
- No server cap on `attack_boss` frequency (`WS_RATE_LIMITS` omits it, comment says deliberately) [VERIFIED: websocket.ts L44-55]. Therefore **attack rate is a modelling choice**. 2 players = 2000 HP; at 20 dmg x modifier, TTK 60-150s needs roughly 13-33 effective DPS in total, so the band is reachable only for a particular assumed click rate. Choose the rate, justify it from the client's input path (not located in this session; `PlayerController.tsx` attack handlers around L640-660 and L907), and print it in the report header. Record this as the primary risk of "tuning to the simulator".
- Healing: classes with `role === 'healer'` revive (`HEALER_CLASSES`); class heal abilities heal fighting players only (`applyHealEffect`).
- Spectators/minions, combos, items, consensus `team_attack`, estimation and progression are excluded from the sim; the report must list them.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `@sinonjs/fake-timers` is safe/legit to install as a devDependency (slopcheck did not run) | Standard Stack | Supply-chain risk; gated by human-verify checkpoint |
| A2 | Recommended `canCrit` option and `getCooldownReductionPercent`-before-effect ordering match the user's intent for Time Warp's own cooldown | Pitfall 3 | Time Warp's own cooldown differs by 30%; low impact, user to confirm |
| A3 | Per-boss `hpMultiplier` on `BossBehavior` is acceptable as the way to satisfy D-21 "each boss's HP" | Balance facts | If rejected, only global `BASE_HP_PER_PLAYER` and damage can be tuned |
| A4 | Client UI anchor for the boss popup exists in BattleScreen (not located) | Wire contract | Extra task to find/introduce an anchor |
| A5 | Client `useAbilities.startCooldown` uses server `durationMs`/`expiresAt` and not `CLASS_ABILITY_CONFIGS.cooldownMs` for the countdown (hook code showed it passes server values; `AbilityButton` progress path not fully read) | ABIL-07 | On-screen countdown would not match; verify with a client test |

## Open Questions (RESOLVED)

1. **Does Time Warp shorten its own cooldown?** Recommendation: no (read the reduction before applying the effect). Confirm with user or accept as Claude's discretion and document in the plan.
   RESOLVED: No. Plan 54-03 reads the reduction before the effect lands; plan 54-09 tests "no self-discount".
2. **Per-boss HP tuning mechanism (D-21).** HP is one global constant. Recommendation: add optional `hpMultiplier` (default 1) to `BossBehavior`, applied in `initializeCombat`. Alternatively retune only damage/global HP.
   RESOLVED: Optional `BossBehavior.hpMultiplier` (default 1), added in plan 54-01 and tuned in plan 54-14.
3. **Baseline report timing.** Recommendation: land the harness before any effect power change and capture the "before" report with today's powers (Shadow Step, Time Warp, Aura at 0 behave as no-ops once consumers exist, so "before" equals the shipped game if consumers are not yet merged). Plan order: RNG/clock injection and EffectStore, harness and baseline, consumers, UI, tuning, after-report.
   RESOLVED: Plan 54-12 commits `54-BALANCE-BEFORE.md` in inert mode (`--baseline`) before plan 54-13 changes powers; plan 54-14 commits `54-BALANCE-AFTER.md`.
4. **Statistical sizing.** The wipe-rate gate (<10%) is meaningless with one run per cell. Plan N seeds per boss x size x party (suggest 30; runs are millisecond-scale in virtual time) and keep CI wall time well below 30s.
   RESOLVED: 30 seeds per cell for the report (plan 54-12); CI band test uses `SIM_CI_SEEDS` with a 20-seed fallback under a 60s budget (plan 54-14).
5. **Where does the boss damage popup anchor?** Locate in `BattleScreen`/boss renderer during planning.
   RESOLVED: Plan 54-10 anchors the CRIT! popup and Slowed chip in `BossDisplay`; plan 54-08 widens `PendingDamageEvent`/`ActiveDamage` types.
6. **Description registries are duplicated** (`CLASS_ABILITIES` in `shared/classMasteryTypes.ts` and `CLASS_ABILITY_CONFIGS` in `shared/abilityTypes.ts`; `AbilityButton` titles use `ability.description`). Pick one generator output and make both registries (or one derived from the other) agree; add a test over all 20 abilities.
   RESOLVED: Plan 54-13 adds `describeAbility`, derives `CLASS_ABILITIES` from the configs, and adds a parity test over all 20 abilities.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | sim CLI, tests | yes | v24.22.2 | none needed |
| tsx | `npm run sim` | yes (devDependency `^4.23.15`) | | none needed |
| Vitest | tests | yes (`^5.1.2`) | | none needed |
| `@sinonjs/fake-timers` | sim fake clock | not installed at top level | registry 15.5.0 | inject a Clock into managers (more invasive) |
| slopcheck | package legitimacy | not available (install denied) | | human-verify checkpoint |

**Missing dependencies with no fallback:** none.
**Missing dependencies with fallback:** `@sinonjs/fake-timers` (install behind a human-verify checkpoint).

## Validation Architecture

`workflow.nyquist_validation` is not set in `.planning/config.json` (treat as enabled).

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest `^5.1.2`, happy-dom, globals on |
| Config file | `vitest.config.ts` (include already matches `server/**/*.{test,spec}.ts`, `client/src/**`, `shared/**`) |
| Quick run command | `npx vitest run server/domains/EffectStore.test.ts server/domains/CombatManager.test.ts server/domains/AbilityManager.test.ts` |
| Full suite command | `npm test` (`cross-env NODE_ENV=test vitest run`) |
| Other gates | `npm run check` (tsc, includes `_BRIDGE_COVERAGE`), `npm run lint`, `npm run lint:names`, `npm run lint:estimation` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| ABIL-05 | With crit chance 100 injected, basic hit and ability hit emit `damage = base*2`, `isCrit: true`; chance 0 never; rng-seeded 40% over N rolls within tolerance; bonus hit from damage-boost never re-rolls and compounds from crit damage; no crit without buff | unit | `npx vitest run server/domains/CombatManager.test.ts -t crit` | Wave 0 (add cases) |
| ABIL-05 | Wire: `isCrit` survives `ClientEventEmitter` bridge; client handler renders crit popup for non-attacker clients | unit | `npx vitest run server/events/ClientEventEmitter.test.ts client/src/lib/socket/eventHandlers.test.ts` | exist; add cases |
| ABIL-06 | Dodge roll before shield: dodged hit leaves shield value unchanged, HP unchanged, emits `combat:player_dodged`; 50% seeded; covers boss attack, client-reported `bossDamagePlayer`, and minion hit | unit | `npx vitest run server/domains/EffectStore.test.ts server/domains/AbilityEffectHandler.test.ts` | Wave 0 (EffectStore.test.ts new) |
| ABIL-07 | Cast under Time Warp: stored cooldown and `ability:cooldown_started.durationMs/expiresAt` equal 0.7x def; running cooldowns unchanged; Time Warp's own cooldown per Open Question 1; client store receives the same numbers | unit | `npx vitest run server/domains/AbilityManager.test.ts client/src/lib/stores` | exist; add cases |
| ABIL-08 | With slow 40, next scheduled attack delay = base x 1.4 (±variance with seeded rng); expires back to base; telegraph unchanged; wire/Slowed state emitted | unit (fake timers) | `npx vitest run server/domains/CombatManager.test.ts -t slow` | add cases |
| ABIL-09 | Holy Shield 40 then Divine Intervention 30: total 70, never smaller; drain order by earliest expiry; one layer expiring leaves the other; same-source recast refreshes; item shield is a third layer; summed `shieldRemaining` | unit | `npx vitest run server/domains/EffectStore.test.ts server/domains/index.test.ts` | Wave 0 |
| D-14 | `snapshot()` lists active effects with `remainingMs`; reconnect/join path includes it; client store hydrates | unit | `npx vitest run server/websocket.handlers.test.ts client/src/lib/socket/eventHandlers.test.ts` | exist; add cases |
| D-15 | `describeAbility` contains each definition's numbers for all 20 abilities; retune test (change power, text changes) | unit | `npx vitest run shared/abilityTypes.test.ts` | Wave 0 (verify file exists) |
| BAL-02 | Same seed gives identical `FightResult` (deep-equal incl. event log hash) twice; `Math.random` throws during run proves no leak; 2/5/8 x 5 bosses x parties in band (TTK 60-150s, wipe <10% over N seeds); timeouts counted | integration (sim) | `npx vitest run server/sim/fight.test.ts` | Wave 0 |
| BAL-02 | `npm run sim` prints the report (smoke, exit 0, table present) | smoke | `npm run sim -- --quick` | Wave 0 (add script and `--quick` flag) |

### Sampling Rate
- **Per task commit:** the quick run command for the files touched.
- **Per wave merge:** `npm test` plus `npm run check`.
- **Phase gate:** `npm test`, `npm run check`, `npm run lint`, `npm run lint:names`, `npm run lint:estimation`, and `npm run sim` output committed to the phase directory (before/after) before `/gsd:verify-work`.

### Wave 0 Gaps
- [ ] `server/domains/EffectStore.test.ts` - layers, rolls, snapshot, expiry under fake timers (ABIL-06, ABIL-09)
- [ ] `server/sim/fight.test.ts` and `server/sim/*.ts` harness (BAL-02)
- [ ] `shared/abilityTypes.test.ts` (or confirm existing) for `describeAbility`
- [ ] `package.json` scripts: `"sim": "tsx server/sim/cli.ts"`; devDependency `@sinonjs/fake-timers` behind human-verify
- [ ] Client tests: crit popup, dodge popup, buff row hydrate from snapshot, Slowed icon (use existing `eventHandlers.test.ts` and `FloatingDamageManager.test.tsx` patterns)

### How each success criterion is proved
1. Crit seen by others: server test with seeded rng and chance buff, plus `ClientEventEmitter` bridge test for `isCrit`, plus a client handler test where the viewer is not the attacker.
2. Dodge: interceptor unit test (damage not applied, shield intact) plus bridge test for `combat:player_dodged`.
3. Cooldown: `AbilityManager` test asserting stored cooldown equals emitted `durationMs` and `expiresAt`; client store test consumes the event and shows the same remaining.
4. Aura of Dread: fake-timer test measuring scheduled delay with and without the debuff; Slowed event test.
5. Shield: the ABIL-09 layer tests, including both-active blocking (e.g. 100 damage with 70 total leaves 30 through).
6. Simulator: determinism test (twice, same seed, deep-equal) at 2/5/8 for every boss, plus the band test and the printed report.
Manual: a short browser walkthrough (per user's UAT preference, "Stop N of M") for the visual items D-11 to D-15.

## Security Domain

`security_enforcement` is not set to false; included.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | n/a |
| V3 Session Management | no | n/a |
| V4 Access Control | yes | Server-authoritative rolls; clients cannot supply crit/dodge/cooldown values. Keep `boss_damage_player` self-target guard (existing, H-1) |
| V5 Input Validation | yes | New wire events are server-to-client only; no new client payloads. Keep Zod validation for any new client-to-server message (none planned) |
| V6 Cryptography | no | Gameplay uses `Math.random` per PROJECT.md decision (crypto only for security). Do not swap in `crypto` |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Client-reported damage (`boss_damage_player`) lets a client choose its own damage (a dodging/shield client could abuse) | Tampering | Existing self-target guard; dodge/shield remain server-side. Out of scope to redesign, but note the server trusts reported damage values |
| Uncapped `attack_boss` rate | Denial of service / Tampering | Pre-existing, deliberately unthrottled; do not model it as a rule in the sim; consider logging as a follow-up |
| Snapshot leaks other lobbies' effects | Information disclosure | Snapshot keyed by `lobbyId` of the requesting socket's lobby only |
| Sim script run in production image | Elevation | Keep `server/sim` out of the production entrypoint; `tsx`-only dev tooling |

## Project Constraints (from CLAUDE.md)

- Fine-grained `combat:*` events through `eventBus`; define events in `shared/gameEvents.ts`; add handler paths in `socketHandlers`/`ClientEventEmitter`; new bridged events need `_BRIDGE_COVERAGE` entries (tsc enforces).
- Tests: Vitest alongside source, `*.test.ts`; run single file with `npx vitest run <path>`.
- Path aliases `@` and `@shared`.
- Conventional Commits (commitlint/husky); PR title scopes limited to auth/game/ui/api/db/infra/deps/ci (CI check).
- `npm run lint:names` must pass (retired name must not appear; do not use the legacy name in new docs/code). Phase 53's `lint:estimation` gate must still pass.
- DB schema changes go through `drizzle-kit generate`, never `push` (not expected this phase).
- Gameplay uses `Math.random`; production default must stay `Math.random` (D-17).
- Do not break the `server/domains/index.ts` merge boundary with Phase 53 (sequencing note).
- Never write files under `AppData` for other programs; use the scratchpad for temp files (global instructions).

## Sources

### Primary (HIGH confidence, read in this session)
- `server/domains/index.ts` (buff/debuff stores L252-350, L643-690 region, interceptor L112-142, `wireDomains` hooks #7-#9)
- `server/domains/CombatManager.ts` (HP formula L425-451, `applyBasicDamageToBoss` L570, loops L754-805, `performBossAttack` L1021, `scheduleNextAttack` L1278, interceptor use L1323, `applyAbilityDamageToBoss` L1852)
- `server/domains/AbilityManager.ts` (`useAbility` ordering L65-125, `startCooldown`)
- `shared/abilityTypes.ts`, `shared/classMasteryTypes.ts`, `server/bossFactory.ts`, `server/gameState.ts` (`attackBoss`, `bossDamagePlayer`, `checkGameOver`), `server/websocket.ts` (rate limits, `boss_damage_player`), `server/events/ClientEventEmitter.ts`, `server/events/eventTypes.ts`, `server/domains/boss-ai/*`, client `useAbilities.tsx`, `eventHandlers.ts`, `FloatingDamage*.tsx`, `useGameState.tsx`, `vitest.config.ts`, `package.json`
- Planning inputs: 54-CONTEXT.md, REQUIREMENTS.md, `.planning/research/ARCHITECTURE-simple-mode-content.md` §(f)

### Secondary (MEDIUM confidence)
- `npm view @sinonjs/fake-timers` (version 15.5.0, repo URL); Vitest's `package.json` dependency listing

### Tertiary (LOW confidence)
- Balance outcomes of the simulator (not run); attack-rate assumptions

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM - only one new devDependency, unverified by slopcheck
- Architecture: HIGH - integration points verified by reading code
- Pitfalls: HIGH - each traced to specific lines; balance results not yet measured

**Research date:** 2026-12-12
**Valid until:** 2027-01-11 (30 days; the code surface is stable but Phase 53 merges into `server/domains/index.ts` may shift line numbers)
