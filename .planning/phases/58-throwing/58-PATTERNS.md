# Phase 58: Throwing - Pattern Map

**Mapped:** 2026-12-24
**Inputs:** 58-CONTEXT.md (D-01 to D-27), 58-RESEARCH.md
**Analogs found:** all files have at least a partial analog except the pixel-art registry, its renderer, the contact-sheet script and the sound generator (see "No Analog Found").

File names marked "suggested" are not fixed by CONTEXT or RESEARCH; the planner may rename them. Line numbers are as of commit `2534f9c0`.

## Things that change the plan (found while mapping)

1. **`space-y-3` shifts an overlay.** The `simple-table` root (`SimpleTable.tsx:185`) uses `space-y-3`, which adds a top margin to every child except the first. An `absolute inset-0` `ThrowLayer` added last gets 12px of offset; added first, it pushes the table down by 12px. Add it last with `!mt-0`, and add `relative` to the root.
2. **The host bar cannot reuse `Lobby.tsx`'s updater.** `updateEstimationSettings` (`client/src/components/game/Lobby.tsx:940-952`) returns early unless `gamePhase === 'lobby'`. The bar must call `emit` and `LobbySettingsStorage.updateEstimationSettings` itself.
3. **`PlayerNameplate`'s popover text is asserted exactly.** `data-testid="seat-fullname"` sits on `PopoverContent`, and `tablePrimitives.test.tsx` expects its `textContent` to equal the name. With a picker inside, move the testid onto a wrapper around the name.
4. **`SimpleReport` is mounted for `game_over` as well as `victory`** (`client/src/pages/GamePage.tsx:464-487`), and `StatsTracker` emits the summary on both. D-25 says finished games only, so the planner should decide whether the title is gated on `victory`.
5. **The audio test clone has no event methods.** `useAudio.volume.test.ts` clones are `{ volume, play }` only. The `ended`/`error` overlap counter in `playSplat` needs a richer mock.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `server/domains/ThrowManager.ts` (new) | domain service | event-driven | `server/domains/LobbySpellLog.ts`; `StatsTracker.ts` for the tally | role |
| `server/websocket.throwHandlers.ts` (new) | handler | request-response | `server/websocket.hostHandlers.ts` | role |
| `server/throwThrottle.ts` (new, suggested) | middleware | request-response | `server/projectileRelayThrottle.ts` | exact |
| `server/websocket.ts` | registration | request-response | `player_projectile` block, L938-968 | exact |
| `server/domains/index.ts` | wiring | - | `LobbySpellLog` wiring | exact |
| `server/events/eventTypes.ts` | types | event-driven | `DomainEventMap`, L479 | exact |
| `server/events/ClientEventEmitter.ts` | bridge (transient emit) | pub-sub | `sendFullState` unsequenced emits, L680-694 | role |
| `server/gameState.ts` | reset call | - | L286 `statsTracker.resetSession` | exact |
| `shared/throwableTypes.ts` (new) | types/config | - | `shared/gameMode.ts` | exact |
| `shared/gameEvents.ts` | types | - | existing event entries | exact |
| `shared/socket-schemas.ts` | validation | request-response | `TargetPlayerPayloadSchema`, `EstimationSettingsSchema` | exact |
| `client/src/lib/stores/useThrowStore.ts` (new, suggested) | store | event-driven | `table/finalizePicksStore.ts` | role |
| `client/src/lib/settings/throwPrefs.ts` (new, suggested) | store (persisted) | file-I/O | `lib/settings/qualitySettings.ts` | exact |
| `client/src/lib/socket/eventHandlers.ts` | handler | pub-sub | `lobby:spell_snapshot`, L886-891 | exact |
| `client/src/lib/stores/useWebSocket.tsx` | store | pub-sub | `lobby_sync` listener, L233-262 | exact |
| `client/src/lib/stores/useGameState.tsx` | store | CRUD | `sessionSummaries`, L141/185/370/397 | exact |
| `.../simple/table/ThrowLayer.tsx` (new) | component (overlay) | event-driven | `table/SimpleTable.tsx` overlay markup; `SimpleHostBar` for framer-motion | partial |
| `.../simple/table/ThrowPicker.tsx` (new) | component | request-response | `SimpleHostBar.tsx` (gated buttons with reason) | role |
| `.../simple/table/classMoves.ts` (new) | registry | transform | `shared/classMasteryTypes.ts` `Record` registry | role |
| `.../simple/table/SpriteCell.tsx` (new, suggested) | component | transform | `SpriteRenderer.tsx` | partial |
| `.../simple/table/throwArt.ts` + `PixelSprite.tsx` (new, suggested) | registry/component | transform | none | none |
| `.../simple/table/TableSeat.tsx`, `PlayerNameplate.tsx`, `SpectatorBench.tsx`, `SimpleTable.tsx` | component | request-response | themselves | - |
| `.../simple/SimpleScreen.tsx` | component | event-driven | own status line (hint D-04, store reset) | exact |
| `client/src/components/ui/SettingsPopover.tsx` | component | request-response | `variant === 'full'` sections | exact |
| `.../simple/SimpleHostBar.tsx` | component | request-response | own `showEnd` button | exact |
| `.../game/LobbySettingsDialog.tsx` | component | request-response | "Simple mode" auto-reveal box | exact |
| `client/src/lib/utils/lobbySettingsStorage.ts` | utility | file-I/O | `autoReveal` handling | exact |
| `.../simple/SimpleReport.tsx` | component | request-response | own `RetroCard` | exact |
| `client/src/lib/stores/useAudio.tsx`, `client/src/App.tsx` | store/config | event-driven | `playHit`, `hit.mp3` load | exact |
| `client/public/sounds/splat.wav` + generator script (new) | asset/script | file-I/O | none | none |
| art contact-sheet script (new) | script | file-I/O | none | none |
| `server/domains/ThrowManager.test.ts` (new) | test | unit | `LobbySpellLog.test.ts` | exact |
| `server/throwPrivacy.contract.test.ts` (new) | test | real-socket | `server/voteSecrecy.contract.test.ts` | exact |
| `server/test/throwFlow.test.ts` (new) | test | integration | `server/test/estimationHarness.ts` | exact |
| `table/ThrowLayer.test.tsx`, `ThrowPicker.test.tsx`, `classMoves.test.ts` (new) | test | component | `table/tablePrimitives.test.tsx`, `SimpleTable.test.tsx` | exact |
| existing tests to extend | test | - | see Tests below | exact |
| `e2e/helpers/simple-table.ts`, `e2e/simple-table.spec.ts` | test (bot, e2e) | request-response | existing `Bot` | exact |
| `scripts/perf/` (scenario or sibling) | script | batch | `scripts/perf/throttled-battle.ts` | role |

## Pattern Assignments

Paths under `.../simple/` mean `client/src/components/game/simple/`.

### `server/domains/ThrowManager.ts` (domain service, event-driven)

**Analog:** `server/domains/LobbySpellLog.ts`. In-memory per-lobby state, injected clock, self-subscribed cleanup.

**Imports, deps and cleanup** (L8-38):
```ts
import type { ScopedEventBus } from '../events';

export interface LobbySpellLogDeps {
  eventBus: ScopedEventBus;
  now?: () => number;
}

export class LobbySpellLog {
  private readonly entries = new Map<string, LogEntry[]>();
  private readonly now: () => number;

  constructor(deps: LobbySpellLogDeps) {
    this.now = deps.now ?? Date.now;
    deps.eventBus.on('session:phase_changed', ({ lobbyId, newPhase }) => {
      if (newPhase !== 'lobby') this.clear(lobbyId);
    });
    deps.eventBus.on('session:lobby_destroyed', ({ lobbyId }) => this.clear(lobbyId));
    // A removed player's id is never reused, so their spells cannot be replayed to anyone.
    deps.eventBus.on('session:player_left', ({ lobbyId, playerId }) => this.dropPlayer(lobbyId, playerId));
  }
```
Add `rng?: () => number` beside `now`. Use `session:phase_changed` with `newPhase === 'discussion'` for `revealedAt` (emitted at `EstimationManager.ts:765-769`), and `estimation:vote_cast` for the ticket set.

**Lobby-wide bucket:** `TokenBucket` (`server/middleware/socketRateLimiter.ts:21-44`), `new TokenBucket(capacity, refillPerSec, now)` then `tryRemove(now)`.

**Tally reset:** follow `StatsTracker.resetSession` (`StatsTracker.ts:357-371`), one `delete(lobbyId)` per map. Call it beside `statsTracker.resetSession(lobby.id)` at `server/gameState.ts:286`.

**Unlock count:** `estimation:vote_cast` has no `ticketId` (`eventTypes.ts:156-165`), so read `getLobby(lobbyId)?.currentTicket?.id` in the handler and add it to a `Set`. `StatsTracker.handleVoteCast` (L105-146) shows the subscription shape.

**Mastery:** `classMasteryManager.getMasteryTier(lobbyId, playerId, avatarClass)` (`ClassMasteryManager.ts:246`). Type `MasteryTier` is at `shared/classMasteryTypes.ts:15`.

**Refusal order:** RESEARCH § Code Examples. No analog in the codebase; copy it from there.

### `server/domains/index.ts` (wiring)

Construct beside `const lobbySpellLog = new LobbySpellLog({ eventBus });` (L96), after `sessionManager` and `classMasteryManager`. Deps use the closure style of `getPlayerClass` (L42-47). Add to the export list at L415. A manager that subscribes itself needs nothing in `wireDomains`.

For the title, add beside L51:
```ts
getSessionSummaries: (lobbyId) => statsTracker.getAllSessionSummaries(lobbyId),
```
a `getThrowTitle: (lobbyId) => throwManager.getTitle(lobbyId)`. That closure runs later, so declaration order is fine.

### `server/websocket.throwHandlers.ts` (handler, request-response)

**Analog:** `server/websocket.hostHandlers.ts`. Copy the header rule, the `Pick<>` deps and the identity source.

**Header and deps** (L1-15):
```ts
/**
 * The acting player is ALWAYS socket.data.playerId; the payload carries only
 * the target. ...
 */
import type { SessionManager } from './domains/SessionManager.js';
import { socketLogger } from './logger.js';

export interface HostHandlerDeps {
  sessionManager: Pick<SessionManager, 'transferHost' | 'addCoHost' | 'removeCoHost' | 'getLobby'>;
}
```
**Identity** (L30-35):
```ts
const actorId = socket.data.playerId;
const lobbyId = socket.data.lobbyId;
if (!actorId || !lobbyId) { ... }
```
**Do not copy** its `emitGameError` calls. Throw refusals never toast: return silently, or `socket.emit('simple:throw_missed', { targetId, throwableId })`.

### `server/throwThrottle.ts` and registration in `server/websocket.ts`

**Analog:** `server/projectileRelayThrottle.ts` (whole file):
```ts
import { SocketRateLimiter, type RateLimitConfig } from './middleware/socketRateLimiter.js';

export const PROJECTILE_RELAY_LIMIT: RateLimitConfig = { capacity: 8, refillPerSec: 8 };

export function createProjectileRelayLimiter(): SocketRateLimiter {
  return new SocketRateLimiter({ player_projectile: PROJECTILE_RELAY_LIMIT });
}
```
**Per-connection creation and skip in test** (`websocket.ts:297-299, 942`):
```ts
const isTest = process.env.NODE_ENV === 'test';
const projectileRelayLimiter = createProjectileRelayLimiter();
// ...
if (!isTest && !projectileRelayLimiter.allow('player_projectile')) return;
```
Register with the `on(...)` wrapper (L314-375), and put the import beside L40-43. Do not add either event to `WS_RATE_LIMITS` (L54-69) or `COMBAT_ONLY_EVENTS`. Test file analog: `server/projectileRelayThrottle.test.ts` (burst, refill at `now = 1000`, documented limit).

### `server/events/ClientEventEmitter.ts` (transient bridge emit)

**Analog for unsequenced emit** (L680-694):
```ts
// Unsequenced on purpose (one-socket state sync, like full_state).
if (this.getEffectsSnapshot) {
  const effects = this.getEffectsSnapshot(lobbyId);
  this.io.to(socketId ?? lobbyId).emit('combat:effects_snapshot', { effects });
}
```
**Contrast with** `emitToLobby` (L638-653), which takes a `seq` and buffers. The new method must do neither:
```ts
private emitTransient(lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>): void {
  this.io.to(lobbyId).emit(event as string, data);
}
```
**Listener shape** (L591-597): `this.eventBus.on('item:used', (payload) => { this.emitToLobby(...) })`. Strip `lobbyId` by listing the wire fields explicitly, as there.

**Title:** add `getThrowTitle?` to `ClientEventEmitterDeps` next to `getSessionSummaries` (L85-90), and set `throwTitle` at **both** emit sites, L614-618 and L700-707 (the reload re-send).

Add `'simple:item_thrown': true` to `_BRIDGE_COVERAGE` (L741-793).

### `server/events/eventTypes.ts`

Declare a payload interface in the style of `SessionPlayerLeftPayload` (L82-85: `lobbyId` first) and add `'simple:item_thrown'` to `DomainEventMap` (L479).

### `shared/throwableTypes.ts` (new)

**Analog:** `shared/gameMode.ts` (const tuple, derived type, documented constant):
```ts
export const GAME_MODES = ['battle', 'simple'] as const;
export type GameMode = (typeof GAME_MODES)[number];

/** Battle is the default for fresh lobbies (SIMPLE-01 / D-11). */
export const DEFAULT_GAME_MODE: GameMode = 'battle';
```
Use the same for `THROWABLE_IDS`, `ThrowableId` and one `THROW_RULES` object shared by client and server.

### `shared/gameEvents.ts` and `shared/socket-schemas.ts`

- `ClientToServerEvents` starts at L316; `ServerToClientEvents` at L425. Model the server events on `player_projectile_fired` (L475, no `Sequenced<>`).
- `EstimationSettings` (L157-165): add `throwingEnabled?: boolean` with a doc comment like `autoReveal`'s.
- `stats:session_summary` (L661): add optional `throwTitle?: { names: string[]; count: number }`.
- Schema style (`socket-schemas.ts:480-482`):
```ts
export const TargetPlayerPayloadSchema = z.object({
  targetPlayerId: z.string().min(1).max(64),
}).strict();
```
- `EstimationSettingsSchema` (L147-153): add `throwingEnabled: z.boolean().optional()` (no default).
- Register both events in `ClientEventSchemas` (L714-768).

### `client/src/lib/settings/throwPrefs.ts` (persisted store)

**Analog:** `client/src/lib/settings/qualitySettings.ts` (L22-56):
```ts
export const QUALITY_SETTINGS_KEY = 'scrum-monsters-quality-settings';

export function loadQualitySettings(): { ... } {
  const defaults = { ... };
  try {
    const stored = localStorage.getItem(QUALITY_SETTINGS_KEY);
    if (!stored) return defaults;
    const parsed = JSON.parse(stored) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    // validate each field
  } catch (error) {
    console.warn('Failed to load quality settings:', error);
    return defaults;
  }
}
```
Then `create<State>((set, get) => ...)` with a setter that calls `set` and then `save` (L89-106). Key `scrum-monsters-throw-prefs` = `{ allowThrows, hintDismissed }`.

**Caps:** add fields to `QualityBudget` (L7-20) so the `Record<QualityLevel, …>` stays complete. Read them outside React with `getQualityBudget()` (L137-139). Reduced motion: `useReducedMotion() || useQuality((s) => s.animations) === 'reduced'`.

### `client/src/lib/stores/useThrowStore.ts` (transient store)

**Analog:** `.../simple/table/finalizePicksStore.ts` (L22-38), the small zustand store:
```ts
export const useFinalizePicks = create<FinalizePicksState>()((set) => ({
  ticketId: null,
  picks: {},
  setPick: (ticketId, team, value) =>
    set((s) => ({ ... })),
}));
```
Timers (`setTimeout`: flight, splat, removal) have no store analog. Keep timer handles in the module and clear them in a `reset()`.

### `client/src/lib/socket/eventHandlers.ts`

**Analog** (L886-891, plain unsequenced listener):
```ts
// NON-STANDARD (55.1 S4): unsequenced lobby spell snapshot, ...
socket.on('lobby:spell_snapshot', (data) => {
  deliverSpellSnapshot(data.entries);
});
```
Add `socket.on('simple:item_thrown', …)` and `socket.on('simple:throw_missed', …)` (drop when `document.hidden`), **and** matching `socket.off` lines in `teardownEventHandlers` (L929 on, beside L952). The parity test is at `eventHandlers.test.ts:659-690`.

`session:settings_updated` (L263-274) already merges `estimationSettings`; no change. Extend the `stats:session_summary` handler (L291-293):
```ts
registerSyncedHandler(socket, 'stats:session_summary', (data) => {
  useGameState.getState().setSessionSummaries(data.summaries);
}, { applyDuplicate: true });
```
In `useGameState.tsx`, store `throwTitle` alongside `sessionSummaries` (L141, L223, L370, L397), and clear it where `session:game_reset` clears summaries (`eventHandlers.ts:277-283`).

### `client/src/lib/stores/useWebSocket.tsx`

Inside `socket.on('lobby_sync', …)` (L233-262), after `setPlayer`, emit `set_throw_preference { allowThrows }` from the prefs store. This covers create, join and token reconnect.

### `.../simple/table/ThrowPicker.tsx` and the popover wiring

**Gated button with a reason,** `.../simple/SimpleHostBar.tsx:116-132`:
```tsx
<div className="flex flex-col items-center flex-1 sm:flex-none">
  <RetroButton ... disabled={!allAgreed} onClick={() => {
      if (!allAgreed || ...) return;
      emit('advancePhaseNow', ...);
  }}>Advance Now</RetroButton>
  {!allAgreed && <p className="text-xs text-gray-400 mt-1">{advanceHint}</p>}
</div>
```
Store reads are fine here because the picker mounts only while the popover is open. Client eligibility must use `hasSubmittedScore || currentScore !== undefined`. Offline: `lobby.offlinePlayerIds?.includes(id)` (`SimpleTable.tsx`, `isOffline`).

**`PlayerNameplate.tsx`** already takes controlled `open`/`onOpenChange` (L11-13). Add an optional `actions?: ReactNode` rendered inside `PopoverContent` (L43-50):
```tsx
<PopoverContent
  side="top"
  sideOffset={6}
  className="w-auto max-w-[min(80vw,320px)] px-2 py-1 text-xs break-words bg-gray-900/95 border-amber-500/40 text-white z-[200]"
  data-testid="seat-fullname"
>
  {fullName}
</PopoverContent>
```
**`TableSeat.tsx`** holds `const [nameOpen, setNameOpen] = useState(false);` (L85) and renders `<PlayerNameplate>` at L153-160. Pass `actions={isSelf ? undefined : <ThrowPicker targetId={playerId} onThrown={() => setNameOpen(false)} />}`. Keep `TableSeat` free of store reads and new throw props (the comment above `memo`).

**`TableSeat.tsx` avatar box** (L107-111) needs `relative` for the splat portal; it is already `overflow-hidden`:
```tsx
<span
  className="block overflow-hidden"
  style={{ width: avatarPx, height: avatarPx }}
  data-testid="seat-avatar-box"
>
```
**`SpectatorBench.tsx`** passes no `actions`. Add `data-throw-anchor={s.id}` to the sprite span (L32-37).

### `.../simple/table/ThrowLayer.tsx` (overlay)

**Mount:** `SimpleTable.tsx` root (L185), after `SpectatorBench` and `SrVoterList` (L308-309), with `!mt-0` (finding 1). Classes: `absolute inset-0 overflow-hidden pointer-events-none`, `aria-hidden="true"`.

**Target lookup** uses the existing wrapper (L251):
```tsx
<div key={player.id} data-player-id={player.id} style={{ display: 'contents' }}>
```
so query `[data-player-id="ID"] [data-testid="seat-avatar-box"]`.

**Hidden-tab tracking** (L86-93):
```ts
const onVis = () => setTabHidden(document.hidden);
document.addEventListener('visibilitychange', onVis);
return () => document.removeEventListener('visibilitychange', onVis);
```
**framer-motion import and reduced-motion use:** `SimpleHostBar.tsx:2, 42, 92-96`. Arc keyframes: RESEARCH § Code Examples. No portal or keyframe-flight analog was read in this pass.

**Flip delay (client):** the flip uses `getFlipDelayMs` (`tableGeometry.ts:140-142`); start the 1500 ms window on entering `discussion`.

**Unmount:** reset the throw store from a `useEffect` cleanup in `SimpleScreen`.

### `.../simple/table/classMoves.ts` and `SpriteCell.tsx`

**Registry analog** (`shared/classMasteryTypes.ts`): `Record<…>` literal so a missing key fails the build:
```ts
export const MASTERY_TIERS: Record<MasteryTier, MasteryTierConfig> = {
  Novice: { ... },
  Expert: { ... },
  Master: { ... },
} as const;
```
Use `Record<AvatarClass, ClassMove>` plus ``Partial<Record<`${AvatarClass}:${ThrowableId}`, ClassMove>>``. `AvatarClass` is at `shared/gameEvents.ts:225`.

**Sprite cell:** sheet path `/images/sprites/${avatarClass}.png` (`client/src/hooks/useSpriteAnimation.ts:77`), 4x4 grid of 256px cells; frame maths in `SpriteRenderer.tsx` (the `imageDimensions.loaded` branch). `imageRendering: 'pixelated'` as in `SimpleScreen.tsx` `TavernBackdrop`.

### `SimpleScreen.tsx` (D-04 hint)

Status line (L160-162) is the style to follow:
```tsx
<p aria-live="polite" className="text-xs text-gray-400 text-center">
  {status}
</p>
```
Condition inputs already exist there: `voting`, `hasSubmitted` (L66), `isSpectator`.

### `SettingsPopover.tsx` (D-20)

Add a `<section className="space-y-2">` inside `variant === 'full'` (L97-130), after Animations:
```tsx
<section className="space-y-2">
  <div className="text-xs">Animations</div>
  <SegmentedControl ariaLabel="Animations" value={animations} onValueChange={setAnimations} options={ANIMATION_OPTIONS} />
  <p className="text-xs text-gray-400">Reduced turns off afterimages, screen shake and extra effects.</p>
</section>
```
The toggle itself can use the checkbox-label markup below. Emit `set_throw_preference` on change.

### `LobbySettingsDialog.tsx` (D-22, L241-260)

```tsx
<label className="flex items-center gap-2 cursor-pointer">
  <input
    type="checkbox"
    className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 focus:ring-2"
    checked={currentLobby.estimationSettings?.autoReveal ?? false}
    onChange={(e) => onEstimationUpdate({
      ...currentLobby.estimationSettings,
      scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
      autoReveal: e.target.checked,
    })}
    disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}
  />
  <span className="text-sm font-medium">Auto-reveal when everyone has voted</span>
</label>
```
For throwing: `checked={... .throwingEnabled !== false}` and `disabled={!canEdit}`.

### `SimpleHostBar.tsx` (D-22)

Permission hook as L32-33 (`useCanPerform('lobby_settings')`). Button as the `showEnd` block (L147-158): `RetroButton`, `size={size}`, `className={btn}` (`min-h-[44px] …`, L79); keep it icon-sized. Include the new flag in the `usePillBar` and early-return conditions (L51-53) if the button shows outside `battle`/`discussion`. Send the whole settings object, then save the preset (finding 2):
```ts
const next = { ...current, scaleType: current?.scaleType ?? 'fibonacci', throwingEnabled };
emit('update_estimation_settings', { estimationSettings: next });
LobbySettingsStorage.updateEstimationSettings(next);
```

### `lobbySettingsStorage.ts`

`validateSettings` rebuilds field by field (L148-163). Add after `autoReveal`, keeping "only a real boolean survives", defaulting to `true`:
```ts
// SIMPLE-10: only a real boolean survives a load
autoReveal: typeof settings.estimationSettings?.autoReveal === 'boolean'
  ? settings.estimationSettings.autoReveal
  : false
```
Also the defaults block (L114-118).

### `SimpleReport.tsx` (D-23)

The early return (L13) hides everything from spectators, so render the title outside it:
```tsx
if (!currentPlayer || !summary) return null;
...
<RetroCard title="Session Summary" className="max-w-2xl mx-auto mb-6">
```
Stat tile style: `bg-gray-800 border border-gray-600 rounded p-4 text-center`.

### `useAudio.tsx` and `App.tsx` (D-12)

**Analog** (`useAudio.tsx:264-279`):
```ts
playHit: () => {
  const { hitSound } = get();
  if (hitSound) {
    if (get().effectiveVolume() === 0) {
      return;
    }
    // Clone the sound to allow overlapping playback
    const soundClone = hitSound.cloneNode() as HTMLAudioElement;
    soundClone.volume = scaled(SFX_HIT, get().effectiveVolume());
    soundClone.play().catch(() => {});
  }
},
```
Also add `splatSound` (L33), its setter (L58, L158), `playSplat` (L71) and `SFX_SPLAT` (L98-102). Load in `App.tsx` beside L109-111 and add the setter to the effect deps (L135):
```ts
const hitAudio = new Audio('/sounds/hit.mp3');
hitAudio.preload = 'auto';
setHitSound(hitAudio);
```

## Tests

### `server/domains/ThrowManager.test.ts`
**Analog:** `server/domains/LobbySpellLog.test.ts` (L1-13), real bus and a mutable clock:
```ts
beforeEach(() => {
  bus = new ScopedEventBus();
  t = 1000;
  log = new LobbySpellLog({ eventBus: bus, now: () => t });
});
```
Add `let roll = 0.99; rng: () => roll`.

### `server/throwPrivacy.contract.test.ts`
**Analog:** `server/voteSecrecy.contract.test.ts`. Copy `// @vitest-environment node`, the server setup (L27-52), `connect`, `next`, `settle`, and:
```ts
function capture(c: Client, label: string, sink: Captured[]): void {
  c.onAny((event: string, ...args: unknown[]) => {
    sink.push({ client: label, event, json: JSON.stringify(args) });
  });
}
```
`setupRound` (L134-163) already builds a Simple lobby with three voters. Assert that no other client's JSON contains `allowThrows` or receives `simple:throw_missed`, and that the two miss causes give identical payloads. Assert that the scan did see events, as the sanity check there does.

### `server/test/throwFlow.test.ts`
**Analog:** `server/test/estimationHarness.ts`: `createEstimationHarness({ host, players, gameMode: 'simple' })`, `socketFor(id)` (mock socket with `data` set), `harness.wire`, `dispose()`. It must be the first initialiser of the client event emitter in its worker. `server/test/makeMockSocket.ts` gives `emitted` for the private miss. Handler-test shape: `server/websocket.hostHandlers.test.ts`.

### Component tests
**Analog:** `.../table/tablePrimitives.test.tsx` (L1-30 mocks: `useWebSocket`, `SpriteRenderer`, a `motion` proxy that strips animation props; `seed()` through `useGameState.setState`). For `ThrowPicker.test.tsx`, capture `emit` in a hoisted `vi.fn()`. For `ThrowLayer.test.tsx`, use fake timers and an injected measure function. `SimpleTable.test.tsx` mocks `TableSeat` (L28-40), so use it to check the layer mounts and seats do not re-render. `classMoves.test.ts`: every `AvatarClass` and each of the four special pairs resolves.

### Existing tests to extend
| File | Change |
|---|---|
| `shared/socket-schemas.test.ts` | count 50 to 52 (L5-9); `throwingEnabled` survives parsing |
| `shared/clientEventSchemas.contract.test.ts` | rows in the `valid` and `invalid` arrays |
| `.../simple/SimpleReport.test.tsx` | title shown, hidden, tie, spectator; reuse `seed()` |
| `client/src/lib/utils/lobbySettingsStorage.test.ts` | flag round trip |
| `server/domains/SessionManager.estimationSettings.test.ts` | accepted mid-game |
| `client/src/lib/stores/useAudio.volume.test.ts` | `playSplat` volume and cap (finding 5) |
| `client/src/lib/socket/eventHandlers.test.ts` | new events; parity test already covers on/off |

### `e2e/helpers/simple-table.ts` (bot)
`Bot` (L14-20) and the `resolve` object in `connectBot` (L98-105):
```ts
resolve({
  name: spec.name,
  team: spec.team,
  vote: (score) => socket.emit("submit_score", { score }),
  revote: (score) => socket.emit("update_discussion_vote", { score }),
  disconnect: () => socket.disconnect(),
});
```
Add `playerId: botId` and `throwAt: (targetId, throwableId) => socket.emit("throw_item", { targetId, throwableId })`.

### `e2e/simple-table.spec.ts`
Set up with `startSimpleTable`, `addBots(BASE, lobbyId, botSpecs(n))`, `startRound`; reuse `hostVotes` (L25) and `seatOverlaps` (L50). The axe pattern is at L317-337 (`makeAxeBuilder().include(SCREEN)`, then `filterBlockingViolations`); run it with the popover open, noting the popover is portalled to `body`, outside `SCREEN`. `playwright.config.ts:34` sets `reducedMotion: "reduce"`; call `page.emulateMedia({ reducedMotion: "no-preference" })` to see flights.

### Perf
`scripts/perf/throttled-battle.ts`: reuse `connectBot` (L95-116), `measureScene` and the CDP CPU throttle. Replace `startBattleActivity` with a throw interval (every 2 s per bot). Not type-checked by `npm run check`.

## Shared Patterns

| Concern | Source | Apply to |
|---|---|---|
| Sender identity is `socket.data.playerId`, never the payload | `websocket.hostHandlers.ts:30-35` | throw handlers |
| Validation through `on(...)` and `ClientEventSchemas` | `websocket.ts:314-375` | both client events |
| Silent drop, no toast | `websocket.ts:938-946` | all throw refusals |
| Target looked up inside the thrower's own lobby | `websocket.ts:945-949` (`lobby.players.find`) | `ThrowManager` |
| Host/co-host | `canPerform(lobby, id, 'lobby_settings')` (`SessionManager.updateEstimationSettings`), `useCanPerform` on the client | settings switch |
| Injected clock | `LobbySpellLog.ts:29-31` | `ThrowManager` |
| Cleanup on `session:player_left` and `session:lobby_destroyed` | `LobbySpellLog.ts:34-37` | `ThrowManager` maps and opt-out set |
| Safe localStorage | `qualitySettings.ts:27-56` | throw prefs |
| Volume and mute | `scaled()` in `lib/audio/masterVolume.ts` | `playSplat` |
| Keep the opt-out off `Lobby` and `Player` | `redactLobbyForWire` passes the lobby through outside `battle`/`scoring` (`ClientEventEmitter.ts:46-47`) | server |

## No Analog Found

Use RESEARCH.md for these.

| File | Role | Reason | Source |
|---|---|---|---|
| `throwArt.ts` + `PixelSprite.tsx` | pixel-art registry and SVG renderer | no string-grid or `crispEdges` art in the client | RESEARCH §10 |
| art contact-sheet script | script | nothing generates HTML previews | RESEARCH §10 (`scripts/perf/throttled-battle.ts` only for `tsx` + `--out` argument style) |
| sound generator script + `splat.wav` | script/asset | existing sounds are committed `.mp3` files with no generator | RESEARCH §11 |

Partial only: the flight, splat portal and wobble in `ThrowLayer.tsx` (RESEARCH §8), and the refusal-order logic in `ThrowManager` (RESEARCH § Code Examples).
