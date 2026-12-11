---
status: complete
phase: 47-52 (v6.0 Maintainability sweep)
source: [47-*-SUMMARY.md, 48-*-SUMMARY.md, 49-*-SUMMARY.md, 50-*-SUMMARY.md, 51-*-SUMMARY.md, 52-*-SUMMARY.md]
started: 2026-06-24T11:00:00Z
updated: 2026-12-11T00:00:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Cold Start Smoke Test
expected: Fresh `npm run dev` boots clean; /api/health 200; create lobby → pick avatar → land in tavern lobby works end-to-end.
result: PASS — Server booted on :5002 (DB healthy via k8s port-forward), /api/health 200, /api/ws-health ok. Home → Start a Battle → /play → Create Battle Lobby (code HRHNYV) → avatar selection (all 10 classes incl. Oathbreaker) → picked Warrior → Confirm → landed in tavern lobby. 0 console errors (1 benign "Multiple Three.js instances" dev warning). 2026-06-24.

### 2. Lobby movement, jump & afterimage
expected: In the tavern lobby, arrow keys move your avatar smoothly; jump produces an arc with an afterimage trail; movement stays smooth (no stutter) over a sustained hold. (Phase 52 MAINT-11 moved buff/jump values to refs and extracted useLobbyMovement.)
result: PASS — Held ArrowRight moved avatar left:200px→425px over 1.2s and stopped cleanly on keyup (no drift). Jump = clean parabola (0→-50px peak→0, returns to base). Afterimage trail is correctly gated on a speed buff (`if speedBuff` in useLobbyMovement.ts:175,249): with no buff → 0 trail elements; after casting `haste` → 14 trail elements during both move and jump. Captured uat-test2-haste-afterimage.png. 2026-06-24.

### 3. Tavern 3D scene renders + 60fps perf guardrail
expected: The tavern scene (lighting, characters) renders correctly; sustained interaction holds ~60fps with no new frame drops vs. before the refactor. This closes the pending manual profiler/perf gate from Phase 52 verification.
result: PASS — Scene renders correctly (pixel-art tavern: wood floor, stone walls, torches, avatar; captured uat-tavern-rendered.png). The 60fps profiler sub-gate was completed manually on 2026-08-04 against the live dev server (:5002) with the React DevTools extension: (a) movement interval — a DevTools logpoint on useLobbyMovement.ts:210 emitted exactly ONE `interval created` per sustained ArrowRight hold, and zero additional lines when a `haste` buff was applied mid-session, confirming the MAINT-11 ref-promotion holds (buff mutations no longer tear down and recreate the 16ms interval); (b) render scope — with "Highlight updates when components render" enabled, Lobby re-rendered only on setMyPosition, TavernScene (React.memo, TavernScene.tsx:67) stayed dark during movement, and PerformanceMonitor dpr adjustment re-rendered only the TavernScene subtree, not Lobby; (c) frame rate — FPS meter held ~60fps through move+jump with no new drops. This closes the lone human_needed item from 52-VERIFICATION.md.

### 4. Lobby spell / emote effects render on targets
expected: Casting lobby spell-emotes (e.g. fire, ice, freeze, petrify, fly, enlarge/reduce, hold, massacre, chaos, dragon, dispel, invisibility) shows the correct visual on the correct target avatar; dispel clears all active effects at once. (Phase 52 MAINT-12 replaced the 13-state cascade with a single buffReducer.)
result: PASS — `haste` applied a speed buff end-to-end (socket→applySpellEffects→buffReducer→render; 14 afterimage trail elements during move+jump). `dispel magic` cleared the caster's effects (DISPEL_ALL). TARGETED cast verified with 2 players: Preston cast `freeze Mira` → ice/frozen visual rendered on **Mira's** avatar specifically in P1's view (uat-freeze-p1.png), and on Mira's own client she was frozen and could not move (440px→440px, jump affordance removed). Correct effect on the correct target. MAINT-12 buffReducer fully confirmed (apply, targeted, dispel). 2026-06-24.

### 5. Settings dialog — host + phase guard
expected: Host can open lobby settings and change timer/Jira/estimation options; the estimation-settings change stays gated by phase exactly as before; a non-host cannot change settings. (Phase 52 seam extraction + Phase 50 SessionManager settings host guard.)
result: PASS — Host side: as host in lobby phase, changed Estimation Scale Fibonacci→doubling (the phase-gated control, editable in lobby ✓; the doubling scale then correctly carried into the battle vote picker), toggled Estimation Timer, set JIRA URL — all accepted, 0 errors. Non-host: Mira (non-host) has NO Settings button in her UI at all (buttons limited to Boss Music/mute/copy-code/team selectors), so a non-host cannot open or change lobby settings — enforced at the UI layer, backed by the Phase-50 server-side host guard (unit-tested). estimation-disabled-when-not-in-lobby (battle phase) not separately re-checked; covered by the host-guard + phase-gate unit tests. 2026-06-24.

### 6. Avatar rendering (local vs remote, size/class)
expected: Each player's avatar renders with the correct class sprite and size; your own (local) avatar and other (remote) avatars both display correctly, including any active size buffs. (Phase 52 LobbyAvatar extraction with explicit props.)
result: PASS (with bug found) — Local (Preston) renders immediately; remote (Mira) renders correctly AFTER moving (captured uat-test6-both-avatars-after-move.png). LobbyAvatar extraction itself works. ⚠️ BUG FOUND: remote avatars are invisible until the remote player's first movement — `Lobby.tsx:1548 if (!position) return null` gates rendering on a `playerPositions` entry that only exists after a movement broadcast. Full root-cause + proposed fix in `.planning/bugs/lobby-remote-avatar-invisible-until-move.md`. Pre-existing (not introduced by Phase 52). 2026-06-24.

### 7. Class ability buffs actually apply (dropped-buff bug fix)
expected: Using Warrior Berserker Rage or Bard Inspire visibly boosts damage for the duration; Paladin Holy Shield / Divine Intervention absorbs incoming damage. These previously did nothing. (Phase 47 — the "dropped ability buffs" live bug.)
result: PASS — 2026-12-10, plan 52-11 live re-run with the dev class-XP grant (52-09). Lobby A `EL4W7P`: Bard Inspire +30% to the whole party (Bard 13 → 13 + 3, Warrior 15 → 15 + 4, back to 13 after 10s; uat-gap-stop1-inspire.jpg); Warrior Berserker Rage +50% to self only (18 → 18 + 9; uat-gap-stop2-berserker-rage.jpg). Lobby B `G7J5W0`: Holy Shield absorbed exactly 40 (a 20 hit to 0, a 32 hit to 12) and Divine Intervention shielded both players (18 → 0, 15 → 0), read from a temporary server log since clients get no absorb event (uat-gap-stop3-paladin-shields.jpg). The re-run first needed four fixes: 519fd3a (ability bar mounted on the live battle screen), d6516ee (tier unlocks matched to real ability ids), 0fb6daf (ability boost power as a percentage, applied once, to the party), 700073b (party shields to every target; refreshed buffs keep their timer). Follow-up: shield absorption is invisible to players. Walkthrough: 52-WALKTHROUGH.md "Gap re-run".
note: 2026-12-09 — all four buffs are mastery abilities. AbilityManager.useAbility rejects them with "Ability not unlocked" until the player's class XP reaches 1,000 (Expert: Inspire, Holy Shield) or 5,000 (Master: Berserker Rage, Divine Intervention). Local dev has no Auth0, so every player is a guest starting each lobby at 0 class XP (about 60-350 XP per ticket). Untestable by play; needs a dev-only class-XP grant. Earlier automated runs failed on this, not on the missing Bard/Paladin. Unit tests for the fix pass per 52-VERIFICATION.

### 8. Boss debuff — Oathbreaker Aura of Dread
expected: Using the Oathbreaker aura ability applies an attack-slow debuff to the boss for its duration (~8s). (Phase 47 activeDebuffs map.)
result: PASS (fires, stored) — 2026-12-10, plan 52-11, lobby B2 `HP8N4K`. One DEV: Master grant unlocked Dark Smite and Aura of Dread; the cast put an 8s `attack_slow` debuff on the boss, showed "Aura of Dread Activated!" and started the 25s cooldown, with no error (uat-gap-stop4-aura-of-dread.jpg). Judged by the user on "fires and is stored": nothing reads attack_slow yet (server/domains/index.ts, debuff branch, deferred), so the boss's attack speed does not change.
note: 2026-12-09 — Aura of Dread is the Oathbreaker's ability_2 (Master tier, 5,000 class XP). Same gate as Test 7: guests start each lobby at 0 class XP, so it cannot be unlocked by play in local dev. Needs a dev-only class-XP grant.

### 9. Boss sprite + class icon correctness
expected: The Technical Debt Golem boss shows its correct sprite (not a mismatched one); the Oathbreaker class icon shows 💀 (not the old wrong ⚡). (Phase 47 registry-derived sprite/icon maps — golem-AI mismatch fix.)
result: pass
note: 2026-12-09 — Golem half confirmed by the user in a live battle (Golem sprite + its own attack telegraphs). Oathbreaker 💀 icon and Sprint Demon sprite passed earlier (uat-test9-oathbreaker-skull-icon.png, uat-p2-after-toggle.png).

### 10. Team display correctness (no stale teams)
expected: After players join, switch teams, or move, the team rosters always show the correct members — no stale/missing team membership. (Phase 49 MAINT-04 — three team-staleness bugs closed.)
result: PASS — 2 players, 3 team transitions exercised (Mira→QA, Preston→Spectators, Mira→Developers). Both clients (P1 host + P2) stayed perfectly in sync at every step — correct counts and member names, no stale/missing membership on either view. Phase 49 MAINT-04 confirmed. 2026-06-24.

### 11. Boss combat — attacks land, projectiles render, HP decrements
expected: Player basic attacks and abilities hit the boss; projectiles render at correct on-screen positions; boss HP decreases and phase transitions fire at the right thresholds. (Phase 49 dropped-boss-attack fix + Phase 51 coordinate helpers.)
result: pass
fixed: c64b0d3
reported: "2026-12-09 visual walkthrough stop 2 (52-WALKTHROUGH.md). Phase transitions passed earlier. Own shots render right on both clients (Preston 💫 and Mira ⚔️ leave their own avatar and fly to the boss; boss HP drops, +15 XP; wt-stop2-mira-own-shot.png). Cross-client is wrong in two ways: (a) a relayed shot starts mid-air when the two windows differ in shape — Preston (1665x1692) fired from 89% down his screen, Mira (1045x1087) drew it starting 54% down, about 240px above Preston on her screen. Avatars are placed in screen space (from the window bottom) but relayed projectiles go through the 1920x1080 letterboxed world (useViewport worldToScreen), and Phase 51 worldToPercent now clamps out-of-world starts to the edge. (b) Which path a shot takes depends on focus: with the game area focused, Ctrl goes through the battle-phase onKeyDown (mode direct) and sends only attack_boss, so the other player sees just a 💥 at the boss, no flight; with focus elsewhere the window keydown (mode projectile) sends player_projectile. Also seen: a real Ctrl press in the Browser pane fired nothing for Preston — confirmed a test-browser artifact (the pane sends Ctrl with empty key/code). FIXED in c64b0d3: receivers start a relayed shot at the shooter's avatar as drawn on their own screen (shared avatarScreenBox), the focused-div Ctrl handler is gone, and the held-key guards are refs. Re-verified 2026-12-10: Mira's Ctrl with the battlefield focused now relays player_projectile, and her ⚔️ starts on her avatar on Preston's screen (825,1524 vs avatar 812,1522); Preston's 💫 starts on his avatar on Mira's screen (546,919 vs 532,917; was 588, ~330px above)."

### 12. Healer-only revival enforcement
expected: Only healer classes can revive a downed teammate; a non-healer attempting revival is rejected (no revive happens). (Phase 50 RevivalNotAllowedError hardening.)
result: pass
fixed: 59e3a77, eca3ff4 (bug #8 and its follow-on unblocked it)
notes: Re-run 2026-12-10 after the fixes (walkthrough stops 3 and 4).
  - Stop 3, lobby UDLTJX: the boss downed Mira (Warrior) at 41.34s. Preston (Cleric) pressed Q 5.5s later, and the server sent `combat:player_revived` (reviver Preston, newHp 50) inside the 10s window. Mira fought on.
  - Stop 4, lobby 95B4KG: the boss downed Preston while Mira was fighting at 56 HP. Her `revive_start` got `game_error` "Revival not allowed: Player … with class warrior cannot revive (must be healer)", shown as a toast. No revival event followed.
  - Stop 4 sent `revive_start` from Mira's socket directly, because the client's own path can't send it: see bug #9.
  - Screenshot: `wt-stop3-mira-downed.png` (no downed indicator on screen; see the walkthrough notes).

## Summary

total: 12
passed: 12           # Tests 1-12 — fully verified (11 after c64b0d3; 12 after 59e3a77 + eca3ff4; 7 and 8 after the 52-11 re-run)
partial: 0
not_verified: 0
blocked: 0          # Tests 7, 8 unblocked by the dev class-XP grant (52-09) and passed 2026-12-10
issues: 9           # bugs/leads found (see Bugs Found); 52-11 re-run findings are in 52-WALKTHROUGH.md
skipped: 0
updated: 2026-12-11

# Verification re-run after fixes (branch fix/uat-v6-bugs):
#   - Bug #1 (remote avatar) FIXED + verified live: remote renders on join w/o moving.
#   - Test 4 targeted (freeze Mira), Test 5 non-host, Test 9 Oathbreaker 💀 icon: all newly PASS.

## Bugs Found

1. **Remote avatar invisible until move** (medium) — remote players don't render in the
   lobby tavern until their first movement broadcast. Root-caused to `Lobby.tsx:1548`
   (`if (!position) return null` gating on `playerPositions`). Pre-existing, NOT a Phase-52
   regression. Full notes + proposed fix: `.planning/bugs/lobby-remote-avatar-invisible-until-move.md`

3. **WebGL context loss with no restore — silent dead canvas** (medium, observed live
   2026-08-04 during the Test 3 → Test 7 transition). Console showed
   `THREE.WebGLRenderer: Context Lost.` + `[webgl] context lost — recovery requested`
   (the app handler at `webglResilience.ts:70` firing correctly, preventDefault called).
   But `webglcontextrestored` NEVER fired: `/metrics` showed
   `scrummonsters_webgl_context_loss_total{recovered="false"} 1` with no `recovered="true"`
   counterpart. Scene stayed frozen until manual page reload.
   ⚠️ Contradicts the "resolved" status of `.planning/debug/webgl-context-lost.md`, which
   was verified only against a DevTools-forced loss (that path always restores).
   `preventDefault()` REQUESTS restoration; the UA may decline under real GPU pressure.
   Gap: no fallback when restore never arrives — no toast, no forced Canvas remount.
   The deferred "UX toast" follow-up in that debug file is the relevant mitigation.
   **FIXED 2026-12-08** (`4254dac`): the tavern canvas is replaced when WebGL never restores its context.
   Likely trigger here: profiling-heavy session (DevTools + highlight-updates repaints
   + FPS meter + 3D scene) = the documented GPU-memory-pressure trigger.

4. **Combat actions fail SILENTLY once a player is downed** (major, observed live 2026-08-04).
   Repro: during a Ctrl-tap mastery grind, reached level 2; boss stopped taking damage at
   88 HP and never moved again. UI stayed fully alive — no error, no toast, no indication.
   Mechanism (code-traced, pending one log confirmation):
     - `applyBasicDamageToBoss` requires `playerState.combatState === 'fighting'`
       (`CombatManager.ts:556`), else throws `PlayerNotInCombatError`.
     - Boss downing a player sets `combatState = 'downed'` (`CombatManager.ts:1349`);
       down-timer expiry sets `'ghost'` (`:1389`). Both permanently fail the guard.
     - The socket wrapper (`websocket.ts:365`) catches `CombatError` subclasses, logs at
       **debug**, and emits NOTHING to the client — only non-CombatError reaches
       `socket.emit('game_error')`.
   ⇒ A downed player can keep attacking forever with zero feedback while nothing happens.
   Same shape as the `dual-boss-hp-model` symptom already on file ("both helpers at 0 HP,
   Cleric pressing Q did nothing"). Confirmation step: dev-server terminal should show
   `Combat action rejected (expected domain error)` with `code: PLAYER_NOT_IN_COMBAT`
   (or `COMBAT_NOT_ACTIVE`, which would indicate level-2 combat teardown instead).
   NOTE: read against the uncommitted CombatManager.ts / websocket.ts diff, not main.
   Side effect: makes the in-memory mastery grind unreliable — XP silently stops accruing.
   **FIXED 2026-12-08** (`2341d35`, branch `fix/surface-swallowed-rejections`): CombatErrors
   now reach the player as a throttled `game_error` (downed / knocked out / target unavailable /
   healer-only), via `server/combatRejection.ts`. Unit-tested; not yet seen in a live downed
   state. `COMBAT_NOT_ACTIVE` stays silent by design, so if the 88-HP stall was a level-2
   combat teardown rather than a downed player, that case is still open.

5. **Joining a nonexistent lobby hangs forever — client discards `game_error`** (major,
   CONFIRMED end-to-end 2026-08-04 via headless socket probe).
   Server is CORRECT: probing `join_lobby {lobbyId:'ZZZZZZ'}` returns
   `game_error {"message":"Lobby not found"}` in 0.01s (`SessionManager.joinLobby` throws
   `LobbyNotFoundError`). Verified directly, not inferred.
   Client never consumes it:
     - `LobbyJoin.tsx:44` sets `setIsJoining(true)`; there is NO other `setIsJoining`
       call anywhere in the file and NO `game_error` listener. The flag only feeds the
       disabled-button + 'Joining...' label (:92, :95) ⇒ permanently stuck spinner.
     - `RoomJoin.tsx:69,93` sets `setIsProcessing(true)`; same story — no reset, no
       `game_error` listener.
     - `GamePage.tsx:220` DOES handle it correctly (clears LastLobbyStorage,
       setIsAttemptingJoin(false), navigate('/play')) — but that's a different component
       than the one holding the stuck flag on the join screen.
   Fix shape: have both join components listen for `game_error` and reset their loading
   flag (or lift the join-pending state to where the GamePage handler already lives).
   THEME: third instance of "server rejects correctly, client silently discards the
   rejection" — see also bug #4 (swallowed CombatError). Worth a systemic fix, not 3 patches.
   **FIXED 2026-12-08** (`2341d35`): `usePendingRequestRecovery` unlocks LobbyJoin / RoomJoin on
   `game_error` or after 10s with no answer, verified live. The GamePage claim above was wrong:
   clearing `isAttemptingJoin` before navigating re-ran its auto-join effect, so a `/join/CODE`
   link to a missing lobby re-sent `join_lobby` in a loop (~10 toasts + rate limit). Also fixed.

6. **13 of 17 Prometheus metrics are declared but never recorded** (major — observability
   gap, found 2026-08-04 while trying to answer "did my vote register?").
   `/metrics` is advertised in CLAUDE.md as the observability surface, but most series are
   permanently zero. Verified by static audit of every `new Counter/Gauge/Histogram` in
   `server/metrics.ts` cross-referenced against `.inc/.set/.observe/.dec` call sites in
   all of `server/` (excluding tests), including indirection through exported helpers.

   LIVE (4):
     - httpRequestDuration, httpRequestsTotal — via `metricsMiddleware()` (metrics.ts:379-380)
     - websocketConnections — via 5s recompute tick (websocket.ts:281 → metrics.ts:318)
     - webglContextLossTotal — via server/routes.ts telemetry endpoint

   DEAD (13):
     never recorded at all  : playersByPhase, websocketMessagesReceived,
                              websocketMessagesSent, lobbiesCreated,
                              consensusBonusRate, timeToConsensus
     helper exists, NEVER CALLED:
                              activeLobbies + activePlayers (updateLobbyMetrics /
                              updatePlayerMetrics), votesSubmitted +
                              voteValueDistribution (recordVote), bossDefeated +
                              gamesCompleted (recordGameCompletion), damageDealt
                              (recordDamage)

   Root shape: FIVE exported recorder helpers (`updateLobbyMetrics`, `updatePlayerMetrics`,
   `recordVote`, `recordGameCompletion`, `recordDamage`) were written and never wired into
   the game logic. The metrics layer was built but not connected.
   Impact: every gameplay signal is invisible in prod — vote throughput, damage, boss
   defeats, games completed, active lobbies/players. This is exactly why the "did my vote
   land?" question could not be answered from `/metrics` during this UAT session, and why
   the same question would be unanswerable in production.
   Fix shape: wire the 5 existing helpers at their natural call sites (EstimationManager
   vote path, CombatManager damage/defeat path, SessionManager lobby create/join/leave).
   Add a test asserting each declared metric has ≥1 recording call site to prevent regrowth.
   **FIXED 2026-12-08** (`f20d7a3`, guard test made CRLF-safe in `060cd16`): the gameplay metrics are recorded.

2. **"Hit Tab for controls" throws an exception** (medium, long-standing) — two competing
   Tab handlers (PlayerController.tsx:127 debug modal + BattleScreen.tsx:164 TeamCompetition
   modal) both fire in battle phase. Couldn't capture an uncaught error in automation
   (likely React error-boundary-swallowed). Notes + fix plan:
   `.planning/bugs/tab-controls-modal-throws-exception.md`
   **FIXED 2026-12-08** (`f2763ba`, `3ea7f43`): Tab has one owner, the controls modal; the exception was never reproduced.

7. **Joiner's client never sets `currentPlayer` — empty battle screen, can't vote** (blocker,
   found 2026-12-09 in the visual walkthrough, see 52-WALKTHROUGH.md stop 1). After /play > Join
   Battle, the joiner's `useGameState.currentPlayer` stays null although `currentLobby.players`
   lists them. In battle they get an empty ScoreSubmission sidebar (`ScoreSubmission.tsx:94`
   returns null), no avatars and no bottom HUD, so a two-team battle can't reach reveal. Also
   the cause of the "Join skips avatar selection" lead (bug #1 notes): the `hasSelectedAvatar`
   gate needs `currentPlayer`, and the server's default Warrior shows instead. Reproduced in a
   separate browser profile, so not a shared-localStorage artifact. A reload (reconnect →
   `lobby_sync`) sets it and shows Choose Your Avatar. Pre-existing: `uat-p2-battle.png`
   (2026-06-24) shows the same empty view; Test 11 was recorded on it. Evidence:
   `wt-mira-battle-view.png`, `wt-mira-after-reload.png`, `wt-preston-battle-view.jpg`.
   **FIXED 2026-12-09** (`c3c5de3`): the global `lobby_sync` handler in `useWebSocket` now sets the
   game-state player; regression test `useWebSocket.lobbySync.test.ts`. Verified live: a fresh joiner
   gets Choose Your Avatar and a full battle screen (`wt-joiner-fixed-avatar-select.png`,
   `wt-mira-battle-fixed.png`).

8. **Votes never reach the server's domain managers, so the boss never attacks** (major, found
   2026-12-10 at walkthrough stop 3). The live `submit_score` handler (`server/websocket.ts`, added
   in #130 / `50c7f5b`) sends `estimation:vote_cast` straight to clients with `emitFineGrained`.
   Nothing puts it on the server `eventBus`: `EstimationManager.castVote`, the only emitter, has no
   callers outside tests. Four managers subscribe to it and so never run:
     - `CombatManager.handleVoteCast`: the only caller of `startBossAttackLoop`. The boss never
       attacks, so no player can be downed, so revive and heal-on-downed are unreachable in live play.
     - `ClassMasteryManager.handleVoteCast`: no class XP for votes (bears on blocked Tests 7 and 8).
     - `ProgressionManager.handleVoteCast`: no vote XP.
     - `StatsTracker.handleVoteCast`: `totalVotes` and the voter set stay empty.
   Live evidence: Mira voted 3 on UAT-1 at 14:18Z; over 60s later both players were at 100/100 HP
   and neither client had received a single `combat:*` event (base attack interval is 5s).
   Screenshot: `wt-stop3-mira-voted-no-boss-attacks.png`.
   Fix shape: emit `estimation:vote_cast` on the `eventBus` in `submit_score` (the
   `ClientEventEmitter` bridge already forwards it to clients, so the direct `emitFineGrained`
   would go), plus a test that a live vote starts the boss attack loop.
   **FIXED 2026-12-10** (`59e3a77`): `gameState.submitScore` emits it on the eventBus for a first vote;
   test `server/gameState.voteCast.test.ts`. Verified live: a vote starts the boss's attacks, and
   votes award XP and class XP.
   **Follow-on, FIXED** (`eca3ff4`): the first XP award froze lobby sync. Progression, class-mastery,
   item, ability and combo events carry a lobby seq, but their client listeners never call
   `handleEvent`, and `combat:player_entered_battle` has no listener. The next event looked like a
   gap, and recovery couldn't step past an event no listener sequences, so every later event stayed
   buffered (Mira's client stuck at seq 28 with 30-38 queued; the round never revealed). An `onAny`
   bookkeeper now consumes such seqs, and recovery steps over them without re-applying.
   Verified live: lastSeq 52 with nothing queued, and reveal and discussion work.

9. **The client's nearest-downed check mixes pixels and percentages, so Q never finds a downed
   teammate** (major, found 2026-12-10 at stop 4). `findNearestDownedPlayer`
   (`PlayerController.tsx` ~line 572) measures from `playerPosition` (screen pixels) to
   `currentLobby.playerPositions` (world percentages, e.g. x 36, y 80) against a 150 limit. It only
   finds someone when the player stands near the screen's top-left corner. Effects:
     - Bard and Paladin (healers whose Q revives through `revive_start`) effectively can't revive.
     - A non-healer's Q near a downed teammate fires a special attack instead of trying a revive,
       so the healer-only rejection is never shown in normal play.
   Fix shape: convert the server percentages with `percentToWorld` + `viewport.worldToScreen`, as
   the position sync at ~line 85 does. Decide separately whether a non-healer's Q should try a
   revive at all, since the server always refuses it.
   **FIXED 2026-12-10** (`2392753`): both nearest-player checks (Q's downed teammate and the
   spectator's shot target) now compare drawn avatar centres on this screen. They use the live
   `players_pos` positions and fall back to the lobby position converted to screen space. The
   spectator's shot now flies at the target's drawn avatar, not at the raw percentage. 4 tests in
   `PlayerController.test.tsx`; 3 fail on the old code. Verified live in lobby VEXV8H: Preston
   (Cleric) downed, Mira (Paladin) beside him pressed Q, and her client sent `revive_start` itself.
   The server ran the 2.5s channel (`revival_started`, progress 4-80%) and sent `player_revived`
   (newHp 50) 2.5s after the key press. `wt-bug9-paladin-q-revived.png`. The question of whether a
   non-healer's Q should try a revive is still open: it now reaches the server and gets the
   rejection toast.

10. **Reloading in a lobby more than 10 minutes old loses the player's identity** (major, found
   2026-12-10 from walkthrough stops 2-3; the user asked for a fix before shipping). The page rejoins with the
   reconnect token it got at join, and `SessionManager` rejected tokens 10 minutes after issue. Nothing
   renews a connected player's token, and the one minted at disconnect can't reach the closed socket.
   So the reload falls back to `join_lobby`, with these effects:
     - The player gets a new id (back to avatar selection) and isn't in the battle's combat.
     - Their old self stays in the lobby until the 10-minute grace period ends.
     - If they were host, host then moves to someone else.
   A fresh lobby reloads fine, which is why short tests never showed it. A second path gives the same
   result: after a network blip the server can notice the dead socket only after the client is back on a
   new one, then mark the connected player disconnected and evict them at grace expiry.
   **FIXED 2026-12-10** (`25b7687`):
     - A token stays valid while its player is in the lobby; the grace period still limits it after a disconnect.
     - A new token revokes the player's older ones, and leaving the lobby revokes them all.
     - Disconnect no longer mints a token the client never receives.
     - A nonce keeps two tokens minted in the same millisecond distinct. Without it, reconnect could
       delete the token it had just issued.
     - A close from a superseded socket is ignored while the player has a live one.
   8 new tests (SessionManager + disconnect handler); 6 fail on the old code.
   Verified live, lobby WUHMMK, 11 minutes after both players joined, with both tokens past their
   10-minute mark:
     - Mira (Warrior) reloaded and kept `53658549c9248`; her attack still damaged the boss.
     - Preston (host, Cleric) reloaded and kept `46ba2670408be`, host and the host controls, with a
       "Reconnected!" toast; his attack still damaged the boss.
     - The server logged "Player reconnected successfully" for both. `wt-bug10-reload-after-11min.png`.

## Gaps / Outstanding

- truth: "Bard and Paladin can revive a nearby downed teammate with Q"
  status: resolved
  resolved_by: 2392753
  reason: "findNearestDownedPlayer compares screen pixels with world-percent positions, so no downed teammate is ever in range (bug #9)"
  severity: major
  test: 12
  artifacts: [client/src/components/game/PlayerController.tsx]
  missing: ["convert playerPositions to screen space before the distance check", "test that a downed teammate beside the player is found"]

- truth: "A vote starts the boss's attacks, so players can be downed and revived"
  status: resolved
  resolved_by: 59e3a77, eca3ff4
  reason: "submit_score emits estimation:vote_cast to clients only; the server eventBus never sees it, so CombatManager never starts the boss attack loop (and class XP, vote XP and vote stats are skipped too)"
  severity: major
  test: 12
  artifacts: [server/websocket.ts, server/domains/CombatManager.ts, server/domains/EstimationManager.ts]
  missing: ["eventBus.emit('estimation:vote_cast') on the live submit_score path", "test that a live vote starts the boss attack loop"]

- truth: "Projectiles render at correct on-screen positions on every client"
  status: resolved
  resolved_by: c64b0d3
  reason: "Relayed shots start mid-air on windows that aren't 16:9 (screen-space avatars vs letterboxed world coords), and focus decides whether a shot is relayed as a flight or only as a boss hit"
  severity: major
  test: 11
  artifacts: [client/src/components/game/PlayerController.tsx, client/src/lib/hooks/useViewport.ts]
  missing: []

# Opened 2026-12-10 by /gsd-plan-phase 52 --gaps (user chose all four leftover leads)

- truth: "Mastery-tier abilities (Inspire, Holy Shield, Berserker Rage, Divine Intervention, Aura of Dread) can be unlocked and tested live in local dev"
  status: resolved
  resolved_by: ac32562, b6af593, 876690a, 10f33a2 (52-09); live re-run also needed 519fd3a, d6516ee
  resolution: "DEV: Expert / DEV: Master buttons on the ability bar grant class XP to the current player's class. The server allows the grant only when NODE_ENV is development or test and refuses it everywhere else (tested). Tests 7 and 8 re-run and passed 2026-12-10"
  reason: "Guests start each lobby at 0 class XP. Expert needs 1,000 and Master 5,000; a vote gives 10, consensus 50 and boss damage 2 per point, so Tests 7 and 8 can't be reached by play"
  severity: major
  test: 7, 8
  artifacts: [server/domains/ClassMasteryManager.ts, shared/classMasteryTypes.ts, server/websocket.ts]
  missing: ["a dev-only way to grant class XP to the current player's class, refused when NODE_ENV is production", "test that the grant unlocks the tier and that production refuses it", "re-run of UAT Tests 7 and 8 with the grant"]

- truth: "A downed player sees that they are down, how long they have, and that a healer can revive them; a refused revive reads as a friendly message"
  status: resolved
  verified_live: 2026-12-11, lobby EIALUT, 4 walkthrough stops passed (52-WALKTHROUGH.md "Downed overlay check"); the banner overlaps the boss title box (noted)
  resolved_by: 789e284, f167bfb, 88c9080, 31d3c96 (52-07); 3049342 (52-10)
  resolution: "Downed overlay with countdown and 'a healer can revive you' cue, and a downed marker on teammates' avatars. No new socket event was needed: the client uses the downed event's countdownSeconds (now DOWN_TIMER_MS/1000) and stores reviveEndsAt. revive_start rejections go through server/combatRejection.ts (no player ids). Only healers send revive_start on Q"
  reason: "Nothing renders isDowned: a downed player keeps the same avatar and view, with no countdown or revive cue, and learns only from an action's 'knocked out' toast. revive_start's own catch sends RevivalNotAllowedError's raw message, internal player id included, bypassing server/combatRejection.ts. A non-healer's Q near a downed teammate now sends revive_start, which the server always refuses"
  severity: major
  test: 12
  artifacts: [client/src/components/game/PlayerController.tsx, client/src/lib/socket/eventHandlers.ts, server/websocket.ts, server/combatRejection.ts]
  missing: ["on-screen downed state for the downed player (marker on the avatar, down-timer countdown, 'a healer can revive you' cue) and a downed marker on teammates' views", "revive_start rejections go through the combatRejection mapping (no player ids in the toast)", "default decision: a non-healer's Q never sends revive_start and keeps its normal special attack", "tests for each"]

- truth: "Advance Now then Next Level moves to the next ticket, and the discussion re-vote picker uses the lobby's estimation scale"
  status: resolved
  resolved_by: 8ffb285, 112774e (52-10, ticket skip); af4a406, e1e528d (52-08, picker scale)
  resolution: "Both reproduced and fixed. Ticket skip: with UAT-1..3 in discussion on UAT-1, manualAdvancePhase's consensus step had already moved currentTicket to UAT-2, so proceed_next_level's tickets[index + 1] picked UAT-3; it now starts the first uncompleted ticket (server/ticketProgression.ts). Picker: Discussion.tsx had a hardcoded Fibonacci list; a doubling lobby showed 1, 2, 3, 5, 8, 13, 21, ? instead of 1, 2, 4 .. 256, ?. It now uses the lobby scale via client/src/lib/estimationScale.ts"
  reason: "Seen once each, not investigated: lobby UDLTJX went from UAT-1 straight to UAT-3 after Advance Now then Next Level; a discussion-phase re-vote picker showed Fibonacci while the lobby scale was doubling"
  severity: minor
  test: 11
  artifacts: [server/websocket.ts, server/gameState.ts, client/src/components/game/phases/]
  missing: ["reproduce each with a test; fix the ones that reproduce, record the ones that don't with the evidence"]

- truth: "The healer is not the boss's first target just for healing"
  status: resolved
  resolved_by: d06f93c, 53c548b (52-06)
  resolution: "Healing and revival threat are capped 1 point below the highest other player's threat, so a damage dealer outranks a healer who only heals. Investigation: healParty (Cleric Q) records only 0.8 threat per press, but revival recorded a fixed 150, which beat a fighter with 30 damage. 32 of 45 boss patterns (random, multi, all, lowest_hp) ignore threat entirely, so a healer can still be hit by those"
  reason: "In both walkthrough re-runs where the Cleric healed, the boss downed the Cleric first. ThreatEvaluator weighs 1 healing as 0.8 threat, so heal-heavy play outranks a damage dealer, and the one player who must survive to revive dies first"
  severity: minor
  test: 12
  artifacts: [server/domains/boss-ai/ThreatEvaluator.ts, server/domains/boss-ai/BossAI.ts]
  missing: ["lower healing/revival threat (or cap it below the top damage dealer's) so a fighter who is dealing damage outranks a healer who is only healing", "ThreatEvaluator test for that ordering"]

# Found 2026-12-10 in the 52-11 re-run (details in 52-WALKTHROUGH.md "Gap re-run")

- **Shield absorption is invisible** — combat:shield_absorbed never reaches clients, so a fully blocked hit shows nothing. Follow-up.
- **Lobby stuck in discussion (lead)** — lobby `G7J5W0` reached Team Discussion after a voting timeout with both players downed; finalize_estimate said "No active estimation" and the host had no way on. Not reproduced on purpose.
- **Boss HP shows a few points high during a damage boost** — the bonus hit's event arrives first with a newer HP. Display only.
- **Divine Intervention replaces a stronger Holy Shield** (shields refresh, don't stack). Design question.

- ~~**60fps React DevTools Profiler** (Test 3)~~ — CLOSED 2026-08-04. Manual profiler pass
  completed against dev server :5002; all four render-scope sub-gates + FPS held. This was
  the lone human_needed item in 52-VERIFICATION.md.
- **Combat-dependent tests (7, 8, 12)** — need specific classes (Bard/Paladin/Oathbreaker/
  Cleric) + a downed-player state; the Join-Battle flow auto-assigned Warrior and skipped
  avatar selection (logged as a secondary lead in bug #1's notes). Server-side unit tests
  for these fixes already pass per 52-VERIFICATION.
- **Golem boss sprite (Test 9)** — needs a run where the Technical Debt Golem actually
  spawns (this run drew Sprint Demon, which rendered correctly).
- **Possible scale bug** — discussion-phase re-vote picker showed Fibonacci while the lobby
  scale was set to doubling (noted in Tab bug file; needs separate confirmation).
