# Phase 60: New Class & Combat Items - Research

**Researched:** 2026-12-31 (commit `15c158ae`)
**Domain:** In-repo TypeScript: class registry, combat damage paths, items, persistence, balance, UI
**Confidence:** HIGH for codebase facts (read in code), MEDIUM for balance numbers (prototype, not the final code)

No new packages. Claims are `[VERIFIED: codebase]` (file:line read, or command run this session) unless tagged otherwise.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

### Artificer abilities
- **D-01:** Ability 1 (Expert) exposes the boss: **all player damage is increased**, from everyone's basic attacks, abilities and combos (and the Bomb). **The consensus team attack is not boosted**, so a vote's payoff doesn't depend on having an Artificer.
- **D-02:** Starting numbers: **+25% for 8 seconds, 20 second cooldown**. The simulator may adjust them. A recast refreshes and never stacks (Phase 54 D-07).
- **D-03:** Ability 2 (Master) **hands out random combat items**, with a long cooldown of about 60 seconds. It draws from the same pool as ticket drops.
- **D-04:** Each use gives **three items: one to the Artificer and one each to the two allies holding the fewest items**. The total is the same for any team size.
- **D-05:** The Artificer **cannot revive** like Bard, Paladin and Cleric. Its Special does damage, as for other non-healers. It helps with reviving only through Revive tokens.

### Combo
- **D-06:** **One new combo, "Field Upgrade"**, which only fires with an Artificer. The existing five combos don't change.
- **D-07:** Partners: **Rogue, Monk and Warrior**. Rogue and Monk were in only one combo each.
- **D-08:** It deals **bonus damage only**, mid-range among the existing combos. No side effects.

### New items
- **D-09:** **Four new items: Bomb, Revive token, Cold brew and Cleanse**, seven in total. This raises the roadmap's "2-3" (user, 2026-12-31).
- **D-10:** **Bomb:** instant boss damage, about 100. The simulator may adjust it. While Heisenbug is phased out it is **refused and kept**, as in D-14 (user, 2026-12-31; this replaces "it misses").
- **D-11:** **Revive token:** instantly brings back **the downed ally with the least time left** before they're out for good. One tap, no targeting.
- **D-12:** **Cold brew:** finishes the user's own running ability cooldowns at once.
- **D-13:** **Cleanse:** removes silence and Drained from the user only. This is a deliberate exception to Phase 59 D-10 (they only wear off): **a Cleanse is the only way to remove them early**. Healing still doesn't.
- **D-14:** **An item that would do nothing isn't used up**, for example a Revive token when nobody can be revived. The player is told why.
- **D-15:** **Drop odds: Revive token and Cleanse are rarer; the other five are equally likely.** The pool and its odds come from the item registry. Who gets a ticket drop doesn't change: one item for each non-spectator per ticket.

### Item buttons
- **D-16:** **Phones: one Items button** replaces the three item buttons and shows the total held. A tap opens a small panel listing the items you hold, with name, count and effect. Tapping one uses it.
- **D-17:** **Desktop: the bar shows only items you hold**, always in the same order.

### Look and art
- **D-18:** **A goggled tinkerer:** brass goggles, a leather apron over a coat, a big wrench and a backpack of gadgets. It must be easy to recognise at small sizes and match the current chunky pixel art.
- **D-19:** **The art is copper with a teal glow; labels and effects in the UI use teal.** Copper labels would be too close to Sorcerer (#FF4500) and Monk (#8B4513).
- **D-20:** **Block move at the Simple table: a mechanical claw** springs from the backpack, grabs the item and tosses it away. The sprite sheet needs a pose for it.
- **D-21:** Same art process as Phase 59 D-16: **Claude writes the prompts, the user generates and picks the images, Claude cleans them up.** Two 1024x1024 images: a portrait and a 4 x 4 sheet of 16 poses. The user approves them before merge. Plan code work so it doesn't wait for art.

### Claude's Discretion
- Names of the two abilities, icons, and the exact copper and teal shades. The user sees them before merge. Player-facing text states the real effect (Phase 54 D-15) and follows the writing rules in Phase 59 D-22.
- How the exposed effect is shown. The "Slowed" chip by the boss HP bar is the model.
- How +25% combines with crit, Inspire, Damage Boost and Drained, as long as it is one consistent rule with tests.
- What the item ability does when an ally is already at the cap of 5 of an item, or when fewer than two allies are fighting.
- Exact drop weights, base stats, base damage, combo numbers and the class's `role` value (within D-05).
- Whether a Revive token works on someone already revived this fight. The channelled revive refuses that; the Cleric's group heal does not check it. Default to refusing.

### Deferred Ideas (OUT OF SCOPE)

None. The discussion stayed within the phase.
</user_constraints>

The approved `60-UI-SPEC.md` is also binding (names, strings, sizes, timings). Do not restate it in plans; reference it.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AVAT-02 | Pick the Artificer, with approved sprite art | Q4 class checklist, Q9 placeholders |
| AVAT-03 | Two support/control abilities, one makes the boss take more damage | Q1 Exposed, Q3 Supply Drop |
| AVAT-04 | Combos, three mastery tiers, "persisted in the production database through a generated migration" | Q5, Q6. **The wording cannot be met literally, see Corrections 2 and 3** |
| ITEM-05 | Bomb, Revive token, Cold brew, Cleanse | Q2 |
| ITEM-06 | Award pool comes from the item registry | Q2 registry roll |
</phase_requirements>

## Corrections to CONTEXT / UI-SPEC / REQUIREMENTS (read first)

1. **There are two consensus hits, not one.** On full consensus, `CombatManager.applyTeamAttack` runs (countdown, CombatManager.ts:754-795) **and** `ComboManager.handleFullConsensus` fires a "consensus ultimate" through `applyComboMultiplier(lobbyId, 'consensus_ultimate', ...)` (ComboManager.ts:272). D-01's intent (a vote's payoff must not depend on an Artificer) requires excluding **both**. Excluding only `applyTeamAttack` would silently boost the ultimate by 25%.
2. **No migration is generated.** `class_mastery_progress.avatar_class` is `text NOT NULL` with no enum or check (shared/schema.ts:74, migrations/0000_baseline.sql). `drizzle-kit generate` against a scratch copy of `migrations/` printed "No schema changes, nothing to migrate". CI's `validate-migrations` job enforces the same (ci.yml:215-280). AVAT-04 and success criterion 3 should be reworded to "persists through the existing schema; no migration needed". Do not add an empty migration.
3. **Production currently persists no class mastery for anyone.** Persistence needs `socket.data.userId` (websocket.ts:284-286), which comes from Auth0. Auth0 is off in production: checked today, `GET https://scrummonsters.com/api/auth/login` returns the SPA with 200 and `/api/auth/me` returns `{"user":null}`. "Mastery persists in production" cannot be observed there. Prove it against a real Postgres in a test, and tell the user plainly. This needs the user's acknowledgement, not a workaround.
4. UI-SPEC finding 10 (`hint:first-item` says items expire on victory): the text is wrong as stated, but the hint also has **no caller** (only its definition, useTutorial.tsx:227). Changing the text is harmless; nobody sees it today. Do not add a trigger unless asked.
5. UI-SPEC findings 2, 3, 4, 5 are confirmed in code (useItemStore.tsx:86-121; `getInventory` has no caller; ItemManager.ts:96-132; no giver field, no cooldown-reset event).

## Summary

The class itself is mostly registry work: the `Record<AvatarClass, ...>` maps fail `tsc` until filled, and a short list of hand-written places (Q4) does not. The real engineering is in three seams. (a) The Exposed multiplier must be applied once, at `CombatManager`'s own hit methods, because the damage-boost bonus hit is derived from an already multiplied event payload. (b) `ItemManager.useItem` must become validate, then consume, then apply, with new dependencies on `CombatManager`, `AbilityManager` and `EffectStore`. (c) Balance: adding a class changes the simulator's seeded random parties, which breaks the pinned medians unless the pool is frozen.

**Primary recommendation:** Keep every new behaviour opt-in in payloads (never add an always-present field to a combat event: the golden hashes include full payload JSON), freeze the sim's random-party pool to the original ten, and apply Exposed only in `applyBasicDamageToBoss`, `applyAbilityDamageToBoss` (own hits and Bomb) and `applyComboMultiplier` (not `consensus_ultimate`).

## Project Constraints (from CLAUDE.md)

- App name is ScrumMonsters; the retired name fails `npm run lint:names`.
- Schema changes ship with `drizzle-kit generate`, never `push` (none needed here).
- New wire events: interface in `shared/gameEvents.ts`, emit/handle server side, listen client side.
- State sync uses fine-grained `session:*`, `combat:*`, `estimation:*` events via `eventBus`; no full-state events.
- Conventional Commits; PR title scopes limited to auth/game/ui/api/db/infra/deps/ci.
- Tests: Vitest, co-located `.test.ts`; aliases `@`, `@shared`.
- No `.claude/skills/` directory exists in the repo, so no project skill rules apply.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary | Rationale |
|------------|-------------|-----------|-----------|
| Exposed multiplier | API (CombatManager) | Client shows it | Server owns boss HP |
| Item validation, refusal, effects | API (ItemManager) | Client greys rows early | Inventory is server-authoritative |
| Supply Drop targets and rolls | API | - | Client must not choose recipients |
| Inventory resend | API (websocket handlers) | Client store | Server holds counts |
| Mastery persistence | Database via `IStorage` | - | Existing table |
| Exposed chip, Items panel, avatar grid, claw | Browser | - | Presentation only |
| Boss HP sizing for Artificer | API (bossHp) | Sim verifies | Balance constant |

## Q1. Exposed: every damage path

| Path | Code | Boss HP? | Boost? |
|------|------|----------|--------|
| Basic attack (also the Special: `useSpecialAttack` emits `attack_boss`; the server ignores the client's number) | `applyBasicDamageToBoss` CombatManager.ts:653-736, called from gameState.ts:630 | yes | **yes** |
| Ability damage (own hit) | `applyAbilityDamageToBoss(..., {canCrit:true})` from combatEffects.ts:272 | yes | **yes** |
| Damage Boost / Inspire / Berserker bonus hit | same method, no opts, combatEffects.ts:247-264 | yes | **no** (already included) |
| Class combos | `applyComboMultiplier` CombatManager.ts:2141 | yes | **yes** |
| Consensus ultimate | same method, `comboId === 'consensus_ultimate'` | yes | **no** |
| Countdown team attack | `applyTeamAttack` :754 | yes | **no** |
| Bomb (new) | new call into the ability method | yes | **yes** |
| Minion attack / minion damage | `playerAttackMinion` :1068 | no (minions) | no |
| `applySpectatorAttack`, ring shots, boss attacks | damage players | no | no |
| Spectator heal | `applySpectatorHealToBoss` | heals | no |

There is no damage-over-time anywhere.

**The double-multiply trap.** The bonus hit is `floor(payload.damage * (multiplier - 1))`, where `payload.damage` is the already exposed number (combatEffects.ts:254). Multiplying inside `applyAbilityDamageToBoss` unconditionally would apply 1.25 twice to the bonus. Follow the existing convention that `canCrit` marks an ability's own hit (CombatManager.ts:2097-2101).

**Stacking rule (recommended, one order for every hit):**
`base x mastery x battle modifier` (floor) -> Drained reduction -> crit x2 -> **Exposed x1.25 (floor)** -> damage-boost bonus computed from that result. All multiplicative. Phase-out is checked first (a miss stays a miss). "Shields" in this game are on players only; the boss has none.

```typescript
// CombatManager
private exposed(lobbyId: string, damage: number): number {
  const percent = this.getExposedPercent?.(lobbyId) ?? 0;
  return percent > 0 ? Math.floor(damage * (100 + percent) / 100) : damage;
}
// basic: const damage = this.exposed(lobbyId, isCrit ? raw * CRIT_DAMAGE_MULTIPLIER : raw);
// ability: if (ownHit || opts?.item) apply exposed
// combo: if (comboId !== 'consensus_ultimate') apply, and return the boosted number
```

Wiring:
- Add `'exposed'` to `DebuffType` (abilityTypes.ts:21). `EffectStore.addDebuff` already stores, refreshes (D-02), emits `combat:effect_applied`, expires and snapshots any boss effect (EffectStore.ts:355-399, 414-465). Add `getExposedPercent(lobbyId)` beside `getAttackSlowPercent`.
- Add `getExposedPercent` to `CombatManagerDeps` and to `createCombatEffectDeps`, returning 0 when `effects: 'inert'` (combatEffects.ts:122-170). The simulator then gets it for free.
- `describeAbility`'s `debuff` case (abilityTypes.ts) words every debuff as a slow. Switch on `debuffType`.
- `ComboManager.triggerCombo` reports its own pre-boost `damage` in `combo:triggered` (ComboManager.ts:214-237). Use `result.damage` so the notification matches the HP drop (tests that mock the call return void, so fall back to `damage`).

Client and late join:
- No new event. `combat:effect_applied` / `_expired` and `combat:effects_snapshot` already carry boss effects; the snapshot is sent on join and reconnect by `sendFullState` (ClientEventEmitter.ts:713-737, websocket.ts:459-460, websocket.handlers.ts:200-201). A mid-effect joiner gets it with no extra work.
- Effects are cleared on `combat:battle_initialized` (combatEffects.ts `clearLobbyEffects`). They are **not** cleared on boss defeat, so the chip and outline must also check `!boss.defeated`.
- UI: `ExposedChip` beside `SlowedChip` in **both** `BossDisplay.tsx` branches (lines ~409-425 and ~455-470); `phone/WarningLine.tsx` combined line; HP bar outline in `BossDisplay.tsx` and `phone/PhoneBossArea.tsx:189`. No `EFFECT_UI` entry is required (it is keyed to player debuffs and phase-out).

## Q2. Items

### Registry and drops
`selectRandomItemType` hard-codes three ids and calls `Math.random` (itemTypes.ts:116-119); `ItemBar.tsx:17` and `phone/ActionButtons.tsx:23` repeat the list. Recommended:

```typescript
export interface ItemDefinition { /* ...existing */ dropWeight: number; icon: string; }
export const ITEM_ORDER: readonly ItemType[] = ['heal_potion','damage_boost','shield','bomb','revive_token','cold_brew','cleanse'];
export function selectRandomItemType(
  rng: () => number = Math.random,
  allowed: readonly ItemType[] = ITEM_ORDER,
): ItemType {
  const total = allowed.reduce((s, t) => s + ITEM_DEFINITIONS[t].dropWeight, 0);
  let roll = rng() * total;
  for (const t of allowed) if ((roll -= ITEM_DEFINITIONS[t].dropWeight) < 0) return t;
  return allowed[allowed.length - 1];
}
```
Weights: 2 for the five common items, 1 for `revive_token` and `cleanse` (total 12: 16.7% and 8.3%). `allowed` serves Supply Drop's "roll a type they have room for". Test that `ITEM_ORDER` has exactly the keys of `ITEM_DEFINITIONS`, every weight is above 0, and every type is reachable with a stepped rng. Add `rng?` to `ItemManagerDeps`. Ticket drops stay as they are (domains/index.ts:372-383); a roll onto a full stack is silently lost there today and D-15 does not ask to change it.

### Validate, then consume, then apply
`useItem` currently decrements at step 4 and applies at step 6 (ItemManager.ts:96-138). Restructure as `refusalFor(lobbyId, playerId, itemType): string | null` followed by consume and apply. Node is single-threaded and the path is synchronous, so there is no race between check and apply. Order: downed or out, not in a battle, none held, then the per-item rule. Exact strings are in UI-SPEC; put them in one `shared/` module used by server and client.

| Item | Server work | Refusal check |
|------|-------------|---------------|
| Heal Potion | unchanged | `playerState.hp >= maxHp` |
| Damage Boost, Shield | unchanged (refresh) | none |
| Bomb | `CombatManager.applyItemDamageToBoss(lobbyId, playerId, power)` returning the final damage | `isPhasedOut(lobbyId)` (check before consume, so it never reaches `missIfPhasedOut`); `boss.hp <= 0` |
| Revive token | `CombatManager.reviveByToken(lobbyId, userId)` | no downed ally; none revivable |
| Cold brew | `AbilityManager.finishCooldowns(lobbyId, playerId)` | `getActiveCooldowns(...)` is empty (AbilityManager.ts:189) |
| Cleanse | `EffectStore.clearDebuffsFor(lobbyId, playerId)` returning the removed types | not silenced and `getDrainPercent` is 0 |

**Bomb details.**
- It goes through the ability damage path, so boss threat, phase transition, `markBossDefeated`, `combat:boss_damaged` (which syncs `lobby.boss.currentHealth`, domains/index.ts:391-398) and the `combat:boss_defeated` listener (gameState.ts:726-733) all work unchanged.
- `combat:boss_damaged` with the user's id also gives account XP, class XP (`damage x 2`) and damage stats. Recommend keeping that. Note that Supply Drop into Bomb is then a source of XP. `[ASSUMED: acceptable]`
- Hook #8 would add a damage-boost bonus on top of a Bomb. The item says "Hits the boss for 100", so mark the event `source: 'item'` (only for items) and skip the bonus. Exposed still applies (D-01). No crit, no Drained.

**Revive token details.**
- Candidates: `combatState === 'downed'`, `!hasBeenRevived`, not the user. "Out" players are `'ghost'`. Least time left = smallest `downedAt` (all timers are 10 s); ties keep map order, which is lobby order.
- Do what `completeRevival` does (CombatManager.ts:1832-1879): clear `downTimerHandle`, set `fighting`, `hasBeenRevived = true`, emit `combat:player_revived` with `reviverId` = user, record threat. Restore 50% max HP, the same as the channel. Factor the shared body into one private method.
- Cancel any channel on the target first with `cancelRevivalSession` (else `tickRevival` cancels it up to 100 ms later with `target_state_changed`, after the revive event).
- The event already feeds `syncPlayerCombatProjection` (sets `revivedBy`, gameState.ts:719), class XP, XP and revive stats.
- Client knows "already revived" from `revivedBy` (eventHandlers.ts:576). Verify it is reset between tickets before using it for the greyed row. `[ASSUMED]`

**Cleanse.** Silence and Drained live in the EffectStore per-player buff map (`setPlayerEffect`). `clearPlayerDebuffs` is lobby-wide (EffectStore.ts:~245), so add a one-player method that emits `combat:effect_expired` per removed type; the client already drops icons and ability locks on that event. `clearPlayerEffects` is not usable (it also strips buffs and shields). Items are not blocked by silence.

**Cold brew.** Cooldowns are `Map<lobby, player, abilityId>` in AbilityManager. Delete that player's live entries and emit a new `ability:cooldowns_reset {lobbyId, playerId}`. **The client handler must filter by `playerId`.** The existing `handleCooldownStarted` does not (useAbilities.tsx:135-145), so a teammate of the same class already sees your cooldown; a reset without the filter would clear everyone's. The Special's 5 s cooldown is client-only and stays.

### Refusals and `pendingItem`
- Today `use_item` sends `game_error` with free text, no code (websocket.ts:1379-1404). Send `code: 'item_refused'` for all item refusals, including the wrong-phase one.
- `GamePage.onGameError` toasts every `game_error` with id `game-error-<code>` (GamePage.tsx:357-386). Map `item_refused` to toast id `item` there, so there is exactly one toast.
- `useItemStore` must clear `pendingItem` on any `game_error` (same as `useAbilities`), and on reconnect.

### Inventory resend
Inventory is keyed by player id. A token reconnect keeps the id (SessionManager.ts:1376-1505). A same-name rejoin through `join_lobby` creates a new player (SessionManager.ts:356-391), so it has no inventory to resend. Send a new one-socket event `item:inventory {playerId, counts}` after `sendFullState` in `handleReconnectWithToken` and in the `request_missed_events` full-state branch (websocket.ts:1290-1305). `HandlerDeps` needs `itemManager`.

Client traps:
- `GamePage.tsx:140-142` resets inventory whenever `currentLobbyId` changes, including `undefined -> id` on a reload. That effect can run after the resend arrives. Reset only when leaving a previous non-null lobby id.
- Register the `item:inventory` handler with the global socket handlers (`lib/socket/eventHandlers.ts`, like `combat:effects_snapshot`), not only in `useItemSync`.

### Events and registries to touch

| Change | Files |
|--------|-------|
| `item:awarded` + `fromPlayerId?` (Supply Drop only) | itemTypes payload, gameEvents.ts:682, ClientEventEmitter.ts:603 (copies fields by hand) |
| `item:effect_applied`: Bomb damage in `value`, revived id in `targetIds`, `removed?: PlayerDebuffType[]` | itemTypes.ts payload, gameEvents.ts:694, ClientEventEmitter.ts:619 |
| `ability:cooldowns_reset` (new) | gameEvents.ts, events/eventTypes.ts DomainEventMap (~585), ClientEventEmitter listener **and** `_BRIDGE_COVERAGE` (~848) |
| `item:inventory` (new, one socket) | gameEvents.ts only (direct `socket.emit`) |
| `combat:boss_damaged` + `source?: 'item'` | eventTypes.ts (domain only) |
| `specs/asyncapi.yaml` | class enum (~1301). It does not list item events today; `npm run lint:specs` |

Toasts for Bomb/revive come from `item:effect_applied`; it is emitted to the whole lobby, so filter by `playerId` (user) and `targetIds` (revived).

## Q3. Supply Drop

`useAbility` validates, applies, then starts the cooldown (AbilityManager.ts:77-159). Recommended:
- New `AbilityEffectType` `'supply'`, `targetType: 'party'`, `power: 3`. `describeAbility` gets a `supply` case (the switch has no default, so `tsc` forces it). UI-SPEC shows it with a buff-blue border; map `supply` there.
- New optional dep `supplyRefusal?: (lobbyId, playerId) => string | null`, checked after the cooldown check and before applying. A refusal returns without starting a cooldown.
- `domains/index.ts` wires `supplyRefusal` to `itemManager.supplyRefusal` (lazy closure; `itemManager` is created after `abilityManager`, which is fine inside an arrow function) and subscribes `ability:effect_applied` with `effectType === 'supply'` to `itemManager.supplyDrop(lobbyId, casterId)`. Keep it out of `wireCombatEffects` so the simulator, which has no ItemManager, ignores it.
- Targets: every non-spectator except the caster; fighting first, then downed; fewest total items; ties by lobby order. Overflow and full-bag cases per UI-SPEC. `ItemManager` needs a new dep listing lobby party members, because `combatState.players` alone does not cover lobby order or mid-ticket joiners. Offline players count as allies under the UI-SPEC wording (see Open Questions).
- `AbilityManager` also emits `ability:used`, and `useAbilities.handleAbilityUsed` toasts "`<name>` Activated!" for **every** player's ability (useAbilities.tsx:147-158). For Supply Drop that is a second toast next to the specified one; suppress it for this ability id.
- Supply Drop counts as an ability use for combos.

## Q4. Class registration checklist

**`tsc` catches these** (`Record<AvatarClass, ...>`):
`shared/gameEvents.ts` (union :240-251, `AVATAR_CLASSES` :820, add `artificer` last), `shared/abilityTypes.ts` `ABILITY_DEFINITIONS` :146, `client/src/lib/avatarImages.ts:5`, `client/src/components/game/simple/table/classMoves.ts:26`, `client/src/lib/projectiles/projectileEmoji.ts:3`, `server/domains/bossHp.ts:34`, `scripts/art/throw-contact-sheet.ts:308` (`scripts/` is **not** in tsconfig `include`, so tsc does **not** catch this one or `EFFECT_WORDS` :505 and `FATE_WORDS` :292).

**`tsc` does not catch these:**

| Place | Change |
|-------|--------|
| `shared/socket-schemas.ts:53-64` `AvatarClassSchema` | derive: `z.enum(Object.keys(AVATAR_CLASSES) as [AvatarClass, ...AvatarClass[]])` (no import cycle: gameEvents imports only types). **Without this the server rejects `select_avatar`** |
| `specs/asyncapi.yaml:~1301` | add `artificer` |
| `client/src/components/game/phone/abilityIcons.ts` | two ids in the union and map |
| `client/src/lib/hooks/useSpecialAttack.ts:63-75` | cosmetic damage case (falls back to 25; server ignores it) |
| `client/src/lib/hooks/useReviveByTap.ts:19` | **do not add** (D-05) |
| `server/sim/parties.ts:19-25` | freeze the random pool to the original ten (Q7) |
| `e2e/helpers/lobby-flow.ts:54-64` | class union |
| `e2e/simple-throw.spec.ts:~165` | class/item list (optional coverage) |
| `scripts/perf/simple-throw.ts:21`, `throttled-battle.ts:20` | class lists (optional) |
| `README.md:19,142` | "11 classes" |
| `client/src/components/game/phone/AvatarGrid.tsx:13` | comment |
| `client/public/images/avatars/artificer.png`, `images/sprites/artificer.png` | placeholders (Q9) |
| `shared/comboTypes.ts` | Field Upgrade |

**Tests that will fail until updated:** `shared/gameEvents.test.ts:5-6` (10), `shared/abilityTypes.test.ts:164` (20 abilities), `server/domains/bossHp.test.ts:43` (10), `client/.../phone/abilityIcons.test.ts:9-10`, `client/.../AvatarSelection.phone.test.tsx:66-69`, `client/.../table/classMoves.test.ts` (table and "no other special pairs"), `client/.../table/throwArt.test.ts:34` (effect key list), `ClassMoveFx.test.tsx` (tables), `server/domains/CombatManager.test.ts:~2221-2270` (per-class base damage and non-healer list), `e2e/phone-wide/avatar.spec.ts:24-35` (10 cells, >=55.5px, 5 columns).

## Q5. Field Upgrade

`CLASS_COMBOS` (comboTypes.ts:69-160): each combo has OR'd `triggers` pairs; `checkTrigger` needs one player of each class within 3 s (ComboManager.ts:104-190). Three triggers is just a three-element array.

**Order matters:** the loop takes the first off-cooldown match and `break`s (ComboManager.ts:96-108), and matching looks at the whole window, not only the newest ability. **Append Field Upgrade last**, so existing combos keep priority (warrior+rogue still gives Crushing Assault; Field Upgrade can fire on a later ability while that is cooling).

Existing totals (`floor(base x mult)`): 180, 195, 208, 238, 400. Recommended: `baseDamage: 130, damageMultiplier: 1.6, cooldownMs: 25000` (208), `visualEffect: 'gear_burst'` (nothing on the client switches on it for combos; `ComboNotification` is text only). Flavor text must follow D-22. Both abilities are tier gated, so the combo needs an Expert Artificer and an Expert partner.

## Q6. Mastery and the persistence test

- No schema, zod, or threshold change. `insertClassMasteryProgressSchema` (schema.ts:128) is derived; thresholds are class-independent (`MASTERY_TIERS`: 1000 Expert, 5000 Master); `CLASS_ABILITIES` derives from `CLASS_ABILITY_CONFIGS`; `canUseClassAbility` maps ids to slots (CombatManager.ts:1932-1945).
- Path: `awardClassXP` -> `persistClassXP` -> `storage.updateClassMastery` (upsert on `(user_id, avatar_class)`, storage.ts:449-466) -> `loadAllClassMastery` on create/join/reconnect.
- **Truthful AVAT-04 proof:** a test that runs real migrations then exercises `PgStorage`:
  - `server/storage.classMastery.pg.test.ts` with `// @vitest-environment node` and `describe.skipIf(!process.env.TEST_DATABASE_URL)`.
  - Create a user (FK), upsert `artificer` twice, read back with `getAllClassMastery`, then load into a fresh `ClassMasteryManager` and check the tier.
  - Add a step to the `validate-migrations` job after "Apply migrations" (ci.yml:~253) with `TEST_DATABASE_URL` set. A skipped test in the main suite proves nothing on its own, so the CI step is what counts.
  - Locally: Docker server 29.9.2 is available; run a throwaway `postgres:16-alpine`, `npm run db:migrate`, then the test.

## Q7. Balance

**How it works.** `computeBossMaxHp` = sum of `CLASS_DPS` (solo, Master, measured by sim) x `SIZE_FACTORS[voters]` x round seconds / 0.8 x boss multiplier (bossHp.ts:34-88). `report.ts` pins the five original bosses' median HP left (30 seeds) and holds others within 5 points (`BALANCE_RULE`).

**Run time (measured today):** `npm run sim -- --strict` 4.5 s for 42 cells x 30 seeds, exit 0, 42/42 on target. `golden` + `report` + `rng` + `bossHp` tests: 63 pass in about 7 s wall.

**Effects of adding the class:**
1. `randomParty` shuffles **all** class ids, so an 11th id changes every random party (computed: 2p becomes cleric, artificer instead of cleric, warrior). That breaks the pinned medians. Fix: a literal ten-class pool in `parties.ts`.
2. `MEDIAN_DPS` (used only for unknown classes) would drop from 15.6 to 12.4 with a low 11th value. Compute it over the original ten.
3. Golden hashes use `BALANCED_PARTIES` and hash full payload JSON of `combat:boss_damaged` and others (runFight.ts:96-113, 250-270). They stay byte-identical only if new payload fields are added solely when non-default.
4. Items and combos are excluded from the sim (report.ts). `simPlayer` will cast Supply Drop with no effect. Fine.

**Scoring a support class.** Solo DPS misses the 25% party boost. Recommended: `CLASS_DPS.artificer` = measured solo value, plus a boss HP factor `1 + 0.25 x min(1, exposers x 8 / 20)` (1.10 for one, 1.20 for two), derived from the ability's numbers. Count only Artificers whose `ability_1` is unlocked (`getUnlockedAbilities` is available in `initializeCombat`), because guests start at Novice and would otherwise face a tougher boss with no Exposed. Pass it as `exposers` into `computeBossMaxHp`.

**Prototype numbers** (runtime patch, no source edits; script at `C:\Users\Preston\AppData\Local\Temp\claude\s\270842315863\scratchpad\proto.mts`, temporary). Parties: `[paladin, artificer]`, balanced 5 with artificer for rogue, balanced 8 with artificer for sorcerer; 7 bosses x 30 seeds:

| baseDamage | Solo DPS | Cells within 5 points, no factor | With 1.10 factor |
|-----------|----------|----------------------------------|------------------|
| 15 | 6.8 | 16/21 | 20/21 |
| **18** | **8.0** | 20/21 | **20/21** |
| 20 | 9.1 | 20/21 | 19/21 |

The factor does not change the pass count at 18; it moves medians from 3-5 points under target to 1-4 over (mostly closer). With factor at 18: medians 36-41% (2p, target 33), 48-50% (5p, target 48), 56-57% (8p, target 55). Without it: 30-35, 43-44, 51-52. **Recommend `baseDamage: 18`, `role: 'dps'`, the factor.** Limits: no Supply Drop items or combos modelled, wipe and early-kill rates not checked, and the prototype's ranger check read 18.28 against the recorded 18.79. Re-measure with the real code.

**Acceptance band:** `npm run sim -- --strict` stays 42/42 (unchanged parties), golden unchanged, and a new `server/sim/artificer.test.ts`: for the three artificer parties, 30 seeds, median HP left within 5 points of `targetMedian(size,'balanced')`, wipe and early-kill rates <= 10%, with at most a named, documented outlier. Save the table as `60-BALANCE.md`.

Bomb: 100 is about 4-6 basic hits and, at 16.7% of drops, small against boss HP. No sim change needed.

## Q8. UI

| Surface | Change |
|---------|--------|
| `phone/ActionButtons.tsx`, `phone-actions.css` | replace `ItemButtons` with the Items button; keep `data-hint-target="item-bar"` |
| new `phone/ItemsPanel.tsx` | `ui/dialog` (model: `EveryoneList.tsx`, `DialogContent size="sm"`); `ignoreTapsBriefly` and `DOUBLE_TAP_GUARD_MS` from `lib/utils/ignoreTaps.ts`; the row guard after opening is its own timer |
| `phone/YourButtons.tsx:51` | held items only |
| `combat/ItemBar.tsx` | grid, held only; replace the runtime `border-${...}` class (ItemBar.tsx:47) with whole names |
| `BattleScreen.tsx:400-420` | bar position `top-72 left-6` unchanged; check heights 501-600px |
| `useItemStore.tsx` | 7 display entries (`Record<ItemType>`), pendingItem fix, award announcements |
| `DownedOverlay.tsx:13,~80` | new sentences |
| `phone/AvatarGrid` + `phone-avatar.css:101-230` | `repeat(5, minmax(56px,1fr))` and `min 56px` become 6-up flex upright (44px min) and fixed 312px 4-up sideways |
| `styles/retro.css:400-405` | desktop `repeat(5,1fr)` becomes 4 per row, centred; keep the under-700px carousel |
| `classMoves.ts`, `throwArt.ts`, `ClassMoveFx.tsx` | new `EffectId` `claw`, new `ItemFate` `toss` in `FATES` (:100); `PALETTE` gains copper and teal (throwArt test requires grid colours to be in the palette); claw is drawn under Low quality too (`!lowQuality` gate at :~412) and as a still under reduced motion |

Reduced motion rule: `useReducedMotion() || animations === 'reduced'`. lucide `Backpack`, `ScanSearch`, `PackagePlus` exist (checked with `require`).

**Snapshot and e2e impact:**
- Committed screenshot baselines exist only for the home and play screens (`e2e/visual/lobby.visual.spec.ts-snapshots/`). Nothing in this phase should change them.
- `e2e/phone-wide/*` skips unless `E2E_PHONE_WIDE` is set; run locally with `node scripts/e2e/phone-wide.mjs actions avatar`. `actions.spec.ts` asserts six buttons and six `.pa-row` (lines 115-153) and must be updated (four buttons; rows depend on held items).
- `e2e/new-bosses.spec.ts:~801-810` measures the ability caption against `[data-hint-target="item-bar"]`, which on phones will be a single button on the same row upright. Review.
- `e2e/desktop-reference.spec.ts` is local only (`E2E_DESKTOP_REF`). Desktop avatar and battle screens change on purpose, so re-capture, don't compare.

## Q9. Placeholder art

- Existing portraits and sheets are 1024x1024 RGBA (checked warrior and monk headers). No unit test reads image dimensions or alpha; `SpriteCell` and `useSpriteAnimation` build the URL from the class id.
- Commit copies of an existing class's two files (Monk) as `artificer.png` at both paths. Both files are required before the class ships, because the letter fallback draws white on teal (contrast 1.86).
- Add an art-approval `checkpoint:human-verify` that blocks merge. To make forgetting impossible, the art plan's verify step should compare hashes (`artificer.png` must differ from every other class file). Don't put that in the normal test suite, or CI fails until art exists.
- Write `60-IMAGE-PROMPTS.md` in wave 1 so the user can generate in parallel. `scripts/art/prepare_boss_art.py` (magenta removal, despill) is a starting point for cleanup; it is boss-specific, so the sheet needs its own slicing and alignment check. `[ASSUMED]`

## Standard Stack and Don't Hand-Roll

Nothing to install; the Package Legitimacy Audit does not apply.

| Problem | Use, don't build |
|---------|------------------|
| Timed boss effect with refresh, snapshot, expiry | `EffectStore.addDebuff` |
| Damage, phase change, defeat | `CombatManager`'s ability path |
| Reviving | the `completeRevival` body |
| Modal sheet | `ui/dialog` |
| Double-tap protection | `ignoreTapsBriefly` |
| Round button, held tooltip | `RoundButton` |
| Balance measurement | `runFight` / `npm run sim` |

## Architecture: data flow

```
tap item -> use_item -> ItemManager.refusalFor --refused--> game_error{code:item_refused} -> one toast, pendingItem cleared
                              | ok
                              v
                     decrement -> item:used -> apply(CombatManager | AbilityManager | EffectStore)
                                            -> item:effect_applied / combat:* -> ClientEventEmitter -> stores

use_ability(Supply Drop) -> AbilityManager (tier, silence, cooldown, supplyRefusal)
   -> ability:effect_applied{supply} -> ItemManager.supplyDrop -> item:awarded{fromPlayerId} x3
use_ability(Weak Point) -> effect_applied{debuff: exposed} -> EffectStore -> CombatManager reads on each hit
```

## Common Pitfalls

1. **Exposed applied twice** through the bonus hit. Test with Damage Boost active: 100 base, x1.25, +50% must total 187, not 202.
2. **Consensus ultimate boosted** (Correction 1).
3. **Golden hash drift** from an always-present new payload field.
4. **Pinned medians break** because the random pool grew.
5. **One refused item blocks all items** (pendingItem).
6. **Cooldown reset clears teammates' displays** (no playerId filter).
7. **Reconnect inventory wiped** by GamePage's reset effect.
8. **Two toasts**: GamePage plus store for refusals; "Activated!" plus Supply Drop.
9. **Class rejected by the socket schema** though `tsc` is green.
10. **Healer leak**: `role: 'healer'` grants revive (CombatManager.ts:225-227) and changes Special behaviour and the downed banner.
11. **Art placeholder shipped**: nothing automated catches it.

## Suggested waves (non-overlapping files within a wave)

| Wave | Plan | Owns |
|------|------|------|
| 1 | Class registration and its tests | gameEvents (class only), abilityTypes (+`exposed`, `supply`, describeAbility), socket-schemas, avatarImages, placeholders, projectileEmoji, abilityIcons, classMoves (temporary existing effect), bossHp (provisional value, median), useSpecialAttack, contact-sheet words, asyncapi enum, README, count tests |
| 1 | Image prompts | `60-IMAGE-PROMPTS.md` |
| 1 | Sim pool freeze | `server/sim/parties.ts` + test |
| 1 | Persistence test and CI step | new test file, `ci.yml` |
| 2 | Item contracts | itemTypes, new shared messages, gameEvents (events), eventTypes, ClientEventEmitter, useItemStore display map, ActionButtons border map |
| 2 | Field Upgrade | comboTypes, ComboManager |
| 2 | Claw move | classMoves, throwArt, ClassMoveFx, their tests, contact sheet |
| 2 | Avatar grids | AvatarGrid, phone-avatar.css, retro.css, avatar spec |
| 3 | Effect primitives | EffectStore, AbilityManager |
| 3 | Exposed indicator UI | BossDisplay, WarningLine, PhoneBossArea |
| 4 | Combat | CombatManager, combatEffects, bossHp (exposers) |
| 5 | Items server | ItemManager, domains/index, websocket, websocket.handlers |
| 5 | Balance | artificer sim test, `60-BALANCE.md`, constant tuning |
| 6 | Client item plumbing | useItemStore, useAbilities, eventHandlers, GamePage |
| 7 | Phone Items button and panel | ActionButtons, ItemsPanel, YourButtons, phone-actions.css, e2e actions |
| 7 | Desktop bar | ItemBar, BattleScreen if needed |
| 7 | Downed banner and hint text | DownedOverlay, useTutorial |
| 8 | Art drop-in and approval, then walkthrough | images |

ComboManager's `result.damage` change is safe in wave 2 even though `applyComboMultiplier` boosts only from wave 4.

## Environment Availability

| Dependency | Required by | Available | Fallback |
|------------|-------------|-----------|----------|
| Node, Vitest, tsx | all | yes | - |
| Docker (server 29.9.2) | local Postgres test | yes | CI postgres service |
| Image generation | art | user does it (D-21) | placeholders |
| Real phone | UI-SPEC touch checks | user | - |

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (happy-dom default), Playwright for e2e |
| Config | `vitest.config.ts`, `playwright.config.ts` |
| Quick run | `npx vitest run <files for the task>` |
| Full suite | `npm test && npm run check && npm run lint && npm run lint:names` |
| Balance | `npm run sim -- --strict` (30 seeds, about 5 s) |
| Specs | `npm run lint:specs` |

### Requirements to tests
| Req | Behavior | Type | Command (`npx vitest run ...`) | Exists? |
|-----|----------|------|-------------------------------|---------|
| AVAT-02 | registry, schema accepts `artificer`, 11 cells | unit | `shared client/src/components/game/AvatarSelection.phone.test.tsx` | update |
| AVAT-02 | claw move | unit | `client/src/components/game/simple/table` | update |
| AVAT-02 | art approved | manual | checkpoint + hash compare | manual |
| AVAT-03 | Exposed: each path, refresh, ultimate and team attack excluded, no double multiply, snapshot | unit, fake timers | `server/domains/CombatManager.exposed.test.ts server/domains/EffectStore.test.ts server/domains/combatEffects.test.ts` | new + update |
| AVAT-03 | Supply Drop targets, overflow, refusal without cooldown | unit | `server/domains/ItemManager.test.ts server/domains/AbilityManager.test.ts` | update |
| AVAT-03 | chip, warning line, outline | unit | `client/src/components/game/BossDisplay.test.tsx client/src/components/game/phone/WarningLine.test.tsx` | update |
| AVAT-04 | combo triggers for 3 partners, existing priority | unit | `server/domains/ComboManager.test.ts` | update |
| AVAT-04 | tiers unlock abilities | unit | `server/domains/ClassMasteryManager.test.ts` | update |
| AVAT-04 | row persists and reloads | integration | `server/storage.classMastery.pg.test.ts` with `TEST_DATABASE_URL` | new |
| ITEM-05 | each item's effect and every refusal leaves the count | unit | `server/domains/ItemManager.test.ts` | update |
| ITEM-05 | refusal code on the wire, inventory on reconnect | integration | `server/websocket.items.test.ts server/websocket.handlers.test.ts` | new + update |
| ITEM-05 | pendingItem cleared, one toast, cooldown filter | unit | `client/src/lib/stores/useItemStore.test.ts` and `useAbilities` test | new if absent |
| ITEM-05 | panel, desktop bar, banner | unit | `client/src/components/game/phone client/src/components/game/combat/ItemBar.test.tsx` | new + update |
| ITEM-05 | layout at UI-SPEC sizes | e2e, local | `node scripts/e2e/phone-wide.mjs actions avatar` | update |
| ITEM-06 | every registered item can drop; weights | unit | `shared/itemTypes.test.ts` | new |
| Balance | unchanged cells; artificer parties | sim | `server/sim` and `npm run sim -- --strict` | update + new |

### Sampling
- Per task commit: the task's test files.
- Per wave: `npm test && npm run check`.
- Phase gate: full suite, lint, specs, strict sim, phone-wide `actions` and `avatar`, UI-SPEC "Checks that must pass" 1-9 in a walkthrough.

### Wave 0 gaps
- [ ] `shared/itemTypes.test.ts`
- [ ] `server/domains/CombatManager.exposed.test.ts` (use `server/test/bossHarness.ts` for Heisenbug Bomb refusal)
- [ ] `server/storage.classMastery.pg.test.ts` and the CI step
- [ ] `server/websocket.items.test.ts`
- [ ] `server/sim/artificer.test.ts`
- [ ] `ItemBar.test.tsx`, `ItemsPanel.test.tsx`
- No framework install needed.

## Security Domain

| ASVS | Applies | Control |
|------|---------|---------|
| V2 Authentication | no change | - |
| V3 Session | yes | inventory resend only to the token-authenticated socket |
| V4 Access control | yes | class, inventory, targets and damage decided server side; spectators and downed refused |
| V5 Input validation | yes | zod `ClientEventSchemas`; check `itemType` with `Object.hasOwn`, not `in` (websocket.ts:1394 accepts `toString` today, harmlessly) |
| V6 Cryptography | no | - |

| Threat | STRIDE | Mitigation |
|--------|--------|------------|
| Forged damage or recipient | Tampering | no client numbers or targets in `use_item` |
| Item or ability spam | DoS | existing rate limits, inventory count, server cooldown |
| Double use from double tap | Tampering | synchronous check-and-decrement, client pending flag |
| Votes revealed by new events | Info disclosure | new payloads carry ids and counts only |

## Assumptions Log

| # | Claim | Risk if wrong |
|---|-------|---------------|
| A1 | XP and stats from Bomb damage are acceptable | mastery farming via Supply Drop |
| A2 | `revivedBy` is reset between tickets on the client | Revive row wrongly greyed |
| A3 | Boss art cleanup script adapts to class art | extra art-pipeline work |
| A4 | Boss HP factor gated on the unlocked ability is what the user wants | balance feel; review in walkthrough |

## Open Questions (RESOLVED)

**Answers:** 1. Accepted by the user, D-22. 2. Skip offline players, using `lobby.offlinePlayerIds` and not `isPlayerDisconnected`, which turns false once the grace period expires (60-16). 3. 60-15 re-measures with the real code.

1. **AVAT-04 wording** (Corrections 2 and 3). Recommendation: have the user accept "existing schema, proven by a Postgres test; production has sign-in off" before planning closes, and update REQUIREMENTS/ROADMAP text.
2. **Offline allies and Supply Drop.** UI-SPEC says every non-spectator. An offline ally holding few items would absorb gifts. Recommendation: skip disconnected players (`sessionManager.isPlayerDisconnected`), and tell the user.
3. **Balance outlier:** one of 21 prototype cells missed the band. Re-measure with real code, then decide whether to accept it.

## Sources

### Primary (HIGH)
Repository at `15c158ae` (files cited above); `npm run sim -- --strict`, four test files, `drizzle-kit generate` into a scratch directory, and two live GETs to the production auth routes, all run 2026-12-31.

### Secondary / Tertiary
None. No web research was needed.

## Metadata

- Architecture and pitfalls: HIGH (read in code).
- Balance: MEDIUM (prototype).
- UI sizes: not re-measured; UI-SPEC's arithmetic checked only for the phone cell sizes.
- **Valid until:** the cited files change; line numbers are as of `15c158ae`.
