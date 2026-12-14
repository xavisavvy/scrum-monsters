# Phase 55: Victory & Phase Screens - Pattern Map

**Mapped:** 2026-12-13
**Files analyzed:** 17 (new/modified/deleted, from RESEARCH "Plan Boundaries and Waves")
**Analogs found:** 15 / 17

Settled by the orchestrator (not re-investigated):
- During `next_level`, `lobby.currentTicket` already points at the NEXT ticket, so "Up next" reads `currentTicket`. The completed ticket is `completedTickets[completedTickets.length - 1]`.
- Leave Game navigates to `/`.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `components/game/endScreens/EndScreenShell.tsx` | component (layout shell + sticky bar) | request-response | `BattleScreen.tsx` L415-424 (victory wrapper), `GameOverPhase.tsx` | role-match |
| `endScreens/TicketResultRow.tsx` | component | transform | `BattleScreen.tsx` L472-536 and L617-660 (duplicated Dev/QA markup) | exact (extract) |
| `endScreens/useCopyFeedback.ts` | hook | event-driven | `BattleScreen.tsx` L57-61, L550-573 | exact (extract) |
| `endScreens/formatResults.ts` | utility | transform | `BattleScreen.tsx` L551-558, L675-679 | exact (extract) |
| `endScreens/useLeaveGame.ts` | hook | event-driven | `useWebSocket.tsx` L500-520 (`clearReconnectionState`) + `ReconnectionDialog.tsx` L13-23 | partial |
| `TicketCompleteScreen.tsx` | component | request-response | `BattleScreen.tsx` L590-709 | exact (extract) |
| `VictoryScreen.tsx` | component | request-response | `BattleScreen.tsx` L403-588 | exact (extract) |
| `GameOverScreen.tsx` | component | request-response | `phases/GameOverPhase.tsx` | exact |
| `endScreens/battleSlots.tsx` | component (slot nodes) | transform | `GameOverPhase.tsx` L29-37, L44-72; `BattleScreen.tsx` L428-441, L604-614 | exact (extract) |
| `pages/GamePage.tsx` (edit) | route/controller | request-response | itself, L19-21 and L330-360 | exact |
| `BattleScreen.tsx` (edit: deletions) | component | request-response | itself | n/a |
| `PlayerHUD.tsx` (edit) | component | request-response | itself, L44-46, L110-139 | n/a |
| `GamePage.routing.test.tsx`, `noEndScreensInBattle.test.ts`, `PlayerHUD.test.tsx`, screen tests | test | n/a | `TimerDisplay.test.tsx`, `abilityBarMounted.test.ts` | role-match |
| `e2e/endScreens.spec.ts`, `e2e/visual/victory.visual.spec.ts` | test (e2e) | n/a | `e2e/battle.spec.ts`, `e2e/helpers/visual-helpers.ts` | role-match (not read here) |
| fade-in wrapper (D-19) | component | n/a | `AbilityButton.tsx` L2/L23, `ScoreSubmission.tsx` L2/L19 (`useReducedMotion`) | partial |
| `phases/PhaseContainer.tsx`, `index.ts`, `GameOverPhase.tsx` (delete) | n/a | n/a | n/a | n/a |
| Sticky-bar CSS | styling | n/a | `.pb-safe` in `client/src/styles/mobile.css` L18 | partial |

(All component paths are under `client/src/components/game/` unless prefixed.)

## Pattern Assignments

### `GamePage.tsx` routing (route, request-response)

**Analog:** itself.

**Lazy import pattern** (L19-21):
```typescript
const Lobby = lazy(() => import('@/components/game/Lobby').then(m => ({ default: m.Lobby })));
const BattleScreen = lazy(() => import('@/components/game/BattleScreen').then(m => ({ default: m.BattleScreen })));
```
Add three more lines of the same shape for `TicketCompleteScreen`, `VictoryScreen`, `GameOverScreen`.

**Branch to narrow** (L330-360). Today the includes list is `['battle','scoring','reveal','discussion','victory','next_level','game_over']`, then `isBattleUnmounting` returns the "Entering Battle..." splash, then `Suspense` > `ErrorBoundary` (fallback div) > `<BattleScreen key={`battle-${battleRemountKey}-${phase}-${currentLobby.currentTicket?.id || 'none'}`} />`.
- Narrow the list to `battle, scoring, reveal, discussion`.
- Add `if (phase === 'next_level' | 'victory' | 'game_over')` branches placed before it, each wrapped in the same `<Suspense fallback={<GameLoadingFallback />}><ErrorBoundary fallback={...}>` shape.
- Unlike the battle branch, the end-screen branches should not need `isBattleUnmounting` (check that flag's meaning when planning).

### `endScreens/TicketResultRow.tsx` (component, transform)

**Analog:** `BattleScreen.tsx` L472-536 (compact row) and L617-660 (large block). The Dev/QA blocks are duplicated with only size differing, so provide a `size`/`compact` prop.

**Jira link pattern** (L482-493), keep `rel`:
```tsx
{currentLobby.jiraSettings?.baseUrl ? (
  <a href={`${currentLobby.jiraSettings.baseUrl}${ticket.title}`} target="_blank"
     rel="noopener noreferrer" className="text-white hover:text-blue-300 hover:underline">{ticket.title}</a>
) : ticket.title}
```

**Dev/QA block pattern** (L506-532):
```tsx
{ticket.teamBreakdown?.developers?.participated ? (
  <div className="bg-blue-900/50 border border-blue-500/30 rounded px-2 py-1">
    <div className="text-xs text-blue-400 font-bold">👨‍💻 Dev</div>
    <div className="text-sm font-bold text-blue-300">{ticket.teamBreakdown.developers.consensusScore ?? '—'}</div>
  </div>
) : (
  <div className="bg-gray-800/50 border border-gray-600/30 rounded px-2 py-1">
    <div className="text-xs text-gray-500">👨‍💻 Dev</div><div className="text-sm text-gray-500">N/A</div>
  </div>
)}
```
QA is identical with `green-*` and 🧪. Story points: `text-2xl font-bold text-yellow-400` plus "Total Story Points" (L499-500). In the large variant the labels are "Developers" / "QA Engineers" with a "Story Points" caption (L624-652).

### `endScreens/useCopyFeedback.ts` + `formatResults.ts` (hook + utility)

**Analog:** `BattleScreen.tsx` L57-61 and L550-573. State `Record<string, boolean>`, a `timeoutRefs` Set, and an `isMountedRef`.
```typescript
navigator.clipboard.writeText(summaryText).then(() => {
  setCopyFeedback(prev => ({ ...prev, victory: true }));
  const timeoutId = setTimeout(() => {
    if (isMountedRef.current) setCopyFeedback(prev => ({ ...prev, victory: false }));
    timeoutRefs.current.delete(timeoutId);
  }, 2000);
  timeoutRefs.current.add(timeoutId);
}).catch(err => { console.error('❌ Failed to copy to clipboard:', err); });
```
The hook must also clear all timeouts and set `isMountedRef` false on unmount. See BattleScreen L120-~200 for the existing cleanup effect, which I did not read; copy it from there.

**Format (D-08), keep byte-identical** (L551-558, L675-679):
```typescript
const devScore = ticket.teamBreakdown?.developers?.consensusScore ?? 'N/A';
const qaScore = ticket.teamBreakdown?.qa?.consensusScore ?? 'N/A';
`${ticket.title} - Developers voted ${devScore} QA voted ${qaScore}, with a combined sprint value of ${ticket.storyPoints}`
// victory: results.join('\n') + `\n\nTotal Story Points: ${totalStoryPoints}`
```
Button labels: `'✅ Copied!'` / `'📋 Copy All Results (Host)'` / `'📋 Copy Results (Host)'`.

### `VictoryScreen.tsx` (component, request-response)

**Analog:** `BattleScreen.tsx` L403-588.

**Data derivations** (L404-413):
```typescript
const completedTickets = Array.isArray(currentLobby.completedTickets) ? currentLobby.completedTickets : [];
const totalStoryPoints = completedTickets.reduce((sum, t) => sum + t.storyPoints, 0);
const devStoryPoints = completedTickets.reduce((sum, t) =>
  t.teamBreakdown?.developers?.participated ? sum + (t.teamBreakdown.developers.consensusScore ?? 0) : sum, 0);
// qa identical with teamBreakdown.qa
```

**Store reads** (from `BattleScreen.tsx` L38-51; summaries must come from the store per INT-5):
```typescript
const { currentLobby, currentPlayer } = useGameState();
const { emit } = useWebSocket();
const mySessionSummary = useGameState(state =>
  currentPlayer ? state.sessionSummaries?.[currentPlayer.id] ?? null : null);
const victoryImage = usePhaseVictoryImage(currentLobby?.gamePhase);
```
Imports (L8-25 of that file): `SessionStatsCard`, `RetroCard`, `RetroButton`, `CinematicBackground`, `MusicControls` from `@/components/ui/...`, `usePhaseVictoryImage` from `@/lib/victoryImages`.

**Headline / totals / split markup** (L426-460): `RetroCard title="Victory!"`, a 32px pixelated image, `h2` "All Objectives Complete!", "The team has successfully defeated all bosses!" (Battle slot), "Total Objectives: N • Total Story Points: N", and a `grid grid-cols-2 gap-4` Dev/QA split (`bg-blue-900/30 border-blue-500/30`, `bg-green-900/30 border-green-500/30`).

**Battle Report** (L463-466): `{mySessionSummary && <SessionStatsCard summary={mySessionSummary} title="Battle Report" />}`.

**Success sound (D-12)** (L728-733): move this effect into the screen.
```typescript
useEffect(() => { playSuccess(); }, [playSuccess]);   // via useAudio()
```

**Wrapper to replace** (L424): `relative z-20 h-screen overflow-y-auto p-6 pb-32` becomes `min-h-screen`/`h-dvh` + `overflow-y-auto`, with a sticky bar replacing the `pb-32` hack.

**Host actions:** `emit('return_to_lobby')` (HUD `handleReturnHome`, `PlayerHUD.tsx` L30-32). Non-host: Leave Game via `useLeaveGame`.

### `TicketCompleteScreen.tsx` (component, request-response)

**Analog:** `BattleScreen.tsx` L590-709.

**Last ticket** (L591-593):
```typescript
const lastCompletedTicket = Array.isArray(currentLobby.completedTickets) && currentLobby.completedTickets.length > 0
  ? currentLobby.completedTickets[currentLobby.completedTickets.length - 1] : null;
```
**Progress** (L664): `{completedTickets.length} / {currentLobby.tickets.length}`. "Up next" reads `currentLobby.currentTicket?.title` (settled above; hide when null).

**Host actions** (from `PlayerHUD.tsx`):
```typescript
emit('proceed_next_level');   // L18-20, was RetroButton variant="accent" "Next Level"
// Abandon: L22-28 + L149-154
const [showAbandonModal, setShowAbandonModal] = useState(false);
<AbandonQuestModal isOpen={showAbandonModal} onClose={() => setShowAbandonModal(false)} onConfirm={() => emit('abandon_quest')} />
// Abandon button style (L111-118): variant="primary" size="sm" className="bg-red-600 hover:bg-red-700 border-red-500"
```
Non-host text today (L666-668): "Waiting for host to proceed to next level..." (UI-SPEC says "Waiting for host…"; check the spec for the exact string).

### `GameOverScreen.tsx` (component, request-response)

**Analog:** `phases/GameOverPhase.tsx` (whole file, 161 lines).
- Keep: session stats via the store (L21-23), `Current Objective` card with `Ticket #i of N` (L104-130, includes the Jira link), and `SessionStatsCard summary title="Session Stats"` (L100-102).
- Drop: the `ScoreSubmission` card (L132-144, D-15), `PhaseContainer`/`PhaseComponentProps` use (L2-3, L154-160), and the `isTransitioning` prop.
- Move to `battleSlots.tsx`: `BOSS_IMAGE_MAP` and the `bossImage` fallback to `/images/defeat.png` (L29-37), the 64px pulsing image, "💀 Total Party Kill 💀", "All Team Members Down!", and "{boss.name} has proven too powerful..." (L44-72). The shell headline is "Session ended".
- Host button: `emit('return_to_lobby')` (L78); non-host currently "Waiting for host to decide next steps..." (L90-94), replaced by Leave Game.

### `endScreens/useLeaveGame.ts` (hook, event-driven)

**Analog (partial):** `useWebSocket.tsx` L500-520:
```typescript
clearReconnectionState: () => {
  const { reconnection, heartbeatInterval } = get();
  if (reconnection.retryTimeout) clearTimeout(reconnection.retryTimeout);
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  clearSession();
  set({ lastLobbySnapshot: null, heartbeatInterval: null, reconnection: { status: 'disconnected', ... } });
```
Also `ReconnectionDialog.tsx` L13/L23 (consumes `clearReconnectionState` from `useWebSocket()`), and `useGameState.clearAll` (`useGameState.tsx` L176, L349). Sequence per RESEARCH: `emit('leave_lobby')`, `clearReconnectionState()`, `clearAll()`, `navigate('/')`. Find the router hook used by `GamePage.tsx` (wouter or react-router; not checked). Server side is `server/websocket.ts` L621. Cover with a test that proves no valid reconnect token survives, since the research marks this step MEDIUM confidence.

### `PlayerHUD.tsx` (edit)

Replace L44-46 and delete the Return Home (L121-130) and Proceed (L132-139) buttons plus `handleProceedNext` and `handleReturnHome`.
- Per D-16/RESEARCH, abandon becomes an allowlist of in-battle phases only. Today it is `!== 'lobby' && !== 'victory'`, so it currently also shows on `next_level` and `game_over`.
- The `AbandonQuestModal` stays for battle phases.

### `BattleScreen.tsx` (edit, deletions only)

- Delete L403-721 (the three cases) and the L728-733 effect.
- Remove the imports `GameOverPhase` (L9), `SessionStatsCard` (L10), `CinematicBackground` (L14), `usePhaseVictoryImage` (L25, L41), and `playSuccess` (L40).
- Remove the `copyFeedback` state, `timeoutRefs` and `isMountedRef` (L57-61), but check whether the unmount cleanup effect is still used by other code first.
- `RetroCard` and `RetroButton` only if no other use remains.
- Update the `battlePhases` list at L113 only if needed.

## Shared Patterns

### Store access
`useGameState()` for `currentLobby`/`currentPlayer`, with a selector for `sessionSummaries` (never a mount-time socket listener, per INT-5). `useWebSocket()` for `emit`. Host check is `currentPlayer?.isHost`, UI only; the server enforces.

### Reduced motion (D-19)
`import { motion, useReducedMotion } from 'framer-motion'`; `const prefersReducedMotion = useReducedMotion();` (`AbilityButton.tsx` L2/L23, `ScoreSubmission.tsx` L2/L19). Pass `initial={false}` or a zero duration when true.

### Safe-area insets (D-17)
Use the `.pb-safe` class (`client/src/styles/mobile.css` L18-19: `padding-bottom: env(safe-area-inset-bottom)`). Sibling classes cover top, left and right (L23-31). `PlayerHUD` already applies `pb-safe` at L49.

### Error boundary and Suspense
`ErrorBoundary` from `@/components/ui/ErrorBoundary`, wrapped as in `GamePage.tsx` L343-358. Fallback markup is `retro-container bg-gray-900 flex items-center justify-center h-screen`.

### Visual building blocks
`RetroCard` (`title` prop), `RetroButton` (`variant` = primary, secondary or accent; `size="sm"`), `CinematicBackground` (render first, content at `relative z-20`), `MusicControls`.

### Test shape
Vitest + Testing Library, seeding the store with `useGameState.setState({ currentLobby: {...} as any })` and resetting in `afterEach` (`TimerDisplay.test.tsx` L1-28).
```typescript
import { render, screen } from '@testing-library/react';
useGameState.setState({ currentLobby: { id: 'l1', gamePhase: phase } as any });
```
Use `abilityBarMounted.test.ts` as the model for the source-scan test `noEndScreensInBattle.test.ts` (not read here).

## No Analog Found

| File / feature | Reason |
|---|---|
| Sticky bottom action bar CSS | No existing sticky or fixed action-bar component. The closest is the fixed `.player-hud` (`retro.css` ~L518), which the bars replace. Use the UI-SPEC and `position: sticky; bottom: 0` plus `pb-safe`. |
| Collapsible ticket list toggle ("Show all N tickets") | No toggle analog read. The nearest idea is the sidebar toggle in `BattleScreen.tsx` L84-99 (button plus `useState`). |
| `useLeaveGame` end to end | No client UI uses `leave_lobby` yet. The pieces exist, but the sequence is new. |

## Metadata

**Analog search scope:** `client/src/components/game`, `client/src/pages`, `client/src/lib/stores`, `client/src/styles`.
**Files read:** BattleScreen (L1-120, L395-850), GameOverPhase, GamePage (L296-370), PlayerHUD, TimerDisplay.test (head), AbandonQuestModal (head), `useWebSocket.tsx` L495-525. Everything else came from grep.
**Not read, so verify when planning:** the router hook used in `GamePage`, the BattleScreen unmount-cleanup effect (L120-395), `SessionStatsCard` props, the `e2e/` helpers, and the `retro.css` `.battle-screen` rules.
**Pattern extraction date:** 2026-12-13
