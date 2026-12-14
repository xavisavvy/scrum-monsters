---
phase: 55-victory-phase-screens
reviewed: 2026-12-13T00:00:00Z
depth: standard
files_reviewed: 28
files_reviewed_list:
  - client/src/components/game/BattleScreen.tsx
  - client/src/components/game/PlayerHUD.tsx
  - client/src/components/game/PlayerHUD.test.tsx
  - client/src/components/game/endScreens/EndScreenShell.tsx
  - client/src/components/game/endScreens/EndScreenShell.test.tsx
  - client/src/components/game/endScreens/GameOverScreen.tsx
  - client/src/components/game/endScreens/GameOverScreen.test.tsx
  - client/src/components/game/endScreens/TicketCompleteScreen.tsx
  - client/src/components/game/endScreens/TicketCompleteScreen.test.tsx
  - client/src/components/game/endScreens/TicketResultRow.tsx
  - client/src/components/game/endScreens/TicketResultRow.test.tsx
  - client/src/components/game/endScreens/VictoryScreen.tsx
  - client/src/components/game/endScreens/VictoryScreen.test.tsx
  - client/src/components/game/endScreens/battleSlots.tsx
  - client/src/components/game/endScreens/battleSlots.test.tsx
  - client/src/components/game/endScreens/formatResults.ts
  - client/src/components/game/endScreens/formatResults.test.ts
  - client/src/components/game/endScreens/noEndScreensInBattle.test.ts
  - client/src/components/game/endScreens/useCopyFeedback.ts
  - client/src/components/game/endScreens/useCopyFeedback.test.tsx
  - client/src/components/game/endScreens/useLeaveGame.ts
  - client/src/components/game/endScreens/useLeaveGame.test.tsx
  - client/src/pages/GamePage.tsx
  - client/src/pages/GamePage.routing.test.tsx
  - e2e/battle.spec.ts
  - e2e/endScreens.spec.ts
  - e2e/helpers/solo-battle.ts
  - server/gameState.ts
findings:
  critical: 0
  warning: 6
  info: 8
  total: 14
status: issues_found
---

# Phase 55: Code Review Report

**Reviewed:** 2026-12-13
**Depth:** standard
**Files Reviewed:** 28
**Status:** issues_found

## Narrative Findings (AI reviewer)

## Summary

I reviewed the extraction of the three end screens out of `BattleScreen` into `client/src/components/game/endScreens/`, the routing change in `GamePage`, the trimmed `PlayerHUD`, and the new unit and e2e tests. For `BattleScreen.tsx`, `PlayerHUD.tsx`, `GamePage.tsx` and `server/gameState.ts`, I looked only at `git diff 6cb9646..HEAD`. I cross-checked the server side of each emitted event: `leave_lobby` in `server/websocket.ts:621`, `return_to_lobby`/`returnToLobby`, `handleProceedNextLevel`, `findNextLevelTicket`, and `EstimationManager.closeTicket`. I also checked the client helpers they rely on: `clearSession`, `useWebSocket.emit`/`reconnectToLobby`, `ErrorBoundary`, and the `createBrowserRouter` setup in `client/src/routes.tsx`.

The core logic holds up on the areas I was asked to check:
- **Up next:** the derivation in `TicketCompleteScreen` matches the server's `findNextLevelTicket` exactly, and `completedTickets` arrive on the same `session:phase_changed` payload, so the value is not stale.
- **Copy text:** the format is byte-identical to the old `BattleScreen` code (D-08).
- **`useCopyFeedback`:** the timer and unmount cleanup are correct, including a StrictMode double-mount.
- **`EndScreenShell`:** the scroll root and sticky bar are structurally sound. `main` has a definite `100dvh` height, `motion.div` uses `min-h-full`, the sticky `nav` sits in normal flow so it never covers content, and `CinematicBackground` is `fixed`.

The main risks are edge cases rather than the normal path:
- **Leave race (WR-01):** `useLeaveGame`'s "clear the store on unmount" is tied to the screen's unmount, not the route's. A phase change that lands while the data-router navigation is still pending can trigger the auto-join path.
- **Sticky error boundary (WR-02):** the error boundaries have no reset key, so a crash late in battle hides the victory screen.
- **Unchecked Jira URLs (WR-03):** the new Jira URL guard exists only in the end screens. The same lobby setting is still rendered unchecked in three other components, and the server accepts any string.
- **Weak scroll test (WR-05):** the e2e scroll test never creates the 20+ ticket overflow that D-11 requires, so its sticky-bar assertions pass whether or not the page scrolls.

## Warnings

### WR-01: Leave flow can still trigger GamePage's auto-join (phantom rejoin) if the phase changes before navigation commits

**File:** `client/src/components/game/endScreens/useLeaveGame.ts:21-37` (interacts with `client/src/pages/GamePage.tsx:123-174`)
**Issue:** `clearAll()` runs in the cleanup of the hook's **host component** (`VictoryScreen` / `GameOverScreen`), not when `GamePage` or the route unmounts. The hook's doc comment assumes the two happen together. They don't have to:
- **Navigation is async in production.** The app uses `createBrowserRouter` (`client/src/routes.tsx:70`), and the `/` index route has a `loader` (`routes.tsx:78`). `navigate('/')` therefore goes through a `loading` state before it commits, and React Router renders the commit in a transition. Both leave a window in which `GamePage` is still mounted.
- **A phase change can land in that window.** Suppose the host's `return_to_lobby` is processed before this client's `leave_lobby`; the server only removes the socket from the room afterwards (`server/websocket.ts:631-634`). The leaver then receives `session:phase_changed` → `lobby`, and `VictoryScreen` unmounts while `GamePage` stays.
- **The cleanup then empties the store.** It sees `leavingRef.current === true` and calls `clearAll()`, so `currentLobby` becomes `null`.
- **The auto-join effect fires.** `GamePage`'s effect (`GamePage.tsx:127`) re-runs. The snapshot and token were just cleared, so it falls through to `emit('join_lobby', { playerName: savedName })` (`GamePage.tsx:159`).
- **Result: a phantom player.** The server re-adds the player as a new player, then the navigation commits. The phantom stays in the lobby on a live socket that never sends `leave_lobby` again.

The unit test (`useLeaveGame.test.tsx:36-45`) can't catch this. It uses a synchronous `MemoryRouter` with no loader and never unmounts the hook's host separately from the route.
**Fix:** Gate the auto-join on an explicit "leaving" flag instead of relying on unmount order. For example, keep the flag in the store and check it in GamePage:
```ts
// useGameState: isLeavingLobby: boolean (cleared by clearAll / on next GamePage mount)
// useLeaveGame.leave():
useGameState.setState({ isLeavingLobby: true });
emit('leave_lobby'); clearSession(); useWebSocket.setState({ lastLobbySnapshot: null });
navigate(LEAVE_GAME_DESTINATION, { replace: true });
// GamePage auto-join effect, first line after the socket guard:
if (useGameState.getState().isLeavingLobby) return;
```
Alternatively, move the `clearAll()` cleanup into `GamePage`'s own unmount effect, which is what the comment intends. Add a test that unmounts the `VictoryScreen` host (by changing the phase) while the route is still `/game/:id`.

### WR-02: End-screen and battle ErrorBoundaries never reset, so one crash hides every later screen

**File:** `client/src/pages/GamePage.tsx:47-64` and `:403-419`
**Issue:** `renderEndScreen` returns `<Suspense><ErrorBoundary>…</ErrorBoundary></Suspense>`, and so does the battle branch. Both sit at the same tree position with the same element types and no `key`, so React keeps the **same** `ErrorBoundary` instance across `discussion → next_level → victory` and `game_over`.

`ErrorBoundary` only resets when its `resetKey` prop changes (`client/src/components/ui/ErrorBoundary.tsx:68-77`), and no `resetKey` is passed. If `BattleScreen` throws on the last ticket's discussion, that client never sees the victory screen. It sees "Something went wrong showing this screen" until a reload. The reverse also happens: a crash on `TicketCompleteScreen` persists into `game_over`/`victory` (the `isBattleUnmounting` gap only resets the boundary when entering battle).
**Fix:**
```tsx
function renderEndScreen(node: ReactNode, resetKey: string) {
  return (
    <Suspense fallback={<GameLoadingFallback />}>
      <ErrorBoundary resetKey={resetKey} fallback={...}>{node}</ErrorBoundary>
    </Suspense>
  );
}
// renderEndScreen(<VictoryScreen .../>, phase)  — and pass resetKey={phase} on the battle boundary too
```

### WR-03: Jira URL safety check covers only the new screens; the same host-controlled base URL is still rendered unchecked elsewhere, and the server accepts any string

**File:** `client/src/components/game/endScreens/TicketResultRow.tsx:4-6` (unprotected siblings: `client/src/components/game/Discussion.tsx:115-117`, `Lobby.tsx:1260-1262`, `ScoreSubmission.tsx:68-70`; schema `shared/socket-schemas.ts:119`)
**Issue:** `isSafeJiraBaseUrl` correctly allows only `http(s)://` bases. But the same `jiraSettings.baseUrl` is interpolated straight into `href` in three other components, and `update_jira_settings` validates it only as `z.string().optional()`.

A host can set `javascript:…` or `data:…`, and every other player renders that link on the lobby, voting and discussion screens. React 19 neutralises `javascript:` hrefs, but the codebase should not rely on that. The guard now exists, so leaving it unused at the other sites makes the protection inconsistent.
**Fix:** Validate on the server, which is the root fix:
```ts
baseUrl: z.string().url().refine(u => /^https?:\/\//i.test(u)).optional(),
```
On the client, reuse `TicketTitleLink` (or `isSafeJiraBaseUrl`) in `Discussion`, `Lobby` and `ScoreSubmission`.

### WR-04: "Next Ticket" has no in-flight guard; a double click produces a host-facing error toast

**File:** `client/src/components/game/endScreens/TicketCompleteScreen.tsx:37`
**Issue:** `onClick={() => emit('proceed_next_level')}` can fire twice before the phase change re-renders the screen. The server takes the first emit (phase moves to `battle`) and answers the second with `game_error` "Can only proceed from next_level phase" (`server/websocket.handlers.ts:547-550`). `GamePage` shows that as an error toast (`GamePage.tsx:269`) on the host's fresh battle screen.

Mobile taps and impatient clicks on the new, prominent primary button make this likely. `useLeaveGame` already debounces with a ref; the host actions don't. "Back to Lobby" has the same pattern but fails silently on the server.
**Fix:**
```tsx
const [advancing, setAdvancing] = useState(false);
<RetroButton disabled={advancing} onClick={() => { if (advancing) return; setAdvancing(true); emit('proceed_next_level'); }}>
```
The screen is keyed by `completedTickets.length` and remounts per ticket, so the flag resets naturally. Clear it on `game_error` if you want the host to be able to retry.

### WR-05: E2E scroll test does not exercise the D-11 scenario (20+ tickets), so its sticky-bar assertions are vacuous at 800×600

**File:** `e2e/endScreens.spec.ts:62-115`
**Issue:** `reachVictory` is called with its default single ticket (`tickets = ["TEST-1"]`), and the test clicks "Show all 1 tickets".
- **800×600:** the test never asserts `scrollHeight > clientHeight`; that check runs only for the 390 px height (`:109-113`). The page may not overflow at all, so scrolling to the bottom and checking that the nav is visible proves nothing about the sticky behaviour.
- **What D-11 requires:** the screen must work at 800×600 and 844×390 "with 20 or more tickets", and that combination is not tested anywhere.
**Fix:** Drive more tickets, or seed `completedTickets` through a test hook. Then assert overflow at both viewports before checking the nav:
```ts
await reachVictory(page, `Scroll${vp.width}`, Array.from({ length: 20 }, (_, i) => `TEST-${i + 1}`));
...
await page.getByRole("button", { name: "Show all 20 tickets" }).click();
expect(await main.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
```
If 20 real vote rounds are too slow, add a dedicated fixture lobby. The current test should not stand as the D-11 acceptance check.

### WR-06: Leave while the socket is disconnected silently drops `leave_lobby` but still wipes the reconnect token

**File:** `client/src/components/game/endScreens/useLeaveGame.ts:33-36`
**Issue:** `useWebSocket.emit` is a silent no-op when the socket is not connected (`client/src/lib/stores/useWebSocket.tsx`, the `emit` else-branch). `leave()` still clears the session and navigates away.

The server never learns that the player left. It keeps the player in the roster as "disconnected" for the whole reconnect grace period, while the client has destroyed the token that could reconnect it. Other players see a ghost on the victory or game-over screen and in the next lobby until grace expiry. End screens are exactly where players background the tab, so a dropped connection here is likely.
**Fix:** Check `useWebSocket.getState().socket?.connected` first. If it is disconnected, either queue the leave until reconnect, or keep the token and send `leave_lobby` after the next `connect`. At minimum, use the `volatile`-free socket emit, which Socket.IO buffers while disconnected, instead of the wrapper that drops it:
```ts
const { socket } = useWebSocket.getState();
socket?.emit('leave_lobby'); // socket.io buffers until reconnect, unlike the wrapper
```
Note that buffering only helps if the socket reconnects with the same `socket.data`. Otherwise you need a token-authenticated leave.

## Info

### IN-01: Leave destination `/` differs from every other in-app exit (`/play`)

**File:** `client/src/components/game/endScreens/useLeaveGame.ts:8`
**Issue:** `GamePage` sends players to `/play` (the menu) on lobby-not-found and on reconnect failure (`GamePage.tsx:232, 278`). Leave Game sends them to `/`, the marketing landing route, and that index route also runs a redirect loader. It is not clear this is the intended "home page" for D-06/D-07.
**Fix:** Confirm with the decision owner. If the menu is meant, set `LEAVE_GAME_DESTINATION = '/play'`.

### IN-02: Jira link does not URL-encode the ticket title

**File:** `client/src/components/game/endScreens/TicketResultRow.tsx:22`
**Issue:** `` href={`${jiraBaseUrl}${title}`} `` breaks for titles containing `#`, `?`, `&`, `/` or spaces: you get a wrong issue, a fragment, or a query. This behaviour predates the phase, but the link is now centralised in one place, which makes it cheap to fix.
**Fix:** `` href={`${jiraBaseUrl}${encodeURIComponent(title)}`} ``. Do this together with the Discussion, Lobby and ScoreSubmission call sites (see WR-03).

### IN-03: Inconsistent null-guarding of `currentLobby.tickets`

**File:** `client/src/components/game/endScreens/TicketCompleteScreen.tsx:29` vs `:87`; `GameOverScreen.tsx:24,50`; `VictoryScreen.tsx:78`
**Issue:** `upNext` guards with `(currentLobby.tickets ?? [])`, but the same screen reads `currentLobby.tickets.length` unguarded two lines later, as do the other two screens. Either the guard is dead code or the other reads can throw, and an end-screen throw lands in the sticky boundary from WR-02.
**Fix:** Pick one: trust the `Lobby` type and drop the `?? []`, or guard every read.

### IN-04: "Show all 1 tickets" pluralization

**File:** `client/src/components/game/endScreens/VictoryScreen.tsx:113`
**Issue:** With one completed ticket, the toggle reads "Show all 1 tickets", and the e2e test locks that wording in (`e2e/endScreens.spec.ts:95`).
**Fix:** `` `Show ${n === 1 ? 'the 1 ticket' : `all ${n} tickets`}` `` and update the selector.

### IN-05: Victory empty state tells non-hosts to "Head back to the lobby", which they cannot do

**File:** `client/src/components/game/endScreens/VictoryScreen.tsx:100-102`
**Issue:** Non-hosts only get **Leave Game** (D-06), but the copy tells everyone to head back to the lobby.
**Fix:** Make the copy host-aware, or neutral ("The session ended before any ticket was estimated.").

### IN-06: A11y nits in the shell and toggle

**File:** `client/src/components/game/endScreens/EndScreenShell.tsx:44`, `VictoryScreen.tsx:110`, `TicketCompleteScreen.tsx:46` vs `VictoryScreen.tsx:51`
**Issue:**
- `aria-live="polite"` on the sr-only `<h1>` does nothing: each screen mounts a fresh `EndScreenShell`, and screen readers don't announce a live region's initial content.
- `aria-controls={listId}` points at an id that doesn't exist while the list is collapsed.
- The "Copied" live region sits inside the button on one screen and wraps the button on the other.
**Fix:** Drop `aria-live` from the h1, or move focus to it on mount. Keep the list container mounted, using `hidden` or a height of 0, so `aria-controls` always resolves. Use one live-region pattern on both screens.

### IN-07: MusicControls can overlap the top-right of the first card at heights of 500 px and up on narrow widths

**File:** `client/src/components/game/endScreens/EndScreenShell.tsx:52, 71-79`
**Issue:** The `pt-16` clearance applies only under `max-height: 499px`. At 800×600 the `max-w-4xl` content spans almost the full width with 24 px padding, while `MusicControls` is fixed at top 16 px / right 16 px. That puts it over the first `RetroCard`'s title bar.
**Fix:** Apply the top clearance on narrow widths too (for example `sm:pt-16` below `lg`), or reserve space with `padding-right` on the first card.

### IN-08: Test hygiene and removed visual coverage

**File:** `client/src/components/game/endScreens/TicketCompleteScreen.test.tsx:145,155`; `e2e/visual/victory.visual.spec.ts` (deleted)
**Issue:**
- **Clipboard stub leaks:** `TicketCompleteScreen.test.tsx` redefines `navigator.clipboard` and never restores it, unlike `useCopyFeedback.test.tsx:5-20`, so later tests in that file inherit the rejecting stub.
- **Visual spec deleted:** the visual spec was removed rather than updated, although the context says "update or un-skip". Nothing now guards the "Battle mode looks unchanged" requirement visually.
**Fix:** Restore the original descriptor in `afterEach`. Re-add a victory visual snapshot against the new layout.

---

_Reviewed: 2026-12-13_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
