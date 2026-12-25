---
phase: 59-new-bosses
plan: 15
subsystem: ui
tags: [ui, intro, accessibility, timer]

requires:
  - phase: 59-new-bosses (plan 14)
    provides: lobby.bossIntro and the server-side hold
  - phase: 59-new-bosses (plan 04)
    provides: victory lines in battleSlots.tsx
  - phase: 59-new-bosses (plan 07)
    provides: BossStatusRow in the boss card
provides:
  - "BossIntroCard: name, art and approved text for BOSS_INTRO_MS, mounted in GamePage"
  - "useBossIntro: the open card and the boss ids already closed on this page load"
  - "Capped voting timer, delayed rotate prompt, sr-only intro text in the boss card, art preload on Objective Complete (see Known Issue)"
affects: [59-16 browser checks, phase 59 verification]

tech-stack:
  added: []
  patterns:
    - "A dismissal that must not leak input takes the whole press in window capture and closes on release"

key-files:
  created:
    - client/src/lib/stores/useBossIntro.ts
    - client/src/components/game/BossIntroCard.tsx
    - client/src/components/game/BossIntroCard.test.tsx
  modified:
    - client/src/pages/GamePage.tsx
    - client/src/components/game/RotateDeviceOverlay.tsx
    - client/src/components/game/TimerDisplay.tsx
    - client/src/components/game/TimerDisplay.test.tsx
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/BossDisplay.test.tsx
    - client/src/components/game/endScreens/battleSlots.tsx
    - client/src/components/game/endScreens/battleSlots.test.tsx

key-decisions:
  - "The card closes on release (keyup or click), not on press, so no half of the press reaches the game"
  - "A player still choosing an avatar when bossIntro arrives gets no card, then or later (UI-SPEC: joining mid-round shows none)"
  - "Only Escape, Enter and Space are taken from the keyboard; Tab and other keys behave as in any dialog"

requirements-completed: [BOSS-10]

duration: about 10 min
completed: 2026-12-25
---

# Phase 59 Plan 15: Boss Intro Card Summary

**A new boss now gets a short card with its name, art and approved text, closable by any tap or Escape, Enter or Space without the press reaching the game. Nothing was checked in a browser, and the art preload does not work in live play (below).**

## Task Commits

1. **Task 1: The card** - `2196643b` (feat)
2. **Task 2: Timer, rotate prompt, preload and screen readers** - `55e18676` (feat)

## Known Issue: the preload fetches the wrong boss in live play

The plan assumes that on the Objective Complete screen `lobby.boss` is the next boss. That is true on the server, but the client is not sent it there:

- `battleProfile.onTicketClosed` replaces `lobby.boss` on the server.
- The only event after it is `session:phase_changed`, which carries `completedTickets` and no boss, and the client's handler keeps its old `lobby.boss`.
- The next boss reaches the client with `session:game_reset`, after the host presses Next Ticket, which is when the card opens.

So in live play the effect re-fetches the beaten boss's art. It preloads the next boss only for a client that reloads or rejoins on that screen. This comes from reading the code; it was not run. The unit test passes because it sets `lobby.boss` directly. The code is as the plan asked. The cost is that a first-time card may open with an empty art box while a 1 to 3 MB file loads.

A fix needs the server to send the next boss (or its sprite) with the phase change, which touches `shared/gameEvents.ts`, the server and `eventHandlers.ts`, all outside this plan.

The 59-04 summary says `lobby.boss` "is already the next boss here". Reading `lastCompleted.bossSprite` is still right either way.

## Verification

| Check | Result |
|-------|--------|
| `BossIntroCard.test.tsx` and `GamePage.simple.test.tsx` after Task 1 | 52 passed |
| Task 2 tests before the implementation | 5 failed, 230 passed |
| Task 2 verify command after it | 13 files, 235 passed |
| `npm test` (pre-commit hook on `55e18676`) | 234 files, 3966 passed, 3 skipped |
| `npm run check` | exit 0 |
| `npm run lint` | 0 errors, 70 warnings (same count as earlier plans) |
| `npm run lint:names` | passed |
| `emit` in `BossIntroCard.tsx` | none |

Existing tests are unedited apart from added cases and imports. No `GamePage` test mock needed changing.

## Deviations from Plan

None in the code. The success criterion "D-15 works end to end with a forced boss in local development" was not checked: no server or browser was started (left to 59-16).

## TDD Gate Compliance

There are no separate `test(...)` commits, because the pre-commit hook runs the full suite. Task 1's component and tests were written together, so its tests were never run failing. Task 2's tests were run failing first.

## Threat mitigations

- T-59-33: `bossTypeFromSprite` picks the text and art; an unknown sprite opens no card (tested with `constructor`).
- T-59-34: the card closes after `BOSS_INTRO_MS` and on leaving the battle phase, and can be closed after 400 ms.

## To check in a browser (59-16)

- Card layout at 375x667, 768x1024, 1280x720, 667x375 and 844x390: no scrolling, art left and text right at 500px high or less.
- The empty art box (both new bosses have no images yet): no broken-image icon, no jump.
- Real touch and mouse dismissal: nothing shoots, casts, votes or jumps, including a held Enter or double click on Next Ticket.
- Keyboard focus lands on the X and stays in the card while the battle screen mounts behind it.
- Timer reads the full time through the hold, then counts down.
- Portrait phone: the rotate prompt appears only after the card.
- Reduced animations: the card appears and disappears at once.

## Known Stubs

None in code. The Heisenbug and Meeting Lich images are not made yet.

## Self-Check: PASSED

The three created files exist, and `2196643b` and `55e18676` are in the branch history.
