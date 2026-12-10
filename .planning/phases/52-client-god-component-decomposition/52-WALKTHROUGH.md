# Phase 52 walkthrough (UAT tests 11 and 12, visual)

- **Reviewed:** the rest of the v6.0 UAT in [52-UAT.md](52-UAT.md), run as a visual walkthrough instead of text checkpoints
  (user, 2026-12-09). Tests 7 and 8 are recorded as blocked (mastery-tier abilities); Test 9 passed by hand.
- **Date:** 2026-12-09 (local evening).
- **Players:** Preston (host, Cleric, QA Engineers) in the built-in browser pane; Mira (joiner, Warrior, Developers) in a
  separate Playwright browser so the two players don't share localStorage.
- **Server:** `dev-inmemory` on :5002 (`.claude/launch.json`), in-memory storage. Stop 1 used lobby `4QEY8B`; after the
  fix, stops 2-4 use `RSFF1B` "UAT Walkthrough 3", tickets UAT-1..3, boss Technical Debt Golem.
- **Stops:** 4.

## Dev-data setup

| What | How | Undo |
|------|-----|------|
| Lobbies `4L80CI`, `4QEY8B` (abandoned), `RSFF1B`, and repro lobby `MKAE97` (throwaway socket host) | Created through the UI / a scratch socket.io client | In-memory: gone when the dev server stops |

## Stops

| # | Screen | Route / how to reach | Feedback | Outcome |
|---|--------|----------------------|----------|---------|
| 1 | Joiner's battle view (bug found) | Mira joins via /play > Join Battle > code, host starts the battle | "Fix it" | `c3c5de3` (joiner's player set from the global lobby_sync handler; regression test). Verified: joiner gets Choose Your Avatar, then a full battle screen |
| 2 | Projectiles, both views (Test 11) | Preston fires (Ctrl) in battle; Mira's view checked | | |
| 3 | Cleric revives a downed Warrior (Test 12) | Mira downed by the boss, Preston revives | | |
| 4 | Non-healer revive is rejected (Test 12) | Preston downed, Mira tries to revive | | |

## Notes

- **Joiner never gets `currentPlayer` (stop 1).** After /play > Join Battle, the joiner's `useGameState.currentPlayer` stays
  null although the lobby lists them. Every battle component gates on it, so the joiner gets an empty voting sidebar,
  no avatars and no bottom bar, and can't vote. It also explains the old "Join skips avatar selection" lead: the
  `hasSelectedAvatar` gate needs `currentPlayer`. A reload (reconnect, `lobby_sync`) sets it and shows Choose Your
  Avatar. Same empty view is in the 2026-06-24 screenshot `uat-p2-battle.png`, so it predates PR #293.
  Screenshots: `wt-preston-battle-view.jpg`, `wt-mira-battle-view.png`, `wt-mira-after-reload.png`.
- **Hidden browser pane throttles rAF** to about 1 fps, so projectile animations crawl while the pane is hidden.
  Positions are still correct.
- Dev server now starts muted (`5a61967`, user request mid-walkthrough).
