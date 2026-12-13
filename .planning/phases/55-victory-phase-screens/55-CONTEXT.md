# Phase 55: Victory & Phase Screens - Context

**Gathered:** 2026-12-13
**Status:** Ready for planning

<domain>
## Phase Boundary

The three end-of-ticket screens move out of `BattleScreen` into standalone, shared components that `GamePage` renders directly:

- **TicketCompleteScreen** for `next_level`: one ticket won, more to go ("Objective Complete!").
- **VictoryScreen** for `victory`: every ticket done.
- **GameOverScreen** for `game_over`: the session ended early (party wipe or abandon).

Each one gets a real viewport-height scroll container instead of inheriting `.battle-screen`'s `height: 100vh; overflow: hidden`. The screens are built so Simple mode (Phases 56–57) can reuse them, while Battle mode looks and behaves as it does today, apart from the layout changes decided below.

Requirements: FLOW-08, FLOW-09.

**This is client-only.** The server already has `next_level`, `victory` and `game_over` as separate `GamePhase` values, and this phase does not change the server's phase machine.

Not in this phase:
- the Simple-mode flag or table (Phases 56–57);
- the "most thrown at" stat (Phase 58);
- reward timing for spectator reanimation (Phase 61);
- per-team consensus changes (Phase 63);
- boss-HP-versus-consensus tuning (deferred from Phase 54).

</domain>

<decisions>
## Implementation Decisions

### Screen structure and naming
- **D-01: Two names, matching the server.** The `next_level` screen is `TicketCompleteScreen` and is titled "Objective Complete!". The `victory` screen is `VictoryScreen`. Read roadmap criterion 1 ("winning a ticket shows a victory screen as its own phase") as "each end screen is its own top-level screen, not a panel inside `BattleScreen`". When the last ticket is won, the game goes straight to the victory screen, as it does today.
- **D-02: `GamePage` renders all three screens directly.** `GamePage.renderGamePhase` stops sending `victory`, `next_level` and `game_over` to `BattleScreen`. The inline `case 'victory'` and `case 'next_level'` blocks in `BattleScreen.tsx` and its `game_over` delegation are deleted, and so is the orphan `phases/VictoryPhase.tsx` if any copy is left. Each screen's root is `min-h-screen` (or `h-dvh`) with `overflow-y-auto`, so the whole page scrolls.

### Shared, mode-neutral core
- **D-03: Neutral core plus a Battle slot.** The shared screens show estimation results: tickets, Dev/QA consensus, story-point totals, progress and actions. Battle flavour is passed in as optional slot props: boss or victory art, "Boss Defeated!", "The team has defeated all bosses!", the defeat image and the combat lines of the Battle Report. Battle mode passes the same content it shows today, so it looks unchanged. No `gameMode` prop and no Simple wording yet; Phase 57 fills the slots for Simple.
- **D-04: One shared ticket-result row.** The title (with the Jira link when `jiraSettings.baseUrl` is set), the Dev/QA consensus blocks, N/A states and story points become one component, used by both the ticket-complete screen and the victory list. This removes the duplicated Dev/QA markup in `BattleScreen`, so Phase 63 has one place to change.
- **D-05: Game over is shared and neutral.** The shell reads "Session ended", and Battle passes in the defeat art and "party fell" text. Simple mode can reuse it later for an abandoned session.

### Sticky action bar (all three screens)
- **D-06: Every end screen has a sticky bottom action bar**, always visible without scrolling, and the content scrolls above it.
  - **Victory:** the host gets **Back to Lobby**, which emits `return_to_lobby` and moves the whole lobby back to the lobby screen, as now. The host also gets **Copy All Results**. Each non-host gets **Leave Game**, which takes only that player out to the home page.
  - **Ticket complete:** the host gets **Next Ticket** (`proceed_next_level`), **Copy Results**, and **Abandon** as a secondary button that keeps the existing `AbandonQuestModal` confirm. Non-hosts see "Waiting for host…".
  - **Game over:** the host gets **Back to Lobby** and each non-host gets **Leave Game**.
- **D-07: Everyone can always leave.** Non-hosts are no longer stuck on the victory or game-over screen waiting for the host. `leave_lobby` is already declared in `ClientToServerEvents` (`shared/gameEvents.ts:285`), but no client UI uses it yet. The researcher confirms what the server does with it and how the client gets to the home page.
- **D-08: Keep the Copy Results text format.** It stays "{title} - Developers voted X QA voted Y, with a combined sprint value of Z", and the victory version still ends with "Total Story Points: N".

### Victory screen layout
- **D-09: Section order, top to bottom.** First the headline ("Victory!" art, "All Objectives Complete!"), then the totals (objective count, total story points, the Developer and QA story-point split), then the player's Battle Report (`SessionStatsCard`), then the ticket list. This is today's order.
- **D-10: The ticket list is collapsed by default.** A "Show all N tickets" toggle sits under the totals and expands the full list of shared ticket rows. This keeps the headline and totals above the fold.
- **D-11: Viewport targets.** The screen must work at 800×600 on desktop and in phone landscape (about 844×390) with 20 or more tickets. The whole screen scrolls and the sticky bar stays visible. Phone portrait is not a target here.
- **D-12:** the victory success sound (`playSuccess`) still plays when the victory screen mounts.

### Ticket-complete screen
- **D-13: Contents.** The screen shows today's content: completed ticket title and description, Dev/QA consensus, final score, and progress N/M. It also shows the title of the next ticket ("Up next: …").
- **D-14: Only the host advances.** There is no auto-advance timer.

### Game-over screen
- **D-15: Remove the "Submit Your Estimate" form.** It sits under "Even in defeat, your estimation matters", and the server probably rejects it because `submitScore` requires `gamePhase === 'battle'`. The researcher confirms the rejection before it is removed. Game over then shows the defeat (slot), the ticket that was in play ("Current Objective"), session stats and the sticky bar.

### What stays around the screens
- **D-16: No PlayerHUD on end screens.** Nothing on them shows HP or items. The HUD's Proceed, Abandon and Return Home buttons for these phases move into the sticky bars, so `PlayerHUD` stops showing them.
- **D-17: The cinematic background and music controls stay.** `CinematicBackground` remains the backdrop, and `MusicControls` stays reachable in a corner, inside safe-area insets.
- **D-18: No emote bubbles on end screens.** With no battlefield there are no avatars to anchor them. Emotes come back in the next battle.
- **D-19: A short fade from battle into each end screen.** It is instant when `useReducedMotion()` is true.

### Claude's Discretion
- Component file locations and names beyond the three screen names (`client/src/components/game/` per the architecture research, or a new `screens/` folder).
- The exact slot API for the Battle flavour (render props, `ReactNode` slots or a small config object), as long as Battle shows the same content as today.
- Whether `RotateDeviceOverlay` applies on end screens, and the fade length.
- How the `PhaseComponentProps`, `PhaseContainer` and `phases/index.ts` leftovers are folded in or deleted once nothing else uses them.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### The original bug and the user's proposal
- `.planning/bugs/victory-screen-not-scrollable-promote-to-own-phase.md`: root cause (the `.battle-screen` fixed/overflow-hidden layer), the user's proposal (own phase, Return Home always reachable, ticket list less prominent) and the acceptance checks at 800×600.

### Milestone research
- `.planning/research/ARCHITECTURE-simple-mode-content.md` §"Prerequisite on the client" (around L113–122) and the build-order table (around L250, L315). It explains why the extraction comes before the Simple screen, that Simple mode reuses the same phase strings (`lobby → battle → reveal → discussion → next_level → … → victory`), and that the combat fields on the victory card are hidden client-side in Simple mode.
- `.planning/research/FEATURES-simple-mode-content.md` (around L219, L289–301): reanimation depends on the victory phase being stable. This phase must not move where rewards fire.
- `.planning/research/PITFALLS-simple-mode-content.md` Pitfall 10: the reanimation and victory race. For context only, since this phase does not change server phases.

### Requirements and roadmap
- `.planning/REQUIREMENTS.md`: FLOW-08 and FLOW-09.
- `.planning/ROADMAP.md` §"Phase 55: Victory & Phase Screens": success criteria.

### Prior audit context
- `.planning/milestones/v6.0-MILESTONE-AUDIT.md` (INT-5): `stats:session_summary` arrives **before** `session:phase_changed`. Session summaries therefore live in the store (`useGameState().sessionSummaries`), and screens must read them from there, not from a listener they register on mount.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `client/src/components/game/BattleScreen.tsx` L403–722: today's victory, next-level and game-over render blocks. This is the source to extract, including the copy-to-clipboard logic with its `copyFeedback` and timeout-ref cleanup.
- `client/src/components/game/phases/GameOverPhase.tsx`: the existing game-over screen. It reads the session summary from the store and maps boss images; it becomes the base for `GameOverScreen`.
- `client/src/components/game/SessionStatsCard.tsx`: the Battle Report card, used on victory and game over.
- `usePhaseVictoryImage` (`client/src/lib/victoryImages`), `CinematicBackground`, `MusicControls`, `RetroCard`, `RetroButton`, `AbandonQuestModal`, `useReducedMotion` from framer-motion (already used in `AbilityButton` and `ScoreSubmission`).

### Established Patterns
- Phase routing lives in `client/src/pages/GamePage.tsx` `renderGamePhase()` (around L330). Battle phases are wrapped in `Suspense` and an `ErrorBoundary`, and `BattleScreen` is keyed by `battleRemountKey`, phase and ticket id. The new screens need the same lazy-loading and error-boundary treatment.
- Host-only actions are shown by checking `currentPlayer.isHost`, and the server enforces them as well (for example, `proceed_next_level` rejects non-hosts and any phase other than `next_level`).
- Phase transitions arrive as fine-grained `session:phase_changed` events; `session:game_reset` and `session:ticket_advanced` follow `proceed_next_level`.

### Integration Points
- `client/src/components/game/PlayerHUD.tsx` L44–46: `showProceedButton`, `showAbandonButton` and `showReturnHomeButton` are tied to these phases and must stop showing on the end screens.
- `server/websocket.ts` L963–1004: the `restart_game` and `return_to_lobby` handlers (both host-driven).
- `shared/gameEvents.ts` L285: `leave_lobby` is declared but no client UI uses it.
- `e2e/visual/victory.visual.spec.ts`: an existing visual spec for the victory screen, to update or un-skip for the new layout.
- `HelpMenu.tsx`, `TeamPerformanceTracker.tsx`, `StatsTracker.ts` and `gameplayMetrics.ts` read these phase strings. The strings do not change.

</code_context>

<specifics>
## Specific Ideas

- The user's own words from the bug note: the content at the bottom of the victory screen is "mostly low-value except the Return Home button". Return Home must always be reachable.
- The victory ticket list is the lowest-priority part of the screen, so collapse it behind a toggle.
- Battle mode must look the same as today. The visible changes are the sticky bar, the collapsed list, the "Up next" line, no HUD or emote bubbles on these screens, and the removed game-over estimate form.

</specifics>

<deferred>
## Deferred Ideas

- **Auto-advance on the ticket-complete screen** (a countdown to the next ticket). It's a new feature; the host stays in control for now.
- **Making the game-over estimate actually count.** It would need the server to accept votes in `game_over`, so it's its own phase if it's ever wanted.
- **Emotes as toasts on end screens.** This was considered and turned down for now.
- **Boss HP versus consensus** (from Phase 54 `deferred-items.md`): still unscheduled. Phase 59 (New Bosses) or 61 is the natural home.

</deferred>

---

*Phase: 55-victory-phase-screens*
*Context gathered: 2026-12-13*
