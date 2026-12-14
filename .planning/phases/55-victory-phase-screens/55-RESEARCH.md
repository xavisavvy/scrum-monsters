# Phase 55: Victory & Phase Screens - Research

**Researched:** 2026-12-13
**Domain:** Client-only React refactor (extract three end screens out of `BattleScreen`, route them from `GamePage`)
**Confidence:** HIGH (all findings come from reading the repo; no external libraries are added)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
D-01..D-19 are locked in `.planning/phases/55-victory-phase-screens/55-CONTEXT.md`. Planner must honor them verbatim. Summary:
- D-01 `next_level` -> `TicketCompleteScreen` ("Objective Complete!"); `victory` -> `VictoryScreen`; last ticket goes straight to victory.
- D-02 `GamePage.renderGamePhase` renders all three directly; delete the inline `victory`/`next_level` cases and `game_over` delegation in `BattleScreen`; each root is `min-h-screen` + `overflow-y-auto`.
- D-03 Neutral core + optional Battle slot props (no `gameMode` prop, no Simple wording).
- D-04 One shared ticket-result row (Jira link, Dev/QA blocks, N/A, points).
- D-05 Game over shell is neutral ("Session ended"); Battle passes defeat art + "party fell" text.
- D-06 Sticky bottom action bar on all three screens (victory: host Back to Lobby + Copy All Results, non-host Leave Game; ticket complete: host Next Ticket + Copy Results + Abandon, non-host "Waiting for host..."; game over: host Back to Lobby, non-host Leave Game).
- D-07 Everyone can always leave via `leave_lobby`.
- D-08 Copy text format unchanged.
- D-09/D-10/D-11/D-12 Victory layout order, ticket list collapsed by default behind "Show all N tickets", 800x600 and ~844x390 targets with 20+ tickets, `playSuccess` on mount.
- D-13/D-14 Ticket complete shows ticket, Dev/QA, final score, progress, "Up next: ..."; host-only advance, no timer.
- D-15 Remove the game-over "Submit Your Estimate" form.
- D-16 No PlayerHUD on end screens; HUD Proceed/Abandon/Return Home buttons move to the bars.
- D-17 `CinematicBackground` + `MusicControls` stay. D-18 no emote bubbles. D-19 short fade, instant under `useReducedMotion()`.

### Claude's Discretion
File locations/names beyond the three screen names; slot API shape (as long as Battle output is unchanged); whether `RotateDeviceOverlay` applies (UI-SPEC says it does NOT); fade length (UI-SPEC: 250ms); how `PhaseComponentProps`/`PhaseContainer`/`phases/index.ts` leftovers are folded in or deleted.

### Deferred Ideas (OUT OF SCOPE)
Auto-advance countdown; making game-over estimates count; emotes as toasts; boss HP vs consensus; Simple-mode flag/table (56-57); "most thrown at" (58); reanimation reward timing (61); per-team consensus (63). No server phase-machine changes.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| FLOW-08 | Victory/next-level/game-over exist as standalone screens (own phase render path, scrollable on short viewports) | GamePage routing change (sec. Architecture), scroll-container contract in UI-SPEC, `.battle-screen`/`body.battle-mode-no-scroll` causes identified |
| FLOW-09 | Those screens are shared components Battle and Simple can both render, Battle unchanged | Neutral core + slot props (D-03), shared `TicketResultRow`, `EndScreenShell`; Battle wrapper passes slot content |

(FLOW-08/09 text is paraphrased from the phase goal/criteria; confirm exact wording in `.planning/REQUIREMENTS.md` when writing plans.)
</phase_requirements>

## Summary

All three end screens are rendered today inside `BattleScreen` (`client/src/components/game/BattleScreen.tsx`), which `GamePage.tsx` L330-360 mounts for the phases `battle, scoring, reveal, discussion, victory, next_level, game_over`. `BattleScreen`'s root is `.battle-screen` (`retro.css:502`, `height:100vh; overflow:hidden`) and `PlayerHUD` (`position:fixed; bottom:0`, z-100) is rendered under every phase. Victory (L403-588) and next_level (L590-709) are inline `case` blocks that duplicate the Dev/QA markup; `game_over` delegates to `phases/GameOverPhase.tsx`, which wraps itself in `PhaseContainer layout="cinematic"`. `phases/VictoryPhase.tsx` is already gone (only `GameOverPhase`, `PhaseContainer`, `index.ts` remain), so D-02's "orphan VictoryPhase" cleanup is a no-op.

Good news for the refactor: `BattleScreen` is already keyed by `battleRemountKey-phase-ticketId` (GamePage L355), so it already fully remounts on every phase change. Moving the end screens out loses nothing that survived a phase change today. Session summaries are already read from the store (`useGameState(s => s.sessionSummaries?.[id])`), the item/combo listeners already live in `GamePage` (`useItemSync`, `useComboSync`), and `stats:session_summary` is stored by `eventHandlers.ts:230`. The new screens just need to read the store, which is exactly what the existing code does.

New work the server does not do for us: there is no client "leave" path at all (`leave_lobby` is emitted nowhere), so a `useLeaveGame` helper (emit, `clearAll`, `clearSession`/`LastLobbyStorage.clearLastLobby`, reset `useWebSocket.lastLobbySnapshot`, `navigate`) must be written. Order matters: `GamePage`'s auto-join effect re-joins whenever `currentLobby` is null on `/game/:id`, so navigation must happen in the same tick as the store reset.

**Primary recommendation:** Build shared pieces first (`EndScreenShell`, `TicketResultRow`, `useCopyFeedback`, `useLeaveGame`), then the three screens in parallel as new files, then switch `GamePage` routing, delete the `BattleScreen` cases and the old `GameOverPhase`/`PhaseContainer`/`index.ts`, and strip the three HUD buttons for end phases, in one final wave.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Render victory / ticket-complete / game-over | Browser / Client | - | Server already emits `session:phase_changed`; phase strings unchanged (client-only phase) |
| Phase -> screen routing | Browser / Client (`GamePage`) | - | Existing server-driven `lobby.gamePhase` switch |
| Host-only actions (next ticket, abandon, return to lobby) | API / Backend (enforcement) | Client (visibility) | Server rejects non-host `proceed_next_level`, `abandon_quest`, `return_to_lobby`; client only hides buttons |
| Leave game | API / Backend (`leave_lobby` -> `removePlayer`, no ack, no phase restriction, `websocket.ts:621`) | Client (store reset + navigate) | Server has no ack; client must not wait |
| Session summary | Client store (`sessionSummaries`) | Backend (emits `stats:session_summary` before `session:phase_changed`) | INT-5: read from store, never mount-time listener |
| Copy-to-clipboard | Browser / Client | - | `navigator.clipboard`, format unchanged (D-08) |
| Scroll container / sticky bar | Browser / Client (CSS) | - | Root cause was `.battle-screen` overflow hidden |

## Standard Stack

No new packages. Use what the screens already use. [VERIFIED: codebase grep]

### Core
| Library | Purpose | Notes |
|---------|---------|-------|
| React 18 + Vite, Zustand (`useGameState`, `useWebSocket`, `useAudio`) | State/routing | Existing |
| `react-router` (`useNavigate`, `useParams` imported from `'react-router'` in `GamePage.tsx`) | Navigate home | Note import is `react-router`, not `react-router-dom` |
| framer-motion (`useReducedMotion`, `motion`) | Fade-in, list expand | Already used in `CinematicBackground`, `AbilityButton`, `ScoreSubmission` |
| In-house kit: `RetroCard` (-> `GamePanel`), `RetroButton` (-> `GameButton`; variants `primary|secondary|accent`, `accent` maps to danger; sizes `sm|md|lg`), `CinematicBackground`, `MusicControls`, `AbandonQuestModal`, `SessionStatsCard`, `usePhaseVictoryImage` | UI | Existing |
| Vitest + happy-dom + `@testing-library/react` (render/screen/act used in `TimerDisplay.test.tsx`); Playwright 1.65 for e2e/visual | Tests | Existing |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Radix `collapsible` for ticket-list toggle | Plain `useState` + `aria-expanded` + framer-motion height | Simpler, matches UI-SPEC; Radix only if already trivially available. Prefer plain state. |

**Installation:** none. **Package Legitimacy Audit:** no external packages are installed in this phase; section not applicable.

## Architecture Patterns

### System Architecture Diagram

```
server: phase change
  stats:session_summary  --(first)-->  useGameState.sessionSummaries   (INT-5)
  session:phase_changed  --(second)->  useGameState.currentLobby.gamePhase (+completedTickets)
                                              |
                                              v
                                GamePage.renderGamePhase(phase)
   lobby / avatar -> existing                |
   battle|scoring|reveal|discussion -> Suspense > ErrorBoundary > BattleScreen (key unchanged)
   next_level -> Suspense > ErrorBoundary > TicketCompleteScreen
   victory    -> Suspense > ErrorBoundary > VictoryScreen
   game_over  -> Suspense > ErrorBoundary > GameOverScreen
                                              |
        each screen = EndScreenShell(children, actions)
           shell: CinematicBackground(fixed z0) < scroll area(z20) < sticky bar(z30) < MusicControls(z40) < AbandonQuestModal
           children use: TicketResultRow, SessionStatsCard, battle slot nodes
           actions: emit(proceed_next_level | return_to_lobby | abandon_quest) or useLeaveGame()
                                              |
 useLeaveGame: emit(leave_lobby) -> clearAll() + clearSession() + (lobby snapshot reset) -> navigate('/')   (no ack)
```

### Recommended Project Structure
```
client/src/components/game/endScreens/        # new folder (discretion; "screens/" also fine)
├── EndScreenShell.tsx       # root, background, scroll area, sticky bar, MusicControls, fade
├── TicketResultRow.tsx      # variant="detail" | "compact"
├── TicketCompleteScreen.tsx # neutral core + Battle slots
├── VictoryScreen.tsx
├── GameOverScreen.tsx
├── useCopyFeedback.ts       # clipboard + 2s feedback + timeout cleanup + error state
├── useLeaveGame.ts          # emit leave_lobby + reset + navigate
├── formatResults.ts         # pure: buildTicketResultText / buildAllResultsText (D-08)
└── battleSlots.tsx          # Battle flavour nodes (art/headline/subhead/report) passed by GamePage wrappers
```
Plus `*.test.tsx` beside each. Battle wrappers (small components or inline in `GamePage`) pass slot content; the shared screens take only `ReactNode` slots (`art`, `headline`, `subhead`, `battleReport`/`extra`) plus data from the stores.

### Pattern 1: Read data from the store, not props from a parent that does not exist
`GamePage` currently passes nothing to `BattleScreen`; `BattleScreen` reads `useGameState()`. Follow that: screens read `currentLobby`, `currentPlayer`, `sessionSummaries` from `useGameState`, and `emit` from `useWebSocket`. Keeps `GamePage` routing a one-liner per phase and makes tests seed the store with `useGameState.setState({ currentLobby, currentPlayer, sessionSummaries })` (the repo pattern, see `TimerDisplay.test.tsx`).

### Pattern 2: Copy with cleanup (extract from BattleScreen L550-573 and L673-694)
```ts
// useCopyFeedback.ts - source pattern: BattleScreen.tsx copyFeedback + timeoutRefs + isMountedRef
const [copied, setCopied] = useState(false);
const [failed, setFailed] = useState(false);
const timer = useRef<ReturnType<typeof setTimeout>>();
useEffect(() => () => clearTimeout(timer.current), []);
const copy = (text: string) =>
  navigator.clipboard.writeText(text).then(() => {
    setFailed(false); setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }).catch(err => { console.error('Failed to copy to clipboard:', err); setFailed(true); });
```
Note `navigator.clipboard` can be `undefined` (insecure context, happy-dom): guard before calling so the failure branch shows the UI-SPEC error copy instead of throwing.

### Pattern 3: Leave game (new; verified server behaviour)
`leave_lobby` (`server/websocket.ts:621`): no phase restriction, no ack; calls `sessionManager.removePlayer`, leaves the room, clears `socket.data`. Client contract (UI-SPEC): emit, then immediately reset local state and navigate. Steps (confirm each against the code when writing the task):
1. `emit('leave_lobby')`
2. `useGameState.getState().clearAll()` (resets lobby/player/summaries; exists, `useGameState.tsx:349`; currently `GamePage` destructures it as `_clearAll`, unused)
3. `clearSession()` from `@/lib/utils/sessionStorage` (atomically clears last-lobby, snapshot, reconnect token) and `useWebSocket.setState({ lastLobbySnapshot: null })`. `GamePage`'s reconnect-failure branch already uses `clearSession()`; `useWebSocket.clearReconnectionState` (L500-513) already does `clearSession()` + `lastLobbySnapshot: null` and is destructured in `GamePage`. Prefer calling `clearReconnectionState()` instead of hand-rolling.
4. `navigate('/')` or `/play`. UI-SPEC/CONTEXT say "home page (`/`)". `/` is the marketing landing; `/play` is the menu where players start/join. `App.tsx:142` treats both as marketing-chrome routes. Recommend `/play`? This is an open question (see below); default to what the UI-SPEC says: `/`.
5. Disable the button after first click.

Do the reset and `navigate` synchronously in the same handler. If `currentLobby` becomes null while still on `/game/:id`, the auto-join effect (GamePage L92-143) will re-emit `join_lobby` or reconnect with the (now cleared) token; clearing the token first plus immediate navigation avoids it. Test this ordering.

### Pattern 4: GamePage routing (replace L330-360)
Keep the battle group as `['battle','scoring','reveal','discussion']` (+ `isBattleUnmounting` loader and BattleScreen key unchanged). Add three lazy imports and three branches each wrapped in `Suspense fallback={<GameLoadingFallback/>}` + `ErrorBoundary` with the UI-SPEC copy ("Something went wrong showing this screen. Reload the page to rejoin the game."). Do not show the "Entering Battle..." loader for end phases; guard on `isBattleUnmounting` only in the battle branch. Keys: the end screens need no remount key (a plain per-phase component identity change remounts them), but give `TicketCompleteScreen` a key of `currentTicket?.id`/`completedTickets.length` if it must reset internal state (copy feedback) between tickets.

### Anti-Patterns to Avoid
- **Registering `stats:session_summary` listeners in screens**: it arrives before `session:phase_changed` (INT-5); read the store.
- **Reusing `.battle-screen` or `h-screen overflow-hidden`** in any wrapper.
- **Absolute/fixed sticky bar without bottom padding on the scroll area**: content hides behind the bar. Pad scroll content by bar height + 24px (UI-SPEC).
- **Setting `body.battle-mode-no-scroll`**: only `BattleScreen` toggles it, and only for `battle|discussion|reveal` (and removes it on unmount); end screens never add it, but a test should verify the class is absent on end screens (`index.css:73` sets `overflow:hidden !important` on body, which would silently kill page scroll).
- **Nested scroll areas** in the ticket list (UI-SPEC: inline, no inner scroll; the old `max-h-[40vh]` is gone).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Panels/buttons | New styled divs/buttons | `RetroCard`, `RetroButton` (`variant="accent"` = danger) | Matches existing look; 44px touch targets built in |
| Abandon confirm | New modal | `AbandonQuestModal` (props `isOpen`, `onClose`, `onConfirm`; already has Escape handling, z-[60]) | Existing copy and behaviour |
| Session cleanup on leave | Manual localStorage deletes | `clearSession()` / `useWebSocket.clearReconnectionState()` | Three keys must be cleared atomically (`sessionStorage.ts`) |
| Reduced motion | `matchMedia` | `useReducedMotion()` from framer-motion | Already the repo convention |
| Dev/QA markup | Copies in each screen | One `TicketResultRow` | Phase 63 changes it in one place |
| Result text | Inline template strings | One pure `formatResults.ts` | Unit-testable, D-08 format |

## Runtime State Inventory

Not a rename/migration phase; skipped (client-only render refactor, no stored data or registered state changes).

## Common Pitfalls

### Pitfall 1: Page cannot scroll (body overflow)
**What goes wrong:** Scroll container does not scroll or double-scrolls.
**Why:** `body.battle-mode-no-scroll { overflow:hidden !important }` (index.css:73); `.battle-screen` fixed height. BattleScreen removes the body class on unmount (`useEffect` cleanup) so mounting end screens after it is fine, but the per-phase key remounts BattleScreen and cleanup runs. **Warning sign:** the root has `overflow-y-auto` but `scrollHeight == clientHeight`. **Avoid:** do not nest inside `.retro-container`/`h-screen`; use `min-h-dvh` and let the document scroll, or `h-dvh overflow-y-auto` with a sticky bar as a flex child.

### Pitfall 2: Auto-join loop after leaving
**What goes wrong:** Clearing the store on `/game/:id` re-triggers join/reconnect (GamePage L92-143).
**Avoid:** clear the reconnect token/snapshot first, `navigate` in the same tick, and cover with a test that asserts no second `join_lobby` / `reconnect` emit.

### Pitfall 3: Dropping stuff only BattleScreen mounted
Checked, so the planner does not need to rediscover:
- **Boss music:** `BattleScreen` calls `stopBossMusic()` on phase != battle and on unmount, so end screens being outside it still stops boss music (BattleScreen unmounts when GamePage switches branch). Add a test/assert that `stopBossMusic` runs, or rely on the BattleScreen unmount cleanup.
- **`useAbilitySync`:** only mounted in `BattleScreen`. Its `session:phase_changed` handler (`clearCooldowns` when leaving battle) runs while BattleScreen is still mounted when the event arrives, because remount happens after the store updates. After the change it still fires (the old BattleScreen instance is still mounted at that event). Low risk; a manual check is enough.
- **`CountdownOverlay` / `ComboNotification`:** rendered by `BattleScreen` outside the phase switch (comment says they "survive the remount when consensus moves the lobby on"). They will NOT render on end screens. A consensus-ultimate callout fired at ticket close could be cut off when the phase flips. Decision for planner: acceptable (CONTEXT says no emotes/HUD; callouts not specified). Recommend noting it in the plan as accepted, or mount `<ComboNotification/>` in `EndScreenShell` if the callout is store-driven and a manual check shows it is clipped (LOW risk, [ASSUMED] that this is acceptable to the user).
- **`RotateDeviceOverlay`:** UI-SPEC says it does not apply; its `BATTLE_PHASES` set already excludes victory/next_level/game_over, so it never shows there anyway. No change needed.
- **`TutorialOverlay` / `YoutubeAudioPlayer`:** rendered by `GamePage` itself, unaffected. `HelpMenu` is rendered only inside `PlayerHUD`, so it disappears from end screens (its `resolveTutorialPhase` maps by phase; no code change, behaviour change is intended by D-16). `TutorialOverlay` auto-starts walkthroughs on phase entry; no end-phase walkthrough exists (`walkthrough:lobby|avatar_selection|battle`). Its hint targets (`data-hint-target="player-hud"`) vanish on end screens; harmless unless a hint targets them in an end phase (grep `data-hint-target` in tutorial config during planning).
- **`TeamPerformanceTracker`/`TeamCelebration`:** only mounted for battle/discussion; unaffected.
- **Item sync / combo sync:** already in `GamePage`; unaffected.

### Pitfall 4: `isBattleUnmounting` flash
`requestBattleRemount()` sets `isBattleUnmounting` for 100ms on entry to `battle` and on `session:ticket_advanced` while in battle. The "Entering Battle..." loader currently also shows for end phases if the flag happens to be set. After the split it applies only to the battle branch. `next_level -> battle` is a branch swap (TicketComplete unmounts, BattleScreen mounts) plus a 100ms `Entering Battle...` loader from `requestBattleRemount` (on `oldPhase !== 'battle' && newPhase === 'battle'`); same as today. `session:ticket_advanced` is emitted while the phase is still `next_level`, so no remount call from it (`currentLobby.gamePhase === 'battle'` guard). Verify the order of `ticket_advanced` vs `phase_changed` in `websocket.handlers.ts:~596` when writing the "Up next" logic: the next ticket title must come from `lobby.tickets` (index of `completedTickets.length`, or the first ticket not in `completedTickets`), NOT `currentTicket`, because `currentTicket` still points at the finished ticket during `next_level` [ASSUMED; verify against `handleProceedNextLevel` / `ticketProgression.ts`].

### Pitfall 5: HUD "Abandon Quest" visibility is broader than the spec lists
`PlayerHUD.tsx:45`: `showAbandonButton = isHost && phase !== 'lobby' && phase !== 'victory'`, so today the host sees Abandon in battle, reveal, discussion, scoring, next_level AND game_over. Server `abandonQuest` (`gameState.ts:304`) has no phase restriction. After this phase: keep Abandon in the HUD for battle phases (unchanged), remove for `next_level` (moves to bar), `game_over` (Back to Lobby replaces it), and victory (already hidden). Change the condition to an allowlist of battle phases rather than adding more exclusions. `showProceedButton` and `showReturnHomeButton` become dead and must be deleted with their handlers (`handleProceedNext`, `handleReturnHome`). Note `AbandonQuestModal` state in `PlayerHUD` stays for battle-phase use. Tests: `abilityBarMounted.test.ts` and `tabKeyOwnership.test.ts` read `BattleScreen.tsx` from disk with regexes (`<AbilityBar\s*/>`, `useAbilitySync();`); do not move those lines.

### Pitfall 6: Host leaves / host-only states
Non-host "Leave Game" only. Host never gets Leave (they get Back to Lobby). If the last non-host leaves, `removePlayer` runs server-side with no phase check; no additional handling needed. A host who disconnects triggers existing host-transfer; the new host's client re-renders the bar from `currentPlayer.isHost` (store updates via `session:host_changed`), so derive button sets from `currentPlayer.isHost` reactively, not once on mount.

### Pitfall 7: Game-over estimate form removal
Confirmed: `submitScore` guards on `gamePhase !== 'battle'` (`gameState.ts` ~L370/L405) and the form's host-only `ScoreSubmission` import is the only user in this screen. Delete the import from the new screen. `ScoreSubmission` itself stays (used by BattleScreen).

### Pitfall 8: Visual regression baselines and `CinematicBackground` nondeterminism
`CinematicBackground` crossfades images on timers; the lobby visual spec disables this via an init-script escape hatch (`crossfadeDisabledForTests()` in `CinematicBackground.tsx`; read the exact flag name there). Any new screenshot test must set the same init script, `page.clock.setFixedTime`, and mask the victory image (random via `usePhaseVictoryImage`). Snapshot baselines exist only for `lobby.visual.spec.ts` (chromium/firefox); victory baselines would be new and platform-sensitive (CI uses self-hosted Linux). Prefer geometry assertions over pixel snapshots.

## Code Examples

### Sticky bar + scroll area skeleton (UI-SPEC contract)
```tsx
// EndScreenShell.tsx (sketch; follow UI-SPEC values)
<main className="relative min-h-dvh">
  <CinematicBackground />                         {/* fixed, z-0 */}
  <motion.div
    initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }}
    transition={{ duration: reduce ? 0 : 0.25 }}
    className="relative z-20 min-h-dvh flex flex-col">
    <div className="flex-1 max-w-4xl w-full mx-auto p-6 [@media(max-height:499px)]:p-4 pb-24">{children}</div>
    <nav aria-label="Actions"
         className="sticky bottom-0 z-30 border-t-2 bg-[--jrpg-panel-bg]/95 ..."
         style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}>
      <div className="max-w-4xl mx-auto flex flex-wrap justify-center gap-2">{actions}</div>
    </nav>
  </motion.div>
  <div className="fixed top-0 right-0 z-40" style={{ ... safe-area insets }}><MusicControls /></div>
</main>
```
A `sticky bottom-0` bar inside a `min-h-dvh` flex column stays visible only while the page scrolls past it; it sits at the bottom of the content otherwise, which is also at the bottom of the viewport when content is shorter. Both satisfy "always visible without scrolling". Use `min-h-screen` fallback where `dvh` is unsupported (Tailwind version: check `tailwind.config.ts`; arbitrary `min-h-[100dvh]` is safe).

### Results text (D-08, extracted verbatim)
```ts
const line = (t) =>
  `${t.title} - Developers voted ${t.teamBreakdown?.developers?.consensusScore ?? 'N/A'} QA voted ${t.teamBreakdown?.qa?.consensusScore ?? 'N/A'}, with a combined sprint value of ${t.storyPoints}`;
const all = (ts, total) => `${ts.map(line).join('\n')}\n\nTotal Story Points: ${total}`;
```
Totals: `completedTickets.reduce(sum + storyPoints)`; Dev points sum `consensusScore ?? 0` only when `teamBreakdown.developers.participated` (same for QA) per BattleScreen L404-413. Keep `Array.isArray(completedTickets)` guard (it can be absent).

### Seeding a screen in a unit test (repo pattern)
```tsx
useGameState.setState({
  currentLobby: { id:'L1', gamePhase:'victory', tickets:[...], completedTickets:[...], jiraSettings:undefined } as any,
  currentPlayer: { id:'p1', isHost:true, team:'developers' } as any,
  sessionSummaries: { p1: { totalVotes:3, ... } } as any,
});
render(<MemoryRouter><VictoryScreen/></MemoryRouter>);
```
Screens that call `useNavigate` need a router wrapper. Mock `useWebSocket` (`emit`) with `vi.mock('@/lib/stores/useWebSocket')` or `useWebSocket.setState({ emit: vi.fn() })`; check how other tests (e.g. `PlayerController.test.tsx`) mock it before choosing.

## State of the Art

| Old | Current | Impact |
|-----|---------|--------|
| End screens inside `BattleScreen` fixed 100vh layer | Standalone screens rendered by `GamePage` | Scrollable on short viewports, reusable by Simple mode |
| HUD buttons for Proceed/Abandon/Return Home | Sticky action bar inside each screen | HUD only for battle phases |
| `phases/` registry + `PhaseContainer` | Already pruned in v6.0 INT-5 to `GameOverPhase`, `PhaseContainer`, `index.ts` | After this phase `phases/` can be deleted entirely (only `GameOverPhase` imports `PhaseContainer`/`PhaseComponentProps`; grep confirmed no other consumers in `client/src`) |

**Deprecated:** `phases/GameOverPhase.tsx`, `phases/PhaseContainer.tsx`, `phases/index.ts` (delete in the routing wave; also `server/gameState.ts:112` comment mentions `GameOverPhase`: update comment, no behaviour). `.planning/bugs/victory-screen-not-scrollable-promote-to-own-phase.md` should be marked resolved at phase close.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | RESOLVED (wrong as first stated): `EstimationManager.ts` L292-296 sets `lobby.currentTicket = lobby.tickets[completedTickets.length]` before entering `next_level`, so "Up next" reads `currentTicket` | Pitfall 4 | Wrong title shown; verify in `handleProceedNextLevel`/`ticketProgression.ts` before coding |
| A2 | Leave Game should navigate to `/` (per UI-SPEC) rather than `/play` | Pattern 3 | Players land on marketing page instead of menu; ask user if unsure |
| A3 | Losing `ComboNotification`/`CountdownOverlay` on end screens is acceptable | Pitfall 3 | A consensus-ultimate callout at ticket close may vanish; mount in shell if user cares |
| A4 | A solo-host Playwright flow can reach `victory` with one ticket (lone vote -> reveal -> discussion -> auto next) | Validation | If discussion needs a host finalize step, the e2e needs an extra click (`finalize_estimate`) |
| A5 | Exact REQUIREMENTS.md wording of FLOW-08/09 matches the paraphrase above | Phase Requirements | Plan traceability text off; re-read file |

## Open Questions (RESOLVED)

1. **Where does "Leave Game" go: `/` or `/play`?** UI-SPEC says `/`. `/play` is the menu where they can rejoin or create. Recommend `/` as specified (it has a "Start a battle" CTA, `openPlayScreen` in e2e helpers) unless the user prefers `/play`.
   RESOLVED: `/` (orchestrator, 2026-12-13, per UI-SPEC); plan 55-02 `LEAVE_GAME_DESTINATION`.
2. **Callouts on end screens (A3).** Decide in plan: accept or mount `ComboNotification` in the shell.
   RESOLVED: accept the loss; ComboNotification/CountdownOverlay are not mounted on end screens (same reasoning as D-18). Enforced by the plan 55-07 source guard.
3. **Can e2e reach `next_level` and `game_over`?** `next_level` needs 2+ tickets and a host finalize/consensus path; `game_over` needs all voters downed (`boss_damage_player` is self-reported only, `websocket.ts:~883`, so a test would need the page's own socket). Recommend e2e only for the solo victory flow (and possibly next_level with 2 tickets) and component tests for game over.
   RESOLVED: e2e uses the real solo flow only (victory and a 2-ticket next_level, plan 55-08); game over is covered by component tests; no test-only store hook.

## Environment Availability

Skipped: no new external tools. Existing: Node/npm, Vitest, Playwright browsers (chromium + firefox projects, `playwright.config.ts`); e2e starts `npm run dev` automatically unless `BASE_URL` is set. Note the machine's global CLAUDE.md says CI runs on self-hosted runners; local Playwright runs need the dev server port 5000 free.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (happy-dom, globals, `@testing-library/react`) + Playwright 1.65 (e2e, visual) |
| Config file | `vitest.config.ts`, `playwright.config.ts` |
| Quick run command | `npx vitest run client/src/components/game/endScreens` |
| Full suite command | `npm test && npm run check && npm run lint && npm run lint:names` |
| E2E | `npx playwright test e2e/battle.spec.ts e2e/endScreens.spec.ts --project=chromium` |

### Phase Requirements -> Test Map
| Req / Criterion | Behavior | Test Type | Automated Command | File Exists? |
|-----------------|----------|-----------|-------------------|-------------|
| FLOW-08 / SC1 | `GamePage` renders VictoryScreen / TicketCompleteScreen / GameOverScreen for `victory` / `next_level` / `game_over` and does NOT mount `BattleScreen` | unit (mock lazy children or assert test ids) | `npx vitest run client/src/pages/GamePage.routing.test.tsx` | No, Wave 0 |
| FLOW-08 / SC1 | `BattleScreen.tsx` contains no `case 'victory'`/`'next_level'`/`'game_over'` and no `GameOverPhase` import | unit (disk-read guard, same style as `abilityBarMounted.test.ts`) | `npx vitest run client/src/components/game/endScreens/noEndScreensInBattle.test.ts` | No, Wave 0 |
| FLOW-08 / SC2 | Victory with 25 tickets: root is not `.battle-screen`/`overflow:hidden`, document scrolls (`scrollHeight > clientHeight`), sticky bar `getBoundingClientRect().bottom <= innerHeight` at 800x600 and 844x390, no horizontal overflow | e2e (Playwright geometry; needs a seedable victory) | `npx playwright test e2e/endScreens.spec.ts -g "victory scroll"` | No, Wave 0 |
| FLOW-08 / SC2 | Ticket list collapsed by default, toggle expands N rows, `aria-expanded` flips, toggle absent with 0 tickets | unit | `npx vitest run client/src/components/game/endScreens/VictoryScreen.test.tsx` | No, Wave 0 |
| FLOW-09 / SC3 | Shared `TicketResultRow` renders consensus/"-"/N/A and Jira link in both variants; screens accept slot props and render nothing for empty slots | unit | `npx vitest run client/src/components/game/endScreens/TicketResultRow.test.tsx` | No, Wave 0 |
| FLOW-09 / SC3 | Screens render with NO Battle slots (neutral core, "Session ended") and no battle-only strings | unit | `.../GameOverScreen.test.tsx`, `.../TicketCompleteScreen.test.tsx` | No, Wave 0 |
| SC3 (Battle unchanged) | Battle wrappers pass the old copy: "Boss Defeated!", "The team has defeated all bosses!", "Total Party Kill" headline, boss-mapped defeat image | unit | `npx vitest run client/src/components/game/endScreens/battleSlots.test.tsx` | No, Wave 0 |
| D-06 | Button sets per phase x host/non-host; host `Next Ticket` emits `proceed_next_level`; Back to Lobby emits `return_to_lobby`; Abandon opens modal then emits `abandon_quest` on confirm | unit | per-screen tests above | No, Wave 0 |
| D-07 | Leave Game emits `leave_lobby` once, clears store + session keys, navigates, disables button, no re-join | unit (router + mocked emit) | `npx vitest run client/src/components/game/endScreens/useLeaveGame.test.tsx` | No, Wave 0 |
| D-08 | Copy text format incl. "Total Story Points: N"; "Copied!" for 2s then reverts; timers cleared on unmount; failure shows error copy | unit (fake timers, mocked clipboard) | `npx vitest run client/src/components/game/endScreens/formatResults.test.ts client/src/components/game/endScreens/useCopyFeedback.test.tsx` | No, Wave 0 |
| D-12 | `playSuccess` called once on VictoryScreen mount | unit (spy on `useAudio`) | `VictoryScreen.test.tsx` | No, Wave 0 |
| D-13 | "Up next: <title>" shown only when a next ticket exists | unit | `TicketCompleteScreen.test.tsx` | No, Wave 0 |
| D-15 | No "Submit Your Estimate" on game over | unit | `GameOverScreen.test.tsx` | No, Wave 0 |
| D-16 | `PlayerHUD` shows no Proceed/Abandon/Return Home for `next_level`/`victory`/`game_over`; still shows Abandon in battle for host | unit | `npx vitest run client/src/components/game/PlayerHUD.test.tsx` | No, Wave 0 (no existing PlayerHUD test) |
| D-17/D-18 | `MusicControls` rendered; no emote elements on end screens | unit | screen tests | No, Wave 0 |
| D-19 | Fade duration 0 when `useReducedMotion()` true | unit (mock framer-motion hook) | `EndScreenShell.test.tsx` | No, Wave 0 |
| INT-5 | Screens show `SessionStatsCard` when `sessionSummaries` is seeded before mount; absent when null | unit | `VictoryScreen.test.tsx`, `GameOverScreen.test.tsx` | No, Wave 0 |
| Regression | Existing guards still pass | unit | `npx vitest run client/src/components/game/abilityBarMounted.test.ts client/src/components/game/tabKeyOwnership.test.ts client/src/lib/socket/eventHandlers.test.ts` | Yes |
| Whole | Types, lint, app-name guard | static | `npm run check && npm run lint && npm run lint:names` | Yes |

jsdom/happy-dom cannot measure real layout, so SC2 geometry must be a Playwright test. Two feasible seeding options (planner picks; both need verification): (a) real solo flow in `e2e/battle.spec.ts` style: one ticket, lone vote -> consensus -> victory (A4), then `page.setViewportSize({width:800,height:600})` / `{844,390}`; with 1 ticket the 20+ ticket case cannot be real, so add the 20-ticket case as a Vitest test rendering `VictoryScreen` with 25 seeded tickets plus a CSS-class assertion, and keep Playwright for sticky-bar visibility and scroll; (b) Playwright-only, dev-time store injection is NOT available (no `window.__store` hook exists; verified by grep of `main.tsx`/store), so do not plan on it unless a test-only hook is explicitly added (would be a new decision). Replace the `test.skip`/`test.fixme` stubs in `e2e/visual/victory.visual.spec.ts` (currently skipped, no baselines) with the geometry spec or remove them; do not leave skipped stubs claiming coverage.

### Sampling Rate
- **Per task commit:** `npx vitest run client/src/components/game/endScreens` (plus touched file tests)
- **Per wave merge:** `npm test && npm run check`
- **Phase gate:** `npm test && npm run check && npm run lint && npm run lint:names`, then `npx playwright test e2e/battle.spec.ts e2e/endScreens.spec.ts --project=chromium` before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `client/src/components/game/endScreens/*.test.tsx` listed above (new)
- [ ] `client/src/pages/GamePage.routing.test.tsx`: GamePage has no test today; it needs mocks for `useWebSocket`, router, lazy components
- [ ] `client/src/components/game/PlayerHUD.test.tsx`: none exists
- [ ] `e2e/endScreens.spec.ts`: geometry spec (new); reuse `seedTutorialSeen`/`startSoloBattle` helpers from `e2e/battle.spec.ts` (currently file-local; extract to `e2e/helpers/` if reused; this touches `battle.spec.ts`)
- No new framework installs.

## Security Domain

`security_enforcement` not disabled in `.planning/config.json` (key absent), so included, scoped to this client-only change.

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2/V3 Auth/Session | Partly: Leave Game clears reconnect token | `clearSession()` atomically; do not leave a valid reconnect token for a lobby the player left |
| V4 Access Control | Yes | Host-only buttons are UI-only; server already enforces (`proceed_next_level`, `abandon_quest`, `return_to_lobby` host checks; verified in `gameState.ts`) |
| V5 Input Validation | Low: ticket title/description render | Render as React text (auto-escaped); the Jira link is built as `${baseUrl}${ticket.title}` (existing behaviour): keep `rel="noopener noreferrer"`, and do not use `dangerouslySetInnerHTML`. Consider only emitting the link when `baseUrl` starts with `https://`/`http://` (existing validation is a server concern; out of scope, note only) |
| V6 Crypto | No | |

| Pattern | STRIDE | Mitigation |
|---------|--------|------------|
| XSS via ticket text | Tampering | React escaping; no raw HTML |
| Tabnabbing on Jira links | Spoofing | `rel="noopener noreferrer"` retained |
| Stale reconnect token after leave | Elevation | `clearSession()` on leave |

## Plan Boundaries and Waves

File-overlap map drives the split. Heavy-overlap files: `BattleScreen.tsx` (deletions), `GamePage.tsx` (routing), `PlayerHUD.tsx`.

| Wave | Plan | Files (write set) | Depends on |
|------|------|-------------------|-----------|
| 1 | 55-01 Shared core | NEW: `endScreens/EndScreenShell.tsx`, `TicketResultRow.tsx`, `useCopyFeedback.ts`, `formatResults.ts`, + tests | none |
| 1 | 55-02 Leave-game helper | NEW: `endScreens/useLeaveGame.ts` + test. Touches no existing file (calls `clearReconnectionState`, `clearAll`, `navigate`) | none |
| 2 | 55-03 TicketCompleteScreen (+ Battle slots for it) | NEW `TicketCompleteScreen.tsx` + test | 01, 02 not needed |
| 2 | 55-04 VictoryScreen | NEW `VictoryScreen.tsx` + test | 01, 02 |
| 2 | 55-05 GameOverScreen | NEW `GameOverScreen.tsx` + test (do not touch old `phases/GameOverPhase.tsx` yet) | 01, 02 |
| 2 | 55-06 Battle slot nodes | NEW `endScreens/battleSlots.tsx` + test (images, copy strings: "Boss Defeated!", victory subhead, TPK headline, `BOSS_IMAGE_MAP`). Could be folded into 03-05; separate only if it avoids conflicts | 01 |
| 3 | 55-07 Routing + deletion | EDIT `GamePage.tsx` (lazy imports, 3 branches, narrowed battle list), `BattleScreen.tsx` (delete cases L403-721, `GameOverPhase`/`SessionStatsCard`/`CinematicBackground`/`RetroButton`/`RetroCard`-if-unused imports, `copyFeedback` state, victory `playSuccess` effect and `usePhaseVictoryImage` if unused, `useAudio` `playSuccess`), DELETE `phases/` (3 files), tidy the `gameState.ts:112` comment. NEW `GamePage.routing.test.tsx`, `noEndScreensInBattle.test.ts` | 03-06 |
| 3 | 55-08 HUD cleanup | EDIT `PlayerHUD.tsx` (remove proceed/return-home, allowlist abandon), NEW `PlayerHUD.test.tsx`. No overlap with 07, so it can run in parallel with it, but both must land together or the HUD loses buttons before the bars exist (bars exist from wave 2, so this is safe once screens are routed; order it in wave 3 with 07) | 03-06 |
| 4 | 55-09 E2E + docs | NEW `e2e/endScreens.spec.ts`, replace stubs in `e2e/visual/victory.visual.spec.ts`, possibly extract helpers from `e2e/battle.spec.ts` to `e2e/helpers/`; mark the bug note resolved, update `.planning` docs | 07, 08 |

Parallelism: wave 1 (2 plans) and wave 2 (3-4 plans) write disjoint new files, so they can run in parallel worktrees. Wave 3 plans 07 and 08 write disjoint files. Wave 4 touches `e2e/` only. Single-owner files: `GamePage.tsx` and `BattleScreen.tsx` belong to 07 only.

Risk sequencing note: until 07 lands, the old inline screens still render, so wave 1-2 work cannot break the app; 07 is the only behaviour-switching plan and should be verified manually at 800x600 and 844x390 with 20+ tickets (D-11) per the project's "UAT as visual walkthrough" preference (browser-pane stops, "Stop N of M").

## Sources

### Primary (HIGH confidence, read in this session)
- `client/src/pages/GamePage.tsx` (routing, auto-join, listeners, battle remount)
- `client/src/components/game/BattleScreen.tsx` (L403-721 end-screen blocks, L728 `playSuccess`, music/scroll-class effects, L735-846 shell)
- `client/src/components/game/PlayerHUD.tsx` (L44-46 conditions)
- `client/src/components/game/phases/{GameOverPhase,PhaseContainer,index}.tsx`
- `client/src/lib/socket/eventHandlers.ts` (phase_changed, ticket_advanced, session_summary), `client/src/lib/stores/useGameState.tsx` (clearAll, remount, sessionSummaries), `client/src/lib/utils/sessionStorage.ts`, `useWebSocket.ts` (clearReconnectionState)
- `server/websocket.ts` L621 (`leave_lobby`), L945 (`abandon_quest`), `server/gameState.ts` L304 (`abandonQuest`), L330-360 (`returnToLobby`), L105-120 (game over)
- `client/src/index.css:73` (`battle-mode-no-scroll`), `retro.css:502,518` (`.battle-screen`, `.player-hud`)
- `RotateDeviceOverlay.tsx`, `HelpMenu.tsx`, `useAbilities.ts` (`useAbilitySync`), `CountdownOverlay.tsx`
- Tests/e2e: `vitest.config.ts`, `playwright.config.ts`, `TimerDisplay.test.tsx`, `abilityBarMounted.test.ts`, `e2e/battle.spec.ts`, `e2e/visual/victory.visual.spec.ts`, `e2e/helpers/visual-helpers.ts`
- `.planning/phases/55-victory-phase-screens/{55-CONTEXT,55-UI-SPEC}.md`, `.planning/bugs/victory-screen-not-scrollable-promote-to-own-phase.md`

### Secondary / Tertiary
- None; no external documentation needed (no new libraries).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH, no new dependencies, all components verified in repo
- Architecture / routing / HUD: HIGH, read directly
- Leave-game client flow: MEDIUM, server side verified, client reset sequence derived from existing helpers and must be proven by the planned test
- E2E feasibility for end screens: MEDIUM (A4, Open Question 3)
- Pitfalls: HIGH

**Research date:** 2026-12-13
**Valid until:** 2027-01-12 (stable; invalidated by changes to `GamePage`, `BattleScreen`, or Phase 56-57 shared-screen needs)
