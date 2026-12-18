---
phase: 56-game-mode-flag-profile
verified: 2026-12-18T09:00:00Z
status: passed
human_verified: 2026-12-18 (56-HUMAN-UAT.md 4/4 pass; walkthrough record 56-WALKTHROUGH.md; fixes 5c5ed2ad, 928820c3, 98f9971a, 2b4f3846)
score: 4/4 roadmap truths verified (automated); visual checks deferred to human
overrides_applied: 0
gaps: []
human_verification:
  - test: "Create a lobby as host, switch Battle/Simple from the header toggle and from the Lobby Settings dialog, with a second browser joined"
    expected: "Badge and hint update for everyone, toast appears for all players ('Host switched to Simple mode'), Ready flags clear, start button reads 'Start Estimating! (N tickets)' in Simple"
    why_human: "Toast appearance, layout and badge placement are visual"
  - test: "Start a Simple game, vote through 3+ tickets on desktop and at phone width (portrait and landscape)"
    expected: "No boss, no combat HUD, no D-pad; deck and voter list usable with 44px targets; tavern music continues (not battle music); victory screen shows estimation stats only"
    why_human: "Layout, audio and phone usability cannot be checked by grep"
  - test: "Reload / reconnect a player mid-lobby in Simple mode, and a player during a Simple round"
    expected: "Badge and screen show Simple after reconnect"
    why_human: "Server-side reconnect hydrate is covered by tests; real-browser confirmation is still worth doing"
  - test: "Simple discussion phase as host"
    expected: "Review WR-04: duplicate 'Advance Now' / 'Finalize Estimate' host buttons and duplicate ticket card look acceptable"
    why_human: "UX judgement"
---

# Phase 56: Game Mode Flag & Profile Verification Report

**Phase Goal:** The host can choose Battle or Simple before the game starts, and a Simple lobby never runs combat.
**Status:** human_needed (all automated checks pass; no gaps)
**Re-verification:** No, initial verification

## Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Host (or co-host) can switch mode in lobby settings; every player sees it; locked once first ticket starts | VERIFIED | `SessionManager.updateGameMode` (L959-985) requires `canPerform('lobby_settings')` and `gamePhase === 'lobby'`, else throws `GAME_MODE_LOCKED` or host error. Wired via `update_game_mode` event (`shared/gameEvents.ts:387`, `websocket.ts:1237`, `handleUpdateGameMode`), broadcast on `session:settings_updated` with `gameMode`. Client has `GameModeBadge`, `GameModeToggle`, `LobbySettingsDialog` section. Tests: `websocket.gameMode.test.ts` pass. |
| 2 | Simple lobby shows no boss, no combat timers/events/combat-only XP | VERIFIED | `simpleProfile.onRoundBegin` cleans combat and clears the boss. `usesCombat`/`awardsTicketItems` false. `COMBAT_ONLY_EVENTS` guard in the `on()` wrapper (`websocket.ts:344`). `endBattleIfPartyDown` returns early (`gameState.ts:109`). ComboManager gated. `simpleModeFlow.test.ts` asserts no `combat:/combo:/boss_` wire events through 3 tickets plus 10 min of fake time, no CombatState, and no `boss_damage`/`revival` XP. |
| 3 | Vote, consensus, participation XP, class mastery XP and lifetime stats still count in Simple | VERIFIED | `simpleModeFlow.test.ts` "awards only vote and consensus XP" and "session summary counts votes and consensus ... persists totalVotes"; voting-speed (D-24) test. Combat-only XP sources cannot fire because combat events are blocked. |
| 4 | Reconnecting player sees the correct mode | VERIFIED | `Lobby.gameMode` is a required field on the wire `Lobby` type (`gameEvents.ts:105`), so every snapshot carries it; `websocket.gameModeReconnect.test.ts` passes. Client routing keys off `currentLobby.gameMode` (`GamePage.tsx:98`). |

**Score:** 4/4

## Requirements Coverage

| Requirement | Plans | Status | Evidence |
|---|---|---|---|
| SIMPLE-01 | 01, 04, 05, 08, 09, 10 | SATISFIED | Truth 1, 4 |
| SIMPLE-02 | 02, 03, 04, 06, 08, 09 | SATISFIED | Truth 2 |
| SIMPLE-08 | 03, 07, 08 | SATISFIED | Truth 3 |

All three phase IDs appear in plan frontmatter and match REQUIREMENTS.md. No orphaned requirements. Bookkeeping: REQUIREMENTS.md still shows SIMPLE-02 and SIMPLE-08 as `[ ]` / "Pending"; these should be ticked to Complete by the orchestrator.

## Locked Decisions D-01..D-25

Honored on inspection: D-01/D-05 (separate `simple/SimpleScreen`, GamePage branch, no Battle branches), D-14/D-15 (server lobby-phase check, typed rejection), D-16 (Ready cleared and reported), D-19 (items gated by `awardsTicketItems`), D-20 (combo gated), D-23 (uses `canPerform('lobby_settings')`, no new HOST_ONLY_ACTIONS entry), D-24 (voting speed tested), D-25 (start button label). D-11 preset storage is present. Partial deviations, none blocking: D-18 non-host read-only dialog section is dead code (IN-02, non-hosts cannot open the dialog); D-08/D-21 Simple copy still partly Battle-flavoured (WR-06).

## Behavioral Spot-Checks

| Check | Result |
|---|---|
| `npm run check` (tsc) | PASS, clean |
| `npx vitest run server/domains/modes server/test client/src/components/game` | PASS, 48 files, 414 tests |

## Anti-Patterns / Review Findings

56-REVIEW.md: 0 critical, 6 warnings, 8 info. None blocks the goal. Notable: WR-03 (lifetime `averageVotingSpeedMs` overwritten by the last session's value rather than blended; a data-quality issue in a stat newly made non-zero, does not affect the mode goal), WR-02 (toggle pending-state races), WR-04 (duplicate host buttons in Simple discussion), WR-05 (cookie preset not validated on fallback path), WR-06 (Battle/quest copy in Simple). Recommend scheduling these as follow-up work (WR-03 and WR-05 are the most worth fixing). No TBD/FIXME debt markers examined as blockers.

## Gaps Summary

No gaps against the phase goal or success criteria. Status is `human_needed` solely because visual, audio and phone-width checks (above) need a real browser.
