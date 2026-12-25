# Phase 59: New Bosses (Heisenbug and Meeting Lich) - Research

**Researched:** 2026-12-25
**Domain:** Server-authoritative combat mechanics, boss selection, round start, client battle UI (existing TypeScript / Socket.IO codebase)
**Confidence:** HIGH for code paths, MEDIUM for design recommendations, LOW for tuning numbers until simulated

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Heisenbug: phase-out
- **D-01:** While phased out, Heisenbug takes no damage. Basic attacks and damage abilities show a miss, and **an ability cast in the window still goes on cooldown**.
- **D-02:** Each phase-out lasts **3 seconds, about every 15 seconds**, at every HP phase. A warning comes before each one.
- **D-03:** The sprite glitches and fades to see-through, with a "Phased out Ns" label by the HP bar in the style of the existing "Slowed" chip. Hits show "MISS". Reduced animations skips the flicker but keeps the fade and label.
- **D-04:** Heisenbug does not attack while phased out. Both sides pause.
- **D-05:** **The consensus team attack always lands.** It snaps Heisenbug back and hits in full.
- **D-06:** Every Heisenbug attack that picks targets picks them at random, never by threat.

#### Meeting Lich: silence and Drained
- **D-07:** Silence hits **1 random player, or 2 in its last HP phase**. Never the whole team by design.
- **D-08:** Silence blocks **abilities only, for 5 seconds**. Ability buttons lock with a countdown. Basic attacks, items, reviving, voting and chat keep working.
- **D-09:** The second debuff is **Drained**: affected players deal about 25% less damage for a few seconds (meeting fatigue).
- **D-10:** Both are warned first. Shadow Step's dodge chance applies to them too. Otherwise they wear off; healing does not remove them, and there are no new controls.
- **D-11:** Meeting Lich mixes threat, random and whole-team targeting for its ordinary attacks, like the existing bosses.

#### Gate and appearance
- **D-12:** Both unlock from **ticket 3 of the session** (tickets 1 and 2 always use the original five). Team level plays no part, so guests see them too.
- **D-13:** Once unlocked, every boss has the same odds.
- **D-14:** **No boss appears on two tickets in a row.** Applies to all bosses, on every ticket.
- **D-15:** The **first time each new boss appears in a session**, a full intro card (name, art and a one-line hint about its mechanic) shows for about **3 seconds before the round timer starts**, so no voting time is lost. Players can tap it away. Later appearances have no card.

#### Art and text
- **D-16:** **Claude writes image prompts, the user generates the images** in a tool of their choice and picks favorites. Claude then cleans up, resizes and adds them. This is a blocking human checkpoint; plan the server work so it doesn't wait for art.
- **D-17:** Match the current boss paintings: detailed pixel-art style, transparent background, 1024x1024.
- **D-18:** **Heisenbug:** a huge moth-beetle breaking into pixels and duplicate afterimages, with red and green test marks flickering on its shell. Lair: a broken test lab with half-loaded walls.
- **D-19:** **Meeting Lich:** an undead executive. A skeletal lich in a tattered suit and crown, with a headset, a gavel staff and floating calendar invites. Lair: a crypt boardroom with an endless table.
- **D-20:** Each new boss gets its own lair background (four new images in total). The user approves all four before merge.
- **D-21:** **Victory lines for all seven bosses**, 2 or 3 each, in dry office humor (example: "Closed: could not reproduce."). They replace the generic "Boss Defeated!" text. No defeat lines.

- **D-22:** **The intro card must not read like AI-written copy** (user, 2026-12-25). It says what the boss does, in the plain words a teammate would use.
  - Banned: em dashes; "not X, but Y" and "it's not just X"; groups of three; rhetorical questions; one-word dramatic sentences; stock fantasy hype ("Beware", "unleash", "lurks", "emerges from the shadows", "prepare yourself"); puns that explain themselves; exclamation marks; emoji; a tagline or subtitle under the name.
  - Shape: the boss name, then one or two short sentences. One must state the mechanic plainly.
  - **Use allegory where it helps** (user, 2026-12-25): the boss stands for a real work problem, so the other sentence can describe it as that problem. Let the reader make the link; never explain it. Leave it out when it makes the mechanic harder to follow. The same goes for victory lines.
  - Drafts: Heisenbug, "It stops happening whenever someone looks. Attacks miss while it's gone." Meeting Lich, "This meeting ended years ago and nobody left. Its silence locks your abilities for 5 seconds."
  - The user approves the final wording along with the art. The same bans apply to the victory lines (D-21), which may still be jokes.

### Claude's Discretion
- Drained's duration, how often the Lich uses each debuff, and warning lengths. Keep warnings around 2 seconds.
- The rest of each boss's attack list. The existing shape is 9 patterns, 3 per HP phase.
- What happens to an attack already warned when a phase-out begins, and to projectiles in flight. It must be consistent and never hit players during the window.
- Whether spectators can heal Heisenbug during a phase-out.
- Draft wording of victory lines, hints and labels (within D-22), and the look of the silence and Drained icons (fit them into the existing buff row).
- HP and damage numbers, tuned with the simulator.

### Deferred Ideas (OUT OF SCOPE)

- Defeat lines per boss, for when the team loses (considered, not chosen).
- Unlocking bosses by team level (considered, not chosen).
- Healing abilities that remove debuffs (considered, not chosen).

### Specific Ideas (from CONTEXT.md)

- Victory line tone (user, 2026-12-25): **epic funny**. Treat an office problem with the weight of a legend, told deadpan, within D-22.
- Draft victory lines, shown to the user; final wording still needs approval:
  - Bug Hydra: "The last head was a duplicate ticket." / "Fixed. Nobody has checked what the fix broke."
  - Sprint Demon: "The sprint ended. The leftovers moved to the next one." / "It burned for two weeks. The burndown chart never moved."
  - Deadline Dragon: "Shipped with four minutes to spare." / "For the first time in recorded history, the date did not move."
  - Tech Debt Golem: "Someone finally deleted the file called temp_final_2." / "The shortcut from three years ago is paid off."
  - Scope Creep Beast: "One of you said no in a meeting. Songs will be written." / "The one small extra request got its own ticket."
  - Heisenbug: "Closed: could not reproduce." / "It went away when we added logging."
  - Meeting Lich: "The recurring invite has been deleted." / "A thousand years of Thursdays, returned to the people."
- Intro card wording: see D-22.
</user_constraints>

## Summary

The pattern tables cannot express either signature mechanic. `performBossAttack` only deals damage (`server/domains/CombatManager.ts:1103-1188`) and `specialType` is never read, so phase-out, silence and Drained each need server code. No new library is needed.

Boss HP is lowered in only four places, all inside `CombatManager` (basic, ability, combo, team attack). Three need the phase-out gate and the fourth must not have it. XP, mastery, stats, threat and the damage-boost bonus all key off `combat:boss_damaged`, so a miss that emits a separate event counts for nothing without further work. `EffectStore` already gives timed effects with applied/expired events and a reconnect snapshot, so player debuffs and the phased-out label should live there.

The traps are side paths that skip the obvious gates: the `heal_party` socket event (cleric's ability, bypasses `AbilityManager`), the ring attack and client-reported `boss_damage_player`, `combo:triggered` (reports damage even when none landed), a raw player ID in the telegraph "Targeting:" line, and `lobby.boss` already holding the next boss on the "Objective Complete!" screen.

**Primary recommendation:** Make every new behavior data on `BossBehavior` (`unlockTicket`, `phaseOut`, pattern `debuff`, `introduces`, `available`), put one miss check in `CombatManager`, store debuffs and phase-out display in `EffectStore`, hold the round by offsetting the existing timer (do not defer `beginRound`), and keep the two bosses out of the selection pool (`available: false`) until the art is committed.

Claim tags: statements with a file:line or marked `[VERIFIED: code]` were read or grepped this session. `[ASSUMED]` is judgment or training knowledge. `[REC]` is my design recommendation.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| BOSS-07 | Heisenbug targets at random and phases out for short windows where it can't be hit | Q1 (HP paths), Q2 (timing) |
| BOSS-08 | Meeting Lich debuffs players and silences abilities | Q3 (debuffs) |
| BOSS-09 | New bosses appear only after a gate | Q4 (selection) |
| BOSS-10 | Own sprite art (user approved), boss display, victory lines | Q5 (intro card), Q6 (client), Q7 (victory lines), Art section |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

- Full-stack TypeScript; events are declared in `shared/gameEvents.ts`, handled in the server, consumed in the client.
- State changes are broadcast as fine-grained `session:*` / `combat:*` / `estimation:*` events through `eventBus.emit`; the legacy full-state event is retired.
- Tests are Vitest, co-located; `npm test`, `npm run check`, `npm run lint`.
- The app is "ScrumMonsters"; the retired name must not appear in code, config or `.planning/` (`npm run lint:names`).
- Conventional Commits; PR title scopes are limited to auth/game/ui/api/db/infra/deps/ci (project memory).
- Push to `main` deploys to production.
- No schema change is expected: nothing in this phase is persisted (combat and lobby state are in memory).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary | Rationale |
|------------|--------------|-----------|-----------|
| Phase-out and miss | API (CombatManager) | Browser (glitch, chip, MISS) | CombatManager is the only writer of boss HP |
| Silence | API (AbilityManager, `heal_party`) | Browser (locked buttons) | The server must reject the cast |
| Drained | API (CombatManager damage calc) | Browser (icon) | Damage is computed server side |
| Boss gate and no-repeat | API (bossFactory, battle profile) | - | Both creation paths are server side |
| Intro card hold | API (EstimationManager timers) | Browser (card) | The round timer is server owned |
| Victory lines | Browser | API (`bossSprite` on `CompletedTicket`) | Copy is client text; the server must say which boss closed |
| Art | Static assets | - | `client/public/images`, copied by Vite |

## Standard Stack

No new dependencies.

| Existing piece | Use in this phase |
|----------------|-------------------|
| `CombatManager`, `BossAI`, `EffectStore`, `combatEffects.ts` | All new mechanics |
| `socket.io`, `ScopedEventBus`, `ClientEventEmitter` | One new server-to-client event |
| `vitest` fake timers, `@sinonjs/fake-timers` (sim) | Timer tests |
| Pillow 12.3.0 (installed on this machine) | One-off image resize/alpha cleanup; not a project dependency |

**Package Legitimacy Audit:** not applicable; nothing is installed.

## Architecture Patterns

### Data flow

```
start_battle / proceed_next_level
  -> EstimationManager.beginRound  (arms timer, then battle.onRoundBegin)
       -> battleProfile: pickBoss(ticketNumber, previousSprite) -> initializeCombat
       <- introMs  -> re-arm timer later by introMs, set lobby.bossIntro
first vote -> CombatManager starts attack loop + phase-out cycle
attack_boss / use_ability / combo
  -> CombatManager damage method -> phased out? -> emit combat:attack_missed (no boss_damaged)
                                 -> else drain -> crit -> combat:boss_damaged
boss pattern with debuff -> telegraph -> at landing: dodge roll -> EffectStore (silenced/drained)
reveal -> stopAttackLoops (ends phase-out) -> consensus ultimate + team attack land
ticket close -> CompletedTicket.bossSprite -> next boss pre-created
```

### Files

```
shared/bossTypes.ts            NEW: BossType, BOSS_SPRITES (server types.ts re-exports)
shared/bossCopy.ts             NEW: names, intro text, victory lines (one place for the D-22 test)
server/domains/boss-ai/boss-definitions/heisenbug.ts, meetingLich.ts   NEW
server/domains/boss-ai/selectBoss.ts   NEW: pure pickBoss
client/src/lib/bossAssets.ts   NEW: Record<BossType, {image, lair}> + spriteToBossType
client/src/components/game/BossIntroCard.tsx   NEW
```

### Anti-patterns
- `if (bossType === 'heisenbug')` in CombatManager. Put a `phaseOut` config on the behavior.
- A second HP invulnerability check in `websocket.ts` or `gameState.ts`. The gate belongs in CombatManager; `gameState` only consults it for ring attacks and projectiles.
- Clearing and re-arming the attack timer to "pause". Skip attacks in the window and keep the loop running.
- Naming anything `phase` for the phase-out. `phase` already means HP phase (`currentPhase`, `boss.phase`). Use `phaseOut`.

---

## Q1. Every path that lowers boss HP

`[VERIFIED: code]` A grep of `boss.hp` writes finds subtraction only at `CombatManager.ts:626, 713, 1958, 2001`.

| Path | Entry | HP write | Gate |
|------|-------|----------|------|
| Basic attack (click, projectile hit, special) | `attack_boss` (`websocket.ts:878`) -> `gameState.attackBoss` (`gameState.ts:587`) | `applyBasicDamageToBoss` `CombatManager.ts:596-675` | **Yes**, after the "player is fighting" check, before `rollCrit` |
| Ability damage | `use_ability` -> hook #9 `combatEffects.ts:156` | `applyAbilityDamageToBoss` `:1945-1990` | **Yes**, after the dead check, before crit |
| Damage-boost bonus hit | hook #8 `combatEffects.ts:143` (listens to `boss_damaged`) | same method | Covered; a miss emits no `boss_damaged`, so no bonus |
| Combos | `ComboManager.ts:218` | `applyComboMultiplier` `:1996` | **Yes** |
| Consensus ultimate | `ComboManager.ts:266` | `applyComboMultiplier` | Lands: see D-05 below |
| Consensus team attack | countdown -> `applyTeamAttack` `:693-730` | `:713` | **No gate** |
| Items | heal / damage_boost / shield only (`shared/itemTypes.ts:20`) | none | - |
| Player projectiles | cosmetic relay (`websocket.ts:944`); damage is `attack_boss` | - | - |
| Dev tools | `BossTools.tsx` is client-only state; `dev_grant_class_xp` is XP | none | - |
| Minions | attack players and minions, or heal the boss | adds HP only | - |

**Implementation `[REC]`:** one private method, `missIfPhasedOut(lobbyId, playerId, state): boolean`, called by the three gated methods. Test `Date.now() < boss.phaseOut.until` so a stale timer can never decide.

**How the caller learns "missed":**
- `applyBasicDamageToBoss` returns `{ damage: 0, newHp: boss.hp, missed: true }`. `newHp` must be the real HP, not 0 (callers treat 0 as dead, `gameState.ts:616-621`).
- Emit a new `combat:attack_missed { lobbyId, playerId }`. Do **not** emit `combat:boss_damaged` with damage 0.
- `applyAbilityDamageToBoss` and `applyComboMultiplier` change from `void` to returning the damage dealt.

**Why nothing counts a miss:** XP (`ProgressionManager.ts:190`), class mastery (`ClassMasteryManager.ts:76`), stats (`StatsTracker.ts:92`) and the damage-boost hook all subscribe to `combat:boss_damaged`; threat and HP-phase transition are inline after the HP write; crit is rolled after the gate.

**Cooldown (D-01):** automatic. `useAbility` starts the cooldown without knowing the outcome (`AbilityManager.ts:124-130`).

**Leaks to fix:**
1. `triggerCombo` emits `combo:triggered` with full `damage` whether or not it landed (`ComboManager.ts:214-231`). `[REC]` use the returned value and add a `missed` flag (the abilities did fire).
2. `gameState.attackBoss` still rolls a ring attack after a miss (`gameState.ts:628`). Skip while phased out (D-04).
3. `gameState.bossDamagePlayer` (`:497`) accepts client-reported projectile hits. Reject while phased out; this handles projectiles in flight.

**D-05 is satisfied by ordering:** `revealRound` calls `stopAttackLoops` (`EstimationManager.ts:720`) before it emits `estimation:full_consensus_reached` (`:738`). If `stopAttackLoops` ends the phase-out, both the ultimate and the later team attack land. Also clear it defensively at the top of `applyTeamAttack`, and test a reveal during a window.

## Q2. Phase-out timing

Current scheduling:
- Loops start on the **first vote** of the round (`handleVoteCast`, `CombatManager.ts:351-389`), first attack after 3000 ms.
- `scheduleNextAttack` (`:1364`): 5000 / 3000 / 2000 ms by HP phase, x (1 + Aura of Dread %) x +/-30%.
- "Enrage" is only the phase 2+ interval and flag.
- Telegraphed damage lands in a `setTimeout` guarded by combat-state identity, `loopsStopped` and boss HP (`:1170`).
- `performBossAttack` returns **without rescheduling** if nobody is fighting.

**Design `[REC]`:**
- `BossBehavior.phaseOut = { periodMs: 15000, durationMs: 3000, warnMs: 2000 }`: 10 s plain, 2 s warning, 3 s gone. Fixed period, no jitter (keeps the sim's rng sequence simple). Same in every HP phase (D-02), independent of attack interval and Aura of Dread.
- Start it beside `startBossAttackLoop` in `handleVoteCast`, so both run and pause together. No window happens before the first vote.
- **Warning:** emit `combat:boss_telegraph` with `delayMs: 2000` and a new optional `kind: 'phase_out'` (the client header reads "Boss Attack", `BossTelegraph.tsx:49`).
- **In `performBossAttack`:** if phased out, or `now + telegraphDurationMs` falls inside the next window, skip the attack and just `scheduleNextAttack`. This avoids warning an attack that will never land.
- **Telegraph landing callback:** also drop the damage if phased out (the invariant; the skip above is polish). Apply the same to debuff landings. One rule: nothing from the boss lands during a window.
- **Cleanup:** clear the cycle handles and end the effect in `stopAttackLoops` (covers reveal and boss defeat via `markBossDefeated:738`) and in `cleanupLobby` (covers next ticket through `initializeCombatForTicket`, and lobby destroy). Every callback repeats the `combatStates.get(lobbyId) !== combatState || loopsStopped` guard.
- **Existing gap that matters more now:** `abandonQuest` and party wipe do not stop combat loops (`gameState.ts:109-123, 313`; only reveal, defeat and battle complete call `stopAttackLoops`). The attack loop mostly dies on its own after a wipe, but a self-re-arming cycle would not. `[REC]` add a `session:phase_changed` listener in `wireDomains` that calls `combatManager.stopAttackLoops` for `lobby` and `game_over`.

**Random targeting (D-06):** data only. Use `random`, `multi`, `all` target modes; `BossAI.selectTargets` then never reads threat. Add a test asserting no Heisenbug pattern is `highest_threat` or `lowest_hp`. Ring attacks already hit everyone.

**Minions and spectators `[REC]`:** **corrected 2026-12-25:** minion attacks and spectator `attack_player` pause during a window too, because D-04 says both sides pause. Nothing may damage a player while the boss is out. Spectator and minion healing stays allowed during a window (healing is not damage, and the 10% cap already bounds it).

## Q3. Player debuffs

**EffectStore** (`server/domains/EffectStore.ts`):
- Player buffs: map keyed by lobby and player, then type and source; timers; applied/expired events (`addBuff:107`).
- The debuffs map is boss-only, keyed by lobby (`:47, :285`).
- `snapshot` (`:320`) already includes player buffs, and `sendFullState` follows with `combat:effects_snapshot` (`ClientEventEmitter.ts:719-721`) on join (`websocket.ts:455`) and reconnect (`websocket.handlers.ts:196`).
- `clearLobbyEffects` runs on every `combat:battle_initialized` (`combatEffects.ts:224`); `clearPlayerEffects` on player left.

**Extension `[REC]`:**
- `shared/abilityTypes.ts`: `PlayerDebuffType = 'silenced' | 'drained'`; add `'phased_out'` to `DebuffType`; `ActiveEffectType` includes both.
- `addPlayerDebuff` stores in the same per-player map as buffs, so expiry, snapshot, cleanup and wire events (`targetKind: 'player'`) come free. Add `isSilenced`, `getDrainPercent`, and `removeDebuff(lobbyId, type)` (needed to end phase-out early; it does not exist today).
- Healing never touches these maps, so D-10 holds with no work.

**Applying (dodge, D-10):** dodge is rolled only inside the damage interceptor (`combatEffects.ts:32-50`), only for `damage > 0`. Add a `createDebuffApplier({ rng, getDodgeChance, store, eventBus })` next to it, injected into CombatManager as `applyPlayerDebuff`. It rolls per target and emits `combat:player_dodged` on a dodge. The simulator reuses it.

**Pattern data `[REC]`:** add `debuff?: { type, durationMs, value? }` to `AttackPattern`; silence/drain patterns have `baseDamage: 0` and `telegraphDurationMs: 2000`. In `performBossAttack`, skip `applyDamageToPlayer` when damage is 0, and apply the debuff at landing to targets still `fighting`.
- Lich: 4 patterns per HP phase (2 damage, 1 silence, 1 drain) so it keeps a D-11 mix. Drained: 25%, 6 s. Silence: 5 s.
- Phases 1-2 silence: `random`. Phase 3: `multi`, `targetCount: 2`.
- Silence targets: prefer players not already silenced, and cap at `max(1, fighting - 1)` so a party of two is never wholly silenced (D-07).

**Silence enforcement:**
- `AbilityManager.useAbility` (`:73`): add dep `isSilenced`, reject before the cooldown check (`:112`) so no cooldown starts.
- **`heal_party`** (`websocket.ts:1172` -> `CombatManager.healParty`, emitted by `PlayerController.tsx:701`) is the cleric's ability and does not pass through `AbilityManager`. It must check silence too.
- `attack_boss`, `use_item`, revive, voting, chat: untouched (D-08).

**Drained order `[REC]`:**
- Basic: `floor(base x mastery x battleModifier x 0.75)`, then crit x2.
- Ability: apply to the ability's own hit only (the `canCrit: true` call), before crit.
- Damage-boost bonus: computed from the already drained `payload.damage`; do not drain again.
- Combos, ultimate, team attack: not drained (not one player's attack; D-05 says the team attack hits in full).
- Attacks on minions: drain too, for consistency.

**Events to clients:** existing `combat:effect_applied` / `effect_expired` carry the new types; no new debuff event.

## Q4. Boss selection

Current:
- `createBossFromTickets` picks with `Math.random` over the whole registry (`bossFactory.ts:36-39`).
- Call sites: `battleProfile.ts:17` (`onRoundBegin`, when `ticketIndex === 0 || !lobby.boss`) and `:31` (`onTicketClosed`, pre-creates the next).
- `closeTicket` pushes to `completedTickets` before calling `onTicketClosed`, so on **both** paths the upcoming ticket number is `completedTickets.length + 1`. Do not derive it from the sliced ticket array.
- The previous boss is `lobby.boss?.sprite` at call time on the close path; on `start_battle` `lobby.boss` is undefined (cleared by abandon and return-to-lobby, `gameState.ts:322, 360`). No new field is needed.
- `startBattle` resets `completedTickets` (`gameState.ts:291`) as "a new game"; stats reset there too.

**Design `[REC]`:** `pickBoss({ ticketNumber, previousSprite, rng })`: registry filtered by `available !== false`, `ticketNumber >= (unlockTicket ?? 1)`, `sprite !== previousSprite`; uniform pick (D-13, D-14). Pass options to `createBossFromTickets` with defaults so existing tests still work. Use `completedTickets?.length ?? 0`.

| Case | Behavior |
|------|----------|
| Play again | "Session" = one game; the gate restarts at ticket 1 (matches the codebase's definition; see Open Questions) |
| Tickets added or removed mid-game | Ticket number still counts closed tickets; works unchanged |
| Server restart / Redis | No rehydration: `getCachedLobby` (`redis.ts:63`) has no callers. Lobbies are lost; nothing to migrate |
| 1-2 ticket games | Never see the new bosses (by design) |

## Q5. Intro card before the timer

Current:
- Round start is `EstimationManager.beginRound` (`:232`): resets votes, sets `votingStartedAt`, `armVotingTimeout` (`:610`, also sets `currentTimer.startedAt`), then `battle.onRoundBegin` (`:269`). Callers: `handleStartBattle` and `handleProceedNextLevel`, which then send `battle_started` / `session:game_reset` with the lobby.
- Combat loops start on the first vote, not at round start.
- The client timer computes `durationMs - (Date.now() - startedAt)` (`TimerDisplay.tsx:27`).

A new boss can only appear on ticket 3 or later, which is always the `proceed_next_level` path.

**Design `[REC]` (offset, do not defer):**
1. `onRoundBegin` returns `{ introMs }` (3000 when the boss has `introduces: true` and is not in `lobby.seenBossIntros`; else 0). Reset `seenBossIntros` in `startBattle`.
2. When `introMs > 0`, `beginRound` re-arms the voting timeout with `introMs` added, shifts `votingStartedAt` and `currentTimer.startedAt` forward, and sets `lobby.bossIntro = { bossId, sprite }`. A round-guarded timer deletes `bossIntro` after `introMs`; clear it in `cleanupLobby` and `handlePhaseChanged`. Keeping the existing order keeps the "seam throws" behavior.
3. Pass the hold to `initializeCombat` (`holdUntil`) so a first vote during the card does not start the boss's 3 s attack delay or phase-out clock until the card is over.
4. Clamp: client remaining = `min(durationMs, ...)` (else it shows 3:03); `castVote` sends `votedAt = max(now, votingStartedAt)` (`:831`), since `StatsTracker.ts:120` drops earlier votes. The combo multiplier already clamps short durations.

**Client:** render `BossIntroCard` from `GamePage`, above the `BattleScreen` subtree, because BattleScreen remounts on ticket change (`battleRemountKey`, "Entering Battle..."). Show while `lobby.bossIntro` is present and its `bossId` is not dismissed; run a local 3 s timeout (no client clock comparison). A reconnect within 3 s sees it again; later, the server has removed it.

**Dismiss:** per player only, client-side. No new client event; the server timer never shortens. Players who dismissed can vote at once, and votes are accepted during the hold. The card must swallow keys and clicks so PlayerController does not shoot underneath.

## Q6. Client

| Item | Now | Change |
|------|-----|--------|
| `BOSS_IMAGE_MAP`, `LAIR_BACKGROUND_MAP` | `BossDisplay.tsx:24, 33`; `Record<string,string>`; silent Bug Hydra fallback `:42, :51` | Replace with `Record<BossType, {image, lair}>` in `bossAssets.ts`; a missing entry fails `tsc` |
| `BOSS_IMAGE_MAP` (2nd copy) | `battleSlots.tsx:54`, generic defeat image fallback | Same source; keep the own-property check (T-55-04) |
| `AVAILABLE_BOSSES` | `BossTools.tsx:13`, hand list | Derive from the shared map |
| `SlowedChip` | `BossDisplay.tsx:63`, reads `BOSS_EFFECT_KEY` | Generalize to a chip; add "Phased out Ns" for `phased_out`, in both layouts |
| Buff row | `BuffIconRow.tsx:4-7`, local type and fixed order | Type as `BuffType \| 'shield' \| PlayerDebuffType`; add glyph, label, color for silenced and drained |
| Popups | `FloatingDamage` variants; own hits only via `attackAnimations` kind `boss_hit` | Add `miss` variant ("MISS") and kind `boss_miss` (`gameTypes.ts:25`); show own misses |
| **Player flash** | `PlayerCharacter.tsx:190` treats any non-`boss_hit` animation with your ID as an attack on you | Exclude `boss_miss`, or a miss flashes you red |
| Boss click | `BossDisplay.tsx:298` flashes locally | Suppress the flash while phased out |
| Glitch and fade | The sprite has inline `animation: 'none'` when alive (`:367`), which overrides CSS class animations | Put the effect on a wrapper element or in the inline style. Skip flicker when `useQuality(animations === 'reduced')` or `useReducedMotion()`; keep fade and chip |
| `AbilityButton` | Disabled by lock, cooldown, pending | Add `silencedUntil` from own effects: locked overlay with countdown; `AbilityBar` reads the store. Also guard the Q `heal_party` emit |
| Telegraph | `BossTelegraph.tsx:56` prints `Targeting: {targetId}`, a raw player ID | Show the player's name; it matters now that silence targets one person |

A rejected cast already clears the pending state through `game_error` (`useAbilities`). Drained needs only the icon; damage numbers come from the server.

## Q7. Victory lines and intro copy

- "Boss Defeated!" renders in `battleSlots.tsx:14` (alt) and `:23` (`BattleTicketHeadline`, `next_level`). The victory screen uses `BattleVictorySubhead`.
- By then `lobby.boss` is the **next** boss (pre-created in `onTicketClosed`). The client cannot use it on `next_level`.

**Design `[REC]`:** add `bossSprite?: string` to `CompletedTicket` (`shared/gameEvents.ts:184`), set from `lobby.boss?.sprite` where `completedTicket` is built (`EstimationManager.ts:309`, before `onTicketClosed`). It rides `completedTickets` on `session:phase_changed` and full state. The client picks a line by hashing the ticket ID, so everyone sees the same one and re-renders are stable. Fallback for a ticket with no sprite: "Boss Defeated" without the exclamation mark. Show the last boss's line on the victory screen too. No defeat lines.

The ticket closes even when the boss still has HP (the balance band leaves 10-30%), so lines should not claim more than the current headline does.

**Draft victory lines (user approves; D-22 bans apply, allegory never explained):**

| Boss | Lines |
|------|-------|
| Bug Hydra | "Closed all the heads as duplicates." / "Fixed one bug and shipped before more showed up." |
| Sprint Demon | "The sprint ended and nobody worked the weekend." / "Moved to Done on the first try." |
| Deadline Dragon | "Shipped on the date in the original plan." / "The extension request has been withdrawn." |
| Technical Debt Golem | "Refactored on company time." / "Somebody finally resolved the old TODO." |
| Scope Creep Beast | "Moved to next quarter." / "The ticket ended the same size it started." |
| Heisenbug | "Closed: could not reproduce." / "It stayed fixed while we were watching." |
| Meeting Lich | "This could have been an email." / "You have the rest of the hour back." |

**Intro card (D-22 drafts, verbatim):**
- Heisenbug: "It stops happening whenever someone looks. Attacks miss while it's gone."
- Meeting Lich: "This meeting ended years ago and nobody left. Its silence locks your abilities for 5 seconds."

Each has one sentence stating the mechanic plainly and one unexplained allegory. The card shows the boss name, art and these sentences only: no subtitle, no tagline, and not the `description` field.

## Q8. Simulator

`runFight` uses the real `CombatManager`, `AbilityManager`, `EffectStore`, `BossAI` and `combatEffects` under fake timers. It excludes items, combos, the team attack, revives and projectile damage.

Changes needed:
- Wire the new deps in `runFight.ts:148-185`: `applyPlayerDebuff`, phase-out effect set/clear, `getDrainPercent`, `isSilenced`. If deps are optional and the sim omits one, the mechanic silently does nothing and the band is wrong. Make them required, or assert counts.
- Add `combat:attack_missed` and debuff applications to `LOGGED_EVENTS` (`:74`) and `FightResult` (`misses`, `silences`).
- `simPlayer.ts` can stay as is: it keeps casting into windows (conservative). Do not tune the behavior model (D-18).
- Matrix cells come from the registry (`report.ts:80`), so both bosses appear automatically, including while `available: false`.
- Tune `hpMultiplier` (and Lich pattern weights/damage). `computeBossMaxHp` scales it against 5.8.

Baseline run this session: `npm run sim -- --quick` gave 30/30 cells in band. With two more bosses the matrix is 42 cells.

**Tests that pin boss lists or counts:**

| Test | Impact |
|------|--------|
| `boss-ai/BossAI.test.ts:54` expects `SPRITE_TO_BOSS_TYPE` to have 5 entries | **Will fail**; update to 7 (and the "all 5" titles) |
| `sim/fight.test.ts` band test (30 seeds, all registry bosses) | Fails until the new bosses are tuned. Land definitions and tuning in the same plan, or CI goes red |
| `sim/fight.test.ts` determinism, no-`Math.random`, telegraph-avoid loops | Run for new bosses; new code must use `this.rng`. The avoid test expects `avoidedHits > 0`, so both bosses need telegraphed damage |
| `bossFactory.test.ts:14-30` mocks `Math.random` to 0 and expects the first registry boss | Passes if new bosses are appended last and the default path keeps `Math.random` |
| `report.test.ts`, `rng.test.ts`, `CombatManager.test.ts` | Name specific old bosses only; no change |

A targeted run of `fight.test.ts`, `bossFactory.test.ts` and `boss-ai` passed this session (100/100).

## Q9. Socket contract

One new wire event (`combat:attack_missed`) plus new fields. No new client-to-server events, so no zod change.

For the new event:
1. `server/events/eventTypes.ts`: payload interface and `DomainEventMap` entry (near `:546`).
2. `shared/gameEvents.ts`: `ServerToClientEvents` as `Sequenced<{ playerId: string }>` (near `:568`).
3. `server/events/ClientEventEmitter.ts`: listener with `emitToLobby` (pattern at `:318`) **and** `_BRIDGE_COVERAGE` (near `:785`).
4. `client/src/lib/socket/eventHandlers.ts`: `registerSyncedHandler` (pattern `:596`) **and** `socket.off` in cleanup (near `:940-966`).
5. Tests: `ClientEventEmitter.test.ts` (pattern `:227`), `eventHandlers.test.ts`.

Guards: `_BRIDGE_COVERAGE` is a hand list checked for valid names, not completeness, and nothing checks client registration. Test both ends.

Field additions: `ActiveEffectType` values; `boss_telegraph.kind`; `combo:triggered.missed`; `Lobby.bossIntro`, `Lobby.seenBossIntros`; `CompletedTicket.bossSprite`. `redactLobbyForWire` passes unknown lobby fields through (`ClientEventEmitter.ts:47-67`).

## Q10. Add-a-boss checklist

| File | Verdict |
|------|---------|
| `server/domains/boss-ai/types.ts` (`BossType`, `BossBehavior`, `AttackPattern`) | Change |
| `boss-ai/boss-definitions/index.ts` + 2 new files | Change (append last) |
| `server/bossFactory.ts`, `domains/modes/battleProfile.ts` | Change |
| `server/domains/CombatManager.ts` | Change (mechanics); the `'bug-hydra'` fallback at `:453` stays |
| `server/sim/runFight.ts` | Change |
| `boss-ai/BossAI.test.ts` | Change |
| `client` `BossDisplay.tsx`, `endScreens/battleSlots.tsx`, `utils/BossTools.tsx` | Change |
| `battleSlots.test.tsx` (heading/alt, `:50`), `TicketCompleteScreen.test.tsx:87` | Change with victory lines |
| `BossDisplay.test.tsx` | Add cases |
| `marketing/PricingPage.tsx:69` "All 5 boss battles included" | Change (7) in the release plan |
| `marketing/LandingPage.tsx:30-77` "Meet the Bosses" | Recommend no change (see Open Questions) |
| `marketing/FeaturesPage.tsx:103`, `AboutPage.tsx`, `SupportPage.tsx`, `seo/metaConfig.ts`, `server/seoMiddleware.ts` | No change |
| `server/events/eventTypes.ts:429` comment, `StatsTracker.test.ts` | No change |
| `bossFactory.test.ts`, `CombatManager.test.ts`, `gameState.test.ts`, `sim/*.test.ts` | No required change |
| `e2e/battle.spec.ts` (matches `/HP$/`) | No change; ticket 1 never shows a new boss |
| `client/public/images/bosses/`, `lairs/` | 4 new files |
| `README.md`, `CHANGELOG.md`, docs, stray `*.log`, `.playwright-mcp/` | No change |

## Art (D-16 to D-20): landing code before art

Existing files: bosses 1024x1024 RGBA (Deadline Dragon is 1536x1024), 1.3-2.9 MB. Lairs **1408x768 RGB**. Match those.

Proposed names: `bosses/heisenbug.png`, `bosses/meeting-lich.png`, `lairs/test-lab-lair.png`, `lairs/boardroom-lair.png`.

**`[REC]`**
- Definitions carry `available: false`. Selection never picks them, so production cannot show them even if code merged early. The sim and tests still cover them.
- Commit no placeholder images. A missing file already renders the built-in fallback (`BossDisplay.tsx` `onError`).
- Local testing and walkthroughs: `DEV_FORCE_BOSS=<bossType>`, honored only when `NODE_ENV` is `development` or `test` (copy the allowlist in `devClassXPGrant.ts`). It bypasses `available` and the ticket gate, so the walkthrough does not need two closed tickets.
- Start the prompt-writing plan first so the user can generate while server work runs. Final release plan: blocking checkpoint for approval of 4 images and the copy, add files, flip `available`, add an asset-existence test, update PricingPage.
- D-20 requires approval before merge, so ship the phase as one PR; the flag is a safety net.

## Don't Hand-Roll

| Problem | Use instead |
|---------|-------------|
| Debuff timers, expiry events, reconnect state | `EffectStore` |
| Attack warnings | `combat:boss_telegraph` |
| Timer guards | the existing round-id and combat-state identity checks |
| Frequency of debuffs | weighted patterns plus anti-repeat, not a second scheduler |
| Boss client assets | one `Record<BossType, ...>` |

## Common Pitfalls

1. **Gating only the basic attack.** Abilities and combos write HP separately. Test all three, plus that the team attack lands.
2. **Returning `newHp: 0` on a miss.** `gameState.attackBoss` then marks the boss defeated.
3. **Silence bypass via `heal_party`.**
4. **A debuff silently does nothing in the sim** because a dep is unwired.
5. **Timers surviving abandon or wipe.**
6. **Victory line for the wrong boss** from `lobby.boss` on `next_level`.
7. **Intro card remounting** with BattleScreen and reappearing after dismissal.
8. **Phase-out name collision** with HP phases.
9. **Red CI** from landing boss definitions without tuning.
10. **Lich too strong for small parties:** 5 s silence on 1 of 2 players is half the abilities. The 2-player sim cells will show it.

## Code Examples

The gate (shape only, `[REC]`):

```typescript
private missIfPhasedOut(lobbyId: string, playerId: string, state: LobbyCombatState): boolean {
  const until = state.boss?.phaseOut?.until;
  if (!until || Date.now() >= until) return false;
  this.eventBus.emit('combat:attack_missed', { lobbyId, playerId });
  return true;
}
```

Selection:

```typescript
export function pickBoss({ ticketNumber, previousSprite, rng = Math.random }: PickBossInput): BossBehavior {
  const pool = Object.values(BOSS_BEHAVIORS).filter(
    (b) => b.available !== false && ticketNumber >= (b.unlockTicket ?? 1) && b.sprite !== previousSprite,
  );
  return pool[Math.floor(rng() * pool.length)];
}
```

## Suggested Plan Structure `[REC]`

| Wave | Plan | Notes |
|------|------|-------|
| 1 | Art prompts and draft copy | Unblocks the user; copy module + D-22 test |
| 1 | Shared boss types, client `Record` asset map (old five) | Pure refactor |
| 2 | Selection, gate, no-repeat (all bosses), dev override | Ships value alone (D-14) |
| 3 | Heisenbug server: definition, phase-out, gate, miss event, ring/projectile, cleanup, sim wiring and tuning | Keep tuning inside |
| 4 | Meeting Lich server: definition, debuffs, silence, drain, sim wiring and tuning | Same files as wave 3 (`CombatManager`, `runFight`), so sequential |
| 3-4 | Victory lines and `bossSprite` | Independent |
| 5 | Intro hold (server) and card | Needs definitions |
| 5 | Client mechanics UI (chip, glitch, MISS, icons, button lock, telegraph name) | Follow the UI spec if one exists |
| 6 | Art checkpoint, release flag, asset test, PricingPage, walkthrough | Blocking |

## Runtime State Inventory

Not a rename or migration phase. Omitted.

## Environment Availability

| Dependency | Available | Notes |
|------------|-----------|-------|
| Node, vitest, tsx (`npm run sim`) | yes | run this session |
| Python Pillow | yes, 12.3.0 | image cleanup only |
| Image generator | user's choice | blocking human step (D-16) |

## State of the Art

Not applicable; no external technology changes.

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|-------|---------|---------------|
| A1 | "Session" for the ticket-3 gate and intro card means one game (start_battle to end) | Q4, Q5 | Gate or card resets when the user expected per lobby |
| A2 | Drained 25% for 6 s, 4 Lich patterns per HP phase, 2 s warnings | Q3 | Retune |
| A3 | A fixed 15 s period starting at the first vote meets "about every 15 s" | Q2 | A late first vote means few windows |
| A4 | The band is reachable with `hpMultiplier` and Lich weights alone | Q8 | May need damage or duration changes |
| A5 | Team attack and combos are not reduced by Drained | Q3 | Minor balance or semantics |

## Open Questions (RESOLVED)

Items the code or CONTEXT.md did not settle fall under Claude's discretion. The orchestrator adopted the recommendations on 2026-12-25; the user has not reviewed them individually.

1. **Attacks warned before a window, and projectiles in flight?** (RESOLVED: discretion; CONTEXT requires consistency and no hits in the window.) Recommendation: nothing from the boss lands during a window; skip attacks that would.
2. **Does the team attack land during a phase-out?** (RESOLVED: D-05; the order at `EstimationManager.ts:720/738` supports it.) Recommendation: end the phase-out in `stopAttackLoops`.
3. **Spectator healing during a window?** (RESOLVED as discretion.) Recommendation: allow.
4. **Do minion attacks pause too?** (RESOLVED by D-04, corrected 2026-12-25: "Both sides pause".) Yes. Minion attacks and spectator `attack_player` do no damage during a window. Healing stays allowed. An earlier version of this answer let them continue.
5. **Silence in a solo or two-player game.** D-07 says 1 (2 in the last phase) and never the whole team. (RESOLVED: recommendation adopted.) Recommendation: cap at `max(1, fighting - 1)`; a solo player can be silenced, since otherwise the mechanic never happens solo.
6. **Does "session" span play-again?** (RESOLVED: recommendation adopted.) Recommendation: no, one game.
7. **One tap dismisses the card for whom?** (RESOLVED by D-15, "players can tap it away", with no shared control.) Recommendation: that player only.
8. **Add the new bosses to the landing page?** (RESOLVED: recommendation adopted.) Recommendation: no; they are a ticket-3 surprise. Do fix the Pricing count.
9. **Abandon and wipe not stopping loops** is a pre-existing gap. (RESOLVED: recommendation adopted.) Recommendation: fix inside the Heisenbug plan.
10. **Does the intro card delay boss attacks too?** (RESOLVED: recommendation adopted.) Recommendation: yes (`holdUntil`), so nobody is hit while reading.

## Validation Architecture

| Property | Value |
|----------|-------|
| Framework | Vitest (`vitest.config.ts`), happy-dom |
| Quick run | `npx vitest run server/domains client/src/components/game` |
| Full | `npm test && npm run check && npm run lint && npm run lint:names` |
| Balance | `npm run sim -- --seeds 30 --strict` |

### Requirements to tests

| Req | Behavior | Type | Command | Exists? |
|-----|----------|------|---------|---------|
| BOSS-07 | Basic, ability, combo miss in a window; no XP, threat, crit or `boss_damaged`; cooldown still starts; no boost bonus | unit | `npx vitest run server/domains/CombatManager.phaseOut.test.ts` | Wave 0 |
| BOSS-07 | Team attack and ultimate land when reveal happens mid-window | integration | same file | Wave 0 |
| BOSS-07 | 3 s every 15 s with warning; no damage lands in window; ring and `boss_damage_player` rejected; no timers after reveal, defeat, cleanup, abandon | unit, fake timers | same file + `server/gameState.test.ts` | Partly |
| BOSS-07 | No threat-based target modes | unit | `npx vitest run server/domains/boss-ai` | add cases |
| BOSS-08 | Silence count 1/2, cap, 5 s; `useAbility` and `heal_party` rejected; basic, item, revive allowed | unit | `npx vitest run server/domains/AbilityManager.test.ts server/domains/CombatManager.debuffs.test.ts` | Wave 0 |
| BOSS-08 | Drain 25% before crit, not doubled by boost bonus; dodge blocks both; heals do not remove; snapshot on rejoin | unit | same + `effectConsumers.integration.test.ts`, `EffectStore.test.ts` | add cases |
| BOSS-09 | Never before ticket 3, never twice in a row, uniform, `available` filter, both call sites, play-again | unit, seeded rng | `npx vitest run server/domains/boss-ai/selectBoss.test.ts server/domains/modes` | Wave 0 |
| BOSS-09 | Dev override refused in production | unit | same | Wave 0 |
| BOSS-10 | Card only on first appearance; timer offset; cleared after 3 s; dismiss is local | unit (server + RTL) | `npx vitest run server/domains/EstimationManager.test.ts client/src/components/game/BossIntroCard.test.tsx` | Wave 0 (card) |
| BOSS-10 | Line matches `CompletedTicket.bossSprite`, not `lobby.boss` | unit | `npx vitest run client/src/components/game/endScreens` | add cases |
| BOSS-10 | Every `available` boss has both image files on disk | unit | `npx vitest run client/src/lib/bossAssets.test.ts` | Wave 0 |
| BOSS-10 | Copy bans (D-22) | unit | `npx vitest run shared/bossCopy.test.ts` | Wave 0 |
| BOSS-07, 08 | Balance band at 2/5/8 | sim | `npx vitest run server/sim` | yes |
| BOSS-07, 08, 10 | Glitch, chip, MISS, locks, reduced animations, phone sizes | manual walkthrough with `DEV_FORCE_BOSS` | - | manual |

### D-22 copy test (mechanical bans only)

```typescript
import { describe, it, expect } from 'vitest';
import { BOSS_INTRO_TEXT, BOSS_VICTORY_LINES } from './bossCopy';

const BANNED = [
  /[\u2014\u2013]/,          // em and en dashes
  /!/,
  /\?/,                      // rhetorical questions
  /\p{Extended_Pictographic}/u, // emoji
  /\b(beware|unleash\w*|lurk\w*|prepare yourself|emerges? from the shadows)\b/i,
  /\bnot just\b/i,
];

describe('boss copy (D-22)', () => {
  const all = [...Object.values(BOSS_INTRO_TEXT), ...Object.values(BOSS_VICTORY_LINES).flat()];
  it.each(all)('%s', (line) => {
    for (const rule of BANNED) expect(line).not.toMatch(rule);
  });
  it('intro text is one or two sentences', () => {
    for (const text of Object.values(BOSS_INTRO_TEXT)) {
      expect(text.split(/(?<=\.)\s+/).length).toBeLessThanOrEqual(2);
    }
  });
});
```

Groups of three, "not X, but Y", one-word sentences, self-explaining puns, explained allegory and whether one sentence states the mechanic are left to the user's approval (D-22). The card test should also assert it renders only name, image and text.

### Sampling rate
Per task: the targeted file above. Per wave: `npm test` and `npm run check`. Phase gate: full commands plus a strict 30-seed sim, saved as `59-BALANCE.md`.

### Wave 0 gaps
`CombatManager.phaseOut.test.ts`, `CombatManager.debuffs.test.ts`, `selectBoss.test.ts`, `BossIntroCard.test.tsx`, `bossAssets.test.ts`, `shared/bossCopy.test.ts`. No framework install.

## Security Domain

| ASVS | Applies | Control |
|------|---------|---------|
| V2 Authentication | no | - |
| V3 Session | no change | reconnect tokens unchanged |
| V4 Access control | yes | start/proceed stay `canPerform(..., 'run_round')`; dev override is env allowlisted and server-only |
| V5 Input validation | unchanged | no new client events; existing zod gateway |
| V6 Cryptography | no | - |

| Threat | STRIDE | Mitigation |
|--------|--------|------------|
| Modified client casts while silenced (`use_ability`, `heal_party`) | Tampering | server rejects both |
| Modified client damages a phased boss | Tampering | gate inside CombatManager, not the client |
| Client dismisses the card to gain timer control | Elevation | dismissal is local; no event |
| Forcing a boss in production | Elevation | `DEV_FORCE_BOSS` requires `NODE_ENV` development or test |
| Miss-event flooding from rapid `attack_boss` | DoS | same volume as `boss_damaged` today; payload is one ID |
| Player name shown in telegraph | XSS | render as React text, never HTML |

Pre-existing and out of scope: `boss_damage_player` trusts the client's self-reported hit (`websocket.ts:911`).

## Sources

Primary (HIGH): this repository at the file:line references above; `npm run sim -- --quick`; a targeted vitest run; `.planning/phases/55.1-live-playtest-fixes/55.1-BALANCE.md`; `.planning/research/PITFALLS-simple-mode-content.md` Pitfall 11. No web sources were needed.

## Metadata

**Confidence:** code paths HIGH; architecture MEDIUM-HIGH; balance numbers LOW until simulated.
**Research date:** 2026-12-25. **Valid until:** the next change to `CombatManager`, `EstimationManager.beginRound` or the battle screen.
