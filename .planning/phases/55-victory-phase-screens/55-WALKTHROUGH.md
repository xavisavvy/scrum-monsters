# Phase 55 — UAT Walkthrough

**Reviewed:** Phase 55 end screens (ticket complete, victory, game over) and the 3 items in `55-HUMAN-UAT.md`
**Date:** 2026-12-14
**Server:** `dev-inmemory` (`.claude/launch.json`, http://localhost:5002, in-memory storage)
**Browser:** built-in browser pane (host). A second, separate browser is used for the non-host stop.

## Dev-data setup

- In-memory server only — nothing persists; restarting the server removes everything.
- Host "Preston", lobby "UAT 55" (code OBMA8I), on Developers, 22 tickets `UAT-1` … `UAT-22`, voting 5 on each.
- localStorage in the pane: saved player name and tutorial-seen flags (same as the e2e helper). Undo: clear site data for localhost:5002.

## Stops

| # | Screen | Route / how to reach | Feedback | Outcome |
|---|--------|----------------------|----------|---------|
| 1 | Ticket complete ("Objective Complete!"), host | `/game/OBMA8I` → vote 5 on UAT-1 → Advance Now (Host) | Found by Claude: the "Online" connection pill overlaps the Abandon Quest button at bottom right. User said proceed without comment | Fixed in f29542b: pill sits above the action bar (CSS var from the shell); re-checked, no overlap |
| 2 | Victory, 800×600, top | finish all 22 tickets (vote 5, Advance Now, Next Ticket) | Found by Claude: card text faintly shows through the 95%-opaque action bar | Fixed in f29542b: action bar fully opaque (#16213e); re-checked |
| 3 | Victory, all tickets expanded, scrolled to bottom | Show all 22 tickets → scroll to end | Found by Claude: after a page reload on victory the Battle Report card is gone (session summary is not re-sent on reconnect); fixed music controls float over the top ticket card while scrolling (review IN-07) | Fixed: f199ac1 re-sends stats:session_summary on full-state sync at victory/game_over (Battle Report survives reload, re-checked); f29542b makes music controls scroll away |
| 4 | Victory, phone landscape 844×390 | resize | User said proceed | Passed: content scrolls (868 in 391), bar pinned at y 329–391, pill clear, music controls clear of the card |
| 5 | Reduced motion | Playwright browser with reducedMotion: reduce, 3-ticket lobby RM5XDE | User said proceed | Passed: every end screen mounted at opacity 1, no running animations; list-expand timing not separable from normal mode by measurement |
| 6 | Game over ("Session ended") | 2 players (host + Playwright "Quinn QA"), 15-min timer, host votes, Quinn idles; boss chip damage downs both in ~5 min | Found by Claude (pre-existing, not Phase 55): Session Stats shows Deaths 0 after a total party kill and counts votes from the earlier game in the same lobby (24 votes); the floating Online pill covers the Revives value at 800×600 | Fixed 2026-12-14: e49f943 counts party-wipe deaths and resets session stats per game; 760220e seats the pill inside the action bar. Re-checked (lobby NSJI40: game 1 victory with 2 votes, game 2 wipe shows Votes Cast 1, Deaths 1 for both players, still 1 after reload; pill at y 556–581 inside the bar, clear of Back to Lobby) |
| 7 | Non-host Leave Game | Quinn QA (Playwright) on game over → Leave Game | | Passed: lands on /, reconnect token, snapshot and last-lobby keys cleared, no rejoin after 7s; host lobby shows 1 player |

## Notes

- 2026-12-14: the app stopped the dev server when the pane closed between stops 2 and 3; the in-memory game was replayed as lobby 6PWSQH (same 22 tickets). The remaining tickets were advanced with an in-page script clicking the same buttons, because the hidden pane was zoomed to 119% and cropped off the bottom of the page.
- 2026-12-14: after the fixes the dev server was restarted (server code is not hot-reloaded); the game was replayed as lobby 85PKHF.
