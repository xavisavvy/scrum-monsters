# Pitfalls Research: v6.1 Simple Mode and Content Expansion

**Domain:** Adding a no-combat "Simple" mode, new combat content and an estimation-model consolidation to the existing ScrumMonsters real-time game
**Researched:** 2026-12-11
**Confidence:** MEDIUM-HIGH. Codebase facts come from reading the v6.0 audit, PROJECT.md and spot checks of the code (file and line refs below). The R3F and abuse-control guidance rests on general practice and is MEDIUM. Nothing here was validated live.

Grounding facts from the code (verified 2026-12-11):
- Combat is armed per ticket by `gameState.initializeCombatForCurrentTicket` (gameState.ts:1732), which calls `combatManager.initializeCombat`. CombatManager owns many independent timers: `setTimeout`/`setInterval` handles for boss attacks, a modifier ramp, minion attacks and revive ticks (CombatManager.ts around lines 253, 749, 782, 804, 1294, 1383, 1624).
- Combat XP and stats are driven by EventBus subscribers on `combat:boss_damaged`, `combat:player_revived`, `combat:boss_defeated` (ProgressionManager.ts:190-196, ClassMasteryManager.ts:76-78, StatsTracker.ts:72-75). `XPSource` is `'vote' | 'boss_damage' | 'consensus' | 'revival'`.
- `estimation:vote_cast` carries only `hasVoted`; `estimation:votes_revealed` carries the values (shared/gameEvents.ts:450-451). That is the correct split to preserve.
- Settings travel over `update_timer_settings` -> `session:settings_updated` (websocket.ts:1478-1485; gameEvents.ts:445). Mode has no field yet.
- Socket rate limiting is token-bucket per event, opt-in via `RATE_LIMITS` in websocket.ts; unlisted events (movement, votes, emotes) are unlimited by design (socketRateLimiter.ts header). `use_item` (websocket.ts:1621) is the existing item entry point.
- The 3-minute voting timeout is a per-lobby `votingTimeouts` map armed in `startVotingPhase` (gameState.ts:1218-1236), only called from `startBattle`.
- Typed registries: `BOSS_BEHAVIORS: Record<BossType, ...>` (boss-definitions/index.ts:19), `CLASS_ABILITY_CONFIGS`, `CLASS_ABILITIES`, `AVATAR_CLASSES` (all `Record<AvatarClass, ...>`), client `AVATAR_IMAGES`, `CLASS_EFFECTS`, `projectileEmojis`.

---

## Critical Pitfalls

### Pitfall 1: Mode toggle implemented as scattered `if (mode === 'battle')` guards

**What goes wrong:**
Simple mode is added by wrapping individual call sites. `initializeCombatForCurrentTicket` gets a guard, but the boss attack timer, modifier ramp, minion loop, spectator-minion spawn, downed/revive timers, AbilityBar, boss HUD, `handleVotingTimeout`'s boss-aware branch, and the "boss death wait" state are each reached from some other path (next-level reset, reconnect, spectator join, `proceed_next_level`). One unguarded path starts a boss loop in a Simple lobby: players get damaged invisibly, go "downed", and combat XP appears in the Battle Report.

**Why it happens:**
Combat is entangled with the estimation flow in GameState (the audit's "dual models" problem). There are at least 3 independent entry points that arm combat (start, next ticket, reset), and CombatManager has 6+ timer families with their own handles. Guards get added where the bug was seen, not at the single arming seam.

**How to avoid:**
- Put the mode on the lobby as a first-class, typed field (`lobby.gameMode: 'battle' | 'simple'`) and make ONE function the combat arming seam (`shouldRunCombat(lobby)`), called by `initializeCombatForCurrentTicket` and by every code path that currently reaches `combatManager.*` start methods. Everything else asks the seam, not the raw field.
- Prefer "combat is never initialized" over "combat is initialized but muted". If no CombatState exists, none of the timers exist and none of the `combat:*` events fire, so ProgressionManager/ClassMastery/StatsTracker never grant combat XP. That makes the XP gate structural instead of a per-subscriber check.
- Still add defense in depth at the XP layer: `boss_damage` and `revival` sources are dropped when `lobby.gameMode === 'simple'` (cheap, and it covers anything that sneaks through, such as a thrown item that re-uses the damage path).
- Make CombatManager expose `stopAllTimers(lobbyId)` (verify it clears every handle: attack, modifier, minion, revive, countdown) and call it on any mode change and on lobby destroy.
- Add a test: build a Simple lobby via `wireDomains` with fake timers, run a full ticket (vote, reveal, discussion, next ticket), advance fake time 10 minutes, assert `vi.getTimerCount()` contains only estimation timers and zero `combat:*` emits.

**Warning signs:**
- A `grep -n "combatManager\." server` shows call sites with no mode check nearby.
- Pino logs in a Simple lobby contain `boss attack`, `player_downed` or `boss_damaged` lines.
- Battle Report in a Simple game shows damage/XP "boss_damage" rows or "Bosses Slain" at all.
- Server CPU/timers not dropping after a Simple lobby ends (leaked handles).

**Phase to address:** The first Simple-mode phase (server mode plumbing). Do this BEFORE any 3D table work so the 3D phase builds on a stable contract.

---

### Pitfall 2: Mode missing from the reconnect snapshot, join path and `session:settings_updated`

**What goes wrong:**
The host sets Simple mode. The host's client renders the table. A reconnecting or late-joining client gets a snapshot with no `gameMode`, defaults to `'battle'`, and renders boss UI, D-pad and AbilityBar, or the table scene with a boss. Zustand then holds two different modes on two clients. This is the same class as the v6.0 "listeners mounted too late" and "remote avatars not rendering until they move" bugs.

**Why it happens:**
v5.0 reconnect uses an atomic snapshot plus token. New lobby fields are added to the type but not to the snapshot builder, the `lobby_joined`/join response, the store's reset/hydrate function, or the settings event. Defaults mask the omission (`undefined` falls through to battle).

**How to avoid:**
- Add `gameMode` to the shared `Lobby` type (not optional), to the snapshot, the join/create response, `session:settings_updated`, and the client store hydrate path in the same change. A `satisfies` parity guard or a required (non-optional) field makes tsc flag every missing builder, in line with the v6.0 compile-checked-contract decision.
- The mode must come from the server on every hydrate. Never derive it client-side from "is there a boss".
- Register the settings listener via the always-mounted `registerSynced*Handler` helpers (the INT-5 lesson: a listener mounted by a late component misses events).
- Add a reconnect test: toggle Simple, drop the socket, reconnect with token, assert the snapshot contains `gameMode: 'simple'` and the store renders the table branch with no `BattleScreen`.

**Warning signs:**
- Different players see different scenes in the same lobby.
- Refresh in Simple mode flashes the boss or battle HUD for a frame.
- `gameMode` is `optional` or has a `?? 'battle'` fallback on the client.

**Phase to address:** Server mode plumbing phase (type + snapshot + event in one change); client verification in the table-scene phase.

---

### Pitfall 3: Mid-game mode switch (host flips the toggle during a ticket)

**What goes wrong:**
Host toggles Simple to Battle (or the reverse) while a ticket is in `battle` / `scoring` / `reveal`. Battle to Simple leaves live boss timers running (Pitfall 1) and players mid-"downed". Simple to Battle starts combat with no `CombatState` for the in-flight ticket, so `attackBoss` or the boss-death path throws on undefined state. Because v6.0 hit "server crash from uncaught handler errors", this can take down the whole process, not just a lobby.

**Why it happens:**
The toggle lives in the lobby settings dialog, which is reachable any time the host has the lobby open. Existing settings (timer, Jira) are safe to change mid-game; mode is not.

**How to avoid:**
- Decide the rule explicitly and enforce it server-side: mode is changeable only in the pre-game lobby phase (before the first ticket starts) and again only between completed games. Reject `update_settings` with a mode change otherwise, returning a typed error the client shows as a toast; disable the control client-side too, but never rely on that.
- If a product decision later allows mid-game switching, apply it at a ticket boundary only (store `pendingGameMode`, apply in `proceed_next_level`), never mid-ticket.
- Wrap all new handlers in the existing `on(...)` error-safe helper so a throw cannot crash the process.

**Warning signs:**
- The settings dialog's mode control is enabled outside the pre-game lobby.
- The handler reads `lobby.gameMode` without checking `gamePhase`.
- A handler test exists for toggling but none for toggling during `battle`.

**Phase to address:** Server mode plumbing phase (rule + handler tests); UI disabling in the lobby-settings step.

---

### Pitfall 4: Third estimation model created during the ownership transfer

**What goes wrong:**
EstimationManager is meant to become the one model (vote, reveal, discussion off GameState). The migration is done incrementally with shims: GameState keeps `lobby.votes`, EstimationManager gets its own `votes` map, and a sync function copies between them. Now there are three: GameState's, EstimationManager's, and the client projection. Simple mode makes this worse: the table needs "who has played a card" and the reveal values, and a quick implementation adds a fourth store (`tableCards`). The result is exactly INT-1 again: consensus events fire from one model while XP subscribers, `getVoters`, `getVotingStartTime` (domains/index.ts:80, 165, 212) read another.

**Why it happens:**
The Key Decisions table already records "Battle methods NOT shim-migrated off GameState... Pending (INT-1 showed the cost)". Shims hide the split; callers keep working against whichever model they were written for, and tests pass against each model separately.

**How to avoid:**
- Do the transfer as a single cut per flow (vote, reveal, discussion, finalize, force), not a mirrored period. For each: move the state, delete the GameState fields in the same commit, and let tsc list every remaining reader.
- Write the characterization test first, pinning the INT-1 flow end to end: vote -> reveal -> `estimation:full_consensus_reached` emitted exactly once with `voterIds` and `votingStartedAt` -> ProgressionManager consensus XP, ClassMastery class XP, ComboManager ultimate, StatsTracker, CombatManager handler all observed. Run it before the refactor and after every step. (00a74e8 added the payload-based fix; do not regress to "subscribers read the manager".)
- Keep the event payload carrying `voterIds`/`votingStartedAt` so subscribers do not need to query a manager that may be mid-migration.
- Simple mode reads the same EstimationManager model. The table is a projection of EstimationManager (hasVoted per player; values only after reveal). No `tableCards` store.
- Delete, do not retain, dead code the audit lists (EstimationManager voting path kept alive "only by next-level reset", GameState's unreachable disconnect/reconnect copy and `isPlayerDisconnected`). Dead copies that still get read in `checkVotingCompletion` are what cause "treat disconnected players as connected". Fix by routing completion checks to SessionManager connection state during the cut.
- Gate: a grep check in CI/verification that `lobby.votes` (or whatever the old field is) has zero references after the phase.

**Warning signs:**
- A `syncVotes`/`mirror`/`copyFrom` helper appears in the diff.
- Both `gameState.castVote` and `estimationManager.castVote` still have callers.
- A consensus subscriber test passes but a live two-ticket check shows no XP (the INT-1 symptom).
- Speed-combo "votingStartTime" is 0 or undefined.

**Phase to address:** Dedicated estimation-ownership phase, scheduled BEFORE Simple mode's table/cards phase (Simple mode should be built on the final model, not retrofitted) and before new-class/boss work that depends on consensus ultimates.

---

### Pitfall 5: Voting timeout re-arm races (per-ticket timer)

**What goes wrong:**
The fix re-arms `startVotingPhase` in `proceed_next_level`, but stale handles remain: the old ticket's timeout fires into the new ticket and auto-reveals early, or two timers run (double `handleVotingTimeout`), or the timer survives lobby destroy, or a timer is armed in Simple mode where "discussion/boss" fallbacks do not apply. After the ownership transfer, the timer may live in EstimationManager while `votingTimeouts` still lives in GameState (two timer owners).

**Why it happens:**
The map keyed by lobbyId is cleared in several places (gameState.ts:1166, 1290, 1323) and re-armed in only one. Adding a call site without moving ownership means multiple writers.

**How to avoid:**
- Move the timer into the same owner as the vote state (EstimationManager) as part of the ownership cut; expose `armVotingTimeout(lobbyId, ticketIndex)` that always clears the previous handle first and closes over `ticketIndex` + a ticket generation id.
- In the callback, bail out if the ticket generation id changed or the phase is no longer `battle`/voting. This kills the stale-fire class of bug.
- Clear on: reveal, finalize, next level, lobby destroy, game over, host forced advance.
- Test with fake timers over two tickets: ticket 1 reveals at 1:00; ticket 2 must not time out at 3:00 from the start of ticket 1, and must time out at 3:00 after ticket 2 starts. Assert `vi.getTimerCount()` after each step.
- In Simple mode, define what a timeout does (auto-reveal with whoever voted) and reuse the same code path.

**Warning signs:**
- `handleVotingTimeout` logs twice for one ticket.
- Ticket 2 reveals "early".
- Timer map has entries for destroyed lobbies (leak in a long-running process).

**Phase to address:** Estimation-ownership phase (same phase as Pitfall 4).

---

### Pitfall 6: Card reveal leaks vote values before reveal

**What goes wrong:**
For the table, the client needs to draw "a card face-down in front of Alice". The easy implementation broadcasts `{playerId, value}` on cast so the client can store it and flip later. Anyone with DevTools (or a Zustand devtool) reads everyone's vote, defeating estimation anchoring prevention. Leaks also come from: a snapshot on reconnect that includes `votes` values; a `lobby.votes` object spread into the shared lobby projection; a discussion-phase "changed vote" event echoing old values; the `?` card flagged differently on the wire; the host's finalize event; or logging votes at debug level into Loki (viewable to ops).

**Why it happens:**
The existing contract is correct (`vote_cast` -> `hasVoted` only; values only in `votes_revealed`), but the table feature adds a new visual need, and the lobby snapshot reconnect path predates the split. A shared `Lobby` type that includes `votes` is easy to serialize whole.

**How to avoid:**
- Hard rule: values cross the wire only in `estimation:votes_revealed` and in a player's own private ack (`vote_confirmed` to that socket only, so their own card shows face-up to themselves if desired).
- The face-down card on the table is rendered from `hasVoted`; the visible flip uses revealed values. Use a distinct sentinel for card back so no value or suit is implied.
- Build the snapshot/projection through an explicit allowlist `toClientLobby()` that omits `votes` and `voteValues` pre-reveal. Add a test: in phase `battle`, `JSON.stringify(snapshotFor(otherPlayer))` must not contain any cast value (use unique sentinel values like 13 or 21 and search the whole payload).
- Add a socket-level contract test: spy on every `emit`/`to(...).emit` during a vote and assert no payload before `votes_revealed` contains the value.
- Apply the same to timing: do not send per-player vote latency pre-reveal if voting-speed damage scaling is used (it leaks that someone voted, but not value; acceptable) and never emit "confidence" or "same as X" hints.
- Do not log vote values at any level pre-reveal.

**Warning signs:**
- A new event payload with a `value`/`card` field emitted on cast.
- Store state contains `votes[playerId]` for other players pre-reveal.
- The snapshot type includes `votes: Record<...>`.

**Phase to address:** Table/cards phase (contract test lands with the first card event); re-verified in the estimation-ownership phase because the ownership cut rewrites reveal.

---

### Pitfall 7: Item throw spam and abuse (server authority, rate limits, distraction)

**What goes wrong:**
Throwing is meant to be playful during waiting but destroys the Core Value ("voting should be distraction-free") if it floods the screen. Specific failures:
- The client sends target coordinates and a hit result; the server trusts them (cheating, off-table splats).
- No rate limit: `use_item`-like events are unlimited by default (the limiter is opt-in per event, and the limiter header says high-frequency events are intentionally unlimited). One player holding a button emits hundreds of events/sec, each fan-out to N clients, plus a decal per throw.
- Throws allowed during the voting window pull attention, and being splatted obscures the player's own card/buttons while they are choosing.
- Unbounded or mis-capped stat counters ("most thrown at") are manipulable by one griefer spamming a target; bots/targets who left leave dangling ids.
- Reusing the existing combat `use_item` path means throw events could trigger `ItemManager` effects (heal/shield/damage boost) or `combat:*` XP.
- Mobile: tap targets for "throw at X" on a round table with 8+ avatars are tiny and close together; accidental throws on the card-selection buttons below.

**Why it happens:**
It is a "light social" feature, so the abuse model gets skipped. Existing ItemManager is combat-effect-oriented and session-scoped.

**How to avoid:**
- New dedicated event (`throw_item`, not `use_item`) and new server handler; add it to `RATE_LIMITS` with a small burst (e.g. capacity 3, refill ~1 per 1.5-2s per socket) plus a per-lobby global cap (e.g. max N active splats/sec) enforced in the manager. Tune by playtest; these values are LOW-confidence starting points.
- Server decides everything: validate sender and target are in the lobby, connected, not the same player, mode is Simple, phase allows it; server picks the splat id, timestamp, and (if randomized) the splat position/variant seed. Client sends `{targetId, itemType}` only. Zod-validate in socket-schemas.ts and add to the parity guards.
- Throw policy during voting: choose one and document it. Recommended: allow throws only from players who have already cast (they are "waiting", which is the Core Value's "waiting is fun") and disable throws at/after countdown to reveal; the thrower's own UI is a small, non-modal affordance.
- Per-thrower-target cooldown (e.g. same target once per 10s) to blunt dogpiling; "most thrown at" counts unique throw events after cooldown, caps display, and is session-scoped in a Map keyed by playerId with cleanup on leave.
- Provide a per-player "no throwing at me" opt-out (and host disable) cheaply: a boolean on player state checked by the server. Optional but valuable for work contexts; flag as a product decision.
- Mobile: target a 44px minimum tap area (matches v2.0 standards); choose target by tapping the avatar on the table (one-tap then pick item, or item-select then tap avatar) with a confirmation-free but cooldown-guarded action; keep throw controls out of the voting-card hit area and respect safe-area insets.
- Splats are cosmetic: auto-expire in ~3-5s server-timestamped and client-cleaned; hard cap on concurrent decals (see Pitfall 8).
- Throwing has no gameplay side effects: zero damage, no heal, no combat events, no XP.

**Warning signs:**
- Throw payload has `x/y/z`, `hit`, or `damage`.
- No entry for the throw event in `RATE_LIMITS`.
- Load test: one socket emitting 100 throws/s causes a measurable client frame drop for others.
- Can throw at self, at a departed player, or in Battle mode.

**Phase to address:** Table/interaction phase (server handler, schema, rate limits, tests); mobile tap-target check in UAT.

---

### Pitfall 8: R3F performance regressions with seated avatars, projectiles and decals

**What goes wrong:**
v2.0 shipped adaptive DPR and PerformanceMonitor, and v6.0 added render-count guardrails on 60fps loops. The new scene adds (a) N seated avatars, (b) table cards, (c) projectile arcs, (d) splat decals, (e) hit/spark particles. Typical failures:
- Allocating `new THREE.Vector3/Color/Quaternion` inside `useFrame` per projectile per frame, causing GC hitches on mobile.
- One mesh + material per card/projectile/decal (draw calls scale with N). Each decal with transparent blending adds overdraw.
- Per-throw `new Texture`/`useLoader` calls or material cloning not disposed, leaking GPU memory over a long session.
- `useFrame` loops that set React state each frame (re-render storms; violates the v6.0 selector/render-count guardrails).
- Decals via `DecalGeometry` created per throw (expensive CPU geometry build) rather than pre-baked quads/instanced.
- Ignoring that remote avatars already had "not rendering until they move" and a TODO on remote jump/movement sync (PlayerController.tsx:1033-1040): seating positions fed from the same sync can reintroduce it.
- Doing combat animation work (idle bobbing via Framer Motion on every seated sprite) in a scene that no longer needs a boss.

**Why it happens:**
Features are built on desktop with 3 test players; the cost is per-entity and per-frame, which only shows at 8-12 players on mid-range phones.

**How to avoid:**
- Pool: preallocate a fixed pool (e.g. 16-24) of projectile and decal slots as an `InstancedMesh` or a small set of instanced meshes, reuse via index, never mount/unmount meshes per throw. Hard-cap concurrent decals; oldest evicted.
- Module-level scratch objects (`const _v = new Vector3()`) reused in `useFrame`; drive animation from refs and time, never `setState` per frame. Add an eslint/review checklist item: no `new THREE.*` inside `useFrame`.
- Pre-bake splat textures (2-4 variants) in one atlas or shared material; use fading via a per-instance attribute/uniform rather than per-decal material clones; `depthWrite=false`, `polygonOffset` for decals on the table to avoid z-fight.
- Cards: share one geometry and an atlas for faces; flip via rotation, not texture swaps.
- Seating: compute seat positions once from `playerCount` (memoized) using angle = 2*pi*i/N around the table radius; seat assignment is a pure function of a stable ordering (join order or id sort) so all clients agree without extra sync.
- Respect PerformanceMonitor: when quality drops, disable particles first, then reduce decal cap, then shrink DPR. Cap DPR at the existing mobile limit; do not raise it for the new scene.
- Measure: add acceptance criteria like the v6.0 guardrails: render-count test for the table component (no re-render on throw events beyond the instance update), `renderer.info.render.calls` budget logged in a dev overlay (target < ~50 draw calls at 10 players; LOW confidence number, tune), and a manual mobile-landscape check on a real mid-range device.
- Tab key debug overlay: extend it with seat index and pool usage.

**Warning signs:**
- GC sawtooth in the Chrome performance tab while throwing.
- `renderer.info.render.calls` or `geometries`/`textures` climbing over a session.
- FPS drops only with 8+ players or several simultaneous splats; PerformanceMonitor flips to low quality in normal play.
- React Profiler shows the table component re-rendering on every throw.

**Phase to address:** Table scene phase (budget + pooling designed up front); a dedicated perf-verification step before the phase closes.

---

### Pitfall 9: Simple-mode seating and sync drift (the "dual models" bug in a new coat)

**What goes wrong:**
Seat positions computed independently on each client from slightly different player lists (spectators included on some clients, disconnected-but-in-grace players excluded on others), so Alice sits in different seats on different screens, and thrown items fly to the wrong avatar. Late joiners and reconnectors do not see existing cards/splats. A player joining mid-ticket shifts everyone's seat, making avatars jump. Spectators and host with no vote have no seat or sit incorrectly. The existing UAT oddity "mid-battle join jumped a lobby to discussion" can reappear when join triggers a phase recompute.

**Why it happens:**
Seats are derived client-side from whichever store slice is convenient; no server-owned seat index.

**How to avoid:**
- Server assigns a stable `seatIndex` per player (lowest free index; kept through grace-period disconnects; freed on grace expiry) and includes it in the player projection and snapshot. Clients never recompute seating from list order.
- Seat layout is a pure function of `(seatIndex, maxSeats)` where `maxSeats` is the lobby cap (not current count), so joins do not move anyone.
- Spectators: decide (separate standing ring or the bleacher area) and put it in requirements; do not seat them at the table by accident.
- Snapshot includes the current table state (who has played, face-down), so reconnectors render it immediately. Splats are ephemeral and may be omitted from snapshots.
- Investigate the "join mid-battle -> discussion" oddity before building Simple-mode join behaviour on the same code path; write a regression test for a join during `battle`.

**Warning signs:**
- Seat derived from `players.map((p,i)=>...)` in a component.
- Avatars shift when someone joins.
- Reconnect test shows an empty table despite cast votes.

**Phase to address:** Simple-mode server plumbing (seat index) and table scene phase; UAT oddities phase for the join bug.

---

### Pitfall 10: Spectator boss reanimation drags out estimation or races victory

**What goes wrong:**
Spectators reanimating a defeated boss adds a new transition: `boss_defeated` -> (wait) -> reanimate -> boss alive again. Failures:
- Reanimation fires after `combat:boss_defeated` already triggered the victory/next-ticket transition (`gamePhase` 'victory' / 'next_level'), producing a live boss in a finished ticket, or a second victory emit (double XP, double "Bosses Slain").
- Reanimation restarts the boss attack loop while players are in discussion, or when all dev/QA voted and estimation should proceed, so combat holds the game open (the Core Value problem: it "drags out" estimation).
- Reanimation HP/state revives a boss from CombatManager.boss.hp while the lobby projection keeps 0 (the INT-3 class: `applySpectatorHealToBoss` explicitly does not revive a dead boss).
- Repeated reanimation loops (kill, reanimate, kill) farm `boss_damage` XP and "bosses slain" stats.
- Victory promoted to its own phase (v6.1 live-bug item) changes where "boss dead" is handled, so reanimation must be designed against the new phase machine, not the current one.
- The existing "boss death wait state" (v1.0) already holds players for a window; reanimation extends it unless bounded.

**Why it happens:**
Two clocks (estimation and combat) have never been allowed to block each other; reanimation is the first combat feature that tries to extend game time.

**How to avoid:**
- Principle: combat may never block or extend estimation. Reanimation is available only inside the existing boss-death wait window, spectators only, and it is a bounded channel (e.g. fixed N seconds, fixed number of spectators needed) that is cancelled when estimation completes. If estimation reaches reveal/consensus first, reanimation is cancelled and the ticket proceeds.
- Single owner: CombatManager owns reanimation (state machine: `alive -> dead -> reanimating -> alive` or `-> dead_final`), emits one `combat:boss_reanimated`, and it is the only writer of boss HP. Lobby projection copies from it (follow the INT-3 pattern: one emit, projection copies).
- Cap at one reanimation per boss per ticket (or a per-game cap); reanimated boss has reduced max HP (e.g. 25-50%) and clearly bounded effects; reanimation must not restore the boss "defeated" flag for stats purposes or award first-kill rewards twice. StatsTracker counts `boss_defeated` once per ticket by ticket id.
- Gate the transition on phase: reanimation handler rejects unless `gamePhase` is the boss-death wait state for that same ticket generation id (same generation guard as Pitfall 5). Test the race: fire reanimation completion at the same tick as victory transition, fire after `next_level`, fire after lobby destroy.
- Cancel all reanimation timers in `stopAllTimers`.
- Design spectator reanimation after victory is promoted to its own phase, not before (sequence phases accordingly), or at least agree on the phase table first.

**Warning signs:**
- `boss.hp > 0` while `lobby.boss.currentHealth === 0` or vice versa (two-model symptom).
- Two `combat:boss_defeated` for one ticket id in logs.
- "Bosses Slain" higher than ticket count.
- Estimation completes but the screen stays on battle because a boss is alive.

**Phase to address:** New-combat-content phase, after the victory-phase promotion and the estimation-ownership phases have landed.

---

### Pitfall 11: New bosses and class: registry gaps and balance mistakes

**What goes wrong:**
v6.0 made registries `Record<Union, ...>`, so a missing entry is a compile error, but only for registries that are typed that way. Places likely to silently lack the new entry:
- Client assets and effect tables not typed as `Record<...>` (sprite image maps, `PlayerController` `projectileEmojis` is typed, but music/boss intro text, tutorial narrator lines, SEO/OG, emote lists, interstitial copy, DB/enum columns, Zod enums in `socket-schemas.ts` and `schema.ts`, the Postgres class-mastery column/CHECK constraint, `api-types.generated.ts`, OpenAPI contract enums used by Schemathesis).
- Persisted class mastery rows for a new class: first access returns undefined; mastery tier calc divides or indexes by a missing entry; migration needed via `drizzle-kit generate`, never `push` (prod is migrate-managed).
- Combo detection by class-pair: adding one class means N new pair combos; missing pairs silently never trigger (the ComboManager can't be compile-checked unless pairs are enumerated as a type). Class-pair symmetry (A+B vs B+A) bugs.
- Balance: a boss sized for Battle's team-level scaling that ignores new ability effects (crit, dodge, cooldown reduction, slow) now that they have consumers: previously inert effects become live, so every existing class/boss interaction shifts. Aura of Dread's slow, once consumed, can make an existing boss trivially or unfairly hard. A new class with a heal-over-time + shield stacks with Divine Intervention's known stacking oddity (refresh-not-stack, 38 unblocked damage) and amplifies it.
- Boss HP and damage tuned for 3-5 players but lobbies reach 8-10; team-level scaling combined with the new "reanimation" can make fights run longer than the estimation they are meant to accompany (violates "waiting for others should be fun", not "grind").
- Test coverage: BossAI tests per boss cover pattern lists but not the HP-phase transitions (66%/33%) or telegraph timings for the new data.

**Why it happens:**
Registry compile-checking creates false confidence that "tsc passes = complete". Balance is only observable by simulation or play.

**How to avoid:**
- Before coding, grep for every existing boss/class and list every file mentioning one (e.g. `grep -rn "Scope Creep Beast\|scopeCreepBeast\|techDebtGolem"` across client, server, shared, tests, docs, DB, OpenAPI). Use that as the add-a-boss/add-a-class checklist; make absent entries compile errors where possible by converting remaining `Partial`/`switch`/string maps to `Record<Union, ...>` or exhaustive `satisfies` in this milestone (cheap, high value).
- Land new consumers for crit/dodge/cooldown/slow BEFORE designing the new class and bosses that depend on them, and re-run characterization over existing bosses to see if balance shifted. Keep a data table of effective DPS/TTK per boss, class and team size; tune against it with a simulation test (BossAI is data-driven, so a headless fight sim with fixed seed is feasible).
- Seed or inject RNG for crit/dodge so tests are deterministic (gameplay uses Math.random by decision; make it an injectable function in these consumers).
- Mastery: schema migration generated through drizzle-kit, with a default row path for existing users; verify in the migration CI check added in v1.2.
- Combos: generate the pair matrix from the class list and assert coverage with a test (every unordered pair has a combo or an explicit "none").
- Cap stacking: define stack rules (refresh, max-of, additive with cap) for buffs in one place (the tested buff reducer) and add the DI + Holy Shield regression test from the UAT oddity BEFORE adding more shields/buffs.
- UAT: playtest each new boss with 2, 5 and 8 players.

**Warning signs:**
- tsc passes but the client shows a broken image or `undefined` class label.
- Prod DB error on a new class (enum/CHECK) after deploy.
- Fights longer than the typical ticket discussion (> ~5 min); boss can't be killed or dies in seconds when one crit consumer fires.
- Existing boss test suite changes expected values after consumers land (shows balance shift; decide deliberately).

**Phase to address:** Effect-consumers phase first (gameplay debt), then bosses/class phase; registry checklist is a planning artifact for the latter.

---

### Pitfall 12: Settings/event contract drift when adding new events

**What goes wrong:**
New events (`throw_item`, `session:item_thrown`, `session:settings_updated` mode field, reanimation events) are added to the TypeScript contract but not to Zod `socket-schemas.ts`, the `satisfies` parity map, or the client `registerSynced*Handler` registrations. v6.0 intentionally makes drift a tsc error, but orphans were still found (INT-4: four orphan events) and listeners mounted late (INT-5).

**How to avoid:**
- Follow the CLAUDE.md steps (contract, handler, client) and add the client listener through an always-mounted synced handler, not a component `useEffect`.
- For each new server-to-client event, do a live check (or a test) that a client actually receives it before closing the phase; the audit's central lesson is that events defined and tested in isolation did not fire in live play.
- Remove events you add speculatively (no `revive_tick`-style orphans).
- Emission order: if a state-changing event must precede a summary (the INT-5 ordering bug: summary sent before phase change), document and test the order.

**Warning signs:**
- A new event in `gameEvents.ts` with no `grep` hit in `client/src` or no emitter in `server`.
- A feature "works" in unit tests but there is no live two-client check.

**Phase to address:** Every phase; enforce in plan acceptance criteria ("live two-client check recorded").

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Mirror votes between GameState and EstimationManager during migration | Incremental, tests keep passing | Third model, INT-1 recurrence | Never |
| Guard Simple mode at call sites instead of the arming seam | Fast to ship | Leaked timers, combat XP in Simple | Never |
| Optional `gameMode` with `?? 'battle'` default | No snapshot changes | Clients disagree after reconnect | Never |
| Reuse `use_item` for throws | Existing plumbing | Combat side effects, XP, rate-limit gaps | Never |
| Per-throw mesh/material mount | Simple code | GC/draw-call/memory growth on mobile | Only for a throwaway prototype, never merged |
| Client-computed seat order | No server work | Seat desync, jumping avatars | Never |
| Hardcoded rate-limit numbers without a test | Quick | Under- or over-limiting unnoticed | OK if listed in `RATE_LIMITS` with a test and noted as tunable |
| Leave dead EstimationManager voting code "for later" | Less diff | Re-read by stale checks (`isPlayerDisconnected`) | Never past the ownership phase |
| Balance by feel only | Fast | Inert effects going live shifts all fights | Acceptable for a first pass if a fixed-seed sim and a 2/5/8-player UAT follow |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| EventBus subscribers (Progression, ClassMastery, StatsTracker, Combo) | New subscriber reads a manager's state instead of the event payload | Carry what subscribers need in the payload (voterIds, votingStartedAt) as in 00a74e8 |
| Socket.IO handlers (`on(...)` helper) | New handler throws on missing lobby/player and crashes the process | Use the error-safe wrapper; validate with Zod; return typed errors |
| Postgres / Drizzle | `drizzle-kit push` for a new class/stat column | `drizzle-kit generate` + gated `migrate`; default for existing rows |
| `session:settings_updated` | Add mode to the type but not to snapshot/join/hydrate | Required field, all builders updated, reconnect test |
| Zustand store | Component-scoped listener for table events | Always-mounted `registerSynced*Handler`; field-scoped selectors |
| CI deploy | Pushing to `main` with local-only breaking commits auto-deploys prod via docker.yml -> deploy-lightsail.yml | Cherry-pick-isolate and keep each phase merge shippable (see deploy_workflow_isolation memory) |
| PR titles | Scope outside auth/game/ui/api/db/infra/deps/ci passes local commitlint but fails CI | Use allowed scopes (e.g. `feat(game):`) |
| Rate limiter | Assuming new events are covered | Events not in `RATE_LIMITS` are unlimited; add explicitly |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Allocations in `useFrame` | GC hitches on mobile during throws | Module-scoped scratch vectors; pooled instances | 5+ simultaneous projectiles on mid-range phones |
| Per-entity draw calls (cards, splats) | FPS drop, PerformanceMonitor downgrades | InstancedMesh, shared material/atlas, decal cap | ~8+ players with several splats |
| Per-frame `setState` | Re-render storm, render-count guard fails | Refs for animation, store updates only on events | Immediately, but visible at 60fps scenes |
| Transparent decal overdraw at high DPR | Fill-rate bound on phones | Cap DPR (existing), small quads, short lifetime, `depthWrite=false` | Mobile with DPR > 2 |
| Unbounded stats maps ("most thrown at") | Memory growth in long lobbies | Cleanup on leave/destroy; session-scoped | Long-running lobbies, many tickets |
| Throw event fan-out | Server CPU and client lag | Per-socket and per-lobby rate limit | One spammer in a 10-player lobby |
| Timer leak after lobby destroy | Rising timer count; idle CPU | `stopAllTimers`, cleanup on `session:lobby_destroyed` | Days of uptime on a $5 Lightsail box |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Sending vote values pre-reveal (events, snapshot, logs) | Estimation anchoring defeated; trust loss | Allowlist projection; payload-scan contract test; no value logging |
| Trusting client throw coordinates/target validity | Spoofed throws, off-lobby targets | Server validates target membership, picks effect data |
| Unrated new socket events | DoS by one client | Add to `RATE_LIMITS`; per-lobby cap |
| Mode/reanimation handlers without role checks | Non-host flips mode; non-spectator reanimates | Server-side role checks (host-only mode; spectator-only reanimate) |
| Mode change mid-ticket | Process crash via uncaught throw | Pre-game-only rule; wrapped handlers |
| Vote/XP farming via reanimation loops or throw stats | Inflated XP/stats | One reanimation per ticket; throws grant no XP |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Throwing while choosing a card | Distraction, accidental throw instead of vote | Throws enabled only after the player has voted; separate hit zones; cooldown |
| Splats covering own card or buttons | Blocks the core action | Splats on avatar/table decor only, never on the HUD or card hand; short lifetime |
| Griefing a single player | Social harm in a work context | Per-target cooldown, optional opt-out, host disable |
| Tiny avatar tap targets at a round table | Mis-throws on mobile | 44px minimum hit areas, enlarged invisible hit meshes, landscape layout check (mobile D-pad bug is still open) |
| Simple mode still shows battle UI remnants (HP bars, ability bar, downed banner) | Confusing mode | Mode-driven screen composition: one `SimpleScreen` vs `BattleScreen`, not conditionals inside shared components |
| Spectators have nothing to do in Simple mode | Dead role | Decide explicitly (observer ring, can throw, no reanimation) |
| All-'?' discussion with spectator host has no way forward | Stuck lobby (already an open UAT bug) | Fix before Simple mode relies on the same discussion flow |
| Mode toggle unexplained | Hosts surprised mid-session | Label and tooltip, tutorial narrator skips combat steps in Simple mode (tutorial is phase-aware; verify it does not reference a boss) |

## "Looks Done But Isn't" Checklist

- [ ] **Simple mode toggle:** often missing reconnect/snapshot support. Verify a refresh in Simple mode lands on the table with no boss HUD.
- [ ] **No combat in Simple:** often missing leaked timers. Verify fake-timer test and a Pino log of a 10-minute Simple session with zero `combat:*`.
- [ ] **Combat XP gate:** verify the Battle Report shows consensus and vote XP but no boss_damage/revival XP, and "Bosses Slain" is not displayed.
- [ ] **Consensus rewards after ownership transfer:** verify live over two tickets (50 XP + 50 class XP per voter, combo ultimate in Battle) as in the INT-1 check.
- [ ] **Voting timeout:** verify ticket 2 and ticket 3 each time out at 3 minutes after their own start.
- [ ] **Card privacy:** verify via a payload scan that no value appears pre-reveal, including snapshot after reconnect.
- [ ] **Throws:** verify rate limit, cooldown, offline-target rejection, no XP, splat expiry, "most thrown at" resets per game.
- [ ] **Mobile:** verify landscape tap targets and FPS on a real phone with 8 players.
- [ ] **New class:** verify mastery persistence (migration applied), combos for every pair, avatar sprite, tutorial/narrator, registry checklist grep.
- [ ] **New bosses:** verify HP-phase transitions, telegraphs, scaling at 2/5/8 players, victory path, `boss_defeated` emitted once.
- [ ] **Reanimation:** verify it cannot fire after victory/next level, cannot extend estimation, one per ticket.
- [ ] **Newly consumed effects (crit, dodge, cooldown, slow):** verify each with a deterministic test and that existing boss fights are still winnable.
- [ ] **Live two-client check recorded** for every new socket event (INT-1/INT-5 lesson).

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Combat leaks into Simple | MEDIUM | Add the arming seam, `stopAllTimers`, then XP gate; replay with fake-timer test |
| Mode missing from snapshot | LOW | Make field required; fix builders until tsc passes; add reconnect test |
| Third estimation model discovered late | HIGH | Freeze features; pick the manager as owner; delete duplicate fields in one commit; rebuild from INT-1 characterization test |
| Votes leaked pre-reveal (shipped) | MEDIUM | Hotfix the projection allowlist, add payload-scan test; auto-deploy on main means ship quickly via isolated cherry-pick |
| Throw spam in prod | LOW | Tighten `RATE_LIMITS` and per-lobby cap; ship; host disable flag |
| Draw call/GC regression on mobile | MEDIUM | Reduce decal cap via PerformanceMonitor tier; move to instancing; temporary feature flag to disable particles |
| Reanimation race double-victory | MEDIUM | Add generation id guard; make `boss_defeated` idempotent per ticket; patch stats double count |
| Missing registry entry on client | LOW | Convert the untyped map to `Record<Union, ...>`; fix |
| Prod DB lacks new class column | MEDIUM | Generate migration, run through gated migrate; backfill defaults (S3 backup exists) |

## Pitfall-to-Phase Mapping

Suggested phase ordering (dependencies drive it): estimation ownership -> effect consumers and live-bug fixes -> victory phase promotion -> Simple mode server plumbing -> Simple mode table scene and throws -> new content (class, bosses, reanimation) -> UAT/debt sweep. The first two can overlap with each other; Simple-mode server plumbing should wait for estimation ownership.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1 Scattered mode guards | Simple mode server plumbing | Fake-timer test: zero combat timers/events in Simple |
| 2 Mode missing in snapshot | Simple mode server plumbing | Reconnect test + required field compile |
| 3 Mid-game switch | Simple mode server plumbing | Handler rejects outside pre-game; test |
| 4 Third estimation model | Estimation ownership (early) | INT-1 characterization test; grep shows old fields gone |
| 5 Voting timeout races | Estimation ownership | Multi-ticket fake-timer test, timer count |
| 6 Vote leak | Table/cards phase (+ re-check in ownership phase) | Payload-scan contract test; reconnect snapshot scan |
| 7 Throw abuse | Table/interaction phase | Rate-limit, cooldown, authority tests; mobile UAT |
| 8 R3F performance | Table scene phase | Render-count guard, draw-call/GC measurements, real phone check |
| 9 Seat drift | Server plumbing + table scene | Two-client seat agreement test, join-mid-ticket test |
| 10 Reanimation races | New content phase (after victory-phase promotion) | Race tests at victory boundary; one `boss_defeated` per ticket |
| 11 Registry/balance gaps | Effect consumers, then bosses/class | Add-a-boss/class grep checklist; seeded fight sim; 2/5/8 playtest; migration check |
| 12 Contract drift | All phases | Live two-client check recorded per new event |

Research flags:
- Estimation ownership: needs deeper phase research (read all remaining GameState readers; map `getVoters`/`getVotingStartTime`, `checkVotingCompletion`, `isPlayerDisconnected` call sites).
- Table scene and throws: needs a short spike on instancing/decal approach and a mobile perf budget; rate-limit values need a playtest.
- Reanimation: needs a design pass against the promoted victory phase before planning.
- New boss/class balance: needs a seeded simulation harness decision.
- Mode plumbing, timeout re-arm, registry additions: standard patterns, unlikely to need extra research.

## Sources

- `.planning/milestones/v6.0-MILESTONE-AUDIT.md` (INT-1..5, tech debt list) - HIGH
- `.planning/PROJECT.md` (v6.1 scope, Key Decisions, known tech debt) - HIGH
- Code spot checks: `server/gameState.ts` (1166-1236, 1732), `server/domains/CombatManager.ts` (timer sites), `server/domains/ProgressionManager.ts` (XP sources, subscribers), `server/middleware/socketRateLimiter.ts`, `server/websocket.ts` (1478, 1621), `shared/gameEvents.ts` (445-451), `server/domains/boss-ai/boss-definitions/index.ts` - HIGH
- General R3F practice (instancing, pooling, avoiding per-frame allocation and setState): training knowledge, not re-verified against current drei/R3F docs - MEDIUM
- Numeric rate-limit and draw-call budgets: starting guesses, need playtest - LOW

---
*Pitfalls research for: v6.1 Simple Mode and Content Expansion (ScrumMonsters)*
*Researched: 2026-12-11*
