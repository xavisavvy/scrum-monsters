---
phase: 56
slug: game-mode-flag-profile
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-12-17
---

# Phase 56 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Source: `56-RESEARCH.md` §"Validation Architecture".

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^5.1.2 with happy-dom and @testing-library/react (server, shared and client in one config) |
| **Config file** | `vitest.config.ts`; setup `client/src/test/setup.ts` |
| **Quick run command** | `npx vitest run <touched test files>` (NODE_ENV=test, as `npm test` sets via cross-env) |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:estimation && npm run lint:names` |
| **Estimated runtime** | quick < 30 s; full ~150 s |

---

## Sampling Rate

- **After every task commit:** Run the touched test files, plus `npm run check` after any `shared/` or `server/` type change
- **After every plan wave:** Run the full suite command
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds (quick run)

---

## Per-Task Verification Map

Task-level map (planner, 2026-12-17). `npm test -- <files>` runs vitest with NODE_ENV=test.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 56-01-T1 | 56-01 | 1 | SIMPLE-01 | T-56-01 (V5 input) | zod enum accepts battle/simple only; `create_lobby.initialSettings.gameMode` kept; registry count 50; `isSimpleMode`/`isCombatEventBlocked` helpers | unit/contract | `npm test -- shared/gameMode.test.ts shared/socket-schemas.test.ts shared/clientEventSchemas.contract.test.ts` | ❌ W0 (gameMode.test) / ✅ extend | ⬜ pending |
| 56-01-T2 | 56-01 | 1 | SIMPLE-01 | T-56-03 | `createLobby` defaults Battle, honours `gameMode` option; handleCreateLobby carries it; client skips `setBoss` without a boss | unit | `npm test -- server/domains/SessionManager.gameMode.test.ts server/websocket.handlers.test.ts client/src/pages/GamePage.routing.test.tsx` | ❌ W0 | ⬜ pending |
| 56-01-T3 | 56-01 | 1 | SIMPLE-01 | T-56-03 | repo type-checks with the required field; only tsc-reported fixtures get `gameMode: 'battle'`; no `as unknown as Lobby` dodges | type-check | `npm run check && npm test -- server/gameState.test.ts client/src/test/battleRenderScope.test.tsx` | ✅ | ⬜ pending |
| 56-02-T1 | 56-02 | 2 | SIMPLE-02 | T-56-05 | Battle profile = today's boss/combat; Simple profile cleans stale combat, creates nothing | unit | `npm test -- server/domains/modes/modes.test.ts` | ❌ W0 | ⬜ pending |
| 56-02-T2 | 56-02 | 2 | SIMPLE-02 (D-19/D-20) | T-56-06, T-56-07 | no item award and no combo ultimate in Simple; ultimate not consumed | unit | `npm test -- server/domains/index.test.ts server/domains/ComboManager.test.ts` | ✅ extend | ⬜ pending |
| 56-03-T1 | 56-03 | 2 | SIMPLE-02 | T-56-09, T-56-10 | `EstimationManager` closes and auto-advances with no boss in Simple; Battle no-boss refusal tests unchanged | unit | `npm test -- server/domains/EstimationManager.test.ts` | ✅ extend | ⬜ pending |
| 56-03-T2 | 56-03 | 2 | SIMPLE-02 | T-56-11 | `endBattleIfPartyDown` false for Simple | unit | `npm test -- server/gameState.test.ts` | ✅ extend | ⬜ pending |
| 56-03-T3 | 56-03 | 2 | SIMPLE-08 (D-24) | T-56-35, T-56-36 | `vote_cast` carries `votingStartedAt`/`votedAt` (not forwarded to the wire); StatsTracker per-player average of first-vote times (re-votes add no sample); 0 for non-voters; lifetime value never overwritten with 0; both modes | unit | `npm test -- server/domains/StatsTracker.test.ts server/domains/EstimationManager.test.ts` | ✅ extend | ⬜ pending |
| 56-04-T1 | 56-04 | 2 | SIMPLE-01 | T-56-12, T-56-13, T-56-16 (V4) | `updateGameMode`: host/co-host ok, plain player rejected, outside `lobby` rejected (`game_mode_locked`), same-mode no-op, clears Ready, unlocks after return; handler emits `settings_updated {gameMode, changedByName}` + `player_ready_changed` per cleared player | unit | `npm test -- server/domains/SessionManager.gameMode.test.ts server/websocket.gameMode.test.ts` | ❌ W0 | ⬜ pending |
| 56-04-T2 | 56-04 | 2 | SIMPLE-02 | T-56-14, T-56-15 | `on()` guard drops combat-only events in Simple, passes in Battle; `update_game_mode` registered + rate limited | integration (real socket) | `npm test -- server/websocket.combatGuard.test.ts` | ❌ W0 | ⬜ pending |
| 56-05-T1 | 56-05 | 2 | SIMPLE-01 (D-11) | T-56-18 | `LobbySettingsStorage` round-trips and defaults `gameMode` (localStorage + cookie) | unit | `npm test -- client/src/lib/utils/lobbySettingsStorage.test.ts` | ✅ extend | ⬜ pending |
| 56-05-T2 | 56-05 | 2 | SIMPLE-01 (D-16) | T-56-19 | client merges `gameMode`; own `currentPlayer.isReady` cleared | unit | `npm test -- client/src/lib/socket/eventHandlers.test.ts` | ✅ extend | ⬜ pending |
| 56-06-T1 | 56-06 | 2 | D-02/D-06 | T-56-21, T-56-22 | ticket card (safe Jira link), voter list (no vote values), deck-only ScoreSubmission variant | component | `npm test -- client/src/components/game/ScoreSubmission.test.tsx client/src/components/game/simple/simpleParts.test.tsx` | ❌ W0 / ✅ extend | ⬜ pending |
| 56-06-T2 | 56-06 | 2 | D-09 | T-56-23 | host bar: Force Reveal, Finalize Estimate, End Session (modal-confirmed); nothing for non-hosts | component | `npm test -- client/src/components/game/simple/simpleParts.test.tsx` | ❌ W0 | ⬜ pending |
| 56-07-T1 | 56-07 | 2 | D-21 / D-24 / SIMPLE-08 | T-56-24 | `SimpleReport` shows the estimation block only; real voting speed (`12.3s` format), `--` only when the player cast no votes; End Session label on TicketCompleteScreen | component | `npm test -- client/src/components/game/simple/SimpleReport.test.tsx client/src/components/game/endScreens/` | ❌ W0 / ✅ extend | ⬜ pending |
| 56-07-T2 | 56-07 | 2 | D-07 | T-56-25 | `useLobbyTheme` starts/stops the tavern track | unit | `npm test -- client/src/lib/hooks/useLobbyTheme.test.ts` | ❌ W0 | ⬜ pending |
| 56-08-T1 | 56-08 | 3 | SIMPLE-02, SIMPLE-08 | T-56-27 | multi-ticket Simple run to `victory`: no boss, no `CombatState`, no `combat:*`/`combo:*`/`boss_*` on the wire; no combat events after 10 min; Battle -> abandon -> Simple cleans stale combat; XP sources only vote/consensus; summary combat fields 0; lifetime `incrementUserStat('totalVotes')`; D-24 `averageVotingSpeedMs > 0` for voters (exact fake-time gap, re-vote not double-counted) | integration | `npm test -- server/test/simpleModeFlow.test.ts` | ❌ W0 | ⬜ pending |
| 56-08-T2 | 56-08 | 3 | SC4, SIMPLE-01 | T-56-26, T-56-28 | reconnect: `lobby_sync`, `reconnect_response.lobbySync.lobby`, `system:full_state` and late `lobby_joined` all carry `gameMode:'simple'`; live switch broadcast; in-game switch locked | integration (real socket) | `npm test -- server/websocket.gameModeReconnect.test.ts` | ❌ W0 | ⬜ pending |
| 56-09-T1 | 56-09 | 3 | D-01..D-09 | N/A | `SimpleScreen`: no combat components (static scan); spectator sees no deck; host sees bar; discussion shows Discussion | component + static | `npm test -- client/src/components/game/simple/SimpleScreen.test.tsx` | ❌ W0 | ⬜ pending |
| 56-09-T2 | 56-09 | 3 | SC4, D-03, D-13 | T-56-29, T-56-30, T-56-31 | Simple lobby renders `SimpleScreen` (never BattleScreen or the Entering Battle splash); Simple end screens without Battle slots; switch toast; Battle routing unchanged | component | `npm test -- client/src/pages/ client/src/test/battleRenderScope.test.tsx` | ❌ W0 (GamePage.simple) / ✅ | ⬜ pending |
| 56-10-T1 | 56-10 | 4 | SIMPLE-01 (D-10/D-15) | T-56-32, T-56-33, T-56-34 | toggle only with `lobby_settings`; server-confirmed; pending/revert; keyboard | component | `npm test -- client/src/components/game/GameModeToggle.test.tsx` | ❌ W0 | ⬜ pending |
| 56-10-T2 | 56-10 | 4 | SIMPLE-01 (D-12/D-18/D-25) | N/A | badge + hint for all; toggle only for holders; `getStartButtonLabel` gives "Start Estimating! (N tickets)" for Simple and today's "Begin Battle! (N tickets)" for Battle | component + unit | `npm test -- client/src/components/game/GameModeBadge.test.tsx` | ❌ W0 | ⬜ pending |
| 56-10-T3 | 56-10 | 4 | SIMPLE-01 (D-17/D-25) | V4 (UX only) | dialog Game Mode section first, disabled + "Locked until the game ends" outside lobby (component test only: the dialog opens only from the lobby phase, so this state is unreachable in today's UI); Lobby start button uses `getStartButtonLabel`; no `isHost` | component + static | `npm test -- client/src/components/game/LobbySettingsDialog.test.tsx client/src/components/game/lobbyPermissions.static.test.ts` | ✅ extend | ⬜ pending |
| guards | all | 2-4 | guards | N/A | existing static guards stay green | static | `npm test -- client/src/components/game/endScreens/noEndScreensInBattle.test.ts client/src/components/game/canvasIndependence.test.ts client/src/test/battleRenderScope.test.tsx` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each new test file is created by the TDD task that owns it (RED before GREEN), so no separate Wave 0 plan is needed:

- [ ] `shared/gameMode.test.ts` (56-01-T1)
- [ ] `shared/socket-schemas.test.ts`: entry count 49 -> 50 (56-01-T1)
- [ ] `server/domains/SessionManager.gameMode.test.ts` (56-01-T2, extended in 56-04-T1)
- [ ] `server/domains/modes/modes.test.ts` (56-02-T1)
- [ ] `server/websocket.gameMode.test.ts` (56-04-T1)
- [ ] `server/websocket.combatGuard.test.ts` (56-04-T2)
- [ ] `client/src/components/game/simple/simpleParts.test.tsx` (56-06)
- [ ] `client/src/components/game/simple/SimpleReport.test.tsx` (56-07-T1)
- [ ] `client/src/lib/hooks/useLobbyTheme.test.ts` (56-07-T2)
- [ ] `server/test/estimationHarness.ts`: `gameMode?: GameMode` option (56-08-T1)
- [ ] `server/test/simpleModeFlow.test.ts` (56-08-T1)
- [ ] `server/websocket.gameModeReconnect.test.ts` (56-08-T2)
- [ ] `client/src/components/game/simple/SimpleScreen.test.tsx` (56-09-T1)
- [ ] `client/src/pages/GamePage.simple.test.tsx` (56-09-T2)
- [ ] `client/src/components/game/GameModeToggle.test.tsx`, `GameModeBadge.test.tsx` (56-10)

Framework install: none (Vitest present).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Badge, hint and toggle look right on desktop and phone | SIMPLE-01 | Visual layout | Browser-pane walkthrough Stop 1: host vs player view, 1280x800 and 390x844 |
| Switch toast and Ready cleared for every player | SIMPLE-01 | Multi-client UX | Walkthrough Stop 2: two tabs; host switches; other tab shows toast and loses Ready |
| Simple start button reads "Start Estimating! (N tickets)" | D-25 | Visual | Walkthrough Stop 3, before starting |
| Simple round shows no boss and keeps tavern music | SIMPLE-02 | Audio/visual | Walkthrough Stop 3: vote through 2 tickets |
| Reconnect mid-round keeps Simple | SC4 | Real socket drop | Walkthrough Stop 4: reload a player tab mid-vote |
| End screens and summary show estimation stats only, with a real Avg. vote speed | D-21, D-24 | Visual | Walkthrough Stop 5 |
| A Battle lobby still works unchanged ("Begin Battle!", Battle Report now shows a real vote speed) | regression, D-24 | Visual | Walkthrough Stop 6 |
| Lobby visual snapshots updated for the badge | SIMPLE-01 | Snapshot baselines | `e2e/visual/lobby.visual.spec.ts` update, then review diffs |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [ ] Feedback latency < 30s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
