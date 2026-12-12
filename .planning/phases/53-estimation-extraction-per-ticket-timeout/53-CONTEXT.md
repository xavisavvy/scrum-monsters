# Phase 53: Estimation Extraction & Per-Ticket Timeout - Context

**Gathered:** 2026-12-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Voting, reveal, discussion, the consensus countdown and ticket close move out of `server/gameState.ts` (about 600 lines, roughly L1116-L1710) into one new server-side `EstimationManager` domain manager. Every ticket, not only the first, gets the voting timeout, and a timer left from an earlier ticket can never fire into a later one. The dead duplicate paths are deleted. Requirements: ESTM-01 to ESTM-06.

This is mostly a server refactor. Its user-visible changes are deliberate and listed below: the host timer setting starts working, a no-vote timeout re-arms, leaving or switching mid-round re-checks completion, and combat stops when voting ends. Game modes, Simple mode, ability consumers and the victory screens belong to later phases (54-57).

</domain>

<decisions>
## Implementation Decisions

### Carried forward (already locked by v6.1 research and PROJECT.md, not re-asked)
- **D-01:** `EstimationManager` is a new class in `server/domains/EstimationManager.ts`. The old `EstimationManager` was deleted in `510c23f`, so this is an extraction, not a migration into an existing class. It owns the round **lifecycle** (`beginRound`, vote, reveal, discussion votes, consensus countdown, finalize, close ticket, voting timeout) plus per-lobby timer state (`votingTimeouts`, `consensusCountdownIntervals`, `votingStartedAt`).
- **D-02:** No second vote store. `player.currentScore` / `player.hasSubmittedScore` on the lobby stay the only vote state: they are the wire shape, redacted by `redactLobbyForWire` and persisted in Redis. No `votes` Map, no `syncVotes`/mirror helper, no reviving the `EstimationState.votes` model (the INT-1 failure). `shared/types/EstimationState.ts` may seed types but must not become a parallel store.
- **D-03:** Constructed through the `wireDomains` injected-deps factory pattern (MAINT-03), not a module singleton, so tests can build it. It is torn down on `session:lobby_destroyed` along with the other managers.
- **D-04:** Characterization tests come first: the ticket 2+ voting timeout (untested and broken today), `proceed_next_level` end to end, and the INT-1 consensus flow (vote → reveal → `estimation:full_consensus_reached` emitted exactly once with `voterIds`/`votingStartedAt` → Progression, ClassMastery, Combo, Stats and CombatManager all observed). They run before the refactor and after every step.
- **D-05:** Each flow is cut over in one go (voting timeout → submit/completion → reveal + cascade → discussion → completeConsensus), with no mirrored period. The GameState fields and methods are deleted in the same commit, and tsc lists every remaining reader.
- **D-06:** Reward event payloads keep carrying `voterIds`/`votingStartedAt` (the `00a74e8` fix), so subscribers never query a manager that is mid-migration. Each consensus fires account XP, class XP, combo ultimate and consensus stats exactly once (ESTM-03).
- **D-07:** `start_battle` and `proceed_next_level` (`server/websocket.ts:827`, `:1093`) both go through `EstimationManager.beginRound(lobbyId, ticketIndex)`, which always resets votes, sets `votingStartedAt` and arms the timeout. That fixes ESTM-02 by construction. Arming always clears the lobby's previous timer first, and every timer callback checks it still belongs to the current round/ticket before acting (so a stale ticket-1 timer is a no-op on ticket 2).
- **D-08:** ESTM-05 (all-'?' discussion with a spectator host) was already fixed in `e457994` (2026-12-11): `hostFinalizeEstimate` accepts any deck value when nobody gave a number, and `Discussion.tsx` shows the deck to the host. The phase only has to keep this working through the extraction, with a server-side test of the flow and the existing `Discussion.test.tsx` cases still green.

### Host timer setting and the voting timeout
- **D-09:** **One timer.** The host's existing "Enable estimation timer" setting (`lobby.timerSettings`, `LobbySettingsDialog.tsx`) now sets the length of the per-ticket voting timeout. Today it does nothing, because `startTimer` is never called. The separate host-timer machinery (`startTimer`, `clearTimer`, `autoRevealOnTimerExpiry`, `timerIntervals`) is deleted as ESTM-04 requires, and its behavior folds into the single `EstimationManager` timeout.
- **D-10:** **There is always a safety net.** With the setting off, the 3-minute default still applies (as in FIX-05, the timeout is never gated). With it on, the host's minutes replace the 3 minutes.
- **D-11:** **The countdown is shown only when the host enabled the timer.** `TimerDisplay` (rendered in `BattleScreen.tsx` and `PhaseContainer.tsx`) shows the countdown from `lobby.currentTimer` (`startedAt`, `durationMs`, `isActive`), which the manager now sets each round. With the setting off, the 3-minute safety net runs silently, as today, which keeps voting distraction-free. Reconnect snapshots must carry the running timer so a reconnecting client sees the correct time left.
- **D-12:** **Clamp the duration.** The server accepts only the dropdown values (1, 2, 3, 5, 10, 15 minutes). Anything else falls back to 3. The current zod schema accepts any positive number.
- **D-13:** **A changed setting applies from the next ticket.** Changing the timer while a ticket is being voted on leaves the running countdown alone. The new value is read at the next `beginRound`.

### Timeout with no votes
- **D-14:** When the timeout fires and nobody has voted, it **re-arms for another full period** and the round stays in voting. Today it just stops, so the ticket waits forever. There is never an empty reveal from the timeout. When at least one vote is in, it auto-reveals as it does today.

### Joiners, leavers and team switches mid-round
- **D-15:** **A player who joins during voting votes on the current ticket.** They keep today's default team (Developers), can vote right away and count toward "everyone voted". The timeout and the 75% majority rule keep things moving.
- **D-16:** **A player who joins during reveal or discussion watches until the next ticket.** They have no discussion vote and do not affect consensus. Their first vote is on the next ticket.
- **D-17:** ESTM-06: joining mid-battle must never move the lobby's phase (no jump to discussion). The cause is not investigated yet (audit: "A second player joining mid-battle sent a lobby from battle to discussion once"). Research has to find it, and a regression test pins it.
- **D-18:** **Leaving or switching re-checks completion.** If the last voter without a vote leaves the lobby or moves to Spectators mid-round, completion is re-checked right away and the round advances to reveal, the same as when the final vote comes in. Today completion is only checked when someone votes.
- **D-19:** **A voter who switches to Spectators before the reveal loses their vote.** It is cleared and not revealed. Vote XP already awarded is kept.

### Refactor scope
- **D-20:** **The voting rules don't change.** All voted, or all connected players voted, or 75% after 30 seconds: the move keeps them as they are, pinned by characterization tests.
- **D-21:** **Combat stops when voting ends.** If research confirms that the boss, minion or modifier loops keep running through reveal/discussion (unverified; `CombatManager.handleBattleComplete` at L716 clears timers only on the team-attack path), they stop when the round leaves `battle`, so nobody gets damaged or downed while discussing. **Careful:** the consensus countdown and the boss-defeat flow that `estimation:full_consensus_reached` triggers in CombatManager must keep working. Only the attack, damage, minion and modifier loops stop. Phase 61 (reanimation) depends on combat being battle-only.
- **D-22:** **Small bugs inside the moved code get fixed along the way**, each with its own test and commit. Example: a hand-crafted "Advance Now" with no consensus records the first Developers vote. Bugs outside the moved code go to Phase 62.
- **D-23:** **One host force-reveal path.** The live `force_reveal` flow (`websocket.ts:1220` → `forceRevealScores`; button in `ScoreSubmission.tsx`) moves into `EstimationManager` with today's rule: at least one vote. `forceVotingProgression` (a handler and contract entry with no client caller: `shared/gameEvents.ts:313`, `shared/socket-schemas.ts:709`) and `GameState.forceReveal` are deleted. The D-14 re-arm covers zero votes.

### Dead paths to delete (ESTM-04)
- **D-24:** `proceedNextLevel` (GameState L694; the live path is `websocket.ts:1093`), `startTimer` and the rest of the host-timer machinery (D-09), `startGame`/`proceedToNextPhase` (L984/L1010, `@deprecated`), the unreachable GameState disconnect/reconnect copy and `isPlayerDisconnected` (completion checks read SessionManager's connection state instead), and the duplicate `removePlayer` host transfer (SessionManager's copy stays). After the phase, a grep gate confirms none are left.

### Claude's Discretion
- Internal API shape of `EstimationManager` (method names beyond `beginRound`, how the round/ticket token guards stale timers, file split).
- Where the reveal-cascade emission lives (manager vs. handler), provided the wire events and their order stay as they are today (per-team `estimation:votes_revealed`, then one `battle → discussion` `session:phase_changed`).
- The order and size of plans and commits within the D-05 flow-by-flow cut.
- Whether `forceRevealScores`'s duplicated "teams agree" logic in `websocket.ts:1246+` folds into the manager's consensus check (it should, if that's simpler).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase scope and requirements
- `.planning/ROADMAP.md` § "Phase 53" — goal, 5 success criteria, research flag (timing-sensitive, map every reader of vote state, check combat during discussion, characterization tests first)
- `.planning/REQUIREMENTS.md` — ESTM-01 to ESTM-06

### v6.1 research (the extraction plan)
- `.planning/research/ARCHITECTURE-simple-mode-content.md` — §(c) "Must EstimationManager ownership land BEFORE Simple mode?" (move order, thin-owner design, no second vote store), the round-start/vote/reveal data-flow section, the integration table (`completeConsensus` boss coupling), open gaps (combat during discussion)
- `.planning/research/PITFALLS-simple-mode-content.md` — Pitfall 4 "Third estimation model created during the ownership transfer" (single cut per flow, grep gate, keep payload-based subscribers); timer-family notes
- `.planning/research/SUMMARY-simple-mode-content.md` — milestone summary and phase ordering
- `.planning/research/FEATURES-simple-mode-content.md` — dependency notes (timeout re-arm matters more for Simple mode)

### Audit and history
- `.planning/milestones/v6.0-MILESTONE-AUDIT.md` — tech-debt items behind ESTM-02/04/05/06 (the mid-battle join oddity, the all-'?' spectator host, the timeout covering only ticket 1, "Advance Now" without consensus)
- `.planning/PROJECT.md` — Key Decisions; UAT oddities list
- Commit `e457994` — spectator-host finalize fix (ESTM-05 already done; keep it green)
- Commit `00a74e8` — payload-based consensus subscribers (INT-1 fix; do not regress)
- Commit `510c23f` — deleted the old EstimationManager

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `server/gameState.ts` L1116-L1710: the code to extract. `submitScore`, `checkVotingCompletion`, `startVotingPhase` (the only arming call, from `startBattle`), `emitRevealCascade`, `handleVotingTimeout`, `revealScores`, `checkDiscussionConsensus`, `startConsensusCountdown`, `manualAdvancePhase`, `hostFinalizeEstimate`, `completeConsensus`, `updateDiscussionVote` (L624).
- `client/src/components/game/TimerDisplay.tsx`: a ready-made countdown driven by `lobby.currentTimer`. It renders nothing today because nothing sets `currentTimer`.
- `client/src/components/game/LobbySettingsDialog.tsx` L60-96: the existing timer toggle and its 1-15 minute dropdown. `update_timer_settings` → `SessionManager.updateTimerSettings` → `session:settings_updated`.
- Existing tests: `server/gameState.voteCast.test.ts`, `gameState.consensusRewards.test.ts`, `gameState.discussionFinalize.test.ts`, `gameState-characterization.test.ts`, `server/domains/battleCompleteNoDiscussion.test.ts`, `websocket.handlers.test.ts`, `client/src/components/game/Discussion.test.tsx`.

### Established Patterns
- Domain managers in `server/domains/` are wired in `server/domains/index.ts` (`wireDomains`) with injected deps, and they communicate over `eventBus`. `ClientEventEmitter` bridges events to the wire with seq and timestamp.
- Reward listeners hang off `estimation:vote_cast`, `estimation:full_consensus_reached` and `estimation:discussion_ended`. Listeners run synchronously, and a throwing listener must not stop the round (the try/catch in `submitScore`).
- `isValidEstimationScore` checks votes and finalized values against the lobby's scale.

### Integration Points
- `server/websocket.ts`: `start_battle` (827), `submit_score` (896), `update_discussion_vote` (965), `proceed_next_level` (1093), `force_reveal` (1220), manual advance (~1333), `forceVotingProgression` (1347, to delete), `finalize_estimate` (`handleFinalizeEstimate`), `leave_lobby` (619), and the team-change handlers (D-18/D-19 re-check).
- `completeConsensus` returns early without `lobby.boss`, then mutates boss HP and pre-creates the next boss. Ticket bookkeeping goes to EstimationManager. The boss mutation stays combat-side behind a seam, so Phase 56 can add the mode profile hook (`profile.onTicketClosed`).
- `server/domains/CombatManager.ts`: `handleVoteCast` and `handleFullConsensus → startCountdown` (keep), and `handleBattleComplete` L716 (the D-21 combat stop).
- `server/domains/SessionManager.ts`: `joinLobby` (default team `developers`, L248+), connection state, and the host transfer that stays.

</code_context>

<specifics>
## Specific Ideas

- Keep voting "calm by default": the countdown is shown only when the host opted in (D-11). This follows the core value: focused estimation that doesn't bore people, with voting free of distractions.
- The research flag still applies: map **every reader** of vote and round state (`getVoters`, `getVotingStartTime` in `domains/index.ts` around L80/165/212, the reconnect snapshot at gameState ~L421, `redactLobbyForWire`) before moving anything.

</specifics>

<deferred>
## Deferred Ideas

- Revisiting the 75% / 30-second majority rule: the user chose to keep it unchanged; any change would be its own decision later.
- Bugs found outside the moved estimation code: these go to Phase 62 (Live Verification & Debt Sweep).

</deferred>

---

*Phase: 53-estimation-extraction-per-ticket-timeout*
*Context gathered: 2026-12-12*
