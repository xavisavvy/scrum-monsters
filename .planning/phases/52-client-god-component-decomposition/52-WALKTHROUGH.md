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
| 2 | Projectiles, both views (Test 11) | Each player fires (Ctrl) in battle; DOM track of every projectile on both clients | "Fix it" | `c64b0d3`: relayed shots start at the shooter's drawn avatar; one Ctrl path whatever the focus; held-key guards as refs. Re-verified in both views (UAT test 11) |
| 3 | Cleric revives a downed Warrior (Test 12), blocked | Mira votes on UAT-1 to start the boss's attacks; event loggers on both clients | | Blocked by UAT bug #8: a vote never reaches the server `eventBus`, so the boss never attacks and no one can be downed. 60s+ after Mira's vote: 100/100 HP, zero `combat:*` events. `wt-stop3-mira-voted-no-boss-attacks.png` |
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
- **Ctrl in the Browser pane** arrives with an empty `key`/`code`, so a real Ctrl press there fires nothing. Test-browser
  artifact, not a game bug: fire Preston's shots with a dispatched `ControlLeft` keydown.
- **Host moved on reload.** After Preston reloaded, Mira's bar showed ABANDON QUEST / HOST. Not investigated.
- **A player who rejoins mid-battle isn't in combat (stop 3).** Preston's reload gave him a new player id
  (`b312…`), but combat for the ticket was set up with his old one (`095c…`), and nothing adds a rejoining
  player to `CombatManager`. Mira's client still lists the old id in `playerCombatStates`. Until the next
  ticket re-creates combat, his attacks, heals and revives would be rejected as "not in combat". Same reload
  that moved host to Mira. Not investigated further.
