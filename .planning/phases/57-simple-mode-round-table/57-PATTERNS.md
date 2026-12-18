# Phase 57: Simple Mode Round Table - Pattern Map

**Mapped:** 2026-12-18
**Files analyzed:** 30 (new + modified)
**Analogs found:** 28 / 30 (2 are pure-geometry / countdown with only partial analogs)

Line numbers were read 2026-12-18. `EstimationManager` and `SessionManager` change often, so re-check them before editing.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `server/events/ClientEventEmitter.ts` (mod: redact `teams`, `redactPlayerForWire`, seatIndex in payload copies) | utility/emitter | event-driven | itself (`redactLobbyForWire` L41-49, `session:player_joined` L111-118, `session:team_changed` L168-174) | exact |
| `server/websocket.ts` (mod: `player_joined` L492, `lobby_joined` L421/427 `player`) | controller | request-response | `wireLobby = redactLobbyForWire(lobby)` L494 | exact |
| `server/websocket.handlers.ts` + `SessionManager.ts` L1231/1320 (mod: `yourPlayer` redaction) | handler | request-response | `redactLobbyForWire` use at `websocket.handlers.ts:184` | role-match |
| `server/domains/SessionManager.ts` (mod: `assignSeat`, join, stale-rejoin, `applyTeamChange`) | service | CRUD | `applyTeamChange` L658-670, Player build L360-387 | exact |
| `server/events/eventTypes.ts` (mod: `seatIndex` on joined/team_changed payloads) | model/types | event-driven | existing `SessionPlayerJoinedPayload` L67-76 | exact |
| `server/domains/EstimationManager.ts` (mod: reveal policy, countdown, grace, timer-off, `'break'` gate, D-31 clear, D-29 finalize) | service | event-driven | itself (`castVote`, `checkCompletion`, `scheduleCompletionRecheck`, `onVotingTimeout`, `handleTeamChanged`) | exact |
| `server/domains/modes/index.ts` + `simpleProfile.ts` + `battleProfile.ts` (mod: reveal-policy member) | config/profile | transform | `simpleProfile.ts` (whole file) | exact |
| `server/domains/index.ts` (mod: wire new deps) | config | n/a | existing `battle` seam at L178-183 | exact |
| `shared/gameEvents.ts` (mod: `Player.seatIndex`, `VoteValue`/`BREAK_VOTE`, `EstimationSettings.autoReveal`, countdown event) | model/types | n/a | `EstimationSettings` L140-144, `Player` L49-65 | exact |
| `shared/socket-schemas.ts` (mod: `autoReveal`, `'break'`, `PlayerSchema.seatIndex`) | schema | request-response | `EstimationSettingsSchema` L146-150 | exact |
| `shared/nearestCard.ts` (new) | utility | transform | `shared/teamConsensus.ts` | role-match |
| `shared/teamConsensus.ts` (mod: widen `ConsensusVoter.currentScore`) | utility | transform | itself L40-58 | exact |
| `client/src/components/game/simple/table/tableGeometry.ts` (new) | utility | transform | none (pure math) | no analog |
| `.../table/SimpleTable.tsx` (new) | component | request-response | `SimpleScreen.tsx` | role-match |
| `.../table/TableSeat.tsx`, `PlayerNameplate.tsx` (new) | component | request-response | `LobbyAvatar.tsx` + `SpriteRenderer.tsx` + `RoleBadge.tsx` | role-match |
| `.../table/SeatCard.tsx` (new) | component | event-driven (flip/slide) | `ScoreSubmission.tsx` motion usage + RESEARCH flip sketch | partial |
| `.../table/TeamHalfResult.tsx` (new) | component | request-response | `discussion/TeamFinalizePanel.tsx` + `TeamAgreementBadge.tsx` | role-match |
| `.../table/SpectatorBench.tsx` (new) | component | request-response | `SimpleVoterList.tsx` | role-match |
| `.../table/SrVoterList.tsx` (new) | component | request-response | `SimpleVoterList.tsx` L15-53 | exact |
| `.../simple/SimpleScreen.tsx` (mod: swap middle) | component | request-response | itself | exact |
| `.../simple/SimpleHostBar.tsx` (mod: Reveal cards, pulse, countdown) | component | request-response | itself | exact |
| `client/src/components/game/ScoreSubmission.tsx` (mod: `hand` layout, break card, change-vote, phase-based emit) | component | request-response | itself | exact |
| `client/src/components/game/LobbySettingsDialog.tsx` (mod: Simple-only autoReveal row; preserve in all `onEstimationUpdate`) | component | CRUD | `autoAdvance` checkbox L220-235 | exact |
| `client/src/lib/utils/lobbySettingsStorage.ts` (mod) | utility | CRUD | `autoAdvance` default L116, `validateSettings` L155-157 | exact |
| `client/src/lib/socket/eventHandlers.ts` (mod: copy `seatIndex`, D-31 clear, countdown event) | handler | event-driven | `session:player_joined` L30-79, `session:team_changed` L149-180 | exact |
| `client/src/lib/stores/useGameState.tsx` (mod: optional `selectOwnVote`/countdown) | store | event-driven | `selectOwnHasSubmitted` L197 | exact |
| `server/voteSecrecy.contract.test.ts` (new) | test | request-response | `ClientEventEmitter.test.ts` L744-860 | role-match |
| `server/domains/SessionManager.seats.test.ts` (new) | test | CRUD | `SessionManager.coHosts.test.ts` / `SessionManager.joinTakeover.test.ts` | role-match |
| `server/domains/EstimationManager.test.ts` (mod) | test | event-driven | itself `makeLobby`/`makeDeps` L20-60 | exact |
| `client/.../table/*.test.tsx`, `shared/nearestCard.test.ts` | test | n/a | `SimpleScreen.test.tsx`, `shared/teamConsensus.test.ts` | exact |
| `e2e/simple-table.spec.ts` (new) | test | n/a | existing `e2e/helpers/lobby-flow.ts` (no Simple e2e exists) | partial |

## Pattern Assignments

### `server/events/ClientEventEmitter.ts` redaction fixes (utility, event-driven)

**Analog:** itself. Extend, do not replace.

Current (L30-49):
```typescript
const SECRET_SCORE_PHASES = new Set<string>(['battle', 'scoring']);

export function redactLobbyForWire(lobby: Lobby): Lobby {
  if (!SECRET_SCORE_PHASES.has(lobby.gamePhase)) return lobby;
  return {
    ...lobby,
    players: lobby.players.map((p) =>
      p.currentScore === undefined ? p : { ...p, currentScore: undefined }
    ),
  };
}
```
Gap: `teams.developers/qa/spectators` hold the same Player refs and are not redacted. Add `teams` mapping (tolerate `lobby.teams` missing in fakes) and a sibling `redactPlayerForWire(player, phase)` using the same `SECRET_SCORE_PHASES` set. Use the RESEARCH "Redaction fix" sketch (re-map each team array through `byId`).

Payload copies to extend with `seatIndex` (explicit field-by-field, so a new field is silently dropped if forgotten):
```typescript
// L111-118
this.emitToLobby(payload.lobbyId, 'session:player_joined', {
  playerId: payload.playerId, playerName: payload.playerName, team: payload.team, avatar: payload.avatar,
  // + seatIndex: payload.seatIndex
});
// L168-174  session:team_changed { playerId, oldTeam, newTeam }  + seatIndex
```
Test analog: `ClientEventEmitter.test.ts` L744-775 (`makeLobby(gamePhase)` with `it.each(['battle','scoring'])`). That fixture has no `teams` or `yourPlayer`; extend it (this is why the leak was never caught).

### `server/websocket.ts` leak fixes (controller, request-response)

**Analog:** the correct pattern already two lines below the leak.
```typescript
// L492  LEAK: raw lobby to every other client
socket.to(lobby.id).emit('player_joined', { player, lobby });
// L494-495 correct pattern
const wireLobby = redactLobbyForWire(lobby);
socket.emit('lobby_joined', { lobby: wireLobby, player });   // also L427; `player` needs redactPlayerForWire
```
Fix: `{ player: redactPlayerForWire(player, lobby.gamePhase), lobby: redactLobbyForWire(lobby) }`. Same for `lobby_sync.yourPlayer` (`SessionManager.ts:1231,1320`) and `reconnect_response.lobbySync.yourPlayer` (`websocket.handlers.ts:184` redacts only `.lobby`).

### `server/domains/SessionManager.ts` seat assignment (service, CRUD)

**Analog:** `applyTeamChange` (L658-670), the single funnel for `changeOwnTeam` and `assignTeam`:
```typescript
private applyTeamChange(lobby: Lobby, player: Player, team: TeamType): void {
  const oldTeam = player.team;
  player.team = team;
  this.updateTeamAssignments(lobby);
  if (oldTeam !== team) {
    this.eventBus.emit('session:team_changed', { lobbyId: lobby.id, playerId: player.id, oldTeam, newTeam: team });
  }
}
```
Add `assignSeat(lobby, player, preferred?)` (RESEARCH "Seat assignment" sketch: lowest free per team derived from `lobby.players`, no side table; spectators get `undefined`). Call after `player.team = team` and before `updateTeamAssignments` (so `lobby.teams` copies carry it), add `seatIndex` to the emit.

Join path (L360-415): Player literal at L363-379, `updatedLobby.players.push(player)` L387, `updateTeamAssignments` L399, `eventBus.emit('session:player_joined', {...})` ~L412. Assign after the push, capture `stalePlayer.seatIndex` next to `preservedAvatar/preservedTeam` (L308-348) as `preferred`. Token reconnect (`attemptPlayerReconnect`) keeps the same Player, so no change.

Disconnect grace: `isPlayerDisconnected` L675-679 (`entry.graceExpiresAt > Date.now()`); disconnect time lives in `disconnectedPlayers.get(id).disconnectedAt` (~L1128). Expose a new `getDisconnectedForMs(playerId)` dep next to it.

Tests: copy structure from `SessionManager.coHosts.test.ts` / `SessionManager.joinTakeover.test.ts` for `SessionManager.seats.test.ts`.

### `server/domains/EstimationManager.ts` reveal policy (service, event-driven)

**Analog:** itself. Insertion points:

`castVote` (L750-800) ends with the auto-reveal that D-22 gates:
```typescript
const reason = this.checkCompletion(lobby);
if (reason) {
  if (lobby.votingStartedAt) recordVotingComplete(this.now() - lobby.votingStartedAt);
  this.revealRound(lobby.id, reason);
}
```
Replace with a policy call: Battle keeps this; Simple + autoReveal off does nothing; Simple + on starts the guarded countdown. Validation gate for `'break'` goes beside `isValidEstimationScore(score, lobby.estimationSettings)` (L757-761, warn-and-return-null style); also in `updateDiscussionVote` (~L439). D-31: widen `handleTeamChanged` (~L880-895, currently clears only for `newTeam === 'spectators'`) for Simple.

`checkCompletion` (L805-835): majority rule block (`MAJORITY_MIN_VOTING_MS`) must be skipped for Simple; `connected` uses `this.deps.isPlayerDisconnected(p.id)` which needs the 15 s grace predicate for Simple.

`scheduleCompletionRecheck` (L839-859): microtask + `recheckQueued` dedupe + `this.guard(lobbyId, label, fn)`. Copy the `this.guard(...)` wrapper and the `roundId` check for the countdown and the grace one-shot.

Timer generation guard to copy (L580-600):
```typescript
const { roundId, ticketId } = state;
state.votingTimeout = setTimeout(
  () => this.guard(lobby.id, 'voting timeout', () => this.onVotingTimeout(lobby.id, roundId, ticketId)),
  ms);
...
if (!state || state.roundId !== roundId) return;
if (!lobby || lobby.gamePhase !== 'battle' || lobby.currentTicket?.id !== ticketId) return;
```
`onVotingTimeout` (L594-616): D-27 gate = when Simple and `!lobby.timerSettings?.enabled`, only re-arm, never `revealRound('timeout')`. Re-arm already emits `estimation:timer_updated` via `this.deps.emitToLobby` (direct emit, bypasses `_BRIDGE_COVERAGE`), which is the pattern for the new `estimation:reveal_countdown` event. Add `revealCountdown?` handle to `RoundState` (L93-107) and clear in `beginRound`, `revealRound`, `handlePhaseChanged`, `cleanupLobby`.

`hostFinalize` (L533-577, split-team check at ~L561-565): relax "must be a voted value" to "any on-deck value" only when Simple (D-29).

Tests: `EstimationManager.test.ts` `makeLobby(opts)` (L20-48) and `makeDeps(lobby, overrides)` (L50-60). Add `getRevealPolicy` and disconnect-time deps through `overrides`; use vitest fake timers.

### `server/domains/modes/*` reveal policy (config/profile, transform)

**Analog:** `simpleProfile.ts` + `modes/index.ts`.
```typescript
export interface GameModeProfile {
  readonly id: GameMode;
  readonly usesCombat: boolean;
  readonly awardsTicketItems: boolean;
  onRoundBegin(lobby: Lobby, ticketIndex: number): void;
  onTicketClosed(lobby: Lobby, info: { hasNext: boolean }): void;
}
export function createModeProfiles(deps): Record<GameMode, GameModeProfile> { return { battle: createBattleProfile(deps), simple: createSimpleProfile(deps) }; }
```
Add `getRevealPolicy(lobby): RevealPolicy` (or a readonly policy object) to the interface. Because the map is a `Record<GameMode,...>`, tsc forces both profiles to implement it. Battle returns today's behaviour (`autoReveal: true`, majority on, timeout reveals); Simple returns `{ autoReveal: lobby.estimationSettings?.autoReveal === true, countdownMs: 3000, reconnectGraceMs: 15000, majorityRule: false, timeoutRevealsWhenTimerOff: false }`. Wire it into `EstimationManagerDeps` in `server/domains/index.ts` next to the `battle` seam (~L178-183). Test in `modes/modes.test.ts`.

### `shared/gameEvents.ts` / `shared/socket-schemas.ts` (types/schema)

**Analog (setting):** `autoAdvance`.
```typescript
// gameEvents.ts L140-144
export interface EstimationSettings { scaleType: ...; customTshirtMapping?: ...; autoAdvance?: boolean; }
// socket-schemas.ts L146-150  (default-strip z.object: an unlisted key is silently dropped)
export const EstimationSettingsSchema = z.object({
  scaleType: EstimationScaleTypeSchema,
  customTshirtMapping: z.record(z.string(), z.number()).optional(),
  autoAdvance: z.boolean().optional().default(false),
});
```
Add `autoReveal` identically. `Player` (gameEvents.ts L49-65): add `seatIndex?: number;` and widen `currentScore?: number | "?"` to `VoteValue`. `PlayerSchema` (`socket-schemas.ts:207-217`) and `ScoreValueSchema` (`:88`) need the same. `shared/clientEventSchemas.contract.test.ts` and `socket-schemas.test.ts` cover these.

### `shared/nearestCard.ts` (utility, transform)

**Analog:** `shared/teamConsensus.ts` (pure, no imports from client/server, structural input types, same file-header doc style) and its `teamConsensus.test.ts`.
```typescript
// teamConsensus.ts L40-44 style
export interface ConsensusVoter { team: string; currentScore?: number | '?'; }
```
Body: RESEARCH "Nearest card" sketch plus the T-shirt variant. T-shirt votes cross the wire as numbers (`toSubmittedScore`, `client/src/lib/estimationScale.ts:39-49`), so compute D-19 on size-order indices via the reverse of the active mapping (`ESTIMATION_SCALES.tshirt.pointMapping`, `gameEvents.ts:683-691`, or `customTshirtMapping`). Deck source: `getScoringOptions(estimationSettings)`.

### `client/.../table/tableGeometry.ts` (utility, transform)

**No analog.** Use UI-SPEC section 2 for numbers; shape per RESEARCH Pattern 5: `getSeatPosition(seatIndex, team, layout) -> {x%, y%}` and `getTableLayout(width)` with the 640 px breakpoint. Must be total (any index 0..63, finite, no overlap), identical per `(index, team)` regardless of other seats. Test style: plain vitest table tests like `shared/estimationScore.test.ts`.

### `client/.../table/SimpleTable.tsx`, `TableSeat.tsx`, `PlayerNameplate.tsx` (component)

**Analog:** `SimpleScreen.tsx` for store selection and `SpriteRenderer`/`RoleBadge`/`PlayerActionsMenu` for content.

Store selector style (SimpleScreen L53-65) — copy exactly, never read own vote from `currentPlayer`:
```typescript
const players = useGameState((s) => s.currentLobby?.players);
const offlinePlayerIds = useGameState((s) => s.currentLobby?.offlinePlayerIds);
const hasSubmitted = useGameState(selectOwnHasSubmitted);
const canRunRound = useCanPerform('run_round');
const reduceMotion = useReducedMotion();
```
Badges: reuse `RoleBadge` as-is (`RoleBadge.tsx`: `<RoleBadge playerId={id} />` derives host star or Co-host badge from the live lobby). No extraction from `Lobby.tsx` needed.

Seat menu (D-33): `PlayerActionsMenu player={{id,name}}` is host-only (`manage_co_hosts`), returns null for self, and stops click/pointerdown propagation itself (L47-52). Render it inside the seat; the seat wrapper must not add its own click handler that the menu's `stop` fights with.

Sprite: `SpriteRenderer({ avatarClass, animation, direction, isMoving, size })` (`SpriteRenderer.tsx` L5-27), memoized, runs `useImageDimensions` per instance. Above ~16 seats consider a static first frame (RESEARCH A3). `LobbyAvatar.tsx` is not reusable (movement/buff props); do not use `useLobbyMovement`.

Render only occupied seats; a voting-team player with `seatIndex === undefined` is not drawn. `React.memo` per seat with primitive props.

### `client/.../table/SeatCard.tsx` (component, flip/slide)

**Partial analog:** motion usage in `ScoreSubmission.tsx` (`prefersReducedMotion ? {} : ...`, `voteCardSpring`) and `SimpleScreen.tsx` L95-99:
```tsx
<motion.div initial={{ opacity: reduceMotion ? 1 : 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.25 }}>
```
Flip: RESEARCH "Flip card" sketch (outer wrapper does slide/opacity, inner `motion.div` with `transformStyle: 'preserve-3d'`, `transformPerspective`, `rotateY`, faces with `backfaceVisibility: 'hidden'`; no `overflow:hidden`/opacity/filter on the preserve-3d element). Expose `data-state="empty|hidden|revealed"` for tests.

Test mocking: copy the framer-motion proxy mock from `SimpleScreen.test.tsx` L17-28 (drops `initial/animate/exit/transition/whileHover/whileTap/layout`, keeps `useReducedMotion` via `orig`). Assert via `data-state`, not transforms.

### `client/.../table/TeamHalfResult.tsx` (component, request-response)

**Analog:** `discussion/TeamFinalizePanel.tsx` + `TeamAgreementBadge.tsx` + `shared/teamConsensus.ts`.
```typescript
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';
import { CONSENSUS_TEAMS, getPickKind, isFinalizeReady, needsTicketPick, resolveTeamValues, sumTeamValues,
  type ConsensusTeam, type FinalizePicks, type TeamPicks, type TeamStatuses } from '@shared/teamConsensus';
// TeamFinalizePanel L60-110: pick validation per kind
if (kinds[team] === 'voted' && statuses[team].votedValues.includes(pick)) validPicks[team] = pick;
else if (kinds[team] === 'deck' && deck.some((d) => d.estimate === pick)) validPicks[team] = pick;
```
D-28: each half stages its pick in client state (or a small shared hook), then one "Finalize ticket" control calls `onFinalize(out)` exactly like `handleFinalize` (L94-105) so a single `finalize_estimate` goes out. D-29: in Simple, accept any deck value for split teams (`kind 'deck'`), consistent with server relax. D-30: derive the consensus label from the shared agreement status (single vote = agreed), so label and Advance Now cannot disagree. Statuses come from `lobby.discussionStatus.teamStatuses`, published by `evaluateDiscussion` (`EstimationManager.ts:462-470`).

Re-vote post-reveal: emit `update_discussion_vote`, not `submit_score` (`castVote` rejects outside `'battle'`).

### `client/.../table/SrVoterList.tsx` (component) and `SpectatorBench.tsx`

**Analog:** `SimpleVoterList.tsx` (whole file). Reuse the accessible `<ul>` markup and the "N of M voted" text:
```tsx
<p className="text-xs text-gray-300">{voted} of {voters.length} voted</p>
<ul className="grid ...">{voters.map(v => (<li key={v.id} className="... min-h-[44px] ...">...{v.isOffline && <span className="text-xs"> (offline)</span>}</li>))}</ul>
```
Wrap in `sr-only` (D-14); the `SimpleVoter` shape (`id,name,hasVoted,isSelf,isOffline`) can stay. The bench has no card slot, a "Watching" label, and shows spectators filtered by `p.team === 'spectators'` (SimpleScreen L67-79 builds the voter list the same way, excluding spectators).

### `client/.../simple/SimpleScreen.tsx` (mod)

**Analog:** itself. Keep TavernBackdrop, the top row (L103-111, `TimerDisplay inline` + `MusicControls showStatus={false}`), `SimpleTicketCard`, and the `aria-live` status line. Replace L119-126:
```tsx
{voting ? (<>{!isSpectator && <ScoreSubmission variant="simple" />}<SimpleVoterList voters={voters} /></>) : (<Discussion hideObjectiveCard />)}
```
with `<SimpleTable />` for both `voting` and `discussion` (no `Discussion` mount in Simple, D-17), with `ScoreSubmission variant="simple" layout="hand"` below it for non-spectators. Container is `max-w-3xl ... pb-32`; re-measure for the hand, bench and host bar (56 walkthrough regressions: timer over ticket, music pill over deck, deck cut at 375 px). Do not use `useViewport` for table layout; use a `ResizeObserver` (RESEARCH Pattern 5). Update `SimpleScreen.test.tsx` `seed()` (L40-58) to include `seatIndex` and `teams`.

### `client/.../simple/SimpleHostBar.tsx` (mod)

**Analog:** itself. The current button (L56-66):
```tsx
{showReveal && (
  <RetroButton variant="secondary" size={size} className={btn} disabled={submitted === 0} onClick={() => emit('force_reveal')}>
    Force Reveal
  </RetroButton>
)}
```
Rename to "Reveal cards", keep `emit('force_reveal')` and `submitted === 0` disabling (matches D-22 "enabled once anyone has voted"), add a pulse when all eligible voters have voted and autoReveal is off, and a "Revealing…" state during the countdown. Keep `usePillBar(navRef, ...)`, `PILL_BAR_CLASS`, `PILL_BAR_PADDING`, `min-h-[44px]`. Add "Advance Now" here per CONTEXT. Gating stays `useCanPerform('run_round')`.

### `client/src/components/game/ScoreSubmission.tsx` (mod)

**Analog:** itself. Today `variant: 'battle' | 'simple'` (L20) and the deck sits inside `!submitted` (L128), grid at L135 with `.fibonacci-grid`, `?` card at L155-165, "Estimate Submitted" card at L182+. Needed: `layout="hand"` prop (fan; phone scroll row with 44px targets in `client/src/styles/retro.css` `.fibonacci-grid`), a `☕` card next to `?` only when `variant==='simple'` (value `BREAK_VOTE`), keep the deck open after submit with a highlighted choice and a confirm to swap (D-11, replaces the `submitted` branch), and emit `update_discussion_vote` instead of `submit_score` when phase is `discussion`. Own state via `selectOwnHasSubmitted`.

### `client/src/components/game/LobbySettingsDialog.tsx` + `lobbySettingsStorage.ts` (CRUD)

**Analog:** the `autoAdvance` row L220-235:
```tsx
<input type="checkbox" checked={currentLobby.estimationSettings?.autoAdvance ?? false}
  onChange={(e) => onEstimationUpdate({
    scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
    customTshirtMapping: currentLobby.estimationSettings?.customTshirtMapping,
    autoAdvance: e.target.checked,
  })}
  disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'} />
```
New row guarded by `getGameMode(currentLobby) === 'simple'` (already imported). `onEstimationUpdate` replaces the whole object, so every existing call (scale select, T-shirt mapping, autoAdvance) must also pass `autoReveal: currentLobby.estimationSettings?.autoReveal` or editing another field resets it. Storage: add the key to the default (`lobbySettingsStorage.ts:116`) and `validateSettings` (`:155-157`). Tests: `lobbySettingsStorage.test.ts`.

### `client/src/lib/socket/eventHandlers.ts` (handler)

**Analog:** itself. `session:player_joined` (L30-79) builds a `Player` by hand, so add `seatIndex: data.seatIndex`; it also dedupes by id and updates both `players` and `teams`. `session:team_changed` (L149-180) has the D-19 clear:
```typescript
const clearVote = data.newTeam === 'spectators' && currentLobby.gamePhase === 'battle';
const voteReset = clearVote ? { hasSubmittedScore: false, currentScore: undefined } : {};
```
Extend for D-31: also clear when `getGameMode(currentLobby) === 'simple'` and the team changed during `'battle'`; apply `seatIndex: data.seatIndex` to the moved player. Add a listener for the new countdown event following the neighbouring `estimation:*` handlers; use `useEventSync.handleEvent(...)` the same way. Tests: `eventHandlers.test.ts`.

### Tests: `server/voteSecrecy.contract.test.ts` (new)

**Analog:** `ClientEventEmitter.test.ts` L744-860 (redaction fixtures with `it.each(['battle','scoring'])`) plus `EstimationManager.test.ts` `makeLobby`. Drive a real `SessionManager` lobby into `battle` with votes, collect every emission (join, mid-round join, reconnect, team change, `sendFullState`), `JSON.stringify` and assert the voted value and `"break"` never appear. Must fail on `teams[*]`, `player_joined`, `yourPlayer` before the fixes land (proves the test).

## Shared Patterns

### Vote secrecy
**Source:** `server/events/ClientEventEmitter.ts` L30-49 (`SECRET_SCORE_PHASES`, `redactLobbyForWire`)
**Apply to:** every outbound projection of a Player or Lobby (`lobby_joined`, `lobby_sync.yourPlayer`, `reconnect_response`, `player_joined`, `system:full_state`, `battle_started`). Values travel only in `estimation:votes_revealed` and `estimation:discussion_vote_updated`.

### Permissions
**Source:** `shared/permissions.ts` `canPerform(lobby, id, 'run_round' | 'lobby_settings' | 'manage_co_hosts')`; client `useCanPerform` (`@/lib/permissions`)
**Apply to:** host bar Reveal/Advance, seat menu, autoReveal setting. Client gating is UX only; server re-checks (`forceReveal` ~L903, `updateEstimationSettings` ~L950).

### Mode seam
**Source:** `server/domains/modes/index.ts` (`GameModeProfile`, `selectModeProfile`) and `getGameMode` from `shared/gameMode.ts`
**Apply to:** all Simple-only server behaviour (reveal policy, break card, D-31, D-29). No `isSimpleMode` branches sprinkled in `EstimationManager` bodies beyond what the profile exposes.

### Timer generation guards and safe callbacks
**Source:** `EstimationManager.ts` L580-600 (`roundId`/`ticketId` capture and re-check inside `this.guard(...)`)
**Apply to:** the 3 s countdown and the 15 s grace one-shot recheck.

### Reduced motion
**Source:** `useReducedMotion()` from `framer-motion` (`SimpleScreen.tsx` L2, L61, L97-99)
**Apply to:** SeatCard slide/flip, hand fan, idle bob. Playwright config already sets `reducedMotion: "reduce"` globally.

### Host bar / pill clearance
**Source:** `SimpleHostBar.tsx` L1-55 (`usePillBar`, `PILL_BAR_CLASS`, `PILL_BAR_PADDING`, safe-area padding)
**Apply to:** anything fixed or sticky at the bottom (hand, countdown).

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `client/.../table/tableGeometry.ts` | utility | transform | No seat/ring geometry exists; use UI-SPEC section 2 and RESEARCH Pattern 5 tests |
| `.../table/SeatCard.tsx` (3D flip) | component | event-driven | No `preserve-3d` flip exists; use RESEARCH Pattern 7 sketch (Motion docs) |
| `e2e/simple-table.spec.ts` | test | n/a | No Simple e2e exists (`grep -ri simple e2e` empty); needs a Simple-lobby helper in `e2e/helpers/lobby-flow.ts` |

## Metadata

**Analog search scope:** `client/src/components/game/{simple,discussion}`, `client/src/lib/{socket,stores,utils}`, `server/{domains,domains/modes,events}`, `server/websocket*.ts`, `shared/`
**Files read:** ~14 (full or targeted ranges)
**Pattern extraction date:** 2026-12-18
