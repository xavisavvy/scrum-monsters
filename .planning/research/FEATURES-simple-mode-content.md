# Feature Research: v6.1 Simple Mode and Content Expansion

**Domain:** Real-time scrum poker with JRPG boss battles (adding a no-combat mode and new combat content)
**Researched:** 2026-12-11
**Confidence:** MEDIUM. The codebase facts (registries, existing content) are HIGH, read directly from source. The competitor claims are from training knowledge and were NOT re-verified on the web this session, so treat them as LOW-MEDIUM. Planning-poker table stakes are very stable across tools, which is why overall confidence is still MEDIUM. The comeback-mechanic bounds are design reasoning, not sourced.

## Existing content (so nothing is duplicated)

Read from `server/domains/boss-ai/boss-definitions/index.ts`, `shared/abilityTypes.ts`, `shared/itemTypes.ts` and `shared/comboTypes.ts`.

| Registry | Current entries | Where to add |
|----------|-----------------|--------------|
| Bosses (`BossType`, `BOSS_BEHAVIORS: Record<BossType, BossBehavior>`) | bug-hydra, sprint-demon, deadline-dragon, tech-debt-golem, scope-creep-beast | `boss-ai/types.ts` union, then a new file in `boss-definitions/`, then the `index.ts` map. Each boss has 9 patterns, 3 per HP phase (66% / 33%). The compile-checked `Record` means a missing entry is a tsc error. |
| Classes (`AvatarClass`, `CLASS_ABILITY_CONFIGS`) | Tank: warrior, paladin, oathbreaker. Healer: cleric, bard. DPS: ranger, rogue, sorcerer, wizard, monk. That is 10 classes with 2 abilities each (Expert tier, Master tier). | `AvatarClass` in `shared/gameEvents.ts`, `CLASS_ABILITY_CONFIGS`, mastery tables, sprites |
| Ability effect types | damage, heal, buff, debuff, taunt, shield. Buffs: damage_boost, crit_boost, dodge, cooldown_reduction. Debuff: attack_slow. | `abilityTypes.ts`. `taunt` exists as an effect type but no class uses it. |
| Items (`ItemType`) | heal_potion, damage_boost, shield (cap 5 each, session-scoped) | `itemTypes.ts`. `selectRandomItemType()` hardcodes the list, so it will drift unless derived from the registry. |
| Combos (`CLASS_COMBOS`) | 5 combos (shield_wall, blessed_strike, crushing_assault, elemental_fury, perfect_synergy), keyed on class pairs. | `comboTypes.ts`. A new class has no combo coverage until pairs are added. |
| Boss special-action hooks | `PatternAction.specialType`: spawn_minion, heal, buff, debuff | `boss-ai/types.ts` |

Observations that shape the recommendations:
- Roles are lopsided. There is 1 tank-ish slot per 3 tanks, only 2 healers, and 5 DPS. Healers and support are the thinnest roles, so the new class should NOT be a 6th DPS.
- Existing bosses are all attack-pattern variants of the same shape (telegraph, hit, 3 HP phases). Their themes are Bugs, Sprint, Deadline, Tech Debt and Scope Creep. The agile-dysfunction theme is the identity and should continue.
- `taunt` and `debuff` are underused effect types, so there is room for a class built around them with no new engine concept.
- Items are all self-benefit consumables. Simple-mode "throwables" are a separate item family and must not reuse `ItemType` without a discriminator, because combat consumables are awarded and capped differently.

---

## 1. Simple Mode (no-combat round-table estimation)

### Table Stakes (users expect these from any planning-poker tool)

A Simple-mode lobby is compared against Planning Poker Online, PlanITpoker, Parabol, Scrum Poker for Jira and Poker Planning. Those tools differ in polish but agree on the list below. ScrumMonsters Battle mode already has most of it, so the work is mainly making each item work in the round-table scene.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Hidden votes until simultaneous reveal | Core anti-anchoring rule of planning poker | LOW | Already exists. In Simple mode the card is played face-down on the table, and the reveal flips all cards. Never show the value to other clients before reveal (server must not broadcast the value, only "has voted"). |
| "Who has voted / who hasn't" indicator | Every tool shows it. It is the main reason people stay in the screen | LOW | Face-down card on the table in front of the avatar = voted. Empty spot = pending. This is the natural fit for the round-table metaphor. |
| Reveal and show distribution | People need to see the spread, not just the number | LOW-MED | Flip cards, group or highlight min/max. Reuse the existing consensus/discussion data. |
| Average / median / mode and consensus indicator | Standard in all tools. Consensus shown explicitly | LOW | Reuse existing consensus detection. For Fibonacci and T-shirt, show mode and "nearest card" rather than a raw mean. |
| Re-vote / next round with the same ticket | The loop of vote, discuss, re-vote is the process | LOW | Reuse the discussion phase. Must work with no combat state (nothing should wait for a boss). |
| Change vote before reveal | Mistaken clicks are common | LOW | Replacing the card on the table before reveal. |
| Special cards: ?, coffee/break, optionally infinity | Appear in every deck | LOW | Existing `?` handling plus the all-'?' discussion oddity already on the v6.1 debt list. |
| Ticket queue / current-ticket display | Needed to run a real session | LOW | Existing. |
| Host controls: reveal, reset, next ticket, kick | Facilitator needs control | LOW | Existing. Add the mode toggle here. |
| Spectator / observer role | Product owners and stakeholders watch but do not vote | LOW | Existing. In Simple mode spectators need a seat or a rail at the table, and must have no combat role (there is no boss to join). |
| Mode toggle is host-only and visible to all | Players must know what mode they are in before they sit down | LOW | Lobby settings dialog. Default stays Battle. Show a mode badge in the lobby header. |
| Timer (optional) | Common in tools that care about time-boxing | LOW | Existing voting timer. The 3-minute timeout re-arm debt applies to both modes. |
| Reconnect keeps the player's seat and played card | Meetings have flaky networks | MED | Existing reconnection plus new seat state. Test reconnect in the "voted, not yet revealed" state. |

### Differentiators (where ScrumMonsters competes)

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Round-table tavern scene with avatars seated and cards played onto the table | Shared physical-meeting feel. No other web planning poker does a persistent avatar scene. | MED-HIGH | New R3F/2D scene (or a mode of `TavernScene`). Seat assignment, card sprites, flip animation. Must respect the adaptive DPR rules and perf guardrails from v2.0/v6.0. Seat count must handle up to the lobby cap and spectators. |
| Throwing items at teammates (light playful effects) | Fills the "waiting is fun" half of the core value without the boss | MED | See the throw design below. Server-authoritative, rate-limited, cheap events. |
| Splat stain that fades after a few seconds | Visual payoff for the throw, no lasting mess | LOW-MED | Purely client-side decal with a TTL, driven by one `throw:landed` event. No persistent state. |
| "Most thrown at" stat | Light social recognition, ties into existing stats and Battle Report equivalent | LOW-MED | Per-session counter in `StatsTracker` (event-driven, zero coupling, matches the existing pattern). Show on a session summary (the Simple-mode analogue of Battle Report). Cosmetic title only, no mechanical effect. |
| Voting, consensus and participation XP still count | Keeps progression meaningful so people do not feel Simple mode is a loss | LOW | Consensus XP and participation XP are already in `ProgressionManager`. The work is gating combat XP and combat-only stats off by mode, not adding new XP. |
| Per-lobby mode toggle between rounds (Simple on/off) | Teams can run Simple for refinement and Battle for fun sessions | MED | Needs a defined rule for switching mid-session (see anti-features). Safest: host can switch only between tickets, in the lobby, not during voting. |
| Reduced-motion / mute-effects setting for throws | Accessibility, and respects people who find effects distracting | LOW | See anti-features. Could be a client-side setting stored in local storage. |

### Throw design (what "light and playful" should mean here)

This is the main risk area. The existing out-of-scope list excludes "lobby mini-games", and the milestone doc says item throwing is "a light social interaction, not a scored mini-game". Requirements should lock that in.

Recommended rules, ordered by importance:

1. **Throwing is only open when it cannot disturb voting**: allowed in the waiting window (after you have played your card, before reveal) and in discussion. Blocked while you have not yet voted (you should be reading the ticket), blocked during the consensus countdown, and blocked during reveal animation. Reasoning: the product's stated rule is "voting should be distraction-free". Gating by "you have already voted" lets the people who are done have fun, while the ones still thinking are protected from incoming splats only if the receiver is also not mid-vote. See rule 2.
2. **A player who has not voted yet cannot be a target.** The splat effect and any sound/animation do not land on someone still choosing. Otherwise a fast voter can distract the slowest voter, which defeats the purpose. Simple, one-line server check.
3. **Per-thrower cooldown** (suggest 3 to 5 seconds) and a per-target soft cap (for example max N splats on one player in a short window, after which throws at them are silently dropped or redirected to the table). Prevents dogpiling one teammate.
4. **Unlimited throwables, no inventory.** In Battle mode items are session-scoped consumables with caps. Do not reuse that economy. Simple-mode throws should be free choices from a small set (tomato, pie, snowball, paper plane) so no one has to "earn" them. This avoids inventory UI and balance work.
5. **Opt-out**: a per-player "no throwing at me" toggle (and the global "reduce effects" client setting). A throw at an opted-out player is rejected by the server. Needed for workplace use; some teams will be uncomfortable being targeted, and a stat called "most thrown at" can read as a ranking of who gets picked on, so it must be opt-in friendly.
6. **Host kill-switch**: lobby setting to disable throwing entirely while staying in Simple mode. Cheap and avoids support issues.
7. **Server-authoritative and rate-limited**, through the existing typed event contract (`shared/gameEvents.ts` first, then handler, then client). Throws never change game state beyond the stat counter. Use the same three-tier rate limiting approach as existing handlers.
8. **No mechanical effect**: no damage, no XP, no leaderboard rewards for throwing or being hit. XP for throwing would incentivise spam. The "most thrown at" stat is cosmetic.
9. Spectators may throw only if they are seated or at the rail, and only at players who are eligible by rule 2.

### Anti-Features (commonly requested, often problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Throwing during the countdown or while someone is still voting | "It is funnier when they are under pressure" | Directly contradicts the core value. It also biases estimates (people rush or get annoyed). | Rules 1 and 2 above. |
| Persistent stains / messes on the table or avatars | More visual payoff | Clutter hides the cards and the vote-state indicator, which are the point of the screen. Also needs state sync and cleanup. | Splat TTL of a few seconds, client-side only. |
| Damage, XP or rewards for throwing | Gamification | Rewards spam, and mixes the combat economy into the no-combat mode. | Cosmetic stat only. |
| Public ranking leaderboards of "most hit" across sessions | Social fun | Can feel like singling people out; also persists stats about a person being targeted. | Per-session stat shown in the end-of-session summary only. Do not persist to lifetime stats unless asked. |
| Free-text or custom-image throwables | Personalisation | Moderation and abuse risk. | Fixed small set of throwables. |
| Hidden combat running underneath Simple mode ("boss still attacks quietly") | Reuse of existing systems | Defeats the point of the mode and keeps the combat-state bugs alive in the simple path. | Simple mode must not instantiate boss/combat state at all. Check every `gameState` code path that assumes a boss exists. |
| Averaging Fibonacci votes into a decimal as the "answer" | Some tools do this | Misleading. Fibonacci scales are ordinal. | Show mode, median and nearest card, and make the team discuss spread. |
| Auto-revealing as soon as everyone has voted | Speed | Removes the dramatic reveal that is the product's identity, and some teams want the facilitator to control it. | Keep host-controlled reveal, with the existing consensus countdown for the Battle path. Make "auto-reveal when all voted" an optional host setting at most. |
| Letting any player flip the lobby mode | Convenience | Mode changes mid-ticket would strand combat state or votes. | Host-only, between tickets only. |
| Separate Simple-mode lobbies / URLs | Simpler routing | Splits the product and invite-link flow. | One lobby with a mode flag. |

---

## 2. New bosses (2)

### What makes a boss feel distinct in a cooperative estimation game

Because the fight is a background activity while people estimate, a boss is memorable through (a) a theme players recognise from their own work, (b) one clear mechanic that changes what players do during the battle, and (c) a readable telegraph. Raw numbers differences (more HP, more damage) are not noticed. The existing five all share one structure and differ only in pattern names and weights, so the biggest differentiator available is a **mechanic hook**, using the existing `specialType` slots (spawn_minion, heal, buff, debuff) which are defined but unlikely to be used by every boss.

Theme space not yet used (existing: Bugs, Sprints, Deadlines, Tech Debt, Scope Creep). Candidates, in priority order:

| Candidate | Theme | Distinct mechanic idea | Complexity |
|-----------|-------|------------------------|------------|
| **Meeting Lich / "The Eternal Standup"** | Meetings that never end | Time-based: phase 2 adds a "drone" pattern that applies the existing `attack_slow` style effect to players (or silences abilities briefly). Uses `debuff` specialType. | MED |
| **Flaky Test Wraith / "Heisenbug"** | Intermittent failures | Randomised targeting (`random` mode) plus a pattern that "phases out" (damage taken reduced for a few seconds) then reappears; telegraphs are deliberately ambiguous. Uses `buff` on self. | MED |
| **Legacy Monolith / "Production Incident"** | Pager duty | Heavy AoE with long telegraphs and a "heal over time while players are down" pattern that creates a real choice between reviving and damaging. | MED |
| **Dependency Hell Spider** | Transitive deps | Spawns minions (`spawn_minion`) that must be cleared or they buff the boss. | HIGH (the minion system exists for spectators only; boss-side minions may be new) |
| **Burnout Specter** | Overwork | Scales with how long the lobby has been fighting (anti-stalling). | LOW-MED |

Recommendation: pick **Heisenbug** (flaky-test theme, random targeting plus phase-out) and **Meeting Lich** (debuff and ability silence). They are the most distinct from the existing five, they stay inside existing `AttackPattern` and `specialType` shapes (so they are data-only additions to the `Record<BossType, BossBehavior>` registry), and neither requires a new engine system. Reject Dependency Hell Spider for this milestone because it needs boss-side minion spawning, which has no existing owner.

### Table stakes for a boss (must exist or the boss feels broken)

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Entry in `BossType` union and `BOSS_BEHAVIORS` | Compile-checked registry; a missing entry is a tsc error | LOW | `boss-ai/types.ts` plus `boss-definitions/index.ts`. |
| 9 patterns, 3 per HP phase, with phase-transition messages | Parity with the existing five. Missing patterns produce dead phases | LOW-MED | Copy the file shape of `techDebtGolem.ts`. |
| Sprite asset + sprite filename mapping | The golem sprite mismatch bug is the cautionary tale | LOW | `SPRITE_TO_BOSS_TYPE` is now derived from the behaviors, so the filename in the behavior IS the key. Add a test that every boss's sprite file exists on disk. |
| Telegraph for every non-light attack | Players need a warning window | LOW | Already part of the data shape. |
| Difficulty scaling by team level | Existing v1.3 feature applies to all bosses | LOW | Automatic if bosses use the shared scaling path. Verify. |
| Boss selection (random or host choice) includes the new bosses | Otherwise they never appear | LOW-MED | Check how the boss is chosen per ticket; also verify the 'next level' loop. |
| Unit tests (`BossAI.test.ts` style) | Project constraint: add tests for new features | LOW | Registry-completeness test, phase-transition test, pattern-weight sanity test. |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| One signature mechanic per boss that is visible in the UI (e.g. "phased out" shimmer, "silenced" icon) | Players recognise the boss by what it does, not by its name | MED | Needs client effect states. Keep to a status-icon strip rather than new scenes. |
| Boss-specific item/ability interaction (e.g. the Lich punishes idle waiting; Heisenbug rewards area abilities) | Makes class choice matter against specific bosses | MED | Only if the debt items (crit/dodge/cooldown consumers) land first, otherwise the interactions have nothing to hook into. |
| Boss-specific victory flavor text and Battle Report line | Cheap polish that makes each boss feel authored | LOW | |

### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Bosses that punish slow voting directly (damage players for not having voted) | Thematic "deadline" pressure | Contradicts "voting should be distraction-free" and the out-of-scope rule against penalising people. | Pressure only affects the fighting side, never the voting state. |
| Bosses that require coordination within tiny windows | "Skill" depth | Estimation is the primary task; players are half-attending. Remote players with latency fail unfairly. | Telegraphs of 2 seconds or more, forgiving windows (the 3s combo window is already the upper edge of what is acceptable). |
| Very long fights / huge HP | Epic feel | Battle length must fit the estimation window; HP should be tuned so the boss is usually beatable by the consensus ultimate plus normal play. | Tune HP against the consensus ultimate (250 base, x1.5 to x3). |
| New engine concepts per boss (boss minions, arena hazards, multi-boss) | Variety | Each is a new owner of state, and v6.0 just spent a milestone consolidating ownership. | Use the existing pattern and specialType shapes. |

---

## 3. New avatar class (1)

### What makes a class feel distinct in a cooperative estimation game

Players pick a class once and then use at most two abilities on a cooldown while mostly watching the vote. So a class is felt through (a) role niche (what it does for the team that others cannot), (b) one memorable ability that is visible on screen, and (c) combo partners. A class that is just "another damage spell" disappears.

Gap analysis from the existing 10: support/utility is thin (2 healers), and `taunt` and `debuff` effect types are barely used (only Aura of Dread uses debuff, and no class uses taunt). So the new class should fill a missing niche.

Recommendation: **a Support/Control class, working name "Artificer" or "Summoner"**, with one of two shapes:

| Shape | Abilities (Expert / Master) | Fills gap | Complexity |
|-------|-----------------------------|-----------|------------|
| **Artificer (support/control)** | Expert: a `debuff` that marks the boss so everyone deals more damage for several seconds (needs a new `DebuffType` such as `vulnerable`, with a consumer in the damage path). Master: a `buff` that gives the party a throwable/consumable item or a short ward (reuses the item system as the carrier). | Support, uses the idle `debuff` effect, interacts with items | MED |
| **Tactician (tank-support, uses `taunt`)** | Expert: taunt (forces boss targeting for a few seconds, using the existing threat system). Master: party damage reduction. | Uses the idle `taunt` effect type | MED (needs the taunt consumer to exist in boss targeting) |

Recommendation: Artificer. Taunt has no consumer today and the v6.0 audit already lists four ability effects with no consumers (crit boost, dodge, cooldown reduction, Aura of Dread slow). Adding a class whose core ability needs a new consumer before those are fixed compounds the debt. A `vulnerable` debuff needs one consumer in the damage path, and that same work is the natural place to wire the existing missing consumers.

### Table stakes for a class

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| `AvatarClass` entry and `CLASS_ABILITY_CONFIGS` entry (2 abilities with cooldowns) | Compile-checked `Record<AvatarClass, ...>` | LOW | The registry forces the other tables to be filled. |
| Mastery tiers (Novice / Expert / Master), stat bonuses 1.0 / 1.1 / 1.2 | Parity with the 10 classes | LOW-MED | `classMasteryTypes.ts`, `ClassMasteryManager`. |
| Combos with at least 2 existing classes | `CLASS_COMBOS` is class-pair based, so a class with no combo is a dead end and is excluded from the team-combo feature | LOW-MED | Add the new class as a trigger in 2 to 3 existing combos, or add one new combo. Avoid overlapping pairs: `perfect_synergy` comment says pairs must be unique. Add a uniqueness test. |
| Sprite / avatar art for selection screen and in-world | Avatar selection UI breaks otherwise | MED (art dependent) | Likely the long pole: asset creation is not code. |
| Class description / role label on the selection screen | Players choose by role | LOW | |
| Works in Simple mode as a plain avatar | In Simple mode there is no combat, so class is cosmetic. The class must still be selectable and rendered at the round table | LOW | Check the avatar selection and mastery XP rules: class XP is combat-related, so Simple mode will not progress mastery (see dependencies). |
| Tests (ability config, combo detection, mastery) | Project constraint | LOW | Follow `AbilityManager.test.ts` and `ComboManager.test.ts`. |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Ability that interacts with the item system | Items today are a side feature; a class that amplifies them makes both matter | MED | Keeps the item economy session-scoped. |
| A class that rewards good estimation behavior (e.g. its ultimate scales with consensus speed) | Ties class identity to the core activity, not just to combat | MED | There is already a consensus ultimate scaling with voting speed; a class-specific modifier on it is low-risk. Avoid anything that punishes slow voting (anti-feature). |

### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| A sixth damage class | Most requested by players | DPS is already 5 of 10 classes | Support/control niche |
| Classes that change voting (see others' votes, reroll, etc.) | Powerful and funny | Breaks the integrity of planning poker. Never let an ability reveal or alter votes. | Combat-only effects. |
| More than 2 abilities | "More options" | The UI, cooldown tracking and mastery tiers are built around two. | Keep the 2-ability shape. |

---

## 4. New abilities and items

"New abilities/items" is vague in the milestone text. Recommended scope:

| Item | Type | Complexity | Notes |
|------|------|------------|-------|
| New class abilities (2, for the new class) | Part of the class | See above | |
| 1 new buff or debuff type (`vulnerable` or similar) with a real consumer | Ability engine | MED | Pairs with the debt item "crit boost, dodge, cooldown reduction and Aura of Dread's slow get consumers". Do both in the same phase so the damage path is touched once. |
| 2 to 3 new combat consumables (e.g. cleanse, revive token, damage-over-time bomb) | `ItemType` | LOW-MED each | Add to `ITEM_DEFINITIONS`, fix `selectRandomItemType` to derive from the registry (it is currently a hardcoded list and will silently never award new items). |
| Simple-mode throwables | Separate family | LOW | Do not put them in `ItemType`. |

Anti-feature: new items that need persistent inventory (explicitly out of scope).

---

## 5. Spectator boss reanimation (comeback mechanic)

### How the comeback should work

Today spectators fight for the boss side (minions) and there is a "boss death wait state". The goal is a mechanic that lets the spectators (the boss team) pull the boss back from defeat, without extending the estimation session.

Key design question: the fight is a background activity. Estimation finishes when the vote reaches consensus or the host moves on, NOT when the boss dies. So reanimation must never be able to block or delay progression. The boss death wait state exists to hold the lobby while players finish voting, so reanimation can only operate inside that window.

Recommended bounds:

1. **Only while the boss is defeated and the ticket is still unresolved.** No reanimation after consensus is reached or the ticket is advanced.
2. **Threshold-based, as stated in the milestone**: spectators accumulate "heal" on the defeated boss (via a spectator-only ability or by their minions' actions). When it passes a threshold (suggest a fraction of max HP, for example 25 to 30%), the boss revives at that HP.
3. **Hard cap per ticket (suggest 1, at most 2)** reanimations. After the cap the boss stays down. This prevents infinite loops and keeps total fight length bounded.
4. **A reanimated boss comes back weakened and with a different HP pool** (for example at the threshold HP, not full), and optionally with reduced damage, so the players are not punished disproportionately for having already won once.
5. **Reanimation must not undo or double count rewards.** The existing victory/boss-down flow (Battle Report, victory phase promoted in this milestone, XP, item drops) fires on death. Decide explicitly: either rewards are deferred until the boss is permanently down, or they fire on first death and the reanimation is cosmetic for rewards. Deferred is safer for fairness but delays the Battle Report. Recommend: fire consensus/voting XP as normal (it is independent of the boss), and defer combat XP and the item drop until the boss stays dead.
6. **Time limit on the heal window** (suggest 20 to 30 seconds, or until the vote reaches reveal, whichever first). The mechanic is a short, visible, dramatic moment, not a long phase.
7. **Telegraph it**: show a "Spectators are reviving the boss" progress bar to all players so the fight does not feel randomly reset.
8. **Only if enough spectators exist.** Make it a no-op in lobbies with no spectators (there is nobody to do it), and do not let a host-spectator trivially solo it (the all-'?' spectator-host UAT oddity shows spectator-host is a known edge case). Consider scaling the threshold with spectator count so a single spectator cannot revive alone, and a big spectator group does not do it instantly.
9. **No reanimation in Simple mode** (there is no boss).
10. **Server-authoritative in CombatManager**, which v6.0 made the single owner of boss HP and revival. Do not add a second owner. This is the highest-risk piece: the deferred item "dual-boss-hp revive" is still open in the v6.1 list, and reanimation touches exactly that code path. Fix or close that item first.

### Table stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Spectator action that contributes heal to a defeated boss | The feature's definition | MED | Reuse spectator minion/ability channel. |
| Threshold + revive event, reflected in boss HP bar and sprite | Players must see the boss come back | MED | New fine-grained event, e.g. `combat:boss_reanimated`, through the typed contract. |
| Cap per ticket and a time window | Prevents a drag-out | LOW-MED | See bounds 3 and 6. |
| Clear reward rules (see bound 5) | Otherwise double XP or lost rewards | MED | Needs an explicit decision before implementation. |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Spectator participation meter and a "Necromancer" callout in the Battle Report | Gives spectators a visible win, which is the point of the spectator role | LOW-MED | Stats via `StatsTracker`. |
| Boss-specific reanimation flavor (e.g. the Hydra regrows a head, the Golem rebuilds) | Cheap polish | LOW | Text and a sprite effect. |

### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Unlimited reanimations | "Spectators should be able to keep going" | Endless fights, delays victory phase and the Battle Report | Cap at 1 per ticket (2 at most). |
| Reanimation that blocks moving to the next ticket | Feels dramatic | The host must always be able to proceed. Estimation is the product. | The window ends on reveal or next ticket. |
| Full-HP revival | Simple to implement | Wastes the players' effort entirely and feels punishing | Revive at the threshold HP. |
| Spectators reanimating mid-fight (boss not yet dead) | "Healing the boss" | That is a different mechanic (boss healing), and Bug Hydra's Regrow Head already covers boss self-heal | Keep reanimation strictly for the defeated state. |

---

## Feature Dependencies

```
Mode flag (lobby setting, host-only)
    └──requires──> Gating of combat state/XP by mode (no boss instantiated in Simple)
                       └──requires──> EstimationManager as the single estimation model
                                      (v6.1 debt item; Simple mode must not depend on GameState battle flow)

Round-table scene
    └──requires──> Mode flag
    └──requires──> Seat assignment + reconnect-keeps-seat
    └──enhances──> Throwing

Throwing
    └──requires──> Round-table scene + has-voted state per player
    └──requires──> New typed events (shared/gameEvents.ts first)
    └──enhances──> "Most thrown at" stat (StatsTracker, event-driven)

Simple-mode XP rules
    └──requires──> Mode flag
    └──requires──> Separating consensus/participation XP from combat XP in ProgressionManager

New bosses
    └──requires──> BossType union + registry (compile-checked)
    └──enhances──> Ability consumers (boss-specific interactions)

New class
    └──requires──> AvatarClass + CLASS_ABILITY_CONFIGS + mastery + combos + sprite
    └──requires──> New DebuffType consumer (if Artificer)  ──conflicts──> doing it BEFORE the existing missing consumers are wired

Missing ability consumers (crit/dodge/cooldown/slow) [v6.1 debt]
    └──should precede──> New class and new abilities

Reanimation
    └──requires──> CombatManager single boss-HP owner
    └──requires──> Dual-boss-hp revive deferred item resolved
    └──requires──> Victory phase promoted to its own phase (v6.1 debt) so reward timing is well defined
    └──conflicts──> Simple mode (no boss)

Mid-battle-join-jumps-to-discussion bug and the all-'?' spectator-host bug
    └──affect──> Simple mode and reanimation edge cases
```

### Dependency notes

- **Simple mode requires the EstimationManager migration or at least a clean seam.** The v6.0 audit says the live vote/reveal/discussion path still lives in GameState and EstimationManager's voting path is dead in live play. Building Simple mode on top of the GameState battle flow means building a new feature on the half-migrated path. Either finish the migration first, or define Simple mode so it only needs "vote, reveal, discussion" from the existing path with no boss assumptions, and test that path with no boss.
- **The 3-minute voting timeout re-arm** (debt) matters more in Simple mode, where there is no fight to keep people engaged. Fix before shipping Simple mode.
- **New class vs ability consumers:** new abilities should land after the four missing consumers, so there is one coherent damage-path change rather than two.
- **Reanimation vs victory-as-own-phase:** the victory screen promotion changes where rewards fire. Do the victory phase first so reanimation has a stable place to defer rewards.
- **Throwables vs combat items:** keep separate. Combat items are capped consumables with effect types heal/buff/shield; throwables have no mechanical effect.

## MVP Definition

### Launch With (v6.1)

- [ ] Mode flag (host-only, default Battle, changeable only between tickets) with combat/boss state not created in Simple mode
- [ ] Round-table scene: seats, face-down card per voter, reveal flip, voted/pending indicator (table stakes)
- [ ] Consensus/average display, re-vote, `?` and break cards working with no boss
- [ ] XP gating: consensus and participation XP count, combat XP and class mastery combat XP do not
- [ ] Throwing with the safety rules: post-vote only, no-vote targets protected, cooldown, per-target cap, opt-out, host kill-switch, splat TTL
- [ ] "Most thrown at" per-session stat, shown in the session summary
- [ ] 2 new bosses as registry entries (recommend Heisenbug and Meeting Lich)
- [ ] 1 new class (recommend Artificer, support/control) with abilities, mastery, combos and sprite
- [ ] Reanimation with cap, threshold, time window and a defined reward rule

### Add After Validation (v6.x)

- [ ] Optional auto-reveal when everyone has voted (host setting)
- [ ] Additional throwables, seasonal sets
- [ ] Boss-specific ability interactions
- [ ] Mode switch mid-session with state carry-over

### Future Consideration (v7+)

- [ ] Boss minions owned by the boss side (new state owner)
- [ ] Persistent cross-session "most thrown at" history (only if users ask, privacy-sensitive)
- [ ] More classes per role slot

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Mode flag + no-combat estimation path | HIGH | MEDIUM | P1 |
| Round-table scene with face-down cards | HIGH | MEDIUM-HIGH | P1 |
| Voted/pending indicator at the table | HIGH | LOW | P1 |
| XP gating by mode | HIGH | LOW | P1 |
| Throwing with safety rules | MEDIUM-HIGH | MEDIUM | P1 (rules are not optional, only the throwables count is) |
| Splat TTL effect | MEDIUM | LOW-MED | P1 |
| "Most thrown at" stat | MEDIUM | LOW-MED | P2 |
| Opt-out and host kill-switch for throws | HIGH (workplace safety) | LOW | P1 |
| 2 new bosses (data-only) | MEDIUM | MEDIUM | P1 |
| New class (Artificer) | MEDIUM | MEDIUM-HIGH (art dependent) | P1 |
| New ability buff/debuff type with consumer | MEDIUM | MEDIUM | P2 |
| New combat consumables | LOW-MEDIUM | LOW-MED | P2 |
| Reanimation | MEDIUM | MEDIUM-HIGH (touches revive path) | P2 |
| Reanimation callout in Battle Report | LOW | LOW | P3 |
| Auto-reveal option | LOW-MEDIUM | LOW | P3 |

**Priority key:** P1 must have for the milestone, P2 should have, P3 nice to have.

## Competitor Feature Analysis

All rows are from training knowledge, not re-verified this session (LOW-MEDIUM confidence). Re-check before using any as a marketing claim.

| Feature | Planning Poker Online / PlanITpoker (typical) | Parabol | Our Approach |
|---------|-----------------------------------------------|---------|--------------|
| Hidden votes + simultaneous reveal | Yes | Yes | Yes, face-down cards on the table |
| Voted / not voted indicator | Yes (card back or checkmark) | Yes | Seat + face-down card |
| Result summary (average/mode/consensus) | Yes | Yes (with vote spread) | Mode and nearest card, not a decimal mean |
| Special cards (?, coffee) | Yes | Yes | Yes |
| Jira/ticket integration | Yes (varies) | Yes (Jira, GitHub, etc.) | Existing Jira integration |
| Avatar scene / persistent room | Rare or none | None | Core differentiator (tavern, round table) |
| Playful interactions between players | Some tools offer emoji reactions or sound effects; throwing items is uncommon (not confirmed which tools do this, if any) | Emoji reactions in retros, not in poker | Throwing with safety rules |
| Progression/XP | None | None | Existing XP; consensus/participation XP kept in Simple mode |

## Open Questions for the Requirements Author

1. When the boss is reanimated, are combat XP and item drops deferred or already paid out on first death? (affects `ProgressionManager`, `ItemManager`)
2. Does Simple mode allow class selection to matter at all (mastery XP is combat-derived)? Recommend: class is cosmetic in Simple mode, mastery XP unchanged.
3. Should throwing be available to spectators, and should throws at an opted-out player fail silently or with feedback? Recommend silent, to avoid exposing who opted out.
4. Which of the two new class shapes (Artificer vs Tactician) the user prefers; the research recommendation is Artificer for debt reasons only.
5. Whether the new bosses need new sprites (asset work) or can reuse palette-swapped sprites for the milestone.

## Sources

- Codebase (HIGH confidence, read this session): `.planning/PROJECT.md`, `server/domains/boss-ai/boss-definitions/index.ts`, `server/domains/boss-ai/types.ts`, `shared/abilityTypes.ts`, `shared/itemTypes.ts`, `shared/comboTypes.ts`, pattern names across `boss-definitions/*.ts`.
- Competitor and planning-poker conventions: training knowledge of Planning Poker Online, PlanITpoker, Parabol and Scrum Poker for Jira (LOW-MEDIUM; no web verification performed this session).
- Comeback-mechanic bounds and throw rules: design reasoning from the project's Core Value and Out of Scope list (not externally sourced).

---
*Feature research for: Simple mode and content expansion (v6.1)*
*Researched: 2026-12-11*
