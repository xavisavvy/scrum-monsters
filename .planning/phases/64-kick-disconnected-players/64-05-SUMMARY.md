---
phase: 64-kick-disconnected-players
plan: 05
subsystem: e2e
tags: [e2e, walkthrough]
requires: ["64-02", "64-03", "64-04"]
provides:
  - e2e/remove-offline-player.spec.ts
  - 64-WALKTHROUGH.md with the user's answers
  - ListedName (long names on one line, full name on a tap)
  - ignoreTapsBriefly (double-tap guard for phone questions)
affects: []
tech-stack:
  added: []
  patterns:
    - a phone button that closes over another button calls ignoreTapsBriefly
key-files:
  created:
    - e2e/remove-offline-player.spec.ts
    - client/src/components/game/ListedName.tsx
    - client/src/lib/utils/ignoreTaps.ts
  modified:
    - client/src/components/game/PlayerActionsMenu.tsx
    - client/src/components/game/RemovedScreen.tsx
    - client/src/lib/stores/useWebSocket.tsx
    - server/domains/SessionManager.ts
key-decisions:
  - "lobby_joined ends a removal too, not only lobby_sync (changes plan 04)"
  - "On phones, taps are ignored for 500 ms after either button of a player question"
requirements-completed: [SC1, SC2, SC3, SC4]
completed: 2026-12-29
---

# Phase 64 Plan 05: Browser checks and walkthrough Summary

The feature works in real browsers on desktop and phone sizes, and the user accepted all seven screens.

## Found and fixed

By the browser checks:
- The removed screen flashed when joining again through a form.
- A long name pushed the vote and the menu out of a desktop discussion row, and squeezed the Co-host badge.
- The hidden "no vote" text made the screen scroll on a phone held sideways.

By the code review (64-REVIEW.md, all four findings fixed):
- A token that arrived after the grace period but before the sweep left a player nobody could remove.
- A removed player's second tab did not show the removed screen.
- Back to menu during "Rejoining..." left the player in the lobby.
- The question changed its text while it closed.

In the walkthrough, on the user's request:
- A double tap on a phone question also pressed the button under it (Reveal cards, End session).
- Long names stay on one line; a tap, click, long press or the keyboard shows all of it.

## Known limits

- Rejoin followed by Back to menu before the answer arrives: the next join starts with the default hero and team.
- Joining by name between the end of the grace period and the sweep gives the host "Name (2)" for up to 30 seconds.
- Two removed guests with the same name: one who joins by code without having seen the removed screen may get the other's hero and team, never a role or a vote.
- Reloading the page on the removed screen joins the game again without pressing Rejoin, with the same hero and team.
- A retry after a failed reconnect may stop early (`connect_error` while already reconnecting). Older than this phase, read in the code, not reproduced.
- Not tested: Firefox, Safari, real phones, signed-in accounts, a server restart between removal and rejoin.

## Not from this phase

On the desktop lobby, the player count and the waiting text overlap the hero names and the Ready Up button.
