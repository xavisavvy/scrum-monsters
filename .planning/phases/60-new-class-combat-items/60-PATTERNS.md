# Phase 60: New Class & Combat Items - Pattern Map

**Mapped:** 2026-12-31
**Commit:** `15c158ae`. Paths are relative to the repo root; line numbers are as of that commit.
**Files analyzed:** about 60 new or modified (source, tests, scripts, assets)
**Analogs found:** every code file has an exact or partial analog; see "No Analog Found"
**Note:** 60-RESEARCH.md was being written at the same time and was not read. 60-UI-SPEC.md wins on visual detail.

## File Classification

### Shared and server

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `shared/gameEvents.ts` (`AvatarClass`, `AVATAR_CLASSES`, new/changed wire events) | model | pub-sub | itself (`monk` entry, `item:*`, `ability:cooldown_started`) | exact |
| `shared/socket-schemas.ts` (`AvatarClassSchema`) | model | request-response | itself; derive from `AVATAR_CLASSES` | exact |
| `shared/abilityTypes.ts` | model / config | transform | itself (`oathbreaker_aura_of_dread`, `describeAbility`) | exact |
| `shared/itemTypes.ts` (7 items, order, weights, roll) | model / config | transform | itself; `shared/throwableTypes.ts` for ordered ids | exact |
| `shared/comboTypes.ts` (`field_upgrade`) | config | event-driven | `crushing_assault` entry | exact |
| `shared/itemCopy.ts` (new, refusal sentences; may live in `itemTypes.ts`) | config (copy) | - | `shared/bossCopy.ts` | role-match |
| `server/domains/ItemManager.ts` | service | request-response | itself; `AbilityManager.useAbility` for validate-then-act | exact |
| `server/domains/AbilityManager.ts` (Supply Drop refusal, clear cooldowns) | service | request-response | `isSilenced` dep, `resetCooldowns` | exact |
| `server/domains/EffectStore.ts` (`exposed`, per-player debuff clear) | store | event-driven | `addDebuff` / `getAttackSlowPercent` / `clearPlayerDebuffs` | exact |
| `server/domains/CombatManager.ts` (exposed multiplier, token revive, Bomb) | service | event-driven | `getAttackSlowPercent` dep, `healParty` revive block | exact |
| `server/domains/combatEffects.ts` | utility (wiring) | event-driven | `createCombatEffectDeps`, `wireCombatEffects` | exact |
| `server/domains/ComboManager.ts` (report boosted damage) | service | event-driven | `triggerCombo` | exact |
| `server/domains/index.ts` (ItemManager deps, Supply Drop hook, drops) | config (wiring) | pub-sub | existing wiring | exact |
| `server/domains/bossHp.ts` (`CLASS_DPS.artificer`) | config | batch | itself | exact |
| `server/websocket.ts` (`use_item` refusals, inventory on join) | controller | request-response | `use_item`, `join_lobby` | exact |
| `server/websocket.handlers.ts` (inventory on reconnect) | controller | request-response | `handleReconnect` progression sync; `HandlerDeps` | exact |
| `server/events/eventTypes.ts`, `ClientEventEmitter.ts` | model / service | pub-sub | `item:used`, `ability:cooldown_started` | exact |
| `server/sim/parties.ts`, `runFight.ts`, `report.ts` | utility | batch | themselves | exact |

### Client

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `lib/stores/useItemStore.tsx` (7 displays, `pendingItem` fix, toasts) | store | pub-sub | `useAbilities.tsx` `handleGameError` | exact |
| `lib/stores/useAbilities.tsx` (cooldowns reset) | store | pub-sub | `handleCooldownStarted` | exact |
| `components/game/phone/ItemsButton.tsx`, `ItemsPanel.tsx` (new) | component | event-driven | `ActionButtons.ItemButtons`; `EveryoneList.tsx` (sheet) | role-match |
| `components/game/phone/ActionButtons.tsx`, `phone-actions.css` | component | event-driven | itself | exact |
| `components/game/phone/YourButtons.tsx` | component | - | itself | exact |
| `components/game/combat/ItemBar.tsx` | component | event-driven | itself | exact |
| `components/game/phone/abilityIcons.ts` | config | lookup | itself | exact |
| `components/game/BossDisplay.tsx` (`ExposedChip`, outline, both branches) | component | event-driven | `SlowedChip` | exact |
| `components/game/phone/WarningLine.tsx`, `PhoneBossArea.tsx` | component | event-driven | `useSlowed`; `HealthBar` wrapper | exact |
| `components/game/DownedOverlay.tsx` | component | - | itself | exact |
| `pages/GamePage.tsx` (`onGameError`, item refusals) | component | event-driven | `claimReviveRefusal` | exact |
| `components/game/phone/AvatarGrid.tsx`, `phone-avatar.css` | component | request-response | itself | exact |
| `components/game/AvatarSelection.tsx` (desktop 4-per-row) and its CSS | component | request-response | itself (lines 97-124) | exact |
| `lib/avatarImages.ts`, `lib/projectiles/projectileEmoji.ts` | config | lookup | `monk` entries | exact |
| `lib/hooks/useSpecialAttack.ts` (damage switch) | hook | request-response | lines 61-76 | exact |
| `components/game/simple/table/classMoves.ts` | config | lookup | itself | exact |
| `components/game/simple/table/ClassMoveFx.tsx` (`claw`, `toss`) | component | transform | `FATES.pin` / `FATES.light` | exact |
| `components/game/simple/table/throwArt.ts` (`claw` grid, 2 colours) | config (art) | - | `EFFECT_ART.shield`, `PALETTE` | exact |
| `lib/stores/useTutorial.tsx` (`hint:first-item`) | config (copy) | - | itself (line 227) | exact |

### Tests, scripts, assets, docs

| File | Analog / note |
|---|---|
| `server/domains/ItemManager.test.ts`, `AbilityManager.test.ts`, `EffectStore.test.ts`, `ComboManager.test.ts`, `combatEffects.test.ts`, `effectConsumers.integration.test.ts`, `ClassMasteryManager.test.ts` (persistence proof) | extend |
| `server/domains/CombatManager.exposed.test.ts` (new) | `CombatManager.debuffs.test.ts`, `CombatManager.phaseOut.test.ts` |
| `server/domains/index.test.ts` | asserts exact listener counts per bus event (lines 75-100); new wiring changes them |
| `server/events/ClientEventEmitter.test.ts`, `shared/clientEventSchemas.contract.test.ts` | extend |
| `shared/abilityTypes.test.ts`, `shared/gameEvents.test.ts` ("exactly 10 classes"), `shared/itemTypes.test.ts` (new, analog `shared/throwableTypes.test.ts`) | |
| `phone/ActionButtons.test.tsx`, `abilityIcons.test.ts` ("ten classes"), `AvatarSelection.phone.test.tsx:66`, `classMoves.test.ts` (row table, "ten classes"), `ClassMoveFx.test.tsx`, `throwArt.test.ts`, `BossDisplay.test.tsx`, `WarningLine.test.tsx`, `DownedOverlay.test.tsx:42,52`, `TicketDetails.test.tsx` | extend |
| `ItemsPanel.test.tsx` (new) | `phone/GameMenu.test.tsx`; `simple/phone/PhoneVoting.test.tsx:48` (fake-timer pass of `DOUBLE_TAP_GUARD_MS`) |
| `e2e/helpers/lobby-flow.ts:65` (class union), `e2e/simple-throw.spec.ts`, `scripts/perf/simple-throw.ts:21`, `scripts/perf/throttled-battle.ts:20` | hand lists, not type-checked |
| `scripts/art/throw-contact-sheet.ts:308` | `CLASS_WORDS: Record<AvatarClass, string>`, needs an entry |
| `scripts/art/prepare_boss_art.py` (new kind, or a sibling `prepare_class_art.py`), a class approval sheet (new) | `prepare_boss_art.py`, `boss-approval-sheet.ts` |
| `.planning/phases/60-new-class-combat-items/60-IMAGE-PROMPTS.md` (new) | `59-IMAGE-PROMPTS.md` |
| `client/public/images/avatars/artificer.png`, `sprites/artificer.png` (placeholders first) | existing files; path built in `useSpriteAnimation.ts:77` |
| `README.md:19` ("10 classes") | copy edit |

No migration: `class_mastery_progress.avatar_class` is plain text (CONTEXT). Prove with a test.

## Pattern Assignments

### Class registration (`shared/gameEvents.ts`, `socket-schemas.ts`, registries)

Union at `gameEvents.ts:242-252`; registry entry shape (`gameEvents.ts:828-836`):

```typescript
  ranger: {
    name: "Ranger",
    description: "Swift archer with keen eyes",
    color: "#228B22",
    stats: { str: 12, dex: 16, con: 10, wis: 14, int: 12, cha: 14 },
    specialties: ["Ranged Combat", "Tracking", "Nature Magic"],
    role: 'dps',
    baseDamage: 20,
    icon: '🏹',
  },
```

`Record<AvatarClass, ...>` sites that fail the type check until added: `AVATAR_CLASSES`, `ABILITY_DEFINITIONS` (`abilityTypes.ts:146`), `AVATAR_IMAGES`, `PROJECTILE_EMOJIS`, `CLASS_MOVES`, `CLASS_DPS`, `CLASS_WORDS`. `CLASS_ABILITIES` (`classMasteryTypes.ts:83`) derives itself.

Sites that fail silently: `AvatarClassSchema` (`socket-schemas.ts:53-64`, hand list; derive it), the `switch` in `useSpecialAttack.ts:61-76` (no default case needed, falls to 25), `AbilityId` in `abilityIcons.ts:7-17` (only its test catches it), e2e and perf lists.

`role` must be `'dps'`: `HEALER_CLASSES` (`CombatManager.ts:225-227`), `useSpecialAttack.ts:52` and `DownedOverlay.tsx:14-16` derive from `role === 'healer'`.

### Ability definitions and descriptions (`shared/abilityTypes.ts`)

**Debuff analog** (`oathbreaker_aura_of_dread`):

```typescript
      effectType: 'debuff',
      targetType: 'boss',
      power: 40,                   // +40% added to the boss attack interval (D-06)
      debuffType: 'attack_slow',   // Reduces boss attack speed
      durationMs: 8000,            // 8 second active debuff duration
```

**Type and wording to widen:**

```typescript
export type DebuffType = 'attack_slow';           // add 'exposed'
...
    case 'debuff': {
      const s = formatSeconds(def.durationMs ?? DEFAULT_BUFF_DURATION_MS);
      return `Boss waits ${power}% longer between attacks for ${s}`;   // switch on def.debuffType
    }
```

`BossEffectType` and `ActiveEffectType` include `DebuffType`, so the wire, snapshot and client store need no new types for `exposed`. `describeAbility`'s switch over `effectType` is exhaustive: a new `'supply'` effect type needs a case, and it falls to the blue default in `abilityBorderColor` (`AbilityButton.tsx:28-42`). Both numbers in the Supply Drop sentence must come from constants.

### Exposed effect: EffectStore, deps, CombatManager

**Store** (`EffectStore.ts:354-356, 405-408`). `addDebuff` already takes any `DebuffType` and refreshes (D-02); only a getter is new:

```typescript
  addDebuff(lobbyId: string, _casterId: string, debuffType: DebuffType, value: number, durationMs: number): void {
    this.setBossEffect(lobbyId, debuffType, value, durationMs, durationMs);
  }
  getAttackSlowPercent(lobbyId: string): number {
    const entry = this.debuffs.get(lobbyId)?.get('attack_slow');
    return this.live(entry) ? entry.value : 0;
  }
```

The ability hook already routes it (`combatEffects.ts:314-323`).

**Dep threading** (copy all four steps of `getAttackSlowPercent`): `CombatManagerDeps` (`CombatManager.ts:78-79`), field and assignment (`:256, :263`), `createCombatEffectDeps` (`combatEffects.ts:142-143, 155`), and the `Required<Pick<...>>` list (`:120-121`). `live ? ... : 0` keeps the sim's inert baseline.

**Where to multiply.** Player damage reaches the boss in three places; model each on `drained` (`CombatManager.ts:680, 2099`):

| Path | Lines | Note |
|---|---|---|
| `applyBasicDamageToBoss` | 653-745 | before `rollCrit` or after; pick one rule |
| `applyAbilityDamageToBoss` | 2085-2135 | see the double-count pitfall |
| `applyComboMultiplier` | ~2145-2185 | also receives `'consensus_ultimate'` |
| `applyTeamAttack` | 754-800 | **do not boost** (D-01) |

```typescript
    const ownHit = opts?.canCrit === true;
    const rawDamage = ownHit ? this.drained(lobbyId, playerId, baseDamage) : baseDamage;
    const isCrit = ownHit && this.rollCrit(lobbyId, playerId);
    const damage = isCrit ? rawDamage * CRIT_DAMAGE_MULTIPLIER : rawDamage;
```

**Pitfalls:**
1. The Damage Boost bonus (`combatEffects.ts:249-265`) is computed from `payload.damage`, which will already include the +25%, then goes back through `applyAbilityDamageToBoss`. Multiplying there again boosts the bonus twice. The bonus is the only caller that passes no `opts`, so use an explicit flag, because the Bomb also wants "no crit" but does want Exposed.
2. `ComboManager.triggerCombo` emits the pre-boost number (`ComboManager.ts:210, 222, 232`). Use `result.damage`.
3. The consensus ultimate (`ComboManager.ts:272`) is a second vote payoff besides `applyTeamAttack`. D-01 says the team attack is not boosted; excluding `'consensus_ultimate'` as well is the consistent reading. Planner to state it.

### Items: registry and roll (`shared/itemTypes.ts`)

```typescript
export type ItemType = 'heal_potion' | 'damage_boost' | 'shield';

export interface ItemDefinition {
  id: ItemType;
  name: string;
  description: string;
  effectType: 'heal' | 'buff' | 'shield';
  power: number;
  durationMs: number | null;
}
...
export function selectRandomItemType(): ItemType {
  const types: ItemType[] = ['heal_potion', 'damage_boost', 'shield'];
  return types[Math.floor(Math.random() * types.length)];
}
```

Extend: ids, `effectType`s, a `weight` field (D-15), and one exported ordered list (`ITEM_TYPES`) replacing the copies in `ActionButtons.tsx:24` and `ItemBar.tsx:18`. Roll with `rng: () => number = Math.random`, as in `CombatManagerDeps.rng` ("Injected random source for fight-path rolls (D-17)"). Note `power` is a multiplier for `damage_boost` (1.5), so generated text needs `(power - 1) * 100`.

### `server/domains/ItemManager.ts` (service, request-response)

**Current use** (lines 97-141): validates inventory, combat state, fighting; then **decrements and emits `item:used` before** the effect (121-138). Insert the "would it do anything" check between step 3 and step 4, so a refusal returns with the count untouched.

**Validate-then-act analog** (`AbilityManager.ts:114-137`):

```typescript
    // Silence comes before the cooldown check, so it is what the player is told (D-08)
    if (this.deps.isSilenced?.(lobbyId, playerId)) {
      return { success: false, error: SILENCED_MESSAGE };
    }
```

**Optional deps with a default** (`AbilityManager.ts:35-38`): add the new ItemManager deps this way (boss state, phase-out, revive, cooldowns, debuffs, participants, rng) so existing tests (`ItemManager.test.ts:52-58`) keep compiling.

```typescript
  /** Phase 59 D-08: a silenced player can't use abilities. Default false. */
  isSilenced?: (lobbyId: string, playerId: string) => boolean;
```

**Result** becomes `{ success, error?, code? }`. Current strings `Item not in inventory`, `Combat not active`, `Player not in combat` are replaced by the UI-SPEC table.

**Award** (lines 58-87) already enforces `MAX_ITEMS_PER_TYPE` and returns `{ awarded: false }`. It rolls once and gives up at the cap, so Supply Drop must pick among types with room. Add `fromPlayerId?` to the `item:awarded` payload.

**Effects.** `applyItemEffect` (207-223) targets self and emits `value: def.power` before anything happens. The consumer is `combatEffects.ts:219-242`:

```typescript
    if (payload.effectType === 'heal') {
      applyHealEffect(ctx, payload.lobbyId, payload.targetIds, payload.value, payload.playerId);
    } else if (payload.effectType === 'buff') {
```

The Bomb toast needs the final damage, but `applyAbilityDamageToBoss` returns `void`. Make it return the damage (as `applyComboMultiplier` does) and put that number on `item:effect_applied`.

**Bomb pitfalls:** check `combatManager.isPhasedOut(lobbyId)` (`CombatManager.ts:1960-1963`) and boss HP > 0 before consuming. As an ordinary `playerId` hit it also triggers the Damage Boost bonus hook; decide whether that is wanted ("about 100").

### Revive token (`CombatManager.ts`)

**Analog:** the revive block of `healParty` (lines ~1648-1672):

```typescript
      if (wasDowned && ps.hp > 0) {
        // Revive: cancel the down→ghost timer and restore to fighting.
        if (ps.downTimerHandle) {
          clearTimeout(ps.downTimerHandle);
          ps.downTimerHandle = undefined;
        }
        ps.combatState = 'fighting';
        ps.isDowned = false;
        ps.hasBeenRevived = true;
        this.eventBus.emit('combat:player_revived', { lobbyId, playerId: pid, reviverId: healerId, newHp: ps.hp });
      }
```

Channel completion (~1845-1875) restores `Math.floor(maxHp * 0.5)`; use that HP. Candidates: `combatState === 'downed' && !hasBeenRevived` (`startRevival` checks this at ~1725-1734, `healParty` does not). Least time left is the smallest `downedAt` (`downPlayer`, lines 1483-1512; `DOWN_TIMER_MS` 10s). Cancel any session on the target with `cancelRevivalSession(key, reason)` as `permanentlyDownPlayer` does (~1540-1546). Add one public method that returns the chosen player id, plus a read-only "who would be picked" for the refusal.

### Cold brew: cooldowns

**Server analog** (`AbilityManager.ts:199-207`, lobby-wide; write a per-player one):

```typescript
  public resetCooldowns(lobbyId: string): void {
    const lobbyCooldowns = this.cooldowns.get(lobbyId);
    if (!lobbyCooldowns) return;
    lobbyCooldowns.forEach(playerCooldowns => { playerCooldowns.clear(); });
  }
```

"Anything cooling?" is `getActiveCooldowns(lobbyId, playerId).length > 0` (lines 188-194).

**Client** (`useAbilities.tsx`): `handleCooldownStarted` ignores `data.playerId`, although the event is lobby-wide. The new reset handler **must** compare with `useGameState.getState().currentPlayer?.id`, or one player's Cold brew clears everyone's sweeps. Clear with the existing `clearCooldowns()`; the Special's cooldown is separate and stays.

### Cleanse

**Analog:** `EffectStore.clearPlayerDebuffs` (lines 242-257) clears the whole lobby. Add a one-player version of its inner loop that returns which types were live (for the toast and the refusal):

```typescript
      for (const type of PLAYER_DEBUFFS) {
        const sources = byType.get(type);
        if (!sources) continue;
        const wasLive = this.buffSummary(lobbyId, playerId, type) !== undefined;
        for (const e of sources.values()) clearTimeout(e.timer);
        sources.clear();
        this.pruneBuffMaps(k, type);
        if (wasLive) this.emitExpired(lobbyId, 'player', playerId, type);
      }
```

`combat:effect_expired` already updates clients; no new event.

### Item and cooldown events, end to end

| Step | File | Analog |
|---|---|---|
| Payload type | `shared/itemTypes.ts` `ItemAwardedPayload`; `shared/abilityTypes.ts` `AbilityCooldownStartedPayload` | add `fromPlayerId?`; new reset payload |
| Bus map | `server/events/eventTypes.ts:584-587` | `'item:used': ItemUsedPayload;` |
| Bridge | `ClientEventEmitter.ts:603-629` | below |
| Coverage guard | `ClientEventEmitter.ts:~828-856` `_BRIDGE_COVERAGE` | every new wire name must be listed |
| Wire type | `shared/gameEvents.ts` `ServerToClientEvents` (`'item:awarded'`, around line 682) | `Sequenced<{...}>` |
| Client | `useItemSync` / `useAbilitySync` | `socket.on` in a `useEffect`, `off` on cleanup |

```typescript
    this.eventBus.on('item:awarded', (payload) => {
      this.emitToLobby(payload.lobbyId, 'item:awarded', {
        playerId: payload.playerId,
        itemType: payload.itemType,
        newCount: payload.newCount,
      });
    });
```

The bridge copies fields by hand, so `fromPlayerId` is dropped unless added here.

`useItemSync` is mounted once in `GamePage` so it outlives `BattleScreen` remounts; keep new item listeners there.

### Inventory on rejoin and reload

Two paths: `join_lobby` (`websocket.ts:450-461`) and `handleReconnect` (`websocket.handlers.ts:~170-205`), both ending in:

```typescript
      const emitter = getClientEventEmitter();
      emitter.sendFullState(lobbyId, lobbySync.lobby, socket.id);
```

After it, send this socket the counts from `itemManager.getInventory` (no caller today), following the one-socket `progression:sync` emit just below (`websocket.ts:470-480`). `HandlerDeps` (`websocket.handlers.ts:45-54`) lacks `itemManager`; add it. `GamePage.tsx:141` calls `resetInventory()`; check the order.

### Ticket drops and Supply Drop wiring (`server/domains/index.ts`)

Drops (lines 373-383) stay as they are; only the roll changes:

```typescript
    for (const player of lobby.players) {
      if (player.team === 'spectators') continue; // Spectators don't get items
      ctx.itemManager.awardItem(payload.lobbyId, player.id);
    }
```

Supply Drop draws from the same pool through `ItemManager`. Wire it as an `ability:effect_applied` listener in `wireDomains` (named const plus `bus.off` in `dispose`, lines 290-294 and 403-423), not in `combatEffects.ts`, because the simulator has no items. The "Everyone's bags are full" refusal has no cooldown, so it must be an `AbilityManager` dep checked before line 133 (`applyAbilityEffect`). `itemManager` is created after `abilityManager`; a closure handles that.

"Allies" order: non-spectators from the lobby, fighting first, then downed, ties by lobby order; get the states from `combatManager.getCombatState(lobbyId).players`.

### Coded refusals and toasts

**Server** (`websocket.ts:1379-1404`):

```typescript
      if (lobby.gamePhase !== 'battle') {
        emitGameError(socket, 'Items only usable in battle phase', { event: 'use_item', reason: 'wrong_phase' });
        return;
      }
      ...
      const result = itemManager.useItem(lobby.id, playerId, itemType as ItemType);
      if (!result.success) {
        emitGameError(socket, result.error || 'Item use failed', { event: 'use_item', reason: 'rejected' });
        return;
      }
```

`emitGameError` takes `string | GameErrorPayload` (`socketErrors.ts:52-78`), so pass `{ message, code }`. Keep `reason` within `GAME_ERROR_REASONS`.

**Client** (`GamePage.tsx:357-389`) toasts every `game_error`:

```typescript
      if (code === 'target_online') {
        toast.info(message, { id: `game-error-${code}` });
      } else if (!claimReviveRefusal(message)) {
        toast.error(message, code ? { id: `game-error-${code}` } : undefined);
      }
```

Copy the claim shape (`useReviveByTap.ts:76-96`): one function that returns true for an item code, toasts with `{ id: 'item' }`, and suppresses the generic toast. UI-SPEC requires exactly one toast.

**The `pendingItem` fix.** `useItemStore` clears it only on `item:used` / `item:effect_applied`. Copy `useAbilities.tsx`:

```typescript
    const handleGameError = () => {
      // Server rejected ability use - clear pending state
      setPendingAbility(null);
    };
    ...
    socket.on('game_error', handleGameError);
    socket.off('game_error', handleGameError);
```

Always `off` with the handler reference: a bare `socket.off('game_error')` strips the others (`GamePage.tsx:452-457`). Success toasts follow `useAbilities`' `toast(..., { duration: 2500, id })`.

### `useItemStore.tsx` display map

```typescript
  const displayInfo: Record<ItemType, Omit<ItemDisplayInfo, 'name' | 'description'>> = {
    heal_potion: { icon: '💚', color: 'text-green-400', borderColor: 'green-500' },
```

Four new entries fail the type check until added. Store whole class names (`border-...`), as `ActionButtons.tsx` does:

```typescript
// Whole class names, so Tailwind finds them.
const ITEM_BORDERS: Record<ItemType, string> = {
  heal_potion: 'border-green-500/80',
```

`ItemBar.tsx` builds `border-${info.borderColor}` at run time; fix it while there.

### Phone Items button (`ActionButtons.tsx`)

**Analog:** `ItemButtons` (lines ~98-125):

```typescript
      <RoundButton
        key={itemType}
        label={`${name}, ${count} left`}
        borderColor={ITEM_BORDERS[itemType]}
        disabled={disabled}
        onClick={() => { onPress(name); if (!disabled) sendItem(itemType); }}
        onHold={held => onTip(held ? { name, description } : null)}
      >
        <span className="pa-item-icon" aria-hidden="true">{icon}</span>
        <span className="pa-item-count" aria-hidden="true">x{count}</span>
      </RoundButton>
```

Keep the `group('item-bar', ...)` wrapper (tutorial target). The sideways two-row layout is in `phone-actions.css` (`.pa-buttons`, `.pa-group` at lines ~54-60). `RoundButton` is in `AbilityButton.tsx:~55-100`; it may need `aria-haspopup` passed through.

### Phone Items panel (new dialog sheet)

**Analog:** `phone/EveryoneList.tsx`, whole file shape:

```typescript
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const shownPhase = useRef(gamePhase);
  useEffect(() => {
    if (shownPhase.current === gamePhase) return;
    shownPhase.current = gamePhase;
    onOpenChange(false);
  }, [gamePhase, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Party</DialogTitle></DialogHeader>
        <DialogBody><ul className="ph-list">...</ul></DialogBody>
      </DialogContent>
    </Dialog>
  );
```

- `ActionButtons` returns null outside battle and before voting, so decide where the dialog is mounted; a panel that must close on phase change should not rely on unmounting alone.
- Focus return and `onCloseAutoFocus`: `GameMenu.tsx:99-112`. `e.currentTarget.focus({ preventScroll: true })` before opening: `GameMenu.tsx` `MenuButton` (iOS does not focus tapped buttons).
- Double-tap guard: `lib/utils/ignoreTaps.ts` exports `DOUBLE_TAP_GUARD_MS` and `ignoreTapsBriefly()`; it lets keyboard clicks through (`detail === 0`), which is the rule the row guard needs.
- Rows: reuse the `Row` layout of `YourButtons.tsx` (icon, `.pa-row-name`, effect line).

`YourButtons.tsx` maps `ITEM_TYPES` with `x{count}`; change to held items only, with the empty line.

### `combat/ItemBar.tsx` (desktop)

Current container `flex gap-2 items-center` with `data-hint-target="item-bar"`, 56px `w-14 h-14` buttons with `title`. Mounted at `BattleScreen.tsx:415-420` inside `absolute top-72 left-6 z-40 pointer-events-auto` with `data-no-shoot` (keep it). Return `null` when nothing is held. Use `aria-disabled` rather than `disabled` for unavailable cells, so a click can show the reason.

### Exposed indicator (`BossDisplay.tsx`)

**Analog:** `SlowedChip` (lines 36-71):

```typescript
  const effects = useGameState(s => s.activeEffects[BOSS_EFFECT_KEY]);
  const [now, setNow] = useState(() => Date.now());
  const slow = effects?.find(e => e.effectType === 'attack_slow');
  useEffect(() => {
    if (!slow) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), SLOW_TICK_MS);
    return () => clearInterval(id);
  }, [slow]);
  ...
      <span className="sr-only" aria-live="polite">{live ? `Boss slowed for ...` : ''}</span>
      {live && (
        <span data-testid="boss-slowed-chip" role="img" aria-label={`Boss slowed, ${secs}s left`}
          className="inline-block whitespace-nowrap bg-black bg-opacity-70 border-2 border-indigo-300 rounded px-2 py-1 text-indigo-100"
          style={{ fontFamily: '"Press Start 2P", monospace', fontSize: '0.75rem' }}>
```

Two mount points (lines 412-426 and 458-471), each `<div className="flex items-center justify-center gap-2">` with the 300px `HealthBar` wrapper then `<SlowedChip />`. UI-SPEC: put both chips in an absolutely positioned column so the bar does not shift, and add the outline to the wrapper.

### Phone: `WarningLine.tsx` and `PhoneBossArea.tsx`

`useSlowed` (lines 9-30) is the hook to copy (or generalise by effect type, and share with the chips). Priority chain ends:

```typescript
  } else if (slowed) {
    text = `Slowed ${slowed.secondsLeft}s`;
    color = '#c7d2fe';
  }
```

Exposed and Slowed share this branch in two colours, so `text` needs to become a node. Outline goes on the wrapper of `PhoneBossArea.tsx:189` `<HealthBar ... />`. `bossMechanicsUi.ts` `EFFECT_UI` (glyph, label, caption, color) is the place for an `exposed` entry; its key type is `PlayerDebuffType | 'phased_out'`.

### Combo (`shared/comboTypes.ts`)

```typescript
  {
    id: 'crushing_assault',
    name: 'Crushing Assault',
    description: 'Tank opens enemy defenses, DPS delivers devastating blow',
    triggers: [
      { classA: 'warrior', classB: 'rogue', requireBothClasses: true },
      { classA: 'oathbreaker', classB: 'monk', requireBothClasses: true },
    ],
    damageMultiplier: 1.6,
    cooldownMs: 20000,
    baseDamage: 130,
    visualEffect: 'shatter_impact',
  },
```

Append `field_upgrade` last with three triggers (`artificer` + `rogue` / `monk` / `warrior`). `ComboManager.checkComboTriggers` takes the first match only (lines 130-139), so existing combos keep priority. Window is 3s.

### `classMoves.ts`, `ClassMoveFx.tsx`, `throwArt.ts`

```typescript
export type ItemFate = 'bounce' | 'burn' | 'light' | 'slip' | 'pin' | 'consume' | 'puddle';
...
  warrior: { cell: { row: 3, col: 2 }, faces: 'right', effect: 'shield', fate: 'bounce' },
```

- `EffectId` union (`throwArt.ts:18-30`): add `'claw'`; `EFFECT_ART: Record<EffectId, PixelGrid>` (line 252) then requires the grid. Grids are 16 rows of 16 chars built with `grid(...)`; `PALETTE` (line 35) and `KEYS` (line 65) get copper and teal.
- `FATES: Record<ItemFate, ...>` (`ClassMoveFx.tsx:~118`) requires `toss`. Analog for "held, then lifted": `light` (a `y` track); for "a second piece moving with the item": `pin`.
- `animation()` takes ms keyframes over `MOVE_MS` (700, `THROW_TIMING.blockMoveMs`), matching the UI-SPEC timing table. Helpers `step`, `fade`, `appearThenFade`, `shownUntil`.
- **Claw is owned by the fate, like the arrow.** `const drawnByFate = !reduced && move.fate === 'pin' && move.effect === 'arrow';` covers full motion and Low quality; extend it to `toss`/`claw`. Under reduced motion the generic effect still is drawn, but `items` is `[]`, which gives the required still; its position is `atItem(move.effect) ? stop : centre`, so add `claw` to `atItem` or place it explicitly.
- Mirroring: `flip` currently lists `arrow` and `shield`; the claw needs the same side handling.
- `effect` piece is clipped to the avatar box already.

### Avatar pickers

`phone/AvatarGrid.tsx` maps `Object.keys(AVATAR_CLASSES)` inside a Radix `RadioGroup` (arrow keys already work); only the doc comment and CSS change. `phone-avatar.css:106-125` (`repeat(5, minmax(56px, 1fr))`, `min-width/height: 56px`) and `:225-227` (`width: clamp(312px, 46vw, 376px)`) become the flex-wrap layouts in UI-SPEC. Desktop: `AvatarSelection.tsx:97-124`, `.avatar-selection-grid` (grep `client/src` CSS for its `repeat(5, 1fr)`; `retro.css` only animates it). Image fallbacks draw white on the class colour, so placeholder PNGs are required (teal fails contrast).

### `DownedOverlay.tsx`

```typescript
const HEALER_NAMES = Object.values(AVATAR_CLASSES).filter(c => c.role === 'healer').map(c => c.name);
...
          <div className="text-gray-300 text-xs">
            A healer can revive you: {joinWithOr(HEALER_NAMES)}
          </div>
```

`compact` is the phone variant. "Someone already revived sees only the healer line" needs a new prop: the component gets only `reviveEndsAt` and `compact`, so check whether the client tracks `hasBeenRevived`.

### Simulator and boss HP

- `bossHp.ts:34-45` `CLASS_DPS`: "measured solo with the fight simulator ... across three bosses x four seeds, Master mastery tier". A solo Artificer score ignores Exposed's party boost (CONTEXT code insights).
- `MEDIAN_DPS` (`:68-69`) shifts with an 11th entry.
- `sim/parties.ts`: `randomParty` shuffles all class ids, so random mixes change. `golden.test.ts` uses `BALANCED_PARTIES` only: **do not edit those lists and do not re-record the table** ("do not re-record this table to make a refactor pass"). If an Artificer party is wanted in the report, add it separately.
- `simPlayer.ts:57-58, 78` uses both ability ids for every class via `abilityManager.useAbility`, so Weak Point is simulated through `createCombatEffectDeps`; Supply Drop does nothing there (items excluded, `runFight.ts:9-13`). Update that excluded list's wording if needed.

### Art scripts

`scripts/art/prepare_boss_art.py` for conventions: run as `python -I`, `site.addsitedir(site.getusersitepackages())`, `--kind/--in/--out`, magenta keying (`magenta_mask`, `background_mask`), input never written, exit 1 on a broken limit, Pillow not a project dependency. A 4 x 4 sheet must be keyed **without** the boss crop-and-recentre step, which would break the cell grid. `boss-approval-sheet.ts` for the self-contained HTML approval page (`npx tsx ... --images <folder> --out <sheet.html>`).

## Shared Patterns

### Injected, optional dependencies
**Source:** `AbilityManagerDeps` (`AbilityManager.ts:28-39`), `CombatManagerDeps` (`CombatManager.ts:47-84`)
**Apply to:** every new manager hook. Production and the simulator build effect deps in one place (`createCombatEffectDeps`).

### Server decides, client mirrors
**Apply to:** items and Supply Drop. The server refuses and sends the sentence; the client may show the same shared sentence early.

### Lobby-wide events, client filters by player
**Source:** `useItemStore.handleItemUsed` (`currentPlayer && playerId === currentPlayer.id`)
**Apply to:** every new item and cooldown handler.

### Phase-change closes phone dialogs
**Source:** `EveryoneList.tsx:36-42`, `TicketDetails.tsx:35-40`

### Reduced motion
**Source:** `ClassMoveFx` `reduced` / `lowQuality` props; `html[data-animations="reduced"]` in CSS
**Apply to:** count pulse, dialog, claw.

## No Analog Found

| File / behaviour | Role | Data Flow | Reason |
|---|---|---|---|
| Supply Drop distribution | service | batch | No ability acts on inventory or picks allies by it |
| Item count pulse (1.15 in 200 ms) | component | event-driven | Nothing animates on a count rise; use a CSS transition with the reduced-motion guard |
| Live announcement "You got a Bomb" | component | event-driven | `useSpokenOnce` (`AbilityBar.tsx`, used at `ActionButtons.tsx`) is the nearest |
| Sprite sheet cleanup | utility | file-I/O | No script keys a 4 x 4 sheet; adapt `prepare_boss_art.py` |

## Metadata

**Analog search scope:** `shared/`, `server/domains`, `server/events`, `server/sim`, `server/websocket*.ts`, `client/src` (game components, phone, simple/table, stores, hooks, socket), `scripts/`
**Pattern extraction date:** 2026-12-31
