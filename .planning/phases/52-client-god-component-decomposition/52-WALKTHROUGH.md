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
| 3 | Cleric revives a downed Warrior (Test 12) | Lobby UDLTJX: Mira votes and attacks to draw threat; Preston presses Q 5.5s after she's downed | "Fix it" | First run blocked by UAT bug #8 (`wt-stop3-mira-voted-no-boss-attacks.png`). Fixed in `59e3a77` + `eca3ff4`. Re-run: Mira downed at 41.34s, `combat:player_revived` (newHp 50) at 46.85s. `wt-stop3-mira-downed.png` |
| 4 | Non-healer revive is rejected (Test 12) | Lobby 95B4KG: Preston downed while Mira fights; Mira sends `revive_start` | | Rejected: `game_error` "Revival not allowed: … warrior cannot revive (must be healer)" as a toast, no revival. Sent from her socket, because her Q can't send it (UAT bug #9). Fixed in `2392753`: a Paladin's own Q then revived a downed Cleric in lobby VEXV8H (`wt-bug9-paladin-q-revived.png`) |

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
- **Host moved on reload.** After Preston reloaded, Mira's bar showed ABANDON QUEST / HOST. Cause: UAT bug #10, fixed in `25b7687`.
- **A player who rejoins mid-battle isn't in combat (stop 3).** Preston's reload gave him a new player id
  (`b312…`), but combat for the ticket was set up with his old one (`095c…`), and nothing adds a rejoining
  player to `CombatManager`. Mira's client still lists the old id in `playerCombatStates`. Until the next
  ticket re-creates combat, his attacks, heals and revives would be rejected as "not in combat". Same reload
  that moved host to Mira. Cause: the lobby was over 10 minutes old, so his reconnect token had expired (UAT bug #10, fixed in `25b7687`).
- **No downed state on screen (stop 3).** Nothing renders `isDowned`: a downed player keeps the same avatar and
  view (only the sidebar glow changes), with no countdown and no "revive me" cue. They learn they're down only when
  an action gets the "You've been knocked out of this fight." toast. That toast is bug #4's fix, seen live here
  for the first time.
- **Rejection toast shows the raw server message**, internal player id included: "Revival not allowed: Player
  7323bf947f83d with class warrior cannot revive (must be healer)". `RevivalNotAllowedError` goes out through
  `revive_start`'s own catch, not the friendly `combatRejection` mapping.
- **Cleric heals draw the boss's threat.** In both re-runs where Preston healed, the boss downed him first. Worth a
  balance look: the healer is the one who must survive to revive.
- **Advance Now then Next Level skipped a ticket.** Lobby UDLTJX went from UAT-1 straight to UAT-3 (1 / 3
  objectives). Not investigated.
