---
phase: 56-game-mode-flag-profile
reviewed: 2026-12-18T08:33:04Z
depth: standard
files_reviewed: 31
files_reviewed_list:
  - client/src/components/game/GameModeBadge.tsx
  - client/src/components/game/GameModeToggle.tsx
  - client/src/components/game/Lobby.tsx
  - client/src/components/game/LobbySettingsDialog.tsx
  - client/src/components/game/ScoreSubmission.tsx
  - client/src/components/game/endScreens/TicketCompleteScreen.tsx
  - client/src/components/game/simple/SimpleHostBar.tsx
  - client/src/components/game/simple/SimpleReport.tsx
  - client/src/components/game/simple/SimpleScreen.tsx
  - client/src/components/game/simple/SimpleTicketCard.tsx
  - client/src/components/game/simple/SimpleVoterList.tsx
  - client/src/lib/hooks/useLobbyTheme.ts
  - client/src/lib/socket/eventHandlers.ts
  - client/src/lib/utils/lobbySettingsStorage.ts
  - client/src/pages/GamePage.tsx
  - server/domains/ComboManager.ts
  - server/domains/EstimationManager.ts
  - server/domains/SessionManager.ts
  - server/domains/StatsTracker.ts
  - server/domains/index.ts
  - server/domains/modes/battleProfile.ts
  - server/domains/modes/index.ts
  - server/domains/modes/simpleProfile.ts
  - server/events/eventTypes.ts
  - server/gameState.ts
  - server/test/estimationHarness.ts
  - server/websocket.handlers.ts
  - server/websocket.ts
  - shared/gameEvents.ts
  - shared/gameMode.ts
  - shared/socket-schemas.ts
findings:
  critical: 0
  warning: 6
  info: 8
  total: 14
status: issues_found
---

# Phase 56: Code Review Report

**Reviewed:** 2026-12-18T08:33:04Z
**Depth:** standard
**Files Reviewed:** 31
**Status:** issues_found

## Narrative Findings (AI reviewer)

## Summary

The review covered the phase diff `68d4cffb..HEAD` for the 31 source files listed, checked against the locked decisions D-01 to D-25 in `56-CONTEXT.md`. `npx tsc --noEmit` is clean. The seven phase test files I ran (combat guard, simple flow, game-mode socket, game-mode reconnect, toggle, GamePage simple, StatsTracker) pass: 74/74.

**Server authority holds. I found no BLOCKER.** I traced the following paths without finding a leak:

- **`on()` combat guard (`server/websocket.ts:344`):** it runs after rate limiting and validation, so it covers every combat-only client event. Every handler is registered through `on()`; the only raw `socket.on` calls are `disconnect` and the non-combat `player_performance`. `socket.data.lobbyId` is set on create, join and reconnect, so the guard cannot be skipped.
- **Combat state in Simple:** nothing creates a CombatState in a Simple lobby. `initializeCombatForTicket` is reachable only through `battleProfile`. The reconnect and late-join paths never call into CombatManager. `CombatManager.handleVoteCast` and `handleSpectatorSwitchToVoter` no-op when no combat state exists.
- **Stale combat after a switch:** Battle → return_to_lobby → switch to Simple is wiped twice, once by `handleUpdateGameMode` and again by `simpleProfile.onRoundBegin`.
- **`updateGameMode` checks:** it requires `lobby_settings` and the lobby phase, and it is synchronous, so it cannot interleave with `start_battle`.
- **Rewards:** items (D-19), combos and the ultimate (D-20), and party-wipe `game_over` are all gated.
- **Battle regression:** `battleProfile` is a byte-for-byte move of the old inline seam. The `closeTicket` and auto-advance conditions only add a Simple disjunct.

The remaining issues are client robustness and quality problems. One data-quality issue is in the newly activated voting-speed stat.

## Warnings

### WR-01: GameModeBadge and GameModeToggle import each other

**File:** `client/src/components/game/GameModeBadge.tsx:3`, `client/src/components/game/GameModeToggle.tsx:8`
**Issue:** `GameModeBadge.tsx` imports `GameModeToggle` (used in `LobbyGameModeBar`), and `GameModeToggle.tsx` imports `GAME_MODE_LABELS` from `GameModeBadge.tsx`. It works today only because each module reads the other's binding inside a render function, never at module top level.

That breaks as soon as anyone adds a top-level use. For example, `const OPTIONS = GAME_MODES.map(m => GAME_MODE_LABELS[m])` in `GameModeToggle.tsx` would throw a TDZ `ReferenceError` whenever `GameModeToggle` is the first module loaded. `LobbySettingsDialog.tsx` does load it first: it imports `./GameModeToggle` before `./GameModeBadge`.

The cycle also defeats React Fast Refresh boundaries (Vite falls back to full reloads) and makes `vi.mock('./GameModeBadge')` in toggle tests partially initialise the module. `GameModeBadge.tsx` also mixes component and non-component exports (`GAME_MODE_LABELS`, `GAME_MODE_HINTS`, `getStartButtonLabel`), which trips `react-refresh/only-export-components`.
**Fix:** Move the copy and helpers into a leaf module that both files import, and keep `LobbyGameModeBar` in the badge file (or give it its own file):
```ts
// client/src/components/game/gameModeCopy.ts
import type { GameMode } from '@shared/gameMode';
export const GAME_MODE_LABELS: Record<GameMode, string> = { battle: '⚔️ Battle', simple: '🃏 Simple' };
export const GAME_MODE_HINTS: Record<GameMode, string> = { /* ... */ };
export function getStartButtonLabel(mode: GameMode, ticketCount: number): string { /* ... */ }
```
`GameModeToggle.tsx` then imports from `./gameModeCopy` and no longer imports `./GameModeBadge`.

### WR-02: The toggle can show "Couldn't change the game mode" for a switch that succeeded, and two instances can send conflicting requests

**File:** `client/src/components/game/GameModeToggle.tsx:68-78`, `client/src/components/game/GameModeBadge.tsx:54`, `client/src/components/game/LobbySettingsDialog.tsx:124`
**Issue:** There are three problems with the pending state:
1. The 3s timer clears `pending` and shows an error toast, but it does not cancel the request. If the server answers after 3s (slow link, or a socket.io send buffered across a brief reconnect), the user sees the error toast, then the "X switched to Simple mode" toast, and the badge flips. Because `pending` is already `null`, the confirm effect (lines 43-49) never runs `LobbySettingsStorage.updateGameMode`, so D-11's remembered preset silently misses a switch that did happen.
2. `pending` is per instance. While the settings dialog is open, both the dialog toggle and the header `LobbyGameModeBar` toggle are mounted. A pending request in one does not block the other, so a host can send `simple` from the dialog and `battle` from the header before either is confirmed.
3. Rejections without a `game_mode_*` code (the `on()` wrapper's `rate_limited` / `invalid_payload` errors are plain strings) do not clear `pending`. The user then gets the generic rate-limit toast and, 3s later, a second "Couldn't change" toast.
**Fix:**
- Keep the pending mode in the store (e.g. `useGameState.pendingGameMode`) so every instance shares and respects it.
- On timeout, clear only the busy state and skip the error toast if the confirmed mode later matches.
- Save the preset from the `session:settings_updated` handler whenever `data.changedByName` is the current player's name, or compare against a module-level "last requested mode", instead of relying on the component's `pending`.

### WR-03: Lifetime `averageVotingSpeedMs` is overwritten with the last session's average

**File:** `server/domains/StatsTracker.ts:286-293`
**Issue:** `handlePhaseChange` calls `storage.updateUserStats(userId, { averageVotingSpeedMs: summary.averageVotingSpeedMs })`. `updateUserStats` is a plain `SET` (`server/storage.ts:400-405`; MemStorage spreads). The `user_stats.avg_voting_speed_ms` column is a lifetime/account stat (D-22), but after this phase it holds only the most recent session's average.

For example, a player averages 4s over 50 sessions, then plays one 1-ticket game with a 30s vote. Their lifetime average now reads 30s. Before this phase the field was always 0, so this is the first time a wrong non-zero value is persisted. (`consensusRate` has the same overwrite and predates the phase.)
**Fix:** Persist a weighted running average. Either store `voting_speed_total_ms` / `voting_speed_samples` and derive the average, or read the current row and blend:
```ts
const prev = await this.storage.getUserStats(userId);
const prevN = prev?.totalVotes ?? 0;              // or a dedicated sample counter
const n = summary.totalVotes;
const blended = prevN > 0 && prev?.averageVotingSpeedMs
  ? Math.round((prev.averageVotingSpeedMs * prevN + summary.averageVotingSpeedMs * n) / (prevN + n))
  : summary.averageVotingSpeedMs;
```
Use `incrementUserStat` for the sample/total columns so concurrent sessions don't race.

### WR-04: Simple discussion shows two host buttons for the same action, and the bar mislabels it "Finalize Estimate"

**File:** `client/src/components/game/simple/SimpleHostBar.tsx:173,205-218`, `client/src/components/game/simple/SimpleScreen.tsx:124`
**Issue:** In the `discussion` phase `SimpleScreen` mounts `<Discussion />`. That component already renders "Advance Now (Host)", which emits `advancePhaseNow` (`Discussion.tsx:133-147`), and the `TeamFinalizePanel`, which emits `finalize_estimate`. `SimpleHostBar` adds a third control, "Finalize Estimate", which emits the same `advancePhaseNow` with the same `allAgreed` gate.

So the host sees two buttons that do the same thing, under different names. "Finalize Estimate" is also the name of the per-team finalize flow it does *not* trigger: when teams disagree, it is simply disabled while the real finalize panel sits above it. `Discussion` also renders its own "Current Objective" card under `SimpleTicketCard`, so the ticket appears twice.
**Fix:** Drop `showFinalize` from `SimpleHostBar`, keeping Force Reveal and End Session there. Or give `Discussion` a `variant="simple"` that hides its ticket card and Advance button, and label the bar's button "Advance Now" to match.

### WR-05: Unvalidated cookie preset can make lobby creation fail

**File:** `client/src/lib/utils/lobbySettingsStorage.ts:51,203`
**Issue:** On the cookie fallback path (no `localStorage`), `loadSettings` returns `loadFromCookies()` directly and never passes it through `validateSettings`. `cookies.mode` is cast with `as GameMode`. Any value outside `battle|simple` (a stale or hand-edited cookie, or a future mode name after a rollback) is sent in `initialSettings.gameMode`. The server's `CreateLobbyPayloadSchema` (`GameModeSchema.optional()`) then rejects the whole payload with "Invalid create_lobby payload". From then on, every lobby creation from that browser fails until cookies are cleared. The other cookie categories have the same gap, but this phase adds a new instance of it.
**Fix:**
```ts
} else {
  return this.validateSettings(this.loadFromCookies());
}
```

### WR-06: The interim Simple screen still uses Battle and quest copy

**File:** `client/src/components/game/Lobby.tsx:982,1129,1229,1299,1324`, `client/src/components/game/simple/SimpleHostBar.tsx:232-239`
**Issue:**
- D-25 changed only the start button. In a Simple lobby, players still see "Battle Teams", "Battle Objectives", "Add tickets to begin the battle" and "Waiting for host to start the battle...".
- The Simple host bar's "End Session" opens `AbandonQuestModal`, whose copy is quest-themed.
- `TicketCompleteScreen` gets `abandonLabel="End Session"`, but its confirm modal is unchanged.

This contradicts the badge hint "No boss: just estimate together" and makes Simple look half-finished in production, which D-01 and D-08 want to avoid.
**Fix:** Route these strings through a `getGameMode(currentLobby)` copy table, as `getStartButtonLabel` does, and give `AbandonQuestModal` title/body/confirm props for Simple ("End this session? Progress on remaining tickets is discarded.").

## Info

### IN-01: The Simple `game_over` branch is unreachable, and its copy is wrong

**File:** `client/src/pages/GamePage.tsx:476-484`
**Issue:** The only server transition to `game_over` is `endBattleIfPartyDown`, which now returns early for Simple (`server/gameState.ts:109`), and the mode cannot change outside the lobby. The headline "The host ended the session" also misdescribes the flow: End Session (`abandon_quest`) returns to `lobby`, not `game_over`.
**Fix:** Delete the branch, or keep it as a commented defensive fallback with neutral copy ("Session ended").

### IN-02: The non-host branch in the Game Mode section is dead code

**File:** `client/src/components/game/LobbySettingsDialog.tsx:96-97,123-130`
**Issue:** `if (!canEdit) return null;` runs before the JSX, so `canEdit ? <GameModeToggle/> : <GameModeBadge showHint={false}/>` can never take the badge branch. D-18's "read-only for non-hosts" section is never rendered.
**Fix:** Render `<GameModeToggle />` unconditionally (it already returns null for non-editors), or remove the ternary.

### IN-03: `GAME_MODE_ORDER` is unused

**File:** `client/src/components/game/GameModeBadge.tsx:17`
**Issue:** It is exported, but nothing imports it, not even tests. Every loop uses `GAME_MODES` directly.
**Fix:** Remove it.

### IN-04: Voting-speed samples include time before a late joiner could vote

**File:** `server/domains/EstimationManager.ts:780`, `server/domains/StatsTracker.ts:109-127`
**Issue:** `votingStartedAt` is the round start. A player who joins or reconnects mid-round and then votes gets a sample that includes the time they weren't present, which skews their D-24 average upward.
**Fix:** Optionally record a per-player "eligible since" timestamp (join or reconnect time within the round) and use `max(votingStartedAt, eligibleSince)`.

### IN-05: SimpleReport labels missing speed data as "No votes cast"

**File:** `client/src/components/game/simple/SimpleReport.tsx:16,34`
**Issue:** `hasSpeed` also requires `speedMs > 0`. A player with `totalVotes > 0` but no timed sample (for example, a vote with no `votingStartedAt`, or a 0ms sample) shows `--` with `aria-label="No votes cast"` while the Votes tile beside it shows a non-zero count.
**Fix:** Use a label tied to the actual condition, e.g. `aria-label="No voting speed recorded"`.

### IN-06: A missing lobby is reported as an internal error

**File:** `server/websocket.handlers.ts:681-702`
**Issue:** `SessionManager.updateGameMode` throws `PlayerNotFoundError` when the player has no lobby, for example after a lobby is reaped. That falls into the generic branch: it is logged at `error` level with `reason: 'internal'`, inflating the internal-error metric for an ordinary race.
**Fix:** Map `PlayerNotFoundError` to `reason: 'not_in_lobby'` with a `debug` log.

### IN-07: Mode checks are spread outside the profile seam

**File:** `server/domains/EstimationManager.ts:265,472`, `server/gameState.ts:109`
**Issue:** Pitfall 1 in the research asks for one seam. The phase instead adds three inline `isSimpleMode(lobby)` checks next to `GameModeProfile`. Here, "boss or Simple" really means "this mode doesn't need a boss to close a ticket". A third mode would need every one of these sites updated by hand, with no tsc help.
**Fix:** Add a profile flag such as `requiresBoss: boolean` (or `usesCombat`) and inject a `requiresBoss(lobby)` dep into EstimationManager and gameState instead of importing `isSimpleMode`.

### IN-08: The keyboard arrows in the toggle move focus without selecting

**File:** `client/src/components/game/GameModeToggle.tsx:80-88`
**Issue:** The toggle is a `role="radiogroup"`, and WAI-ARIA radio groups select on arrow keys. Here the arrows only move focus, and `tabIndex` follows the *selected* segment. A keyboard user who arrows to "Simple" and tabs away lands back on "Battle" next time, without having switched.
**Fix:** Either call `request(GAME_MODES[next])` on arrow keys, or switch to `role="group"` with `aria-pressed` buttons, where moving focus without selecting is the expected behaviour.

---

_Reviewed: 2026-12-18T08:33:04Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
