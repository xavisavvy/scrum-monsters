# Architecture Patterns: v6.1 Simple Mode and Content Expansion

**Domain:** Real-time scrum-poker game, subsequent milestone on an existing app
**Researched:** 2026-12-11
**Method:** Direct read of the current tree (server/gameState.ts, server/websocket.ts, server/domains/*, shared/*, client GamePage/BattleScreen/Lobby/TavernScene) plus the v6.0 audit.
**Overall confidence:** HIGH on "where things are today" (read from code), MEDIUM on the recommended designs (judgement, not yet prototyped).

---

## 0. Corrections to the milestone premise (read first)

1. **EstimationManager no longer exists.** Commit `510c23f` ("remove the dead EstimationManager and turn on ticket rewards", merged in `08da616`) deleted `server/domains/EstimationManager.ts`, its tests and `server/errors/EstimationErrors.ts`. The audit text and PROJECT.md still talk about it as present. Live vote, reveal, discussion, the consensus countdown and ticket close all still run in `server/gameState.ts` (about 600 lines, roughly L1116-L1710). "Move ownership to EstimationManager" therefore means: **create a new estimation domain manager and extract that code into it**. It is not a migration into an existing class. `shared/types/EstimationState.ts` is a leftover type that can seed it.
2. `estimation:full_consensus_reached` and `estimation:discussion_ended` are now emitted from `gameState.revealScores` (L1397) and `gameState.completeConsensus` (about L1650). All reward listeners (ProgressionManager, ClassMasteryManager, ComboManager, StatsTracker, CombatManager countdown, the item award in `wireDomains` #6) hang off those events. **This event contract is what makes Simple mode cheap**: the reward side is already decoupled from combat.
3. There are three copies of "start the next level" logic, and one is dead:
   - `websocket.ts:1093` `proceed_next_level`, which is the live one. It resets votes and calls `initializeCombatForCurrentTicket`. It never calls `startVotingPhase`, which is the audit's "timeout only armed for ticket 1" bug.
   - `gameState.completeConsensus` (L1654-1667) pre-creates the next boss.
   - `gameState.proceedNextLevel` (L694) has no production caller.
4. `gameState.startTimer` and `gameState.startGame`/`proceedToNextPhase` (`@deprecated`) are also unused. They can be deleted during the extraction.

---

## 1. Recommended architecture

### 1.1 Shape

```
                       Lobby.gameMode  ('battle' | 'simple', undefined == 'battle')
                                |
   websocket.ts handlers -------+------- thin: validate, auth, delegate
        |                                           |
        v                                           v
  EstimationManager (NEW)  <-- owns round lifecycle: beginRound, castVote, reveal,
        |                      discussion votes, consensus countdown, finalize,
        |                      closeTicket, voting timeout (re-armed per round)
        |
        |  asks the active GameModeProfile for the mode-specific parts
        v
  GameModeProfile  (NEW, server/domains/modes/)
     battleProfile : onRoundBegin -> createBoss + combatManager.initializeCombat
                     onTicketClosed -> boss.defeated, pre-create next boss
     simpleProfile : onRoundBegin -> no boss, no combat
                     onTicketClosed -> no-op
        |
        v
  eventBus (existing domain events: estimation:vote_cast, full_consensus_reached,
            discussion_ended, session:phase_changed ...)
        |
        +--> ProgressionManager / ClassMasteryManager / StatsTracker   (unchanged, vote + consensus XP)
        +--> CombatManager / ComboManager / ItemManager / AbilityManager (combat only; no-op without combat state)
```

The mode is **one flag, resolved in one place (the profile)**. Everything else already degrades correctly when no combat state exists. The remaining `if simple` decisions are enumerated in section 2.

### 1.2 Why a profile and not scattered checks

Combat is initiated from exactly three code paths today: `startBattle` (and `websocket.ts:886`), `proceed_next_level` (`websocket.ts:1129`), and the pre-creation in `completeConsensus`. All three call `createBossFromTickets` and `initializeCombatForCurrentTicket`. Collapse them into `EstimationManager.beginRound(lobbyId, ticketIndex)` and the mode decision happens once, at `profile.onRoundBegin`. This also fixes the timeout bug by construction, because `beginRound` always arms the 3-minute timer.

---

## 2. Question-by-question answers

### (a) Where the mode flag lives, and how Simple mode bypasses combat

**Flag location.** Add an optional field `gameMode?: 'battle' | 'simple'` on `Lobby` (`shared/gameEvents.ts:68`). Optional with `undefined` meaning `battle` keeps Redis-cached lobbies, reconnect snapshots and every existing test valid. Do not put it in `EstimationSettings`: that object is replaced wholesale by `SessionManager.updateEstimationSettings`, and its zod schema defaults fields. Mode is not an estimation setting.

**Wire path** (all compile-checked by the existing parity guards):

| Piece | File | Change |
|---|---|---|
| Type | `shared/gameEvents.ts` | `GameMode` type, `Lobby.gameMode?`, `update_game_mode: (data:{gameMode:GameMode}) => void` in `ClientToServerEvents`; extend `session:settings_updated` payload with `gameMode?` |
| Schema | `shared/socket-schemas.ts` | `UpdateGameModePayloadSchema`, add to `ClientEventSchemas` (the contract test enforces registry coverage) |
| Server | `server/domains/SessionManager.ts` | `updateGameMode(playerId, mode)`: host-only, **only while `gamePhase === 'lobby'`**; optional `gameMode` in `CreateLobbyOptions` |
| Handler | `server/websocket.ts` | `on('update_game_mode')`, mirroring `update_estimation_settings` (L1504); add to `WS_RATE_LIMITS` |
| Client | `LobbySettingsDialog.tsx`, `eventHandlers.ts` (`session:settings_updated` synced-lobby handler at L199) | toggle, apply `gameMode` |

Lock the mode once the first round starts. Switching mid-game would orphan combat state or boss projection.

**Bypass mechanism: `GameModeProfile` (new), not `if (simple)`.** Create `server/domains/modes/index.ts`:

```typescript
export interface GameModeProfile {
  readonly id: GameMode;
  readonly usesCombat: boolean;
  onRoundBegin(lobby: Lobby, ticketIndex: number): void;   // battle: createBoss + initializeCombat; simple: nothing
  onTicketClosed(lobby: Lobby): void;                      // battle: boss.defeated, pre-create next boss
}
export const getModeProfile = (lobby: Lobby): GameModeProfile =>
  lobby.gameMode === 'simple' ? simpleProfile : battleProfile;
```

Typed as `Record<GameMode, GameModeProfile>` so a third mode is a compile error until handled, in the same spirit as the v6.0 class and boss registries.

**The complete list of places that must know about the mode** (anything not here already degrades safely):

| Place | Today | Needed |
|---|---|---|
| `EstimationManager.beginRound` (new) | n/a | calls `profile.onRoundBegin` (replaces `websocket.ts:867-886` and `:1129`) |
| `gameState.completeConsensus` L1601-1667 | **returns early if `!lobby.boss`**, writes `boss.currentHealth`, `boss.defeated`, pre-creates next boss | split: ticket bookkeeping stays in EstimationManager (boss-agnostic); boss mutation moves to `profile.onTicketClosed`. This is the single hardest coupling and is why extraction goes first (see (c)) |
| `gameState.endBattleIfPartyDown` / `checkGameOver` L250-290 | falls back to `lobby.playerCombatStates` when there is no combat state | guard with `profile.usesCombat` so Simple can never reach `game_over` by downed-state |
| `websocket.ts` combat events: `attack_boss`, `use_ability`, `use_item`, `attack_minion`, `revive_start`, `heal_party`, `boss_damage_player`, `attack_player`, `player_projectile` | each independently fails on "combat not active" or phase checks | **one** guard in the `on()` wrapper (L301): a `COMBAT_ONLY_EVENTS` set rejected silently when `getModeProfile(lobby).usesCombat === false`. One check, not nine |
| `wireDomains` #6 (`onDiscussionEndedItems`, `domains/index.ts` ~L452) | awards a combat item to every player on each ticket close | skip when the lobby is Simple. Cosmetic throwables are a separate catalog (see (d)) |
| `ComboManager.handleFullConsensus` (L231) | derives the consensus ultimate from the vote timing and (verify) emits the callout without checking that combat exists | add a `hasCombat(lobbyId)` dep (`!!combatManager.getCombatState`) and bail. `applyComboMultiplier` itself is already null-safe |
| `StatsTracker` / victory card | "Bosses Slain" and damage fields | hide combat fields when `gameMode === 'simple'` (client-side) |

**What needs no change** (verified in code): `CombatManager.handleVoteCast` returns when there is no combat state (so no boss-attack loop, no modifier loop); `handleFullConsensus -> startCountdown` returns when there is no combat state; `ItemManager.useItem` and `AbilityManager` validate combat state; `ProgressionManager.handleVoteCast` and `handleConsensus` and the ClassMasteryManager equivalents award vote XP (10) and consensus XP (50) with no combat dependency. **"No combat XP" is automatic**: `boss_damage` and `revival` XP only come from `combat:boss_damaged` and `combat:player_revived`, which cannot fire without combat.

**Class XP in Simple mode.** `ClassMasteryManager` consensus and vote class XP also keep working. Note the mastery multiplier and class abilities are meaningless there, but XP still accrues toward unlocks used in Battle mode. That is a product decision; flag it (see Gaps).

### (b) Reuse the battle phase sequence or the lobby/tavern scene for voting?

**Reuse the phase sequence on the server, and render a different client screen.**

- Server: Simple mode runs `lobby -> battle -> reveal -> discussion -> next_level -> ... -> victory`, same strings. Reasons:
  - `submitScore` requires `gamePhase === 'battle'`; `revealScores` requires `'reveal'`; `StatsTracker.handlePhaseChange` emits the session summary on `victory`/`game_over`; reconnect snapshots, `session:phase_changed`, the voting timeout, the host force-reveal and `advancePhaseNow` all key off these strings.
  - Reusing the `lobby` phase for voting would collide with ready toggles, `lobby_emote` (guarded on `'lobby'`), settings and ticket editing, and would require re-keying every one of the guards above.
  - Do **not** rename `'battle'` (wire contract, 88-event parity map). Treat it as "round in progress". Add a code comment, not a new phase.
- Client: `GamePage.tsx` L298-355 sends all non-lobby phases to `BattleScreen`. Add a branch `currentLobby.gameMode === 'simple'` that mounts a new `SimpleTableScreen` instead. It reuses:
  - `TavernScene` (the R3F backdrop; avatars are DOM sprites, not 3D),
  - `LobbyAvatar` (already extracted in v6.0, MAINT-13),
  - `ScoreSubmission` (card deck) and `Discussion` (vote grid, finalize),
  - `TimerDisplay`, `MusicControls`, and the victory / next_level / game_over panels.
- **Prerequisite on the client:** victory, next_level and game_over currently live inline in `BattleScreen.tsx` (switch cases at L415, L602, L723). The milestone already plans "victory screen promoted to its own phase". Do that extraction **before** the Simple screen so both screens share one `VictoryScreen`/`NextLevelScreen`/`GameOverScreen` instead of a copy.

**Round table and cards: no new server state.**
- Seat = index of the player among non-spectator `lobby.players` (the array order is server-defined and identical on every client, so reconnect-safe). A pure helper `getSeatPosition(index, count, tableCenter, radius)` goes beside `avatarPlacement.ts`.
- "Card played": `hasSubmittedScore` is already public and the `estimation:vote_cast` bridge sends a value-masked copy, so a face-down card appears when `hasSubmittedScore` flips. On `estimation:votes_revealed` the card flips. Scores are already redacted by `redactLobbyForWire` during `SECRET_SCORE_PHASES`, so secrecy needs no new work.
- Spectators stand around the table (they cannot vote); they may throw (see (d)).
- Avatar movement: the `lobby_player_pos` handler is not phase-gated by `'lobby'` in the server the way emotes are; but in Simple mode avatars are seated, so `useLobbyMovement` and the PlayerController must not mount. This also sidesteps the open "remote avatar jump/movement sync" TODO.

### (c) Must EstimationManager ownership land BEFORE Simple mode? Safest order

**Yes: land the extraction first, but scope it to a behavior-preserving seam, not a redesign.** Reasons, in priority order:

1. `completeConsensus` hard-requires `lobby.boss` (L1603) and mutates it. Making Simple mode work **without** extraction means either a fake boss (leaks into `battle_started`, `BossDisplay`, `bossesDefeated` stats) or boolean checks inside a 100-line private method.
2. Simple mode needs the round-begin and ticket-close seams (section 1.2). Those do not exist yet; they are duplicated in three places. Building the mode flag on top of three copies triples the chance of a missed path.
3. The 3-minute timeout fix and the dead-code removal (`proceedNextLevel`, `startTimer`, `startGame`) are free by-products of the same extraction.
4. Risk containment: the extraction has strong existing coverage (`gameState.voteCast.test.ts`, `gameState.consensusRewards.test.ts`, `gameState.discussionFinalize.test.ts`, `battleCompleteNoDiscussion.test.ts`, `websocket.handlers.test.ts`, plus the characterization suite). Doing it **before** adding a second mode means a regression is attributable to the extraction alone.

**Safest extraction order (each step independently shippable and green):**

1. Characterization pass: add a test for ticket 2+ voting timeout (currently untested and broken) and for `proceed_next_level` end to end. These are the missing gates.
2. Create `server/domains/EstimationManager.ts` as a **thin owner** of per-lobby round state (`votingTimeouts`, `consensusCountdownIntervals`, `votingStartedAt`). Move, in this order: voting timeout (`startVotingPhase`, `handleVotingTimeout`, `forceVotingProgression`) -> `submitScore` / `checkVotingCompletion` -> `revealScores` + `emitRevealCascade` -> discussion (`updateDiscussionVote`, `checkDiscussionConsensus`, countdown, `manualAdvancePhase`, `hostFinalizeEstimate`) -> `completeConsensus`.
3. Introduce `beginRound` and route `start_battle` and `proceed_next_level` through it. This is the step that re-arms the timeout for every ticket.
4. Only then introduce `GameModeProfile` and split the boss mutation out of ticket close.
5. `gameState.ts` keeps lobby/player/phase-projection duties and calls `estimationManager` through `wireDomains`-style injected deps (the MAINT-03 factory pattern), not module singletons, so tests can construct it.

**Do not** reintroduce the old parallel model (`EstimationState` with a `votes` Map as a second source of truth). The lobby's `player.currentScore` / `hasSubmittedScore` stay the vote store (they are the wire shape, redacted by `redactLobbyForWire`, and persisted in Redis). The manager owns the **lifecycle**, not a second copy of the votes. This is exactly the failure that produced INT-1.

The audit's smaller items (all-'?' discussion with spectator host, mid-battle join jumping a lobby to discussion, the unreachable `GameState.removePlayer` host transfer) sit in the same code. Fix them inside the extraction phase, since they are easier once the code has one owner.

### (d) Throw events: server-authoritative vs client-only

**Recommendation: a thin server-authoritative event; keep cosmetics client-only.**

The "most thrown at" stat makes the count a game fact that appears on a shared victory card, so it cannot be a client claim. The existing `player_projectile` handler (`websocket.ts:1066`) is the wrong base: it is battle-only, unvalidated, unrate-limited, relays raw coordinates and keeps no stat. Do not reuse it.

| Direction | Event | Payload | Notes |
|---|---|---|---|
| client -> server | `throw_item` | `{ targetId: string; throwableId: ThrowableId }` | schema in `ClientEventSchemas`; **no coordinates**, the client computes positions from seats |
| server -> clients | `simple:item_thrown` | `Sequenced<{ throwId: string; fromId: string; targetId: string; throwableId: ThrowableId }>` | bridged from domain event `simple:item_thrown`; add to `_BRIDGE_COVERAGE` and the `ServerToClientEvents` parity map |

Server handling (new `server/domains/` code, or a small `ThrowManager`; do not put it in `ItemManager`):
- Reject unless `getModeProfile(lobby).id === 'simple'`, phase `battle`/`reveal`/`discussion`/`next_level` (any phase where the table is shown), target is a seated non-spectator player in the same lobby, and `target !== from`.
- **Rate limit** with the existing `SocketRateLimiter`/`TokenBucket` by adding `throw_item: { capacity: 5, refillPerSec: 1 }` to `WS_RATE_LIMITS` (`websocket.ts:48`). That is per socket per event and costs one line. Add a per-pair cap (e.g. max 1 throw/second at one target) in the manager if griefing a single player is a concern.
- On accept: emit `simple:item_thrown` on the eventBus (the `ClientEventEmitter` bridge sequences it so reconnect replay works), and bump counters.
- **Counters:** extend `SessionSummary` (`shared/statsTypes.ts`) with `throwsMade` and `timesThrownAt`, tracked in `StatsTracker` by subscribing to `simple:item_thrown`. "Most thrown at" is derived when `stats:session_summary` is built, and is shown on the victory card. Live in-round tallies are a client-side count of events it saw (a cosmetic, never authoritative).
- **Splat stain** and the flight animation are client-only, driven by `simple:item_thrown`: a map `targetId -> {until, color}` cleared by `setTimeout`, rendered by `SimpleTableScreen`. The server never tracks stain state, so nothing to reconcile on reconnect (a stain a reconnecting client misses is harmless).
- **Throwables are a new catalog**, `shared/throwableTypes.ts` (`Record<ThrowableId, {emoji, splatColor, label}>`), unlimited with the rate limit, no inventory. Do not reuse `ItemType`/`ITEM_DEFINITIONS`: those are combat consumables with effect semantics (`heal`/`buff`/`shield`) and `wireDomains` #7 acts on them.

### (e) New bosses, new class, and reanimation

**New bosses** are close to a one-file change by v6.0 design, with one caveat.

| Step | File | Notes |
|---|---|---|
| 1 | `server/domains/boss-ai/types.ts` `BossType` union | add members |
| 2 | `server/domains/boss-ai/boss-definitions/<newBoss>.ts` | export a `BossBehavior` (sprite, name, description, patterns, phase messages) |
| 3 | `.../boss-definitions/index.ts` `BOSS_BEHAVIORS` | `Record<BossType, BossBehavior>` makes a missing entry a compile error; `SPRITE_TO_BOSS_TYPE` is derived |
| 4 | client assets | `client/public` sprite; `BossDisplay.tsx` and `utils/BossTools.tsx` hold per-boss presentation (grep for `scope-creep-beast`) |

`gameState.createBossFromTickets` (L1054) picks uniformly from `Object.values(BOSS_BEHAVIORS)`, so new bosses appear in rotation automatically. Decide deliberately whether new bosses should be in the random pool or gated (e.g. by ticket index); otherwise a test lobby gets them immediately.

**Caveat on "own AI":** `PatternAction.specialType` (`spawn_minion | heal | buff | debuff`) exists in `boss-ai/types.ts`, but `CombatManager.performBossAttack` (L1007) only consumes `AttackPattern` (`selectNextAction`, telegraph, damage to targets). If the new bosses need mechanics beyond "pick pattern, hit targets" (summons, self-heal, damage immunity phases), the hook point is `performBossAttack` plus an optional `BossBehavior.onPhaseEnter`/`onAction` callback. This is a feasibility question for phase research, not a given.

**New class** is a compile-checked fan-out. Adding a member to `AvatarClass` (`shared/gameEvents.ts:166`) forces entries in each `Record<AvatarClass, ...>`:

| Registry | File |
|---|---|
| `AVATAR_CLASSES` (stats, role, baseDamage, icon; `role` drives healer eligibility) | `shared/gameEvents.ts:689` |
| `CLASS_ABILITY_CONFIGS` | `shared/abilityTypes.ts:61` |
| `CLASS_ABILITIES` (mastery unlock defs) | `shared/classMasteryTypes.ts:77` |
| `CLASS_COMBOS` triggers (optional, array, not a Record, so nothing forces it) | `shared/comboTypes.ts:73` |
| zod enum | `shared/socket-schemas.ts:47` `AvatarClassSchema`. **Hand-maintained, not derived**: this is the one silent drift risk. Derive it from `Object.keys(AVATAR_CLASSES)` as part of this work |
| client: sprite sheets and selection | `client/src/lib/avatarImages.ts`, `AvatarSelection.tsx`, `CharacterDetailsPanel.tsx`, `SpriteRenderer.tsx`; `PlayerController.tsx` has an `'oathbreaker'` special case worth checking for per-class behavior |

New abilities with an existing `effectType` (`damage`, `heal`, `buff`, `shield`, `debuff`, `taunt`) need no wiring beyond the config, because `wireDomains` #9 interprets `ability:effect_applied` by effect type. A **new effect type** needs a new branch in `onAbilityEffectApplied` and a member of `AbilityEffectType`. **New items** (`ItemType`) need `ITEM_DEFINITIONS` plus, if the effect type is new, a branch in `onItemEffectApplied` (#7), which only knows `heal`, `buff` (hard-coded to `damage_boost`) and `shield`.

**Spectator boss reanimation fits CombatManager as a new owned operation, not a revive of the heal path.**

Current dead-boss guards (all intentional, keep them):
1. `gameState.attackBoss` L1754: returns null when `lobby.boss.defeated || currentHealth <= 0`.
2. `CombatManager.applySpectatorHealToBoss` L546: returns `{healAmount: 0}` when `boss.hp <= 0`.
3. `performBossAttack` L1022 and `scheduleNextAttack` L1273: stop when `boss.hp <= 0`, and `applyBasicDamageToBoss` clears `attackTimerHandle` on defeat. **The attack loop is dead after a defeat and must be restarted explicitly.**

Design:
- `CombatManager.addReanimationCharge(lobbyId, spectatorId)` and `CombatManager.reanimateBoss(lobbyId)`, next to `applySpectatorHealToBoss`. Charge state (`reanimationProgress`, `reanimationCount`) lives on `BossCombat` in `CombatManager`, so **CombatManager remains the single boss-HP owner** (MAINT-05).
- Input: reuse the spectator `attack_boss` click. In `gameState.attackBoss`, check "spectator and boss dead" **before** guard #1 and route to `addReanimationCharge`; otherwise guard #1 stays as is for voters. No new client event is required. (A dedicated `reanimate_boss` event is the alternative if a hold-to-channel UX like revival is wanted; it can mirror the `revivalSessions` + 100 ms interval pattern at CombatManager L1564-1790.)
- Completion: threshold scaled by spectator count. On completion set `boss.hp = floor(maxHp * 0.25)` (a design number), recompute `currentPhase` via `BossAI.checkPhaseTransition` (and reset the BossStateMachine so it can transition again), clear `isEnraged` as appropriate, call `startBossAttackLoop` (the loop is dead), emit `combat:boss_reanimated` and `combat:boss_reanimation_progress`.
- Projection: gameState copies `boss.hp` to `lobby.boss.currentHealth` and **clears `lobby.boss.defeated`** (the audit INT-3 lesson: the projection is derived, never authoritative).
- Allowed only while `gamePhase === 'battle'`. After reveal/discussion the ticket is being closed; reanimating then would resurrect a boss the estimate already finished. Verify (research flag) whether combat loops actually stop on `battle -> discussion`; `handleBattleComplete` (L716) clears timers, but only on the team-attack path, so the boss may keep attacking through discussion today.
- Side effects to handle: `StatsTracker.handleBossDefeated` and `gameplayMetrics` count `combat:boss_defeated` and already note re-emit hazards (`gameplayMetrics.ts:22`). A reanimate-then-redefeat double counts "Bosses Slain". Prefer counting at ticket close, which also fixes the audit's "Bosses Slain 0" item.
- Minion rule: `handleSpectatorSwitchToVoter` kills the spectator's minion on a team switch; reanimation only involves spectators and should not interact with minions.

### (f) Where crit / dodge / cooldown / slow consumers belong

Root cause: the buff store (`activeBuffs`, `activeDebuffs`, `addBuff`, `getShieldAbsorption`, ...) is **module-private inside `server/domains/index.ts`** (L190-340). The managers that would consume it (CombatManager, AbilityManager) cannot see it. Shield already works because CombatManager takes a `damageInterceptor` dep. Generalize that pattern.

**Step 1: extract the store.** Move the buff and debuff maps into `server/domains/EffectStore.ts` (a class with `add/remove/get/cleanup`, constructed once in `index.ts` and passed into `wireDomains` ctx). Behavior-preserving; keeps the `wireDomains` closure tests working by passing the store in the context.

**Step 2: inject narrow read interfaces**, each consumed at the point where the number is computed:

| Effect | Consumer | Exact spot | Mechanism |
|---|---|---|---|
| `crit_boost` | `CombatManager` | `applyBasicDamageToBoss` (damage computed ~L582) and `applyAbilityDamageToBoss` (L1835) | new dep `getCritChance(lobbyId, playerId)`; roll once per hit, multiply (e.g. x2), add `isCrit?: boolean` to `combat:boss_damaged` (`eventTypes.ts:165` and the wire event) so `FloatingDamage` can show it. Note damage-boost is applied as a **second** hit through the `combat:boss_damaged` hook (`wireDomains` #8). Crit must multiply the base hit **before** the event, or it will not compound through that hook correctly |
| `dodge` | `domains/index.ts` `damageInterceptor` | the existing closure at L112-142, **before** `reduceShield` | roll dodge; on success emit new `combat:player_dodged`, skip `applyFn`. Every player-damage path already funnels through `applyDamageToPlayer` (`bossDamagePlayer`, boss attacks, minions), so this is the one correct choke point |
| `cooldown_reduction` | `AbilityManager` | `useAbility` step 7 (`startCooldown(... abilityDef.cooldownMs)`, L119) and the `ability:cooldown_started` emit (L131) | new dep `getCooldownMultiplier(lobbyId, playerId)`; compute the effective duration once and use it for both the stored state and the emit, so the client `AbilityButton` countdown matches |
| `attack_slow` | `CombatManager` | `scheduleNextAttack` (L1261) | new dep `getBossAttackSlow(lobbyId)`; multiply `interval`. Do not change telegraph durations |

**Data bug to fix at the same time:** Aura of Dread is configured `power: 0` (`abilityTypes.ts`, oathbreaker ability_2) and `addDebuff` stores `payload.value`, so even a perfect consumer would slow by 0. Give it a real value (percentage slow, e.g. 40 = +40% attack interval) and define the unit in `AbilityDefinition`. `ActiveBuff.buffType` typing and the `BuffType` union in `shared/abilityTypes.ts` already include `crit_boost`, `dodge`, `cooldown_reduction`, so no new types are needed for the buffs.

The v6.0 audit also lists "Divine Intervention replaces a stronger Holy Shield"; `addBuff` already got a keep-the-bigger-shield fix (`435e365`), so that item is likely resolved and just needs the live re-check.

---

## 3. Component inventory

### New

| Component | Path | Responsibility |
|---|---|---|
| EstimationManager | `server/domains/EstimationManager.ts` | round lifecycle: begin, vote, reveal, discussion, consensus, close, timeout (all re-armed per round) |
| GameModeProfile | `server/domains/modes/{index,battleProfile,simpleProfile}.ts` | the one place that knows what a mode does at round begin and ticket close |
| EffectStore | `server/domains/EffectStore.ts` | buff/debuff state formerly private to `index.ts` |
| ThrowManager (or section in StatsTracker) | `server/domains/ThrowManager.ts` | validate throws, emit `simple:item_thrown`, feed stats |
| Throwable catalog | `shared/throwableTypes.ts` | `ThrowableId`, emoji, splat color |
| Boss definitions (2) | `server/domains/boss-ai/boss-definitions/*.ts` | behaviors |
| Class definitions | entries in the four shared registries | see (e) |
| SimpleTableScreen | `client/src/components/game/SimpleTableScreen.tsx` | tavern backdrop, seats, card display, throw UI, splat layer |
| `getSeatPosition` | `client/src/components/game/avatarPlacement.ts` (add) | seat geometry |
| VictoryScreen / NextLevelScreen / GameOverScreen | `client/src/components/game/` | extracted from `BattleScreen.tsx` (shared by both modes) |

### Modified

| Component | Change |
|---|---|
| `shared/gameEvents.ts` | `GameMode`, `Lobby.gameMode`, `update_game_mode`, `throw_item`, `simple:item_thrown`, `combat:boss_reanimated`, `combat:boss_reanimation_progress`, `combat:player_dodged`, `AvatarClass` member, `battle_started` boss made optional (check L396) |
| `shared/socket-schemas.ts` | three new payload schemas; `AvatarClassSchema` derived |
| `shared/statsTypes.ts` | `throwsMade`, `timesThrownAt` |
| `server/gameState.ts` | lose the estimation code (about 600 lines); keep lobby/player/phase projection; `attackBoss` reanimation branch |
| `server/websocket.ts` | `start_battle`/`proceed_next_level` call `beginRound`; `COMBAT_ONLY_EVENTS` guard in `on()`; new handlers; `WS_RATE_LIMITS` |
| `server/domains/index.ts` | EffectStore, dodge in interceptor, skip item award in Simple, new deps |
| `server/domains/CombatManager.ts` | crit and slow deps, reanimation, `isCrit` on boss_damaged |
| `server/domains/AbilityManager.ts` | cooldown multiplier |
| `server/domains/ComboManager.ts` | `hasCombat` guard on consensus ultimate |
| `server/domains/SessionManager.ts` | `updateGameMode`, create option |
| `server/events/ClientEventEmitter.ts` | `_BRIDGE_COVERAGE` entries for each new bridged event |
| `server/domains/StatsTracker.ts` | throw counters; boss-defeat counting moved to ticket close |
| `client/src/pages/GamePage.tsx` | mode branch to `SimpleTableScreen` |
| `client/src/components/game/LobbySettingsDialog.tsx` | mode toggle |
| `client/src/lib/socket/eventHandlers.ts` | new synced handlers |
| `client/src/components/game/BattleScreen.tsx` | shrinks (phase panels extracted) |

---

## 4. Data flow changes

**Round start (both modes):** `start_battle` or `proceed_next_level` -> `EstimationManager.beginRound(lobbyId, ticketIndex)` -> reset votes, set `votingStartedAt`, **arm 3-minute timeout** -> `profile.onRoundBegin` (battle: create boss, `combatManager.initializeCombat`, copy HP to projection; simple: nothing) -> `session:phase_changed` / `battle_started` / `session:game_reset`.

**Vote -> XP (unchanged, now mode-independent):** `submit_score` -> `EstimationManager.castVote` -> `estimation:vote_cast` -> Progression / ClassMastery / Stats award vote XP. CombatManager sees the event and does nothing without combat state.

**Reveal -> consensus -> ticket close:** `revealScores` -> `estimation:full_consensus_reached` -> consensus XP, class XP (combo ultimate and countdown only if combat). Ticket close -> `estimation:discussion_ended` -> items awarded only in Battle -> `profile.onTicketClosed` -> `session:phase_changed`.

**Throw (Simple only):** client `throw_item` -> rate limit -> validate -> `simple:item_thrown` on the eventBus -> bridge -> all clients animate flight and splat; StatsTracker increments counters -> session summary carries `timesThrownAt` -> victory card.

**Reanimation (Battle only):** spectator `attack_boss` on a dead boss -> `CombatManager.addReanimationCharge` -> progress events -> on threshold `reanimateBoss` -> HP, phase, attack loop restart, projection sync -> `combat:boss_reanimated`.

---

## 5. Patterns to follow

- **Registry-first fan-out** (v6.0 pattern): `Record<Union, Def>` so missing entries fail the build. Use it for `GameMode`, `ThrowableId`, `BossType`, `AvatarClass`.
- **Interceptor/dep injection for cross-manager reads** (the `damageInterceptor` precedent) instead of importing singletons or reading `index.ts` module state.
- **Projection, not truth**: `lobby.boss.*` and `lobby.playerCombatStates` are copies of CombatManager state; every change to combat state must re-sync them (INT-3).
- **Compile-checked contracts**: every new wire event needs a `ServerToClientEvents` entry, a `_BRIDGE_COVERAGE` entry (if bridged) and, for client events, a `ClientEventSchemas` entry. The existing guards catch omissions.
- **Characterization before extraction**: add tests for the code you are about to move, run them green before and after.

## 6. Anti-patterns to avoid

- **A fake boss in Simple mode.** Leaks into stats, `battle_started`, BossDisplay and metrics.
- **`if (lobby.gameMode === 'simple')` in managers.** Use the profile (round seams) and "no combat state" (event listeners). Reserve explicit checks for the three listed exceptions (item award, combo ultimate, `COMBAT_ONLY_EVENTS`).
- **A second vote store in the new manager.** That is the INT-1 failure mode. Lifecycle only.
- **Reusing `player_projectile` or `ItemManager` for throws.** Wrong phase gate, no validation, wrong semantics.
- **Renaming `'battle'`.** Wire contract churn for no behavioral gain.
- **Letting a client send throw coordinates.** Positions derive from seats; accept only `{targetId, throwableId}`.
- **Resurrecting a boss from `applySpectatorHealToBoss`.** Keep "heal can't revive" as an invariant; reanimation is a separate, explicit operation.

---

## 7. Suggested build order (with dependencies)

| # | Phase | Depends on | Notes |
|---|---|---|---|
| 1 | **Estimation extraction + timeout re-arm** (new EstimationManager, `beginRound`, delete dead `proceedNextLevel`/`startTimer`/`startGame`, fold the discussion soft-lock oddities) | none | Gate: added characterization tests for ticket 2+ timeout and `proceed_next_level`. Biggest risk item; do it alone |
| 2 | **Effect consumers** (EffectStore extraction, crit, dodge, cooldown, slow, Aura of Dread `power`) | none (touches CombatManager/AbilityManager/`index.ts`); can overlap with 1 only if 1 stays out of `index.ts` | Prerequisite for any new class/ability that uses these effects |
| 3 | **Client phase-panel extraction** (VictoryScreen, NextLevelScreen, GameOverScreen out of `BattleScreen`; this is the milestone's "victory as own phase" item) | none | Prerequisite for the Simple client |
| 4 | **Game mode flag and profile, server only** (`gameMode`, `update_game_mode`, `GameModeProfile`, `COMBAT_ONLY_EVENTS`, combo/item guards, `boss` optional) | 1 | Verify headlessly: a Simple lobby votes through 2 tickets with zero `combat:*` events, vote and consensus XP awarded, no `boss` in payloads, timeout fires on ticket 2 |
| 5 | **Simple mode client** (settings toggle, `SimpleTableScreen`, seats, face-down and flipped cards, reuse of Discussion and the shared phase panels) | 3, 4 | |
| 6 | **Throwing** (throwable catalog, `throw_item`, `simple:item_thrown`, rate limit, stats, splat layer, "most thrown at" on the victory card) | 4, 5 | |
| 7 | **New bosses** (registry entries, assets, any special-action hooks) | none; best after 2 | Independent of the Simple track, can run in parallel with 5/6 |
| 8 | **New class, abilities, items** | 2 | Uses the new effect consumers; touches four shared registries and client assets |
| 9 | **Spectator reanimation** | 7 (so it is tested on more than one boss), 2 | CombatManager changes; coordinate with 1 on the `gameState.attackBoss` branch |
| 10 | **Live-bug sweep and small debt** (mid-battle join, remote avatar sync, MaxListeners warning, banner overlap, duplicate `removePlayer`) | after 1 for the join bug | The remote-avatar sync item is removed as a concern for Simple mode (seated), but remains for Battle |

**Parallelism:** after 1, two tracks are independent: Simple (3, 4, 5, 6) and Content (2, 7, 8, 9). The shared files to coordinate are `server/domains/index.ts` (2 and 4), `shared/gameEvents.ts` (everything), and `websocket.ts` (1, 4, 6, 9).

## 8. Research flags for phases

| Phase | Flag |
|---|---|
| 1 Estimation extraction | **Deeper phase research and test-first.** 600 lines of timing-sensitive code (timers, countdown, host overrides) with several unexplored live oddities |
| 4 Mode flag | Standard patterns once 1 is done; confirm `battle_started` typing change and Redis rehydration of a lobby with no `gameMode` |
| 6 Throwing | Standard; decide product rules (can spectators throw, self-throw, per-target cap, which phases) |
| 7 Bosses | **Needs research** if bosses need mechanics beyond pattern tables (`specialType` is unused by `performBossAttack`) |
| 9 Reanimation | **Needs research**: whether combat loops stop when the phase leaves `battle`; BossStateMachine reset semantics after a phase 3 boss is revived; double-count of boss defeats |
| 2 Effect consumers | Standard; the only subtle part is crit versus the damage-boost second hit ordering |
| 8 Class | Standard but wide; derive the zod enum from the registry |

## 9. Scalability considerations

| Concern | Now (small lobbies) | Notes |
|---|---|---|
| Throw event volume | rate limit 5 burst / 1 per second per socket; lobby size is single digits | trivial bandwidth; the sequencer handles ordering |
| Simple mode CPU | lower than Battle (no boss loop, no modifier loop, no minion loop) | an improvement, not a cost |
| Server state | EstimationManager holds a timeout and an interval per lobby | cleaned on `session:lobby_destroyed` like the other managers; add it to `wireDomains` teardown |

## 10. Gaps and open questions

- Product call: does Simple mode feed **class mastery XP** (it will by default, since vote and consensus class XP are combat-independent)? Does it count for lifetime stats and persistence the same as Battle?
- Product call: may spectators throw, and may anyone throw at themselves?
- Whether `ComboManager.handleFullConsensus` actually emits its callout without combat state was read but not executed; confirm with a Simple-lobby test in phase 4.
- Whether the boss attack loop keeps running during `discussion` in Battle today (unverified; affects reanimation timing and possibly existing behavior).
- The exact 25% reanimation HP, charge threshold, and crit multiplier are design numbers, not researched facts.
- `client/src/components/game/Lobby.tsx` is still 1768 lines; the seating logic must not be added there. It lives in the new screen.

## Sources

All findings are from direct code reading of this repository on 2026-12-11 (HIGH confidence for current-state claims). Files read: `CLAUDE.md`, `.planning/PROJECT.md`, `.planning/milestones/v6.0-MILESTONE-AUDIT.md`, `.planning/STATE.md`, `.planning/codebase/ARCHITECTURE.md` (dated 2026-02-01, partly stale), `server/gameState.ts`, `server/websocket.ts`, `server/websocket.handlers.ts`, `server/domains/{index,CombatManager,AbilityManager,ComboManager,ItemManager,ProgressionManager,StatsTracker,SessionManager}.ts`, `server/domains/boss-ai/**`, `server/events/ClientEventEmitter.ts`, `server/middleware/socketRateLimiter.ts`, `shared/{gameEvents,socket-schemas,abilityTypes,classMasteryTypes,comboTypes,itemTypes,progressionTypes,statsTypes}.ts`, `client/src/pages/GamePage.tsx`, `client/src/components/game/{BattleScreen,TavernScene,Lobby,LobbyAvatar,avatarPlacement}.tsx`, git log for commits `510c23f`, `08da616`.
