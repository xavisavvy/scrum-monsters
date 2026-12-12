# Phase 53: Estimation Extraction & Per-Ticket Timeout - Research

**Researched:** 2026-12-12
**Domain:** Server-side refactor of a timing-sensitive state machine (Node/TypeScript, Socket.IO, in-process `ScopedEventBus`), Vitest fake timers
**Confidence:** HIGH for the inventory, root causes and seams (read from source, two key claims confirmed by a throwaway probe test); MEDIUM for the ESTM-06 cause (no join-triggered phase change exists in code; best explanation is timer-based, see below)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Carried forward (already locked by v6.1 research and PROJECT.md, not re-asked)**
- **D-01:** `EstimationManager` is a new class in `server/domains/EstimationManager.ts`. The old `EstimationManager` was deleted in `510c23f`, so this is an extraction, not a migration into an existing class. It owns the round **lifecycle** (`beginRound`, vote, reveal, discussion votes, consensus countdown, finalize, close ticket, voting timeout) plus per-lobby timer state (`votingTimeouts`, `consensusCountdownIntervals`, `votingStartedAt`).
- **D-02:** No second vote store. `player.currentScore` / `player.hasSubmittedScore` on the lobby stay the only vote state: they are the wire shape, redacted by `redactLobbyForWire` and persisted in Redis. No `votes` Map, no `syncVotes`/mirror helper, no reviving the `EstimationState.votes` model (the INT-1 failure). `shared/types/EstimationState.ts` may seed types but must not become a parallel store.
- **D-03:** Constructed through the `wireDomains` injected-deps factory pattern (MAINT-03), not a module singleton, so tests can build it. It is torn down on `session:lobby_destroyed` along with the other managers.
- **D-04:** Characterization tests come first: the ticket 2+ voting timeout (untested and broken today), `proceed_next_level` end to end, and the INT-1 consensus flow (vote → reveal → `estimation:full_consensus_reached` emitted exactly once with `voterIds`/`votingStartedAt` → Progression, ClassMastery, Combo, Stats and CombatManager all observed). They run before the refactor and after every step.
- **D-05:** Each flow is cut over in one go (voting timeout → submit/completion → reveal + cascade → discussion → completeConsensus), with no mirrored period. The GameState fields and methods are deleted in the same commit, and tsc lists every remaining reader.
- **D-06:** Reward event payloads keep carrying `voterIds`/`votingStartedAt` (the `00a74e8` fix), so subscribers never query a manager that is mid-migration. Each consensus fires account XP, class XP, combo ultimate and consensus stats exactly once (ESTM-03).
- **D-07:** `start_battle` and `proceed_next_level` (`server/websocket.ts:827`, `:1093`) both go through `EstimationManager.beginRound(lobbyId, ticketIndex)`, which always resets votes, sets `votingStartedAt` and arms the timeout. That fixes ESTM-02 by construction. Arming always clears the lobby's previous timer first, and every timer callback checks it still belongs to the current round/ticket before acting (so a stale ticket-1 timer is a no-op on ticket 2).
- **D-08:** ESTM-05 (all-'?' discussion with a spectator host) was already fixed in `e457994` (2026-12-11): `hostFinalizeEstimate` accepts any deck value when nobody gave a number, and `Discussion.tsx` shows the deck to the host. The phase only has to keep this working through the extraction, with a server-side test of the flow and the existing `Discussion.test.tsx` cases still green.

**Host timer setting and the voting timeout**
- **D-09:** **One timer.** The host's existing "Enable estimation timer" setting (`lobby.timerSettings`, `LobbySettingsDialog.tsx`) now sets the length of the per-ticket voting timeout. Today it does nothing, because `startTimer` is never called. The separate host-timer machinery (`startTimer`, `clearTimer`, `autoRevealOnTimerExpiry`, `timerIntervals`) is deleted as ESTM-04 requires, and its behavior folds into the single `EstimationManager` timeout.
- **D-10:** **There is always a safety net.** With the setting off, the 3-minute default still applies (as in FIX-05, the timeout is never gated). With it on, the host's minutes replace the 3 minutes.
- **D-11:** **The countdown is shown only when the host enabled the timer.** `TimerDisplay` (rendered in `BattleScreen.tsx` and `PhaseContainer.tsx`) shows the countdown from `lobby.currentTimer` (`startedAt`, `durationMs`, `isActive`), which the manager now sets each round. With the setting off, the 3-minute safety net runs silently, as today, which keeps voting distraction-free. Reconnect snapshots must carry the running timer so a reconnecting client sees the correct time left.
- **D-12:** **Clamp the duration.** The server accepts only the dropdown values (1, 2, 3, 5, 10, 15 minutes). Anything else falls back to 3. The current zod schema accepts any positive number.
- **D-13:** **A changed setting applies from the next ticket.** Changing the timer while a ticket is being voted on leaves the running countdown alone. The new value is read at the next `beginRound`.

**Timeout with no votes**
- **D-14:** When the timeout fires and nobody has voted, it **re-arms for another full period** and the round stays in voting. Today it just stops, so the ticket waits forever. There is never an empty reveal from the timeout. When at least one vote is in, it auto-reveals as it does today.

**Joiners, leavers and team switches mid-round**
- **D-15:** **A player who joins during voting votes on the current ticket.** They keep today's default team (Developers), can vote right away and count toward "everyone voted". The timeout and the 75% majority rule keep things moving.
- **D-16:** **A player who joins during reveal or discussion watches until the next ticket.** They have no discussion vote and do not affect consensus. Their first vote is on the next ticket.
- **D-17:** ESTM-06: joining mid-battle must never move the lobby's phase (no jump to discussion). The cause is not investigated yet (audit: "A second player joining mid-battle sent a lobby from battle to discussion once"). Research has to find it, and a regression test pins it.
- **D-18:** **Leaving or switching re-checks completion.** If the last voter without a vote leaves the lobby or moves to Spectators mid-round, completion is re-checked right away and the round advances to reveal, the same as when the final vote comes in. Today completion is only checked when someone votes.
- **D-19:** **A voter who switches to Spectators before the reveal loses their vote.** It is cleared and not revealed. Vote XP already awarded is kept.

**Refactor scope**
- **D-20:** **The voting rules don't change.** All voted, or all connected players voted, or 75% after 30 seconds: the move keeps them as they are, pinned by characterization tests.
- **D-21:** **Combat stops when voting ends.** If research confirms that the boss, minion or modifier loops keep running through reveal/discussion (unverified; `CombatManager.handleBattleComplete` at L716 clears timers only on the team-attack path), they stop when the round leaves `battle`, so nobody gets damaged or downed while discussing. **Careful:** the consensus countdown and the boss-defeat flow that `estimation:full_consensus_reached` triggers in CombatManager must keep working. Only the attack, damage, minion and modifier loops stop. Phase 61 (reanimation) depends on combat being battle-only.
- **D-22:** **Small bugs inside the moved code get fixed along the way**, each with its own test and commit. Example: a hand-crafted "Advance Now" with no consensus records the first Developers vote. Bugs outside the moved code go to Phase 62.
- **D-23:** **One host force-reveal path.** The live `force_reveal` flow (`websocket.ts:1220` → `forceRevealScores`; button in `ScoreSubmission.tsx`) moves into `EstimationManager` with today's rule: at least one vote. `forceVotingProgression` (a handler and contract entry with no client caller: `shared/gameEvents.ts:313`, `shared/socket-schemas.ts:709`) and `GameState.forceReveal` are deleted. The D-14 re-arm covers zero votes.

**Dead paths to delete (ESTM-04)**
- **D-24:** `proceedNextLevel` (GameState L694; the live path is `websocket.ts:1093`), `startTimer` and the rest of the host-timer machinery (D-09), `startGame`/`proceedToNextPhase` (L984/L1010, `@deprecated`), the unreachable GameState disconnect/reconnect copy and `isPlayerDisconnected` (completion checks read SessionManager's connection state instead), and the duplicate `removePlayer` host transfer (SessionManager's copy stays). After the phase, a grep gate confirms none are left.

### Claude's Discretion
- Internal API shape of `EstimationManager` (method names beyond `beginRound`, how the round/ticket token guards stale timers, file split).
- Where the reveal-cascade emission lives (manager vs. handler), provided the wire events and their order stay as they are today (per-team `estimation:votes_revealed`, then one `battle → discussion` `session:phase_changed`).
- The order and size of plans and commits within the D-05 flow-by-flow cut.
- Whether `forceRevealScores`'s duplicated "teams agree" logic in `websocket.ts:1246+` folds into the manager's consensus check (it should, if that's simpler).

### Deferred Ideas (OUT OF SCOPE)
- Revisiting the 75% / 30-second majority rule: the user chose to keep it unchanged; any change would be its own decision later.
- Bugs found outside the moved estimation code: these go to Phase 62 (Live Verification & Debt Sweep).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| ESTM-01 | Vote, reveal, discussion, consensus in one server-side module; no second copy of vote/round state | Inventory (Sec. "Code inventory"), reader map, manager shape, D-02 "no second vote store" guard |
| ESTM-02 | Every ticket gets the voting timeout; stale timers never fire into a later ticket | Root cause section (proven by probe), round-token pattern, `beginRound` |
| ESTM-03 | Consensus rewards fire exactly once | Reveal cascade + listener table; ComboManager guard; characterization test design |
| ESTM-04 | Dead duplicate paths gone | Dead-path table with reachability proof, tests to delete/rewrite, grep gate |
| ESTM-05 | Spectator host can move on from all-'?' discussion | Already fixed `e457994`; existing tests listed; keep green + one flow test through the manager |
| ESTM-06 | Mid-battle join does not jump lobby to discussion | ESTM-06 section: no join-triggered path found, probe result, hypotheses, D-18 recheck hazard, regression tests |
</phase_requirements>

## Summary

All estimation behavior (vote, completion, timeout, reveal, discussion, consensus countdown, ticket close) lives in `server/gameState.ts` L1116-L1710 plus `updateDiscussionVote` (L624), `startBattle` (L647), `forceRevealScores` (L802) and the host-timer family (L1856-L1919). The websocket layer (`server/websocket.ts`) calls these directly from inline handler closures, and `proceed_next_level` (L1093) re-implements the round reset itself without ever touching GameState's timeout. The lobby object (`Lobby.players[].currentScore/hasSubmittedScore`, `votingStartedAt`, `consensusCountdown`, `currentTimer`) is shared by reference between `SessionManager.lobbies` and `GameStateManager.lobbies`, so an extracted manager can read the lobby through `sessionManager.getLobby` and no vote copy is needed (D-02).

Two things are confirmed by running a throwaway probe test (deleted afterwards): (1) `proceed_next_level` never arms a timeout, and a ticket-1 timer survives `force_reveal` (only `submitScore` completion and `forceVotingProgression` clear it), so a stale timer can reveal a later ticket; (2) joining a lobby mid-battle does not change the server phase (`joinLobby`, the `join_lobby` handler, late-joiner emits and client handlers contain no phase change), but the 3-minute timeout that `startBattle` armed does move a battle with at least one vote to discussion, whoever has joined in the meantime. That timer-based path is the most plausible explanation for the audit's one-off observation.

D-21 is confirmed: boss attack loop, modifier loop and minion loop start on the first vote and are cleared only by `handleBattleComplete` (reached only through the consensus countdown → team attack path), `cleanupLobby`, or boss death. On a non-consensus reveal (split vote, timeout) they keep running through discussion, and even on a consensus reveal they run for the 10.5 s countdown inside discussion.

**Primary recommendation:** Build `EstimationManager` as a thin round-lifecycle owner over the shared lobby object, injected with `{ eventBus, getLobby, isPlayerDisconnected, emitToLobby, battle seam, combat seam }`; route `start_battle` and `proceed_next_level` through `beginRound`; guard every timer callback with a per-lobby round token; stop combat attack loops through one new `CombatManager.stopAttackLoops` seam called at reveal; and cut flows in the order of CONTEXT D-05 behind characterization tests written first (using `it.fails` for the broken ticket-2 timeout).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Round lifecycle, voting timeout, completion rules | API / Backend (EstimationManager) | — | Server is the only authority on votes; clients just render `hasSubmittedScore` |
| Vote secrecy (`redactLobbyForWire`) | API / Backend | — | Redaction happens at the wire boundary (`ClientEventEmitter.ts:40`) |
| Timer display (`TimerDisplay`) | Browser / Client | API (supplies `lobby.currentTimer`) | Client computes remaining time from `startedAt + durationMs`; server owns the real timer |
| Timer length validation (D-12) | API / Backend (zod in `shared/socket-schemas.ts`) | Browser (dropdown) | Server must not trust the dropdown |
| Combat loop stop at reveal | API / Backend (CombatManager seam) | EstimationManager (caller) | CombatManager owns its timers; estimation only signals "voting ended" |
| Boss mutation at ticket close | API / Backend (battle seam, combat side) | EstimationManager (bookkeeping) | Keeps ticket close boss-agnostic for Phase 56 mode profile |
| Persistence (Redis lobby cache) | Database / Storage | — | Lobby object (incl. votes) is the persisted shape; unchanged |

## Standard Stack

No new packages. Everything below is already in `package.json` and in use. [VERIFIED: codebase]

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TypeScript / Node | repo-pinned | Server code | Existing |
| socket.io | repo-pinned | Wire transport; `ClientEventEmitter` bridge | Existing; do not bypass `emitFineGrained` (seq + replay buffer) |
| zod | repo-pinned | `shared/socket-schemas.ts` payload validation (D-12) | Existing validation gateway (`on()` helper, websocket.ts:301) |
| Vitest | 5.1.2 [VERIFIED: ran `vitest run`, banner `RUN v5.1.2`] | Test framework, fake timers | Existing; config `vitest.config.ts`, setup `client/src/test/setup.ts` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `ScopedEventBus` (`server/events`) | internal | Domain events | All cross-manager signals; `eventBus.listenerCount` for dispose tests |
| `server/test/makeMockSocket.ts` | internal | Handler unit tests without a live socket | Extracted handlers (`handleX(socket, data, deps)` pattern) |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Per-lobby round token | `AbortController` per round | Token is simpler, works with `setTimeout`/`setInterval`, no new concepts |
| New wire event for timer re-arm | Re-send full lobby | Full lobby resend would leak/reset client state; a small sequenced event is cheaper |

**Installation:** none. **Version verification:** not applicable (no new packages). 

## Package Legitimacy Audit

No external packages are added or changed in this phase. slopcheck not needed.

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### Code inventory to extract (question 1)

`server/gameState.ts` (all line numbers verified in this session):

| Symbol | Line | Touches | Callers |
|---|---|---|---|
| `votingTimeouts` / `consensusCountdownIntervals` / `timerIntervals` fields | 36-38 | — | tests reach in via `(gameState as any)`: `gameState.voteCast.test.ts:15`, `discussionFinalize.test.ts:40-43`, `gameState.test.ts:64-69`, `metrics.recording.test.ts:156-180` |
| `submitScore` | 1116 | `player.currentScore/hasSubmittedScore`, `recordVote`, `recordVotingComplete`, emits `estimation:vote_cast`, clears `votingTimeouts` on completion | `websocket.ts:906`; tests voteCast, metrics.recording |
| `checkVotingCompletion` (private) | 1177 | `isPlayerDisconnected` | `submitScore` only |
| `isPlayerDisconnected` (private) | 1212 | reads GameState's always-empty `disconnectedPlayers` | `checkVotingCompletion`, `handleVotingTimeout`, `forceVotingProgression` |
| `startVotingPhase` | 1218 | sets `lobby.votingStartedAt`, arms 3 min timeout | only `startBattle` (L689) |
| `emitRevealCascade` (private) | 1249 | `getClientEventEmitter()`; **no-ops without `this.io`** | `handleVotingTimeout`, `autoRevealOnTimerExpiry` |
| `handleVotingTimeout` (public) | 1277 | checks only `gamePhase==='battle'` | timer callback; `gameState.test.ts:136,146,248` |
| `forceVotingProgression` | 1301 | clears timeout (the only forced path that does) | `websocket.ts:1355`; no client emitter. DELETE (D-23) |
| `revealScores` | 1338 | builds team scores, `recordRoundConsensus`, **emits `estimation:full_consensus_reached`**, sets phase `discussion` | `websocket.ts:910, 1368`, `emitRevealCascade`, `forceRevealScores`; tests consensusRewards, metrics.recording |
| `checkDiscussionConsensus` | 1411 | **has side effects**: starts `consensusCountdown` + interval when `autoAdvance` and teams agree; clears it when consensus lost | `websocket.ts:978`, `manualAdvancePhase`, `completeConsensus`; gameState.test.ts, tests |
| `startConsensusCountdown` / `clearConsensusCountdown` | 1514 / 1592 | 100 ms interval, `lobby.consensusCountdown` | above |
| `manualAdvancePhase` | 1540 | needs `agreedScore` | `websocket.ts:1333`; ticketProgression.test.ts |
| `hostFinalizeEstimate` | 1566 | `isValidEstimationScore`, deck acceptance when nobody voted a number (ESTM-05) | `websocket.handlers.ts:391` (`handleFinalizeEstimate`) |
| `completeConsensus` (private) | 1601 | boss mutation (L1629 `currentHealth=0`, L1666/1669 `defeated`, L1675 next boss), `completedTickets`, emits `estimation:discussion_ended` and `session:phase_changed` | countdown tick, `manualAdvancePhase`, `hostFinalizeEstimate` |
| `updateDiscussionVote` | 624 | writes `currentScore/hasSubmittedScore` | `websocket.ts:969` |
| `startBattle` | 647 | `currentTicket`, creates boss, resets votes + `playerCombatStates`, `battleModifier/battleStartTime`, calls `startVotingPhase` | `websocket.ts:867` |
| `forceRevealScores` | 802 | sets `reveal` then `revealScores`; **no vote-count check, does not clear the timeout** | `websocket.ts:1224` |
| `startTimer` / `clearTimer` / `autoRevealOnTimerExpiry` / `forceReveal` | 1856 / 1882 / 1895 / 1906 | `timerIntervals`, `lobby.currentTimer` | **no callers outside GameState** (grep) except nothing; DELETE |
| `initializeCombatForCurrentTicket` | 1732 | `combatManager.cleanupLobby/initializeCombat`, copies boss HP onto `lobby.boss` | `websocket.ts:886, 1129`; `gameState.test.ts:322` |
| `createBossFromTickets` (private) | 1054 | `BOSS_BEHAVIORS` | `startBattle`, `completeConsensus`, dead `proceedNextLevel`/`startGame`/`proceedToNextPhase` |
| `updateTeamCompetitionStats` + `playerPerformanceMap` + `trackPlayerPerformance` | 1712 / 35 / 1695 | `TeamStatsManager` | `trackPlayerPerformance` is called only by `server/socketHandlers.ts`, which nothing imports, so the map is always empty and `completeConsensus`'s call is a no-op. Leave alone (Phase 62); keep the call behind the ticket-close seam so behavior is unchanged |

### Every reader/writer of vote and round state (question 2)

| State | Writers | Readers |
|---|---|---|
| `player.currentScore`, `player.hasSubmittedScore` | `submitScore` (G:1136-1137), `updateDiscussionVote` (G:641-642), `startBattle` reset (G:676-680), `abandonQuest`/`returnToLobby` reset (G:750, 790), `proceed_next_level` reset (websocket.ts:1132-1135), **`SessionManager.joinLobby` initial `false`** (SM:325) | `checkVotingCompletion`, `handleVotingTimeout`, `revealScores`, `checkDiscussionConsensus`, `hostFinalizeEstimate`, `getVoters` (`domains/index.ts:64`), `redactLobbyForWire` (`ClientEventEmitter.ts:40`; redacts in `battle`/`scoring` only), client `ScoreSubmission.tsx`, `Discussion.tsx`, `eventHandlers.ts:253-316` |
| `lobby.votingStartedAt` | `startVotingPhase` (G:1223), `proceed_next_level` (websocket.ts:1123) | `submitScore` metrics (G:1161), `checkVotingCompletion` (G:1196), `revealScores` payload (G:1399), `getVotingStartTime` for ComboManager fallback (`domains/index.ts:186`) |
| `lobby.consensusCountdown` | `checkDiscussionConsensus`, countdown tick, `completeConsensus` | same + SessionManager reconnect snapshot via the lobby object |
| `lobby.currentTimer` | `startTimer`/`clearTimer`/`autoReveal` (dead) | `TimerDisplay.tsx`; GameState dead reconnect snapshot (G:420); live reconnect sends the whole lobby (`websocket.handlers.ts:175`), so a lobby-resident timer is automatically in the reconnect snapshot (D-11) |
| `lobby.timerSettings` | `SessionManager.updateTimerSettings` (SM:716) via `update_timer_settings` (websocket.ts:1478) | nothing server-side today; `LobbySettingsDialog.tsx`, `TimerDisplay.tsx` |
| `getVoters` | — | ProgressionManager/ClassMasteryManager fallback when payload has no `voterIds` (`ProgressionManager.ts:221`) |
| `lobby.battleModifier`, `lobby.battleStartTime` | `startBattle`; **not reset by live `proceed_next_level`** | `getCurrentModifier` (G:236) for spectator damage/heal |

No other code reads `currentScore` (grep over `server/` and `shared/`).

### Recommended structure
```
server/
├── domains/
│   ├── EstimationManager.ts        # NEW: round lifecycle, timers, completion, reveal, discussion, close
│   ├── EstimationManager.test.ts   # NEW: unit tests with injected fake deps + fake timers
│   ├── CombatManager.ts            # + stopAttackLoops(lobbyId) (D-21 seam)
│   ├── SessionManager.ts           # + isPlayerDisconnected(); assignTeam emits session:team_changed
│   └── index.ts                    # construct manager; wireDomains gets listeners; battle/combat seams
├── bossFactory.ts                  # NEW: createBossFromTickets moved out of gameState (avoids index<->gameState cycle)
├── websocket.handlers.ts           # + handleStartBattle/handleProceedNextLevel/handleForceReveal (pure moves, step 1)
└── estimation.characterization.test.ts  # NEW (plan 1)
```

### System architecture (round flow after extraction)

```
 start_battle / proceed_next_level (host, websocket.ts)
        |
        v
 EstimationManager.beginRound(lobbyId, ticketIndex)
   |-- clear previous round timer + countdown interval, new roundId
   |-- reset votes (currentScore/hasSubmittedScore) for non-spectators
   |-- votingStartedAt = now ; currentTimer = {startedAt,durationMs,isActive} if host enabled
   |-- arm timeout(len = clamp(timerSettings) or 3 min) --captures roundId--+
   '-- battle seam: create/resize boss, initializeCombat (combat side)      |
                                                                            |
 submit_score --> castVote --> estimation:vote_cast (combat starts loops,   |
        |                       XP, stats) ; completion rules               |
        | complete?                                                         |
        v                                                                   |
 revealRound(reason) <---- timeout fires (roundId matches, >=1 vote) <------+
        ^   ^                 (0 votes: re-arm full period, stay in battle)
        |   '-- force_reveal (host, >=1 vote)  '-- leave/team-switch/disconnect recheck
        |
        |-- combatSeam.stopAttackLoops(lobbyId)        (D-21, countdown untouched)
        |-- compute team scores, recordRoundConsensus
        |-- emit estimation:full_consensus_reached ONCE (voterIds, votingStartedAt) --> Progression, ClassMastery, Combo, Stats, Combat(countdown)
        |-- phase = 'discussion'; emit per-team estimation:votes_revealed; then ONE session:phase_changed battle->discussion
        v
 discussion: updateDiscussionVote / consensus countdown (autoAdvance) / advancePhaseNow / finalize_estimate
        |
        v
 closeTicket(finalEstimate?) -> completedTickets, estimation:discussion_ended (items), battle seam onTicketClosed (boss defeated, pre-create next boss)
        -> phase next_level | victory ; session:phase_changed (+completedTickets)
```

### Pattern 1: Round token guards every callback (D-07)
**What:** per-lobby state `{ roundId, ticketId, timeout?, countdown?, endsAt }`. `beginRound` increments `roundId`, clears both handles, then arms. Every callback captures `roundId` and returns immediately unless `state.roundId === captured && lobby.gamePhase === 'battle' && lobby.currentTicket?.id === capturedTicketId`.
**When to use:** the voting timeout, the re-arm, the consensus countdown tick.
**Example (prescriptive sketch, not copied from docs):**
```typescript
// Source: design for this phase, based on gameState.ts:1218-1298 behavior
private armTimeout(lobby: Lobby, state: RoundState): void {
  const ms = this.durationMs(lobby);                 // clamp(1,2,3,5,10,15) else 3 min (D-12)
  const { roundId } = state;
  state.timeout = setTimeout(() => this.onTimeout(lobby.id, roundId), ms);
  if (lobby.timerSettings?.enabled) lobby.currentTimer = { startedAt: Date.now(), durationMs: ms, isActive: true };
  else lobby.currentTimer = undefined;               // silent safety net (D-11)
}
private onTimeout(lobbyId: string, roundId: number): void {
  const state = this.rounds.get(lobbyId); const lobby = this.deps.getLobby(lobbyId);
  if (!state || !lobby || state.roundId !== roundId || lobby.gamePhase !== 'battle') return; // stale = no-op
  if (!this.hasAnyVote(lobby)) { this.armTimeout(lobby, state); this.emitTimer(lobby); return; } // D-14 re-arm
  this.revealRound(lobbyId, 'timeout');
}
```

### Pattern 2: Pure consensus computation
`revealScores` (G:1338-1407) and `checkDiscussionConsensus` (G:1411-1512) duplicate the per-team score/consensus math, and `websocket.ts:1247-1260` and `:911-925` duplicate "teams agree" a third time. Extract `computeTeamConsensus(lobby)` (no side effects) returning `{ teamScores, teamConsensus, teamsAgree, agreedScore }`; the countdown start/clear becomes an explicit `evaluateDiscussion(lobbyId)` step. This removes the hidden side effect where `completeConsensus` and `manualAdvancePhase` call `checkDiscussionConsensus` (which can start a countdown) just to recompute. Keep behavior identical (pin with tests first).

### Pattern 3: Injected seams (D-01, D-03, Phase 56 hook)
```typescript
export interface EstimationManagerDeps {
  eventBus: ScopedEventBus;
  getLobby: (lobbyId: string) => Lobby | null;                 // sessionManager.getLobby
  isPlayerDisconnected: (playerId: string) => boolean;         // NEW SessionManager accessor
  emitToLobby: (lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>) => void; // getClientEventEmitter().emitFineGrained, injected: avoids importing ./index (cycle) and the throw-if-uninitialised getter
  combat: { stopAttackLoops(lobbyId: string): void };          // D-21
  battle: { onRoundBegin(lobby: Lobby, ticketIndex: number): void; onTicketClosed(lobby: Lobby, info: { hasNext: boolean }): void }; // boss mutation stays combat-side
  now?: () => number;                                          // optional, for deterministic tests
}
```
`getClientEventEmitter()` throws until `initializeClientEventEmitter(io)` runs (`domains/index.ts:51`), so never call it at construction; resolve lazily inside the injected `emitToLobby`.

### Anti-Patterns to Avoid
- **Second vote store / mirror (INT-1):** never copy `currentScore` into a Map. For D-16 a per-round *roster snapshot* (set of player ids eligible at reveal) is membership, not votes, and is acceptable; flag it in the plan as an interpretation of D-02.
- **`if (!this.io) return` style gating:** `emitRevealCascade` currently leaves the lobby stuck in `reveal` when `io` is unset (that is what `gameState.test.ts:136,146` assert today). The manager must move to `discussion` regardless of emitter availability; those two tests assert the quirk and must be rewritten.
- **Importing from `./index` inside the manager** (cycle: `gameState.ts` imports `./domains/index.js`; `index.ts` cannot import `gameState`).
- **Emitting `estimation:full_consensus_reached` from anywhere except the single reveal function.**

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---|---|---|---|
| Stale-timer protection | Ad-hoc flags per timer | One round token compared in every callback + clear-before-arm | Covers timeout, re-arm and countdown uniformly |
| Wire emission with seq/replay | Raw `io.to().emit` | `ClientEventEmitter.emitFineGrained` (`ClientEventEmitter.ts:~524`) | Sequencing and recovery buffer; clients buffer on gaps |
| Vote secrecy | New filtering | `redactLobbyForWire` | Already applied on join, reconnect and full state |
| Time-based tests | Real sleeps | `vi.useFakeTimers()` + `vi.advanceTimersByTime` | Pattern used by `gameState.voteCast.test.ts:72`, `discussionFinalize.test.ts` |
| Score validation | New range checks | `isValidEstimationScore` (`shared/gameEvents`) | Already used by submit, discussion vote, finalize |
| Duration clamp | Manual `if` chain in handler | zod `z.union([z.literal(1)...])` in `TimerSettingsSchema` (`shared/socket-schemas.ts:104`) plus a defensive clamp inside the manager | D-12; schema rejects bad input at the gateway, manager guards objects created via `create_lobby` options (`socket-schemas.ts:211` also takes `timerSettings`) |

## Runtime State Inventory

Not a rename/migration phase, but there is in-process runtime state to account for:

| Category | Items Found | Action Required |
|---|---|---|
| Stored data | Redis lobby cache persists the lobby object (votes incl.) | None: shape unchanged (D-02). `currentTimer` lives on the lobby so it is persisted/restored too; a restored lobby has no live timeout, so on any restore path a `battle` lobby without a manager round state needs `beginRound`-style re-arm, or accept (in-process lobbies are not rehydrated today; confirm with grep of `cacheLobby` readers during planning) |
| Live service config | None | None |
| OS-registered state | None | None |
| Secrets/env vars | None | None |
| Build artifacts | `specs/asyncapi.yaml` lists `forceVotingProgression` (L95, L552) and is linted by `npm run lint:asyncapi-spec` | Remove the message when deleting the event |

## Common Pitfalls

### Pitfall 1: Rejoin triggers a reveal through the new D-18 recheck (ESTM-06 hazard)
**What goes wrong:** `SessionManager.joinLobby` removes a same-name disconnected "stale" player via `removePlayer` (SM:301), which emits `session:player_left` **before** the rejoiner is pushed (SM:343). A synchronous recheck on `player_left` sees only voters who already voted, completes, and reveals; the rejoiner (the one who had not voted) lands in discussion. That is exactly "a player joining mid-battle jumped the lobby to discussion".
**Why it happens:** event emitted mid-operation, roster incomplete.
**How to avoid:** run the D-18 recheck on a deferred tick (`setImmediate`/`queueMicrotask`) so the roster is final; add a regression test for a stale-name rejoin where all other voters have voted.
**Warning signs:** phase `discussion` with `voted == total - 1` right after a join log line.

### Pitfall 2: `force_reveal` leaves the ticket-1 timer armed (stale timer)
**What goes wrong:** only `submitScore` completion (G:1166) and `forceVotingProgression` (G:1323) clear `votingTimeouts`. `forceRevealScores` (G:802) and `revealScores` do not. Proven by probe: after `forceRevealScores`, `votingTimeouts.has(lobbyId)` is still true. If the lobby finishes discussion and the host proceeds before the remaining window passes, `handleVotingTimeout` (checks only `gamePhase==='battle'`) reveals ticket 2 with whatever votes exist.
**How to avoid:** `revealRound` always clears the timer; callbacks check the round token; also clear on any `session:phase_changed` where `newPhase !== 'battle'` (covers `game_over` via `endBattleIfPartyDown`, `abandon_quest`).

### Pitfall 3: `abandonQuest`/`returnToLobby`/lobby destroy leave timers and countdown state
`abandonQuest` (G:736) resets votes and phase but clears neither `votingTimeouts`, the consensus interval nor `lobby.consensusCountdown`; a stale `consensusCountdown.isActive` makes the next discussion's auto-advance a no-op (`checkDiscussionConsensus` L1483/1500). Lobby destruction (`session:lobby_destroyed`) never clears GameState timers (leak; timers fire on dead lobbies). `beginRound` must clear countdown + `lobby.consensusCountdown`; `cleanupLobby` on `session:lobby_destroyed`.

### Pitfall 4: Fake-timer tests and module singletons
`gameState`, `sessionManager`, `combatManager`, `eventBus` are module singletons. Tests that leave a 3-minute timer armed leak across files in the same worker. Existing tests clear `gs.votingTimeouts` manually; the new manager must expose `cleanupLobby`/`dispose` and tests must call it in `afterEach`, plus `vi.useRealTimers()`.

### Pitfall 5: `completeConsensus` returns early without `lobby.boss`
G:1603. Today a lobby with no boss cannot close a ticket. Keep the ticket close boss-agnostic in the manager and move the boss mutation (G:1629, 1666-1675) behind `battle.onTicketClosed`; do not silently change when the early-return applies without a test (Phase 56 will rely on it).

### Pitfall 6: Combat countdown vs. stopped loops
`handleFullConsensus → startCountdown` uses `countdownIntervalHandle`, a separate handle. `stopAttackLoops` must clear only `boss.attackTimerHandle`, `modifierIntervalHandle`, `minionAttackIntervalHandle` and must not call `cleanupLobby`/`handleBattleComplete` (which emits `combat:battle_complete`, and `battleCompleteNoDiscussion.test.ts` pins that nothing estimation-side reacts to it).

### Pitfall 7: Untracked combat `setTimeout`s keep firing after the stop
Telegraphed boss damage (`CombatManager.ts:1074, 1191, 1232`), minion respawn, `applyTeamAttack` (L304) are plain `setTimeout`s with no handle. After `stopAttackLoops` a telegraph already in flight (up to ~1-3 s) can still call `applyDamageToPlayer` into discussion. Add a `loopsStopped` flag on the lobby combat state checked at the top of `applyDamageToPlayer`'s boss-origin paths, or capture `bossId` in the closures and compare. These closures also resolve `combatStates.get(lobbyId)` by lobby id, so a ticket-1 telegraph can land on ticket 2's fresh state if combat is re-initialised within that window; the bossId capture fixes that too.

### Pitfall 8: Client does not clear `currentTimer` on reveal
`session:phase_changed` client handler (`eventHandlers.ts:100`) spreads the lobby and keeps `currentTimer`; `TimerDisplay` is also rendered in the discussion screen (`BattleScreen.tsx:~395`, `PhaseContainer.tsx:107`). Make `TimerDisplay` render only while `currentLobby.gamePhase === 'battle'`, or clear `currentTimer` in the phase handler. A D-14 re-arm and the next ticket's timer reach clients only via lobby replacement today (`session:game_reset { lobby }`, `battle_started`), so a mid-round re-arm needs a small sequenced event (e.g. `estimation:timer_updated { currentTimer }`) added to `ServerToClientEvents` (`shared/gameEvents.ts`) with a `registerSyncedLobbyHandler` on the client.

### Pitfall 9: Host `assign_team` is silent on the wire
`SessionManager.assignTeam` (SM:633-666) sets `targetPlayer.team` directly and emits nothing; only self `changeOwnTeam` goes through `updatePlayerTeam` and emits `session:team_changed` (SM:612). The comment at `websocket.ts:530` claims otherwise. D-18/D-19 need the event for host-driven moves to spectators, so route `assignTeam` through `updatePlayerTeam` (this also fixes the clients' missing team update; give it its own test and commit under D-22).

### Pitfall 10: Client keeps a vote marker after D-19
Server clearing `currentScore/hasSubmittedScore` on switch-to-spectators does not reach clients: the client `session:team_changed` handler (`eventHandlers.ts:123`) only moves the player between team lists, and `hasSubmittedScore` is set by `estimation:vote_cast`. Extend that handler to reset the vote fields when `newTeam === 'spectators'`.

## ESTM-02 root cause (question 3)

- `startVotingPhase` (G:1218) is called from exactly one place: `startBattle` (G:689). [VERIFIED: grep `startVotingPhase` in `server/`, no other caller; `startGame`/`proceedToNextPhase`/`proceedNextLevel` never call it]
- `proceed_next_level` (`websocket.ts:1093-1156`) sets `lobby.currentTicket`, `gamePhase='battle'`, `votingStartedAt = Date.now()` (L1123), re-initialises combat, resets votes, emits events. It never arms a timeout and never clears the previous one. The same-named `GameState.proceedNextLevel` (G:694) that looks like the right place is dead code (nothing calls it; it also never arms a timeout).
- Consequence: ticket 1 has the timer only if it was not already cleared. If ticket 1 ended by "all voted", `submitScore` cleared it (G:1166-1170), so ticket 2+ has none (matches audit). If ticket 1 ended by `force_reveal`, the 3-minute timer is still armed and can fire during ticket 2 (stale). [VERIFIED: probe — after `startBattle`, one vote, `forceRevealScores`, `votingTimeouts.has(lobbyId) === true`]
- Also `proceed_next_level` does not reset `battleStartTime`/`battleModifier` (live path), so `getCurrentModifier` (G:236) keeps counting from ticket 1: candidate D-22 fix inside `beginRound` (set both on every round).
- The reset happens **after** `initializeCombatForCurrentTicket` (L1129 before L1131-1135); harmless but `beginRound` should order: reset votes, set clocks, arm timeout, then combat init.

## ESTM-06 findings (question 4, D-17)

**What was checked (no phase change found):** `join_lobby` handler (`websocket.ts:373-485`), `SessionManager.joinLobby` (SM:248-377), `session:player_joined` listeners (only `ClientEventEmitter.ts:94`; CombatManager subscribes to `player_left`, not `player_joined`), late-joiner emits (`lobby_joined`, then `battle_started` to the joiner only, L408-413), `lobby_sync`, `sendFullState`, `socket.to().emit('player_joined')`, client `eventHandlers.ts:26-75` and `GamePage.tsx:159-224`. None writes `gamePhase`. The only server writers of `battle → discussion/reveal` are: `submitScore` completion (vote-triggered), `handleVotingTimeout` (timer), `forceRevealScores`/`forceVotingProgression` (host), `autoRevealOnTimerExpiry` (dead). [VERIFIED: grep + reading]

**Probe results (throwaway vitest, deleted):** with host + dev A who voted + joiner added mid-battle, phase stays `battle` through the join. Advancing fake time by 3 min +10 ms then moves the lobby to `discussion` ("Voting timeout reached voted:1 total:3 → Auto-advanced to reveal phase"). So the join is innocent; the unrelated `startBattle`-armed timeout fires.

**Ranked hypotheses for the one-off audit observation:**
1. (most likely) The 3-minute timeout fired while the second player was joining, with at least one vote cast; UAT joins take a while (the 52 walkthrough used a second Playwright browser, and lobby `G7J5W0` hit the same timeout path). Evidence: probe above; `52-WALKTHROUGH.md` note on lobby B.
2. A sole-voter lobby: with the host on Spectators and one Developer, that one vote satisfies "all submitted" (G:1183) immediately.
3. Stale ticket-1 timer after `force_reveal` firing during a later ticket (Pitfall 2).
4. Hazard introduced by D-18 if the recheck is synchronous (Pitfall 1): stale-name rejoin.

**Recommendation:** treat D-17's regression test as a pin of "join never moves the phase", plus add a `reason` field to the reveal log line (`all_voted | majority | timeout | host_force | recheck`) so any future recurrence is attributable. Tell the user honestly that the original cause could not be reproduced as a join-triggered transition, and that the fixes for hypotheses 1/3/4 (timer token, force-reveal clear, deferred recheck) make the observed symptom impossible except through legitimate reveal conditions.

**Tests (fake timers, in `EstimationManager.test.ts` and, before the refactor, in the characterization file):**
- join during battle with 0 votes: phase `battle` after join and after the timeout window (re-arm, D-14).
- join during battle after one vote: phase `battle` immediately after join (passes today).
- joiner counts toward completion (D-15): the round does not reveal until the joiner also votes.
- stale-name rejoin with all other voters done: after `joinLobby` completes and timers flush, phase is still `battle`.
- join during `discussion` (D-16): joiner's `update_discussion_vote` rejected; consensus unaffected.

## D-21: combat loops during reveal/discussion (question 5) — CONFIRMED running

All in `server/domains/CombatManager.ts`:

| Loop/timer | Starts | Stops | Runs during discussion today? |
|---|---|---|---|
| Boss attack loop (recursive `setTimeout`, `boss.attackTimerHandle`) | first `estimation:vote_cast` → `startBossAttackLoop` (L351, impl L742) → `performBossAttack` → `scheduleNextAttack` (L1261, stops only when `boss.hp <= 0`) | `handleBattleComplete` L721, `cleanupLobby` L1948, boss death (L636, L698) | **Yes**, except after a consensus team attack |
| Modifier loop (`modifierIntervalHandle`, 10 s) | first vote → `startModifierLoop` (L354, impl L759) | same; also self-stops if `boss.hp <= 0` | Yes |
| Minion loop (`minionAttackIntervalHandle`, 4 s) | `initializeCombat` if spectators exist (L525, impl L792) | same | Yes (and from combat init, i.e. even before votes) |
| Consensus countdown (`countdownIntervalHandle`, 1 s tick, 10 s) | `estimation:full_consensus_reached` → `startCountdown` (L239/L312) | `completeCountdown` L291, `cleanupLobby` L1960 | keep |
| `applyTeamAttack` (500 ms `setTimeout`, L304) | countdown complete | runs once; calls `handleBattleComplete` (the only non-cleanup place loops stop) | keep |
| Telegraph/respawn `setTimeout`s (L967, 1074, 1191, 1232) | per attack | untracked | fire up to a few seconds late (Pitfall 7) |
| Down timer (`downTimerHandle`, 10 s) | `downPlayer` L1383 | `permanentlyDownPlayer` L1393 | runs; turns a downed player into a ghost, not damage |
| Revival interval sessions | `startRevival` | complete/cancel | allowed in discussion; Phase 61 will gate |

`GameState.endBattleIfPartyDown` (G:270) only acts when `gamePhase==='battle'`, so game-over cannot fire in discussion, but players can be damaged and downed there (the D-21 problem). The consensus path itself keeps the loops alive for the 10.5 s between reveal and `applyTeamAttack`.

**Recommended stop seam:** add `CombatManager.stopAttackLoops(lobbyId): void` that clears exactly `boss.attackTimerHandle`, `modifierIntervalHandle`, `minionAttackIntervalHandle`, sets a `loopsStopped` guard on the combat state used by the telegraph/boss-origin damage paths (Pitfall 7), emits nothing, and leaves countdown/boss HP/players untouched. Refactor `handleBattleComplete` to call it (+ emit `combat:battle_complete`). EstimationManager calls `deps.combat.stopAttackLoops(lobbyId)` inside `revealRound`, **before** emitting `estimation:full_consensus_reached` (so ordering is deterministic and no test depends on listener order). `beginRound`'s battle seam re-initialises combat (`cleanupLobby` + `initializeCombat`), which resets the guard. Test: after reveal, advance fake timers 60 s with a combat state, assert zero `combat:player_damaged`/`combat:minion_attack`/`combat:modifier_updated`; assert the countdown still completes and `combat:boss_defeated`/team attack still occurs on consensus.

## Host timer machinery to delete (question 6)

- `GameState.startTimer` (G:1856), `clearTimer` (G:1882), `autoRevealOnTimerExpiry` (G:1895), `forceReveal` (G:1906), field `timerIntervals` (G:36). No callers outside `gameState.ts` (grep over `server/`, tests included). The `TimerState` import (G:1) is then unused.
- Contract kept: `lobby.currentTimer?: TimerState { startedAt, durationMs, isActive }` (`shared/gameEvents.ts:86,116`), `Lobby.timerSettings?: TimerSettings { enabled, durationMinutes }` (L97), `LobbySync.pendingActions.timers` (L235; only filled by GameState's dead reconnect, live reconnect returns `pendingActions: {}` from SessionManager, SM:975-1000, but the lobby itself carries `currentTimer`).
- `TimerDisplay.tsx` contract: renders only when `currentLobby.timerSettings.enabled` and `currentLobby.currentTimer.isActive` and `remainingTime !== null`; recomputes from `startedAt + durationMs`. So the manager should set `currentTimer` only when the host enabled the timer (D-11) and must set `isActive: false`/`undefined` when voting ends.
- `update_timer_settings`: handler `websocket.ts:1478` → `SessionManager.updateTimerSettings` (SM:716, host-only) → `session:settings_updated`. Zod: `TimerSettingsSchema` at `shared/socket-schemas.ts:104` (`durationMinutes: z.number().positive()`), used by `UpdateTimerSettingsPayloadSchema` (L340) and `create_lobby` options (L211). Clamp to {1,2,3,5,10,15} there; dropdown is `LobbySettingsDialog.tsx` L60-96.
- D-13: read `lobby.timerSettings` only inside `beginRound`/`armTimeout`; the settings handler must not touch the running timer.

## Dead paths (question 7, D-24) — reachability

| Path | Location | Proof unreachable | Tests to delete/rewrite |
|---|---|---|---|
| `GameState.proceedNextLevel` | G:694-734 | no caller (live path inlined at `websocket.ts:1093`); `proceedToNextPhase` JSDoc points at it | none found calling it; stale comments at `eventHandlers.ts:227` ("gameState.proceedNextLevel"), `gameState.ts:1007` |
| `startGame`, `proceedToNextPhase` | G:984, G:1010 | `@deprecated`, no websocket caller | none found |
| Host timer family | G:1856-1919 | no callers | none |
| GameState disconnect/reconnect copy: `disconnectedPlayers`, `reconnectTokens`, `disconnectWatchdog`, `processDisconnectedPlayers`, `generateReconnectToken`, `validateReconnectToken`, `promoteNewHost`, `handlePlayerDisconnect`, `attemptPlayerReconnect`, `cleanupExpiredTokens`, `DISCONNECT_GRACE_PERIOD`, `TOKEN_*`, `isPlayerDisconnected` | G:42-47, 100-233, 318-469, 1212 | Live disconnect/reconnect is SessionManager (`websocket.handlers.ts:154, 248`). `handlePlayerDisconnect` has no caller outside tests of SessionManager's own copy; the map is always empty | `gameState.test.ts:167-210` ("MAINT-01 testability seam": `startWatchdogs` option, one-watchdog and no-revival-timer assertions) must be rewritten/deleted with the watchdog; check `gameState.test.ts` for any `handlePlayerDisconnect`. `websocket.autoAdvance.reconnect.test.ts` and `SessionManager.test.ts` use SessionManager's methods (keep) |
| `GameState.removePlayer` (host transfer to `players[0]`) | G:476-514 | only caller is `processDisconnectedPlayers` (dead). The comment at G:471-475 says it is intentionally retained until the watchdog goes: that moment is now. SessionManager's `removePlayer` (SM:463, host transfer L506-528) stays | the NOTE comment goes away; `routes.ts:184` uses `gameState.getLobbyCount()` (keep) |
| `forceVotingProgression` | G:1301; `websocket.ts:1347-1397`; `shared/gameEvents.ts:313`; `shared/socket-schemas.ts:363, 591, 709` (`ForceVotingProgressionPayloadSchema`); `specs/asyncapi.yaml:95, 552` | no client emitter (grep over `client/src`) | none; remove from asyncapi + `npm run lint:asyncapi-spec`/`validate:specs` must stay green |
| `GameState.forceReveal` | G:1906 | no callers | none |

After deletions `gameState.ts` should keep: lobby aliasing (`syncPlayerToLobby`, `getLobby*`), combat projection (`syncPlayerCombatProjection`, `handleCombatPlayerDowned`, `endBattleIfPartyDown`), attack/heal/ring helpers, `initializeCombatForCurrentTicket` (or its moved equivalent), `abandonQuest`, `returnToLobby`, `startBattle`'s non-estimation validation (or fold into a manager `startRound` call). Many other GameState methods are also unreachable (`assignTeam`, `changeOwnTeam`, `selectAvatar`, `addTickets`, `removeTicket`, `healParty`, `addTicketsToLobby`...): out of scope for ESTM-04's list; note for Phase 62.

**Grep gate (final plan):** `rg -n "proceedNextLevel|startTimer|clearTimer|autoRevealOnTimerExpiry|timerIntervals|proceedToNextPhase|\.startGame\(|forceVotingProgression|forceRevealScores|GameState\.forceReveal|isPlayerDisconnected|disconnectWatchdog|handlePlayerDisconnect|attemptPlayerReconnect|votingTimeouts|consensusCountdownIntervals|startVotingPhase" server shared client/src specs` must return only SessionManager's own `handlePlayerDisconnect`/`attemptPlayerReconnect` and `EstimationManager` internals (allow-list in the script).

## wireDomains and manager template (question 8)

- `wireDomains(ctx)` (`domains/index.ts:411`) takes already-built managers in `WireDomainsContext`, registers named-const listeners on `ctx.eventBus`, returns `{ dispose() }` that `bus.off`s each. Module bottom calls it once for production (L610). Managers themselves are module-scope instances built with injected deps (`new CombatManager({ eventBus, getPlayerTeam, ... })`, L85) and subscribe in their constructors (`CombatManager.ts:214-220`).
- `index.test.ts` asserts exact listener counts per event on a fresh `ScopedEventBus` (e.g. `session:lobby_destroyed` = 3, L65). Adding estimation listeners to `wireDomains` means updating those expectations and `makeMockDeps` (add `estimationManager` mock).
- Prescriptive wiring: construct `estimationManager` next to `combatManager` in `index.ts` with deps from `sessionManager`/`combatManager`/`getClientEventEmitter()` (lazy). Register in `wireDomains`: `session:lobby_destroyed → cleanupLobby`; `session:player_left`, `session:team_changed`, `session:player_disconnected → scheduleCompletionRecheck` (deferred, Pitfall 1); `session:phase_changed` (leaving `battle`) → clear voting timer. Add the four named consts to `dispose()`.
- Test template: `SessionManager.test.ts`/`CombatManager.test.ts` build the class with a fresh `ScopedEventBus` and fake callbacks; do the same (no singletons) for `EstimationManager.test.ts`.

## Reveal cascade, reward listeners, payloads (question 9)

Order today (all three reveal paths): `lobby.gamePhase='reveal'` → `revealScores`: build scores, `recordRoundConsensus`, if round consensus emit `estimation:full_consensus_reached { lobbyId, ticketId, voterIds: [...dev, ...qa players with a vote], votingStartedAt? }` (G:1394-1400), set `discussion` (G:1404) → per-team `estimation:votes_revealed { votes, team }` for teams with members (dev then QA) → `session:phase_changed { oldPhase:'battle', newPhase:'discussion' }` (no `completedTickets`). Paths: submit completion (`websocket.ts:906-936`), timeout (`emitRevealCascade`), `force_reveal` (`websocket.ts:1224-1245`).

`roundConsensus` = at least one team has a numeric vote and every voting team agrees internally (G:1385-1386), which differs from the stricter `teamsAgree` used for Advance Now (both teams must agree on the same number). Do not unify them (D-20).

| Subscriber | Source | Uses | Exactly-once guard |
|---|---|---|---|
| ProgressionManager | `ProgressionManager.ts:193, 220` | `payload.voterIds ?? getVoters` → +XP each | none; relies on one emit per ticket |
| ClassMasteryManager | `:77` | same pattern | none |
| ComboManager | `ComboManager.ts:81, 231-261` | `votingStartedAt ?? getVotingStartTime` → consensus ultimate via `combatManager.applyComboMultiplier` | `consensusUsed` set keyed `${lobbyId}:${ticketId}` (note: persists across a replay of the same ticket ids in the same lobby after `return_to_lobby`; pre-existing, Phase 62) |
| StatsTracker | `StatsTracker.ts:69, 111` | `voterIds ?? lobbyVoters` → `consensusCount++` | none |
| CombatManager | `CombatManager.ts:217, 312` | `startCountdown(lobbyId)` | `combatState.countdownActive` guard |
| ClientEventEmitter | — | does not bridge this event to clients | n/a |
| `discussion_ended` listeners | `completeConsensus` (G:1655) | `index.ts:461` (items to non-spectators), `ClientEventEmitter.ts:161` | emitted once per ticket close |

Keep `votingStartedAt` set before the reveal and never overwritten between `beginRound` and the emit. `StatsTracker.handlePhaseChange` (L201) reacts to `victory`/`game_over` only.

## Team switch, leave, disconnect (question 10, D-18/D-19)

- Leave: `leave_lobby` (`websocket.ts:619`) → `sessionManager.removePlayer` (SM:463) → emits `session:player_left`. Same event from the disconnect sweeper (`processDisconnectedPlayers`, websocket.ts:205), `reapIdleLobbies` (SM:417) and the stale-name removal in `joinLobby` (SM:301).
- Disconnect: `handleDisconnect` (`websocket.handlers.ts:248`) → `sessionManager.handlePlayerDisconnect` (SM:873) → emits `session:player_disconnected` (SM:925). Connection state lives in `SessionManager.disconnectedPlayers` (private, SM:77): add a public `isPlayerDisconnected(playerId)`; this is what replaces GameState's always-false check, and it changes behavior in a good way (Strategy 2 "all connected voted" starts working). It makes a recheck on `session:player_disconnected` worthwhile too.
- Team switch: `change_own_team` (`websocket.ts:543`) → `changeOwnTeam` → `updatePlayerTeam` emits `session:team_changed { playerId, oldTeam, newTeam }`; host `assign_team` (L520) → `assignTeam` emits nothing (Pitfall 9). Existing side effect: spectator→voter kills the minion (`handleSpectatorSwitchToVoter`, L560-566).
- D-19 implementation: on `session:team_changed` with `newTeam === 'spectators'` during `battle`, set `currentScore = undefined; hasSubmittedScore = false` for that player, then recheck. A voter→spectator switch during `discussion`: leave the vote alone (D-19 says "before the reveal"); the consensus calculation already ignores spectators because it filters by team.
- Recheck must call the same `checkCompletion` (rules: all voted / all connected voted / 75% after 30 s with 2+ connected) and, if satisfied, `revealRound('recheck')`. It must never reveal with zero votes (rule 1 requires `nonSpectators > 0` and all submitted, so at least one vote exists).

## Existing tests, gaps and fake-timer patterns (question 11)

Baseline: 9 relevant files, 87 tests, all green, ~4 s (`vitest run` of the files below). [VERIFIED: ran this session]

| File | Covers | Reaches into private state |
|---|---|---|
| `server/gameState.voteCast.test.ts` | first vote emits `vote_cast`, boss attacks start (uses `vi.useFakeTimers`) | `votingTimeouts` |
| `server/gameState.consensusRewards.test.ts` | reveal emits `full_consensus_reached` with `voterIds/votingStartedAt` (6 cases) | `lobbies` |
| `server/gameState.discussionFinalize.test.ts` | timeout → discussion → finalize/Advance Now/all-'?' spectator host/closing ticket events (ESTM-05) | `io`, `lobbies`, `votingTimeouts`, `consensusCountdownIntervals`; mocks `./domains/index.js` `getClientEventEmitter` |
| `server/gameState.test.ts` | autoAdvance gate, `handleVotingTimeout` (asserts stuck-in-`reveal` quirk without io, L136/146/248), watchdog constructor tests (L167-210), `initializeCombatForCurrentTicket` (L322) | many |
| `server/domains/battleCompleteNoDiscussion.test.ts` | `combat:battle_complete` is inert for estimation | none |
| `server/domains/index.test.ts` | `wireDomains` listener counts and dispose | — |
| `server/websocket.handlers.test.ts` | extracted handlers incl. `handleFinalizeEstimate` | none |
| `server/ticketProgression.test.ts` | Advance Now ticket skip | `lobbies` |
| `server/integration/gameFlow.test.ts` | countdown, minions, first-ticket combat activation | — |
| `server/metrics.recording.test.ts` | vote metrics via `submitScore` | `votingTimeouts` |

**Gaps (nothing covers):** ticket 2+ timeout; `proceed_next_level` end-to-end (it lives in a closure in `websocket.ts`, not callable from tests); `force_reveal`; stale-timer; no-vote timeout behavior; 75% rule time gating; the three reveal paths' wire order; combat during discussion; leave/switch/join mid-round; `wireDomains` coverage for estimation; `consensus countdown` completion via the 100 ms interval.

**Characterization tests to write first (plan 1, no behavior change, all must pass before refactor):**
1. Extract (pure move, no logic change) `handleStartBattle`, `handleProceedNextLevel`, `handleForceReveal` into `websocket.handlers.ts` with `(socket, data, deps)` signatures like `handleFinalizeEstimate` so they are unit-testable with `makeMockSocket`. This unblocks D-04's "`proceed_next_level` end to end".
2. `it.fails` (vitest) for the desired behavior that is broken today: "ticket 2 reveals at 3 minutes after `proceed_next_level`"; "force_reveal then proceed: a stale timer does not reveal ticket 2". They are green now and flip to red when fixed, forcing the author to change `it.fails` to `it` in the same commit.
3. INT-1 flow: vote → reveal (`submit_score` path and timeout path and `force_reveal` path) asserts `estimation:full_consensus_reached` emitted exactly once with `voterIds` and `votingStartedAt`, and that all five subscribers observe it (spy on `awardXP`, class XP, `combo:consensus_ultimate`, StatsTracker summary `consensusCount`, `combat:countdown_started`).
4. Wire order spy: per-team `estimation:votes_revealed` then one `session:phase_changed { battle → discussion }` for each of the three paths.
5. Completion rules (D-20): all voted; 75% before 30 s does not advance, after 30 s does; spectators excluded.
6. ESTM-06 pins (see above) and the ESTM-05 flow through handlers.
7. Combat loops currently run in discussion: a characterization test asserting damage events occur after a split-vote reveal (use `it.fails` for the desired "no damage" behavior).

**Fake-timer patterns in repo:** `vi.useFakeTimers()` + `vi.advanceTimersByTime(ms)` (`gameState.voteCast.test.ts:72-81`), `vi.useRealTimers()` in `afterEach`; time-sensitive 75 %/30 s rule needs `vi.setSystemTime`. Always clear `combatManager.cleanupLobby(id)` and the manager's lobby state in `afterEach`. Singletons: use unique lobby ids (`Math.random().toString(36)` pattern) and delete from `gs.lobbies`/`sessionManager`.

## `completeConsensus` boss coupling (question 12)

Lines G:1601-1686. Boss-coupled parts: early return `!lobby.boss` (L1603); `lobby.boss.currentHealth = 0` (L1629); `boss.defeated = true` in both branches (L1666, L1669); `createBossFromTickets` for the next ticket (L1672-1675). Boss-agnostic parts to keep in the manager: re-check consensus, resolve `storyPoints` (`finalEstimate ?? agreedScore`, skip with warn if undefined), clear `lobby.consensusCountdown`, `updateTeamCompetitionStats`, push `CompletedTicket` (with `teamBreakdown`), emit `estimation:discussion_ended { reason, finalEstimate }` inside try/catch, choose `next_level`/`victory`, advance `lobby.currentTicket`, emit `session:phase_changed` with `completedTickets`.

Seam: `battle.onTicketClosed(lobby, { hasNext })` implemented in `index.ts`/`bossFactory.ts`: sets `boss.currentHealth = 0`, `defeated = true`, and when `hasNext` pre-creates the next boss via `createBossFromTickets(lobby.tickets.slice(completed.length), activeParticipants)` (moved to `server/bossFactory.ts`). The manager's no-boss behavior: keep the current "return early" until Phase 56, guarded by an explicit test; when Phase 56 arrives the seam implementation (not the manager) decides. `battle.onRoundBegin` replaces `startBattle`'s boss creation (G:664-669) and `initializeCombatForCurrentTicket`. D-22 candidates found inside the moved code: (a) `teamBreakdown.consensusScore` takes the first numeric vote even when the ticket was host-finalized on a split vote (G:1641/1645); (b) `battleStartTime` not reset on later tickets; (c) `forceRevealScores` reveals with zero votes whereas D-23 states the rule as "at least one vote" (see Open Questions).

## Code Examples

### Guarding a re-armed timeout in a test (fake timers)
```typescript
// Source: repo pattern (gameState.voteCast.test.ts:72) adapted for the new manager
it('re-arms on a no-vote timeout and stays in battle (D-14)', () => {
  vi.useFakeTimers();
  const { manager, lobby } = makeManagerWithBattleLobby({ votes: 0 });
  manager.beginRound(lobby.id, 0);
  vi.advanceTimersByTime(3 * 60_000);
  expect(lobby.gamePhase).toBe('battle');
  expect(vi.getTimerCount()).toBeGreaterThan(0);          // re-armed
  manager.castVote('dev1', 5);
  vi.advanceTimersByTime(3 * 60_000);
  expect(lobby.gamePhase).toBe('discussion');
});
```

### Stale timer is a no-op on ticket 2
```typescript
it('a ticket-1 timer never fires into ticket 2', () => {
  vi.useFakeTimers();
  manager.beginRound(lobby.id, 0);
  vi.advanceTimersByTime(60_000);          // 2 min left on ticket 1's timer
  finishTicketOne(manager, lobby);         // reveal + finalize
  manager.beginRound(lobby.id, 1);         // proceed_next_level
  manager.castVote('dev1', 5);
  vi.advanceTimersByTime(2 * 60_000 + 1);  // would have fired ticket 1's timer
  expect(lobby.gamePhase).toBe('battle');
  vi.advanceTimersByTime(60_000);          // ticket 2's own 3 min
  expect(lobby.gamePhase).toBe('discussion');
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|---|---|---|---|
| EstimationManager with its own votes Map (deleted `510c23f`) | Votes only on lobby players, estimation logic in `gameState` | 2026-12-11 | Do not recreate a votes Map (D-02) |
| Reward events emitted by dead manager | Emitted from `revealScores`/`completeConsensus` (`00a74e8`) | 2026-12-11 | Payload carries `voterIds`/`votingStartedAt`; keep |
| `lobby_updated` full-state push | Fine-grained `session:*`/`estimation:*` events with seq | Phase 42 | New client-visible changes need a sequenced event |

**Deprecated/outdated:** `GamePhase` values `avatar_selection`/`scoring` remain in the union (CLAUDE.md); `redactLobbyForWire` still treats `scoring` as secret.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The one-off ESTM-06 observation was the 3-min timeout (or sole-voter completion) rather than a join-triggered path | ESTM-06 | A real join path exists that static review and the probe missed; mitigated by pinning tests plus the `reason` log field |
| A2 | A per-round roster snapshot (ids only, no vote values) satisfies D-02 while implementing D-16 | Anti-patterns, D-16 | User may consider it a second state copy; alternative is checking `player.hasSubmittedScore` at reveal and storing nothing, which loses "timed-out non-voters may still change vote in discussion" |
| A3 | Deferring the D-18 recheck with `setImmediate` is acceptable latency | Pitfall 1 | Tests need `vi.runAllTicks`/flush; a microtask may be enough |
| A4 | New sequenced wire event for timer re-arm (`estimation:timer_updated`) is acceptable | Pitfall 8 | Alternative: re-use `session:settings_updated`-style or accept that the client countdown restarts only on next lobby replacement |
| A5 | Routing `assignTeam` through `updatePlayerTeam` (so it emits) is in scope under D-22 | Pitfall 9 | It also changes client-visible behavior for host assignments; may need a UI check |
| A6 | `stopAttackLoops` with a `loopsStopped` flag is the right seam vs. CombatManager listening to `session:phase_changed` | D-21 | Both work; explicit call chosen for deterministic ordering |

## Open Questions (RESOLVED)

1. **D-23 says force-reveal's "today's rule: at least one vote", but `forceRevealScores` (G:802) has no vote check; only the dead `forceVotingProgression` does. The client button already requires `submittedCount > 0` (`ScoreSubmission.tsx:~232`).**
   - Recommendation: enforce `>= 1 vote` server-side in the manager (matches D-14/D-23 intent: no empty reveal). Add a test; treat as a deliberate tightening and call it out in the plan.
   - **RESOLVED:** enforced server-side in `EstimationManager.forceReveal` (rejects with `no_votes` → `game_error`), plan 53-05 Task 1, with the D-23 characterization `it.fails` flipped in 53-05 Task 2.
2. **Lobby rehydration from Redis:** does anything restore a lobby in `battle` after a restart? If so, the manager has no round state and no timer for it.
   - Recommendation: grep `cacheLobby` readers (`server/redis.ts`) in plan 2; if no restore path exists, record "not applicable".
   - **RESOLVED:** checked in plan 53-06 Task 3 (`git grep -n getCachedLobby -- server`) and recorded in 53-06-SUMMARY.md; if a reader exists, that task arms `beginRound` on the restore path and adds a test.
3. **ESTM-06 cause is not a join transition.** Confirm with the user that pinning + timer fixes is acceptable resolution rather than a hunt for a different original trigger.
   - **RESOLVED:** resolution = regression pins (53-02) + timer token/clear fixes (53-06) + deferred `queueMicrotask` recheck (53-07) + `reason` on every reveal log line; stated for user confirmation at verify-work in 53-07-SUMMARY.md and 53-12-SUMMARY.md.
4. **Joiners are not in CombatManager** (known from the 52 walkthrough: "nothing adds a rejoining player to `CombatManager`"): D-15 lets them vote, but they cannot attack or be hit. Out of scope here (Phase 62 / 61); mention in the plan's "not doing" list.
   - **RESOLVED:** not doing in Phase 53; deferred to Phase 62 and listed under "Not doing" in 53-07-SUMMARY.md and 53-12-SUMMARY.md.

## Environment Availability

Step 2.6: SKIPPED for external services (pure code/config change). Local tooling verified: Node/npm and Vitest 5.1.2 run (`npx cross-env NODE_ENV=test vitest run ...` works on Windows Git Bash). No database, Redis, or Docker needed for these tests (in-memory storage warning only).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.2, `happy-dom` env, globals on |
| Config file | `vitest.config.ts` (include `server/**/*.{test,spec}.ts`, `client/src/**`, `shared/**`) |
| Quick run command | `npx cross-env NODE_ENV=test vitest run server/domains/EstimationManager.test.ts server/estimation.characterization.test.ts` |
| Server estimation suite (~4 s today) | `npx cross-env NODE_ENV=test vitest run server/gameState.voteCast.test.ts server/gameState.consensusRewards.test.ts server/gameState.discussionFinalize.test.ts server/gameState.test.ts server/domains/battleCompleteNoDiscussion.test.ts server/domains/index.test.ts server/websocket.handlers.test.ts server/ticketProgression.test.ts server/integration/gameFlow.test.ts server/metrics.recording.test.ts` |
| Full suite command | `npm test` (then `npm run check`, `npm run lint`, `npm run lint:names`, `npm run lint:asyncapi-spec`) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| ESTM-01 | One manager owns round state; GameState no longer has vote/round fields; no vote Map | unit + grep gate | `vitest run server/domains/EstimationManager.test.ts` + grep gate script | Wave 0 |
| ESTM-02 | Ticket 2+ times out at 3 min / host minutes; ticket-1 timer is a no-op later; no-vote re-arm; clamp | unit (fake timers) + handler | `vitest run server/domains/EstimationManager.test.ts -t "timeout"` and characterization `it.fails` flip | Wave 0 |
| ESTM-03 | Exactly-once rewards across submit/timeout/force paths, payload has `voterIds`/`votingStartedAt`, all 5 subscribers observed | integration | `vitest run server/estimation.characterization.test.ts -t "consensus"` (extends `gameState.consensusRewards.test.ts`) | partly (consensusRewards) / Wave 0 |
| ESTM-04 | Dead paths gone | grep gate + tsc + tests rewritten | `npm run check` and `scripts/ci/check-dead-estimation.mjs` (or an `rg` step in the plan) | Wave 0 |
| ESTM-05 | Spectator host finalizes all-'?' discussion through the manager | unit + client | `vitest run server/domains/EstimationManager.test.ts -t "all question"`; `vitest run client/src/components/game/Discussion.test.tsx` | ✅ client / server tests exist in `gameState.discussionFinalize.test.ts:261-300` (port) |
| ESTM-06 | Join never moves phase; stale-name rejoin does not reveal; joiner counts (D-15) / watches (D-16) | unit + handler | `vitest run server/domains/EstimationManager.test.ts -t "join"` | Wave 0 |
| D-18/D-19 | leave/switch/disconnect recheck; vote cleared on switch to spectators | unit | `... -t "recheck"` | Wave 0 |
| D-21 | no combat damage/modifier/minion events after reveal; countdown + boss-defeat still work | unit/integration | `vitest run server/domains/CombatManager.test.ts -t "stopAttackLoops"` and manager test | Wave 0 |
| D-11/D-12 | timer shown only when enabled; schema clamps | unit | `vitest run shared/clientEventSchemas.contract.test.ts client/src/components/game/TimerDisplay.test.tsx` | contract ✅; TimerDisplay test Wave 0 |

### Sampling Rate
- **Per task commit:** quick run command above plus the touched file's existing test.
- **Per wave merge:** server estimation suite + `npm run check`.
- **Phase gate:** `npm test`, `npm run check`, `npm run lint`, `npm run lint:names`, `npm run lint:asyncapi-spec`, grep gate, then `/gsd:verify-work`.

### Wave 0 Gaps
- [ ] `server/estimation.characterization.test.ts` — D-04 tests (handlers extracted first)
- [ ] `server/domains/EstimationManager.test.ts` — unit tests with fake deps
- [ ] `server/websocket.handlers.ts` — `handleStartBattle`/`handleProceedNextLevel`/`handleForceReveal` extraction (needed for the above)
- [ ] `client/src/components/game/TimerDisplay.test.tsx` — shown only when enabled and in `battle`
- [ ] Update `server/domains/index.test.ts` listener counts when `wireDomains` gains estimation listeners

## Security Domain

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | no (unchanged) | — |
| V3 Session Management | no | — |
| V4 Access Control | yes | host-only checks on `start_battle`, `proceed_next_level`, `force_reveal`, `advancePhaseNow`, `finalize_estimate`, `update_timer_settings` use `socket.data.playerId` (never payload ids; H-2). Keep identity from the socket; the removed `forceVotingProgression` trusted a payload `lobbyId` for broadcast only |
| V5 Input Validation | yes | zod `ClientEventSchemas` gateway; clamp `durationMinutes` (D-12); `isValidEstimationScore` for votes and finalize |
| V6 Cryptography | no | — |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Vote value leak before reveal on join/reconnect/new event | Information disclosure | New `estimation:timer_updated` must carry no vote data; keep `redactLobbyForWire` on every full-lobby emit. Note existing leak candidate (Phase 62): `socket.to(lobby.id).emit('player_joined', { player, lobby })` at `websocket.ts:470` sends the unredacted lobby |
| Huge or zero timer length (DoS / instant reveal) | Tampering / DoS | schema restricts to {1,2,3,5,10,15}; manager defensive clamp |
| Non-host triggers reveal/advance | Elevation of privilege | host check from `socket.data.playerId`; tests for each handler |
| Timer-per-lobby leak | DoS | `cleanupLobby` on `session:lobby_destroyed`; clear on leaving battle |

## Recommended plan/wave breakdown (consistent with D-05)

Overlap analysis: `server/websocket.ts` (every flow swaps a handler), `server/gameState.ts` (every flow deletes from it) and `server/domains/index.ts` (manager construction, wiring) are touched by nearly every plan, so plans 2-7 are **sequential**; only plan 1's test authoring and the client/schema work inside plans 2 and 4 can run in parallel with other waves.

| Plan | Scope | Files (conflict set) | Parallel? |
|---|---|---|---|
| 53-01 Characterization + handler extraction | Pure move of `start_battle`, `proceed_next_level`, `force_reveal` bodies into `websocket.handlers.ts`; new `estimation.characterization.test.ts` (incl. `it.fails` for ticket-2 timeout, stale timer, combat-in-discussion; ESTM-06 pins; INT-1 exactly-once; wire order; 75 %/30 s rule) | `websocket.ts`, `websocket.handlers.ts`, new tests | gate for everything; all later plans run it |
| 53-02 Manager skeleton + `beginRound` + voting timeout (ESTM-02) | `EstimationManager` (deps, rounds map, token guard, durations, `currentTimer`, D-14 re-arm, `cleanupLobby`), construct in `index.ts`, `wireDomains` cleanup + phase-leave clear; route `start_battle`/`proceed_next_level` through `beginRound`; delete `startVotingPhase`, `handleVotingTimeout`, `votingTimeouts`, the host-timer family (`startTimer`, `clearTimer`, `autoRevealOnTimerExpiry`, `forceReveal`, `timerIntervals`); zod clamp; flip `it.fails`; rewrite `gameState.test.ts`/`voteCast`/`metrics.recording` reach-ins | `EstimationManager.ts`, `index.ts`, `index.test.ts`, `gameState.ts`, `websocket.ts`/handlers, `shared/socket-schemas.ts`, tests | server part sequential; client `TimerDisplay` gating + `estimation:timer_updated` handler (separate task, disjoint files) can run alongside |
| 53-03 Submit + completion + joiners/leavers (ESTM-06, D-15/16/18/19/20) | `castVote`, `checkCompletion` reading `SessionManager.isPlayerDisconnected`, deferred recheck listeners (`player_left`, `team_changed`, `player_disconnected`), `assignTeam` emits, roster snapshot for D-16; delete `submitScore`, `checkVotingCompletion`, `isPlayerDisconnected`; client `team_changed` vote reset | `EstimationManager.ts`, `SessionManager.ts`, `gameState.ts`, `websocket.ts`, client `eventHandlers.ts` | sequential after 02 |
| 53-04 Reveal + cascade + force path + combat stop (ESTM-03, D-21, D-23) | `revealRound` (single `full_consensus_reached` emit, cascade, `reason` log), route `submit_score`/`force_reveal`, `CombatManager.stopAttackLoops` + `loopsStopped` guard, delete `revealScores`, `emitRevealCascade`, `forceRevealScores`, `forceVotingProgression` + schema/`gameEvents`/asyncapi/contract test entries | `EstimationManager.ts`, `CombatManager.ts`(+test), `websocket.ts`, `gameState.ts`, `shared/*`, `specs/asyncapi.yaml` | sequential after 03 |
| 53-05 Discussion (ESTM-05) | `updateDiscussionVote`, pure `computeTeamConsensus`, `evaluateDiscussion` (countdown), `advance`, `hostFinalizeEstimate` into manager; `handleFinalizeEstimate` deps switch; delete GameState copies; port discussionFinalize tests | `EstimationManager.ts`, `websocket.ts`, `websocket.handlers.ts`, `gameState.ts`, tests | sequential after 04 |
| 53-06 Ticket close + battle seam (D-22) | `closeTicket`, `bossFactory.ts`, `battle.onRoundBegin/onTicketClosed`, move `initializeCombatForCurrentTicket`; D-22 fixes each with own test+commit | `EstimationManager.ts`, `bossFactory.ts`, `index.ts`, `gameState.ts` | sequential after 05 |
| 53-07 Dead-path deletion + grep gate (ESTM-04) | Delete `proceedNextLevel`, `startGame`, `proceedToNextPhase`, GameState disconnect/reconnect copy, watchdog, `GameState.removePlayer`, stale comments; rewrite `gameState.test.ts` watchdog tests; grep-gate script/step in CI | `gameState.ts`, tests, CI/script | last |

Commit scopes must be from `auth/game/ui/api/db/infra/deps/ci` for PR titles (memory note); local commitlint is looser. Keep `npm run lint:names` clean (no retired name).

## Project Constraints (from CLAUDE.md)

- Conventional Commits `type(scope): description`, enforced by commitlint/husky; PR titles only allow scopes `auth/game/ui/api/db/infra/deps/ci` (CI check).
- App name is **ScrumMonsters**; the retired name must not appear (`npm run lint:names`, also pre-commit and CI).
- Tests: Vitest + happy-dom, files beside source (`server/**/*.test.ts`); path aliases `@` and `@shared`; setup `client/src/test/setup.ts`.
- All WebSocket events are declared in `shared/gameEvents.ts` first (interface, then handler in server, then client); state sync uses fine-grained domain events through `eventBus` bridged by `ClientEventEmitter` (seq + timestamp); the legacy full-state event is retired.
- Production deploys auto-run on push to `main` (docker.yml → deploy-lightsail.yml): isolate or branch before pushing work that would break CI mid-flight (memory note).
- No project skills found under `.claude/skills` relevant to server estimation (not enumerated further).

## Sources

### Primary (HIGH confidence)
- Local source read this session: `server/gameState.ts` (L1-1941), `server/websocket.ts` (L120-1500), `server/websocket.handlers.ts`, `server/domains/{index,SessionManager,CombatManager}.ts`, `server/events/{ClientEventEmitter,eventTypes}.ts`, `server/domains/{Progression,Combo,Stats,ClassMastery}Manager.ts` (consensus handlers), `shared/{gameEvents,socket-schemas}.ts`, client `TimerDisplay.tsx`, `ScoreSubmission.tsx`, `eventHandlers.ts`, `GamePage.tsx`
- Existing tests listed in "Existing tests" (read headers; ran 9 files: 87 passed)
- Throwaway probe (deleted) confirming: join does not change phase; timeout fires with join present; `votingTimeouts` still armed after `forceRevealScores`
- `.planning/phases/53-.../53-CONTEXT.md`, `.planning/REQUIREMENTS.md`, `.planning/research/ARCHITECTURE-simple-mode-content.md` (L12-56, 130-149, 210, 277-281), `.planning/milestones/v6.0-MILESTONE-AUDIT.md` (L85-100), `.planning/phases/52-.../52-WALKTHROUGH.md`

### Secondary / Tertiary
- None (no external documentation needed; all findings are codebase facts)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH, no new packages
- Architecture: HIGH, seams verified against code; wiring details MEDIUM until the first plan compiles
- Pitfalls: HIGH for 1-3, 6-7, 9 (read from code and probed); MEDIUM for 8 and 10 (client behavior read, not run in a browser)
- ESTM-06 cause: MEDIUM (explanation, not reproduction)

**Research date:** 2026-12-12
**Valid until:** about 14 days, or until `server/gameState.ts` or `server/websocket.ts` change materially (fast-moving files; Phases 54-56 depend on this)
