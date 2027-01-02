# Roadmap: ScrumMonsters

## Milestones

- ✅ **v1.0 Domain Separation** — Phases 1-6 (shipped 2026-02-02)
- ✅ **v1.2 SDLC Best Practices** — Phases 7-14 (shipped 2026-02-03)
- ✅ **v1.3 Game Progression** — Phases 15-20 (shipped 2026-02-11)
- ✅ **v2.0 UI Redesign & Mobile** — Phases 21-25 (shipped 2026-02-19)
- ✅ **v3.0 Production Optimization** — Phases 26-29 (shipped 2026-02-20)
- ✅ **v3.1 Tech Debt Cleanup** — Phases 30-31 (completed 2026-02-24, 1 plan deferred)
- ✅ **v4.0 Hosting & Deployment** — Phases 32-36 (shipped 2026-03-11)
- ✅ **v5.0 UX & Onboarding** — Phases 37-46 (shipped 2026-06-17)
- ✅ **v6.0 Maintainability & Extensibility** — Phases 47-52 (shipped 2026-12-11)
- 🚧 **v6.1 Simple Mode & Content Expansion** — Phases 53-62 (in progress)

## Phases

<details>
<summary>✅ v1.0 Domain Separation (Phases 1-6) — SHIPPED 2026-02-02</summary>

See `.planning/milestones/v1.0-ROADMAP.md`

</details>

<details>
<summary>✅ v1.2 SDLC Best Practices (Phases 7-14) — SHIPPED 2026-02-03</summary>

See `.planning/milestones/v1.2-ROADMAP.md`

</details>

<details>
<summary>✅ v1.3 Game Progression (Phases 15-20) — SHIPPED 2026-02-11</summary>

See `.planning/milestones/v1.3-ROADMAP.md`

</details>

<details>
<summary>✅ v2.0 UI Redesign & Mobile (Phases 21-25) — SHIPPED 2026-02-19</summary>

See `.planning/milestones/v2.0-ROADMAP.md`

</details>

<details>
<summary>✅ v3.0 Production Optimization (Phases 26-29) — SHIPPED 2026-02-20</summary>

See `.planning/milestones/v3.0-ROADMAP.md`

</details>

<details>
<summary>✅ v3.1 Tech Debt Cleanup (Phases 30-31) — SHIPPED 2026-02-24</summary>

See `.planning/milestones/v3.1-ROADMAP.md`

</details>

<details>
<summary>✅ v4.0 Hosting & Deployment (Phases 32-36) — SHIPPED 2026-03-11</summary>

See `.planning/milestones/v4.0-ROADMAP.md`

</details>

<details>
<summary>✅ v5.0 UX &amp; Onboarding (Phases 37-46) — SHIPPED 2026-06-17</summary>

See `.planning/milestones/v5.0-ROADMAP.md`

</details>

<details>
<summary>✅ v6.0 Maintainability &amp; Extensibility (Phases 47-52) — SHIPPED 2026-12-11</summary>

See `.planning/milestones/v6.0-ROADMAP.md`

</details>

## v6.1 Simple Mode & Content Expansion (Phases 53-68)

**Milestone goal:** Add a no-combat Simple mode (round table, face-down cards, light item throwing) and expand combat content (ability effects, 2 bosses, 1 class, items, spectator reanimation), without breaking Battle mode.

**Decisions fixed before planning:** Heisenbug and Meeting Lich are gated (not in the random pool from ticket 1). Boss and class sprite art is drafted by Claude and approved by the user (human-approval checkpoint in Phases 59 and 60). Mode switching is pre-game only. Seats are server-assigned. Reanimation rewards wait until the boss stays dead. The table is built in the DOM, with no new runtime dependencies. Each phase merge must stay shippable, since a push to `main` auto-deploys prod. PR title scopes: auth/game/ui/api/db/infra/deps/ci.

### Phases

- [x] **Phase 53: Estimation Extraction & Per-Ticket Timeout** - One server-side estimation owner, timeout on every ticket, dead duplicate paths deleted (completed 2026-12-12)
- [x] **Phase 54: Ability-Effect Consumers & Fight Simulator** - Crit, dodge, cooldown reduction, attack slow and shield stacking become real, tuned with a seeded simulator
 (completed 2026-12-13)

- [x] **Phase 55: Victory & Phase Screens** - Victory, next-level and game-over become shared standalone screens (completed 2026-12-14)
- [x] **Phase 55.1: Live Playtest Fixes** (INSERTED) - Fixes from the 2026-12-14 live game: performance on weak machines, WebGL recovery, movement and effects sync, combat balance, volume, host transfer (completed 2026-12-16)
- [x] **Phase 56: Game Mode Flag & Profile** - Host picks Battle or Simple pre-game; Simple lobbies never run combat (completed 2026-12-18)
- [x] **Phase 57: Simple Mode Round Table** - Seated avatars, face-down cards, reveal flip, spread display, mobile-ready (completed 2026-12-20)
- [x] **Phase 58: Throwing** - Safe, rate-limited item throwing at the table with fading splats (completed 2026-12-25)
- [x] **Phase 59: New Bosses** - Heisenbug and Meeting Lich, gated, with approved sprite art (completed 2026-12-27)
- [x] **Phase 60: New Class & Combat Items** - Artificer class with approved art, combos, mastery saving, new consumables, registry-driven drops (completed 2027-01-02)
- [ ] **Phase 61: Spectator Boss Reanimation** - Spectators can revive a fallen boss once per ticket; rewards wait until it stays dead
- [ ] **Phase 62: Live Verification & Debt Sweep** - Live checks of earlier bug fixes, remote avatar sync, small debt and doc fixes
- [x] **Phase 63: Per-team Consensus** - Developers and QA agree within their own team; both values are recorded per ticket (completed 2026-12-16)
- [x] **Phase 64: Kick Disconnected Players** - The host can remove an offline player from the lobby (completed 2026-12-29)
- [x] **Phase 65: Link Previews** - Shared links, invites included, unfurl with an engaging image in chat and social apps (completed 2026-12-29)
- [x] **Phase 66: Mobile Screens** - The game is usable on a phone, starting with the battle screen (completed 2026-12-28)
- [x] **Phase 67: Simple Table on Phones** - Voting at the Simple table needs no scrolling on a phone (completed 2026-12-30)
- [ ] **Phase 68: Masculine & Feminine Class Art** - Every class has a masculine and a feminine version, and each player picks one

### Phase Details

### Phase 53: Estimation Extraction & Per-Ticket Timeout

**Goal**: Voting, reveal, discussion and consensus run in a single server-side estimation owner, and every ticket gets its voting timeout
**Depends on**: Nothing (first phase of v6.1)
**Requirements**: ESTM-01, ESTM-02, ESTM-03, ESTM-04, ESTM-05, ESTM-06
**Success Criteria** (what must be TRUE):

  1. On ticket 2 and every later ticket, an unfinished vote ends at the 3-minute timeout, and a timer left from ticket 1 never fires into ticket 2
  2. Each consensus still awards account XP, class XP, combo ultimate and consensus stats exactly once
  3. A lobby whose spectator host sees every vote as '?' can still move on from discussion
  4. A player joining mid-battle stays in the battle instead of jumping the lobby to discussion
  5. `gameState.ts` no longer holds a copy of vote or round state, and the dead paths (`proceedNextLevel`, `startTimer`, `startGame`/`proceedToNextPhase`, duplicate disconnect and host-transfer code) are gone

**Plans**: 12 plans in 9 waves

Plans:
**Wave 1**

- [x] 53-01-PLAN.md — Extract start_battle/submit_score/proceed_next_level/force_reveal handlers + shared estimation test harness
- [x] 53-04-PLAN.md — CombatManager.stopAttackLoops seam (D-21)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 53-02-PLAN.md — Characterization: timeouts, proceed_next_level, completion rules, joiners/leavers (it.fails for planned fixes)
- [x] 53-03-PLAN.md — Characterization: exactly-once consensus rewards, reveal wire order, ESTM-05, combat after reveal

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 53-05-PLAN.md — EstimationManager + single reveal/force path cutover, combat stop at reveal, delete forceVotingProgression and host-timer family

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 53-06-PLAN.md — beginRound + guarded per-ticket voting timeout, no-vote re-arm, host timer length + clamp, timer_updated event

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 53-07-PLAN.md — Voting/completion cutover, deferred leave/switch/disconnect recheck, D-19 vote clear, assign_team emits team_changed
- [x] 53-08-PLAN.md — Client: countdown only in battle when enabled, timer_updated handler, switched-voter vote clear

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 53-09-PLAN.md — Ticket close in EstimationManager behind a battle seam, bossFactory, delete dead round methods

**Wave 7** *(blocked on Wave 6 completion)*

- [x] 53-10-PLAN.md — Discussion votes, consensus countdown, Advance Now, host finalize (ESTM-05, D-16 roster)

**Wave 8** *(blocked on Wave 7 completion)*

- [x] 53-11-PLAN.md — D-22 fixes: per-ticket battle clock, truthful teamBreakdown, Advance Now without consensus

**Wave 9** *(blocked on Wave 8 completion)*

- [x] 53-12-PLAN.md — Delete GameState disconnect copy + duplicate host transfer, move last vote writes, ESTM-04 grep gate in CI

**Research flag**: Deeper research during planning (timing-sensitive, ~600 lines; map every reader of vote state; check whether combat loops run during discussion). Write characterization tests first.

### Phase 54: Ability-Effect Consumers & Fight Simulator

**Goal**: Existing ability effects that were inert now change fights, and balance is measured by a deterministic simulator
**Depends on**: Phase 53 (sequencing; keeps merges in `server/domains/index.ts` apart)
**Requirements**: ABIL-05, ABIL-06, ABIL-07, ABIL-08, ABIL-09, BAL-02
**Success Criteria** (what must be TRUE):

  1. A player under a crit boost sometimes lands critical hits, and other players see the crit
  2. A player under a dodge buff sometimes avoids a boss hit
  3. Cooldown reduction shortens ability cooldowns, and the on-screen cooldown matches the server
  4. Aura of Dread visibly slows the boss's attack rate
  5. Divine Intervention never replaces a stronger Holy Shield, and damage is blocked correctly with both active
  6. A seeded simulator run reproduces the same fight at 2, 5 and 8 players for every boss and prints a balance report

**Plans**: 14 plans in 6 waves

Plans:
**Wave 1**

- [x] 54-01-PLAN.md — Injectable rng in CombatManager/BossAI/PatternSequencer, per-boss hpMultiplier, defeat check on ability kills
- [x] 54-02-PLAN.md — Effect contracts (wire + internal events, constants) and the extracted EffectStore with layered shields and snapshot
- [x] 54-03-PLAN.md — Time Warp cooldown reduction in AbilityManager (compute-once) + client countdown test
- [x] 54-04-PLAN.md — Install @sinonjs/fake-timers behind a human legitimacy checkpoint

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 54-05-PLAN.md — Crit roll (x2, isCrit) and Aura of Dread attack slow in CombatManager
- [x] 54-06-PLAN.md — combatEffects.ts (dodge-before-shield interceptor, effect hooks) and index.ts rewired onto EffectStore
- [x] 54-07-PLAN.md — ClientEventEmitter bridges for crit/dodge/effects and the late-join effect snapshot
- [x] 54-08-PLAN.md — Client FloatingDamage crit/dodge variants, store slices and socket handlers

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 54-09-PLAN.md — Production wiring of EffectStore reads + canCrit, end-to-end consumer tests
- [x] 54-10-PLAN.md — DODGE popup and buff icon row on avatars, boss CRIT! popup and Slowed chip
- [x] 54-11-PLAN.md — Simulator core: seeded rng, parties, sim players, runFight + determinism tests

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 54-12-PLAN.md — Balance report, npm run sim CLI, committed baseline report

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 54-13-PLAN.md — describeAbility for all 20 abilities, new effect powers, registry parity

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 54-14-PLAN.md — Tune bosses/effects into the band, CI band test, committed after report

**UI hint**: yes

### Phase 55: Victory & Phase Screens

**Goal**: Victory, next-level and game-over are standalone screens that Battle and Simple mode can share
**Depends on**: Phase 53
**Requirements**: FLOW-08, FLOW-09
**Success Criteria** (what must be TRUE):

  1. Winning a ticket shows a victory screen as its own phase, not a panel inside the battle screen
  2. The victory screen scrolls on a short viewport with many tickets
  3. Next-level and game-over screens render from the same shared components Simple mode will use, with Battle mode unchanged

**Plans**: 8 plans in 4 waves

Plans:
**Wave 1**

- [x] 55-01-PLAN.md — Shared leaf pieces: results formatter (D-08), copy-feedback hook, shared TicketResultRow with safe Jira link (D-04)
- [x] 55-02-PLAN.md — EndScreenShell (scroll container, sticky Actions bar, background, music, fade) and useLeaveGame (D-07)
- [x] 55-03-PLAN.md — Battle slot nodes: victory/boss art, Boss Defeated, defeat art and party-fell text, Battle Report (D-03, D-05)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 55-04-PLAN.md — TicketCompleteScreen ("Objective Complete!", Up next, host Next/Copy/Abandon bar)
- [x] 55-05-PLAN.md — VictoryScreen (D-09 order, collapsed ticket list, success sound, Back to Lobby / Copy All / Leave Game)
- [x] 55-06-PLAN.md — GameOverScreen ("Session ended", Current Objective, estimate form removed, Back to Lobby / Leave Game)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 55-07-PLAN.md — Route end phases from GamePage, delete BattleScreen end cases and phases/, strip end-phase HUD buttons

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 55-08-PLAN.md — Playwright end-screen flow and victory scroll geometry at 800x600 / 844x390; close bug note

**UI hint**: yes

### Phase 55.1: Live Playtest Fixes (INSERTED)

**Goal**: The problems found in the 2026-12-14 live prod game (about 12 players) are fixed. The game runs well on weaker machines, combat feedback reads correctly, and hosts can hand off or share control
**Depends on**: Phase 55
**Requirements**: TBD (from the source todos below)
**Origin**: Live prod playtest feedback and server metrics (user, 2026-12-14)
**Source todos** (fold all of these during discuss-phase; the matcher scores every todo high against every phase, so use this list, not the scores):

  - **[HIGH]** `.planning/todos/pending/2026-12-14-performance-on-weak-machines.md`: FPS cap, quality setting, projectile budget
  - `.planning/todos/pending/2026-12-14-webgl-context-loss-in-live-game.md`: 13 unrecovered context losses in one game
  - `.planning/todos/pending/2026-12-14-smooth-lobby-walk-plus-jump-movement.md`: no increase in the server send rate
  - `.planning/todos/pending/2026-12-14-afterimages-stuck-after-airborne-haste-slow.md`
  - `.planning/todos/pending/2026-12-14-resync-active-effects-on-lobby-rejoin.md`
  - `.planning/todos/pending/2026-12-14-boss-hp-bar-barely-moves.md`: boss HP scale and minion heal balance
  - `.planning/todos/pending/2026-12-14-spectator-minion-damage-too-high.md`
  - `.planning/todos/pending/2026-12-14-log-game-error-reasons.md`
  - `.planning/todos/pending/2026-12-14-volume-control-setting.md`: saved master volume, default 75%
  - `.planning/todos/pending/2026-12-14-host-transfer-and-co-hosts.md`
  - Not in this phase: `2026-12-14-clarify-discussion-finalize-buttons.md` goes to **Phase 63**, which rebuilds the Finalize screen for per-team values.

**Success Criteria** (what must be TRUE):

  1. A 10+ player battle stays playable on a low-end machine (CPU throttled 4-6x in DevTools): a Low/Auto quality setting caps FPS, projectiles and particles, and the setting is saved
  2. A lost WebGL context recovers without a page reload, and the context-loss telemetry says which devices and scenes caused it
  3. Walking and jumping together look smooth for the local player and for remote players, without a higher position send rate, and haste/slow afterimages always fade within about 300ms
  4. A player who rejoins, and everyone watching them, still sees every active spell effect
  5. The boss HP bar visibly drops during a battle, and spectator minions can no longer down most of the party on their own
  6. Every `game_error` sent to a client is also logged at warn level with its reason
  7. A saved volume slider (default 75%) controls all game, lobby and YouTube audio
  8. A host can promote another player to host and add or remove co-hosts; host-only actions go through one permission check, and a same-name join cannot take over a host or co-host

**Plans:** 29/29 plans complete
**UI hint**: yes

Plans:

- [x] 55.1-01-PLAN.md — Wave 1: quality store, GPU probe, FPS sampler, Auto step-down (D-01..D-05)
- [x] 55.1-02-PLAN.md — Wave 1: shared canPerform permission helper + client hooks, Lobby.coHostIds (D-16, D-17)
- [x] 55.1-03-PLAN.md — Wave 1: context-loss telemetry schema, rate-limited route, gpu_class metric (D-07)
- [x] 55.1-04-PLAN.md — Wave 1: throttled-CPU perf harness + BEFORE baseline (D-06)
- [x] 55.1-05-PLAN.md — Wave 2: budgeted time-based projectiles + projectile relay throttle (D-02)
- [x] 55.1-06-PLAN.md — Wave 2: shared sprite clock, Reduced idle, particle scaling (D-02, D-03)
- [x] 55.1-07-PLAN.md — Wave 2: tavern canvas frame cap, second-loss fallback, richer telemetry (D-07)
- [x] 55.1-08-PLAN.md — Wave 2: one-loop lobby movement, afterimage and interpolation modules (D-08)
- [x] 55.1-09-PLAN.md — Wave 2: Settings popover with Quality and Animations (D-01, D-03, D-14)
- [x] 55.1-10-PLAN.md — Wave 3: lobby wiring for interpolated remotes, transform movement, CSS afterimages (D-08)
- [x] 55.1-11-PLAN.md — Wave 4: perf AFTER numbers + visual check + deploy decision (checkpoint, D-06)
- [x] 55.1-27-PLAN.md — Wave 4 gap closure: hue animation off the root, Reduced GameButton, damage-number cap, ignore self-inflicted WebGL loss (S1, S2)
- [x] 55.1-28-PLAN.md — Wave 4 gap closure: narrow store selectors so battle events stop re-rendering the whole tree (S1)
- [x] 55.1-29-PLAN.md — Gap closure (UAT test 2): start the battle side panel below the boss card so the HP bar stays visible (S5)
- [x] 55.1-12-PLAN.md — Wave 5: emitGameError helper, warn logs, game_error counter (S6)
- [x] 55.1-13-PLAN.md — Wave 5: voting-time boss HP formula + simulator voting-round band (D-09)
- [x] 55.1-14-PLAN.md — Wave 5: co-host domain, handoff, succession, offline tracking (D-15..D-18)
- [x] 55.1-15-PLAN.md — Wave 5: master volume in the audio store, mute migration, YouTube volume (D-12, D-13)
- [x] 55.1-16-PLAN.md — Wave 6: minion heal cap and spectator damage scaling (D-10, D-11)
- [x] 55.1-17-PLAN.md — Wave 6: same-name join takeover fix (D-19)
- [x] 55.1-18-PLAN.md — Wave 6: Volume and Boss Music in the popover, old mute buttons removed (D-12..D-14)
- [x] 55.1-19-PLAN.md — Wave 6: server permission conversion in gameState/estimation/handlers (D-16, D-17)
- [x] 55.1-20-PLAN.md — Wave 6: client role sync + role-change toasts (D-15, D-17, D-18)
- [x] 55.1-21-PLAN.md — Wave 5: battle and end-screen gates on useCanPerform (D-16, D-17)
- [x] 55.1-22-PLAN.md — Wave 7: transfer_host / co-host socket events + websocket.ts checks (D-15..D-17)
- [x] 55.1-23-PLAN.md — Wave 8: player actions menu, role badge, discussion roster (D-15, D-16)
- [x] 55.1-24-PLAN.md — Wave 9: lobby chips menu, lobby gates, settings dialog, co-host hint (D-15..D-17)
- [x] 55.1-25-PLAN.md — Wave 8: shared magicWords, server lobby spell log, rejoin snapshot (S4)
- [x] 55.1-26-PLAN.md — Wave 10: client spell replay + closing walkthrough (checkpoint, S4-S8)

### Phase 56: Game Mode Flag & Profile

**Goal**: The host can choose Battle or Simple before the game starts, and a Simple lobby never runs combat
**Depends on**: Phase 53
**Requirements**: SIMPLE-01, SIMPLE-02, SIMPLE-08
**Success Criteria** (what must be TRUE):

  1. The host can switch a lobby between Battle and Simple in lobby settings, every player sees the current mode, and it locks once the first ticket starts
  2. A Simple lobby voting through several tickets shows no boss and has no combat timers, combat events or combat-only XP
  3. Voting, consensus and participation XP, class mastery XP and lifetime stats still count in Simple mode
  4. A player who reconnects sees the correct mode

**Plans**: 10 plans in 4 waves

Plans:
**Wave 1**

- [x] 56-01-PLAN.md — Shared game-mode contract: `GameMode`, required `Lobby.gameMode`, `update_game_mode` schema, create-lobby default, fixture type-check sweep (wave 1)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 56-02-PLAN.md — `GameModeProfile` seam (Battle/Simple), no item drops or combo ultimate in Simple (wave 2)
- [x] 56-03-PLAN.md — Boss-optional ticket close/auto-advance, no party wipe for Simple, real per-player voting speed in StatsTracker (D-24) (wave 2)
- [x] 56-04-PLAN.md — Host/co-host lobby-phase mode switch, Ready clear, combat-only event guard (wave 2)
- [x] 56-05-PLAN.md — Client presets remember the mode; store merges mode and local Ready (wave 2)
- [x] 56-06-PLAN.md — Simple ticket card, who-has-voted list, host bar, deck-only ScoreSubmission (wave 2)
- [x] 56-07-PLAN.md — SimpleReport with real voting speed, End Session label, shared useLobbyTheme hook (wave 2)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 56-08-PLAN.md — Server integration proofs: Simple flow, XP/stats incl. voting speed, stale combat, reconnect (wave 3)
- [x] 56-09-PLAN.md — SimpleScreen + GamePage routing, Simple end screens, switch toast (wave 3)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 56-10-PLAN.md — Mode badge, hint and toggle in the lobby header and Lobby Settings; "Start Estimating!" label for Simple (D-25) (wave 4)

**UI hint**: yes

### Phase 57: Simple Mode Round Table

**Goal**: Simple-mode players estimate around a round tavern table with face-down cards that flip on reveal
**Depends on**: Phase 55, Phase 56
**Requirements**: SIMPLE-03, SIMPLE-04, SIMPLE-05, SIMPLE-06, SIMPLE-07, SIMPLE-09, SIMPLE-10, SIMPLE-11
**Success Criteria** (what must be TRUE):

  1. Players sit at fixed server-assigned seats that survive reconnects and do not shift when others join or leave; spectators have a place with no combat role
  2. A player's face-down card appears at their seat once they vote, and no client receives vote values before the reveal, reconnect snapshots included
  3. On reveal the cards flip and the table shows the vote spread and the consensus or nearest card
  4. Players can change a vote before reveal, play '?' and break cards, re-vote and move to the next ticket; the host can enable the voting timer and auto-reveal
  5. The table is usable on a phone in portrait and landscape with 8+ players, 44px tap targets and reduced motion respected

**Plans**: 19 plans (12 in 6 waves, plus 7 gap-closure plans in 4 waves)
**UI hint**: yes
**Research flag**: Deeper research during planning (DOM layout geometry, mobile performance budget on a real phone, framer-motion `preserve-3d` flip behaviour)

Plans:
**Wave 1**

- [x] 57-01-PLAN.md — Close the pre-reveal vote leaks (teams[*], player_joined, yourPlayer) with a real-socket payload-scan contract test (D-32)
- [x] 57-02-PLAN.md — Break-vote literal, nearest-card/spread maths and seat geometry as pure tested helpers

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 57-03-PLAN.md — Shared contracts: Player.seatIndex, 'break' vote type, autoReveal setting, reveal countdown event, reveal reason; widen all vote types

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 57-04-PLAN.md — Server-assigned stable seats in SessionManager, carried on session events
- [x] 57-05-PLAN.md — EstimationRules mode seam: manual reveal, 3 s auto-reveal countdown, 15 s reconnect grace, timer gates
- [x] 57-06-PLAN.md — Client store wiring (seats, Simple vote clear, countdown) and the Simple-only auto-reveal setting
- [x] 57-07-PLAN.md — Table primitives: flip SeatCard, TableSeat, nameplate, spectator bench, sr-only voter list
- [x] 57-08-PLAN.md — Simple hand deck: break card, quiet change vote, post-reveal re-vote, phone grid

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 57-09-PLAN.md — Server Simple rules: break vote gate, any-card split finalize (D-29), vote clear on team switch (D-31)
- [x] 57-10-PLAN.md — SimpleTable composition and per-team results with staged finalize picks

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 57-11-PLAN.md — SimpleScreen swap to the table and hand; host bar Reveal cards / Advance Now / Finalize ticket

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 57-12-PLAN.md — E2E layout/reveal/a11y checks with socket bots and the phone walkthrough checkpoint

**Gap closure Wave 1** *(SIMPLE-11 / SC-5 and review warnings)*

- [x] 57-13-PLAN.md — Seat geometry rework with a drawn-box model: single phone column, stool rows below the oval, no seat above the top clearance or off screen (WR-06)
- [x] 57-14-PLAN.md — Server auto-reveal fixes: grace recheck across round boundaries (WR-01), dead countdown cancelled (WR-02), autoReveal locked outside the lobby (WR-03)
- [x] 57-15-PLAN.md — Simple hand reconciled with server vote state (WR-04) and a legible ☕ BreakGlyph

**Gap closure Wave 2** *(blocked on Gap closure Wave 1)*

- [x] 57-16-PLAN.md — Table box sized from the geometry (stool rows, top clearance) and a shorter phone oval for few players
- [x] 57-17-PLAN.md — Simple-screen polish: revealed ☕, full spectator names, quiet Online pill, Simple auto-advance wording

**Gap closure Wave 3** *(blocked on Gap closure Wave 2)*

- [x] 57-18-PLAN.md — Ungated e2e overlap checks for 8/16/32 voters at six sizes, deterministic bots (WR-07), SIMPLE-11 complete

**Gap closure Wave 4** *(blocked on Gap closure Wave 3)*

- [x] 57-19-PLAN.md — Real-phone walkthrough: address-bar scroll recheck and a 14+ voter table

### Phase 58: Throwing

**Goal**: Players at the table can throw items at each other for fun, safely and without gameplay effect
**Depends on**: Phase 57
**Requirements**: THROW-01, THROW-02, THROW-03, THROW-04, THROW-05, THROW-06, THROW-07, THROW-08
**Success Criteria** (what must be TRUE):

  1. A player who has voted can throw an item at another player who has voted; it arcs across the table and leaves a splat that fades after a few seconds
  2. Throws are refused during the countdown and reveal, at yourself, and at players still voting; spectators can throw at eligible players
  3. Rapid throwing is rate-limited, and throws never give XP or do damage
  4. A player can opt out of being thrown at, and the host can turn throwing off while staying in Simple mode
  5. The session summary shows who was thrown at most in that session only
  6. A player who has voted on enough tickets in the session sometimes blocks a throw with a class move, which leaves no splat and has no gameplay effect

**Plans**: 16 plans (7 waves)

Don't run this phase with `--auto` or `workflow.auto_advance`, and don't push `main` for other work until the art is approved in 58-09.

Plans:

**Wave 1**

- [x] 58-01-PLAN.md — Shared contract: items, limits, events and schemas
- [x] 58-02-PLAN.md — Ranger and rogue art swap (D-28), splat sound

**Wave 2** *(needs Wave 1)*

- [x] 58-03-PLAN.md — ThrowManager: eligibility, limits, blocks, title
- [x] 58-04-PLAN.md — Pixel art and class-move registry
- [x] 58-05-PLAN.md — Client throw store, eligibility, motion maths, socket listeners
- [x] 58-06-PLAN.md — Personal opt-out in the settings popover

**Wave 3** *(needs Wave 2)*

- [x] 58-07-PLAN.md — Host switch in Lobby Settings and the host bar
- [x] 58-08-PLAN.md — Server wiring, summary title, privacy contract test
- [x] 58-09-PLAN.md — Contact sheet and the user's art, class swap and sound approval (blocking)
- [x] 58-10-PLAN.md — Throw picker in the seat popover, phone tap area
- [x] 58-11-PLAN.md — Throw layer: flights, splats, wobble, private miss
- [x] 58-12-PLAN.md — One-time hint, screen-reader line, Tomato Magnet card

**Wave 4** *(needs the approval in 58-09)*

- [x] 58-13-PLAN.md — Class-move animations

**Wave 5**

- [x] 58-14-PLAN.md — End-to-end, layout, reduced-motion and accessibility checks

**Wave 6**

- [x] 58-15-PLAN.md — Throttled performance measurement and cap tuning

**Wave 7**

- [x] 58-16-PLAN.md — Walkthrough on a computer and a real phone (blocking), then ask before shipping

**UI hint**: yes
**Research flag**: Deeper research during planning (splat caps, cooldown and per-target cap numbers need playtest, mobile performance)

### Phase 59: New Bosses

**Goal**: Players can face Heisenbug and Meeting Lich after a gate, with approved art
**Depends on**: Phase 54
**Requirements**: BOSS-07, BOSS-08, BOSS-09, BOSS-10
**Success Criteria** (what must be TRUE):

  1. Players face Heisenbug, which targets at random and phases out for short windows where it cannot be hit
  2. Players face Meeting Lich, which debuffs players and silences abilities
  3. Neither new boss appears from the first ticket; both appear only after the gate (ticket number or team level)
  4. Each new boss shows its own user-approved sprite, boss display and victory lines
  5. Simulator reports at 2, 5 and 8 players show both bosses within 5 points of the existing five bosses' corrected medians (D-25; the old 10-30% band came from a simulator bug)

**Plans**: 18 plans in 10 waves

Plans:

**Wave 1**

- [x] 59-01-PLAN.md — Crash fix, simulator clock, golden table and corrected medians for the existing five
- [x] 59-02-PLAN.md — Shared boss types and copy, new event fields and event spec

**Wave 2**

- [x] 59-03-PLAN.md — Refactor with no change in play: dead attack code out, one landing method, one wiring factory
- [x] 59-05-PLAN.md — Client store and events for warnings, misses and debuffs
- [x] 59-18-PLAN.md — One typed asset map on the client

**Wave 3**

- [x] 59-04-PLAN.md — Victory lines on Objective Complete and Victory
- [x] 59-06-PLAN.md — Pure mechanic rules, boss harness and registry contract test
- [x] 59-07-PLAN.md — Warnings, phase-out look and MISS on screen
- [x] 59-08-PLAN.md — Silence and Drained on the avatar and controls

**Wave 4**

- [x] 59-09-PLAN.md — Phase-out engine on the server
- [x] 59-10-PLAN.md — Boss selection: unlock ticket, equal odds, no repeats, local override

**Wave 5**

- [x] 59-11-PLAN.md — Heisenbug, registered and tuned, still hidden

**Wave 6**

- [x] 59-12-PLAN.md — Silence and Drained engine on the server

**Wave 7**

- [x] 59-13-PLAN.md — Meeting Lich, registered and tuned, still hidden
- [x] 59-14-PLAN.md — Server holds the round for a new boss's intro

**Wave 8**

- [x] 59-15-PLAN.md — Intro card, timer clamp and preloading

**Wave 9**

- [x] 59-16-PLAN.md — Browser checks at five sizes, art cleanup script and approval sheet

**Wave 10**

- [x] 59-17-PLAN.md — Art and wording approval (blocking), release, guide and balance report, walkthrough (blocking), then ask before shipping

**UI hint**: yes
**Research flag**: Deeper research during planning (whether bosses need mechanics beyond pattern tables, since `performBossAttack` ignores `specialType`). Human-approval checkpoint: boss sprite art.

### Phase 60: New Class & Combat Items

**Goal**: Players can pick the Artificer class and receive new combat items, with every registered item able to drop
**Depends on**: Phase 54, Phase 59 (simulator tuning)
**Requirements**: AVAT-02, AVAT-03, AVAT-04, ITEM-05, ITEM-06
**Success Criteria** (what must be TRUE):

  1. A player can pick the Artificer, shown with user-approved sprite art
  2. The Artificer's two support/control abilities work, and one makes the boss take more damage for a short time
  3. Artificer combos and three mastery tiers work, and mastery saves for signed-in players through the existing schema, proven by a test against real Postgres
  4. Players receive 4 new combat consumables (Bomb, Revive token, Cold brew, Cleanse), and any registered combat item can drop

**Plans**: 19 plans in 8 waves

Plans:
**Wave 1**

- [x] 60-01-PLAN.md — item registry with weighted drops, refusal text, new event fields (D-09, D-14, D-15)
- [x] 60-02-PLAN.md — the claw block move as a new effect and fate (D-20)
- [x] 60-03-PLAN.md — simulator party pool and median DPS frozen to the original ten classes
- [x] 60-04-PLAN.md — image prompts for the user, cleanup script, approval page (D-18, D-19, D-21)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 60-05-PLAN.md — the Artificer registered everywhere, with stand-in images (D-02 to D-05, D-19, D-20)
- [x] 60-06-PLAN.md — Exposed on the server: each damage path boosted once or not at all (D-01, D-02)
- [x] 60-07-PLAN.md — Exposed on screen: chip, warning line, HP bar outline (D-01, D-19)
- [x] 60-08-PLAN.md — client item and ability stores: refusals, gifts, reloads, cooldown reset (D-12, D-14)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 60-09-PLAN.md — Field Upgrade, mastery tiers, Postgres proof in CI (D-06 to D-08, D-22)
- [x] 60-10-PLAN.md — avatar screen for 11 classes
- [x] 60-11-PLAN.md — Cleanse, cooldown, Bomb and revive operations (D-03, D-10 to D-13)
- [x] 60-12-PLAN.md — phone Items button and panel (D-16)
- [x] 60-13-PLAN.md — desktop item bar, downed banner (D-17)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 60-14-PLAN.md — ItemManager: check, take, apply; Supply Drop (D-03, D-04, D-10 to D-14)
- [x] 60-15-PLAN.md — boss HP for Exposed, measured balance (D-02)

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 60-16-PLAN.md — live wiring, coded refusals, inventory resend, local-only item grant (D-03, D-09, D-14)

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 60-17-PLAN.md — UI-SPEC checks in a real browser

**Wave 7** *(blocked on Wave 6 completion)*

- [x] 60-18-PLAN.md — art approval by the user, approved images in (blocking checkpoint, D-18 to D-21)

**Wave 8** *(blocked on Wave 7 completion)*

- [x] 60-19-PLAN.md — full verification, walkthrough with the user (blocking checkpoint)

**UI hint**: yes
**Research flag**: Human-approval checkpoint: class sprite art. No migration is needed (`avatar_class` is plain text).

### Phase 61: Spectator Boss Reanimation

**Goal**: Spectators can bring a defeated boss back once per ticket without ever blocking estimation
**Depends on**: Phase 54, Phase 55, Phase 59
**Requirements**: REAN-01, REAN-02, REAN-03, REAN-04
**Success Criteria** (what must be TRUE):

  1. Spectators can heal a defeated boss past a threshold within a 20-30 s window, with progress visible to everyone
  2. A reanimated boss returns at about 25% HP and attacks again, and cannot be reanimated twice on one ticket
  3. The host can always move on; with no spectators, or in Simple mode, reanimation does nothing
  4. Combat XP and item drops pay out only once the boss stays dead, and each boss defeat counts once per ticket

**Plans**: TBD
**UI hint**: yes
**Research flag**: Deeper research during planning (BossStateMachine reset for a phase-3 boss, attack loop restart, reward deferral, double counting of defeats)

### Phase 62: Live Verification & Debt Sweep

**Goal**: Earlier fixes are confirmed in live play and small debt is closed
**Depends on**: Phases 53-61
**Requirements**: FIX-06, FIX-07, FIX-08, FIX-10, FIX-11, DEBT-05, DEBT-06, DEBT-07, DEBT-08
**Success Criteria** (what must be TRUE):

  1. In live play, downing every player ends the game, combat runs on the first ticket, and downed players can be revived
  2. Other players see a remote avatar's jumps and movement in the lobby
  3. The deferred Phase 33 and Phase 35 verification items are closed
  4. A full `npm test` prints no MaxListenersExceededWarning, and the downed banner no longer overlaps the boss title
  5. `matter-js` is gone, and PROJECT.md and `.planning/codebase/STACK.md` match the code

**Plans**: TBD
**UI hint**: yes

### Phase 63: Per-team Consensus

**Goal**: Developers and QA each reach their own consensus and each team's value is recorded, so a ticket can carry a development estimate and a QA sub-task estimate
**Depends on**: Phase 53 (EstimationManager owns the consensus rule); best done after Phase 55, which owns the result screens
**Requirements**: TBD (spec: `.planning/phases/53-estimation-extraction-per-ticket-timeout/deferred-items.md`)
**Origin**: Phase 53 walkthrough feedback (user, 2026-12-12)
**Source todos** (fold during discuss-phase): `.planning/todos/pending/2026-12-14-clarify-discussion-finalize-buttons.md`. In the 2026-12-14 live game the host couldn't tell whether a Finalize button set the Dev value, the QA value, or the ticket's value. This phase rebuilds that screen for per-team values, so the button labels and team attribution belong here.
**Success Criteria** (what must be TRUE):

  1. With both teams present, the discussion countdown starts when each team agrees internally, even if the two teams' values differ
  2. Each closed ticket shows both teams' values, and the combined value follows a rule the user confirmed (sum is the leading option)
  3. A lobby with only one team still works as one shared value, so teams that want one number can use one team
  4. Copy Results text, team stats and the victory totals use the same rule

**Plans**: 11 plans (7 in 4 waves, plus 4 gap-closure plans in 4 sequential waves)

Plans:
**Wave 1**

- [x] 63-01-PLAN.md — Wave 1: shared per-team status helper (`shared/teamConsensus.ts`) + `CompletedTicket.present` (D-04, D-12, D-15)
- [x] 63-02-PLAN.md — Wave 1: team stats read the closed ticket's summed value and per-team accuracy (D-02, D-03)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 63-03-PLAN.md — Wave 2: EstimationManager per-team agreement, summed close, per-team hostFinalize (D-01, D-04, D-05, D-07..D-09, D-12, D-15)
- [x] 63-04-PLAN.md — Wave 2: result screens "Dev 5 + QA 8 = 13", hide absent team, fixtures follow the sum (D-02, D-11..D-13, D-15)
- [x] 63-05-PLAN.md — Wave 2: Discussion badge + per-team finalize panel with arithmetic button (D-07..D-10, D-14)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 63-06-PLAN.md — Wave 3: per-team `finalize_estimate` contract, handler refusals, integration suites (D-01, D-06..D-10, D-12)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 63-07-PLAN.md — Wave 4 (after 63-06): Discussion.tsx on the shared rule, gated Advance Now, folded todo closed (D-04, D-05, D-10, D-14)

**Gap closure** *(from 63-VERIFICATION.md and 63-REVIEW.md; sequential on main)*

- [x] 63-08-PLAN.md — Gap wave 1: agreement at reveal starts the auto-advance countdown, after the consensus team attack lands when one is pending (~15 s); team change/leave/disconnect re-check; "Auto-advancing soon" only when on (SC-1, WR-02, D-17, ESTM-03)
- [x] 63-09-PLAN.md — Gap wave 2: server publishes roster-based team statuses (`estimation:discussion_status`, `Lobby.discussionStatus`); Discussion renders from them (WR-01)
- [x] 63-10-PLAN.md — Gap wave 3: nobody took part -> host picks one ticket value (`storyPoints`), every team N/A; payload, schema, handler and panel together (D-16, WR-04, D-10)
- [x] 63-11-PLAN.md — Gap wave 4: AsyncAPI finalize payload, discussion status, `present`; D-16 result-screen tests; full phase gate (WR-03)

**UI hint**: yes

### Phase 64: Kick Disconnected Players

**Goal**: The host can remove a disconnected player from the lobby instead of waiting for the 10-minute grace period to end
**Depends on**: Nothing (independent of Phases 59-62)
**Requirements**: SC1, SC2, SC3, SC4 (the four success criteria below)
**Origin**: User request with a screenshot (2026-12-25): on the Simple table, the menu of an offline player shows only a disabled "Make host" and "Make co-host"
**Success Criteria** (what must be TRUE):

  1. The player menu of an offline player offers a way to remove them, wherever that menu appears, in Battle and Simple
  2. A removed player leaves the table and the player list for everyone at once, and no longer counts toward the vote
  3. The server refuses the request for a connected player and from anyone without permission
  4. If the player reconnects at the same moment, they are either removed or back in the game, never half of each

**To settle in discuss-phase**: whether co-hosts can remove players too, whether to ask for confirmation, whether a removed player can rejoin with the invite link and what they get back, and what the removed player's screen says
**Plans**: 5 plans

Plans:
**Wave 1**

- [x] 64-01-PLAN.md: shared rules, removal and memory on the server

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 64-02-PLAN.md: socket handler, vote recount and race tests
- [x] 64-03-PLAN.md: Remove in the player menu, Offline label
- [x] 64-04-PLAN.md: removed screen with Rejoin, note for everyone

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 64-05-PLAN.md: browser spec and visual walkthrough

**UI hint**: yes

### Phase 65: Link Previews

**Goal**: A shared ScrumMonsters link unfurls with a pretty, informative and engaging image wherever people paste it
**Depends on**: Nothing
**Requirements**: SC1, SC2, SC3, SC4 (the four success criteria below)
**Origin**: User request with a screenshot (2026-12-25), for Facebook, Google Chat, iMessage and similar
**Success Criteria** (what must be TRUE):

  1. The home page link shows a title, description and image in Facebook, Google Chat and iMessage
  2. An invite link (`/join/<code>`) unfurls too, and reads as an invitation to a game
  3. The image is readable at the small size chat apps show, and the user has approved it
  4. A preview never shows player names, tickets or votes, and fetching one never joins or changes a lobby

**To settle in discuss-phase**: one image or one per page or game mode, whether an invite preview says anything about its lobby, and what an expired invite shows
**Plans**: 4 plans in 4 waves

Plans:
**Wave 1**

- [x] 65-01-PLAN.md — The two approved pictures, and the preview texts and tags on server and client

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 65-02-PLAN.md — Invite and room links answer with the page; the browser forwards people and Back works

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 65-03-PLAN.md — Walkthrough with the user, then the pull request

**Wave 4** *(after the user has merged and the release is live)*

- [x] 65-04-PLAN.md — Check the cards in Facebook, Google Chat and iMessage

**UI hint**: yes

### Phase 66: Mobile Screens

**Goal**: Players can comfortably play a whole game on a phone, upright and sideways
**Depends on**: Phase 59
**Requirements**: MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05, FIX-09 (moved from Phase 62)
**Origin**: User feedback at Phase 59 walkthrough Stop 8, with a screenshot of the battle screen at 375x667 (2026-12-26): "at small sizes this is nonsense / not usable"
**Success Criteria** (what must be TRUE):

  1. At 375x667 and 667x375 no control, label or character covers another control, the boss's name, the HP bar, the ticket or the vote buttons
  2. The boss is visible during battle, both ways up
  3. Each boss warning shows once, clear of the buttons
  4. Phones show no keyboard hints ("Hit Tab for controls")
  5. The lobby, voting, reveal, discussion and end screens pass the same checks, and the user accepts them on a real phone

**Known problems** (all bosses, older than Phase 59): Settings and mute cover the boss's title; Emote and Team Stats cover the HP bar; the hero stands on the ticket text and vote buttons; sideways the boss card covers the boss and the warning strip covers part of the bottom bar
**To settle in discuss-phase**: which buttons move into a menu, whether the hero walks over the panel at all on a phone, and whether to keep the rotate prompt
**Plans**: 28 plans in 10 waves

Plans:

**Wave 1**

- [x] 66-01-PLAN.md — shared local server, one-command spec runner, desktop reference pictures and compare command (D-13)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 66-02-PLAN.md — layout checks, phone helpers, CI spec with self-test, wide runner
- [x] 66-03-PLAN.md — combat state reset between tickets, `revivedBy` on the server, phone known on first render (D-09, D-13)
- [x] 66-04-PLAN.md — special attack, own shots and incoming shots out of PlayerController (D-07, D-09)
- [x] 66-05-PLAN.md — vote, discussion and timer rules as hooks (D-05, D-11)
- [x] 66-06-PLAN.md — boss effects and battle emotes as hooks (D-10)
- [x] 66-07-PLAN.md — safe areas, gold main button, shared menu (D-10, D-20, D-22)
- [x] 66-08-PLAN.md — lobby markup in named parts, D-pad parts that can be placed (D-18)
- [x] 66-09-PLAN.md — connection badge and toasts on phones

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 66-10-PLAN.md — phone battle contracts: grid, shared refs, slots, one place for the menu button (D-01, D-02)
- [x] 66-11-PLAN.md — phone lobby with Party, Tickets, Invite, bar and menu (D-17, D-18, D-22)
- [x] 66-12-PLAN.md — avatar grid (D-19, D-22)
- [x] 66-13-PLAN.md — end screens with one main button (D-20, D-22)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 66-14-PLAN.md — boss area, warning line, battle behind the preview flag (D-07, D-14)
- [x] 66-15-PLAN.md — vote panel, voted line, countdown, ticket details (D-01, D-02, D-03, D-11, D-22)
- [x] 66-16-PLAN.md — hero line, everyone list, fixed position for desktop screens (D-06)
- [x] 66-17-PLAN.md — tap to attack, projectiles, emote bubbles (D-07)
- [x] 66-18-PLAN.md — round ability, item and special buttons (D-08)
- [x] 66-19-PLAN.md — battle menu, bottom bar, celebrations, `Tap to skip` (D-10, D-12)
- [x] 66-20-PLAN.md — Limit Break in the boss area, discussion panel (D-05, D-16, D-22)
- [x] 66-21-PLAN.md — Tavern tab, change dots, phone lobby switched on (D-18)

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 66-22-PLAN.md — browser checks of voting, heroes and attacking, all parts together (D-01, D-02, D-03, D-06, D-07)
- [x] 66-23-PLAN.md — Simple mode phone checks and spacing fixes (D-21, D-22)

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 66-24-PLAN.md — browser checks of abilities, menu and discussion (D-05, D-08, D-10, D-12, D-16)

**Wave 7** *(blocked on Wave 6 completion)*

- [x] 66-25-PLAN.md — revive by tap with refusal copy, compact downed banner (D-09)

**Wave 8** *(blocked on Wave 7 completion)*

- [x] 66-26-PLAN.md — phone battle switched on, rotate prompt deleted, CI round (D-04, D-06, D-13, D-15)

**Wave 9** *(blocked on Wave 8 completion)*

- [x] 66-27-PLAN.md — old phone code removed, keyboard-hint scan, wide run over seven bosses (D-13)

**Wave 10** *(blocked on Wave 9 completion)*

- [x] 66-28-PLAN.md — walkthrough with the user in the browser and on a real phone; closes MOBL-01 to MOBL-05 and FIX-09

**UI hint**: yes

### Phase 67: Simple Table on Phones

**Goal**: Voting at the Simple table on a phone needs no scrolling, upright or sideways
**Depends on**: Phase 66
**Requirements**: C1 to C5 (success criteria below)
**Origin**: Phase 66 walkthrough Stop 12 (2026-12-27). Phase 66 fixed only overlaps there (D-21); the user accepted that and asked for this phase
**Success Criteria** (what must be TRUE):

  1. At 375x667 and 667x375 the vote cards and Cast Vote are on screen without scrolling, for the host too
  2. The table with everyone at it is visible while you vote and after the reveal, with 8 and with 16 voters
  3. The ticket takes little room and opens in full with one tap
  4. Names are readable, and every player that opens a menu is at least 44px to tap
  5. Desktop looks the same as before, and the user accepts the screens on a real phone

**Known problems**: the cards sit below the ticket and the table; sideways the host bar hides most of the table; names are cut to a few letters; nameplates are 18px tall
**To settle in discuss-phase**: what shows when there are more voters than fit around the table, and whether the host's buttons move into the menu as in battle
**Plans**: 14 plans in 7 waves

Plans:

**Wave 1**

- [x] 67-01-PLAN.md — desktop reference of the Simple screens, before any code changes

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 67-02-PLAN.md — vote, host, throwing-switch and announcement rules as hooks (D-07, D-08, D-09)
- [x] 67-03-PLAN.md — host actions, their question and the four items as shared parts (D-03)
- [x] 67-04-PLAN.md — hero, card and offline state at any size (D-01)
- [x] 67-05-PLAN.md — seat plan: rows, pairs, "+N", name lines, tested as pure functions (D-01)
- [x] 67-06-PLAN.md — throws at "+N" and from the watching button (D-01, D-02)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 67-07-PLAN.md — phone table with seats and "+N" (D-01, D-03)
- [x] 67-08-PLAN.md — cards, voted line, results, the host's next step (D-07, D-08, D-09)
- [x] 67-09-PLAN.md — ticket line, timer, watching button, menu, ticket panel (D-02, D-04, D-06, D-09)
- [x] 67-10-PLAN.md — player panel, Players list, watching list (D-01, D-02, D-03)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 67-11-PLAN.md — the phone screen put together and switched on (D-04, D-05, D-07, D-08)

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 67-12-PLAN.md — wide phone checks: sizes, team splits, viewers, states, turning

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 67-13-PLAN.md — existing browser specs moved to the new screen, CI green

**Wave 7** *(blocked on Wave 6 completion)*

- [x] 67-14-PLAN.md — full run, review, walkthrough with the user and a real phone

**UI hint**: yes

### Phase 68: Masculine & Feminine Class Art

**Goal**: A player picks a masculine or a feminine version of any of the 11 classes, and everyone sees that version everywhere
**Depends on**: Phase 60
**Requirements**: C1 to C5 (success criteria below)
**Origin**: User request during the Phase 60 art step (2027-01-01). Phase 60 ships the feminine Artificer only; the user chose all 11 classes in a phase of their own
**Success Criteria** (what must be TRUE):

  1. All 11 classes have a portrait and a 16-pose sprite sheet in both versions, each approved by the user
  2. The avatar screen lets you choose the version on desktop and on a phone
  3. Everyone in the lobby sees your choice in the lobby, in battle, at the Simple table and on the result screens
  4. The choice survives a reconnect and a page reload
  5. Both versions play the same: stats, abilities and mastery don't depend on the version

**Known starting point**: one image per class today (`client/src/lib/avatarImages.ts`, `useSpriteAnimation.ts`, `SpriteCell.tsx`). The art recipe is in `68-ART-NOTES.md`

**Plans**: TBD
**UI hint**: yes

## Progress

| Phases | Milestone | Plans Complete | Status | Completed |
|--------|-----------|----------------|--------|-----------|
| 1-6 | v1.0 | 30/30 | Complete | 2026-02-02 |
| 7-14 | v1.2 | 21/21 | Complete | 2026-02-03 |
| 15-20 | v1.3 | 28/28 | Complete | 2026-02-11 |
| 21-25 | v2.0 | 23/23 | Complete | 2026-02-19 |
| 26-29 | v3.0 | 9/9 | Complete | 2026-02-20 |
| 30-31 | v3.1 | 3/4 (1 deferred) | Complete | 2026-02-24 |
| 32-36 | v4.0 | 14/14 | Complete | 2026-03-11 |
| 37-46 | v5.0 | 27/27 | Complete | 2026-06-17 |
| 47-52 | v6.0 | 26/26 | Complete | 2026-12-11 |

### v6.1 Phase Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 53. Estimation Extraction & Per-Ticket Timeout | 12/12 | Complete | 2026-12-12 |
| 54. Ability-Effect Consumers & Fight Simulator | 14/14 | Complete    | 2026-12-13 |
| 55. Victory & Phase Screens | 8/8 | Complete    | 2026-12-15 |
| 55.1. Live Playtest Fixes (INSERTED) | 29/29 | Complete    | 2026-12-17 |
| 56. Game Mode Flag & Profile | 10/10 | Complete    | 2026-12-18 |
| 57. Simple Mode Round Table | 19/19 | Complete    | 2026-12-20 |
| 58. Throwing | 16/16 | Complete    | 2026-12-25 |
| 59. New Bosses | 18/18 | Complete    | 2026-12-27 |
| 60. New Class & Combat Items | 19/19 | Complete    | 2027-01-02 |
| 61. Spectator Boss Reanimation | 0/TBD | Not started | - |
| 62. Live Verification & Debt Sweep | 0/TBD | Not started | - |
| 63. Per-team Consensus | 11/11 | Complete    | 2026-12-16 |
| 64. Kick Disconnected Players | 5/5 | Complete    | 2026-12-29 |
| 65. Link Previews | 4/4 | Complete | 2026-12-29 |
| 66. Mobile Screens | 28/28 | Complete | 2026-12-28 |
| 67. Simple Table on Phones | 14/14 | Complete | 2026-12-30 |
| 68. Masculine & Feminine Class Art | 0/TBD | Not started | - |

**Total: 10 milestones shipped, 53 phases complete, 182 plans (1 deferred)**

---
*Roadmap created: 2026-02-11*
*Last updated: 2026-12-11 — v6.1 roadmap added (Phases 53-62); previously: v6.0 Maintainability & Extensibility shipped and archived; v5.0 archived retroactively (it was marked shipped 2026-06-17 but never archived)*
