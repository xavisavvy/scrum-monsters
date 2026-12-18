# Phase 57: Simple Mode Round Table - Context

**Gathered:** 2026-12-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Replace the middle of the interim Simple screen (Phase 56 D-01) with a round tavern table:
- avatars sit at fixed, server-assigned seats;
- each voter's card lands face-down at their seat and flips on reveal;
- the table shows each team's vote spread and its consensus or nearest card;
- discussion, re-votes and per-team finalize happen on the same screen.

It also covers the Simple-only reveal rules (manual reveal by default, an auto-reveal option, timer expiry) and the ☕ break card.

Requirements: SIMPLE-03, -04, -05, -06, -07, -09, -10, -11.

**Not in this phase:**
- Throwing, splats and "most thrown at" (Phase 58).
- Simple end-screen wording and art. That is logged in `56-*/deferred-items.md` and may be picked up by the UI spec only if it is trivial; it is not a requirement here.
- Settings music transport controls (deferred).

</domain>

<decisions>
## Implementation Decisions

### Seats and table layout
- **D-01:** **Developers sit on one half of the table and QA on the other**, each half with a small team label. Each half later shows its own result (D-17), which matches per-team consensus from Phase 63.
- **D-02:** **Seats are server-assigned and stable.** A player keeps their seat index across reconnects. Seats never shift when others join or leave, and the client never derives seats from list order. A freed seat is reused by the next joiner on that side.
- **D-03:** **Desktop and landscape:** a round or wide-oval table. **Phone portrait:** the table becomes a **tall oval with seats down both long sides**, and the deck sits below it.
- **D-04:** **Overflow:** a fixed maximum number of seats fits around the table. Planning picks the number (around 12, split by team). Extra voters sit on an **outer ring of stools**, each still with a card slot. Nobody moves when the count changes. Lobbies allow up to 32 players.
- **D-05:** **Spectators sit on a bench at the bar**, away from the table, with a "Watching" label and **no card slot** (SIMPLE-07).
- **D-06:** **Avatars:** each player's class sprite (the same pixel sprites as the lobby) sits at the seat with a gentle idle animation and a nameplate below. Reduced motion turns the idle off. Seated avatars don't use `useLobbyMovement` (Phase 56 D-04).
- **D-07:** **Team switch mid-session:** the player moves to the first free seat on the new team's half, or to the bench for spectators. Their old seat is freed. A vote cast on the old team is cleared, as today.
- **D-08:** The host and co-hosts are marked on their nameplates with the same host star and co-host badge the lobby uses.
- **D-09:** **Seat taps:** host and co-hosts get the existing player actions menu (make host, kick and so on) from a seat. Other players can't tap seats in this phase; Phase 58 adds seat taps for throwing.

### Card play and changing votes
- **D-10:** Before voting, each voter's seat shows an **empty card outline**. When they vote, a **face-down card slides from their seat into the slot**. Reduced motion: it just appears. No client ever learns the value before the reveal (SIMPLE-04).
- **D-11:** **Changing a vote before the reveal:** the deck stays open after voting, with the chosen card highlighted. The player picks another card and confirms to swap. Their face-down card stays put, so nobody learns they changed it.
- **D-12:** **☕ "Need a break" card**, next to `?`:
  - it counts like `?`, with no number, and is ignored for the result;
  - the reveal shows how many people want a break (e.g. "☕ 2 want a break") so the host can call one;
  - it doesn't pause anything.
- **D-13:** The ☕ card is **Simple only** in this phase. Battle's deck and combat logic stay untouched.
- **D-14:** **No separate who-has-voted list.** The face-down cards show who has voted. The status line keeps "N of M voted", and screen readers get a visually hidden list. This replaces `SimpleVoterList` on the table screen.
- **D-15:** **Deck placement:** a hand of cards fanned along the bottom of the screen under the table, like a card game. On phones the same strip becomes a scrollable row or grid with 44px targets.

### Reveal and result display
- **D-16:** **Flip:** after a short beat, every card flips within about a second, with a left-to-right stagger around the table. Reduced motion: the values just appear.
- **D-17:** **Results stay on the table:**
  - flipped cards stay at their seats;
  - each team's half shows its spread (e.g. "5 ×3, 8 ×1") and its consensus or nearest card;
  - discussion happens on this same screen, and the `Discussion` vote grid is **not** shown in Simple. This supersedes Phase 56 D-03 for Simple's reveal and discussion.
- **D-18:** **Nearest card (numeric scales):** ignore `?` and ☕, take the median of the numbers, and **round up to the nearest card on the active scale**. Example: 3, 5, 8, 8 → "Nearest: 8". Full agreement shows as consensus.
- **D-19:** **Nearest card (T-shirt scale):** order the sizes and take the middle one. With an even count, pick the larger (S, M, L, L → L).
- **D-20:** **Re-votes during discussion:** votes are public after the reveal, so a changed card **flips over to its new value in place**, and that team's spread and result update live (SIMPLE-06). There's no separate "fresh hidden round" button in this phase.
- **D-21:** **Finalize controls:** host and co-hosts see a "Finalize N" button under each team's result on its half of the table. It is prefilled with the consensus or nearest card and can be changed. "Advance Now" and the other session controls stay in the bottom host bar.

### Who triggers the reveal
- **D-22:** **Auto-reveal off (SIMPLE-10's default):**
  - host and co-hosts get a "Reveal cards" button in the host bar, enabled once anyone has voted;
  - when everyone has voted, the button pulses and the status reads that everyone has voted and the host can reveal;
  - the server must **not** reveal on its own when the last vote arrives in this case.
- **D-23:** **Auto-reveal on:** when the last voter votes, a **~3-second "Revealing…" countdown** runs, then the cards flip. A vote change during the countdown is still accepted.
- **D-24:** **Dropouts:** a voter who disconnects (for example, a page reload) is **still waited for during a short reconnect grace** before they stop blocking "everyone has voted". A reload therefore never triggers an auto-reveal. This covers, for Simple, the deferred Phase 56 item about delaying the disconnect recheck.
- **D-25:** The auto-reveal setting is **Simple only**, shown only for Simple lobbies. Battle keeps revealing as soon as everyone has voted.
- **D-26:** **Voting timer (SIMPLE-09) runs out:** the cards flip with whatever votes are in, even with auto-reveal off, as the timer setting already promises. Non-voters show an empty slot.
- **D-27:** **Hidden safety timeout with the timer off:** a Simple round with manual reveal must not be auto-revealed while the team is still talking. Keep only the existing "re-arm while no votes yet" behaviour, so an empty round doesn't hang forever.

### Decided after research (2026-12-18)
- **D-28:** **Per-team finalize is picked on the client and sent in one confirm.**
  - Each half's "Finalize {N}" button sets that team's value. It is prefilled with the consensus or nearest card, can be changed, and marks the team as picked.
  - Once every team taking part has a pick, one "Finalize ticket" control sends a single `finalize_estimate` with all the picks.
  - No new server state or event.
  - This refines D-21.
- **D-29:** **In Simple lobbies only, the host may finalize a split team to any card on the active scale**, not only a value someone voted. This lets the nearest-card prefill (D-18/D-19) be accepted. Battle keeps today's "must be a voted value" rule in `hostFinalize`.
- **D-30:** **A team with only one counted vote shows as consensus** ("Consensus 8" with ✅), matching the server's agreement rule, and Advance Now unlocks. This overrides the UI-SPEC's "one vote = Nearest" edge case.
- **D-31:** **In Simple, a Developers ↔ QA switch mid-round clears that player's vote**, the same as a move to Spectators. They vote again on the new side. This makes D-07's "vote cleared" true for every team change in Simple. Battle is unchanged.
- **D-32:** **Fix the pre-reveal vote leaks in every mode, not only Simple.** Research found three live leaks:
  - `redactLobbyForWire` strips `players[]` but not `lobby.teams.*[]`;
  - `player_joined` broadcasts the raw lobby;
  - the voter's own `currentScore` comes back in `lobby_sync.yourPlayer`, `reconnect_response` and `lobby_joined.player`.

  These are fixed first, with a payload-scan contract test that fails today. SIMPLE-04 depends on it.
- **D-33:** **Seat menu:** the existing `PlayerActionsMenu` is host-only and has no kick. A seat opens that menu as it is, for the host only. Co-host access and kick are not added in this phase. This refines D-09.
- **D-34:** **No new player cap.** Nothing enforces a lobby maximum today. Seat geometry must handle any seat index; past the stool ring, extra seats wrap onto further stool positions. Enforcing 32 is out of scope.
- **D-35:** **Seat storage:** `Player.seatIndex`, assigned in `SessionManager`, on join, on same-name rejoin (the old seat is the preferred one) and in `applyTeamChange`. It is carried on the `session:player_joined` and `session:team_changed` payloads. Redis lobby caching is unused, so no hydrate path needs it.

### Carried forward (already locked)
- Phase 56 D-01: the Simple screen is its own component, mounted from `GamePage`. Don't add Simple branches inside `BattleScreen`. Phase 57 swaps its middle for the table.
- Phase 56 D-04/D-05: no avatar movement and no combat UI in Simple.
- Phase 56 D-06: spectators get no card deck.
- Phase 56 D-07: keep the tavern/lobby track in Simple rounds.
- Phase 56 D-23: "host" means host and co-hosts (`canPerform('lobby_settings')` and the existing permission checks).
- Phase 56 D-25: Simple start button copy.
- `'battle'` means "round in progress" in Simple. Keep that phase string.
- Vote values cross the wire only at reveal (`redactLobbyForWire` hides `currentScore` during battle/scoring, even from the voter). Read the voter's own state with `selectOwnHasSubmitted` (commit 2b4f3846), never from a stale `currentPlayer`.
- Research: no new runtime dependencies. Use framer-motion (already installed) for the flip and slide, and `useReducedMotion` for accessibility. Build the table in the DOM, not R3F.

### Claude's Discretion
- The exact seat cap and ring geometry (D-04), as pure, tested `getSeatPosition`-style helpers.
- How the seat index is stored and sent: on the player object or in a seat map, and how it survives Redis-cached lobbies.
- How the auto-reveal and countdown live on the server (setting name, timer generation guard) and the exact reconnect-grace length (D-24).
- Sounds for the card slide and flip, using the existing howler layer, only if they are cheap.
- Exact copy for the status line, break count, team labels and the "Reveal cards" button.
- Whether the ticket card stays at the top or moves onto the table centre.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` § Phase 57: goal, success criteria, research flag (DOM layout geometry, phone performance budget, framer-motion `preserve-3d` flip)
- `.planning/REQUIREMENTS.md`: SIMPLE-03 to -07 and SIMPLE-09 to -11

### Prior decisions
- `.planning/phases/56-game-mode-flag-profile/56-CONTEXT.md`: interim Simple screen, mode profile and host rules this phase builds on
- `.planning/phases/56-game-mode-flag-profile/deferred-items.md`: walkthrough items, including the disconnect-recheck delay (D-24 covers it for Simple) and the end-screen wording
- `.planning/phases/56-game-mode-flag-profile/56-WALKTHROUGH.md`: layout problems found on phones (timer, music pill, deck width) that the table must not bring back

### Research (v6.1 Simple mode)
- `.planning/research/SUMMARY-simple-mode-content.md`: table stakes, pitfalls (vote leaks, DOM performance, seat drift), and the seat-identity choice (server-assigned)
- `.planning/research/FEATURES-simple-mode-content.md`: planning-poker conventions
- `.planning/research/PITFALLS-simple-mode-content.md`: leak and seat-drift pitfalls in detail
- `.planning/research/STACK-simple-mode-content.md`: framer-motion flip and reduced-motion notes
- `.planning/research/ARCHITECTURE-simple-mode-content.md`: the `SimpleTableScreen` / `getSeatPosition` shape

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `client/src/components/game/simple/SimpleScreen.tsx`: the interim screen. The table replaces its middle; it keeps the top row (inline `TimerDisplay` plus `MusicControls showStatus={false}`) and `SimpleTicketCard`.
- `client/src/components/game/simple/SimpleHostBar.tsx` and `client/src/lib/hooks/usePillBar.ts`: the sticky host bar, which publishes its height so pills sit clear of it. "Reveal cards" and "Advance Now" go here.
- `client/src/components/game/simple/SimpleVoterList.tsx`: replaced by the table (D-14). Reuse its accessible-list markup for the hidden screen-reader list.
- `client/src/components/game/ScoreSubmission.tsx` and `client/src/styles/retro.css` (`.fibonacci-grid`, 4 columns on phones): today's deck and its change/confirm flow (D-11). It needs a hand layout (D-15) and the ☕ card in Simple (D-12/13).
- `client/src/lib/estimationScale.ts` (`getScoringOptions`): scale options. "Round up to the nearest card" (D-18/19) works on this list.
- `client/src/components/game/discussion/TeamFinalizePanel.tsx`, `TeamAgreementBadge.tsx` and `shared/teamConsensus.ts`: per-team agreement and finalize logic and types (Phase 63) to place on each half (D-21).
- `client/src/components/game/LobbyAvatar.tsx` and `SpriteRenderer.tsx`: class sprites for seated avatars (D-06).
- The host star, co-host badge and player actions menu in `client/src/components/game/Lobby.tsx`, to extract for D-08/D-09. Don't add the table to the 1768-line `Lobby.tsx`.
- `client/src/lib/stores/useGameState.tsx` `selectOwnHasSubmitted`: the voter's own state.

### Established Patterns
- Fine-grained domain events (`session:*`, `estimation:*`) carry state; `estimation:votes_revealed` is the only carrier of values.
- `server/events/ClientEventEmitter.ts` / `server/websocket.ts` `redactLobbyForWire`: the redaction point. Seat data and the ☕ card must pass through it without leaking values, including reconnect snapshots.
- `server/domains/EstimationManager.ts`:
  - `checkVotingCompletion` returns `'all_connected_voted'`, the auto-reveal path to gate for D-22/D-23;
  - `onVotingTimeout` already re-arms while no votes are in (D-27);
  - timers use round/ticket generation guards.
- `server/domains/modes` `GameModeProfile`: the place for Simple-only behaviour (manual reveal, ☕ card) so Battle is untouched (D-13/D-25).
- Lobby settings follow the existing pattern: zod schema in `shared/socket-schemas.ts`, `LobbySettingsStorage` presets, read-only for non-hosts. Auto-reveal follows the `autoAdvance` setting (`shared/gameEvents.ts:143`).

### Integration Points
- `GamePage` mounts the Simple screen (Phase 56); the table goes inside it.
- Server player join, leave, reconnect and team change are where seats are assigned and freed (D-02/D-07).
- Spectator team handling in the shared `Player` type and team switching.

</code_context>

<specifics>
## Specific Ideas

- It should feel like classic planning poker at a tavern table: cards face-down at each seat, a beat, then they flip.
- The host decides when to reveal unless they turn on auto-reveal. A reload must never reveal the round early (the reveal you saw during the 56 walkthrough).
- The ☕ card is a signal, not a mechanic: it shows how many people want a break.
- On phones, the problems the 56 walkthrough fixed (timer over the ticket, music pill over the deck, deck cut off at 375 px) must not come back.

</specifics>

<deferred>
## Deferred Ideas

- A ☕ break card in Battle mode (D-13): possible later.
- A host "fresh hidden re-vote" button that turns every card face-down again (D-20): not in this phase.
- Already deferred elsewhere and not part of this phase: Settings music transport controls; Simple end-screen wording and art; the disconnect-recheck delay for Battle (D-24 covers Simple only).

</deferred>

---

*Phase: 57-simple-mode-round-table*
*Context gathered: 2026-12-18*
