# Phase 53: Estimation Extraction & Per-Ticket Timeout - Pattern Map

**Mapped:** 2026-12-12
**Files analyzed:** 13 (new/modified, mapped from CONTEXT.md and the RESEARCH.md plan breakdown)
**Analogs found:** 12 / 13 (one no-analog: `bossFactory.ts`, source is code to move, not copy)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `server/domains/EstimationManager.ts` (new) | domain manager | event-driven + timers, per-lobby Maps | `server/domains/ComboManager.ts` (+ `StatsTracker.ts` for `cleanupLobby`) | role-match |
| `server/domains/EstimationManager.test.ts` (new) | test | fake deps + fake timers | `server/domains/ComboManager.test.ts` | exact |
| `server/estimation.characterization.test.ts` (new) | test | integration through `gameState` + real `eventBus` | `server/gameState.consensusRewards.test.ts` | exact |
| `server/websocket.handlers.ts` (modified: extract `start_battle`, `proceed_next_level`, `force_reveal`; switch `handleFinalizeEstimate` deps) | handler | request-response | `handleFinalizeEstimate` (same file, L363-401) | exact |
| `server/websocket.handlers.test.ts` / `gameState.discussionFinalize.test.ts` (modified) | test | request-response | `gameState.discussionFinalize.test.ts` | exact |
| `server/domains/index.ts` (modified: construct manager, `wireDomains` cleanup) | config / wiring | event-driven | same file, `wireDomains` items 2/4/5 | exact |
| `server/domains/CombatManager.ts` (modified: `stopAttackLoops`) | domain manager | timers | `handleBattleComplete` L716-737 + `cleanupLobby` L1943 | exact |
| `shared/socket-schemas.ts` (modified: D-12 clamp) | schema | validation | `TimerSettingsSchema` L104, `ScoreValueSchema` L83 | exact |
| `server/bossFactory.ts` (new) | utility | transform | none (move of `initializeCombatForCurrentTicket` and boss pre-creation out of `gameState.ts`) | no analog |
| `client/src/components/game/TimerDisplay.test.tsx` (new) | test | component render + fake timers | `client/src/components/game/DownedOverlay.test.tsx` (+ `Discussion.test.tsx` for store seeding) | exact |
| `client/src/components/game/TimerDisplay.tsx` (modified: gating, `timer_updated`) | component | render from store | itself | exact |
| grep-gate script (new, e.g. `scripts/ci/check-dead-estimation-paths.mjs`) | utility / CI | batch | `scripts/ci/check-app-name.mjs` (`npm run lint:names`) | exact |
| `server/gameState.ts` (modified: deletions) | service | deletion only | n/a | n/a |

## Pattern Assignments

### `server/domains/EstimationManager.ts` (domain manager, event-driven + per-lobby timers)

**Analog:** `server/domains/ComboManager.ts` (deps interface, per-lobby Maps, bus subscription in constructor). Teardown: `server/domains/StatsTracker.ts` L79, L288.

**Header, imports, deps interface** (ComboManager L15-39):
```typescript
import { ScopedEventBus } from '../events';
import { AvatarClass } from '../../shared/gameEvents';
import { AbilityUsedPayload, EstimationFullConsensusReachedPayload } from '../events/eventTypes';

export interface ComboManagerDeps {
  eventBus: ScopedEventBus;
  combatManager: {
    applyComboMultiplier: (lobbyId: string, comboId: string, damage: number) => void;
  };
  getPlayerClass: (lobbyId: string, playerId: string) => AvatarClass | null;
  getVotingStartTime: (lobbyId: string) => number | null;
}
```
New manager deps follow this shape: `eventBus`, narrow function-typed callbacks/`Pick`-style objects for `sessionManager.getLobby`, `isPlayerDisconnected`, and a `combatManager` seam (`stopAttackLoops`, boss mutation hook). Export `EstimationManagerDeps` and re-export types at the bottom of `index.ts` (L628-635 pattern).

**Class body / constructor** (ComboManager L60-82):
```typescript
export class ComboManager {
  private recentAbilities = new Map<string, AbilityTimestamp[]>();
  private consensusUsed = new Set<string>();
  private readonly eventBus: ScopedEventBus;
  private readonly deps: ComboManagerDeps;

  constructor(deps: ComboManagerDeps) {
    this.deps = deps;
    this.eventBus = deps.eventBus;
    this.eventBus.on('ability:used', this.handleAbilityUsed.bind(this));
    this.eventBus.on('estimation:full_consensus_reached', this.handleFullConsensus.bind(this));
  }
```
Per-lobby state goes in `Map<lobbyId, ...>` fields (rounds/token, `votingTimeouts`, `consensusCountdownIntervals`). Listeners for `player_left` / `team_changed` / `player_disconnected` (D-18) subscribe the same way.

**cleanupLobby** (StatsTracker L285-291; subscribed L79 AND, for managers that need dispose-safe wiring, by a named const in `wireDomains`):
```typescript
cleanupLobby(lobbyId: string): void {
  this.sessionStats.delete(lobbyId);
  this.lobbyVoters.delete(lobbyId);
}
```
For EstimationManager `cleanupLobby` must also `clearTimeout`/`clearInterval` every handle, mirroring CombatManager.cleanupLobby (L1943-1993: clear handle, set undefined, delete map entry).

**Timer logic to move (source, `server/gameState.ts` L1217-1240)**: the clear-existing-then-arm pattern is the base of `beginRound`:
```typescript
startVotingPhase(lobbyId: string): void {
  const lobby = this.lobbies.get(lobbyId);
  if (!lobby) return;
  lobby.votingStartedAt = Date.now();
  const existingTimeout = this.votingTimeouts.get(lobbyId);
  if (existingTimeout) clearTimeout(existingTimeout);
  const votingTimeoutMs = 3 * 60 * 1000;
  const timeout = setTimeout(() => { this.handleVotingTimeout(lobbyId); }, votingTimeoutMs);
  this.votingTimeouts.set(lobbyId, timeout);
}
```
Add per D-07/D-14: round/ticket token captured in the callback and compared before acting; no-vote branch (`gameState.ts` L1277-1300 `handleVotingTimeout`) re-arms instead of "keeping in battle phase"; duration from `lobby.timerSettings` clamped to {1,2,3,5,10,15} (default 3); set `lobby.currentTimer = { startedAt, durationMs, isActive }`.

**Reveal cascade to preserve (gameState.ts L1249-1275)**: per-team `estimation:votes_revealed` via `getClientEventEmitter().emitFineGrained(...)` for developers then qa (only if team non-empty), then ONE `eventBus.emit('session:phase_changed', { lobbyId, oldPhase: 'battle', newPhase: 'discussion' })`. Keep order.

**Error-isolation pattern (CONTEXT code_context)**: listeners run synchronously; wrap `eventBus.emit('estimation:vote_cast' ...)` in try/catch as `submitScore` does, so a throwing reward listener never stops the round.

**Payload contract (D-06)**: `estimation:full_consensus_reached` payload stays `{ lobbyId, ticketId, voterIds, votingStartedAt }` (see test below), emitted exactly once.

---

### `server/domains/EstimationManager.test.ts` (test)

**Analog:** `server/domains/ComboManager.test.ts` (L1-68)

**Setup pattern**:
```typescript
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ScopedEventBus } from '../events/ScopedEventBus';

beforeEach(() => {
  vi.useFakeTimers();
  eventBus = new ScopedEventBus();
  emittedEvents = new Map();
  const originalEmit = eventBus.emit.bind(eventBus);
  vi.spyOn(eventBus, 'emit').mockImplementation((event: any, payload: any) => {
    if (!emittedEvents.has(event)) emittedEvents.set(event, []);
    emittedEvents.get(event)!.push(payload);
    return originalEmit(event, payload);
  });
  const deps: ComboManagerDeps = { eventBus, combatManager: mockCombatManager, /* vi.fn() callbacks */ };
  comboManager = new ComboManager(deps);
});
afterEach(() => { vi.useRealTimers(); });
```
Advance with `vi.advanceTimersByTime(...)`. Build a fake lobby object and a `getLobby: vi.fn(() => lobby)` dep. Use this for: timer re-arm (D-14), stale-token no-op on ticket 2, clamp fallback to 3, `cleanupLobby` clears handles.

---

### `server/estimation.characterization.test.ts` (test, integration)

**Analog:** `server/gameState.consensusRewards.test.ts` (L14-70, L124-139). Second source for the timeout flow: `server/gameState.discussionFinalize.test.ts` (L19-108).

**Imports and lobby reach-in**:
```typescript
import { describe, it, expect, afterEach } from 'vitest';
import { gameState } from './gameState';
import { eventBus } from './domains/index.js';
import type { Lobby } from '@shared/gameEvents';

const gs = gameState as unknown as { lobbies: Map<string, Lobby> };
```
Fabricate lobbies as plain objects cast `as unknown as Lobby` (L36-49), random ids (`CR${Math.random()...}`), register with `gs.lobbies.set`, delete in `afterEach`.

**Listener capture with guaranteed removal**:
```typescript
const listener = (p: unknown) => { if ((p as { lobbyId: string }).lobbyId === lobby.id) payloads.push(p); };
eventBus.on('estimation:full_consensus_reached', listener);
try { gameState.revealScores(lobby.id); } finally { eventBus.off('estimation:full_consensus_reached', listener); }
```
Exact payload assertion for the INT-1 pin (L76-83): `{ lobbyId, ticketId: 't1', voterIds: ['cr-dev1','cr-dev2','cr-qa'], votingStartedAt: 1_000 }`. Reward-observation pin: listen on `progression:xp_awarded` with `source === 'consensus'` (L129-138).

**Timeout flow needs these mocks** (discussionFinalize L26-33, 84):
```typescript
vi.mock('./domains/index.js', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return { ...actual, getClientEventEmitter: vi.fn(() => ({ emitFineGrained: vi.fn() })) };
});
gs.io = {}; // emitRevealCascade no-ops without IO
```
Cleanup (L98-108) clears `votingTimeouts` / `consensusCountdownIntervals` and sets `gs.io = undefined`. NOTE: these private-field reach-ins (`gs.votingTimeouts`, `handleVotingTimeout`) disappear when the manager lands (plan 53-02); the characterization file should be written so it drives public behavior (fake timers + `start_battle` path) where possible, and the RESEARCH list of reach-in tests to rewrite (`gameState.test.ts`, `voteCast`, `metrics.recording`, `discussionFinalize`) is the update list. `it.fails` for the known-broken cases (ticket-2 timeout, stale timer) per RESEARCH plan 53-01.

---

### `server/websocket.handlers.ts` (handler extraction, request-response)

**Analog:** `handleFinalizeEstimate` (L363-401) and the extraction header (L1-10, L27-43).

**Conventions to copy**:
- Imports use `.js` suffix: `from './logger.js'`, `from './domains/index.js'`, `type` imports for managers (`import type { CombatManager } from './domains/CombatManager.js';`).
- `AppSocket` type (L27-32) with `socket.data.{playerId,lobbyId}`.
- Narrow deps via `Pick` so tests inject a stub: `deps: { gameState: Pick<GameStateManager, 'hostFinalizeEstimate'> }` -> change to `{ estimationManager: Pick<EstimationManager, 'hostFinalize'> }`.
- Guard + typed rejection table + try/catch:
```typescript
const FINALIZE_REJECTIONS = {
  not_in_discussion: 'The estimate can only be finalized during team discussion.',
  not_host: 'Only the host can finalize the estimate.',
  ...
} as const;

export function handleFinalizeEstimate(socket: AppSocket, data: { estimate: number }, deps: {...}): void {
  const playerId = socket.data.playerId;
  const lobbyId = socket.data.lobbyId;
  if (!playerId || !lobbyId) { socket.emit('game_error', { message: 'Not in a lobby' }); return; }
  try {
    const result = deps.gameState.hostFinalizeEstimate(lobbyId, playerId, data.estimate);
    if (!result.ok) { socket.emit('game_error', { message: FINALIZE_REJECTIONS[result.reason] }); return; }
    socketLogger.info({ lobbyId, estimate: data.estimate }, 'Host finalized estimate');
  } catch (err) {
    socketLogger.error({ err, lobbyId, playerId }, 'finalize_estimate failed');
    socket.emit('game_error', { message: "Couldn't finalize the estimate. Please try again." });
  }
}
```
**Source of the inline handler to extract** (`server/websocket.ts` L827-850): `start_battle` resolves lobby via `sessionManager.getPlayerLobby(playerId)` (NOT gameState), host check `player?.isHost`, else `socket.emit('game_error', { message: 'Only the host can start the battle' })`. Extracted versions take `(socket, data, deps)` and are called from `on('start_battle', ...)` unchanged ("byte-identical" rule in the file header).
**Test harness**: `makeMockSocket` from `./test/makeMockSocket` returns `{ socket, emitted }`; set `socket.data.playerId/lobbyId`, call handler, assert `emitted` (see discussionFinalize L90-96). Note: deliberate no-try/catch on `handleReviveStart` (L353-362) because CombatError propagates to the `on()` gateway; new handlers calling combat code should decide per that comment.

---

### `server/domains/index.ts` (wiring)

**Analog:** same file.

**Manager construction** (L59-209): instances are created at module scope with `{ eventBus, ...callbacks }`, using `sessionManager.getLobby(lobbyId)` lookups inside lambdas (e.g. `getVotingStartTime` L186-187, `getVoters` L64-70). Construct `estimationManager` after `combatManager`/`sessionManager`; do not construct before the managers it calls through lambdas.

**wireDomains additions** (context interface L401-409, named-const listener pattern L424-428, dispose L591-603):
```typescript
export interface WireDomainsContext { eventBus: ScopedEventBus; abilityManager: AbilityManager; ...; sessionManager: SessionManager; }

const onLobbyDestroyedAbility = (payload: { lobbyId: string }) => {
  ctx.abilityManager.cleanupLobby(payload.lobbyId);
};
bus.on('session:lobby_destroyed', onLobbyDestroyedAbility);
// ... dispose(): bus.off('session:lobby_destroyed', onLobbyDestroyedAbility);
```
Add `estimationManager` to `WireDomainsContext`, a named `onLobbyDestroyedEstimation` const, and the matching `bus.off` in `dispose()` (D-03). Update the production call at L610 and the `export { ... }` at L613, plus `index.test.ts` (it builds the context). Also add an "on leaving battle: clear voting timer" listener here (RESEARCH plan 53-02), e.g. on `session:phase_changed`.
The combat-side seam (`getVoters`, `getVotingStartTime`, L64-70, L186) stay payload/lobby-based (D-06).

---

### `server/domains/CombatManager.ts` (`stopAttackLoops` seam)

**Analog:** `handleBattleComplete` (L716-737) and `cleanupLobby` (L1943-1993). The seam location: add `stopAttackLoops(lobbyId)` as a public method beside `handleBattleComplete`, reusing its timer-clearing block verbatim:
```typescript
if (combatState.boss?.attackTimerHandle) {
  clearTimeout(combatState.boss.attackTimerHandle);
  combatState.boss.attackTimerHandle = undefined;
}
if (combatState.modifierIntervalHandle) {
  clearTimeout(combatState.modifierIntervalHandle);
  combatState.modifierIntervalHandle = undefined;
}
if (combatState.minionAttackIntervalHandle) {
  clearTimeout(combatState.minionAttackIntervalHandle);
  combatState.minionAttackIntervalHandle = undefined;
}
```
Refactor `handleBattleComplete` to call it (then emit `combat:battle_complete`). It must NOT clear `countdownIntervalHandle` (L1960, the consensus countdown) or `downTimerHandle`/revival sessions that D-21/phase 61 rely on; `cleanupLobby` is the full-teardown superset and is the wrong thing to call. Add the `loopsStopped` guard noted in RESEARCH so `startBossAttackLoop` (L742) cannot rearm after stop. Tests: `CombatManager.test.ts` style (L1-30: `new ScopedEventBus()`, `vi.fn` callbacks, `new CombatManager({...})`).

---

### `shared/socket-schemas.ts` (D-12 clamp)

**Analog:** same file, L104-107 and L83.
```typescript
export const TimerSettingsSchema = z.object({
  enabled: z.boolean(),
  durationMinutes: z.number().positive(),
});
export const ScoreValueSchema = z.union([z.number(), z.literal('?')]);
```
Change `durationMinutes` to a union of literals following the `ScoreValueSchema` union-of-literals style: `z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5), z.literal(10), z.literal(15)])`. Used at L211 (optional in lobby settings) and L341 (`UpdateTimerSettingsPayloadSchema`, registered L705). Caution: L211 means create-lobby `initialSettings` also rejects bad values (decide reject vs. fallback; D-12 says fall back to 3 server-side too, so keep a defensive clamp in the manager as RESEARCH threat table states). Client dropdown: `LobbySettingsDialog.tsx` L60-96.

---

### `client/src/components/game/TimerDisplay.test.tsx` (test, component)

**Analog:** `client/src/components/game/DownedOverlay.test.tsx` (fake timers, fixed system time, `act`) combined with `Discussion.test.tsx` L1-40 (seed the zustand store via `useGameState.setState`).
```typescript
import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';

const T = new Date('2026-12-10T12:00:00Z').getTime();
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T); });
afterEach(() => { vi.useRealTimers(); });
// ...
useGameState.setState({ currentLobby: { id: 'l', timerSettings: { enabled: true, durationMinutes: 5 },
  currentTimer: { startedAt: T, durationMs: 300000, isActive: true } } as any });
const { container } = render(<TimerDisplay />);
act(() => { vi.advanceTimersByTime(4000); });
```
Cases: renders nothing when `timerSettings.enabled` is false even with `currentTimer` set (D-11); shows `05:00` then counts down; urgent/critical classes at <60s/<30s. Component under test (TimerDisplay.tsx L34-36) already gates on `timerSettings?.enabled`; it ticks via `setInterval(updateTimer, 1000)`. Use `data-testid` if you add one (DownedOverlay uses `getByTestId`).

---

### Grep-gate script (ESTM-04)

**Analog:** `scripts/ci/check-app-name.mjs`, wired as `"lint:names": "node scripts/ci/check-app-name.mjs"` in `package.json` L40; also run by pre-commit hook and CI.

**Copy this structure** (L14-40):
```javascript
import { execFileSync } from "node:child_process";
const PATTERN = "scrum[ _-]?quest";
const MARKER = "legacy-name-ok";
const args = ["grep", "-n", "-I", "-i", "-E", PATTERN];
if (process.argv.includes("--staged")) args.splice(1, 0, "--cached");
let output = "";
try { output = execFileSync("git", args, { encoding: "utf8" }); }
catch (error) { if (error.status === 1) process.exit(0); throw error; }   // git grep exit 1 = no match
const offenders = output.split("\n").filter((line) => line && !line.includes(MARKER));
if (offenders.length === 0) process.exit(0);
console.error(`Found ... ${offenders.length} line(s)...`);
for (const line of offenders) console.error(`  ${line}`);
process.exit(1);
```
Adapt: PATTERN = `\b(proceedNextLevel|startTimer|clearTimer|autoRevealOnTimerExpiry|timerIntervals|startGame|proceedToNextPhase|forceVotingProgression|forceRevealScores|isPlayerDisconnected|startVotingPhase|handleVotingTimeout)\b`, scoped by a pathspec to `server shared client/src` (append `-- server shared client/src` args) and excluding tests/`.planning` and the new manager's own legitimately-named methods (an `allow` marker like `estimation-gate-ok` mirrors `MARKER`). Add `"lint:estimation": "node scripts/ci/check-estimation-dead-paths.mjs"` next to `lint:names` and the same CI/pre-commit hook step that runs `lint:names` (find it with `grep -rn "lint:names" .github .husky`). Careful: `isPlayerDisconnected` also exists on SessionManager (its copy stays), so scope that name to `server/gameState.ts` only or drop it from the pattern.

---

### `server/bossFactory.ts` (new)

No analog (no existing factory file; confirmed absent). Source is a move: `GameState.initializeCombatForCurrentTicket` and the boss pre-creation in `completeConsensus` (gameState.ts, grep `initializeCombatForCurrentTicket`). Plain exported pure functions (utility), no class; keep boss mutation behind the seam (`battle.onRoundBegin/onTicketClosed`) per D-22/RESEARCH 53-06. Use the RESEARCH.md architecture section for shape.

---

## Shared Patterns

### Event bus communication and teardown
**Source:** `server/domains/index.ts` L418-461, L591-603; `server/domains/ComboManager.ts` L75-82.
**Apply to:** EstimationManager, wireDomains changes. Managers subscribe in the constructor with `.bind(this)` or are wired through named consts in `wireDomains` so `dispose()` can `bus.off` them. Always pair `session:lobby_destroyed` with `cleanupLobby`.

### Per-lobby state on the lobby object, not a second store (D-02)
**Source:** `server/domains/index.ts` L64-70 (`getVoters`).
```typescript
lobby.players.filter(p => (p.team === 'developers' || p.team === 'qa') && p.currentScore !== undefined).map(p => p.id);
```
**Apply to:** all vote reads. Votes live in `player.currentScore` / `hasSubmittedScore` only.

### Domain test setup
**Source:** `ComboManager.test.ts` L22-64 (fake timers + emit spy), `gameState.consensusRewards.test.ts` L14-70 (integration with real `eventBus`, listener `on`/`off` in try/finally, random lobby ids, `afterEach` delete).

### Handler guard + friendly error
**Source:** `websocket.handlers.ts` L363-401. `game_error` messages never contain ids/lobby codes; reject tables typed `as const`.

### Lobby lookup in handlers
**Source:** `websocket.ts` L827-840: use `sessionManager.getPlayerLobby(playerId)`, host check on `player?.isHost`, else `game_error`.

### Naming / commits
No retired app name (`npm run lint:names`). Commit scopes for PR titles limited to `auth/game/ui/api/db/infra/deps/ci`. Imports: server uses `.js` suffix on relative imports in `websocket*.ts`; domain files import without suffix (`'../events'`); path aliases `@shared`, `@` in tests/client.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `server/bossFactory.ts` | utility | transform | No factory exists; it is extracted code from `gameState.ts` |
| `estimation:timer_updated` wire event (`shared/gameEvents.ts`, `eventTypes`, client `eventHandlers.ts`) | contract | event-driven | Not mapped in detail; follow CLAUDE.md "adding events" order (interface in `shared/gameEvents.ts`, emit via `eventBus`, `ClientEventEmitter` bridges, client listener in `eventHandlers.ts`); copy an existing `estimation:votes_revealed` registration end to end |

## Metadata

**Analog search scope:** `server/domains/`, `server/*.ts` tests, `server/websocket*.ts`, `shared/socket-schemas.ts`, `client/src/components/game/`, `scripts/ci/`
**Files read:** ComboManager (+test), StatsTracker (excerpt), CombatManager (3 excerpts), domains/index.ts, websocket.handlers.ts (2 ranges), gameState.discussionFinalize.test.ts, gameState.consensusRewards.test.ts, check-app-name.mjs, TimerDisplay.tsx, DownedOverlay.test.tsx, Discussion.test.tsx (header), gameState.ts L1217-1300 and L1525-1545
**Pattern extraction date:** 2026-12-12
