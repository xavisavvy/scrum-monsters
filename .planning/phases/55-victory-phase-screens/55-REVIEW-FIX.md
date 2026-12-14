---
phase: 55-victory-phase-screens
fixed_at: 2026-12-13T19:35:00-07:00
review_path: .planning/phases/55-victory-phase-screens/55-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 55: Code Review Fix Report

**Fixed at:** 2026-12-13T19:35:00-07:00
**Source review:** .planning/phases/55-victory-phase-screens/55-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 6 (WR-01..WR-06; Info items excluded)
- Fixed: 6
- Skipped: 0

Each fix landed as its own commit with a Vitest (or Playwright) test that pins the behaviour. Where I could, I checked the new test fails against the old code: WR-01, WR-02, WR-04 and WR-05.

## Fixed Issues

### WR-01: Leave flow can still trigger GamePage's auto-join (phantom rejoin)

**Files modified:** `client/src/lib/stores/useGameState.tsx`, `client/src/components/game/endScreens/useLeaveGame.ts`, `client/src/pages/GamePage.tsx`, `client/src/pages/GamePage.leave.test.tsx` (new), `client/src/components/game/endScreens/useLeaveGame.test.tsx`
**Commit:** d06a706
**Status:** fixed: requires human verification (logic/race fix)
**Applied fix:**
- **Flag:** added `isLeavingLobby` and `setLeavingLobby` to the game store, and `clearAll()` resets the flag. `leave()` sets the flag first, then does the emit, clear and navigate.
- **Guard:** `GamePage`'s auto-join effect now returns early while the flag is set.
- **Store clear moved:** the clear now runs in `GamePage`'s own unmount effect, and only when leaving. It no longer runs in the end-screen host's unmount, so the order of unmounts no longer matters.
- **Reconnect unchanged:** the existing reconnect auto-join is untouched.

New test (`GamePage.leave.test.tsx`):
- **Setup:** a data router (`createMemoryRouter`) whose `/` loader never resolves, which holds the navigation in `loading`.
- **Steps:** click Leave, change the phase to `lobby` (the end screen unmounts while GamePage stays), then empty the store.
- **Asserts:** no `join_lobby` and no reconnect. Once the loader resolves, the store is cleared and the flag is reset.
- **Controls:** the auto-join still fires when the player is not leaving, and an unmount without leaving leaves the store alone.
- **Old code:** the test fails against it.

### WR-02: End-screen and battle ErrorBoundaries never reset

**Files modified:** `client/src/pages/GamePage.tsx`, `client/src/pages/GamePage.routing.test.tsx`
**Commit:** f1202a2
**Applied fix:** `renderEndScreen(node, resetKey)` now passes `resetKey={phase}`, and the battle branch's boundary does too. Tests cover two cases:
- a `BattleScreen` crash during `discussion` no longer hides the victory screen;
- a `TicketCompleteScreen` crash no longer carries into `game_over`.

Both tests fail without the `resetKey`.

### WR-03: Jira URL safety check covers only the new screens; server accepts any string

**Files modified:** `shared/jiraUrl.ts` (new), `shared/socket-schemas.ts`, `shared/socket-schemas.test.ts`, `client/src/components/game/endScreens/TicketResultRow.tsx`, `client/src/components/game/Discussion.tsx`, `client/src/components/game/Lobby.tsx`, `client/src/components/game/ScoreSubmission.tsx`, `client/src/components/game/LobbySettingsDialog.tsx`, `client/src/components/game/LobbySettingsDialog.test.tsx`, `client/src/components/game/Discussion.test.tsx`, `client/src/components/game/jiraLinkGuard.test.ts` (new)
**Commit:** 27e239e
**Applied fix:**
- **Shared check:** `isSafeJiraBaseUrl` now lives in `shared/jiraUrl.ts`. It is a type guard that accepts only an absolute http(s) URL that `new URL()` can parse. `TicketResultRow` re-exports it, so existing imports keep working.
- **Server schema:** `JiraSettingsSchema.baseUrl` must now be `''` or a safe URL of at most 2048 characters. Anything else **drops to `undefined` via `.catch`** instead of rejecting the payload. This follows the timer-settings fallback. Rejecting would have made `create_lobby` fail for any host who has an old non-http value saved in localStorage. Both `update_jira_settings` and `create_lobby` use this schema.
- **Legacy hrefs:** `Discussion`, `Lobby` and `ScoreSubmission` now gate their links on `isSafeJiraBaseUrl(currentLobby.jiraSettings?.baseUrl)`.
- **Settings dialog (needed side change):** the Jira input sent every keystroke to the server, and its value was the server's echo. With the server now dropping partial values like `h` or `https:/`, the field would have blanked as the host typed.
  - The field (`JiraBaseUrlField`) now keeps a local draft and only sends a value once it is empty or valid.
  - While the draft is invalid, it shows the hint "Enter a full URL starting with http:// or https://".
  - It also adds the missing `id` that its `<label htmlFor>` refers to.

### WR-04: "Next Ticket" has no in-flight guard

**Files modified:** `client/src/components/game/endScreens/TicketCompleteScreen.tsx`, `client/src/components/game/endScreens/TicketCompleteScreen.test.tsx`
**Commit:** 54fa090
**Applied fix:** Next Ticket now goes through `proceed()`:
- a ref guard blocks clicks in the same tick, and the button gets `disabled`;
- if the phase hasn't changed after `NEXT_TICKET_RETRY_MS` (4 s, so the server rejected the advance), the button re-enables so the host can retry;
- the timer is cleared on unmount.

Tests: a double click emits once and disables the button, and the button re-enables after the retry window. Both fail against the old code.
"Back to Lobby" has the same pattern, but its server rejection is silent, so I left it alone.

### WR-05: E2E scroll test does not exercise the D-11 scenario (20+ tickets)

**Files modified:** `e2e/endScreens.spec.ts`
**Commit:** c55a9c5
**Applied fix:** the two one-ticket viewport tests are now one test that plays a real 20-ticket game through the UI, with no test-only store hook. It expands "Show all 20 tickets", then checks each viewport (800x600, then 844x390):
- the scroll container overflows by more than two screen heights;
- at the top, the last ticket row starts below the fold;
- the action bar and Back to Lobby stay in the viewport at the top, middle and bottom of the scroll;
- at the bottom, the bar does not cover the last ticket;
- there is no horizontal overflow and no `battle-mode-no-scroll` class.

To prove the test is no longer vacuous, I temporarily removed `sticky` from the nav in `EndScreenShell`: the test then failed at 800x600 (bar off screen). I restored the class afterwards, and the restored file matches HEAD.
Run: `PORT=5000 npx playwright test e2e/endScreens.spec.ts --project=chromium --workers=1` gave **3 passed** (about 55 s; the 20-ticket game takes about 30 s), twice. Port 5000 was free, and Playwright started and stopped its own dev server.

### WR-06: Leave while the socket is disconnected drops `leave_lobby` but wipes the reconnect token

**Files modified:** `client/src/components/game/endScreens/useLeaveGame.ts`, `client/src/components/game/endScreens/useLeaveGame.test.tsx`, `client/src/components/game/endScreens/GameOverScreen.test.tsx`, `client/src/components/game/endScreens/VictoryScreen.test.tsx` (mock gains `getState`)
**Commit:** 74e4b79
**Status:** fixed: requires human verification (behaviour choice)
**Option chosen: keep the reconnect session and let the server grace period handle it.**
- **If connected:** unchanged. Leave emits `leave_lobby` and clears the stored session.
- **If disconnected** (`useWebSocket.getState().socket?.connected` is false):
  - Leave does not emit and does **not** clear the stored token, snapshot or last lobby.
  - It still sets the leaving flag, clears the in-memory `lastLobbySnapshot` (so the next `connect` does not auto-reconnect) and navigates home.
  - The server removes the player when its 10-minute disconnect grace period ends, the same as for a closed tab.
  - Until then, the player can still rejoin from the menu, because the token is still valid.

Why not queue the leave until reconnect:
- **A buffered `leave_lobby` is useless:** it arrives on a new server socket, and `socket.data` there has no player bound.
- **Fixing that would take a buffered `reconnect_with_token` followed by `leave_lobby`.** That reconnect would set off the client's `lobby_sync` / `reconnect_response` / `system:full_state` handlers:
  - they re-save the session;
  - they set `currentPlayer` and refill the store with the old lobby;
  - they show a "Reconnected!" toast after the player has left.
- **Each of those would need suppressing**, and a stale `currentLobby` would make a later visit to the same lobby skip its join. That is too fragile for this fix.
- **Trade-off:** the ghost player can stay in the roster for up to the grace period when the leave happens offline.

Tests (socket disconnected): no `leave_lobby` emit; the token, snapshot and last lobby are kept; the player still navigates home; the leaving flag is set; the in-memory snapshot is cleared.

## Verification (after all fixes)

| Command | Result |
|---|---|
| `npm run check` | pass (exit 0, no tsc errors) |
| `npm test` | pass: 120 files, 1736 tests |
| `npm run lint:names` | pass (exit 0) |
| `npx eslint` on changed files | 0 errors. 17 warnings, all pre-existing unused-arg warnings in the framer-motion mocks of the end-screen tests |
| `PORT=5000 npx playwright test e2e/endScreens.spec.ts --project=chromium --workers=1` | 3 passed |

The pre-commit hook (gitleaks, app-name check, full `npm test`) ran and passed on every commit. No `--no-verify` was used and nothing was pushed. The user's uncommitted `.planning/config.json` and `scripts/runner/local-runner.sh` were never staged or touched.

---

_Fixed: 2026-12-13T19:35:00-07:00_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
