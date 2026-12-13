# Phase 54: Ability-Effect Consumers & Fight Simulator - Context

**Gathered:** 2026-12-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Four ability effects that are stored but never read become real, and shields can stack. Then a seeded, headless fight simulator measures balance and is used to tune the numbers.

- **Crit** (`crit_boost`, Ranger Eagle Eye): some hits land as critical hits, and every player in the lobby sees them.
- **Dodge** (`dodge`, Rogue Shadow Step): some incoming hits miss.
- **Cooldown reduction** (`cooldown_reduction`, Wizard Time Warp): cooldowns come back faster, and the client countdown matches the server.
- **Attack slow** (`attack_slow`, Oathbreaker Aura of Dread): the boss attacks visibly slower.
- **Shield stacking**: Divine Intervention never replaces a stronger Holy Shield, and both block damage when both are active.
- **Simulator** (BAL-02): deterministic fights at 2, 5 and 8 players for every existing boss, with a printed balance report.

Requirements: ABIL-05, ABIL-06, ABIL-07, ABIL-08, ABIL-09, BAL-02.

Not in this phase: new bosses (Phase 59), the new class and items (Phase 60), new effect types such as `taunt` or `vulnerable`.

</domain>

<decisions>
## Implementation Decisions

### Effect numbers (starting values; the simulator may retune them, see D-20)
- **D-01: Crit.** Players crit only while Eagle Eye is active, with a 40% chance per hit (its existing `power: 40`). A crit does **x2** damage. There is no base crit chance outside the buff.
- **D-02: Crit scope.** Basic attacks and damage abilities both roll, once per hit. The crit multiplies the base hit **before** `combat:boss_damaged` is emitted, so it compounds correctly with the damage-boost second hit (`wireDomains` hook #8).
- **D-03: Dodge.** Shadow Step gives a 50% chance per incoming hit. Change its `power` from 0 to 50, so the chance lives in the definition.
- **D-04: Dodge scope.** Every damage source rolls: boss attacks, ring attacks and spectator minion hits. They all already pass through the one `damageInterceptor` choke point. The dodge roll comes **before** shield absorption, so a dodged hit does not drain a shield.
- **D-05: Time Warp.** Cooldowns are 30% shorter. Change its `power` from 0 to 30. It applies only to cooldowns **started while the buff is active**; cooldowns already running are left alone. The effective duration is computed once and used for both the stored cooldown and the `ability:cooldown_started` emit, so the server and the `AbilityButton` countdown agree. No new "cooldown updated" event is needed.
- **D-06: Aura of Dread.** The boss's attack interval is 40% longer (5s becomes 7s; enraged 3s becomes 4.2s; phase-3 2s becomes 2.8s). Change its `power` from 0 to 40, and document in `AbilityDefinition` that `attack_slow` power means "percent added to the attack interval". Telegraph durations do not change.
- **D-07: The same effect cast twice refreshes; it does not stack.** This applies to two Auras, two Time Warps, Eagle Eye recast and so on, and matches how buffs already work. The second cast resets the timer and keeps the value. Shields are the only exception (D-08).

### Shield stacking
- **D-08: Shields become layers.** Each shield source is its own layer with its own value and its own 15s timer. Holy Shield (40) plus Divine Intervention (30) absorb 70 in total. A hit drains the layer that **expires first**, then moves on to the next. This replaces the current keep-the-bigger rule from `435e365`.
- **D-09: One layer per source, and no global cap.** The three sources are Holy Shield, Divine Intervention and the Shield item, so the most a player can hold is 120. Recasting the same source refreshes that layer and adds no new one.
- **D-10: Shield UI stays as it is.** Keep the blue "BLOCKED N" popup and a single summed `shieldRemaining`. Layers are a server-side detail.

### How effects look in-game (everything below is visible to the whole lobby)
- **D-11: Crit.** A FloatingDamage variant over the boss: a larger, gold/amber number with a "CRIT!" label. It is driven by a new `isCrit` flag on `combat:boss_damaged`, which needs the internal event type, the wire event and the client handler.
- **D-12: Dodge.** A "DODGE" popup over the dodging player's avatar. It mirrors the BLOCKED popup in a distinct white/silver color and shows no damage number. It comes from a new `combat:player_dodged` event. There is no sidestep animation.
- **D-13: Slowed boss.** A small "Slowed" status icon with its remaining time, next to the boss health bar, for as long as Aura of Dread lasts.
- **D-14: Buff icons.** A small row of icons under each avatar, one per active buff (Eagle Eye, Shadow Step, Time Warp, shield), each with a draining ring. Everyone sees them. The client needs buff applied/expired events, or an equivalent sync; there is none today. Players who reconnect or join late must see buffs that are already active.
- **D-15: Ability descriptions state the real effect, for every ability, not just the four changed ones.** For example "Shadow Step: 50% chance to dodge each hit for 10s" or "Holy Shield: absorbs 40 damage for 15s, stacks with other shields". Build the text from the definition's numbers so that retuning keeps it accurate. The current text is vague or wrong, e.g. "Holy Shield: Damage reduction".

### Fight simulator
- **D-16: Engine.** It drives the **real** managers headless: CombatManager, AbilityManager, the effect store and BossAI, with a fake clock and a seeded RNG. Balance numbers therefore come from the shipping code. It is not a separate math model.
- **D-17: Injectable RNG.** Gameplay keeps using `Math.random` (PROJECT.md decision), but every new roll (crit, dodge) and the rolls the simulator depends on (attack-interval variance, boss targeting and patterns) go through an injectable random function. Production uses the default; tests and the simulator pass a seeded one.
- **D-18: Simulated players.** Each player basic-attacks at a fixed, human-like rate and fires each ability as soon as it is ready. Parties are seeded fixed mixes of the 10 classes: at least one balanced party and one random party per size (2, 5, 8), run against every existing boss (Bug Hydra, Deadline Dragon, Scope Creep Beast, Sprint Demon, Tech Debt Golem). The report states the behavior model.
  - **D-18 amendment (2026-12-13, user decision after the baseline run):** simulated players avoid a fixed share of **telegraphed** boss attacks: `SIM_BEHAVIOR.telegraphAvoidChance = 0.5`, rolled per targeted player per telegraphed hit from a seeded stream separate from the gameplay rng. Instant (untelegraphed) attacks are never avoided. The report prints the avoid chance and avoided-hit counts. Reason: the first baseline (0/30 cells in band, every fight a wipe at 17-28s) modeled players who never step out of telegraphs, which real players do; tuning boss numbers against that model would make real fights far too easy. Like the rest of D-18, this is fixed before tuning and is not a tuning knob.
- **D-19: Balance band.** Time to kill is 60–150s, and the team wipe rate is under 10%. It applies to every boss at 2, 5 and 8 players.
- **D-20: How it runs.** `npm run sim` prints the balance report on demand. A Vitest test checks two things and fails CI if either breaks: the same seed reproduces the same fight, and every boss at 2/5/8 stays inside the band.
- **D-21: Tuning scope.** If a boss falls outside the band, this phase may retune the new effect values **and** each boss's HP and damage constants. Attack patterns, intervals and mechanics stay as they are. Record a before/after balance report in the phase directory.

### Claude's Discretion
- The exact basic-attack rate and reaction model for simulated players, and the exact party mixes (balanced plus random per size), documented in the report.
- Whether the effect store is extracted into its own module (e.g. `server/domains/EffectStore.ts`, as the v6.1 research recommends) and the shape of the narrow read interfaces given to CombatManager and AbilityManager.
- Icon art and placement details for the buff row and the Slowed indicator, within the existing JRPG design tokens.
- The report format (table columns, and whether to also write a markdown or JSON artifact).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Effect consumers (where each one belongs)
- `.planning/research/ARCHITECTURE-simple-mode-content.md` §(f) "Where crit / dodge / cooldown / slow consumers belong": the exact consumer spot for each effect, the EffectStore extraction, the crit-versus-damage-boost ordering and the Aura of Dread `power: 0` data bug.
- `.planning/research/PITFALLS-simple-mode-content.md` §11 "Registry/balance gaps" (around L300-310, L451-458): why the consumers land before new content, the need for an injectable RNG, and the seeded-simulation recommendation.
- `.planning/research/FEATURES-simple-mode-content.md`: the effect-type inventory, and why `taunt` and `vulnerable` are out of scope here.

### Requirements and roadmap
- `.planning/REQUIREMENTS.md`: ABIL-05..09 and BAL-02.
- `.planning/ROADMAP.md` §"Phase 54": goal and the 6 success criteria.

### Prior phase decisions
- `.planning/phases/47-ability-effects-data-driven-registries/47-CONTEXT.md`: the EXT-01 ability-effect completeness work and the `buffType`/`debuffType` unions this phase builds on.
- `.planning/PROJECT.md` Key Decisions: "crypto.randomBytes for security, Math.random for gameplay".

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `shared/abilityTypes.ts`: `BuffType` already includes `crit_boost | dodge | cooldown_reduction`, and `DebuffType` includes `attack_slow`, so no new union members are needed for the buffs. Change the definitions' `power` values here (Shadow Step, Time Warp and Aura of Dread are 0 today).
- `client/src/components/game/FloatingDamage.tsx`: already has `damage | heal | blocked` variants. Add `crit` and `dodge`.
- `client/src/lib/socket/eventHandlers.ts` (`combat:shield_absorbed` handler, ~L497): the pattern for wiring the new `combat:player_dodged` popup.
- `server/domains/boss-ai/` (BossAI, BossStateMachine, PatternSequencer, ThreatEvaluator, `boss-definitions/` with 5 bosses): data-driven and already unit-tested with fake timers, so it can be driven headless.

### Established Patterns
- **The buff store is module-private** in `server/domains/index.ts` (~L263-350: `activeBuffs`, `addBuff`, `removeBuff`, `getDamageMultiplier`, `getShieldAbsorption`, `reduceShield`), and boss debuffs live in a separate map (~L643). CombatManager and AbilityManager cannot see it today. Shields work only because CombatManager takes a `damageInterceptor` dependency (~L112-142). Generalize that dependency-injection pattern.
- `addBuff` today keeps a single shield slot, using the keep-the-bigger rule. D-08 replaces this with per-source layers.
- Buff expiry uses `setTimeout` per buff together with an `expiresAt` check. The simulator's fake clock must cover both.
- Fine-grained events are emitted through `eventBus` and bridged to the wire by `ClientEventEmitter` (seq + timestamp). New events need a definition in `shared/gameEvents.ts`, a Zod schema and parity-guard entries.

### Integration Points
- Crit: `CombatManager.applyBasicDamageToBoss` and `applyAbilityDamageToBoss`, plus `isCrit` on `combat:boss_damaged` (`server/events/eventTypes.ts` and `shared/gameEvents.ts`).
- Dodge: the `damageInterceptor` closure in `server/domains/index.ts`, before `reduceShield`.
- Cooldown reduction: `AbilityManager.useAbility`, at the `startCooldown(...)` call and the `ability:cooldown_started` emit.
- Attack slow: `CombatManager.scheduleNextAttack` (~L1291-1313; base intervals at L169-177: 5000 / 3000 enraged / 2000 phase 3).
- **Flag for the researcher:** there are two boss-HP formulas. `server/bossFactory.ts` uses sqrt(participants) scaling; `CombatManager` (~L425-460) uses `BASE_HP_PER_PLAYER * activePlayerCount * ticketMultiplier * levelMultiplier`. Confirm which one is authoritative in a real fight before the simulator models HP or the phase tunes it.

</code_context>

<specifics>
## Specific Ideas

- Crit: gold/amber with a "CRIT!" label, clearly larger than a normal hit.
- Dodge: a white/silver "DODGE" popup that looks like a sibling of the blue "BLOCKED N" popup.
- Example description copy: "Shadow Step: 50% chance to dodge each hit for 10s"; "Holy Shield: absorbs 40 damage for 15s, stacks with other shields".

</specifics>

<deferred>
## Deferred Ideas

None. The discussion stayed within the phase scope. (Shrinking cooldowns that are already running under Time Warp was considered and rejected for now; it would need a new cooldown-updated event.)

</deferred>

---

*Phase: 54-ability-effect-consumers-fight-simulator*
*Context gathered: 2026-12-12*
