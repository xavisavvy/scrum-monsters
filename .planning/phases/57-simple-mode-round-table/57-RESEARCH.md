# Phase 57: Simple Mode Round Table - Research

**Researched:** 2026-12-18
**Domain:** Server seat assignment + reveal policy + vote secrecy (Express/Socket.IO domain managers) and a DOM round-table UI (React 19 + framer-motion 15)
**Confidence:** HIGH on server/client code facts (all read in this session, two leaks reproduced by running code); MEDIUM on mobile performance numbers (budgeted, not measured)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
D-01..D-27 in `.planning/phases/57-simple-mode-round-table/57-CONTEXT.md` are locked. The planner MUST read that file; the load-bearing ones are:
- D-01/D-02/D-07: Developers on one half, QA on the other; seats are server-assigned, stable across reconnects, never derived from list order; a freed seat is reused by the next joiner on that side; a team switch moves the player to the first free seat on the new half (spectators go to the bench).
- D-03/D-04: round or wide-oval table on desktop/landscape; tall oval with seats down both long sides on phone portrait; fixed max table seats (planning picks ~12, split by team), extra voters on an outer ring of stools, each with a card slot; nobody moves when the count changes.
- D-05/D-14: spectators on a bench with a "Watching" label and no card slot; no separate who-has-voted list (screen-reader-only list instead).
- D-10/D-11: empty outline before voting, face-down card after; deck stays open after voting; the changed card stays face-down.
- D-12/D-13: a ☕ "Need a break" card next to `?`, counts like `?`, ignored for the result, shows "☕ N want a break", Simple only.
- D-16..D-21: flip with stagger; results stay on the table with per-team spread and consensus/nearest card (numeric: median rounded up to the next card; T-shirt: middle size, larger on even); live re-vote flips in place; "Finalize N" per team half for host/co-hosts; `Discussion` vote grid is not shown in Simple.
- D-22..D-27: manual reveal by default (server must NOT auto-reveal on last vote); auto-reveal on = 3 s "Revealing..." countdown; 15 s-class reconnect grace so a reload never reveals; timer expiry reveals even with auto-reveal off; with timer off only the "re-arm" behaviour remains (no safety reveal); auto-reveal setting is Simple-only.
- Carried: Simple screen is its own component (no Simple branches in `BattleScreen`); `'battle'` phase string means "round in progress"; vote values cross the wire only at reveal; use `selectOwnHasSubmitted`; no new runtime dependencies; DOM table, not R3F.

### Claude's Discretion
Exact seat cap and ring geometry as pure tested helpers; how the seat index is stored/sent and survives Redis-cached lobbies; how auto-reveal and the countdown live on the server (setting name, timer generation guard) and the reconnect-grace length; sounds (only if cheap); exact copy; whether the ticket card stays at the top (UI-SPEC decided: stays at top).

### Deferred Ideas (OUT OF SCOPE)
Throwing/splats/"most thrown at" (Phase 58); Simple end-screen wording/art; Settings music transport controls; ☕ card in Battle; a host "fresh hidden re-vote" button; delaying the disconnect recheck for Battle (D-24 covers Simple only).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| SIMPLE-03 | Round table, server-assigned seats that survive reconnects and don't shift | Seat model on `Player.seatIndex` assigned in `SessionManager` (Architecture Pattern 1); `getSeatPosition` pure geometry (Pattern 5) |
| SIMPLE-04 | Face-down card at seat once voted; no client receives vote values pre-reveal (snapshots included) | Three existing leak paths found and reproduced (Pitfall 1); redaction fix list; payload-scan test |
| SIMPLE-05 | Cards flip on reveal; table shows spread and consensus/nearest | `computeNearestCard` (Pattern 6), flip pattern (Pattern 7), reveal events (State Machine section) |
| SIMPLE-06 | Change vote pre-reveal, play `?` and break, re-vote, next ticket | Resubmission already supported server-side; `'break'` vote value (Pattern 3); `update_discussion_vote` for post-reveal; ScoreSubmission `hand` layout |
| SIMPLE-07 | Spectators have a place, no combat role | Spectators get no seat (`seatIndex` undefined); `SpectatorBench` |
| SIMPLE-09 | Host can enable the voting timer in Simple | Timer already exists end-to-end; Phase 57 work is the D-26/D-27 behaviour in `onVotingTimeout` |
| SIMPLE-10 | Auto-reveal option, off by default | `EstimationSettings.autoReveal` + reveal policy + 3 s countdown (Pattern 2, 4) |
| SIMPLE-11 | Phone portrait/landscape with 8+ players, 44px targets, reduced motion | Layout/perf budget (Pattern 5, 7), Pitfalls 8-10, Validation Architecture |
</phase_requirements>

## Summary

The server side is mostly a **policy change in `EstimationManager` plus a seat field in `SessionManager`**, and the biggest risk is not the new features but three **existing pre-reveal vote leaks** that make SIMPLE-04 false today: `redactLobbyForWire` strips `players[]` but leaves `lobby.teams.*[]` (same object references, still carrying `currentScore`); `socket.to(lobby.id).emit('player_joined', { player, lobby })` broadcasts the raw lobby to everyone on every mid-round join; and `lobby_sync.yourPlayer` / `lobby_joined.player` carry the voter's own `currentScore` on reconnect. I reproduced the `teams` leak by running `redactLobbyForWire` on a real `SessionManager` lobby in phase `battle` (the wire copy had `teams.developers[0].currentScore === 8` while `players[0].currentScore` was undefined). These must be fixed in Wave 1 with a payload-scan contract test before any card UI is built.

The Redis lobby cache is **dead code** in this repo (`GameStateManager.syncLobbyToCache` is never called; `getCachedLobby`/`getAllActiveLobbies` have no callers), so there is no hydrate path. The in-memory `SessionManager` lobby is the single source of truth; a restart already loses all lobbies. A `seatIndex` on `Player` is therefore only a type/builder/event-payload change, not a persistence change.

The client side builds a DOM table (framer-motion 15.0.2 installed, `useReducedMotion` available; Motion docs confirm the `rotateY` + `backface-visibility: hidden` flip with `transformPerspective`). Several CONTEXT/UI-SPEC statements do not match the code and need decisions before planning (see Open Questions): per-team "Finalize N" has no server counterpart (finalize is one atomic `finalize_estimate`), the host-finalize rule forces a split team's pick to be one of its voted values (nearest-card prefill can violate it), `PlayerActionsMenu` is host-only and has no "kick", D-07's "vote cleared as today" is only true for moves to Spectators, and the 32-player lobby cap is not enforced anywhere.

**Primary recommendation:** Plan in four waves: (0) shared types + failing tests (leak scan, seat stability, reveal policy, nearest-card); (1) server: redaction fixes, `seatIndex`, `'break'` vote, reveal policy + countdown + grace behind the Simple mode profile, `autoReveal` setting; (2) client pure helpers and table components; (3) integration (ScoreSubmission `hand`, host bar, SimpleScreen, settings dialog) plus e2e/a11y/visual. Do not start card UI before the redaction fixes land.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Seat assignment / stability | API / Backend (`SessionManager`) | Browser (renders `seatIndex`) | D-02: server-owned; client never derives seats |
| Vote secrecy (redaction) | API / Backend (`ClientEventEmitter`, `websocket.ts`, handlers) | — | Values must never leave the server pre-reveal |
| Reveal gating, countdown, grace, timer | API / Backend (`EstimationManager` + Simple profile) | Browser (displays countdown/status) | Server owns phase transitions and timers (generation guards) |
| ☕ break card validity | API / Backend (`castVote`, `isValidEstimationScore` mode gate) | Browser (deck option) | Server must reject it in Battle (D-13) |
| Seat geometry, card flip, spread text | Browser (pure helpers + DOM) | — | Pure presentation of server state |
| Nearest-card computation | Shared (`shared/` pure fn) | Browser (display), Server (optional prefill validation) | One implementation, used by both tiers (same pattern as `teamConsensus.ts`) |
| Auto-reveal setting persistence | Browser (`LobbySettingsStorage` preset) | API (zod schema + `SessionManager.updateEstimationSettings`) | Follows `autoAdvance` |
| Host reveal action | API (`force_reveal`, existing) | Browser (host bar button) | No new client event needed |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| framer-motion | 15.0.2 installed (npm latest 15.0.3) [VERIFIED: node_modules + npm view] | Slide-in card, rotateY flip, `AnimatePresence`, `useReducedMotion` | Already in package.json; locked "no new dependencies" |
| React | 19.3.x [VERIFIED: package.json] | UI | existing |
| zustand | existing | `useGameState` store | existing |
| zod | existing | `shared/socket-schemas.ts` client-event validation | existing gateway |
| vitest 5.1.2 + happy-dom + @testing-library/react | existing [VERIFIED: vitest run output] | Unit/component tests | project standard |
| Playwright | existing (`e2e/`) | E2E/visual/a11y | project standard |

### Supporting / Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `SpriteRenderer` per seat | CSS-only sprite frame (`background-position` of the idle frame) | `SpriteRenderer` is a fixed 60px box and runs `useImageDimensions` (an Image load per seat) plus a shared-clock `setState` per seat; at 32 seats a static first-frame CSS sprite + CSS bob is cheaper. `SpriteRenderer` does honour reduced animations via `useQuality` (`useSpriteAnimation.ts:74,100`). Recommend `SpriteRenderer` scaled with a wrapper `transform: scale()` for fidelity, falling back to a static frame when `players > 16`. [ASSUMED: perf threshold] |
| Per-card `perspective` on a shared ancestor | `transformPerspective` on each rotating element | Ancestor `perspective` only reaches direct children, and seats are absolutely positioned wrappers; per-element `transformPerspective` (a Motion value) avoids needing `preserve-3d` up the tree. |

**Installation:** none. No new packages. (Package Legitimacy Audit: not applicable, no packages are installed; slopcheck not run.)

**Version verification:** `node -e "require('./node_modules/framer-motion/package.json').version"` -> 15.0.2; `npm view framer-motion version` -> 15.0.3. [VERIFIED]

## Architecture Patterns

### System Architecture Diagram

```
 join_lobby / reconnect_with_token / change_own_team / assign_team
        |
        v
 SessionManager (in-memory lobby, source of truth) --assign/free seatIndex--> Player.seatIndex
        |  emits session:player_joined{seatIndex}, session:team_changed{seatIndex}
        v
 ClientEventEmitter (seq+timestamp) --> room            full snapshots: redactLobbyForWire(lobby)
                                                        (players[] AND teams[*], yourPlayer, player_joined)
 submit_score ---> EstimationManager.castVote ---> player.currentScore (server only)
        |                |-- emits estimation:vote_cast {hasVoted} (value masked)
        |                v
        |      revealPolicy(lobby)  (Simple profile)
        |        |-- Battle: all_voted/majority -> revealRound immediately (unchanged)
        |        |-- Simple, autoReveal off: never auto-reveal on completion
        |        |-- Simple, autoReveal on : start 3 s countdown (guarded) -> revealRound('all_voted')
        |        '-- grace: disconnected voter blocks completion for 15 s, delayed recheck
 force_reveal (host/co-host, >=1 vote) ---------------------------> revealRound('host_force')
 voting timeout (timer on)  ---------------------------------------> revealRound('timeout')  [Simple: even with autoReveal off]
 voting timeout (timer off) ---> Simple: only re-arm, never reveal  (Battle: unchanged 3 min reveal)
        |
 revealRound: gamePhase 'battle'->'discussion'; emits estimation:votes_revealed per team (ONLY value carrier),
              session:phase_changed, evaluateDiscussion -> estimation:discussion_status {teamStatuses}
 update_discussion_vote (post-reveal live re-vote) -> estimation:discussion_vote_updated {playerId, score}
        |
        v
 Client store (useGameState)  --players[].seatIndex, currentScore (post reveal only)-->
   SimpleScreen -> SimpleTable (seats at getSeatPosition(seatIndex,team,layout)) -> SeatCard flip
                -> TeamHalfResult (spread + computeNearestCard + finalize)  -> SpectatorBench
                -> ScoreSubmission layout="hand"  -> SimpleHostBar (Reveal cards / Advance Now / End Session)
```

### Recommended Project Structure
```
shared/
├── nearestCard.ts            # computeNearestCard + vote spread (pure, tested; used by client, optionally server)
├── gameEvents.ts             # + Player.seatIndex, VoteValue/BREAK_VOTE, EstimationSettings.autoReveal, events
└── socket-schemas.ts         # + 'break' in ScoreValueSchema, autoReveal in EstimationSettingsSchema
server/domains/
├── SessionManager.ts         # seat assign/free (applyTeamChange, joinLobby, stale rejoin)
├── EstimationManager.ts      # reveal policy hook, countdown, grace recheck
└── modes/                    # GameModeProfile gets a reveal-policy member (Simple differs)
server/events/ClientEventEmitter.ts  # redact teams[*] + yourPlayer helper
client/src/components/game/simple/table/
├── SimpleTable.tsx  TableSeat.tsx  SeatCard.tsx  TeamHalfResult.tsx  SpectatorBench.tsx
├── PlayerNameplate.tsx  SrVoterList.tsx  SeatActionsMenu.tsx(optional wrapper)
└── tableGeometry.ts (+ .test.ts)   # getSeatPosition, getTableLayout
```

### Pattern 1: Seat assignment lives in one place (`applyTeamChange`) plus the two Player builders
**What:** Add `seatIndex?: number` to `Player` (`shared/gameEvents.ts:49-65`) and to `PlayerSchema` (`shared/socket-schemas.ts:207-217`). Assign with a private `SessionManager.assignSeat(lobby, player)`: lowest non-negative integer not used by another player on the same team (`lobby.players.filter(p => p.team === team && p.id !== player.id)`); spectators get `undefined`. Because it derives "used" from `lobby.players`, leaving frees the seat automatically and no side table exists to desync.
**Where to call (exhaustive; verified by reading all Player construction and team mutation sites):**
- `joinLobby` player construction `SessionManager.ts:365-379` (default team `'developers'`, or `preservedTeam`): assign after the player is pushed (`:387`) and before `eventBus.emit('session:player_joined')` (`:412`); add `seatIndex` to that payload.
- Stale same-name rejoin `SessionManager.ts:308-348`: the old record is removed first (`removePlayer`), the new player gets a **new id**. Capture `stalePlayer.seatIndex` (alongside `preservedAvatar/preservedTeam`) and reuse it if still free, else first-free. This is the only "reconnect" path that changes player identity; token reconnect (`attemptPlayerReconnect`, `:1180-1328`) keeps the same Player object, so seats survive with no code.
- `applyTeamChange` `SessionManager.ts:658-670`: single funnel for `changeOwnTeam`, `assignTeam` (host assigns another player). Free old seat implicitly, assign on new team (or clear for spectators), add `seatIndex` to `session:team_changed` payload.
- `createLobby` host `SessionManager.ts:153-165` starts on `'spectators'`: no seat (correct). The host gets a seat when they pick a team via `applyTeamChange`.
- Assign seats **regardless of game mode** (cheap) so a Battle->Simple switch in the lobby phase needs no retroactive assignment pass.
**Events to extend:** `SessionPlayerJoinedPayload` (`server/events/eventTypes.ts:67-76`), `SessionTeamChangedPayload`, the explicit field copies in `ClientEventEmitter.ts:111-118` and `:168-174`, the `Sequenced<...>` types at `shared/gameEvents.ts` (`'session:player_joined'`, `'session:team_changed'`), and the client handlers `eventHandlers.ts:30-79` (builds a `Player` by hand; must copy `seatIndex`) and `:149-180`. `lobby.teams` is rebuilt from `players` by `updateTeamAssignments` (`:986-992`), so it carries `seatIndex` for free on the server; on the client `withTeamsDerived` re-derives it.
**Disconnects:** a disconnected player stays in `lobby.players` for the 10-minute `DISCONNECT_GRACE_PERIOD` (`SessionManager.ts:97`), so they keep their seat and their face-down card; `removePlayer` at grace expiry (`:1407`) frees it. [VERIFIED: code]
**Redis:** nothing to do (see Summary). Do not add a hydrate path.

### Pattern 2: Reveal policy as a Simple-profile concern, read by `EstimationManager`
**What:** Today completion is Battle logic baked into `EstimationManager`: `castVote` -> `checkCompletion` -> `revealRound` (`:787-793`); `scheduleCompletionRecheck` (`:839-859`, queued on `session:player_left` and `session:player_disconnected` via `domains/index.ts:321-332`); the 75% majority rule (`:820-830`); `onVotingTimeout` reveals whenever any vote exists (`:594-616`). Add an injected dep (e.g. `deps.getRevealPolicy(lobby)` backed by `selectModeProfile`, next to the existing `battle` seam at `domains/index.ts:178-183`) returning for Simple: `{ autoReveal: lobby.estimationSettings?.autoReveal === true, countdownMs: 3000, reconnectGraceMs: 15000, majorityRule: false, timeoutRevealsWhenTimerOff: false }`, and for Battle the current behaviour. Keep `isSimpleMode(lobby)` checks out of the manager body (the manager already imports it for `closeTicket`; the profile is the cleaner seam per CONTEXT "GameModeProfile is the place").
**Behaviour matrix (Simple):**
| Trigger | autoReveal off | autoReveal on |
|---|---|---|
| last eligible vote (`castVote`) | nothing | start guarded 3 s countdown, emit countdown event |
| `scheduleCompletionRecheck` (leave/disconnect) | nothing | start countdown only if complete |
| majority rule | disabled | disabled |
| `force_reveal` | reveals (existing `forceReveal`, `:898-910`) | reveals, cancels countdown |
| voting timeout, timer **on** | reveals if any vote (D-26) | reveals |
| voting timeout, timer **off** | only re-arm (D-27), never reveal | only re-arm |
| `revealRound` | must clear the countdown handle | same |
**Countdown mechanics:** store `revealCountdown?: ReturnType<typeof setTimeout>` on `RoundState` (`:93-107`), set under the existing `roundId` generation guard, cleared in `beginRound` (`:217-252`), `revealRound`, `handlePhaseChanged` (`:625-640`) and `cleanupLobby` (`:653-659`). At fire time re-run the policy completion check: if completion no longer holds (new voter joined, a vote cleared by move-to-spectators), drop the countdown silently (let the next vote restart it); otherwise `revealRound(lobbyId, 'all_voted')`. A vote change during the countdown needs no handling (D-23): the value is read at reveal time. Broadcast the countdown with a new fine-grained event (e.g. `estimation:reveal_countdown { remainingMs } | null`, remember the `_BRIDGE_COVERAGE` map in `ClientEventEmitter.ts` only lists bridged eventBus events; direct `emitToLobby` deps calls like `estimation:timer_updated` (`:607`) bypass it) and mirror it to `lobby.revealCountdown` for reload snapshots. Client counts down locally from receipt (the existing `TimerDisplay` compares `Date.now()` to a server `startedAt`, which is clock-skew sensitive; do not copy that). [ASSUMED: event/field names]
**Reconnect grace (D-24):** `isPlayerDisconnected` (`SessionManager.ts:675-679`) is true for the entire 10-minute window, so **today a disconnected voter stops blocking immediately**. Simple needs the inverse for 15 s: expose the disconnect time (`disconnectedPlayers.get(id).disconnectedAt`, `:1128`) via a new dep (`getDisconnectedForMs(playerId)` or `isPlayerBlocking(playerId, graceMs)`), and in the Simple completion check treat a player as non-blocking only when disconnected longer than `reconnectGraceMs`. Because completion can *become* true when the grace elapses with no event firing, schedule a one-shot `scheduleCompletionRecheck` at `disconnectedAt + 15 s` in `handlePlayerDisconnected` (guarded by `roundId`; the recheck is idempotent, so a reconnected player simply makes it a no-op). In autoReveal-off lobbies this recheck does nothing server-side, but the client "everyone has voted" pulse must use the same notion (client sees `offlinePlayerIds`, set at disconnect with no grace; acceptable that the pulse can appear up to 15 s earlier than the server would count it, since the host reveal is manual).
**Note:** this also covers the `56-*/deferred-items.md` item "delay the disconnect recheck so a reload can't reveal early" for Simple only; Battle keeps the immediate recheck (out of scope).

### Pattern 3: ☕ break card as an extra vote literal, gated by mode
**What:** Add `export const BREAK_VOTE = 'break'` and `type VoteValue = number | '?' | typeof BREAK_VOTE` in `shared/gameEvents.ts`; widen `Player.currentScore` (`:60`), `submit_score`/`update_discussion_vote` payloads (`:336-337`), `TeamScores` (`:397-398`), `estimation:votes_revealed` (`:501`), `game_error.tiedValues`, `ConsensusVoter.currentScore` (`teamConsensus.ts:42`), `ScoreValueSchema` (`socket-schemas.ts:88`, used by submit/discussion payloads and `PlayerSchema`), server signatures (`EstimationManager.castVote/updateDiscussionVote`, `handleSubmitScore`, `EstimationVoteCastPayload.vote` `eventTypes.ts:154`, `metrics.recordVote`, `gameState`/`teamStatsManager` score types) and client casts (`eventHandlers.ts:324,379,394`, `voteSummary.ts`, `Discussion.tsx`). `tsc` (`npm run check`) finds every site. A single value keeps one redaction point (`currentScore`); a separate `wantsBreak` flag would create a second field to redact and reveal.
**Mode gate:** `isValidEstimationScore(score, settings)` (`gameEvents.ts:702-724`) has no lobby/mode. Do the gate in `castVote` (`:757`) and `updateDiscussionVote` (`:439`): reject `'break'` unless `isSimpleMode(lobby)`. Add a `game_error`-free silent reject (matches existing out-of-scale handling, which logs a warn).
**Why safe for consensus:** `computeTeamScores` (`EstimationManager.ts:149-150`) and `computeTeamAgreement` (`teamConsensus.ts:55-58`) already filter to `typeof === 'number'`; a team of only `?`/break is `'unsure'` (`:58`). Counting-as-`?` therefore needs no logic change, only tests. `recordVote` treats non-numbers as abstain (`metrics.ts:370-375`). XP/stat listeners receive `vote: 'break'`; verify they only branch on `typeof number` (Pitfall 7).

### Pattern 4: Auto-reveal setting follows `autoAdvance` exactly
- `shared/gameEvents.ts:140-144` `EstimationSettings`: add `autoReveal?: boolean`.
- `shared/socket-schemas.ts:146-150` `EstimationSettingsSchema`: add `autoReveal: z.boolean().optional().default(false)`. **Mandatory**: it is a default-strip `z.object`, used by `UpdateEstimationSettingsPayloadSchema` (`:499`) and `create_lobby.initialSettings` (`:233`), so an unlisted key is silently dropped at the gateway.
- `SessionManager.updateEstimationSettings` (`:944-953`) replaces the whole object (host or co-host via `lobby_settings`); `websocket.ts:1221-1234` broadcasts `session:settings_updated`. No server change except reading the flag in the reveal policy. Note `lobby.estimationSettings` can be `undefined` (createLobby options), so always `?.autoReveal === true`.
- `client/src/lib/utils/lobbySettingsStorage.ts` default (`:116`) and `validateSettings` (`:155-157`): add the key or the saved preset drops it on load.
- `LobbySettingsDialog.tsx:220-235`: the `autoAdvance` checkbox is the template. Add the Simple-only row guarded by `getGameMode(currentLobby) === 'simple'` (`getGameMode` is already imported, `:15`); `onEstimationUpdate` calls pass the full settings object, so every existing `onEstimationUpdate({...})` call (scale select, T-shirt mapping, autoAdvance) must spread/preserve `autoReveal` or editing another field resets it. Grep each call site.
- Client `session:settings_updated` handler (`eventHandlers.ts:247-257`) already merges `estimationSettings` wholesale.

### Pattern 5: Seat geometry as pure functions of `(seatIndex, team, layout)`
UI-SPEC section 2 is the contract (12 table seats, 6 per team; stools beyond). Findings that constrain it:
- **Server enforces no player cap.** `LobbyFullError` (`server/errors/SessionErrors.ts:39`) is defined but never thrown (grep: no other reference); `joinLobby` has no limit. The "32 players" in CONTEXT is a design number, not a guarantee. `getSeatPosition` must therefore be total: any non-negative `seatIndex` returns a finite position (extra concentric stool rings; never `NaN`, never throw), and a lopsided lobby (all 20 on one team) must not overlap. Either also enforce a cap in `joinLobby` (a scope change, ask) or just make the geometry unbounded-safe and test `seatIndex` 0..63.
- Seat index is per team and stable; list order is never used (Pitfall 9 in `.planning/research/PITFALLS-simple-mode-content.md`).
- Layout choice (wide vs phone portrait) from a `ResizeObserver` on the table container with the 640 px breakpoint (UI-SPEC). `useViewport` (`client/src/lib/hooks/useViewport.ts`) is the 16:9 world viewport hook used by `SimpleScreen` for the `short` flag only; do not reuse it for table layout.
- Render only occupied seats (no placeholders). A player with `seatIndex === undefined` and a voting team is "not seated yet": do not draw (UI-SPEC section "Server and settings-facing UI notes").
- Test cases: no overlap between any two seats of a layout for N up to 32 (and 64); positions inside the table box +- ring offset; seats of team A never cross into team B's half; positions are identical for the same `(index, team)` regardless of other seats (stability property); flip stagger `rank` ordering is by x.

### Pattern 6: `computeNearestCard` in `shared/`, built on the real vote semantics
Critical fact: **T-shirt votes cross the wire as numbers.** `toSubmittedScore` (`client/src/lib/estimationScale.ts:39-49`) maps `'M'` to `customTshirtMapping ?? ESTIMATION_SCALES.tshirt.pointMapping` points (XS 1, S 3, M 5, L 8, XL 13, `gameEvents.ts:683-691`); the server and `votes_revealed` only ever see numbers. So the table needs a reverse map (points -> size label) built from the active mapping (first size wins when a custom mapping duplicates a value) for display, and D-19 must be computed on size order, not raw points, to survive a non-monotonic custom mapping.
- Numeric (D-18): drop `?`/break; if none -> no estimate; median (mean of the two middles when even); round **up** to the smallest deck option >= median; if above the largest, the largest. Deck = `getScoringOptions` numeric options (fibonacci 1,2,3,5,8,13,21,34,55; doubling 1..256). Example 3,5,8,8 -> median 6.5 -> 8. [VERIFIED: D-18 example reproduces]
- T-shirt (D-19): map votes to size indices in deck order, sort, take `sorted[floor(n/2)]` (larger of the two middles when even), map back to a label.
- Spread text: counts per distinct vote ascending, `?` then break last (`5 x3, 8 x1`, U+00D7); zero-vote team -> "No votes".
- Consensus label vs server agreement: see Open Question 3.

### Pattern 7: Flip card with framer-motion 15
- Structure per `SeatCard`: wrapper `div` (slide-in: `x/y/opacity`), inner `motion.div` with `style={{ transformStyle: 'preserve-3d', transformPerspective: 600 }}` animating `rotateY: 0 -> 180`, two absolutely positioned faces with `backfaceVisibility: 'hidden'`, the front face pre-rotated `rotateY(180deg)`. [CITED: https://motion.dev/docs/3d-transforms]
- **Flattening caveat (verified in the Motion doc):** an element with `preserve-3d` computes to `flat` if it has `opacity < 1`, `overflow` other than visible/clip, `filter`, `clip-path`, `mask-image`, `mix-blend-mode`, `isolation:isolate`, or paint containment. Put the slide/opacity fade on the **outer** wrapper and keep the `preserve-3d` element free of these. Do not give the rotating element or its faces `overflow:hidden` (use a border on the face instead).
- **Reduced motion:** [CITED: https://motion.dev/docs/react-accessibility] `useReducedMotion()` returns a boolean; `MotionConfig reducedMotion="user"` disables transform/layout animation but keeps opacity/colour. The Phase 56 code uses `useReducedMotion()` directly (`SimpleScreen.tsx`, `ScoreSubmission.tsx`); keep that and use `animate={reduce ? { rotateY: revealed ? 180 : 0 } with transition duration 0}`, which gives instant state change and still renders the right face. The Playwright config sets `reducedMotion: "reduce"` globally (`playwright.config.ts`, `use.reducedMotion`), so e2e/visual runs exercise the reduced path by default; the animated path needs an explicit test emulation override.
- Tests: `SimpleScreen.test.tsx:17-28` mocks `motion` with a proxy that drops `animate`/`transition`; the same trick works for the table tests (assert the face by `data-revealed`/`aria`, not by transform). Keep a `data-state` attribute on `SeatCard` (`empty|hidden|revealed`) for tests and e2e.
- Perf: flip with `transform`/`opacity` only; set `will-change: transform` only during the flip window; stagger per UI-SPEC (`rank * min(40ms, 600/n)`); pause the CSS idle bob (`animation-play-state: paused`) while flipping and when `document.hidden`; seats stay `React.memo` keyed by `playerId` with primitive props so a `votes_revealed` (which updates `players[]` once per team) re-renders each seat once. 3D layers each use GPU memory (Motion doc caveat), so on a phone with 32 seats consider flipping only the first ~16 seats by rank and cross-fading the rest. [ASSUMED: threshold; verify on a real device]

### Anti-Patterns to Avoid
- Deriving seat positions from `players.map((p,i)=>...)` (seat drift, Pitfall 9).
- A new `wantsBreak`/`votedValue` field on `Player` (second redaction surface).
- Gating Simple behaviour with `if (isSimpleMode)` sprinkled through `EstimationManager` (leaks into Battle review; use the profile seam).
- Reading `currentPlayer.hasSubmittedScore` / `currentPlayer.currentScore` for the viewer's own state (stale; use `selectOwnHasSubmitted`, `useGameState.tsx:197`).
- Putting table code in `Lobby.tsx` (1811 lines; CONTEXT forbids).
- Letting the 3 s countdown timer or grace recheck skip the `roundId` guard (a stale timer would reveal the next ticket).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Host/co-host permission checks | role checks by `player.isHost` | `canPerform(lobby, id, 'run_round' \| 'lobby_settings' \| 'manage_co_hosts')` (`shared/permissions.ts`) and client `useCanPerform` | `isHost` goes stale; server re-checks |
| Host star / co-host badge | new badge markup | existing `RoleBadge` (`client/src/components/game/RoleBadge.tsx`; host is a `*`, co-host a bordered text badge) | Already a standalone component (no extraction from `Lobby.tsx` needed) |
| Player actions menu | new menu | existing `PlayerActionsMenu` (`client/src/components/game/PlayerActionsMenu.tsx`, already standalone, 44px trigger, confirm dialogs) | It is host-only (`manage_co_hosts`) and contains only Make host / Make co-host / Remove co-host. There is no "kick" anywhere in the codebase (grep). |
| Per-team agreement | custom consensus logic | `computeTeamAgreement/computeTeamStatuses` (`shared/teamConsensus.ts`) and `lobby.discussionStatus.teamStatuses` (published by `evaluateDiscussion`, `EstimationManager.ts:462-470`) | Server and client share one rule |
| Finalize | custom close path | `finalize_estimate` / `advancePhaseNow` (existing) + `isFinalizeReady` | Atomic server close with validation |
| Reveal button | new socket event | existing `force_reveal` (`websocket.ts:1031`, `forceReveal` `:898-910`, host/co-host `run_round`, needs >=1 vote, matching D-22 "enabled once anyone has voted") | Only the button label changes |
| Reduced motion | `matchMedia` code | `useReducedMotion()` | Already used project-wide |
| Safe-area/pill bar | custom | `usePillBar` + `PILL_BAR_CLASS/PADDING` (`SimpleHostBar.tsx`) | Fixes the 56 walkthrough bugs |

**Key insight:** most "extraction" tasks in CONTEXT/UI-SPEC already exist as components; the real new work is seat/redaction/reveal-policy on the server and the table composition on the client.

## Runtime State Inventory

Not a rename/migration phase. Omitted (one note: there is no persisted lobby state to migrate; in-memory only, see Summary).

## Common Pitfalls

### Pitfall 1: Pre-reveal vote leaks that already exist (SIMPLE-04 is false today)
**What goes wrong:** (a) `redactLobbyForWire` (`ClientEventEmitter.ts:41-49`) maps `players` only; `lobby.teams.developers/qa/spectators` are rebuilt from the same Player objects (`SessionManager.ts:986-992`) so `wire.teams.developers[0].currentScore` still carries the vote. Reproduced by running the function on a real lobby: players -> undefined, `teams.developers` -> 8. The existing test fixture (`ClientEventEmitter.test.ts:747-757`) has no `teams`, so it never saw this. (b) `server/websocket.ts:492` `socket.to(lobby.id).emit('player_joined', { player, lobby })` sends the **raw** lobby (all `currentScore`s) to every other client whenever someone joins during a round; the only client listener is `Lobby.tsx:650`. (c) `lobby_sync.yourPlayer` and `reconnect_response.lobbySync.yourPlayer` (`SessionManager.ts:1231,1320`; handler redacts only `.lobby`, `websocket.handlers.ts:184`) and `lobby_joined.player` (`websocket.ts:421,427`, the `own` early-return at `SessionManager.ts:269-279` returns a voted Player) carry the voter's own value on reload; `ScoreSubmission.tsx:191` comments "Votes stay secret ... even to their owner after a reload" but the wire does not guarantee it.
**How to avoid:** make `redactLobbyForWire` also redact `teams.*` (re-derive from the redacted `players` or map each array); add `redactPlayerForWire(player, phase)` and apply it to every `yourPlayer`/`player` field; redact (or drop) the lobby in `player_joined` (replace with the redacted lobby); also redact `quest_abandoned`/`battle_started` defensively (their votes are cleared today, so these are belt-and-braces).
**Warning signs / test:** a payload-scan contract test that drives a Simple lobby into phase `battle` with votes, then collects every emission to every socket for join, reconnect (`handleReconnectWithToken`), mid-round join, team change and `sendFullState`, JSON-serialises them, and asserts the voted value is absent (and the string `"break"` when a break was played). Extend the existing `ClientEventEmitter.test.ts:744-860` fixtures with `teams` and `yourPlayer`.

### Pitfall 2: Split-team finalize picks must be one of the team's votes (nearest card can violate it)
`hostFinalize` (`EstimationManager.ts:561-565`) rejects a pick for a `split` team unless it is in `teamStatuses[team].votedValues`, and `TeamFinalizePanel` mirrors it (`validPicks`, `:81-86`, only offers the team's votes). D-21 prefills "Finalize N" with the nearest card, which for votes {2, 8} on Fibonacci is 5, not a vote -> `invalid_estimate`. See Open Question 2.

### Pitfall 3: Per-team "Finalize N" has no server counterpart
`finalize_estimate` closes the whole ticket atomically with all required picks (`hostFinalize`, `:533-577`; `closeTicket` `:261-345`). There is no per-team finalized state, no "Change" action, and the existing `TeamFinalizePanel` has no "Finalized: N" mode (UI-SPEC section 6 claims it does). See Open Question 1.

### Pitfall 4: `isPlayerDisconnected` semantics are the opposite of D-24
It is true for 10 minutes (`SessionManager.ts:97,675-679`), so a reloading voter stops blocking at once (the Stop 9 bug). The Simple policy needs a different predicate plus a delayed recheck (Pattern 2). Also the existing microtask `scheduleCompletionRecheck` is only queued once per lobby (`recheckQueued`), so a second disconnect inside the same tick is deduped; keep that.

### Pitfall 5: Timer-off safety timeout still reveals
`armVotingTimeout` always arms a 3-minute timeout (`:580-592`, `getVotingTimeoutMs` falls back to `DEFAULT_VOTING_TIMEOUT_MINUTES`), and `onVotingTimeout` reveals if any vote exists (`:601-615`). In Simple with the timer off that would reveal a manual round after 3 minutes while the team is still talking (violates D-27). Gate on `lobby.timerSettings?.enabled`; also keep `lobby.currentTimer` undefined in that case (already so, `:588`).

### Pitfall 6: Majority rule reveals Simple rounds
`checkCompletion` returns `'majority'` after 30 s at 75% of connected voters (`:820-830`) and fires on any later vote or recheck. In Simple it must be disabled (it would reveal while the table is still voting, manual or not).

### Pitfall 7: `'break'` flows into listeners typed for `number | '?'`
`estimation:vote_cast` consumers (`ClassMasteryManager.ts:75`, `CombatManager.ts:241`, `ProgressionManager.ts:187`, `StatsTracker.ts:88`), `teamStatsManager.ts:184-212`, `gameState.ts:36,559` and `metrics.recordVote`. Walk each for `typeof vote === 'number'` assumptions (accuracy/consensus stats must ignore break exactly like `?`). `tsc` will flag type mismatches but not logic.

### Pitfall 8: Post-reveal re-vote has no ack and one existing quirk
`updateDiscussionVote` returns `unchanged` for an identical value (`:443`), no event. Live re-vote events go only through `estimation:discussion_vote_updated {playerId, score}` (`websocket.ts:853-869`, public after reveal). The client must emit `update_discussion_vote` (not `submit_score`, which `castVote` rejects outside `'battle'`, `:751`) once phase is `discussion`; `ScoreSubmission` must switch the emitted event by phase. A late joiner not on the reveal roster gets a toast error (`websocket.ts:866-868`), so their seat card stays empty; the SR list should say "no vote".

### Pitfall 9: D-07 "vote cleared as today" is only true for spectators
`EstimationManager.handleTeamChanged` (`:880-895`) clears a vote only when `newTeam === 'spectators'` during `'battle'`; dev -> qa keeps the vote. The client mirrors this (`eventHandlers.ts:152-157`). Confirm intent (Open Question 5).

### Pitfall 10: Walkthrough regressions on phones
Keep: timer and music in the page flow (not over the ticket), music pill not over the deck, deck not cut off at 375 px (56-WALKTHROUGH.md), host bar not covering Reveal (`usePillBar` bottom padding). `SimpleScreen` already uses `pb-32`; with the hand fan + bench + host bar re-measure.

### Pitfall 11: Overlapping `max-w` and `overflow` on the table container
The page `main` is `overflow-y-auto` (`SimpleScreen.tsx:84`); table seats positioned in % of a container with `aspect-ratio`; a wrapper with `overflow:hidden` around seats clips stool rings (offsets are outside the rim, 40 px/32 px per UI-SPEC) and would also flatten 3D children if applied to the flip element. Use padding on the container for the ring offset, not clipping.

## Code Examples

### Seat assignment (server)
```typescript
// SessionManager (sketch). Source of truth is lobby.players; no side table.
private assignSeat(lobby: Lobby, player: Player, preferred?: number): void {
  if (player.team === 'spectators') { player.seatIndex = undefined; return; }
  const used = new Set(
    lobby.players.filter(p => p.team === player.team && p.id !== player.id && p.seatIndex !== undefined)
      .map(p => p.seatIndex as number));
  if (preferred !== undefined && !used.has(preferred)) { player.seatIndex = preferred; return; }
  let i = 0; while (used.has(i)) i++;
  player.seatIndex = i;
}
// call in applyTeamChange (after player.team = team) and joinLobby (after push), pass stalePlayer.seatIndex as preferred.
```

### Redaction fix (server)
```typescript
// ClientEventEmitter.ts (sketch)
export function redactLobbyForWire(lobby: Lobby): Lobby {
  if (!SECRET_SCORE_PHASES.has(lobby.gamePhase)) return lobby;
  const players = lobby.players.map(p => p.currentScore === undefined ? p : { ...p, currentScore: undefined });
  const byId = new Map(players.map(p => [p.id, p]));
  const reTeam = (arr: Player[]) => arr.map(p => byId.get(p.id) ?? { ...p, currentScore: undefined });
  return { ...lobby, players, teams: { developers: reTeam(lobby.teams.developers), qa: reTeam(lobby.teams.qa), spectators: reTeam(lobby.teams.spectators) } };
}
export const redactPlayerForWire = (p: Player, phase: string): Player =>
  SECRET_SCORE_PHASES.has(phase) && p.currentScore !== undefined ? { ...p, currentScore: undefined } : p;
```
Guard: `lobby.teams` may be missing in test fakes; tolerate it (`lobby.teams ?? ...`).

### Nearest card (shared, pure)
```typescript
// shared/nearestCard.ts (sketch)
export function computeNearestCard(votes: ReadonlyArray<number|'?'|'break'>, deck: readonly number[]): number | undefined {
  const nums = votes.filter((v): v is number => typeof v === 'number').sort((a, b) => a - b);
  if (nums.length === 0) return undefined;
  const mid = nums.length / 2;
  const median = nums.length % 2 ? nums[(nums.length - 1) / 2] : (nums[mid - 1] + nums[mid]) / 2;
  const sorted = [...deck].sort((a, b) => a - b);
  return sorted.find(c => c >= median) ?? sorted[sorted.length - 1];
}
```
T-shirt variant takes size-order indices (`sorted[floor(n/2)]`).

### Flip card
```tsx
// Source pattern: https://motion.dev/docs/3d-transforms (per-element transformPerspective)
<motion.div style={{ transformStyle: 'preserve-3d', transformPerspective: 600, position: 'relative', width: 40, height: 56 }}
  animate={{ rotateY: revealed ? 180 : 0 }}
  transition={reduce ? { duration: 0 } : { duration: 0.4, ease: 'easeInOut', delay }}>
  <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden' }}>{/* back */}</div>
  <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>{value}</div>
</motion.div>
```

## State of the Art

| Old Approach | Current Approach | Impact |
|--------------|------------------|--------|
| Redact `players[]` only | Redact every projection of players (`teams[*]`, `yourPlayer`, event-embedded lobbies) | SIMPLE-04 |
| Battle completion rules for all modes | Mode-profile reveal policy | D-22..D-27 |
| Deck hidden after submit (`ScoreSubmission.tsx:184`) | Deck stays open with Change vote | D-11 |

**Deprecated/outdated:** `SimpleVoterList` on the table screen (kept only as markup for `SrVoterList`); `Discussion` mount in Simple.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `'break'` as the literal for the ☕ vote | Pattern 3 | Low; any string works if gated, rename is mechanical |
| A2 | Event/field names `estimation:reveal_countdown`, `lobby.revealCountdown` | Pattern 2 | Low; naming only |
| A3 | Phone perf threshold: switch to static sprites / reduced flips above ~16 seats | Standard Stack, Pattern 7 | Medium; unmeasured, needs a real-device check (Open Question 7) |
| A4 | 15 s grace and 3 s countdown are fixed by UI-SPEC/CONTEXT (D-23/D-24, UI-SPEC "Reconnect grace: 15 seconds") | Pattern 2 | Low |
| A5 | Seat assignment regardless of mode is acceptable | Pattern 1 | Low |

## Open Questions (RESOLVED)

All resolved by the user on 2026-12-18; see 57-CONTEXT.md D-28..D-35.

1. **Per-team "Finalize N" (D-21) vs atomic server finalize.**
   - **RESOLVED:** D-28 (option a, client-staged picks, one `finalize_estimate`).
   - Known: `finalize_estimate` needs all required picks and closes the ticket; `TeamFinalizePanel` has one arithmetic button and no per-team finalized/"Change" state; the server has no per-team lock.
   - Unclear: whether per-team buttons should (a) stage a client-side pick per half and fire one `finalize_estimate` when every required team is staged (agreed teams need no pick), or (b) add server per-team state.
   - Recommendation: (a), client-only, no server change. A team with status `agreed` shows "Consensus N (locked)"; a `split`/`unsure` team's button stages its pick locally ("Finalize 5" -> "Finalized: 5 / Change"); the last required staging sends `finalize_estimate`. When every team agreed, Advance Now (host bar) closes. Needs user confirmation because the copy "Finalize N" implies immediate close.
2. **Nearest-card prefill vs "split-team pick must be a voted value" (Pitfall 2).**
   - **RESOLVED:** D-29 (any card on the scale, Simple only; Battle unchanged).
   - Recommendation: in Simple lobbies relax `hostFinalize`'s `voted` check to "any on-deck numeric value" (still `isValidEstimationScore`), and mirror it in the table's pick select; Battle unchanged. Alternative: restrict the select to the team's voted values and show nearest only as a label. Needs confirmation (it changes a Phase 63 rule, D-08, for Simple).
3. **"Consensus" label with one countable vote.** UI-SPEC section 6 says one vote = "Nearest", never consensus, but `computeTeamAgreement` returns `agreed` for a single voter, so Advance Now unlocks while the label says "Nearest" (confusing in 2-player tests). Recommendation: derive the label from the shared agreement status so label and Advance Now cannot disagree (single vote = consensus), or change the shared rule (broader). Needs a decision.
   - **RESOLVED:** D-30 (single counted vote = consensus, matching the server rule).
4. **D-09 "host and co-hosts get the player actions menu".** `PlayerActionsMenu` is gated by `manage_co_hosts`, which is host-only (`HOST_ONLY_ACTIONS`, `shared/permissions.ts`), and has no kick. Recommendation: reuse as-is (host only) and drop "kick" from copy; co-hosts get no seat menu in this phase.
   - **RESOLVED:** D-33 (reuse `PlayerActionsMenu` as-is, host only, no kick).
5. **D-07 vote-clear semantics** (Pitfall 9): confirm dev<->qa switches keep the vote (current behaviour) or should clear it.
   - **RESOLVED:** D-31 (Simple clears the vote on any team change).
6. **Player cap.** Not enforced anywhere (Pattern 5). Make geometry total; ask whether to enforce 32 in `joinLobby` (out of the listed scope).
   - **RESOLVED:** D-34 (geometry is total; no cap enforced this phase).
7. **Real-device perf.** No phone measurement was possible here; plan a manual/Playwright mobile-emulation check at 32 seats (Validation Architecture, manual-only).
   - **RESOLVED:** manual-only check in the Phase 57 walkthrough (57-VALIDATION.md Manual-Only Verifications; plan 57-12 checkpoint).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node/npm + vitest | all tests | yes | vitest 5.1.2 | — |
| Playwright | e2e/a11y/visual | configured in repo (`playwright.config.ts`); browsers not probed | — | run vitest + component tests only; e2e in CI |
| Context7 CLI | docs lookup | no (`ctx7` not installed) | — | WebFetch of motion.dev (used) |
| Redis | not needed | n/a (dead code) | — | — |

No blocking dependencies. No package installs.

## Validation Architecture

(`workflow.nyquist_validation` is not set to false in `.planning/config.json`, so enabled.)

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 5.1.2, happy-dom, @testing-library/react; Playwright for e2e |
| Config file | `vitest.config.ts` (globs: `client/src/**`, `server/**`, `shared/**` `*.test.ts(x)`), `playwright.config.ts` |
| Quick run command | `npx vitest run <path>` (e.g. `npx vitest run server/domains/EstimationManager.test.ts`) |
| Full suite command | `npm test` (`cross-env NODE_ENV=test vitest run`) plus `npm run check` (tsc) and `npm run lint:names` |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| SIMPLE-03 | seat = lowest free per team; stable on join/leave/reconnect; stale-rejoin keeps seat; team switch reassigns; spectator none | unit (SessionManager) | `npx vitest run server/domains/SessionManager.seats.test.ts` | No, Wave 0 |
| SIMPLE-03 | `getSeatPosition` total, non-overlapping, stable, team-halves (N=0..64) | unit | `npx vitest run client/src/components/game/simple/table/tableGeometry.test.ts` | No, Wave 0 |
| SIMPLE-03 | seatIndex travels in `session:player_joined`/`team_changed`, client handlers copy it | unit | `npx vitest run server/events/ClientEventEmitter.test.ts client/src/lib/socket/eventHandlers.test.ts` | Exists, extend |
| SIMPLE-04 | payload-scan: no vote value in any join/reconnect/mid-round-join/team-change/full-state/yourPlayer emission pre-reveal (incl. `teams[*]`, `player_joined`) | integration contract | `npx vitest run server/voteSecrecy.contract.test.ts` | No, Wave 0 |
| SIMPLE-04 | `redactLobbyForWire` redacts `teams`; `redactPlayerForWire` | unit | `npx vitest run server/events/ClientEventEmitter.test.ts` | Exists, extend |
| SIMPLE-05 | `computeNearestCard` numeric (3,5,8,8 -> 8; empty; ?/break ignored; above max; doubling) and T-shirt (S,M,L,L -> L; custom mapping) | unit | `npx vitest run shared/nearestCard.test.ts` | No, Wave 0 |
| SIMPLE-05 | SeatCard states empty/hidden/revealed, reduced-motion path, face value incl. T-shirt reverse map | component | `npx vitest run client/src/components/game/simple/table/SeatCard.test.tsx` | No, Wave 0 |
| SIMPLE-06 | break accepted in Simple only (castVote + discussion), counts like `?`, ignored for consensus (`computeTeamAgreement`) | unit | `npx vitest run server/domains/EstimationManager.test.ts shared/teamConsensus.test.ts` | Exist, extend |
| SIMPLE-06 | resubmit changes vote with no extra `vote_cast`; post-reveal `update_discussion_vote` flips in place; ScoreSubmission emits by phase | unit/component | `npx vitest run server/domains/EstimationManager.test.ts client/src/components/game/ScoreSubmission.test.tsx` | Exist/extend or create |
| SIMPLE-07 | spectator: no seat, bench, no deck, status copy | component | `npx vitest run client/src/components/game/simple/SimpleScreen.test.tsx` | Exists, extend |
| SIMPLE-09 | timer on: reveals at expiry with autoReveal off; timer off: only re-arms (fake timers) | unit | `npx vitest run server/domains/EstimationManager.test.ts` | Exists, extend |
| SIMPLE-10 | autoReveal off: last vote never reveals; on: 3 s countdown then reveal; vote change during countdown kept; completion lost -> countdown dropped; force_reveal cancels; stale generation ignored; majority rule off in Simple, unchanged in Battle | unit (fake timers) | `npx vitest run server/domains/EstimationManager.test.ts` | Exists, extend |
| SIMPLE-10 | D-24: disconnect inside 15 s still blocks; after 15 s completion re-evaluates; reconnect inside window never reveals; Battle unchanged | unit | `npx vitest run server/domains/EstimationManager.test.ts server/domains/modes/modes.test.ts` | Exist, extend |
| SIMPLE-10 | `autoReveal` survives zod gateway, storage preset, dialog (Simple only), preserved across other settings edits | unit | `npx vitest run shared/socket-schemas.test.ts client/src/lib/utils/lobbySettingsStorage.test.ts` | Exist, extend |
| SIMPLE-11 | 8+ and 32 players at 320/375/640/1024 widths: no horizontal scroll, 44px targets, host bar not covering Reveal, reduced motion has no transforms | e2e + a11y | `npx playwright test e2e/simple-table.spec.ts` (+ `e2e/a11y/`) | No, Wave 0 (needs a Simple lobby helper in `e2e/helpers/lobby-flow.ts`) |
| SIMPLE-11 | real-phone perf at 32 seats, portrait/landscape | manual-only | n/a | Manual walkthrough (project UAT style: "Stop N of M") |

### Sampling Rate
- **Per task commit:** the single touched test file via `npx vitest run <file>`.
- **Per wave merge:** `npm test` and `npm run check`.
- **Phase gate:** full suite + `npm run lint:names` green, e2e smoke for Simple, before `/gsd:verify-work`.

### Wave 0 Gaps
- [ ] `server/voteSecrecy.contract.test.ts` (payload-scan; fails today on the `teams[*]`, `player_joined`, `yourPlayer` leaks, which proves the test works)
- [ ] `server/domains/SessionManager.seats.test.ts`
- [ ] `shared/nearestCard.test.ts`, `client/.../table/tableGeometry.test.ts`, `SeatCard.test.tsx`
- [ ] `e2e/simple-table.spec.ts` + a Simple-lobby helper (no existing Simple e2e: `grep -ri simple e2e` is empty)
- [ ] Reveal-policy test scaffolding in `EstimationManager.test.ts` (`makeDeps` already accepts overrides; add `getRevealPolicy`, disconnect-time dep)

## Security Domain

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no change | existing reconnect tokens |
| V3 Session Management | yes (reconnect snapshots) | redaction of every snapshot/`yourPlayer` |
| V4 Access Control | yes | `canPerform(lobby, socket.data.playerId, 'run_round'/'lobby_settings')` server-side; never trust payload ids (documented in `shared/permissions.ts` header) |
| V5 Input Validation | yes | zod `ScoreValueSchema` + `EstimationSettingsSchema` at the gateway; `isValidEstimationScore` + mode gate for `'break'` in `castVote`/`updateDiscussionVote` |
| V6 Cryptography | no | none added |

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Vote value disclosure via snapshots/events/logs | Information disclosure | redact all projections; payload-scan test; do not log vote values at info/debug (castVote logs only on rejection) |
| Spoofed break vote in Battle | Tampering | server mode gate (client hiding is UX only) |
| Non-host triggers reveal / changes auto-reveal | Elevation | existing `canPerform` checks (`forceReveal` `:903`, `updateEstimationSettings` `:950`) |
| Stale timer reveals wrong round | Tampering/DoS | `roundId` + `ticketId` generation guards on countdown and grace recheck |
| Event flood (new `estimation:reveal_countdown`) | DoS | server-originated only; no new client event, so no new rate-limit bucket (`websocket.ts:63` list unchanged) |

## Sources

### Primary (HIGH confidence)
- Code read this session (file:line cited inline): `server/domains/EstimationManager.ts`, `SessionManager.ts`, `domains/index.ts`, `domains/modes/*`, `server/events/ClientEventEmitter.ts`, `server/websocket.ts`, `server/websocket.handlers.ts`, `server/gameState.ts`/`redis.ts`, `shared/gameEvents.ts`, `socket-schemas.ts`, `teamConsensus.ts`, `permissions.ts`, `gameMode.ts`, client `SimpleScreen/SimpleHostBar/SimpleVoterList/ScoreSubmission/Discussion/TeamFinalizePanel/PlayerActionsMenu/RoleBadge/LobbySettingsDialog/eventHandlers/estimationScale/lobbySettingsStorage/useSpriteAnimation/SpriteRenderer`.
- Executed probe (temporary vitest file, deleted): `redactLobbyForWire` on a real `SessionManager` lobby leaks `teams.developers[0].currentScore`.
- https://motion.dev/docs/3d-transforms (preserve-3d, backface-visibility, `transformPerspective`, flatten caveats)
- https://motion.dev/docs/react-accessibility (`useReducedMotion`, `MotionConfig reducedMotion`)
- `.planning/research/PITFALLS-simple-mode-content.md` (Pitfalls 6, 9), `.planning/phases/56-game-mode-flag-profile/deferred-items.md`

### Secondary (MEDIUM)
- WebSearch on framer-motion card flip structure, consistent with the Motion doc.

### Tertiary (LOW)
- Phone performance thresholds (A3): reasoned, not measured.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH (no new packages; versions verified)
- Architecture: HIGH (all insertion points read; leaks reproduced)
- Pitfalls: HIGH for server/client mismatches listed; MEDIUM for mobile perf

**Research date:** 2026-12-18
**Valid until:** 2026-01-17 (30 days; stable code, but `EstimationManager`/`SessionManager` change often, re-check line numbers before editing)

## Project Constraints (from CLAUDE.md)
- Conventional Commits `type(scope): description` enforced by commitlint/husky; PR titles only allow scopes auth/game/ui/api/db/infra/deps/ci (CI check; local commitlint allows any).
- Never `drizzle-kit push` (no DB change in this phase; none needed).
- The retired app name must not appear in code/config/`.planning/`; `npm run lint:names` (pre-commit + CI) fails on it. Use "ScrumMonsters".
- Add WebSocket events by: interface in `shared/gameEvents.ts` -> handler in `server/socketHandlers.ts`/`websocket.ts` -> client listener; state changes go out as fine-grained `session:*`/`estimation:*` events via `eventBus.emit` (ClientEventEmitter adds seq+timestamp).
- Tests: vitest happy-dom, files beside source; path aliases `@` and `@shared`; setup `client/src/test/setup.ts`.
- Push to `main` auto-deploys (docker.yml -> deploy-lightsail.yml); isolate commits that would break CI mid-flight (memory: deploy workflow isolation). Prod DB is migrate-managed; Auth0 off in prod.
- Worktree preference for parallel plan execution when 2+ non-overlapping plans (memory).
- UAT for this project is run as a browser-pane walkthrough with "Stop N of M" headings (user preference); plan manual-only validation accordingly.
