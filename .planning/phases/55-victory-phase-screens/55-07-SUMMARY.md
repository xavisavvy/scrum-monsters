---
phase: 55-victory-phase-screens
plan: 07
subsystem: client-ui
tags: [routing, refactor, cleanup]
requires: [55-03, 55-04, 55-05, 55-06]
provides: [end-screen routing, source guard]
affects: [55-08]
key-files:
  created:
    - client/src/pages/GamePage.routing.test.tsx
    - client/src/components/game/endScreens/noEndScreensInBattle.test.ts
    - client/src/components/game/PlayerHUD.test.tsx
  modified:
    - client/src/pages/GamePage.tsx
    - client/src/components/game/BattleScreen.tsx
    - client/src/components/game/PlayerHUD.tsx
    - server/gameState.ts
  deleted:
    - client/src/components/game/phases/GameOverPhase.tsx
    - client/src/components/game/phases/PhaseContainer.tsx
    - client/src/components/game/phases/index.ts
decisions:
  - "TicketCompleteScreen keyed by completedTickets length so copy feedback resets per ticket"
  - "BattleScreen keeps timeoutRefs/isMountedRef/unmount cleanup: emote timers still use them"
requirements-completed: [FLOW-08, FLOW-09]
duration: 20min
completed: 2026-12-13
---

# Phase 55 Plan 07: Route End Screens Summary

GamePage now renders TicketCompleteScreen, VictoryScreen and GameOverScreen as top-level lazy screens (own Suspense + ErrorBoundary, Battle slot nodes passed in); BattleScreen handles only battle/scoring/reveal/discussion, phases/ is deleted, and PlayerHUD shows Abandon Quest only to the host during battle phases.

## Tasks
1. Route end phases from GamePage, plus routing test (9 tests) - 5861f94
2. Remove inline end screens from BattleScreen, delete phases/, add source guard; server comment now says GameOverScreen - e41fa0e
3. Strip Return Home / Next Level from PlayerHUD, ABANDON_PHASES allowlist, HUD test (9 tests) - 1ec0f46

## Deviations from Plan
- [Rule 3] The routing test's useWebSocket mock supports selector calls (`useWebSocket(s => s.socket)`) because useItemSync/useComboSync use them.
- [Rule 1] Plan said to delete timeoutRefs/isMountedRef/cleanup effect if only used by copy code; they are still used by emote timers, so they were kept. Removed only copyFeedback, playSuccess effect, victoryImage, mySessionSummary and four unused imports (plus RetroButton).

## Verification
Guards (abilityBarMounted, tabKeyOwnership, eventHandlers, noEndScreensInBattle) pass; `npm run check` clean; `npm run lint` 0 errors; `lint:names` clean; pre-commit full test suite passed on each commit.

## Known Stubs
None.

## Self-Check: PASSED
