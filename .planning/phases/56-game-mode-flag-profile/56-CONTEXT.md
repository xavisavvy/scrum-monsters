# Phase 56: Game Mode Flag & Profile - Context

**Gathered:** 2026-12-17
**Status:** Ready for planning

<domain>
## Phase Boundary

The host chooses **Battle** or **Simple** for a lobby before the first ticket starts. A Simple lobby runs the normal estimation flow (vote → reveal → discussion → consensus → next ticket → victory) with **no boss, no combat timers, no combat events and no combat-only XP**. Vote, consensus and participation XP, class mastery XP and lifetime stats still count (SIMPLE-01, SIMPLE-02, SIMPLE-08).

Delivered in this phase:
- Server: `lobby.gameMode`, a host-only and lobby-phase-only switch, and a `GameModeProfile` seam that tells `EstimationManager` what to do at round begin and ticket close. Combat-only client events are rejected in Simple lobbies.
- Wire: the mode appears in every lobby hydrate path (create/join response, reconnect snapshot, `session:settings_updated`, or a dedicated mode event), so reconnecting players see the correct mode (success criterion 4).
- Client: the mode picker, a header badge with a hint, toasts, and a **plain interim Simple voting screen** so Simple works end to end in production before Phase 57.

Not in scope:
- The round table, seats, face-down cards and flip (Phase 57)
- Throwing (Phase 58)
- Simple-mode voting timer and auto-reveal settings (SIMPLE-09/10, Phase 57)
- Simple flavour in the Phase 55 end-screen slots (Phase 57)
- Phone polish beyond "usable" (SIMPLE-11, Phase 57)

</domain>

<decisions>
## Implementation Decisions

### Interim Simple screen (until Phase 57 replaces it)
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

### Mode picker & badge
- **D-10:** The host picks the mode in two places:
  - a **"Game Mode" section at the top of the Lobby Settings dialog**;
  - a **Battle | Simple toggle beside the mode badge in the lobby header**, so the host doesn't have to open the dialog. Only the host sees the toggle.
- **D-11:** Remember the host's last-used mode with the other presets in `LobbySettingsStorage` (localStorage) and send it at lobby creation (`initialSettings`), the same way timer/Jira/scale presets work. A fresh browser defaults to **Battle**.
- **D-12:** Everyone sees a **badge under the lobby name**: "⚔️ Battle" or "🃏 Simple", plus a **one-line hint** (e.g. Simple: "No boss: just estimate together."). It must be visible on phones too.
- **D-13:** When the host switches mode, **every player gets a toast** (e.g. "Host switched to Simple mode") and the badge updates.

### Switching rules
- **D-14:** The server accepts a mode change only from the host and **only while `gamePhase === 'lobby'`**. So the mode:
  - locks once the first ticket starts;
  - unlocks whenever the lobby is back in the lobby phase: return to lobby, `restart_game`/`abandonQuest`, or a new game.
- **D-15:** If a change is attempted outside the lobby phase, the server rejects it with a typed `game_error`. The client also disables the control, but the server check is the authority.
- **D-16:** A mode switch **clears every player's Ready flag**. The toast tells players why.
- **D-17:** While locked, the Game Mode control **stays visible but disabled**, with a reason line ("Locked until the game ends"). This matches how scale and auto-advance already disable outside the lobby.
- **D-18:** Non-hosts see **only the badge and hint**. In the settings dialog the Game Mode section is read-only for them, like the other sections.

### Simple rewards & stats
- **D-19:** **No per-ticket combat item drops** in Simple. Skip `onDiscussionEndedItems` (`server/domains/index.ts` ~L358) for Simple lobbies.
- **D-20:** **No combo / consensus ultimate** in Simple: no callout and no attack. `ComboManager.handleFullConsensus` bails without combat. The consensus itself and its XP still count.
- **D-21:** The Simple end-of-session summary shows **estimation stats only**: votes, consensus count and voting speed. It hides damage, bosses defeated, revives, deaths and items. Use the Phase 55 neutral core with no Battle slot. Phase 57 adds Simple flavour.
- **D-22:** Lifetime/account progress counts **the same as Battle, minus combat**. Account XP, class mastery XP, votes and consensus accrue. Combat totals (damage, bosses) just don't move. **No separate "Simple games played" counter.**

### Who counts as "host" (decided after research, 2026-12-17)
- **D-23:** In D-10, D-13, D-14, D-15 and D-18, "host" means **the host and co-hosts**: anyone allowed `canPerform('lobby_settings')`, the same permission every other lobby setting uses. Do **not** add a new entry to `HOST_ONLY_ACTIONS`. Players who are neither host nor co-host see the badge and hint only.

### Decided after plan check (2026-12-17)
- **D-24:** **Compute voting speed for real**, in both modes. `StatsTracker` records the time from round start (`lobby.votingStartedAt`) to each player's vote and keeps a per-player running average in `SessionSummary.averageVotingSpeedMs`. The Battle and Simple summaries then show a real value. Show `--` only when a player cast no votes. This fulfils D-21's "voting speed" instead of leaving a permanent `--`.
- **D-25:** In a Simple lobby the lobby start button reads **"Start Estimating! (N tickets)"**. Battle keeps **"Begin Battle! (N tickets)"**.

### Carried forward (already locked)
- Battle is the default mode, and only the host can change it (PROJECT.md, SIMPLE-01).
- Class mastery XP counts in Simple (SIMPLE-08), even though mastery effects only matter in Battle.
- Simple reuses the existing server phase strings (`lobby → battle → reveal → discussion → next_level → … → victory`). `'battle'` means "round in progress" in Simple. Don't rename it; add a code comment.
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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and roadmap
- `.planning/REQUIREMENTS.md`: SIMPLE-01, SIMPLE-02 and SIMPLE-08 (this phase). SIMPLE-03 to SIMPLE-11 belong to Phase 57; don't build them here.
- `.planning/ROADMAP.md` §"Phase 56: Game Mode Flag & Profile": goal and the 4 success criteria.
- `.planning/PROJECT.md` §"Current Milestone: v6.1": Simple-mode intent (default Battle, host toggle, XP still counts).

### Simple-mode research (written for this milestone)
- `.planning/research/ARCHITECTURE-simple-mode-content.md`:
  - §2(a) covers where the flag lives, the wire path table, the `GameModeProfile` seam, the full "places that must know about the mode" table, and what needs no change.
  - §2(b) covers reusing the phase strings and the `GamePage` branch.
  - §10 lists the gaps.
  - Some line numbers predate Phase 53, so re-verify them.
- `.planning/research/PITFALLS-simple-mode-content.md`:
  - Pitfall 1 (scattered `if (simple)` guards → use one seam).
  - Pitfall 2 (mode missing from the reconnect snapshot, the join path or `session:settings_updated`; add a reconnect test).
  - Pitfall 3 (mid-game switch → server-side lobby-phase check).
- `.planning/research/FEATURES-simple-mode-content.md` §1: table stakes (host-only toggle visible to all, mode badge) and the anti-features (hidden combat underneath, any player flipping the mode).

### Prior phase context
- `.planning/phases/55-victory-phase-screens/55-CONTEXT.md` D-03 and D-05: shared end screens with a neutral core plus Battle slot props. Simple passes no Battle slots.
- `.planning/phases/53-estimation-extraction-per-ticket-timeout/`: `EstimationManager` extraction. Its `deps.battle.{onRoundBegin,onTicketClosed}` seam is explicitly the "Phase 56 mode-profile hook point".

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `server/domains/EstimationManager.ts`:
  - `EstimationManagerDeps.battle.onRoundBegin` / `onTicketClosed` (~L69-75) is the seam a `GameModeProfile` plugs into, with Battle = today's boss creation and combat init, Simple = no-op.
  - `beginRound` (~L216) is the single round-start path for both `start_battle` and `proceed_next_level`.
- `client/src/components/game/endScreens/`: `EndScreenShell`, `VictoryScreen`, `TicketCompleteScreen`, `GameOverScreen` and `battleSlots.tsx`. Simple renders these with no Battle slot.
- `ScoreSubmission` (card deck), `Discussion` (reveal/discussion vote grid), `TimerDisplay`, `MusicControls`, `TavernScene` backdrop. These are the building blocks of the interim Simple screen.
- `client/src/lib/utils/lobbySettingsStorage.ts` (`LobbySettingsPresets`) and `LobbyCreation.tsx` (sends `initialSettings`) handle remembering the last mode.
- `client/src/components/game/LobbySettingsDialog.tsx` already has a host-only, lobby-phase-only disable pattern (`disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}`, ~L205) to copy for the Game Mode section.

### Established Patterns
- Settings change path: client emits `update_estimation_settings` (`server/websocket.ts` ~L1212) → `SessionManager.updateEstimationSettings` (~L941) → `session:settings_updated` (`shared/gameEvents.ts` ~L487) → client `registerSyncedLobbyHandler(socket, 'session:settings_updated', …)` (`client/src/lib/socket/eventHandlers.ts` ~L236). Rejections go out as `emitGameError(..., { reason: 'rejected' })`.
- Every new client event needs a zod schema in `shared/socket-schemas.ts` (registry contract test), a `WS_RATE_LIMITS` entry (`server/websocket.ts` ~L53), and handler registration through the `on()` wrapper (~L312).
- Host permission: `useCanPerform('lobby_settings')` on the client (`Lobby.tsx` ~L693). The server re-checks the host.
- State sync uses fine-grained `session:*` events via `eventBus.emit`. No full-state broadcasts (CLAUDE.md).
- Ready flags change through `session:player_ready_changed`. Clearing them on a mode switch must broadcast through that event or through a lobby-scoped equivalent.

### Integration Points
- `client/src/pages/GamePage.tsx` (~L471, `BattleScreen` mount): add the Simple branch that mounts the new interim screen.
- `server/domains/index.ts`:
  - `onDiscussionEndedItems` (~L358): skip for Simple (D-19).
  - Wiring of the `battle` deps into `EstimationManager`: route through the mode profile.
- `server/domains/ComboManager.ts` `handleFullConsensus` (~L231): bail when the lobby has no combat (D-20).
- `EstimationManager` team-attack wait (`handleTeamAttackStarted`, ~L371) is armed only by `combat:countdown_started`, which can't fire without combat. Verify that Simple never waits on `awaitingTeamAttack` and that auto-advance proceeds directly.
- `gameState.endBattleIfPartyDown` / `checkGameOver`: guard so a Simple lobby can never reach `game_over` through downed state (research §2(a) table).
- `Lobby.tsx` header (~L1052, lobby name `<h1>`): badge, hint and host toggle go here.

</code_context>

<specifics>
## Specific Ideas

- Suggested badge copy: "⚔️ Battle" / "🃏 Simple". Simple hint: "No boss: just estimate together." Final copy is at Claude's discretion.
- Suggested switch toast: "Host switched to Simple mode". It also explains that Ready was cleared.
- Suggested locked-control reason: "Locked until the game ends".
- The interim screen is deliberately throwaway in its middle section. Keep the ticket card, host controls and end-screen wiring reusable for Phase 57, and keep the vote-status area easy to replace with the table.

</specifics>

<deferred>
## Deferred Ideas

None. The discussion stayed within the phase scope. The items listed under "Not in scope" above are already planned for Phases 57–58.

</deferred>

---

*Phase: 56-game-mode-flag-profile*
*Context gathered: 2026-12-17*
