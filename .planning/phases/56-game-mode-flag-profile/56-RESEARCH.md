# Phase 56: Game Mode Flag & Profile - Research

**Researched:** 2026-12-17
**Domain:** Server game-mode seam (EstimationManager/CombatManager wiring), socket contract, React client screen routing
**Confidence:** HIGH (everything below was read from the current tree on 2026-12-17; no external libraries are involved)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Interim Simple screen (until Phase 57 replaces it)**
- **D-01:** Build a new minimal Simple screen and mount it from `GamePage` when `currentLobby.gameMode === 'simple'` and the phase is not `lobby`. Do **not** add Simple branches inside `BattleScreen`. Phase 57 swaps the middle of this screen for the round table.
- **D-02:** Layout:
  - **Top:** the current ticket card, in the place the boss card takes in Battle. It shows the title, the Jira key or link when there is one, and "Ticket N of M".
  - **Middle:** the existing card deck (`ScoreSubmission`) and the existing voted/waiting indicators (`hasSubmittedScore`) as a simple list or grid. No new vote-status design.
  - **Backdrop:** the tavern.
- **D-03:** Reveal, discussion and the end screens reuse the existing components:
  - **Reveal and discussion:** `Discussion` and its vote grid.
  - **End screens:** the Phase 55 shared `endScreens/` (`VictoryScreen`, `TicketCompleteScreen`, `GameOverScreen`) with **no Battle slot props passed**.
- **D-04:** No avatar movement in Simple rounds: no `PlayerController`, no D-pad, no `useLobbyMovement`.
- **D-05:** None of the following mount in Simple:
  - boss UI (`BossDisplay`)
  - `AbilityBar`, `ItemBar`, `PlayerHUD` combat parts
  - `DownedOverlay`, `CountdownOverlay` team-attack visuals
  - combo notifications
- **D-06:** Spectators see the same screen (ticket card and who-has-voted list) but **no card deck**. They have no boss to heal and no minions to spawn. Their seat at the table comes in Phase 57.
- **D-07:** Music: keep the tavern/lobby track through Simple rounds, not battle music.
- **D-08:** Phones: usable, not polished. Stacked layout that works in portrait and landscape, 44px tap targets, reusing the card deck's existing mobile styles.
- **D-09:** Host controls: every estimation control Battle has (force reveal, finalize estimate, next ticket, end session), minus anything combat.

**Mode picker & badge**
- **D-10:** The host picks the mode in two places:
  - a **"Game Mode" section at the top of the Lobby Settings dialog**;
  - a **Battle | Simple toggle beside the mode badge in the lobby header**, so the host doesn't have to open the dialog. Only the host sees the toggle.
- **D-11:** Remember the host's last-used mode with the other presets in `LobbySettingsStorage` (localStorage) and send it at lobby creation (`initialSettings`), the same way timer/Jira/scale presets work. A fresh browser defaults to **Battle**.
- **D-12:** Everyone sees a **badge under the lobby name**: "Battle" or "Simple" (with the suggested icons), plus a **one-line hint** (e.g. Simple: "No boss: just estimate together."). It must be visible on phones too.
- **D-13:** When the host switches mode, **every player gets a toast** (e.g. "Host switched to Simple mode") and the badge updates.

**Switching rules**
- **D-14:** The server accepts a mode change only from the host and **only while `gamePhase === 'lobby'`**. So the mode:
  - locks once the first ticket starts;
  - unlocks whenever the lobby is back in the lobby phase: return to lobby, `restart_game`/`abandonQuest`, or a new game.
- **D-15:** If a change is attempted outside the lobby phase, the server rejects it with a typed `game_error`. The client also disables the control, but the server check is the authority.
- **D-16:** A mode switch **clears every player's Ready flag**. The toast tells players why.
- **D-17:** While locked, the Game Mode control **stays visible but disabled**, with a reason line ("Locked until the game ends"). This matches how scale and auto-advance already disable outside the lobby.
- **D-18:** Non-hosts see **only the badge and hint**. In the settings dialog the Game Mode section is read-only for them, like the other sections.

**Simple rewards & stats**
- **D-19:** **No per-ticket combat item drops** in Simple. Skip `onDiscussionEndedItems` (`server/domains/index.ts` ~L358) for Simple lobbies.
- **D-20:** **No combo / consensus ultimate** in Simple: no callout and no attack. `ComboManager.handleFullConsensus` bails without combat. The consensus itself and its XP still count.
- **D-21:** The Simple end-of-session summary shows **estimation stats only**: votes, consensus count and voting speed. It hides damage, bosses defeated, revives, deaths and items. Use the Phase 55 neutral core with no Battle slot. Phase 57 adds Simple flavour.
- **D-22:** Lifetime/account progress counts **the same as Battle, minus combat**. Account XP, class mastery XP, votes and consensus accrue. Combat totals (damage, bosses) just don't move. **No separate "Simple games played" counter.**

**Carried forward (already locked)**
- Battle is the default mode, and only the host can change it (PROJECT.md, SIMPLE-01).
- Class mastery XP counts in Simple (SIMPLE-08), even though mastery effects only matter in Battle.
- Simple reuses the existing server phase strings (`lobby -> battle -> reveal -> discussion -> next_level -> ... -> victory`). `'battle'` means "round in progress" in Simple. Don't rename it; add a code comment.
- Simple must never instantiate a boss or combat state ("no hidden combat underneath", FEATURES research anti-feature).

### Claude's Discretion
- Wire shape:
  - whether `Lobby.gameMode` is optional (`undefined` = battle, the research default) or required (the pitfalls doc's preference, for compile-checked builders);
  - whether the change travels on a new `update_game_mode` event plus `session:settings_updated`, or on a dedicated event.

  Pick whichever gives tsc coverage of every hydrate builder and keeps Redis-cached lobbies valid.
- `GameModeProfile` file layout and naming (research suggests `server/domains/modes/{index,battleProfile,simpleProfile}.ts`, typed `Record<GameMode, GameModeProfile>`).
- How combat-only events are rejected: research suggests one `COMBAT_ONLY_EVENTS` set checked in the `on()` wrapper, rejected silently.
- Defence in depth at the XP layer (drop `boss_damage`/`revival` sources for Simple lobbies) and a `stopAllTimers`-style call on mode change.
- Exact badge and hint copy, icons, and the toggle's visual style, within the existing retro UI.
- Whether the who-has-voted list on the interim screen is a list or a grid.

### Deferred Ideas (OUT OF SCOPE)
None. The items under "Not in scope" in CONTEXT.md are already planned for Phases 57-58: the round table, seats, face-down cards and flip (57); throwing (58); Simple voting timer and auto-reveal settings SIMPLE-09/10 (57); Simple flavour in the Phase 55 end-screen slots (57); phone polish beyond "usable" SIMPLE-11 (57).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| SIMPLE-01 | Host can switch a lobby between Battle and Simple in lobby settings before the first ticket starts; every player sees the current mode; locked once the game starts | `Lobby.gameMode` rides every full-lobby hydrate for free (Section "Hydrate paths"); `update_game_mode` handler + `SessionManager.updateGameMode` (host/lobby-phase check); `session:settings_updated` + `session:player_ready_changed`; `create_lobby` schema + `LobbySettingsStorage` + `CreateLobbyOptions`; Lobby header badge/toggle + dialog section |
| SIMPLE-02 | In a Simple lobby no boss appears and no combat timers, combat events or combat-only XP happen on any ticket | `GameModeProfile` (Simple `onRoundBegin` = clean up any stale combat state, create nothing); the two `lobby.boss` guards in `EstimationManager` that would otherwise stall Simple; `COMBAT_ONLY_EVENTS` guard in `on()`; ComboManager/Item/`endBattleIfPartyDown` guards |
| SIMPLE-08 | Voting, consensus and participation XP, class mastery XP and lifetime stats count in Simple; combat-only XP does not | Vote/consensus XP subscribers (`ProgressionManager`, `ClassMasteryManager`, `StatsTracker`) listen only to `estimation:vote_cast` / `estimation:full_consensus_reached` and have no combat dependency; combat XP sources only fire from `combat:*` events that cannot occur with no `CombatState` |
</phase_requirements>

## Summary

The reward side is already decoupled from combat, as the milestone research predicted: vote XP, consensus XP, class-mastery XP and `StatsTracker` totals all hang off `estimation:vote_cast` and `estimation:full_consensus_reached` and never read combat state. So SIMPLE-08 needs only a test, not code. The real work is making the **estimation flow survive having no boss**, and making sure **no stale or hidden combat state can wake up** in a Simple lobby.

Four findings from the current tree change the plan compared with the milestone research. (1) `EstimationManager.closeTicket` (L262) and `evaluateDiscussion` (L469) both require `lobby.boss`. A Simple lobby has no boss, so as written it could never close a ticket and never auto-advance. These two guards must become `lobby.boss || isSimpleMode(lobby)`; two existing Battle tests pin the no-boss refusal and must stay green. (2) Combat state is never cleaned up on `return_to_lobby` or `abandonQuest` (only `lobby_destroyed` and the next `initializeCombatForTicket` call `combatManager.cleanupLobby`). A lobby that played Battle and is then switched to Simple still holds a live `CombatState`, so `CombatManager.handleVoteCast`/`handleFullConsensus` would start boss loops and a team-attack countdown. The mode switch and `simpleProfile.onRoundBegin` must both call `combatManager.cleanupLobby`. (3) `ComboManager.handleFullConsensus` emits `combo:consensus_ultimate` even with no combat (`applyComboMultiplier` is a null-safe no-op, but the emit is unconditional), so D-20 needs a real `hasCombat` guard. (4) The client has several tests that constrain the interim screen (see Pitfalls 8-10).

Every lobby hydrate path ships the whole live `Lobby` object (create response, `lobby_joined`, `lobby_sync`, `reconnect_response.lobbySync`, `system:full_state`, `session:game_reset`, `quest_abandoned`), so a `gameMode` field on `Lobby` reaches every client including reconnects with no per-path work. The Redis lobby cache is write-only (`cacheLobby` is called, nothing ever reads it back), so a **required** `gameMode: GameMode` is safe at runtime. Required is recommended: `SessionManager.createLobby` is the only production `Lobby` literal and only two test files build full literals.

**Primary recommendation:** Add a required `Lobby.gameMode`, one host/lobby-phase-guarded `update_game_mode` event answered by `session:settings_updated {gameMode}` plus `session:player_ready_changed` for each cleared player, a `GameModeProfile` registry wired into the existing `deps.battle` seam, a single `COMBAT_ONLY_EVENTS` guard in `on()`, boss-optional guards in `EstimationManager`, and a new `SimpleScreen` (outside `endScreens/`, no `TavernScene` import, no `BattleScreen` edit) mounted from `GamePage` ahead of the `isBattleUnmounting` branch.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Mode value, host-only + lobby-phase-only switch | API / Backend (SessionManager + socket handler) | Browser (disabled control as UX only) | D-15: the server check is the authority |
| "No boss / no combat state" in Simple | API / Backend (profile on the EstimationManager seam) | - | Prefer "never initialised" over "muted" (Pitfall 1) |
| Combat-only event rejection | API / Backend (`on()` wrapper) | - | One guard, not nine |
| Mode delivery to every client incl. reconnect | API / Backend (live `Lobby` object in every hydrate) | Browser store (`setLobby`) | Mode must come from the server, never derived from "is there a boss" |
| Ready clear on switch | API / Backend (mutate + emit) | Browser (existing `player_ready_changed` handler) | Server state is the truth |
| Mode picker, badge, hint, toast | Browser / Client | - | Presentation only |
| Remember last mode | Browser (localStorage) | Backend validates on `create_lobby` | Same path as timer/Jira/scale presets |
| Interim Simple screen | Browser / Client | - | Plain DOM; no WebGL, no combat widgets |
| XP / stats in Simple | API / Backend (existing event subscribers) | - | Already mode-neutral; test only |
| Simple end-of-session summary | Browser (SimpleReport slot) | Backend (existing `stats:session_summary`) | Server keeps sending all fields; client hides combat ones |

## Standard Stack

No new packages. Everything is the existing stack. [VERIFIED: codebase grep]

### Core (already installed, versions not changing)
| Library | Purpose | Use in this phase |
|---------|---------|-------------------|
| socket.io (server + client) | Transport | New `update_game_mode` event; `session:settings_updated` payload extended |
| zod | Contract validation (`shared/socket-schemas.ts`) | `GameModeSchema`, `UpdateGameModePayloadSchema`, `CreateLobbyPayloadSchema.initialSettings.gameMode` |
| zustand (`useGameState`) | Client store | `setLobby` already carries whole lobby |
| vitest + @testing-library/react (happy-dom) | Tests | Config: `vitest.config.ts`, include `client/src`, `server`, `shared` |
| sonner | Toasts | Mode-switch toast |
| framer-motion / existing `RetroButton`, `RetroCard` | UI | Badge, toggle |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Extending `session:settings_updated` with `gameMode` | New `session:game_mode_changed` event | Dedicated event needs a new `ServerToClientEvents` entry, handler and test for no extra safety. Extending `settings_updated` reuses `registerSyncedLobbyHandler` and the seq guard. **Use the extension.** |
| Required `Lobby.gameMode` | Optional, `undefined` = battle | Optional compiles everywhere but hides missed builders (Pitfall 2 in PITFALLS doc). Redis is write-only, so required is safe. **Use required.** Read it through `isSimpleMode(lobby)` so legacy fakes with `undefined` behave as Battle. |

**Installation:** none.

## Package Legitimacy Audit

No external packages are installed or recommended by this phase, so slopcheck does not apply.

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
Host client                                  Server                                         Other clients
-----------                                  ------                                         -------------
LobbyCreation / RoomJoin
  initialSettings{gameMode} ---create_lobby--> zod CreateLobbyPayload (gameMode) -> SessionManager.createLobby
                                                  lobby.gameMode = options.gameMode ?? 'battle'
Lobby header toggle / Settings dialog
  emit update_game_mode{gameMode} -----------> on() wrapper: rate limit -> zod -> (COMBAT_ONLY guard n/a)
                                                  handleUpdateGameMode
                                                    SessionManager.updateGameMode(playerId, mode)
                                                      canPerform(lobby_settings)? else PlayerNotHostError
                                                      gamePhase==='lobby'? else game_error code 'game_mode_locked'
                                                      same mode -> no-op
                                                      set lobby.gameMode, clear isReady (collect cleared ids)
                                                    if mode==='simple': combatManager.cleanupLobby(lobbyId)
                                                    emitFineGrained session:settings_updated {gameMode} ------> registerSyncedLobbyHandler merges gameMode
                                                    emitFineGrained session:player_ready_changed x cleared ---> existing handler (+ must sync currentPlayer)
                                                                                                             GamePage plain listener -> toast
start_battle -> handleStartBattle -> gameState.startBattle -> estimationManager.beginRound(lobbyId,0)
                                                  reset votes, arm voting timeout (estimation timer, both modes)
                                                  deps.battle.onRoundBegin(lobby, i)   <== GameModeProfile seam
                                                     battle: createBoss + initializeCombatForTicket (today's code)
                                                     simple: combatManager.cleanupLobby(id); NO boss, NO combat
                                                  io.emit battle_started {lobby, boss: undefined in Simple}
submit_score -> castVote -> estimation:vote_cast -> ProgressionManager/ClassMastery/StatsTracker (vote XP, stats)
all voted -> revealRound -> phase 'discussion' -> estimation:full_consensus_reached
                                                     -> Progression/ClassMastery/Stats (consensus XP)  [unchanged]
                                                     -> ComboManager.handleFullConsensus  bails if !hasCombat
                                                     -> CombatManager.handleFullConsensus  no-op (no CombatState)
evaluateDiscussion: teamsAgree && (boss || simple) && autoAdvance -> countdown -> closeTicket
closeTicket: (boss || simple) guard -> estimation:discussion_ended -> onDiscussionEndedItems skips Simple
                                                  deps.battle.onTicketClosed: battle = defeat boss + precreate next; simple = no-op
                                                  session:phase_changed (next_level | victory)
Reconnect: reconnect_with_token -> lobby_sync / reconnect_response / system:full_state all carry live Lobby -> gameMode
GamePage: phase in battle|scoring|reveal|discussion && gameMode==='simple' -> <SimpleScreen/> (before isBattleUnmounting branch)
```

### Recommended Project Structure
```
shared/
  gameMode.ts                      # GAME_MODES, GameMode, DEFAULT_GAME_MODE, isSimpleMode(lobby), COMBAT_ONLY_EVENTS (names only)
  gameEvents.ts                    # Lobby.gameMode (required); ClientToServerEvents.update_game_mode; settings_updated payload; create_lobby initialSettings.gameMode; battle_started boss optional
  socket-schemas.ts                # GameModeSchema, UpdateGameModePayloadSchema, registry entry, CreateLobby initialSettings
server/
  domains/modes/index.ts           # GameModeProfile interface, createModeProfiles(deps): Record<GameMode, GameModeProfile>
  domains/modes/battleProfile.ts   # today's onRoundBegin/onTicketClosed bodies moved verbatim from domains/index.ts
  domains/modes/simpleProfile.ts   # cleanup stale combat; no boss; onTicketClosed no-op
  domains/index.ts                 # deps.battle delegates to profiles; onDiscussionEndedItems skips Simple; ComboManager hasCombat dep
  domains/SessionManager.ts        # CreateLobbyOptions.gameMode; createLobby sets it; updateGameMode()
  domains/EstimationManager.ts     # boss guards become (boss || isSimpleMode)
  domains/ComboManager.ts          # hasCombat dep; bail before consensusUsed guard
  gameState.ts                     # endBattleIfPartyDown: return false for Simple
  websocket.ts                     # WS_RATE_LIMITS entry; COMBAT_ONLY guard in on(); on('update_game_mode')
  websocket.handlers.ts            # handleUpdateGameMode (testable, like the estimation handlers)
client/src/
  lib/utils/lobbySettingsStorage.ts       # gameMode in presets, validateSettings, cookie fallback
  lib/socket/eventHandlers.ts             # settings_updated merges gameMode; player_ready_changed also updates currentPlayer
  components/game/GameModeBadge.tsx       # badge + hint + host toggle (used by Lobby header)
  components/game/LobbySettingsDialog.tsx # "Game Mode" section first
  components/game/simple/SimpleScreen.tsx # interim screen (NOT in endScreens/, no TavernScene import)
  components/game/simple/SimpleReport.tsx # estimation-only summary slot
  components/game/simple/useLobbyTheme.ts # shared lobby-music hook (also used by Lobby.tsx)
  pages/GamePage.tsx                      # Simple branch + toast listener
```

### Pattern 1: GameModeProfile on the existing seam
**What:** `EstimationManagerDeps.battle.{onRoundBegin,onTicketClosed}` already exists (Phase 53). Keep `EstimationManager` ignorant of combat; make the production wiring in `server/domains/index.ts` delegate by mode.
**When to use:** all round-start and ticket-close mode behaviour.
```typescript
// server/domains/modes/index.ts (sketch)
export interface GameModeProfile {
  readonly id: GameMode;
  readonly usesCombat: boolean;
  onRoundBegin(lobby: Lobby, ticketIndex: number): void;
  onTicketClosed(lobby: Lobby, info: { hasNext: boolean }): void;
}
export function createModeProfiles(d: ModeProfileDeps): Record<GameMode, GameModeProfile> {
  return { battle: createBattleProfile(d), simple: createSimpleProfile(d) }; // Record => a 3rd mode is a tsc error
}
// server/domains/index.ts
const profiles = createModeProfiles({ combatManager, countActiveParticipants });
battle: {
  onRoundBegin: (lobby, i) => profiles[lobby.gameMode ?? 'battle'].onRoundBegin(lobby, i),
  onTicketClosed: (lobby, info) => profiles[lobby.gameMode ?? 'battle'].onTicketClosed(lobby, info),
},
```
The `?? 'battle'` lives in ONE helper (`getModeProfile`), so test fakes with no `gameMode` stay Battle. `simpleProfile.onRoundBegin` must: `combatManager.cleanupLobby(lobby.id)` (kills stale timers), `lobby.boss = undefined`, and **not** set `battleModifier`/`battleStartTime` or call `initializeCombatForTicket`. Add the comment that `'battle'` means "round in progress" in Simple.

Source for the seam: `server/domains/EstimationManager.ts` L69-75, L248, L325; `server/domains/index.ts` L175-199 [VERIFIED: codebase].

### Pattern 2: One combat-only guard in `on()`
Add after payload validation in the `on()` wrapper (`server/websocket.ts` ~L325), before the handler:
```typescript
if (COMBAT_ONLY_EVENTS.has(event as string)) {
  const lobby = socket.data.lobbyId ? sessionManager.getLobby(socket.data.lobbyId) : undefined;
  if (isSimpleMode(lobby)) { socketLogger.debug({ event }, 'Combat-only event dropped in Simple lobby'); return; }
}
```
`COMBAT_ONLY_EVENTS` (verified names in `ClientToServerEvents`, `shared/gameEvents.ts` L296-389): `attack_boss`, `boss_damage_player`, `player_projectile`, `attack_player`, `heal_party`, `revive_start`, `attack_minion`, `use_ability`, `use_item`, `player_pos`, `player_jump`, `battle_emote`. Keep `player_charge`, `lobby_*`, `toggle_ready`, `youtube_*` (lobby-phase/audio features). `battle_emote` is included because Simple has no avatar positions (D-04); Phase 57/58 can remove it when the table needs emotes. Typed as `ReadonlySet<keyof ClientToServerEvents>` so a typo is a tsc error. Silent drop matches the existing cosmetic-relay drop in `player_projectile`; no `game_error` toast spam.

### Pattern 3: Switch handler (testable, mirrors estimation handlers)
Put `handleUpdateGameMode(socket, data, deps)` in `server/websocket.handlers.ts` so tests need no live Socket.IO (same shape as `handleFinalizeEstimate`). Flow: identity from `socket.data.playerId` only; `sessionManager.updateGameMode(playerId, mode)` throws on non-host (`PlayerNotHostError`) and on non-lobby phase (`SessionError('GAME_MODE_LOCKED', ...)`); on success emit the settings event and ready-clears. Rejection: `emitGameError(socket, { message: 'The game mode is locked once the game starts.', code: 'game_mode_locked' }, { event: 'update_game_mode', reason: 'rejected' })` (`game_error` already has optional `code`, `shared/gameEvents.ts` L440). Do **not** copy `update_estimation_settings`: it has no server phase check (client-only guard in `Lobby.tsx` L953).

### Pattern 4: Boss-optional estimation guards
```typescript
// EstimationManager.closeTicket (L262) and evaluateDiscussion (L469)
if (!lobby || (!lobby.boss && !isSimpleMode(lobby)) || !lobby.currentTicket || ...) return false;
```
Battle behaviour (and the two tests at `EstimationManager.test.ts` L932-939 and L1426-1431) is unchanged because fakes have no `gameMode`.

### Pattern 5: Client routing
In `GamePage.renderGamePhase`, for `['battle','scoring','reveal','discussion']`, check Simple **before** the `isBattleUnmounting` block and key it `simple-${phase}-${currentTicketId}`. `requestBattleRemount()` (store, fired on entry to `'battle'` and on `session:ticket_advanced`) sets `isBattleUnmounting` for 100 ms; without the ordering the "Entering Battle... Preparing combat systems" splash flashes in Simple. The store flags can keep toggling harmlessly because `BattleScreen` is not mounted. `SimpleScreen` is `lazy()` like the other screens, inside the same `Suspense` + `ErrorBoundary` pattern (`resetKey={phase}`).

### Anti-Patterns to Avoid
- **`if (simple)` sprinkled through `CombatManager`/handlers** (Pitfall 1). Only the profile, the `on()` guard, and the four named guards below.
- **Branches inside `BattleScreen`** (D-01) and **any `case 'victory'` etc. in it** (`noEndScreensInBattle.test.ts`).
- **Deriving mode client-side from `lobby.boss`**. Always read `lobby.gameMode`.
- **A `?? 'battle'` fallback scattered across the client.** One helper `isSimpleMode`/`getGameMode`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Host/co-host permission | inline `hostId ===` | `canPerform(lobby, playerId, 'lobby_settings')` (server) / `useCanPerform` (client) | `lobbyPermissions.static.test.ts` forbids `isHost` in `Lobby.tsx` and `LobbySettingsDialog.tsx` |
| Event contract coverage | manual lists | `ClientEventSchemas ... satisfies Record<keyof ClientToServerEvents, ZodTypeAny>` | adding the event without a schema is a tsc error |
| Per-lobby ready clearing on the wire | a new event | `session:player_ready_changed` per cleared player | CONTEXT Established Patterns; client handler exists |
| Lobby-wide settings merge on the client | custom store code | `registerSyncedLobbyHandler(socket, 'session:settings_updated', ...)` | seq guard + missed-event replay |
| Session stats card | new card | `SessionStatsCard` + a `showCombat` prop (default true) | avoids a second stats layout |
| Abandon confirmation | new modal | `AbandonQuestModal` (`components/game/AbandonQuestModal.tsx`) | same copy and behaviour as Battle's HUD |

## Runtime State Inventory

Not a rename/refactor phase. Not applicable. One runtime-state concern is real and covered in Pitfall 2: **stale `CombatManager` state, `ItemManager`/`EffectStore`/`AbilityManager` per-lobby state survive `return_to_lobby`/`abandonQuest`.**

## Common Pitfalls

### Pitfall 1: Simple can never close a ticket (hidden `lobby.boss` dependency)
**What goes wrong:** `closeTicket` returns false when `!lobby.boss` (L262); `evaluateDiscussion` only starts the auto-advance countdown when `lobby.boss` is truthy (L469). In Simple the discussion phase is reached, then nothing advances; `advancePhaseNow` and `finalize_estimate` also fail through `closeTicket`.
**Why:** Phase 53 deliberately kept "a lobby without a boss never closes" as characterization.
**How to avoid:** Pattern 4. Add a Simple multi-ticket test (see Validation). Keep the two existing no-boss tests (Battle) green.
**Warning signs:** test stuck in `discussion`; `closeTicket skipped` not logged because the guard returns silently.

### Pitfall 2: Stale `CombatState` wakes up after a Battle -> Simple switch
**What goes wrong:** `returnToLobby`/`abandonQuest` clear `lobby.boss` but never call `combatManager.cleanupLobby`. A leftover state makes `CombatManager.handleVoteCast` start the boss attack loop and modifier loop, and `handleFullConsensus -> startCountdown` emit `combat:countdown_started` (which also arms `awaitingTeamAttack` in `EstimationManager`, then the 5 s-safety path).
**How to avoid:** `combatManager.cleanupLobby(lobbyId)` in **both** `handleUpdateGameMode` (when switching to simple) and `simpleProfile.onRoundBegin`. Test: play a Battle round, `return_to_lobby`, switch to Simple, start, run a ticket; assert `combatManager.getCombatState(id)` is undefined and zero `combat:*` events.
**Confirmed:** `cleanupLobby` callers are `bossFactory.initializeCombatForTicket`, `CombatManager.handleLobbyDestroyed`, `runFight` only [VERIFIED: grep].

### Pitfall 3: `combo:consensus_ultimate` is emitted without combat
**What goes wrong:** `ComboManager.handleFullConsensus` (L231-268) calls `applyComboMultiplier` (null-safe no-op) and then **unconditionally** emits `combo:consensus_ultimate`, which `ClientEventEmitter` bridges to the lobby (L543). A Simple lobby would get a combo callout event: violates SIMPLE-02 "no combat events" and D-20.
**How to avoid:** add `hasCombat: (lobbyId) => boolean` to `ComboManagerDeps` (wire `!!combatManager.getCombatState(id)`), bail at the top, **before** the `consensusUsed` guard so the ultimate is not "spent". Update `ComboManager.test.ts` deps factory (add the dep, default true). Also covers combos from `ability:used`.

### Pitfall 4: Item drops and party-wipe on Simple
- `onDiscussionEndedItems` (`domains/index.ts` L358) awards an item per player on every ticket close. Skip when `isSimpleMode(sessionManager.getLobby(id))`. Note `closeTicket` emits `estimation:discussion_ended` while the phase is already `next_level`/`victory`, so read the lobby, not the phase.
- `GameStateManager.endBattleIfPartyDown` (`gameState.ts` L107) is only reachable via `combat:player_downed`, `attackPlayer`, `bossDamagePlayer`, all of which need combat; but its `checkGameOver` falls back to `lobby.playerCombatStates`. Add one line: `if (isSimpleMode(lobby)) return false;` as defence in depth (cheap, matches research table).

### Pitfall 5: Contract and fixture breakage from the new field/event
- `shared/socket-schemas.test.ts` L6-8 asserts `Object.keys(ClientEventSchemas).length` equals **49** (title says 46, stale). Adding `update_game_mode` makes it 50: update the number.
- `CreateLobbyPayloadSchema.initialSettings` is a plain `z.object` (L225): unknown keys are **stripped silently**, so a client-sent `gameMode` vanishes unless the schema gains `gameMode: GameModeSchema.optional()`.
- `LobbySettingsStorage.validateSettings` rebuilds the object field by field, so `gameMode` is dropped on load unless added there **and** to `saveToCookies`/`loadFromCookies`/`clearCookies`. `LobbyCreation.tsx` L50-55 and `RoomJoin.tsx` L82-89 pass `loadSettings()` straight into `initialSettings`.
- `handleCreateLobby` casts `initialSettings as Parameters<SessionManager['createLobby']>[2]`, so `CreateLobbyOptions` needs `gameMode?: GameMode`. `createLobby` must set `gameMode: options?.gameMode ?? 'battle'`.
- Required `Lobby.gameMode`: full `Lobby` literals exist in `SessionManager.ts` (production), `server/gameState.test.ts`, `server/teamStatsManager.test.ts`; other fixtures use `as unknown as Lobby`. Run `npm run check` to find the rest.
- `battle_started` is typed `{ lobby: Lobby; boss: Boss }` but `handleStartBattle` passes `updatedLobby.boss` (undefined in Simple; JSON drops it). Change the type to `boss?: Boss` and make `GamePage.onBattleStarted` only `setBoss` when `boss` is defined (store `setBoss` is `(boss: Boss) => void`).
- `server/websocket.ts` late-join path emits `battle_started` only `if (lobby.boss)`: harmless in Simple because `lobby_joined` + `lobby_sync` already carry phase and mode.
- `scripts/ci/check-estimation-dead-paths.mjs` (`npm run lint:estimation`) forbids `createBossFromTickets` and writes to `votingStartedAt/currentScore/consensusCountdown/currentTimer` inside `server/gameState.ts`. Keep boss creation in `bossFactory`/profiles.

### Pitfall 6: Ready button does not reflect the server (pre-existing bug that breaks D-16 visibly)
`LobbyReadyButton` reads `currentPlayer.isReady`, but the only handler for `session:player_ready_changed` (`eventHandlers.ts` L224) updates `lobby.players[]` and never `currentPlayer`. Nothing else syncs `isReady` into `currentPlayer` [VERIFIED: grep of `isReady`/`player_ready_changed` in client/src]. After the switch clears Ready, the local player's own button would still show "Ready". Fix in the same handler: when `data.playerId === currentPlayer.id`, also `setPlayer({ ...currentPlayer, isReady })` (convert to `registerSyncedHandler`), and add a regression test. Confidence MEDIUM that the button is currently stale (read from code, not run); the fix is harmless either way.

### Pitfall 7: Ticket-voting timer is not a combat timer
`beginRound` arms `armVotingTimeout` in both modes (default timeout via `getVotingTimeoutMs`, `DEFAULT_VOTING_TIMEOUT_MINUTES`). That is the estimation round timer, not a combat timer, and `TimerDisplay` (only renders for `gamePhase === 'battle'` and `timerSettings.enabled`) should be mounted in the Simple screen. SIMPLE-09/10 (Simple-specific timer/auto-reveal) are Phase 57. The "no combat timers" test must therefore assert **no `CombatState` and no combat intervals**, and may allow the one estimation `setTimeout` (do not assert `vi.getTimerCount() === 0`).

### Pitfall 8: `canvasIndependence.test.ts` forbids a `TavernScene` import
`client/src/components/game/canvasIndependence.test.ts` asserts `Lobby.tsx` is the **only** importer of `TavernScene`, and bans `TavernScene`/`@react-three/*` in any file named `BossDisplay|BattleScreen|ScoreSubmission|Discussion` or containing `HealthBar` or `Vote`. `TavernScene` is only the particle-lighting WebGL canvas; the tavern look in `Lobby.tsx` is CSS layers from `/textures/tavern/{center,repeat}.png` (verified files exist in `client/public/textures/tavern/`). **Recommendation:** the Simple backdrop uses those CSS textures (or a flat dark tavern gradient) with no WebGL. This keeps the test green and avoids a second GL context on phones. Do not name a Simple component with "Vote" and import fiber.

### Pitfall 9: `noEndScreensInBattle.test.ts` constrains where new files live
Files in `client/src/components/game/endScreens/` may not contain `ScoreSubmission`, `PlayerHUD`, `EmoteModal`, `ComboNotification`, `CountdownOverlay`, `battle-screen`, `battle-mode-no-scroll`, `dangerouslySetInnerHTML`. So `SimpleScreen` (which renders `ScoreSubmission`) and `SimpleReport` go in `components/game/simple/`, not `endScreens/`. `BattleScreen.tsx` must keep `<AbilityBar />`, `useAbilitySync();`, `battle-mode-no-scroll` and gain no `case 'victory'|'next_level'|'game_over'`: **do not touch BattleScreen**. `Simple` must not apply `battle-mode-no-scroll` (it hides page scroll; Simple's stacked layout must scroll on phones).

### Pitfall 10: `battleRenderScope.test.tsx` and lazy remount
That test mounts `GamePage` with a real `BattleScreen` and counts renders. A Simple branch that reads only `s.currentLobby?.gameMode` via a primitive selector adds no re-renders for Battle lobbies. Do not subscribe `GamePage` to the whole lobby.

### Pitfall 11: Lobby music stops when the Lobby screen unmounts
`Lobby.tsx` L281-290 creates `/sounds/lobby-theme.mp3` and calls `playLobbyMusic()` only while `gamePhase === 'lobby'`, and `stopLobbyMusic()` in cleanup. So D-07 ("keep the tavern track") needs `SimpleScreen` to start it itself (a short `useLobbyTheme(active)` hook extracted from `Lobby.tsx`, used by both). It restarts from 0:00 at round start; acceptable. `BattleScreen`'s boss-music effect is unaffected because it is not mounted.

### Pitfall 12: Host controls D-09 are not all on `ScoreSubmission`/`Discussion`
Verified locations: Force Reveal in `ScoreSubmission` (host, `gamePhase === 'battle'`, L246); Advance Now and Finalize in `Discussion` (L139, L168); Next Ticket and End Session in `TicketCompleteScreen` (`proceed_next_level`, `abandon_quest`+modal). **End Session during voting/discussion exists only in `PlayerHUD`** (not mounted in Simple). `SimpleScreen` must add a host "End session" button (`useCanPerform('end_game')`) wired to `AbandonQuestModal` -> `emit('abandon_quest')`.
Also `ScoreSubmission` shows Battle copy ("Team Battle Status", spectator "Future feature: lair animations", "Current Objective"): add a small `variant?: 'battle' | 'simple'` prop or accept for the throwaway interim; the Ticket N of M header is new (`completedTickets.length + 1` of `tickets.length`).

### Pitfall 13: Voting speed is never computed
`StatsTracker` comment L251 and `SessionSummary.averageVotingSpeedMs` stay 0 ("nothing marks when voting starts"), so `SessionStatsCard` shows "--". D-21 asks for voting speed. Either accept `--` for now (flag to the user) or compute it from `lobby.votingStartedAt` at `estimation:vote_cast`. Not required by SIMPLE-01/02/08; see Open Question 2.

### Pitfall 14: Settings-dialog and header specifics
- The dialog already renders for host **and co-host** (`useCanPerform('lobby_settings')`); see Assumption A1 for who may switch.
- The `LobbySettingsDialog` existing disable pattern is `disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}` (L205). The header toggle in `Lobby.tsx` sits near the `<h1>` (~L1044-1056); `Lobby.tsx` is only mounted while `gamePhase === 'lobby'`, so the toggle is naturally lobby-only, but still pass `disabled` and the reason line for the dialog (which `Lobby` hosts only in lobby phase) for completeness and tests.
- `e2e/visual/lobby.visual.spec.ts` snapshots (`lobby.visual.spec.ts-snapshots/`) will change because the badge adds a line under the lobby name. Plan a snapshot-update task (Linux CI baselines).
- `useGameState.setLobby` -> `withTeamsDerived` spreads the lobby, so `gameMode` survives; every `registerSyncedLobbyHandler` spreads `...lobby`.

### Pitfall 15: Toast plumbing
`eventHandlers.ts` has no `toast` import; the established pattern (co-host toasts) is a **plain `socket.on` in `GamePage`'s listener effect** while state is handled in `eventHandlers.ts`. Add `socket.on('session:settings_updated', ...)` in `GamePage` that toasts only when `data.gameMode` is present (the server includes `gameMode` in `settings_updated` only from `update_game_mode`), with a fixed toast `id: 'game-mode-switched'` so the missed-event replay bridge cannot double-toast. Remove it in the effect cleanup (`socket.off(event, handler)` with the handler reference, per the existing comment about bare `socket.off`).

## Code Examples

### Server: `SessionManager.updateGameMode`
```typescript
// server/domains/SessionManager.ts  (sketch; mirrors updateEstimationSettings, adds the phase lock)
updateGameMode(playerId: string, gameMode: GameMode): { lobby: Lobby; changed: boolean; clearedReadyIds: string[] } {
  const lobby = this.getPlayerLobby(playerId);
  if (!lobby) throw new PlayerNotFoundError(playerId);
  if (!canPerform(lobby, playerId, 'lobby_settings')) throw new PlayerNotHostError(playerId);
  if (lobby.gamePhase !== 'lobby') throw new SessionError('GAME_MODE_LOCKED', 'The game mode is locked once the game starts.');
  if (lobby.gameMode === gameMode) return { lobby, changed: false, clearedReadyIds: [] };
  lobby.gameMode = gameMode;
  const clearedReadyIds: string[] = [];
  for (const p of lobby.players) if (p.isReady) { p.isReady = false; clearedReadyIds.push(p.id); }
  return { lobby, changed: true, clearedReadyIds };
}
```
### Server: handler
```typescript
// server/websocket.handlers.ts
export function handleUpdateGameMode(socket: AppSocket, { gameMode }: { gameMode: GameMode }, deps: {...}): void {
  const playerId = socket.data.playerId; if (!playerId) return;
  try {
    const { lobby, changed, clearedReadyIds } = deps.sessionManager.updateGameMode(playerId, gameMode);
    if (!changed) return;
    if (gameMode === 'simple') deps.combatManager.cleanupLobby(lobby.id);   // stale Battle state
    deps.emitFineGrained(lobby.id, 'session:settings_updated', { gameMode });
    for (const id of clearedReadyIds) deps.emitFineGrained(lobby.id, 'session:player_ready_changed', { playerId: id, isReady: false });
  } catch (err) {
    const locked = err instanceof SessionError && err.code === 'GAME_MODE_LOCKED';
    emitGameError(socket, { message: (err as Error).message, ...(locked ? { code: 'game_mode_locked' } : {}) },
      { event: 'update_game_mode', reason: 'rejected' });
  }
}
```
### Client: settings merge
```typescript
// client/src/lib/socket/eventHandlers.ts (extend existing handler at L236)
registerSyncedLobbyHandler(socket, 'session:settings_updated', (data, lobby) => ({
  ...lobby,
  ...(data.timerSettings && { timerSettings: data.timerSettings as TimerSettings }),
  ...(data.jiraSettings && { jiraSettings: data.jiraSettings as JiraSettings }),
  ...(data.estimationSettings && { estimationSettings: data.estimationSettings as EstimationSettings }),
  ...(data.gameMode && { gameMode: data.gameMode }),
}));
```
### Client: GamePage branch
```tsx
const isSimple = useGameState(s => s.currentLobby?.gameMode === 'simple');
...
if (['battle','scoring','reveal','discussion'].includes(phase)) {
  if (isSimple) return (/* Suspense + ErrorBoundary resetKey={phase} */
    <SimpleScreen key={`simple-${phase}-${currentTicketId || 'none'}`} />);
  if (isBattleUnmounting) { ... }   // unchanged
```
Source for patterns: `client/src/pages/GamePage.tsx` L446-477, `server/websocket.handlers.ts` `handleFinalizeEstimate` [VERIFIED: codebase].

## State of the Art

Not a library phase; no deprecated approach is involved. The only "currency" note: the milestone ARCHITECTURE doc (2026-12-11) predates Phases 53/55/55.1/63: its "EstimationManager does not exist" correction is obsolete (it exists and owns the seam), its line numbers are stale, and `GamePage` now routes end screens to `endScreens/*` instead of inline `BattleScreen` cases.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The switch is gated by `canPerform(..., 'lobby_settings')` (host **and co-host**), not host-only. CONTEXT says "host" throughout, but the settings dialog and every other setting already allow co-hosts (Phase 55.1) and `shared/permissions.test.ts` pins `HOST_ONLY_ACTIONS` to exactly `transfer_host, manage_co_hosts, youtube`. A strict host-only rule needs a new `'game_mode'` action added to `HOST_ONLY_ACTIONS` plus updating that pinned test. | Pattern 3, Pitfall 14 | Co-hosts could switch mode when the user meant host only. **Needs user confirmation before planning.** |
| A2 | `LobbyReadyButton` currently never reflects the server's ready state because `currentPlayer.isReady` is not synced (read from code, not run in a browser). | Pitfall 6 | If wrong, the added `setPlayer` sync is redundant but harmless. |
| A3 | `battle_emote` should be rejected in Simple (no positions exist). Phase 57/58 may want emotes at the table. | Pattern 2 | Mild: remove from the set later. |
| A4 | The interim Simple backdrop uses the tavern CSS textures and not `TavernScene`, because of `canvasIndependence.test.ts`. The user's D-02 says "tavern" without specifying WebGL. | Pitfall 8 | If the user wants the particle lighting, `canvasIndependence.test.ts` must be amended to allow `SimpleScreen.tsx`. |
| A5 | No XP-layer `boss_damage`/`revival` source filter is added; Simple is protected structurally (no `CombatState`, `on()` guard, stale-state cleanup). CONTEXT lists the filter as discretionary defence in depth. | Pattern 2, Pitfall 2 | If a future throw/item path reuses damage events, XP could leak; revisit in Phase 58. |

## Open Questions (RESOLVED)

1. **Co-host mode switching (A1).**
   - What we know: permissions model, pinned tests, CONTEXT wording.
   - What's unclear: whether "host" in D-14/D-10 deliberately excludes co-hosts.
   - Recommendation: default to `lobby_settings` (co-host allowed) and confirm in the plan-phase check; the host-only variant is a 3-line change plus one test edit.
   - **RESOLVED:** user confirmed host and co-hosts (CONTEXT D-23).
2. **Voting speed in the Simple summary (Pitfall 13).**
   - What we know: field exists, always 0, renders "--".
   - What's unclear: whether D-21's "voting speed" should be real.
   - Recommendation: ship `SimpleReport` with Votes + Consensus + speed (shows "--" until computed) and log a follow-up; do not expand this phase.
   - **RESOLVED:** user chose to compute voting speed in this phase, for both modes (CONTEXT D-24).
3. **Start button / Ready copy for Simple** ("Start Battle" in `Lobby.tsx`). Not in the decisions. Recommendation: leave as is for Phase 56, mention to Phase 57.
   - **RESOLVED:** user chose "Start Estimating! (N tickets)" for Simple lobbies in this phase; Battle unchanged (CONTEXT D-25). The current label is "Begin Battle!" (`Lobby.tsx` ~L1322).

## Environment Availability

Step skipped: no external tools or services beyond the repo's own Node/npm/vitest toolchain. Local test runs use `npm test` / `npx vitest run <file>` and `npm run check` (tsc).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest (happy-dom, globals) + @testing-library/react |
| Config file | `vitest.config.ts` (root); `client/src/test/setup.ts` |
| Quick run command | `npx vitest run <path/to/file.test.ts>` (run with `NODE_ENV=test`, as `npm test` does via `cross-env`) |
| Full suite command | `npm test` then `npm run check` and `npm run lint` and `npm run lint:estimation` and `npm run lint:names` |

### Phase Requirements -> Test Map
| Req / Criterion | Behavior | Test Type | Automated Command | File Exists? |
|-----------------|----------|-----------|-------------------|-------------|
| SIMPLE-01 / SC1 | `updateGameMode`: host ok, non-host rejected, outside `lobby` rejected with code `game_mode_locked`, same-mode no-op, clears Ready, unlocks after `returnToLobby`/`abandonQuest` | unit | `npx vitest run server/domains/SessionManager.gameMode.test.ts` | No: Wave 0 |
| SIMPLE-01 / SC1 | `handleUpdateGameMode` emits `session:settings_updated {gameMode}` + one `player_ready_changed` per ready player; rejection emits typed `game_error` | unit | `npx vitest run server/websocket.gameMode.test.ts` | No: Wave 0 |
| SIMPLE-01 / SC1 | `create_lobby` with `initialSettings.gameMode:'simple'` creates a Simple lobby; schema accepts/rejects values; registry count 50 | unit/contract | `npx vitest run shared/socket-schemas.test.ts shared/clientEventSchemas.contract.test.ts` | Yes (edit count + add cases) |
| SIMPLE-01 / SC1 | Client merges `gameMode` on `settings_updated`; own `currentPlayer.isReady` cleared on `player_ready_changed` | unit | `npx vitest run client/src/lib/socket/eventHandlers.test.ts` | Yes (extend) |
| SIMPLE-01 / SC1 | Badge visible to all; toggle only for `lobby_settings`; dialog section disabled + "Locked until the game ends" outside lobby; no `isHost` | component + static | `npx vitest run client/src/components/game/LobbySettingsDialog.test.tsx client/src/components/game/GameModeBadge.test.tsx client/src/components/game/lobbyPermissions.static.test.ts` | Yes / No: Wave 0 |
| SIMPLE-01 | `LobbySettingsStorage` round-trips and defaults `gameMode` (localStorage + cookie path) | unit | `npx vitest run client/src/lib/utils/lobbySettingsStorage.test.ts` | check; create if absent |
| SC4 | **Reconnect snapshot carries `gameMode:'simple'`**: create Simple lobby, disconnect a player, `attemptPlayerReconnect`/`handleReconnectWithToken`; assert `lobby_sync`, `reconnect_response.lobbySync.lobby` and `system:full_state` each contain `gameMode:'simple'`; also `join_lobby` late joiner | integration | `npx vitest run server/websocket.gameModeReconnect.test.ts` (use `makeMockSocket`; model on `server/websocket.sameNameJoin.test.ts`) | No: Wave 0 |
| SC4 | Client store after `lobby_sync` with Simple lobby renders `SimpleScreen`, not `BattleScreen` (no `BossDisplay`) | component | `npx vitest run client/src/pages/GamePage.simple.test.tsx` (pattern: `client/src/test/battleRenderScope.test.tsx`) | No: Wave 0 |
| SIMPLE-02 / SC2 | **Multi-ticket Simple run** through the real singletons: create harness (add `gameMode` option), `handleStartBattle`, vote, reveal, discussion, auto-advance/`advanceNow`, `handleProceedNextLevel` x N, victory. Assert `lobby.boss` undefined at every phase, `combatManager.getCombatState(id)` undefined, wire contains no `combat:*`, `combo:*`, `boss_*`, and `battle_started.boss` undefined, `estimation:discussion_ended` fired per ticket, phase reaches `victory` | integration | `npx vitest run server/test/simpleModeFlow.test.ts` | No: Wave 0 |
| SIMPLE-02 / SC2 | Fake timers: after the run, no `CombatState`; only the estimation voting timeout exists (do not assert timer count 0, see Pitfall 7); advance 10 min with no combat emits | integration | same file | No: Wave 0 |
| SIMPLE-02 | Battle -> `return_to_lobby` -> Simple: stale combat cleaned (Pitfall 2) | integration | same file | No: Wave 0 |
| SIMPLE-02 | `on()` guard drops each `COMBAT_ONLY_EVENTS` member in a Simple lobby, passes them in Battle | unit | `npx vitest run server/websocket.combatGuard.test.ts` | No: Wave 0 |
| SIMPLE-02 | `EstimationManager` closes/auto-advances with no boss when Simple; Battle no-boss tests still pass; `awaitingTeamAttack` never set | unit | `npx vitest run server/domains/EstimationManager.test.ts` | Yes (extend; keep L932, L1426 tests) |
| SIMPLE-02 / D-20 | `ComboManager` emits nothing and does not consume `consensusUsed` when `hasCombat` false | unit | `npx vitest run server/domains/ComboManager.test.ts` | Yes (extend + dep default) |
| SIMPLE-02 / D-19 | `wireDomains`: `estimation:discussion_ended` awards no items in a Simple lobby, awards in Battle | unit | `npx vitest run server/domains/index.test.ts` | Yes (extend) |
| SIMPLE-02 | `endBattleIfPartyDown` returns false for Simple | unit | `npx vitest run server/gameState.test.ts` | Yes (extend) |
| SIMPLE-08 / SC3 | In the Simple flow: `progression:xp_awarded` sources are only `vote` and `consensus`; `class_mastery:xp_awarded` only `vote`/`consensus`; `stats:session_summary` has `totalVotes>0`, `consensusCount>0`, `totalDamageDealt/bossesDefeated/revives/deaths = 0`; `storage.incrementUserStat('totalVotes')` called for a registered user | integration | `server/test/simpleModeFlow.test.ts` (use stub `storage`; see `StatsTracker.test.ts` for the storage mock) | No: Wave 0 |
| D-21 | `SimpleReport` renders Estimation block only (no Damage/Bosses/Revives/Deaths/Items) | component | `npx vitest run client/src/components/game/simple/SimpleReport.test.tsx` | No: Wave 0 |
| Guards | Existing static guards stay green | static | `npx vitest run client/src/components/game/endScreens/noEndScreensInBattle.test.ts client/src/components/game/canvasIndependence.test.ts client/src/test/battleRenderScope.test.tsx` | Yes |
| Interim screen | `SimpleScreen`: no `BossDisplay/AbilityBar/PlayerHUD/PlayerController`; spectator sees ticket + voted list, no deck; host sees Force Reveal and End Session; non-host does not; no "Entering Battle" splash on phase entry | component | `npx vitest run client/src/components/game/simple/SimpleScreen.test.tsx` | No: Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run <the touched test files>` (< 30 s) plus `npm run check` after any `shared/` or `server/` type change.
- **Per wave merge:** `npm test` (full) + `npm run lint` + `npm run lint:estimation` + `npm run lint:names`.
- **Phase gate:** full suite green, then `/gsd:verify-work` as the browser-pane walkthrough (user preference in memory): Stop 1 lobby header badge/toggle (host vs player), Stop 2 switch + toast + Ready cleared, Stop 3 Simple round (no boss), Stop 4 reconnect mid-round, Stop 5 end screens and summary, Stop 6 a Battle lobby still works.

### Wave 0 Gaps
- [ ] `server/test/estimationHarness.ts`: add `gameMode?: GameMode` to `createEstimationHarness` opts (set before `handleStartBattle`) so the Simple flow tests need no new harness.
- [ ] `server/domains/SessionManager.gameMode.test.ts`, `server/websocket.gameMode.test.ts`, `server/websocket.gameModeReconnect.test.ts`, `server/websocket.combatGuard.test.ts`, `server/test/simpleModeFlow.test.ts`
- [ ] `client/src/components/game/GameModeBadge.test.tsx`, `client/src/pages/GamePage.simple.test.tsx`, `client/src/components/game/simple/SimpleScreen.test.tsx`, `client/src/components/game/simple/SimpleReport.test.tsx`
- [ ] Update `shared/socket-schemas.test.ts` entry count 49 -> 50
- Framework install: none (vitest present).

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | unchanged |
| V3 Session Management | no | unchanged (reconnect token path only carries the lobby) |
| V4 Access Control | **yes** | `canPerform(lobby, socket.data.playerId, ...)`; identity from `socket.data`, never the payload (H-2); server-side phase lock |
| V5 Input Validation | **yes** | zod `GameModeSchema = z.enum(['battle','simple'])` in `UpdateGameModePayloadSchema` and `create_lobby.initialSettings`; the `on()` gateway validates before the handler |
| V6 Cryptography | no | none |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Non-host flips mode (client UI is bypassable) | Elevation of privilege | Server `canPerform` check; client control is UX only |
| Mid-game switch orphaning combat state / crashing handlers | Tampering / DoS | Server `gamePhase === 'lobby'` check; `cleanupLobby` on switch; handler inside `on()` crash guard |
| Combat events replayed against a Simple lobby (damage, heal, revive) | Tampering | `COMBAT_ONLY_EVENTS` guard + no `CombatState` |
| Spamming `update_game_mode` (toast/ready-clear flood) | DoS | `WS_RATE_LIMITS.update_game_mode` (e.g. `{ capacity: 10, refillPerSec: 1 }`), same family as `update_estimation_settings` |
| Arbitrary string as mode | Tampering | zod enum; `Record<GameMode, GameModeProfile>` lookup never indexed with unvalidated input |
| Leaking the player id in the rejection text | Information disclosure | `PlayerNotHostError` message pattern already used by sibling handlers; prefer the fixed copy for the locked case |

## Sources

### Primary (HIGH confidence): the current repository, read 2026-12-17
- `server/domains/EstimationManager.ts` (L60-110 deps/round state; L216 `beginRound`; L259 `closeTicket`; L372-411 team-attack wait; L452-484 `evaluateDiscussion`; L577-613 voting timeout; L662 `revealRound`)
- `server/domains/index.ts` (L168-200 estimation wiring/seam; L218 ComboManager deps; L358 `onDiscussionEndedItems`)
- `server/bossFactory.ts`, `server/gameState.ts` (L87-153 game-over, L260-369 start/abandon/return)
- `server/websocket.ts` (L53 rate limits; L312-366 `on()` wrapper; L386-441 join/late-join; L779 `toggle_ready`; L840-1022 combat/phase handlers; L1212 estimation settings; L1294-1378 abilities/items/minions)
- `server/websocket.handlers.ts` (create/reconnect/start_battle/proceed_next_level), `server/events/ClientEventEmitter.ts` (`redactLobbyForWire`, `sendFullState`, bridge incl. `combo:consensus_ultimate`)
- `server/domains/CombatManager.ts` (L266 `startCountdown`, L339 `handleFullConsensus`, L351 `handleVoteCast`, L1996 `applyComboMultiplier`, L2061 `cleanupLobby`), `ComboManager.ts` L231-268, `ProgressionManager.ts` L180-260, `ClassMasteryManager.ts` L70-160, `StatsTracker.ts`
- `server/domains/SessionManager.ts` (`CreateLobbyOptions`, `createLobby`, `updateEstimationSettings`), `server/redis.ts` + `gameState.ts` L46-53 (write-only cache)
- `shared/gameEvents.ts` (Lobby, client/server event maps), `shared/socket-schemas.ts`, `shared/permissions.ts`, `shared/*.test.ts`
- Client: `pages/GamePage.tsx`, `components/game/{BattleScreen,Lobby,LobbySettingsDialog,ScoreSubmission,Discussion,TimerDisplay,TavernScene,LobbyReadyButton,SessionStatsCard}.tsx`, `endScreens/*`, `lib/socket/{eventHandlers,eventHandlerUtils}.ts`, `lib/stores/{useGameState,useAudio}.tsx`, `lib/utils/lobbySettingsStorage.ts`, tests `canvasIndependence`, `noEndScreensInBattle`, `lobbyPermissions.static`, `battleRenderScope`
- `scripts/ci/check-estimation-dead-paths.mjs`, `server/test/estimationHarness.ts`
- `.planning/research/{ARCHITECTURE,PITFALLS,FEATURES}-simple-mode-content.md` (used as hypothesis; every claim re-verified above)

### Secondary / Tertiary
- None. No web sources were needed; the phase is internal-contract work.

## Project Constraints (from CLAUDE.md)

- Fine-grained `session:*` events via `eventBus`/`emitFineGrained`; **no full-state broadcasts** for state changes (use `settings_updated` + `player_ready_changed`, not `system:full_state`).
- New client events need a zod schema in `ClientEventSchemas`, a `WS_RATE_LIMITS` entry, and registration through `on()`.
- Conventional Commits (`type(scope): description`, commitlint/husky). **PR titles only allow scopes `auth/game/ui/api/db/infra/deps/ci`** (CI check; local commitlint allows any, so a bad scope fails only in CI).
- The retired app name must not appear in code, config or `.planning/` docs (`npm run lint:names`); this file avoids it.
- Path aliases `@` (client/src) and `@shared`; tests colocated with `.test.ts(x)`.
- `shared/gameEvents.ts` is the contract; phase strings are not renamed.
- DB: no schema change in this phase (lobbies are in-memory), so no `drizzle-kit` step.
- Do not commit as part of research (orchestrator commits).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH (no new packages)
- Architecture: HIGH for server seam and hydrate paths (read from code); MEDIUM for the exact client composition of `SimpleScreen` (judgement)
- Pitfalls: HIGH (each cites a file/line or test that was read); Pitfall 6 MEDIUM (read, not run)

**Research date:** 2026-12-17
**Valid until:** 2026-12-31 (fast-moving: Phases 57 and 63 follow-ups touch the same files)
