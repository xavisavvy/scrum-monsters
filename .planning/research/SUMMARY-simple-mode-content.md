# Project Research Summary: v6.1 Simple Mode & Content Expansion

**Project:** ScrumMonsters
**Domain:** Real-time multiplayer scrum poker with JRPG boss battles (adding a no-combat mode and new combat content)
**Researched:** 2026-12-11
**Confidence:** MEDIUM-HIGH (code facts HIGH; library API claims, competitor claims and all tuning numbers MEDIUM-LOW)

Source files: `STACK-simple-mode-content.md`, `FEATURES-simple-mode-content.md`, `ARCHITECTURE-simple-mode-content.md`, `PITFALLS-simple-mode-content.md` (same directory). The earlier `SUMMARY.md` belongs to a previous milestone and is untouched. Phase numbering continues at 53.

## Conflicts resolved (read first)

1. **EstimationManager no longer exists.** It was deleted in commit `510c23f` ("remove the dead EstimationManager and turn on ticket rewards"). Vote, reveal, discussion, the consensus countdown and ticket close all live in `server/gameState.ts` (about 600 lines). "EstimationManager becomes the one estimation model" therefore means **extracting that code into a new round/estimation owner**, not migrating into an existing manager. The wording in `PROJECT.md` is outdated on this point and should be corrected when requirements are written. ARCHITECTURE already reflects this; FEATURES and PITFALLS still describe a live manager.
2. **The lobby is DOM, not R3F.** Lobby avatars are 2D DOM sprites (`SpriteRenderer`, used by `Lobby.tsx` and `LobbyAvatar.tsx`). `TavernScene`'s R3F canvas is decorative ambience that the app drops after WebGL context loss. PITFALLS assumes an R3F table with instanced projectiles and decals; STACK recommends a DOM/framer-motion/CSS-3D table with zero new dependencies. **Decision: build the table in the DOM.** The R3F performance pitfalls are kept and translated to DOM equivalents (Critical Pitfall 4), not dropped.
3. **Mode flag optionality.** ARCHITECTURE says `gameMode?` is optional (undefined means battle) for Redis and test compatibility; PITFALLS says required, with no `?? 'battle'` fallback. **Recommendation: optional on the persisted/Redis shape, but resolved server-side and carried explicitly on every snapshot, join response and `session:settings_updated`, so the client never defaults.** Normalise on rehydrate.
4. **Mid-session switching.** FEATURES allows "between tickets"; ARCHITECTURE and PITFALLS say pre-game lobby phase only. **Recommendation: pre-game only for v6.1** (lock at first round). Between-ticket switching is a v6.x item.

## Executive Summary

v6.1 adds a no-combat Simple mode (avatars seated at a round table, face-down cards that flip on reveal, light playful item throwing) and new combat content (2 bosses, 1 class, abilities and items, spectator boss reanimation) on top of v6.0's registry and event-contract architecture. All four researchers agree the work is mostly registry fan-out and seam-cutting, not new technology: **add zero runtime dependencies**. The one real structural job is extracting estimation from `gameState.ts`: Simple mode needs boss-agnostic "begin round" and "close ticket" seams, and those currently exist as three duplicated copies (one dead).

Recommended approach:
- (a) Extract estimation into a new server-side round owner first, with characterization tests. The per-ticket 3-minute timeout re-arm comes out of that as a by-product.
- (b) Introduce a single `GameModeProfile` seam (`battle` vs `simple`), so combat is never initialised in Simple mode, instead of scattering `if (simple)` checks.
- (c) Reuse the existing phase strings server-side, and render a different client screen (`SimpleTableScreen`) built in the DOM.
- (d) Keep throwing server-authoritative but thin (`{targetId, throwableId}` only, rate-limited, no gameplay effect).
- (e) Land the missing ability-effect consumers before the new class and bosses, so inert effects do not go live twice.
- (f) Design reanimation last, inside CombatManager as the single boss-HP owner, after the victory phase is extracted.

Key risks: a third estimation model during the extraction (INT-1 again); combat timers or XP leaking into Simple lobbies; vote values leaking before reveal once cards are on the table; throw abuse undermining "voting is distraction-free"; reanimation extending or racing estimation.

Mitigations: single-cut ownership transfer with characterization tests; "combat never initialised" plus an XP-layer backstop; an allowlisted snapshot projection with a payload-scan test; a cheap throw rule set (post-vote only, rate limit, opt-out, host kill-switch); a ticket-generation guard on every timer and on reanimation.

## Key Findings

### Recommended Stack

Nothing to install; everything needed is in `package.json`. The table is a DOM layer above the decorative R3F canvas, so gameplay UI survives WebGL context loss.

**Core technologies (all already installed):**
- framer-motion ^15.0.2: card play, `rotateY` flip (`preserve-3d`, `backfaceVisibility`), keyframe parabola arcs for throws, `AnimatePresence` for splat lifetime, `useReducedMotion` for accessibility
- React 19 / Zustand 5 (`useGameStore`): transient table state (cards, projectiles, splats) driven by socket events
- Socket.IO typed contract (`shared/gameEvents.ts`): server authoritative for throws, rate limit and tally; clients only animate
- Typed `Record<Union, ...>` registries: new bosses, class and throwables as compile-checked entries
- howler (existing sound layer) for whoosh/splat/flip; gsap only as a last resort

**Do not add:** any physics engine; pixi/ogl/meshline for splats; particle or VFX libraries; XState or behavior-tree libraries for bosses; sprite tooling.

`matter-js` is declared but has zero imports: remove it as small debt or leave it, but do not build on it. `.planning/codebase/STACK.md` is stale (fiber 8.18 / drei 9.122 vs `package.json` fiber ^9.8.2 / drei ^10.7.9); treat `package.json` as the truth.

### Expected Features

**Must have (table stakes, Simple mode):** hidden votes until simultaneous reveal (server never broadcasts values pre-reveal); voted/pending indicator (face-down card or empty slot); distribution and mode/median/nearest-card display (not a decimal mean); re-vote and next ticket with no boss; change vote before reveal; `?` and break cards; spectator role with no combat role; host-only mode toggle visible to all (default Battle); optional timer; reconnect keeps the seat and played card.

**Should have (differentiators):** round-table tavern with seated avatars; throwing with safety rules; splat that fades after a few seconds (client-only, TTL); per-session "most thrown at" stat on the session summary (cosmetic, never lifetime); vote and consensus XP still count, combat XP does not.

**New content (P1):**
- **2 bosses:** recommended **Heisenbug** (random targeting plus phase-out) and **Meeting Lich** (debuff and silence), both inside existing `AttackPattern` and `specialType` shapes. Reject Dependency Hell Spider (needs boss-side minion spawning with no owner).
- **1 class:** recommended **Artificer** (support/control): fills the thin healer/support niche and uses the idle `debuff` effect with a new `vulnerable` type. Not a sixth DPS.
- **2-3 new combat consumables:** fix `selectRandomItemType()` to derive from the registry; it is hardcoded and would silently never award new items.
- **Spectator reanimation:** with a cap, a threshold, a time window and a defined reward rule.

**Defer (v6.x and later):** optional auto-reveal; extra throwables; boss-specific ability interactions; mid-session mode switch; boss-side minions; persistent cross-session "most thrown at" history; more classes.

**Anti-features to hold the line on:** throwing during voting or countdown; persistent stains; XP or damage for throwing; custom-image throwables; a hidden boss running under Simple mode; classes that alter or reveal votes; unlimited reanimation; full-HP revival; bosses that punish slow voting.

### Architecture Approach

The mode is one flag, resolved in one place. `Lobby.gameMode` selects a `GameModeProfile` (`Record<GameMode, GameModeProfile>`) with two hooks, `onRoundBegin` and `onTicketClosed`. A new estimation owner calls `beginRound(lobbyId, ticketIndex)`, which replaces three duplicated start paths and always arms the voting timeout. It owns lifecycle only; the lobby's `currentScore` / `hasSubmittedScore` stay the vote store, so there is no second copy.

The reward side is already decoupled: ProgressionManager, ClassMasteryManager and StatsTracker react to `estimation:*` events, and combat-only XP cannot fire without combat events, so "no combat XP" is structural. Server phases stay as they are (`'battle'` means "round in progress"; do not rename it). The client branches in `GamePage.tsx` to a new `SimpleTableScreen`, which reuses `LobbyAvatar`, `ScoreSubmission`, `Discussion` and the extracted Victory/NextLevel/GameOver panels.

**Major components:**
1. Estimation owner (new, `server/domains/`): round lifecycle, vote, reveal, discussion, consensus, close, per-round timeout re-arm.
2. `GameModeProfile` (new, `server/domains/modes/`): the only place that knows what a mode does at round begin and ticket close. Companion changes: one `COMBAT_ONLY_EVENTS` guard in the `on()` wrapper, an item-award skip, a `hasCombat` guard in `ComboManager`.
3. `EffectStore` (new): extract the module-private buff/debuff maps out of `domains/index.ts`; inject narrow read deps into CombatManager (crit, slow), the damage interceptor (dodge) and AbilityManager (cooldown).
4. ThrowManager plus `shared/throwableTypes.ts` (new): validates throws, emits `simple:item_thrown`, feeds StatsTracker. Separate from `ItemManager` and `ItemType`.
5. `SimpleTableScreen` (new, DOM): seats from a pure `getSeatPosition`, face-down and flipped cards, throw UI, splat layer.
6. CombatManager (extended): `addReanimationCharge` and `reanimateBoss`; stays the sole boss-HP owner, the lobby projection copies from it.

### Critical Pitfalls

1. **Third estimation model during the extraction (INT-1 again).** Single cut per flow: move the state and delete the GameState fields in the same commit. Pin the INT-1 flow with a characterization test first. Keep `voterIds` and `votingStartedAt` in event payloads. No `tableCards` or mirror store. Gate with a grep that the old fields have zero references.
2. **Combat leaking into Simple mode.** Route every combat-arming path through the one profile seam. Prefer "combat never initialised" over "muted". Drop `boss_damage` and `revival` XP in Simple lobbies as a backstop. Fake-timer test: 10 minutes, zero `combat:*` emits, only estimation timers.
3. **Vote values leaking before reveal once cards are on the table.** Face-down card renders from `hasVoted` only. Values cross the wire only in `estimation:votes_revealed`. Build snapshots through an explicit `toClientLobby()` allowlist. Payload-scan contract test with sentinel values, including the reconnect snapshot. Never log vote values.
4. **DOM-table performance and seat drift (R3F pitfalls translated).** Cap concurrent splats per target and per lobby. `AnimatePresence` cleanup so nodes never accumulate. Never `setState` per frame; drive animation from motion values or refs, with a render-count guard like the v6.0 guardrails. Geometry as pure, tested helpers. Verify mobile landscape layout with 44px tap targets, safe-area insets and 8+ avatars on a real phone. Seats from a stable index and a max-seats layout, so joins do not move avatars; the client never recomputes seats from list order. Seat layout must not go into the 1768-line `Lobby.tsx`.
5. **Timeout and reanimation races.** Arm the voting timeout from the single owner with a ticket-generation guard: clear first, bail if generation or phase changed, clear on reveal, finalize, next level and destroy. Reanimation uses the same guard: only inside the boss-death wait window while phase is `battle`, capped at 1 per ticket, cancelled when estimation completes. Count `boss_defeated` once per ticket.
6. **Throw abuse and mode-switch crashes.** New `throw_item` event, never `use_item` or `player_projectile`. Add it to `WS_RATE_LIMITS`. The server picks everything; throws have zero gameplay side effects. Reject mode changes outside the pre-game lobby phase, host only, inside the error-safe `on()` wrapper.
7. **Registry and contract gaps.** `tsc` passing is false confidence for untyped maps. Derive the hand-maintained `AvatarClassSchema` zod enum from `AVATAR_CLASSES`. Grep every existing boss and class to build the add-a-boss/class checklist. Class-mastery migrations via `drizzle-kit generate` (never `push`). Generated combo pair matrix with a coverage test. Recorded live two-client check for every new socket event (INT-1/INT-5 lesson).

## Implications for Roadmap

The four files largely agree on order. Phase numbering continues at 53. Two tracks fork after Phase 53: Simple (55 to 58) and Content (54, 59 to 62). They share `shared/gameEvents.ts`, `server/websocket.ts` and `server/domains/index.ts`, so coordinate merges. Each phase merge must stay shippable, because a push to `main` auto-deploys prod. PR title scopes: auth/game/ui/api/db/infra/deps/ci.

### Phase 53: Estimation extraction and per-ticket timeout re-arm
**Rationale:** biggest risk and the foundation. Simple mode needs boss-agnostic `beginRound` and ticket-close seams that do not exist, and `completeConsensus` hard-requires `lobby.boss`. Doing it alone makes any regression attributable.
**Delivers:** new estimation owner extracted from `gameState.ts` (order: voting timeout, submit/checkVotingCompletion, reveal cascade, discussion, `completeConsensus`); `beginRound` replaces the three start paths; timeout armed every ticket with a generation guard; dead code deleted (`proceedNextLevel`, `startTimer`, `startGame`/`proceedToNextPhase`, unreachable disconnect copy, duplicate `removePlayer`); disconnected-player completion checks routed to SessionManager; folds in the all-'?' spectator-host soft-lock and the mid-battle-join-jumps-to-discussion bug.
**Avoids:** Pitfalls 1 and 5. Characterization tests first: ticket 2+ timeout, `proceed_next_level` end to end, INT-1 flow.

### Phase 54: Ability-effect consumers
**Rationale:** prerequisite for new class and abilities; re-tunes existing fights deliberately. Independent of 53 if 53 stays out of `domains/index.ts`.
**Delivers:** `EffectStore` extraction; crit_boost (before the damage-boost second hit, `isCrit` on `combat:boss_damaged`); dodge (in `damageInterceptor` before shield); cooldown_reduction in AbilityManager (effective duration for state and emit); attack_slow in `scheduleNextAttack`; Aura of Dread `power: 0` data fix with a defined unit; injectable RNG; Divine Intervention vs Holy Shield stacking regression test (and the 38 unblocked damage).
**Avoids:** Pitfall 7.

### Phase 55: Victory and phase-panel extraction (client)
**Rationale:** required before the Simple client (shared panels) and reanimation (defines where rewards fire). It is the "victory screen promoted to its own phase" item.
**Delivers:** `VictoryScreen`, `NextLevelScreen`, `GameOverScreen` out of `BattleScreen.tsx`; closes the deferred Phase 33/35 verification items alongside.

### Phase 56: Game mode flag and profile (server)
**Rationale:** builds on 53; contract before any table UI.
**Delivers:** `GameMode` type, `Lobby.gameMode`, `update_game_mode` (host-only, pre-game only) with zod schema and rate limit; `GameModeProfile`; `COMBAT_ONLY_EVENTS` guard; `usesCombat` guards in `endBattleIfPartyDown`/`checkGameOver`; item-award skip; `ComboManager` `hasCombat` guard; `battle_started` boss optional; mode on snapshot, join response and `session:settings_updated`; server-assigned seat index if chosen; XP-layer backstop; `stopAllTimers` coverage.
**Acceptance:** a headless Simple lobby votes through 2 tickets with zero `combat:*` events and no `boss` in payloads, vote and consensus XP awarded, timeout firing on ticket 2; reconnect test returns the mode.

### Phase 57: Simple mode client (round table)
**Rationale:** depends on 55 and 56; user-visible half of Simple mode.
**Delivers:** settings toggle with mode badge; `SimpleTableScreen` (DOM, framer-motion); seats from pure `getSeatPosition`; face-down and flipped cards with voted/pending indicator; spectator rail; reuse of Discussion and shared phase panels; hidden battle UI; tutorial/narrator skips combat steps; reduced-motion support. Seated avatars do not run `useLobbyMovement`.
**Avoids:** Pitfalls 3 (privacy contract test lands with the first card event), 4, 9.

### Phase 58: Throwing
**Rationale:** needs the table and per-player `hasVoted` state.
**Delivers:** `shared/throwableTypes.ts`; `throw_item` and `simple:item_thrown` (bridged, sequenced, in `_BRIDGE_COVERAGE`); rate limit plus per-target cooldown and cap; StatsTracker counters (`throwsMade`, `timesThrownAt`); client splat layer with TTL and caps; "most thrown at" on session summary only; host kill-switch; per-player opt-out (silent reject); no XP, no damage.
**Avoids:** Pitfall 6.

### Phase 59: New bosses
**Rationale:** registry additions independent of the Simple track; best after 54.
**Delivers:** Heisenbug and Meeting Lich (9 patterns each, 3 per HP phase); sprite assets plus a test that every boss sprite exists; per-boss presentation (`BossDisplay.tsx`, `BossTools.tsx`); status-icon strip for signature mechanics; victory flavor lines; random pool vs gated decision; seeded fight-simulation test at 2/5/8 players.

### Phase 60: New class, abilities and items
**Rationale:** needs Phase 54 consumers; widest fan-out; art is the long pole.
**Delivers:** Artificer (or alternative) across `AvatarClass`, `AVATAR_CLASSES`, `CLASS_ABILITY_CONFIGS`, `CLASS_ABILITIES`, derived `AvatarClassSchema`, client sprites and selection UI; `vulnerable` debuff with a damage-path consumer; combos for every class pair (generated matrix test); mastery migration via `drizzle-kit generate`; 2-3 consumables with registry-derived item award.

### Phase 61: Spectator boss reanimation
**Rationale:** highest-risk content; touches revive path and reward timing. Needs 55, 54, ideally 59.
**Delivers:** `CombatManager.addReanimationCharge` / `reanimateBoss`; `combat:boss_reanimated` and progress events; threshold scaled by spectator count; revive at a fraction of max HP; attack loop restart and projection sync (clear `defeated`); cap 1 per ticket and a 20-30 s window; no-op without spectators; rewards rule; resolves the "dual-boss-hp revive" deferred item; one `boss_defeated` per ticket counted at ticket close (also fixes "Bosses Slain 0").

### Phase 62: Bug, UAT and debt sweep
**Delivers:** live re-verification of "fixed, needs live check" bugs (boss downs ending the game, ticket-1 combat, revival, mobile landscape D-pad); remote-avatar jump/movement sync (Battle); MaxListenersExceededWarning; downed banner overlapping boss title; remove or document `matter-js`; refresh `.planning/codebase/STACK.md`; correct the `PROJECT.md` EstimationManager wording.

### Phase Ordering Rationale

- 53 first: Simple mode and the timeout fix depend on the round seams. The existing characterization suite (`gameState.voteCast`, `consensusRewards`, `discussionFinalize`, `battleCompleteNoDiscussion`, `websocket.handlers`) makes the extraction safe.
- 54 before 59 and 60: otherwise new bosses and the class build on inert effects and shift balance twice.
- 55 before 57 and 61: shared phase panels and a defined place for reward timing.
- 56 before 57 and 58: server contract before UI; combat kept out structurally.
- 61 last of the content work: depends on the most.

### Research Flags

Needs deeper research during planning:
- **Phase 53:** timing-sensitive, ~600 lines; map every reader of `getVoters`, `getVotingStartTime`, `checkVotingCompletion`, `isPlayerDisconnected`; confirm whether combat loops keep running during `discussion`.
- **Phases 57/58:** spike DOM layout geometry, splat caps and a mobile performance budget (real phone, 8+ avatars); rate-limit and cooldown numbers need playtest; verify framer-motion keyframe and `preserve-3d` claims.
- **Phase 59:** whether bosses need mechanics beyond pattern tables (`performBossAttack` ignores `specialType`); whether to build a seeded simulation harness.
- **Phase 61:** BossStateMachine reset after reviving a phase-3 boss; loop restart; reward deferral; boss-defeat double counting; design against the promoted victory phase.

Standard patterns: 54 (subtlety: crit ordering vs damage-boost second hit), 55, 56 (confirm `battle_started` typing, Redis rehydration without `gameMode`, `ComboManager.handleFullConsensus` without combat), 60, 62.

## Open product questions (user decision before or during requirements)

1. **Throw timing.** Only after the thrower has voted? Block throws at players who have not voted? Block during countdown and reveal animation?
2. **Throw opt-out.** Per-player "no throwing at me" toggle, silent reject?
3. **Host kill-switch.** Lobby setting that disables throwing while staying in Simple mode?
4. **Spectators throwing.** May spectators throw? May anyone throw at themselves?
5. **Class mastery in Simple mode.** Vote/consensus class XP accrues by default; keep it, or make class cosmetic in Simple mode?
6. **Lifetime stats in Simple mode.** Do Simple sessions count toward persisted lifetime stats?
7. **Reanimation reward timing.** Defer combat XP and item drop until the boss stays dead, or pay on first death?
8. **New class shape.** Artificer (support/control, `vulnerable` debuff) or Tactician (taunt, needs a taunt consumer in boss targeting)?
9. **Art.** New sprites for 2 bosses and the class, or palette swaps this milestone?
10. **New boss availability.** In the random pool immediately, or gated by ticket index or level?
11. **Mid-game mode switching.** Pre-game only, or between tickets?
12. **Design numbers.** Reanimation threshold, revive HP (25%), cap (1), window (20-30 s), crit multiplier, throw cooldowns: confirm or accept as playtest-tunable.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM-HIGH | Versions and "no new dependency" verdict from `package.json` and source (HIGH). framer-motion and drei API claims from training knowledge, not re-checked against Context7 (MEDIUM). Confirm with a spike. |
| Features | MEDIUM | Existing-content tables read from source (HIGH). Competitor claims unverified (LOW-MEDIUM). Throw and reanimation bounds are design reasoning. |
| Architecture | HIGH (current state), MEDIUM (designs) | Read from the tree, including git history for `510c23f`. Designs not prototyped. |
| Pitfalls | MEDIUM-HIGH | Grounded in the v6.0 audit and code spot checks. R3F guidance translated to DOM. Numeric budgets LOW. |

**Overall confidence:** MEDIUM-HIGH: strong enough to roadmap now; numbers and unverified API behaviours need validation in phase research and spikes.

### Gaps to Address

- **Combat during discussion (Battle):** unverified whether the boss attack loop keeps running after `battle -> discussion`; affects reanimation timing. Check in Phase 53 research.
- **`ComboManager.handleFullConsensus` without combat:** read, not executed. Confirm with a Simple-lobby test in Phase 56.
- **Seat identity source:** ARCHITECTURE uses array order of non-spectator players; PITFALLS uses a server-assigned `seatIndex`. Pick one in Phase 56/57 planning (server-assigned is more robust to grace-period disconnects and mid-ticket joins).
- **Boss mechanics beyond patterns:** `specialType` unused by `performBossAttack`; Phase 59 scope depends on it.
- **`BattleScreen` phase-panel coupling and `battle_started` boss typing:** confirm during 55 and 56.
- **Prod DB:** check the class-mastery column and any CHECK constraint for the new class; use generated migrations.
- **Stale docs:** `.planning/codebase/STACK.md` and `.planning/codebase/ARCHITECTURE.md` (2026-02-01) are partly stale.
- **Tuning numbers:** rate limits, caps, node budgets and HP fractions are starting guesses; require playtest.

## Sources

### Primary (HIGH confidence)
- `package.json`, `.planning/PROJECT.md`, `.planning/milestones/v6.0-MILESTONE-AUDIT.md`
- Source reads: `server/gameState.ts`, `server/websocket.ts`, `server/domains/*`, `server/domains/boss-ai/**`, `server/events/ClientEventEmitter.ts`, `server/middleware/socketRateLimiter.ts`, `shared/*` (gameEvents, socket-schemas, abilityTypes, classMasteryTypes, comboTypes, itemTypes, statsTypes), `client/src/pages/GamePage.tsx`, `client/src/components/game/{BattleScreen,TavernScene,Lobby,LobbyAvatar,avatarPlacement}.tsx`
- Git history: commits `510c23f` and `08da616` (EstimationManager removal)
- Orchestrator verification of the EstimationManager deletion and the DOM-sprite lobby

### Secondary (MEDIUM confidence)
- framer-motion keyframe, `AnimatePresence` and `preserve-3d` behavior; drei component names (training knowledge)
- General instancing, pooling and render-budget practice, applied by analogy to DOM

### Tertiary (LOW confidence)
- Competitor behavior (Planning Poker Online, PlanITpoker, Parabol, Scrum Poker for Jira)
- All numeric limits and design constants
- The `framer-motion-3d` deprecation claim

---
*Research completed: 2026-12-11*
*Ready for roadmap: yes*
