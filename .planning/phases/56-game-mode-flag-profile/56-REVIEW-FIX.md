---
phase: 56-game-mode-flag-profile
fixed_at: 2026-12-18T09:10:00Z
review_path: .planning/phases/56-game-mode-flag-profile/56-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 56: Code Review Fix Report

**Fixed at:** 2026-12-18
**Source review:** .planning/phases/56-game-mode-flag-profile/56-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 6 (WR-01 to WR-06)
- Fixed: 6 (WR-05 needed only a regression test; see below)
- Skipped: 0
- Also folded in: IN-05, and IN-03 (unused `GAME_MODE_ORDER`) as a side effect of WR-01

## Fixed Issues

### WR-01: GameModeBadge and GameModeToggle import each other

**Commit:** d283c51f
**Files modified:** `client/src/components/game/gameModeCopy.ts` (new), `gameModeCopy.test.ts` (new), `GameModeBadge.tsx`, `GameModeBadge.test.tsx`, `GameModeToggle.tsx`, `Lobby.tsx`, `LobbySettingsDialog.tsx`
**Applied fix:** Leaf module `gameModeCopy.ts` holds `GAME_MODE_LABELS`, `GAME_MODE_HINTS` and `getStartButtonLabel`. All importers updated. A test asserts the leaf imports nothing local and that the toggle no longer references the badge.

### WR-02: Toggle error toast for a switch that succeeded, conflicting requests

**Commit:** e46bb68d
**Files modified:** `client/src/lib/utils/gameModeRequest.ts` (new), `client/src/lib/stores/useGameState.tsx`, `GameModeToggle.tsx`, `GameModeToggle.test.tsx`, `client/src/lib/socket/eventHandlers.ts`, `eventHandlers.test.ts`, `client/src/pages/GamePage.tsx`
**Applied fix:**
- `pendingGameMode` now lives in the store, so both toggles share it and a second click is ignored.
- The timer and last-requested mode live in a module that outlives any toggle instance.
- The `session:settings_updated` handler saves the D-11 preset when the server confirms a mode this client requested (also after a timeout). It checks `changedByName` against the current player and dismisses the stale failure toast.
- GamePage's `game_error` handler clears pending for any error (rate_limited, invalid_payload, game_mode_*), so only one toast shows.
- Tests cover: shared pending across two toggles, late confirmation after timeout, a foreign confirmation ignored, and a generic error clearing pending with no second toast.

### WR-03: Lifetime `averageVotingSpeedMs` overwritten

**Commit:** 64eeae97
**Files modified:** `server/domains/StatsTracker.ts`, `server/domains/StatsTracker.test.ts`
**Status:** fixed, requires human verification (logic change)
**Applied fix:** No schema change. The stored average is blended with this session's average, weighted by the player's vote count from before the session against this session's timed sample count. The prior count is `stored totalVotes - session totalVotes`, because `totalVotes` is incremented per vote during the session and already includes it by phase change. If there is no previous average or the prior count is 0, the session value is used. The baseline is cached per session, so a second victory in the same session does not double-count. Tests: weighted blend (4000ms x 50 plus 30000ms x 1 gives 4510), no previous average, no previous votes, and no double-count.

Note: the weight counts all prior votes, including untimed ones, so it is an approximation of "prior samples". There is no sample counter column and the request ruled out schema changes.

### WR-04: Duplicate host buttons in Simple discussion

**Commit:** 6efc2eee
**Files modified:** `client/src/components/game/Discussion.tsx`, `Discussion.test.tsx`, `simple/SimpleHostBar.tsx`, `simple/SimpleScreen.tsx`, `simple/SimpleScreen.test.tsx`, `simple/simpleParts.test.tsx`
**Applied fix:** Removed "Finalize Estimate" from SimpleHostBar (Force Reveal and End Session stay). `Discussion` gains an opt-in `hideObjectiveCard` prop, passed only by SimpleScreen. Battle rendering is unchanged, and a test checks both default and hidden cases.

### WR-05: Unvalidated cookie preset

**Commit:** 8b8292ea (test only)
**Files modified:** `client/src/lib/utils/lobbySettingsStorage.test.ts`
**Applied fix:** No source change was needed. In the current code `loadFromCookies()` already ends with `return this.validateSettings(settings)` (line 208), so a bad `sm-lobby-mode` cookie already falls back to `battle`. The review's claim that the cookie path skips validation does not hold on this tree. Added regression tests for bad mode cookies (`chess`, `Simple`, empty) and for a valid mode with a malformed timer cookie.

### WR-06: Simple screen still uses Battle and quest copy

**Commit:** ac163523
**Files modified:** `gameModeCopy.ts`, `gameModeCopy.test.ts`, `AbandonQuestModal.tsx`, `AbandonQuestModal.test.tsx` (new), `Lobby.tsx`, `simple/SimpleHostBar.tsx`, `simple/simpleParts.test.tsx`, `endScreens/TicketCompleteScreen.tsx`, `endScreens/TicketCompleteScreen.test.tsx`, `simple/SimpleReport.tsx`, `simple/SimpleReport.test.tsx`
**Applied fix:**
- `LOBBY_COPY` per-mode table with the Battle wording unchanged. Simple uses "Teams", "Tickets", "Add tickets to start estimating" and "Waiting for host to start estimating...".
- `AbandonQuestModal` takes optional `title`, `body` and `confirmLabel`, defaulting to the quest copy.
- SimpleHostBar, and TicketCompleteScreen when `abandonLabel` is set, pass the `END_SESSION_MODAL` copy ("End this session?", "Progress on the remaining tickets is discarded.", "End Session").
- Folded in IN-05: SimpleReport's dash now reads "No voting speed recorded".

Deviation: the Lobby loading skeleton still says "Battle Teams", because no lobby (and so no mode) is known there. The non-host "Waiting for host to add tickets..." is mode-neutral and unchanged. There is no Lobby render test harness, so the Lobby wiring is covered by a copy-table test plus a source check rather than a render test.

## Verification

- `npm test` (the husky hook ran the full suite on each commit): last run 188 files, 2493 tests, all passed.
- `npm run check`: clean.
- `npm run lint`: 0 errors, 49 warnings (pre-existing).
- `npm run lint:names`: clean.
- `canvasIndependence`, `noEndScreensInBattle` and `battleRenderScope` tests passed in the full runs.
- Visual baselines: no Lobby or Battle baseline should change, since all Battle strings are byte-identical. There are no Simple-mode e2e or visual specs.

---

_Fixed: 2026-12-18_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
