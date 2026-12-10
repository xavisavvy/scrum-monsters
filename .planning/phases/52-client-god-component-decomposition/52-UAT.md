---
status: testing
phase: 47-52 (v6.0 Maintainability sweep)
source: [47-*-SUMMARY.md, 48-*-SUMMARY.md, 49-*-SUMMARY.md, 50-*-SUMMARY.md, 51-*-SUMMARY.md, 52-*-SUMMARY.md]
started: 2026-06-24T11:00:00Z
updated: 2026-12-09T00:00:00Z
---

## Current Test

number: 8
name: Boss debuff — Oathbreaker Aura of Dread
expected: |
  An Oathbreaker using "Aura of Dread" in an active boss fight applies an attack-slow
  debuff to the boss for about 8 seconds (Phase 47 activeDebuffs map).
awaiting: user response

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
result: blocked
blocked_by: other
reason: "blocked"
note: 2026-12-09 — all four buffs are mastery abilities. AbilityManager.useAbility rejects them with "Ability not unlocked" until the player's class XP reaches 1,000 (Expert: Inspire, Holy Shield) or 5,000 (Master: Berserker Rage, Divine Intervention). Local dev has no Auth0, so every player is a guest starting each lobby at 0 class XP (about 60-350 XP per ticket). Untestable by play; needs a dev-only class-XP grant. Earlier automated runs failed on this, not on the missing Bard/Paladin. Unit tests for the fix pass per 52-VERIFICATION.

### 8. Boss debuff — Oathbreaker Aura of Dread
expected: Using the Oathbreaker aura ability applies an attack-slow debuff to the boss for its duration (~8s). (Phase 47 activeDebuffs map.)
result: blocked
blocked_by: other
reason: "blocked"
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
result: PARTIAL — Battle started cleanly (Sprint Demon 141/141 HP, Phase 1 of 1), estimation→discussion→VICTORY transitions all fired correctly and the boss was defeated on estimation completion (8 story points). KEY LEARNING: boss HP/defeat is estimation-driven, not the shooting mechanic — Ctrl/click/Q shooting + projectiles are a cosmetic overlay and did NOT decrement boss HP (expected, per the model). Projectile on-screen positioning (Phase 51 coord helpers) was not visually captured this run. Phase transitions = PASS; projectile-render spot-check recommended manually.

### 12. Healer-only revival enforcement
expected: Only healer classes can revive a downed teammate; a non-healer attempting revival is rejected (no revive happens). (Phase 50 RevivalNotAllowedError hardening.)
result: NOT VERIFIED via automation — requires a downed teammate + a healer-class reviver + a non-healer rejection attempt. P2 auto-assigned Warrior (couldn't pick Cleric — see Test 6 secondary note), and no player was downed in the single-ticket battle. Server-side RevivalNotAllowedError unit tests pass per 52-VERIFICATION; live enforcement needs manual spot-check with a Cleric.

## Summary

total: 12
passed: 8            # Tests 1, 2, 3, 4, 5, 6, 9, 10 — fully verified
partial: 1          # Test 11 (transitions ok, projectiles pending)
not_verified: 1     # Test 12 — combat/class/healer setup not drivable headlessly
blocked: 2          # Tests 7, 8 — mastery-tier abilities need class XP a guest cannot reach
issues: 6           # bugs/leads found (see Bugs Found)
skipped: 0
updated: 2026-12-09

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

2. **"Hit Tab for controls" throws an exception** (medium, long-standing) — two competing
   Tab handlers (PlayerController.tsx:127 debug modal + BattleScreen.tsx:164 TeamCompetition
   modal) both fire in battle phase. Couldn't capture an uncaught error in automation
   (likely React error-boundary-swallowed). Notes + fix plan:
   `.planning/bugs/tab-controls-modal-throws-exception.md`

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

## Gaps / Outstanding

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
