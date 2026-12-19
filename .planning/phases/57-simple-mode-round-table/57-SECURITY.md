---
phase: 57
slug: simple-mode-round-table
status: open_threats
threats_total: 43
threats_closed: 42
threats_open: 1
asvs_level: 1
block_on: high
register_authored_at_plan_time: true
created: 2026-12-19
---

# Phase 57 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Register built from the 12 `<threat_model>` blocks in 57-01..57-12-PLAN.md (43 threats: 35 mitigate, 8 accept, 0 transfer).
> Every `mitigate` row was checked against the implementation at HEAD `53773cc8`; evidence is file:line plus the test that pins it.
> Pinning tests re-run during this audit: 10 files, 358 passed, 3 skipped, 0 failed (voteSecrecy contract, ClientEventEmitter, EstimationManager, SessionManager.seats, nearestCard, tableGeometry, SeatCard, SimpleTable, lobbySettingsStorage, SimpleHand).

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| server -> every client socket | Lobby and Player projections (join, sync, reconnect, broadcasts). Every client is untrusted with respect to other players' votes, and a voter must not read its own value back before the reveal | Vote values (`currentScore`), secret during `battle`/`scoring` |
| client -> server (submit_score, update_discussion_vote, update_estimation_settings, finalize_estimate, force_reveal) | Untrusted payloads, validated by zod at the gateway and re-checked in the domain managers | Vote values incl. `'break'`, `autoReveal` flag, finalize picks |
| client -> server (join_lobby, change_own_team, assign_team) | Roster operations that move seats | Team choice; seat is server-assigned |
| server timers -> lobby state | Countdown, voting-timeout and reconnect-grace callbacks mutate phase | Round/ticket identity |
| store -> DOM | User-entered player names and post-reveal vote labels rendered into the table | Untrusted strings |
| client localStorage -> settings UI | Saved lobby presets | `autoReveal` and other settings |
| host UI -> server | PlayerActionsMenu (transfer_host / add_co_host / remove_co_host), host bar (force_reveal, advance, finalize, abandon) | Privileged actions |
| test bots -> local dev server | Test-only socket clients on localhost / LAN walkthrough | Throwaway lobbies, fake names |

---

## Threat Register

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-57-01 | Information disclosure | `redactLobbyForWire` teams[*] projection | mitigate | `server/events/ClientEventEmitter.ts:46-66` re-maps `teams.developers/qa/spectators` through the redacted players map in `battle`/`scoring` (`SECRET_SCORE_PHASES`, :30). Pinned by `ClientEventEmitter.test.ts:768` ("redacts teams[*] entries in the secret %s phase") and :790 (ghost entry) | closed |
| T-57-02 | Information disclosure | `player_joined` broadcast | mitigate | `server/websocket.ts:495` emits `{ player: wirePlayer, lobby: wireLobby }`, built at :417/:419 via `redactLobbyForWire` / `redactPlayerForWire`. Pinned by `voteSecrecy.contract.test.ts:142` (late join; sanity asserts `player_joined` was captured, :180) | closed |
| T-57-03 | Information disclosure | `lobby_joined.player`, `lobby_sync.yourPlayer`, `reconnect_response.lobbySync.yourPlayer` | mitigate | `server/websocket.ts:421,428,441-443` (join/late-join/sync use `wireLobby`/`wirePlayer`); `server/websocket.handlers.ts:186-191` (token reconnect: both `lobby_sync` and `reconnect_response` get `wireSync`). Pinned by `voteSecrecy.contract.test.ts:142` (duplicate join :150, token reconnect :167) | closed |
| T-57-04 | Information disclosure | Future regressions (new emit sites) | mitigate | `server/voteSecrecy.contract.test.ts` captures every event every client receives (`onAny`, :71-75) during a pre-reveal round, in both modes (`describe.each(['battle','simple'])`, :108), and fails on any `"currentScore":` key (:97-105). `.husky/pre-commit` runs `npm test` | closed |
| T-57-05 | Information disclosure | `battle_started` / `quest_abandoned` | mitigate | **Partial.** `quest_abandoned` redacted at `server/websocket.ts:978`; late-join `battle_started` redacted at `server/websocket.ts:435`. **The round-start broadcast `battle_started` at `server/websocket.handlers.ts:531` still sends the raw `updatedLobby`** (no `redactLobbyForWire`). Executor reverted this line (57-01-SUMMARY deviation 1) because `websocket.handlers.test.ts` asserts the raw lobby. No live leak today: `beginRound` (`EstimationManager.ts:251-254`) clears every `currentScore` before the emit, but the declared defensive redaction is absent at that site | **open** |
| T-57-06 | Denial of service | `getSeatPosition` with huge/malformed seatIndex | mitigate | `client/src/components/game/simple/table/tableGeometry.ts:86-89` `sanitizeIndex` (non-finite -> 0, floor, clamp 0..`MAX_INDEX` 10 000); `getSeatPosition` :143-152 is total. Pinned by `tableGeometry.test.ts:65` (NaN, Infinity, negative, fractional) and width bound :110 | closed |
| T-57-07 | Tampering | Custom T-shirt mapping with duplicate / non-monotonic points | mitigate | `shared/nearestCard.ts:46-50` `sizeIndexForPoints` (first size in order wins); `computeNearestCard` :103-117 works on size order. Pinned by `nearestCard.test.ts:26` (duplicates) and :70 (non-monotonic) | closed |
| T-57-08 | Tampering | `ScoreValueSchema` accepts `'break'` | mitigate | `shared/socket-schemas.ts:89` adds only `z.literal('break')`; `shared/gameEvents.ts:726-731` `isValidEstimationScore` returns false for it (only `'?'` and finite numbers), so the domain gate decides. Pinned by `shared/socket-schemas.test.ts:172` | closed |
| T-57-09 | Tampering | `autoReveal` setting | mitigate | `shared/socket-schemas.ts:151` `z.boolean().optional().default(false)`; `server/domains/SessionManager.ts:995` `canPerform(lobby, playerId, 'lobby_settings')` in `updateEstimationSettings`. Pinned by `socket-schemas.test.ts:180,187` | closed |
| T-57-10 | Tampering | `seatIndex` in PlayerSchema | mitigate | `shared/socket-schemas.ts:219` `z.number().int().nonnegative()`; PlayerSchema is not part of any inbound payload schema, and the server writes `seatIndex` only in `SessionManager.assignSeat` (:679-697) — no server code reads a client-sent seatIndex (grep of `server/**` non-test) | closed |
| T-57-11 | Information disclosure | Stats/XP listeners receiving `'break'` | mitigate | `server/metrics.ts:371-375` `recordVote` observes only `typeof value === "number"`; `server/teamStatsManager.ts:205,214`, `server/domains/EstimationManager.ts:158-159`, `shared/teamConsensus.ts:59,127` filter on `typeof === 'number'`; no `=== '?'` abstain checks remain in `server/**` | closed |
| T-57-12 | Tampering | Seat selection | mitigate | Seats assigned only by `SessionManager.assignSeat` (:679, called at :396 join and :703 team change); no client-to-server event carries `seatIndex` (no new ClientToServerEvents in the phase diff). Pinned by `SessionManager.seats.test.ts:149` (property test) | closed |
| T-57-13 | Elevation of privilege | `assignTeam` moving others' seats | mitigate | `server/domains/SessionManager.ts:771` `canPerform(lobby, assignerId, 'manage_teams')` precedes `applyTeamChange` (:782). Pinned by `SessionManager.seats.test.ts:77` | closed |
| T-57-14 | Information disclosure | seatIndex broadcast | accept | See Accepted Risks AR-57-01 | closed |
| T-57-15 | Denial of service | Unbounded joins growing seat indices | accept | See Accepted Risks AR-57-02 | closed |
| T-57-16 | Elevation of privilege | force_reveal / autoReveal toggle | mitigate | `server/domains/EstimationManager.ts:1060` `canPerform(lobby, playerId, 'run_round')` in `forceReveal`; `SessionManager.ts:995` `lobby_settings`; no new client event added (phase diff of `shared/gameEvents.ts` ClientToServerEvents only retypes `submit_score`/`update_discussion_vote`) | closed |
| T-57-17 | Tampering | Stale countdown / grace timer revealing the next ticket | mitigate | Callbacks wrapped in `this.guard` (`EstimationManager.ts:872,1023`) and re-check captured `roundId`+`ticketId`+phase `'battle'` (:880-882, :1026-1027). Handles cleared in `beginRound` (:239-241, cancelRevealCountdown + clearGraceRechecks at :240-241), `revealRound` (:713-714), `handlePhaseChanged` (:672-673), `cleanupLobby` (:692-693). Pinned by `EstimationManager.test.ts:2054` (stale countdown) and :2176 (grace recheck across rounds + cleanupLobby) | closed |
| T-57-18 | Denial of service | Rapid disconnect/reconnect scheduling many grace timers | mitigate | `scheduleGraceRecheck` (`EstimationManager.ts:1013-1033`) is one-shot per disconnect, stored in `state.graceRechecks` Set and self-deleted on fire; Set cleared at round boundaries (:891-896). Callback only calls `scheduleCompletionRecheck`, deduped by `recheckQueued` (:974-975). Pinned by `EstimationManager.test.ts:2164,2176` | closed |
| T-57-19 | Information disclosure | `estimation:reveal_countdown` payload | accept | See Accepted Risks AR-57-03 | closed |
| T-57-20 | Repudiation | Why a round revealed | mitigate | `revealRound` sets `lobby.revealReason = reason` (`EstimationManager.ts:730`), sends `reason` in `estimation:votes_revealed` (:751-755) and logs it (:781) | closed |
| T-57-21 | Elevation of privilege | autoReveal checkbox | accept | See Accepted Risks AR-57-04 | closed |
| T-57-22 | Tampering | localStorage presets | mitigate | `client/src/lib/utils/lobbySettingsStorage.ts:160-162` copies `autoReveal` only when `typeof === 'boolean'`, else false. Pinned by `lobbySettingsStorage.test.ts:145` ("coerces a non-boolean autoReveal to false") | closed |
| T-57-23 | Information disclosure | Local vote clear on team switch | mitigate | `client/src/lib/socket/eventHandlers.ts:152-163` only writes `{ hasSubmittedScore: false, currentScore: undefined }`; no value is learned (server redaction, T-57-01..03) | closed |
| T-57-24 | Tampering (XSS) | Nameplate and SR list names | mitigate | No `dangerouslySetInnerHTML`/`innerHTML` writes in `client/src/components/game/simple/**` or `PlayerActionsMenu.tsx` (grep: 0 matches outside test assertions); names render as React text children / props | closed |
| T-57-25 | Information disclosure | SeatCard hidden state | mitigate | `client/src/components/game/simple/table/SeatCard.tsx:68` `shown = state === 'revealed' ? label : undefined`. Pinned by `SeatCard.test.tsx:33` ("hidden never renders the label") | closed |
| T-57-26 | Elevation of privilege | Seat actions menu | mitigate | `TableSeat.tsx:132,146` and `SpectatorBench.tsx:45` reuse `PlayerActionsMenu`, unchanged in the phase (`git log 2a8a6c6a^..HEAD` empty for the file); it self-gates on `useCanPerform('manage_co_hosts')` (`PlayerActionsMenu.tsx:33`). Server re-checks: `SessionManager.ts:841` (`transfer_host`), :876 and :896 (`manage_co_hosts`) | closed |
| T-57-27 | Denial of service | 32 animated seats on a phone | mitigate | `TableSeat.tsx:40` and `SeatCard.tsx:22` are `memo` props-only; bob paused via `seat-bob-off` when `bobPaused` (`SimpleTable.tsx:92`, `TableSeat.tsx:85`) and under `prefers-reduced-motion` (`table.css:22-26`); `will-change` only while animating (`SeatCard.tsx:87`). Pinned by `SeatCard.test.tsx:76` | closed |
| T-57-28 | Tampering | Crafted `'break'` vote from a Battle client | mitigate | Server gate `EstimationManager.castVote` (:802-806) and `updateDiscussionVote` (:458-462) on `rules.allowsBreakVote`. Pinned by `voteSecrecy.contract.test.ts:214` (Battle rejects break, no vote_cast) | closed |
| T-57-29 | Information disclosure | Own vote shown after reload | mitigate | `client/src/components/game/simple/SimpleHand.tsx:44` reads `selectOwnHasSubmitted`; `ownScore` used for preselection only when `gamePhase === 'discussion'` (:68). Pinned by `SimpleHand.test.tsx:115` ("after a reload knows only that the player voted") | closed |
| T-57-30 | Repudiation / information disclosure | Vote change announcement | mitigate | Only toast in the hand is the value-free error at `SimpleHand.tsx:84`; server emits `estimation:vote_cast` only on the first vote (`EstimationManager.ts:813-814,822-838`) and the wire projection carries `hasVoted` only (`ClientEventEmitter.ts:213-219`) | closed |
| T-57-31 | Tampering | `'break'` in a Battle lobby | mitigate | Same gate as T-57-28; warn log carries `{ playerId, lobbyId }` only, no value (`EstimationManager.ts:804`, :460). Pinned by `voteSecrecy.contract.test.ts:214` over real sockets | closed |
| T-57-32 | Tampering | finalize_estimate with arbitrary numbers | mitigate | `hostFinalize` requires `canPerform(..., 'run_round')` (`EstimationManager.ts:560`); Simple relaxed rule still requires `isValidEstimationScore` (:587-591); Battle keeps voted-value rule (:592). Pinned by `EstimationManager.test.ts:1262,1320,2329` (`not_on_deck`) | closed |
| T-57-33 | Information disclosure | Break vote on the wire pre-reveal | mitigate | `'break'` is a single `currentScore` literal (`shared/voteValue.ts:10-15`) and goes through the same redaction path. Pinned by `voteSecrecy.contract.test.ts:193` (no `/break/` in any payload pre-reveal, present after reveal) | closed |
| T-57-34 | Tampering | Team hopping to keep a vote | mitigate | `EstimationManager.handleTeamChanged` (:1035-1054): `clearVoteOnTeamSwitch` clears `currentScore`/`hasSubmittedScore` and calls `scheduleCompletionRecheck`. Pinned by `voteSecrecy.contract.test.ts:223` | closed |
| T-57-35 | Information disclosure | Card state during voting | mitigate | `SimpleTable.tsx:245-256` card state in voting branch uses `hasSubmittedScore` only; label requires `revealed` (:235); `revealed` = discussion/reveal (:52). Pinned by `SimpleTable.test.tsx:87` ("never reads scores") | closed |
| T-57-36 | Denial of service | Malformed or huge seatIndex | mitigate | `SimpleTable.tsx:100` skips players whose `seatIndex` is not a number; geometry total (T-57-06) | closed |
| T-57-37 | Elevation of privilege | Finalize controls and seat menus | accept | See Accepted Risks AR-57-05 | closed |
| T-57-38 | Tampering (XSS) | Names/labels in the table | mitigate | Same evidence as T-57-24: no raw-HTML sinks in `client/src/components/game/simple/**` | closed |
| T-57-39 | Elevation of privilege | Host bar buttons | accept | See Accepted Risks AR-57-06 | closed |
| T-57-40 | Tampering | Stale staged picks for a new ticket | mitigate | `table/finalizePicksStore.ts:26-40` keys picks by `ticketId` (a different ticket resets them); `SimpleHostBar.tsx:69-73` and `TeamHalfResult.tsx:59` run `getValidPicks` each render; server `hostFinalize` revalidates every pick (`EstimationManager.ts:578-602`) | closed |
| T-57-41 | Information disclosure | Status/announcement text | mitigate | `SimpleScreen.tsx:79,98-114` pre-reveal status and SR announcement use `hasSubmittedScore` counts only; reveal announcement effect returns unless `phase === 'discussion'` (:116) | closed |
| T-57-42 | Denial of service | 32 bot sockets vs dev server rate limiter | accept | See Accepted Risks AR-57-07 | closed |
| T-57-43 | Information disclosure | Walkthrough on the user's LAN | accept | See Accepted Risks AR-57-08 | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

### Open threat detail

**T-57-05 (open, low severity, not blocking under `block_on: high`).**
- Declared mitigation: "Defensive redaction even though votes are reset at those points today", covering `battle_started` and `quest_abandoned`. 57-01-PLAN.md:78 names the round-start site explicitly (`websocket.handlers.ts` L525, now :531).
- Found: `server/websocket.handlers.ts:531` `deps.io.to(updatedLobby.id).emit('battle_started', { lobby: updatedLobby, boss: updatedLobby.boss })` with no `redactLobbyForWire`.
- Why no live leak: `beginRound` runs first (:518) and clears every player's `currentScore` (`EstimationManager.ts:251-254`). The contract test starts capturing after votes are cast, so it does not cover this emit.
- To close, do one of these:
  - (a) Wrap the emit in `redactLobbyForWire(updatedLobby)` and update the raw-lobby assertion in `server/websocket.handlers.test.ts`.
  - (b) Record the round-start site as an accepted risk, with the rationale that votes are reset by `beginRound` before the emit.

### Informational (not threat-register gaps)

- **WR-03 (57-REVIEW):** `updateEstimationSettings` enforces the permission declared in T-57-09/T-57-16, but it does not check the phase, so `autoReveal` can change mid-round. The declared mitigation was permission plus boolean, and both hold. The phase gap is a correctness issue, not a missing security control.
- **T-57-19 scope note:** the event payload carries only `remainingMs`. However, `lobby.revealCountdown` (`{ startedAt, durationMs }`, `EstimationManager.ts:865`) also travels in lobby snapshots. It holds no votes or player ids, so the accept rationale still holds (see WR-05 for the clock issue).

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-57-01 | T-57-14 | Seat position is public table layout, no secret; vote values stay redacted (contract test re-run in 57-04 Task 2; `voteSecrecy.contract.test.ts:223` asserts seatIndex on team_changed while values stay hidden) | Phase 57 plan (57-04-PLAN threat model) | 2026-12-19 |
| AR-57-02 | T-57-15 | No lobby cap exists (D-34, out of scope); indices stay small integers and client geometry is total (57-02, `tableGeometry.ts:86-89`) | Phase 57 plan (57-04-PLAN threat model) | 2026-12-19 |
| AR-57-03 | T-57-19 | `estimation:reveal_countdown` carries only `remainingMs` (no votes, no player ids; `shared/gameEvents.ts` `{ remainingMs: number \| null }`); server-originated, no new rate-limit bucket | Phase 57 plan (57-05-PLAN threat model) | 2026-12-19 |
| AR-57-04 | T-57-21 | Client autoReveal checkbox gating is UX; server `updateEstimationSettings` enforces `lobby_settings` (`SessionManager.ts:995`) and zod keeps only a boolean (`socket-schemas.ts:151`) | Phase 57 plan (57-06-PLAN threat model) | 2026-12-19 |
| AR-57-05 | T-57-37 | Client gating via `useCanPerform` is UX; server checks `run_round` on finalize (`EstimationManager.ts:560`) and `manage_co_hosts`/`transfer_host` on menu actions (`SessionManager.ts:841,876,896`) | Phase 57 plan (57-10-PLAN threat model) | 2026-12-19 |
| AR-57-06 | T-57-39 | Client gating via `useCanPerform` is UX; server checks `run_round` (force_reveal `EstimationManager.ts:1060`, advance `websocket.ts:1090`/`websocket.handlers.ts:561`, hostFinalize :560) and `end_game` (abandon, `gameState.ts:316,344`) | Phase 57 plan (57-11-PLAN threat model) | 2026-12-19 |
| AR-57-07 | T-57-42 | Test-only, localhost; bots are disconnected after each test; per-socket rate limits are per connection | Phase 57 plan (57-12-PLAN threat model) | 2026-12-19 |
| AR-57-08 | T-57-43 | Dev server with throwaway lobbies and fake bot names; no production data or secrets involved | Phase 57 plan (57-12-PLAN threat model) | 2026-12-19 |

*Accepted risks do not resurface in future audit runs.*

---

## Unregistered Threat Flags

None. The executors' `## Threat Flags` sections report no new attack surface. 57-04-SUMMARY: "None. Seats come only from `assignSeat`…". 57-08-SUMMARY: "None. The mitigations in T-57-29 and T-57-30 hold…". Both map to existing threats (T-57-12/T-57-13, T-57-29/T-57-30). The phase diff adds no new ClientToServerEvents. The new server-to-client fields (`seatIndex`, `reason`, `estimation:reveal_countdown`) are covered by T-57-14, T-57-20 and T-57-19.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-19 | 43 | 42 | 1 | gsd-security-auditor (State B, first audit; HEAD 53773cc8) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [ ] `threats_open: 0` confirmed (T-57-05 open: round-start `battle_started` not redacted)
- [ ] `status: verified` set in frontmatter

**Approval:** pending (resolve T-57-05 by redacting `websocket.handlers.ts:531` or accepting it, then re-run /gsd:secure-phase 57)
