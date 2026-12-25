# Phase 59: New Bosses - Pattern Map

**Mapped:** 2026-12-25
**Files analyzed:** 44 new or modified (source, tests, assets)
**Analogs found:** every code file has an exact or partial analog; 3 items have none (see the last section)

Paths are relative to the repo root. Line numbers are as of commit `cae043c3`. 59-UI-SPEC.md (written separately) wins on visual detail; this map covers code structure.

## File Classification

### Shared and server

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `server/domains/boss-ai/boss-definitions/heisenbug.ts` (new) | config | transform | `boss-definitions/scopeCreepBeast.ts` | exact |
| `server/domains/boss-ai/boss-definitions/meetingLich.ts` (new) | config | transform | same | exact |
| `server/domains/boss-ai/boss-definitions/index.ts` | config | lookup | itself | exact |
| `server/domains/boss-ai/types.ts` | model | - | itself (`hpMultiplier` optional field) | exact |
| `server/domains/boss-ai/selectBoss.ts` (new) | utility | transform | `server/bossFactory.ts:34-39` | partial |
| `server/bossFactory.ts`, `server/domains/modes/battleProfile.ts` | service | CRUD | themselves | exact |
| `server/domains/modes/index.ts`, `simpleProfile.ts` | service | - | `onRoundBegin` signature | exact |
| `server/domains/CombatManager.ts` | service | event-driven | its own timer, gate and emit code | exact |
| `server/domains/EffectStore.ts` | store | event-driven | `addDebuff` / `addBuff` | exact |
| `server/domains/combatEffects.ts` (`createDebuffApplier`) | utility | event-driven | `createDamageInterceptor` | exact |
| `server/domains/AbilityManager.ts` | service | request-response | cooldown check and injected dep | exact |
| `server/domains/EstimationManager.ts` | service | event-driven | `beginRound`, `armVotingTimeout` | exact |
| `server/domains/index.ts` | config (wiring) | pub-sub | existing dep wiring | exact |
| `server/gameState.ts` | service | request-response | `bossDamagePlayer`, `startBattle` resets | exact |
| `server/errors/CombatErrors.ts`, `server/socketErrors.ts` (silenced rejection) | utility | request-response | `NotHealerClassError` | exact |
| dev override (`DEV_FORCE_BOSS`, in `selectBoss.ts` or `bossFactory.ts`) | utility | - | `server/devClassXPGrant.ts:17` | role-match |
| `server/events/eventTypes.ts`, `ClientEventEmitter.ts`, `shared/gameEvents.ts` | model / service | pub-sub | `combat:player_dodged` | exact |
| `shared/abilityTypes.ts` | model | - | `BuffType`, `DebuffType` (lines 15-24) | exact |
| `shared/bossTypes.ts` (new) | model | - | `shared/gameMode.ts`, `shared/itemTypes.ts` | role-match |
| `shared/bossCopy.ts` (new) | config (copy) | - | `client/src/components/game/gameModeCopy.ts` | role-match |
| `server/sim/runFight.ts` | utility | batch | itself | exact |

### Client and assets

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `client/src/lib/bossAssets.ts` (new) | config | lookup | `BossDisplay.tsx:13-39` maps | exact |
| `client/src/components/game/BossIntroCard.tsx` (new) | component | event-driven | `AbandonQuestModal.tsx` (overlay), `LevelUpCelebration.tsx` (timed skip) | role-match |
| `client/src/pages/GamePage.tsx` | component | - | global overlays in the returned fragment | exact |
| `BossDisplay.tsx` (chip, glitch, MISS) | component | event-driven | `SlowedChip`, `popupContent` | exact |
| `FloatingDamage.tsx` | component | - | `dodge` variant | exact |
| `BuffIconRow.tsx` | component | event-driven | itself | exact |
| `AbilityBar.tsx`, `AbilityButton.tsx` | component | event-driven | tier-lock overlay, cooldown | exact |
| `PlayerController.tsx` (Q heal guard), `PlayerCharacter.tsx` | component | event-driven | `PlayerCharacter.tsx:185-195` | exact |
| `BossTelegraph.tsx` | component | - | itself (lines 52-60) | exact |
| `endScreens/battleSlots.tsx` | component | - | store-reading slots in same file | exact |
| `components/utils/BossTools.tsx`, `marketing/PricingPage.tsx` | component | - | hand list / copy edit | exact |
| `client/src/lib/socket/eventHandlers.ts`, `lib/gameTypes.ts` | hook | pub-sub | `combat:player_dodged` handler | exact |
| `client/public/images/bosses/{heisenbug,meeting-lich}.png`, `lairs/{test-lab,boardroom}-lair.png` | asset | file-I/O | existing files (bosses 1024x1024 RGBA, lairs 1408x768 RGB) | exact |

### Tests

| Test file | Analog |
|---|---|
| `server/domains/CombatManager.phaseOut.test.ts`, `CombatManager.debuffs.test.ts` (new) | `CombatManager.test.ts:1-70`, `CombatManager.minions.test.ts`; fake timers as in `combatEffects.test.ts` |
| `server/domains/boss-ai/selectBoss.test.ts` (new) | `boss-ai/BossAI.test.ts`, `server/bossFactory.test.ts` |
| `shared/bossCopy.test.ts` (new) | `components/game/gameModeCopy.test.ts`; `shared/magicWords.test.ts` |
| `client/src/lib/bossAssets.test.ts` (new) | `components/game/jiraLinkGuard.test.ts` (node `fs` checks) |
| `client/src/components/game/BossIntroCard.test.tsx` (new) | `BuffIconRow.test.tsx`, `AbandonQuestModal.test.tsx` |
| Extend: `boss-ai/BossAI.test.ts` (5 to 7), `AbilityManager.test.ts`, `EffectStore.test.ts`, `EstimationManager.test.ts`, `modes/modes.test.ts`, `combatEffects.test.ts`, `effectConsumers.integration.test.ts`, `server/gameState.test.ts`, `server/combatRejection.test.ts`, `events/ClientEventEmitter.test.ts`, `eventHandlers` test, `BossDisplay.test.tsx`, `BuffIconRow.test.tsx`, `battleSlots.test.tsx`, `TicketCompleteScreen.test.tsx`, `sim/fight.test.ts` | themselves |

## Pattern Assignments

### `boss-definitions/heisenbug.ts`, `meetingLich.ts` (config)

**Analog:** `server/domains/boss-ai/boss-definitions/scopeCreepBeast.ts`

File shape: header comment (Theme, Scrum analog, Personality), `import type { BossBehavior, AttackPattern } from '../types';`, a `const patterns: AttackPattern[]` grouped by HP phase (9 patterns, 3 per phase), then the export:

```typescript
  {
    id: 'scope-creep-beast-requirement-avalanche',
    name: 'Requirement Avalanche',
    phases: [2],
    weight: 15,
    telegraphMessage: 'Requirements avalanche down!',
    telegraphDurationMs: 1200,
    visualEffect: 'shake',
    attackType: 'special',
    targetMode: 'multi',
    targetCount: 3,
    baseDamage: 4,
  },
...
export const SCOPE_CREEP_BEAST_BEHAVIOR: BossBehavior = {
  bossType: 'scope-creep-beast',
  name: 'Scope Creep Beast',
  sprite: 'scope-creep-beast.png',
  description: 'Ever-Expanding Horror of Feature Bloat',
  hpMultiplier: 5.8,
  patterns,
  phaseTransitionMessages: { 1: '', 2: '...', 3: '...' },
};
```

- Heisenbug: `targetMode` only `random`, `multi`, `all` (D-06); add `phaseOut`, `unlockTicket: 3`, `introduces`, `available: false`.
- Lich: add `debuff` on silence and drain patterns (`baseDamage: 0`, `telegraphDurationMs: 2000`).
- Both need telegraphed damaging patterns, or the sim's `avoidedHits > 0` test fails.

**Registry** (`index.ts:21-27`): append the two entries last. `bossFactory.test.ts` mocks `Math.random` to 0 and expects the first entry. `SPRITE_TO_BOSS_TYPE` (lines 46-48) derives itself.

**Types** (`types.ts`, `BossType` and `BossBehavior`): new fields are optional with a doc comment, following `hpMultiplier?: number`.

### `selectBoss.ts`, `bossFactory.ts`, `battleProfile.ts`

**Current pick** (`server/bossFactory.ts:36-39`):
```typescript
const availableBosses = Object.values(BOSS_BEHAVIORS);
const selectedBoss = availableBosses[Math.floor(Math.random() * availableBosses.length)];
```
Move this into a pure `pickBoss({ ticketNumber, previousSprite, rng = Math.random })` (shape in RESEARCH "Code Examples"). Give `createBossFromTickets` an optional third argument so current callers and tests still work.

**Both creation paths** (`battleProfile.ts:16-21` and `30-35`):
```typescript
if (ticketIndex === 0 || !lobby.boss) {
  lobby.boss = createBossFromTickets(lobby.tickets.slice(ticketIndex), deps.countActiveParticipants(lobby));
}
...
if (hasNext) {
  lobby.boss = createBossFromTickets(lobby.tickets.slice(lobby.completedTickets.length), ...);
}
```
Ticket number is `completedTickets.length + 1` on both. Previous sprite is `lobby.boss?.sprite` read before reassignment.

**Dev override** (`server/devClassXPGrant.ts:17-19`), allowlist so unset `NODE_ENV` fails closed:
```typescript
export function isDevGrantAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'development' || nodeEnv === 'test';
}
```

### `CombatManager.ts` (service, event-driven)

**Injected optional deps** (lines 40-72, assigned 228-239). Add `applyPlayerDebuff`, `getDrainPercent`, `isSilenced`, phase-out set/clear the same way:
```typescript
  /** Injected random source for fight-path rolls (D-17). Defaults to Math.random; the simulator passes a seeded one. */
  rng?: () => number;
  /** D-01: crit chance percent (0-100) for this player right now (Eagle Eye). Default 0 -> never crit. */
  getCritChance?: (lobbyId: string, playerId: string) => number;
```

**Miss gate placement** (`applyBasicDamageToBoss`, lines 608-627): after the fighting check, before `rollCrit`.
```typescript
const playerState = combatState.players.get(playerId);
if (!playerState || playerState.combatState !== 'fighting') {
  throw new PlayerNotInCombatError(playerId, playerState?.combatState);
}
// <- gate here: return { damage: 0, newHp: boss.hp, missed: true }
...
const isCrit = this.rollCrit(lobbyId, playerId);
```
Also gate `applyAbilityDamageToBoss` (1945, after the dead check `if (!combatState?.boss || combatState.boss.hp <= 0) return;`) and `applyComboMultiplier` (1996, same check). Do not gate `applyTeamAttack` (693). Drain goes before crit in the first two.

**Loop start** (`handleVoteCast`, lines 370-386): start the phase-out cycle beside `this.startBossAttackLoop(lobbyId)` inside `if (!combatState.battleStartTime)`. `holdUntil` delays both.

**Guarded delayed landing** (lines 1151-1167). Every new timer callback (phase-out cycle, debuff landing) repeats this guard:
```typescript
this.eventBus.emit('combat:boss_telegraph', {
  lobbyId,
  targetId: targetPlayerIds.length === 1 ? targetPlayerIds[0] : undefined,
  attackType: pattern.attackType,
  message: pattern.telegraphMessage,
  delayMs: pattern.telegraphDurationMs,
  visualEffect: pattern.visualEffect,
  bossType: boss.bossType,
});
setTimeout(() => {
  if (this.combatStates.get(lobbyId) !== combatState || combatState.loopsStopped || !combatState.boss || combatState.boss.hp <= 0) return;
  for (const targetId of targetPlayerIds) this.applyDamageToPlayer(lobbyId, targetId, scaledDamage);
}, pattern.telegraphDurationMs);
```

**Timer cleanup**: add the new handles to both `stopAttackLoops` (756) and `cleanupLobby` (2061):
```typescript
if (combatState.boss?.attackTimerHandle) {
  clearTimeout(combatState.boss.attackTimerHandle);
  combatState.boss.attackTimerHandle = undefined;
}
```

### `EffectStore.ts`, `combatEffects.ts`

**Timed entry** (`addDebuff`, lines 285-308). Refresh clears the old timer; the callback checks identity before deleting:
```typescript
const old = map.get(debuffType);
if (old) clearTimeout(old.timer);
const entry: Entry = {
  value, durationMs,
  expiresAt: this.now() + durationMs,
  timer: setTimeout(() => {
    const m = this.debuffs.get(lobbyId);
    if (m?.get(debuffType) === entry) {
      m.delete(debuffType);
      if (m.size === 0) this.debuffs.delete(lobbyId);
      this.emitExpired(lobbyId, 'boss', undefined, debuffType);
    }
  }, durationMs),
};
map.set(debuffType, entry);
this.emitApplied(lobbyId, 'boss', undefined, debuffType, value, entry);
```
- Player debuffs: keep them in the `buffs` map (widen its key type). Then `snapshot` (320), `clearPlayerEffects` (360), `clearLobbyEffects` (385) and `cleanupLobby` (403) cover them. A separate map would need all four edited.
- `removeDebuff` (for ending a phase-out early) does not exist; write it as `clearTimeout` + delete + `emitExpired`.
- Reads guard with `this.live(entry)`, as `getAttackSlowPercent` (310-313) does.

**Dodge roll for debuffs**: copy `createDamageInterceptor` (`combatEffects.ts:32-50`):
```typescript
const rng = deps.rng ?? (() => Math.random());
...
const chance = deps.getDodgeChance(lobbyId, playerId);
if (chance > 0 && rng() * 100 < chance) {
  deps.eventBus.emit('combat:player_dodged', { lobbyId, playerId });
  return;
}
```

### `AbilityManager.ts` and `heal_party`

Optional dep, like `getCooldownReductionPercent` (line 35). Reject with the same result shape, before the cooldown check at line 112:
```typescript
if (this.isOnCooldown(lobbyId, playerId, abilityId)) {
  const remaining = this.getRemainingCooldown(lobbyId, playerId, abilityId);
  return { success: false, error: `On cooldown (${remaining}s remaining)` };
}
```
`heal_party` bypasses this (`websocket.ts:1173` calls `combatManager.healParty`). Add the check in `CombatManager.healParty` (1602) by throwing a `CombatError` subclass, modelled on `errors/CombatErrors.ts:86-97`:
```typescript
export class NotHealerClassError extends CombatError {
  constructor(playerId: string, playerClass: string) {
    super('NOT_HEALER_CLASS', `Player '${playerId}' (${playerClass}) is not a healer class and cannot revive`);
    ...
    Object.setPrototypeOf(this, NotHealerClassError.prototype);
  }
}
```
Add its user-facing message where `describeCombatRejection` handles the others.

### `EstimationManager.ts` (intro hold)

**Timer arming** (lines 610-624), which the hold offsets:
```typescript
const ms = getVotingTimeoutMs(lobby.timerSettings);
const { roundId, ticketId } = state;
state.votingTimeout = setTimeout(
  () => this.guard(lobby.id, 'voting timeout', () => this.onVotingTimeout(lobby.id, roundId, ticketId)),
  ms,
);
lobby.currentTimer = lobby.timerSettings?.enabled
  ? { startedAt: this.now(), durationMs: ms, isActive: true }
  : undefined;
```
- `beginRound` (232-271) calls `this.deps.battle.onRoundBegin(lobby, ticketIndex)` last; change its type (line 79 and `modes/index.ts:28`) to return `{ introMs } | void`.
- New timer handle: clear it in `beginRound`'s reset block, `handlePhaseChanged` (661) and `cleanupLobby` (691), and guard the callback by `roundId`.
- `castVote` (831) sends `votedAt: this.now()`; clamp to `votingStartedAt`.
- Reset `seenBossIntros` in `gameState.ts` next to `lobby.completedTickets = [];` (in `startBattle`, about line 291).
- `CompletedTicket.bossSprite`: set in the object literal in `closeTicket` (about lines 309-319), before `onTicketClosed`.

### New wire event `combat:attack_missed` and new fields

Copy `combat:player_dodged` through every layer:

| Layer | Analog location |
|---|---|
| `server/events/eventTypes.ts` | line 546 `DomainEventMap` entry and its payload interface |
| `shared/gameEvents.ts` | line 568 `'combat:player_dodged': (data: Sequenced<{ playerId: string }>) => void;` |
| `server/events/ClientEventEmitter.ts` | listener at about line 318, plus `_BRIDGE_COVERAGE` (about line 785) |
| `client/src/lib/socket/eventHandlers.ts` | `registerSyncedHandler` line 596, plus `socket.off` in cleanup (940-966) |
| `events/ClientEventEmitter.test.ts` | line 227 |

```typescript
this.eventBus.on('combat:player_dodged', (payload) => {
  this.emitToLobby(payload.lobbyId, 'combat:player_dodged', { playerId: payload.playerId });
});
```

Own-miss popup follows the own-hit block (`eventHandlers.ts:441-453`): check `data.playerId === currentPlayer.id`, then `addAttackAnimation({... kind: 'boss_miss'})`. Extend `kind?: 'boss_hit'` in `lib/gameTypes.ts:25`. `boss_telegraph.kind` must also be copied into `setTelegraph` (`eventHandlers.ts:726-733`), which lists fields one by one.

### `server/sim/runFight.ts`

Mirror production wiring with the seeded `rng` and the `live ?` switch (lines 162-188):
```typescript
rng,
getCritChance: live ? (l, p) => store.getCritChance(l, p) : () => 0,
getAttackSlowPercent: live ? (l) => store.getAttackSlowPercent(l) : () => 0,
```
Add `'combat:attack_missed'` to `LOGGED_EVENTS` (line 74) and counters to `FightResult`. Production wiring to match is `server/domains/index.ts:146-150` and `200-207`. `report.ts:80` picks up both bosses from the registry.

### `client/src/lib/bossAssets.ts`

Replace the two `Record<string,string>` maps (`BossDisplay.tsx:13-39`) and `battleSlots.tsx` `BOSS_IMAGE_MAP` with one `Record<BossType, { image, lair }>`. Keep public URL strings, the warn-and-fallback in `getBossImage` (41-48), and the own-property check (T-55-04):
```typescript
/** Only ever returns a mapped path or the fallback; the raw sprite is never a URL (T-55-04). */
export function getDefeatImage(sprite?: string): string {
  if (sprite && Object.prototype.hasOwnProperty.call(BOSS_IMAGE_MAP, sprite)) {
    return BOSS_IMAGE_MAP[sprite];
  }
  return DEFEAT_FALLBACK;
}
```
`BossTools.tsx:13` `AVAILABLE_BOSSES` derives from the same source.

### `BossIntroCard.tsx` and `GamePage.tsx`

- **Overlay:** use the Radix `Dialog` or `AlertDialog` primitives as `AbandonQuestModal.tsx:25-27` does. Keys then stay out of the game for free: `PlayerController` skips events inside `[role="dialog"]` (`lib/utils/overlayKeys.ts:9`) and does not steal focus from dialogs (`PlayerController.tsx:1052`).
- **Timed with skip:** `LevelUpCelebration.tsx` (mount effect with `setTimeout`, cleanup, `handleSkip`):
```typescript
const timer = setTimeout(() => { clearLevelUp(); onComplete?.(); }, duration);
return () => clearTimeout(timer);
```
- **Mount point:** `GamePage`'s returned fragment, beside `<TutorialOverlay />`, outside `BattleScreen` (which is keyed and remounts):
```tsx
{renderGamePhase()}
<TutorialOverlay />
<YoutubeAudioPlayer />
```
- Renders name, art and the `bossCopy` sentences only (D-22). Dismissed `bossId` must be held where a remount cannot reset it.

### `BossDisplay.tsx`

**Chip:** generalise `SlowedChip` (lines 62-95) over `effectType`, text and aria label; it already handles ticking, cleanup and the one-time screen reader announcement:
```tsx
const slow = effects?.find(e => e.effectType === 'attack_slow');
useEffect(() => {
  if (!slow) return;
  setNow(Date.now());
  const id = setInterval(() => setNow(Date.now()), SLOW_TICK_MS);
  return () => clearInterval(id);
}, [slow]);
...
<span className="sr-only" aria-live="polite">{live ? `Boss slowed for ...` : ''}</span>
```
Rendered twice (lines 519 and 565), one per layout.

**MISS popups:** follow `popupContent` (line 155) and `bossHits` (153). The flash effect (267-294) filters `kind === 'boss_hit'`, so misses stay out of it.

**Glitch and fade:** the sprite `<img>` sets inline `animation: 'none'` when alive, so put the effect on the wrapper `<div className="relative" ref={spriteAnchorRef}>` or in the inline style. There are two layouts. Suppress the local flash in `handleBossClick` (298) while phased out.

**Reduced animations:** `components/game/simple/table/ThrowLayer.tsx:247-248`:
```typescript
const animations = useQuality((s) => s.animations);
const reduced = !!prefersReduced || animations === 'reduced';
```

### `FloatingDamage.tsx`, `BuffIconRow.tsx`, `AbilityButton.tsx`

- Variant (`FloatingDamage.tsx:18-24`): `miss: { color, fontSize: '1rem', label: () => 'MISS' }`, and extend `FloatingDamageType`.
- `BuffIconRow.tsx:4-32`: add `silenced` and `drained` to the type, `BUFF_ORDER`, `GLYPHS`, `LABELS`, `RING_COLORS`. The `Record` types force all of them.
- Button lock: reuse the tier-lock overlay in `AbilityButton.tsx` and add to `isDisabled = !isUnlocked || isCooling || disabled`, and to the early return in `handleClick`:
```tsx
<div className="absolute inset-0 rounded-lg bg-black/60 flex flex-col items-center justify-center">
  <span className="text-lg">&#x1F512;</span>
  <span className="text-[10px] text-gray-400">{requiredTier}</span>
</div>
```
- `AbilityBar.tsx` reads own effects from `useGameState(s => s.activeEffects[currentPlayer.id])`. Its two early returns come before any hook you add, so place the hook above them.
- Also guard `emit('heal_party')` at `PlayerController.tsx:701`.
- `PlayerCharacter.tsx:190`: add `&& latestAttack.kind !== 'boss_miss'`, or a miss flashes the player red.
- `BossTelegraph.tsx:56`: replace `{telegraph.targetId}` with the name looked up in `currentLobby.players`.

### `battleSlots.tsx` (victory lines)

`BattleTicketHeadline` (line 22) and the `alt` at line 14 hold "Boss Defeated!". Read the store the way `BattleDefeatHeadline` does, but from the last `completedTickets` entry's `bossSprite`, never `currentLobby.boss` (already the next boss):
```typescript
const bossName = useGameState((s) => s.currentLobby?.boss?.name);
```
`TicketCompleteScreen.tsx:56-57` shows how to get the last completed ticket. `GamePage.tsx:458-459, 480-484` already passes these slots in; Simple passes none.

### `shared/bossCopy.ts`

**Analog:** `gameModeCopy.ts`, a leaf module with no component imports:
```typescript
export const GAME_MODE_HINTS: Record<GameMode, string> = {
  battle: 'Fight bosses as you estimate.',
  simple: 'No boss: just estimate together.',
};
```
Key intro text and victory lines by `BossType` so a missing entry fails `tsc`. The D-22 test is written out in RESEARCH "Validation Architecture".

## Shared Patterns

| Concern | Source | Rule | Apply to |
|---|---|---|---|
| Injectable RNG | `CombatManager.ts:42-43`, `combatEffects.ts:35` | `deps.rng ?? (() => Math.random())`; fight code uses `this.rng` | phase-out, debuff targeting, dodge; `fight.test.ts` checks this |
| Stale timers | `CombatManager.ts:1167` | identity, `loopsStopped` and boss HP guard | all new timers |
| Events | `eventBus.emit` plus `ClientEventEmitter` bridge | no full-state emits; `lobbyId` not forwarded | all state changes |
| Logging | `gameLogger.info({ lobbyId, ... }, 'message')` | structured fields first | server changes |
| Listener failures | `EstimationManager.ts:718-723` | `try`/`catch` with `gameLogger.error({ err, lobbyId }, ...)` | seam calls |
| Registry keys | `BOSS_BEHAVIORS: Record<BossType, BossBehavior>` | use `Record<BossType, X>` for copy and assets | server and client |
| Test isolation | `combatEffects.test.ts:19-32` | fresh `ScopedEventBus`, real `EffectStore`, fake timers, `store.cleanupLobby` after | new unit tests |
| Neutral HP in tests | `CombatManager.test.ts:58-66`, `bossFactory.test.ts` | set `hpMultiplier = 1` and restore | HP-formula tests |

Wiring note for the existing loop-stop gap (RESEARCH Q2): add a `session:phase_changed` listener beside `onPhaseChangedEstimation` (`server/domains/index.ts:330-333`), with its matching `bus.off` in `dispose` (about line 405), calling `combatManager.stopAttackLoops` for `lobby` and `game_over`.

## No Analog Found

| Item | Role | Reason |
|---|---|---|
| Glitch and see-through sprite effect | component style | No existing glitch effect; follow 59-UI-SPEC.md |
| Boss asset existence test | test | No test checks files under `client/public`; `jiraLinkGuard.test.ts` only shows the `node:fs` style (use `existsSync`, for `available` bosses) |
| Image prompts for the four art files (D-16) | planning document | Human generation step; nothing to copy |

## Metadata

**Search scope:** `server/`, `server/domains/`, `server/events/`, `server/sim/`, `shared/`, `client/src/components/`, `client/src/lib/`, `client/src/pages/`
**Pattern extraction date:** 2026-12-25
