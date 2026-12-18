---
phase: 56
slug: game-mode-flag-profile
status: draft
nyquist_compliant: false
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

Requirement-level map. The planner assigns task IDs and fills in the Task ID, Plan and Wave columns.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| TBD | TBD | TBD | SIMPLE-01 | V4 access control | `updateGameMode`: host ok, non-host rejected, outside `lobby` rejected (`game_mode_locked`), same-mode no-op, clears Ready, unlocks after return/abandon | unit | `npx vitest run server/domains/SessionManager.gameMode.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-01 | V5 input / DoS | handler emits `session:settings_updated {gameMode}` and a `player_ready_changed` per ready player; typed `game_error` on rejection; rate limited | unit | `npx vitest run server/websocket.gameMode.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-01 | V5 input | zod enum accepts battle/simple only; `create_lobby.initialSettings.gameMode`; registry count 50 | contract | `npx vitest run shared/socket-schemas.test.ts shared/clientEventSchemas.contract.test.ts` | ✅ extend | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-01 | N/A | client merges `gameMode`; own `currentPlayer.isReady` cleared | unit | `npx vitest run client/src/lib/socket/eventHandlers.test.ts` | ✅ extend | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-01 | V4 (UX only) | badge for all; toggle only with `lobby_settings`; dialog disabled + "Locked until the game ends" outside lobby | component/static | `npx vitest run client/src/components/game/LobbySettingsDialog.test.tsx client/src/components/game/GameModeBadge.test.tsx client/src/components/game/lobbyPermissions.static.test.ts` | ✅ / ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-01 | N/A | `LobbySettingsStorage` round-trips and defaults `gameMode` (localStorage + cookie) | unit | `npx vitest run client/src/lib/utils/lobbySettingsStorage.test.ts` | ✅ extend | ⬜ pending |
| TBD | TBD | TBD | SC4 | N/A | reconnect: `lobby_sync`, `reconnect_response.lobbySync.lobby`, `system:full_state` and late `join_lobby` all carry `gameMode:'simple'` | integration | `npx vitest run server/websocket.gameModeReconnect.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SC4 | N/A | Simple lobby after `lobby_sync` renders `SimpleScreen`, not `BattleScreen`/`BossDisplay` | component | `npx vitest run client/src/pages/GamePage.simple.test.tsx` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-02 | Tampering | multi-ticket Simple run to `victory`: no boss, no `CombatState`, no `combat:*`/`combo:*`/`boss_*` on the wire, `battle_started.boss` undefined | integration | `npx vitest run server/test/simpleModeFlow.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-02 | DoS | Battle → return_to_lobby → Simple cleans stale combat; only the estimation voting timeout remains | integration | `npx vitest run server/test/simpleModeFlow.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-02 | Tampering | `on()` guard drops every `COMBAT_ONLY_EVENTS` member in Simple, passes in Battle | unit | `npx vitest run server/websocket.combatGuard.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-02 | N/A | `EstimationManager` closes and auto-advances with no boss in Simple; Battle no-boss refusal tests unchanged | unit | `npx vitest run server/domains/EstimationManager.test.ts` | ✅ extend | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-02 (D-19/D-20) | N/A | no item award and no combo ultimate in Simple; `endBattleIfPartyDown` false for Simple | unit | `npx vitest run server/domains/ComboManager.test.ts server/domains/index.test.ts server/gameState.test.ts` | ✅ extend | ⬜ pending |
| TBD | TBD | TBD | SIMPLE-08 | N/A | XP sources only `vote`/`consensus` (progression and class mastery); session summary votes/consensus > 0, combat fields 0; lifetime `incrementUserStat('totalVotes')` | integration | `npx vitest run server/test/simpleModeFlow.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | D-21 | N/A | `SimpleReport` shows the estimation block only | component | `npx vitest run client/src/components/game/simple/SimpleReport.test.tsx` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | D-01..D-09 | N/A | `SimpleScreen`: no combat components; spectator sees no deck; host sees Force Reveal and End Session; no "Entering Battle" splash | component | `npx vitest run client/src/components/game/simple/SimpleScreen.test.tsx` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | guards | N/A | existing static guards stay green | static | `npx vitest run client/src/components/game/endScreens/noEndScreensInBattle.test.ts client/src/components/game/canvasIndependence.test.ts client/src/test/battleRenderScope.test.tsx` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `server/test/estimationHarness.ts`: add `gameMode?: GameMode` to `createEstimationHarness` options
- [ ] `server/domains/SessionManager.gameMode.test.ts`
- [ ] `server/websocket.gameMode.test.ts`
- [ ] `server/websocket.gameModeReconnect.test.ts`
- [ ] `server/websocket.combatGuard.test.ts`
- [ ] `server/test/simpleModeFlow.test.ts`
- [ ] `client/src/components/game/GameModeBadge.test.tsx`
- [ ] `client/src/pages/GamePage.simple.test.tsx`
- [ ] `client/src/components/game/simple/SimpleScreen.test.tsx`
- [ ] `client/src/components/game/simple/SimpleReport.test.tsx`
- [ ] `shared/socket-schemas.test.ts`: entry count 49 → 50

Framework install: none (Vitest present).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Badge, hint and toggle look right on desktop and phone | SIMPLE-01 | Visual layout | Browser-pane walkthrough Stop 1: host vs player view, 1280x800 and 390x844 |
| Switch toast and Ready cleared for every player | SIMPLE-01 | Multi-client UX | Walkthrough Stop 2: two tabs; host switches; other tab shows toast and loses Ready |
| Simple round shows no boss and keeps tavern music | SIMPLE-02 | Audio/visual | Walkthrough Stop 3: vote through 2 tickets |
| Reconnect mid-round keeps Simple | SC4 | Real socket drop | Walkthrough Stop 4: reload a player tab mid-vote |
| End screens and summary show estimation stats only | D-21 | Visual | Walkthrough Stop 5 |
| A Battle lobby still works unchanged | regression | Visual | Walkthrough Stop 6 |
| Lobby visual snapshots updated for the badge | SIMPLE-01 | Snapshot baselines | `e2e/visual/lobby.visual.spec.ts` update, then review diffs |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
