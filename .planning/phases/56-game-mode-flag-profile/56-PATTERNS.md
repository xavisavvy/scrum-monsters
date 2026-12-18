# Phase 56: Game Mode Flag & Profile - Pattern Map

**Mapped:** 2026-12-17
**Files analyzed:** 27 new/modified
**Analogs found:** 25 / 27 (2 partial, no exact analog for the segmented radio control)

Line numbers were verified against the tree on 2026-12-17. Source of the file list: CONTEXT.md, RESEARCH.md "Recommended Project Structure", UI-SPEC.md surfaces 1-5.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `shared/gameMode.ts` (new) | utility/contract | transform | `shared/permissions.ts` (const lists + helper) | role-match |
| `shared/gameEvents.ts` (mod) | contract | request-response/event | itself, `update_estimation_settings` L382, `session:settings_updated` L487 | exact |
| `shared/socket-schemas.ts` (mod) | contract | request-response | `UpdateEstimationSettingsPayloadSchema` L493, registry L750, `initialSettings` L225 | exact |
| `shared/socket-schemas.test.ts` (mod) | test | n/a | itself L5-9 (count 49 -> 50) | exact |
| `server/domains/modes/{index,battleProfile,simpleProfile}.ts` (new) | service/strategy | event-driven | the `battle:` deps block in `server/domains/index.ts` L175-199 (move verbatim) | exact (source of code) |
| `server/domains/index.ts` (mod) | config/wiring | event-driven | itself L168-200, L358-367 | exact |
| `server/domains/SessionManager.ts` (mod) | service | CRUD | `updateEstimationSettings` L941-950, `CreateLobbyOptions` L64-69 | exact |
| `server/domains/EstimationManager.ts` (mod) | service | event-driven | itself (`closeTicket` L262, `evaluateDiscussion` L469) | exact |
| `server/domains/ComboManager.ts` (mod) | service | event-driven | itself `handleFullConsensus` ~L231 | exact |
| `server/gameState.ts` (mod) | service | event-driven | itself `endBattleIfPartyDown` L107 | exact |
| `server/websocket.ts` (mod) | controller | request-response | `update_estimation_settings` L1212, `on()` L312-366, `WS_RATE_LIMITS` L62 | exact |
| `server/websocket.handlers.ts` (mod) | controller | request-response | `handleFinalizeEstimate` L389-420 | exact |
| `server/test/estimationHarness.ts` (mod) | test util | n/a | itself | exact |
| Server tests (`SessionManager.gameMode`, `websocket.gameMode`, `websocket.gameModeReconnect`, `websocket.combatGuard`, `server/test/simpleModeFlow`) (new) | test | request-response | `SessionManager.coHosts.test.ts`, `server/websocket.sameNameJoin.test.ts`, `server/test/estimationHarness.test.ts`, `server/test/makeMockSocket.ts` | role-match |
| `client/src/lib/utils/lobbySettingsStorage.ts` (mod) | utility | file-I/O (localStorage) | itself L1-60 | exact |
| `client/src/lib/socket/eventHandlers.ts` (mod) | service | event-driven | itself L224-243 | exact |
| `client/src/components/game/GameModeBadge.tsx` (new) | component | request-response | `LobbyReadyButton.tsx` (small host/lobby control), `RoleBadge.tsx` (badge) | role-match |
| Segmented radio toggle (inside `GameModeBadge.tsx` or sibling) | component | request-response | none (see No Analog) | none |
| `client/src/components/game/LobbySettingsDialog.tsx` (mod) | component | request-response | itself L195-208 (`disabled={!canEdit \|\| gamePhase !== 'lobby'}`) | exact |
| `client/src/components/game/Lobby.tsx` (mod) | component | request-response | itself (`<h1>` ~L1052, music L281-290) | exact |
| `client/src/components/game/simple/SimpleScreen.tsx` (new) | component | request-response | `endScreens/VictoryScreen.tsx` (screen + `useCanPerform` + `useViewport` + `AbandonQuestModal`), `BattleScreen.tsx` (what NOT to copy) | role-match |
| `client/src/components/game/simple/SimpleReport.tsx` (new) | component | transform | `SessionStatsCard.tsx` | role-match |
| `client/src/components/game/simple/useLobbyTheme.ts` (new) | hook | event-driven | `Lobby.tsx` L281-290 (extract) | exact (source of code) |
| `client/src/pages/GamePage.tsx` (mod) | component/router | request-response | itself L405-477 | exact |
| Client tests (`GameModeBadge`, `GamePage.simple`, `SimpleScreen`, `SimpleReport`) (new) | test | n/a | `client/src/test/battleRenderScope.test.tsx`, `LobbySettingsDialog.test.tsx`, `Discussion.test.tsx` | role-match |
| `e2e/visual/lobby.visual.spec.ts` snapshots (mod) | test | n/a | itself | exact |

## Pattern Assignments

### `server/domains/SessionManager.ts` -> `updateGameMode` (service, CRUD)

**Analog:** `updateEstimationSettings`, same file L941-950.

```typescript
updateEstimationSettings(playerId: string, estimationSettings: EstimationSettings): Lobby {
  const lobby = this.getPlayerLobby(playerId);
  if (!lobby) throw new PlayerNotFoundError(playerId);
  if (!canPerform(lobby, playerId, 'lobby_settings')) throw new PlayerNotHostError(playerId);
  lobby.estimationSettings = estimationSettings;
  return lobby;
}
```

Copy this shape, add: `if (lobby.gamePhase !== 'lobby') throw new SessionError('GAME_MODE_LOCKED', ...)` (`SessionError` is already imported at L30), same-mode no-op, clear `isReady`, and return `{ lobby, changed, clearedReadyIds }` (RESEARCH "Code Examples"). `CreateLobbyOptions` (L64-69) gets `gameMode?: GameMode`; `createLobby` sets `gameMode: options?.gameMode ?? 'battle'`. This is the only production `Lobby` literal.

---

### `server/websocket.handlers.ts` -> `handleUpdateGameMode` (controller, request-response)

**Analog:** `handleFinalizeEstimate`, L389-420.

**Pattern:** identity from `socket.data` only, `deps` object of `Pick<>`s, try/catch with `emitGameError`:
```typescript
export function handleFinalizeEstimate(
  socket: AppSocket,
  data: FinalizeEstimatePayload,
  deps: { estimationManager: Pick<EstimationManager, 'hostFinalize'> },
): void {
  const playerId = socket.data.playerId;
  const lobbyId = socket.data.lobbyId;
  if (!playerId || !lobbyId) {
    emitGameError(socket, 'Not in a lobby', { event: 'finalize_estimate', reason: 'not_in_lobby' });
    return;
  }
  try { ... } catch (err) {
    socketLogger.error({ err, lobbyId, playerId }, 'finalize_estimate failed');
    emitGameError(socket, "Couldn't ...", { event: 'finalize_estimate', reason: 'internal' });
  }
}
```
Emit side copies the `update_estimation_settings` registration (see websocket.ts below): `emitFineGrained(lobby.id, 'session:settings_updated', { gameMode })`, then one `session:player_ready_changed {playerId, isReady:false}` per cleared id. Call `combatManager.cleanupLobby(lobby.id)` when switching to simple. The rejection uses the object form `emitGameError(socket, { message, code: 'game_mode_locked' }, { event: 'update_game_mode', reason: 'rejected' })` (`game_error` has optional `code`, `shared/gameEvents.ts` L440). Add the switcher's name to the settings payload only if the planner wants "{Name} switched..." toast copy (UI-SPEC Surface 3 requires the name; RESEARCH payload sketch omits it, so extend the `session:settings_updated` type with an optional `changedBy?: string` or look the name up client-side from `lobby.players`).

---

### `server/websocket.ts` (controller, request-response)

**Analog:** `update_estimation_settings` registration L1212-1225 plus `on()` wrapper L312-366 plus rate limits L62.

```typescript
on('update_estimation_settings', ({ estimationSettings }) => {
  const playerId = socket.data.playerId;
  if (!playerId) return;
  try {
    const lobby = sessionManager.updateEstimationSettings(playerId, estimationSettings);
    emitFineGrained(lobby.id, 'session:settings_updated', { estimationSettings: lobby.estimationSettings });
    gameLogger.info({ playerId, lobbyId: lobby.id }, 'Estimation settings updated');
  } catch (err) {
    emitGameError(socket, (err as Error).message, { event: 'update_estimation_settings', reason: 'rejected' });
  }
});
```
Rate-limit entry beside L62: `update_estimation_settings: { capacity: 20, refillPerSec: 2 }`; add `update_game_mode: { capacity: 10, refillPerSec: 1 }`.

**COMBAT_ONLY_EVENTS guard**: insert in the `on()` wrapper after the `validatePayload` success block and the `recordLobbyActivity` stamp (before the `try { handler(...) }` at ~L345):
```typescript
if (socket.data.lobbyId) {
  sessionManager.recordLobbyActivity(socket.data.lobbyId);
}
// <-- insert: if (COMBAT_ONLY_EVENTS.has(event as ...) && isSimpleMode(sessionManager.getLobby(socket.data.lobbyId))) { socketLogger.debug(...); return; }
try { handler(result.data as ...); } catch (err) { if (err instanceof CombatError) {...} }
```

---

### `shared/socket-schemas.ts` + `shared/gameEvents.ts` (contract)

**Analog:** `UpdateEstimationSettingsPayloadSchema` (socket-schemas L493-495), registry entry L750 (`satisfies Record<keyof ClientToServerEvents, z.ZodTypeAny>` means tsc fails until the new event is added), `initialSettings` z.object L225-235 (plain object, strips unknown keys: add `gameMode: GameModeSchema.optional()`).

```typescript
export const UpdateEstimationSettingsPayloadSchema = z.object({ estimationSettings: EstimationSettingsSchema });
// registry:
update_estimation_settings: UpdateEstimationSettingsPayloadSchema,
```
`gameEvents.ts`: add `update_game_mode: (data: { gameMode: GameMode }) => void;` next to L382; extend L487 payload with `gameMode?: GameMode`; add required `Lobby.gameMode`; `battle_started` `boss?: Boss`; `create_lobby.initialSettings.gameMode`. Update `shared/socket-schemas.test.ts` L5-9 count 49 -> 50 (title says 46, stale).

---

### `server/domains/modes/*` + `server/domains/index.ts` (strategy on existing seam)

**Analog / code to move verbatim:** `server/domains/index.ts` L175-199.

```typescript
battle: {
  onRoundBegin: (lobby, ticketIndex) => {
    lobby.battleModifier = 0;
    lobby.battleStartTime = Date.now();
    if (ticketIndex === 0 || !lobby.boss) {
      lobby.boss = createBossFromTickets(lobby.tickets.slice(ticketIndex), countActiveParticipants(lobby));
    }
    initializeCombatForTicket(lobby, ticketIndex, combatManager);
  },
  onTicketClosed: (lobby, { hasNext }) => {
    if (lobby.boss) { lobby.boss.currentHealth = 0; lobby.boss.defeated = true; }
    if (hasNext) {
      lobby.boss = createBossFromTickets(lobby.tickets.slice(lobby.completedTickets.length), countActiveParticipants(lobby));
    }
  },
},
```
`battleProfile.ts` = these bodies. `simpleProfile.ts` = `combatManager.cleanupLobby(lobby.id); lobby.boss = undefined;` / no-op. `index.ts` `battle:` block becomes delegation via one `getModeProfile(lobby)` helper (`?? 'battle'` lives there). Keep `createBossFromTickets` out of `gameState.ts` (`npm run lint:estimation`).

**Item-drop skip (D-19)**, `domains/index.ts` L358-367, add one line after `if (!lobby) return;`:
```typescript
const onDiscussionEndedItems = (payload: { lobbyId: string }) => {
  const lobby = ctx.sessionManager.getLobby(payload.lobbyId);
  if (!lobby) return;
  // + if (isSimpleMode(lobby)) return;   (read the lobby, not the phase)
  for (const player of lobby.players) { ... ctx.itemManager.awardItem(...) }
};
```
Combo deps: `ComboManagerDeps` gains `hasCombat: (lobbyId) => boolean` wired at the ComboManager construction (~L218) as `!!combatManager.getCombatState(id)`.

---

### `server/domains/ComboManager.ts` (D-20)

**Analog:** itself, `handleFullConsensus` (~L231-268). Insert at top, before the `consensusUsed` guard:
```typescript
const { lobbyId, ticketId } = payload;
// + if (!this.deps.hasCombat(lobbyId)) return;
const guardKey = `${lobbyId}:${ticketId}`;
if (this.consensusUsed.has(guardKey)) return;
```
`ComboManager.test.ts` deps factory needs `hasCombat` (default true).

### `server/domains/EstimationManager.ts` (boss-optional guards)

**Analog:** itself. Seam type at L59-77. Guards: `closeTicket` (~L262) and `evaluateDiscussion` (~L469): change `!lobby.boss` to `(!lobby.boss && !isSimpleMode(lobby))`. Keep tests at `EstimationManager.test.ts` L932-939 and L1426-1431 green (fakes have no `gameMode`). Add the comment that `'battle'` means "round in progress" in Simple.

### `server/gameState.ts` `endBattleIfPartyDown` (~L107)
One line at the top: `if (isSimpleMode(lobby)) return false;`.

---

### `client/src/lib/socket/eventHandlers.ts` (event-driven)

**Analog:** L224-243.
```typescript
registerSyncedLobbyHandler(socket, 'session:settings_updated', (data, lobby) => ({
  ...lobby,
  ...(data.timerSettings && { timerSettings: data.timerSettings as TimerSettings }),
  ...(data.jiraSettings && { jiraSettings: data.jiraSettings as JiraSettings }),
  ...(data.estimationSettings && { estimationSettings: data.estimationSettings as EstimationSettings }),
}));
```
Add `...(data.gameMode && { gameMode: data.gameMode })`. For Pitfall 6, `session:player_ready_changed` (L224-229) maps only `lobby.players`; extend it so when `data.playerId === currentPlayer.id` it also updates `currentPlayer` (via `useGameState.getState().setPlayer`, which means switching to `registerSyncedHandler` like `session:game_reset` L236-243). No `toast` import here: toast goes in `GamePage` as a plain `socket.on` (fixed id `'game-mode-switched'`, handler reference removed in cleanup).

### `client/src/lib/utils/lobbySettingsStorage.ts`
**Analog:** itself. `LobbySettingsPresets` (L3-7) gets `gameMode?: GameMode`; `validateSettings` rebuilds field by field and drops unknown keys, so add `gameMode` there and in `saveToCookies`/`loadFromCookies`/`clearCookies`; `getDefaultSettings` -> `'battle'`. `LobbyCreation.tsx` L50-55 and `RoomJoin.tsx` L82-89 pass `loadSettings()` into `initialSettings` unchanged.

### `client/src/components/game/LobbySettingsDialog.tsx`
**Analog:** L205 (same file):
```tsx
disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}
```
`canEdit` comes from `useCanPerform('lobby_settings')`. Add the "Game Mode" section first, reusing the shared segmented control; reason line "🔒 Locked until the game ends" via `aria-describedby`. Never use `isHost` (`lobbyPermissions.static.test.ts`).

### `client/src/components/game/Lobby.tsx`
Badge, hint, host toggle under the lobby-name `<h1>` (~L1052); permission via `useCanPerform('lobby_settings')` (~L693). Extract the music effect (L281-290, `/sounds/lobby-theme.mp3`, `playLobbyMusic()` only while `gamePhase === 'lobby'`, `stopLobbyMusic()` on cleanup) into `useLobbyTheme(active)`. Tavern CSS layers for the backdrop: ~L1380-1420 (`/textures/tavern/{center,repeat}.png`, `imageRendering: pixelated`). Do NOT import `TavernScene` in `SimpleScreen` (`canvasIndependence.test.ts`).

### `client/src/pages/GamePage.tsx`
**Analog:** L405-477 (`renderGamePhase`). End screens already routed via `renderEndScreen(<X art=... />, phase)`:
```tsx
if (phase === 'victory') {
  return renderEndScreen(
    <VictoryScreen art={<BattleVictoryArt />} subhead={<BattleVictorySubhead />} report={<BattleReport title="Battle Report" />} />, phase);
}
```
For Simple: same calls with no Battle slot props, plus `report={<SimpleReport />}` and an `End Session` abandon label prop (new optional prop on the shared screens, default unchanged). Simple branch goes at L446, BEFORE `if (isBattleUnmounting)`:
```tsx
if (['battle', 'scoring', 'reveal', 'discussion'].includes(phase)) {
  // + if (isSimple) return (<Suspense fallback={<GameLoadingFallback />}><ErrorBoundary resetKey={phase} fallback={...}><SimpleScreen key={`simple-${phase}-${currentTicketId || 'none'}`} /></ErrorBoundary></Suspense>);
  if (isBattleUnmounting) { ... }
```
`isSimple = useGameState(s => s.currentLobby?.gameMode === 'simple')` (primitive selector; `battleRenderScope.test.tsx`). `onBattleStarted` only calls `setBoss` when `boss` defined. `SimpleScreen` is `lazy()` like the other screens.

### `client/src/components/game/simple/SimpleScreen.tsx` (component)
**Analog:** `endScreens/VictoryScreen.tsx` L1-40 for imports and hook usage:
```tsx
import { RetroCard } from '@/components/ui/retro-card';
import { RetroButton } from '@/components/ui/retro-button';
import { useGameState } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useViewport } from '@/lib/hooks/useViewport';
const canEndGame = useCanPerform('end_game');
const { emit } = useWebSocket();
const reduced = useReducedMotion() ?? false;
```
Compose existing `ScoreSubmission` (Force Reveal L246, host, `gamePhase === 'battle'`), `Discussion` (Advance Now L139, Finalize L168), `TimerDisplay`, `MusicControls`, `AbandonQuestModal` -> `emit('abandon_quest')`. Constraints from tests: file lives in `components/game/simple/` (not `endScreens/`); must not use `battle-mode-no-scroll`, `RotateDeviceOverlay`, or import `@react-three/*`/`TavernScene`; do not touch `BattleScreen.tsx`. Host bar chrome per 55-UI-SPEC (copy from `VictoryScreen`'s bar).

### `client/src/components/game/simple/SimpleReport.tsx`
**Analog:** `client/src/components/game/SessionStatsCard.tsx` (add or mirror a `showCombat` prop; RESEARCH recommends `SessionStatsCard` with `showCombat` default true instead of a second layout, but UI-SPEC Surface 5 specifies three tiles, so a thin `SimpleReport` wrapper is acceptable). Read the file for its summary-lookup code before writing. Voting speed renders `--` when `averageVotingSpeedMs` is 0.

### Tests
- Server integration: `server/test/estimationHarness.ts` (add `gameMode?: GameMode` option before `handleStartBattle`), `server/test/makeMockSocket.ts`; reconnect test model `server/websocket.sameNameJoin.test.ts`; permission test model `SessionManager.coHosts.test.ts`.
- Client: `client/src/test/battleRenderScope.test.tsx` (GamePage mount), `LobbySettingsDialog.test.tsx` (extend), `eventHandlers.test.ts` (extend).
- Guards that must stay green: `endScreens/noEndScreensInBattle.test.ts`, `canvasIndependence.test.ts`, `lobbyPermissions.static.test.ts`, `battleRenderScope.test.tsx`, `npm run lint:estimation`, `npm run lint:names`.

## Shared Patterns

### Permission gate (host AND co-host, D-23)
**Server:** `canPerform(lobby, playerId, 'lobby_settings')` (SessionManager L947). **Client:** `useCanPerform('lobby_settings')`. Never `isHost`, never a new `HOST_ONLY_ACTIONS` entry (`shared/permissions.test.ts` pins it).

### Rejection reporting
`emitGameError(socket, message | {message, code}, { event, reason: 'rejected' })`. Identity from `socket.data.playerId`, never the payload.

### Fine-grained sync, no full-state broadcast
`emitFineGrained(lobbyId, 'session:*', payload)` server side; `registerSyncedLobbyHandler`/`registerSyncedHandler` client side (seq guard + replay).

### Event contract
New client event = zod schema + registry entry + `WS_RATE_LIMITS` + `on()` registration (all four sites above).

### Single `isSimpleMode(lobby)` helper
`shared/gameMode.ts`, treats `undefined` as Battle so legacy fakes behave as Battle. No scattered `?? 'battle'`, never derive mode from `lobby.boss`.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| Segmented `role="radiogroup"` Battle \| Simple toggle | component | request-response | No radiogroup/segmented control in `components/game` or `components/ui` was located. Build from `RetroButton` styling plus UI-SPEC Surface 1 a11y rules (arrow keys, `aria-checked`, `aria-busy`, 3s revert). Check `client/src/components/ui/` before writing. |
| `GameModeProfile` registry typing | strategy | event-driven | No existing `Record<Mode, Profile>` registry; follow RESEARCH Pattern 1 (code to move exists, structure is new). |

## Metadata

**Analog search scope:** `server/`, `server/domains/`, `server/test/`, `shared/`, `client/src/components/game/`, `client/src/lib/{socket,utils}/`, `client/src/pages/`
**Files scanned:** about 25 read or grepped in part
**Pattern extraction date:** 2026-12-17
**Not re-read (trust RESEARCH.md line refs, verify at plan time):** `Lobby.tsx` ~L281-290/L693/L1052/L1380-1420, `ScoreSubmission.tsx` L246, `Discussion.tsx` L139/L168, `SessionStatsCard.tsx`, `EstimationManager.ts` L262/L469.
