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

# Gap re-run: UAT Tests 7 and 8 (plan 52-11, 2026-12-10)

- **Reviewed:** mastery abilities with the dev class-XP grant (52-09), after gap plans 52-06..52-10.
- **Players:** Preston (host) in the built-in browser pane; Mira (joiner) in a separate Playwright browser.
- **Server:** `dev-inmemory` on :5002. Lobby A `EL4W7P` (Preston Bard on QA, Mira Warrior on Developers).
- **Stops:** 4.
- **Measuring:** `combat:boss_damaged` events read from each page's own socket. While the app window was closed the pane
  was hidden, rAF stopped and Ctrl projectiles never landed, so hits were sent as `attack_boss` over the page's socket.
  The server applies buffs the same way for both paths.

## Fixes made before Stop 1 could run

| Commit | What was wrong |
|--------|----------------|
| `519fd3a` | The ability bar (and the DEV grant buttons) was only mounted by `phases/BattlePhase`, which the live app never renders. `BattleScreen` now mounts it and `useAbilitySync`. |
| `d6516ee` | Tiers unlock slots (`class_ability_1/2`) but the server compared them to real ids (`bard_inspire`), so every class ability was "Ability not unlocked" at any XP. |
| `0fb6daf` | Ability buff power (30 = +30%) was stored as a x30 multiplier; the bonus hit re-ran the boost on itself until "Maximum call stack size exceeded" in `attack_boss`; party buffs only reached the caster. |

## Stops

| # | Screen | Route / how to reach | Feedback | Outcome |
|---|--------|----------------------|----------|---------|
| 1 | Bard Inspire (Test 7) | Lobby A, host: DEV: Expert, then Inspire | Pass | Passed. Bard hits 13 before, 13 + 3 under Inspire, 13 after 10s; Mira's hits 15, then 15 + 4 under Preston's Inspire. Cooldown 20s shown. `uat-gap-stop1-inspire.jpg` |
| 2 | Warrior Berserker Rage (Test 8) | Lobby A, joiner: DEV: Master (Novice straight to Master; both abilities unlock), then Berserker Rage | Pass | Passed. Mira hits 15 as Novice, 18 as Master, 18 + 9 under Berserker Rage (+50%, self only: Preston's hit stayed 13). Cooldown 30s shown. `uat-gap-stop2-berserker-rage.jpg` |
| 3 | Paladin Holy Shield and Divine Intervention (Test 7) | Lobby B `G7J5W0` (Preston Paladin on QA, Mira Oathbreaker on Developers), host: DEV: Master, vote (starts boss attacks), then Holy Shield / Divine Intervention | Pass | Passed. Measured with a temporary server log (not committed), since clients get no absorb event. Holy Shield absorbed exactly 40 (a 20 hit became 0, then a 32 hit became 12). Divine Intervention first shielded only the caster; fixed in `700073b`, after which Mira's 18 and Preston's 15 both became 0. Cooldowns 20s / 45s shown. `uat-gap-stop3-paladin-shields.jpg` |
| 4 | Oathbreaker Aura of Dread (Test 8) | Fresh lobby B2 `HP8N4K` (lobby B got stuck, see notes), joiner Mira: DEV: Master, then Aura of Dread | Pass (fires, stored) | Passed. Novice to Master in one grant (Dark Smite and Aura of Dread unlock). Cast: `ability:effect_applied` debuff `attack_slow` on the boss for 8s, "Aura of Dread Activated!" toast, 25s cooldown, no error. The slow is stored but nothing reads it yet (deferred), so the boss's attack speed does not change. `uat-gap-stop4-aura-of-dread.jpg` |

## Notes

- **Lobby B (`G7J5W0`) got stuck in discussion.** Between stops both players were downed, and the voting timer ran out with one team's vote. The lobby went to Team Discussion, but `finalize_estimate` answered "No active estimation for lobby", no discussion timer showed, and the host had no button to move on (Advance Now only shows on consensus). Not reproduced on purpose yet; needs a look at the voting-timeout path. Lead, not confirmed.

- **Shield absorption is invisible.** `combat:shield_absorbed` is never sent to clients, so a fully absorbed hit shows nothing at all and a partial one just looks like a small hit. Follow-up: forward the event and show it (e.g. "Blocked 20").
- **Divine Intervention replaces a stronger Holy Shield** (shields refresh, don't stack: 40 becomes 30). Design question; left as is.
- **Fixed during Stop 3 (`700073b`):** party shields reached only the caster, and refreshing a buff left the old expiry timer, which then removed the new buff early.

- **Boss HP on screen runs a few points high during a damage boost.** The bonus hit's `combat:boss_damaged` reaches the
  client before the main hit's (the bonus is applied inside the main event's listener), so the later event carries an
  older `newHp`: the screen showed 1903 when the server had 1900. Display only; follow-up.

# Downed overlay check (52-VERIFICATION human item, 2026-12-11)

- **Reviewed:** the 52-07 downed banner, countdown and DOWN marker, never seen live before.
- **Players:** Preston (host, Paladin, QA) in the built-in pane; Mira (Warrior, Developers) in Playwright. Lobby `EIALUT`, tickets DOWN-1..3.
- **Stops:** 4. Evidence captured in one run, then shown one stop at a time.

| # | Screen | Route / how to reach | Feedback | Outcome |
|---|--------|----------------------|----------|---------|
| 1 | Downed banner and countdown (downed player) | Mira holds threat, host votes (boss attacks start), Mira downed | Pass (overlap noted, not fixed) | Passed. "You're down! Revive window: 7s, A healer can revive you: Bard, Paladin or Cleric"; counted 5, 4, 3, 2, 1 then switched to "You've been knocked out of this fight." The banner sits on top of the boss title box and the title text shows through it. `uat-downed-stop1-banner.jpg` |
| 2 | DOWN marker on both screens | Same run: host's view while Mira was down (Preston was downed a moment later too) | Pass | Passed. Grey avatar and "💀 DOWN" pill on Mira and on Preston in the host's view, and on Mira in her own view. The pill sits above the name label and does not cover it; Mira's label is dimmed with her avatar and hard to read over the lava. `uat-downed-stop2-markers.jpg` |
| 3 | Healer revive clears banner and marker | Next ticket (DOWN-2): Mira downed again, the Paladin host starts a revive (`revive_start` sent from the host's page socket, not Q at range) | Pass | Passed. `player_downed` then `player_revived` 2.6s later (newHp 50, reviver = host). Right after, neither screen shows a banner or a DOWN pill. `uat-downed-stop3-revived.jpg` |
| 4 | Timer runs out, then next level clears | Stop 1's downing left to run out; then both voted 3, host Advance Now, Next Level | Pass | Passed. At 0 the banner switched to "You've been knocked out of this fight." and stayed (`uat-downed-stop4-knocked-out.jpg`). Next Level went DOWN-1 to DOWN-2 (no skip); neither screen showed a banner or a DOWN pill (`uat-downed-stop4-next-level-clear.jpg`). |
