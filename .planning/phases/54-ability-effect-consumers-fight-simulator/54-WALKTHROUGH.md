# Phase 54 walkthrough

- **Reviewed:** Phase 54 visuals (crit popup, DODGE popup, buff icon row, Time Warp
  cooldowns, Aura of Dread Slowed chip) and boss difficulty after the 5.8x HP / ~12% damage
  tuning. Source items: `54-HUMAN-UAT.md`.
- **Date:** 2026-12-13
- **Server:** `dev-inmemory` preview (`http://localhost:5002`, in-memory storage, no auth),
  built from main at `dfb0a1d` (includes the review fixes in `f767392`).
- **Account:** none (Auth0 off locally). One local player, "Ranger Rae", in lobby
  `NCN6SN` "Phase 54 Walkthrough", tickets UAT-1..3.

## Dev-data setup

- In-memory lobby only; no database. Nothing to undo beyond stopping the dev server.
- Used the dev-only **DEV: Master** button (ability bar, development builds only) to raise
  the player's current class to Master so the Master-tier abilities are castable.

## Stops

| # | Screen | Route / how to reach | Feedback | Outcome |
| --- | --- | --- | --- | --- |
| 1 | Crit popup over the boss | Battle, Ranger at Master, cast Eagle Eye, click the boss | Shown: gold `CRIT! 48` (24 doubled); clipped by the open sidebar; orange random numbers are pre-existing | Fixed `8b3cc26`: boss popups render in a portal above the sidebar (z 55); your hits float the server's real damage (-26 each in the recheck), the fake 10-59 / 1-3 numbers are gone |
| 2 | Buff icon row with draining ring | Same battle, Eagle Eye active, look under the avatar | Shown: gold ring 90% at 9s, 40% at 4s, gone at 10s; icon only ~14px on screen | Fixed `8b3cc26`: icon 24x24 with a 12px glyph (was 18/9), measured in the recheck |
| 3 | DODGE popup on the avatar | Lobby `UQ4L24`, Rogue Rio at Master + Quiet Quinn (2nd tab), Rogue votes, Shadow Step | DODGE fired in the DOM at 17:10.4 under a live buff (1 of 3 in-window Rogue hits); not caught in a screenshot | Fixed `8b3cc26`: DODGE and BLOCKED at 1rem (16px, was 12px); recheck saw 2 dodges in one Shadow Step window |
| 4 | Time Warp cooldowns and ring | Lobby `5X9VXN`, Wizard Wen at Master, solo, before voting | Arcane Missile 8s baseline -> 5.6s under Time Warp (ring and seconds agree); Time Warp keeps its own 35s; purple buff ring drains 92% -> 52% | Fixed `9ba31cd`: under 10s the label reads to a tenth (5.6s, not 6s/5s), in text-sm so it fits; recheck: 11s -> 9.6s -> 7.0s |
| 5 | Aura of Dread Slowed chip | Lobby `TBO8IA`, Oath Ode at Master, solo, before voting | Chip `🐌 Slowed 8s` right of the boss HP bar, counts 8 -> 1 each second, gone at 7.96s; role=status updates every second (chatty for screen readers); slower attacks not observed live (no attacks before a vote) | Fixed `8b3cc26`: separate polite live region announces "Boss slowed for N seconds" once and clears at the end; chip 0.75rem with lighter border/text. Unit-tested, not rechecked live |
| 6 | Boss difficulty feel | Lobby `VGYB6E`, Ranger Rae (Master, attacking) + Warrior Wes (2nd tab, idle; reconnect token cleared first) | Golem 11600 HP; 55s of one Ranger attacking: boss -1499 HP (~27 HP/s, ~13%); players -15 / -16 HP. Not fought to the end (would take ~7 min solo-attacking). Sim: 2-player Golem 137.5s, 0% wipes | Deferred (user kept the tuning): `deferred-items.md`, boss HP versus consensus |

## Notes

- Server dodge path checked with a throwaway test on the production singletons: a real
  Shadow Step cast gives chance 50 and dodged 110 of 200 hits. Probe file deleted.
- The `-N` damage popup (Phase 42 `FloatingDamageManager`) always floats at screen centre for
  every player's damage, so with two players it does not say who was hit. Pre-existing.
- A second tab in the same browser reuses the saved reconnect token (localStorage): it
  reconnected as Rogue Rio before joining as Quiet Quinn, and then showed the Rogue's
  "Shadow Step Activated!" toast. Test-setup artefact, pre-existing.
- A solo vote reaches consensus at once and ends the round, so boss attacks only run for a
  few seconds; the second player keeps the round open until its timeout.

- With the estimation sidebar open, the boss sits partly behind it and the `CRIT! N` popup
  is clipped by the sidebar edge. Hidden sidebar: popup fully visible.
- The orange `-NN` numbers at random spots are the pre-existing client-only attack
  animation (`BattleScreen.handleBossAttack`, random 10-59, random position); they are not
  the server's damage and do not match the real hit or the crit number.
- Second-client crit view not checked in the browser: a second tab in the same browser
  profile reuses the same player. Covered by the server broadcast and its tests.

## Fixes after the walkthrough (user: "fix all the issues found")

Rechecked live in lobby `RBH5ZH` (Rogue Quinn, host, tab 1; Wizard Wren, tab 2):

- `b0abad1` second-tab takeover: tab 2 opened on `/play` with tab 1's session still in
  localStorage stayed on the menu, then joined as a new player; tab 1 kept Quinn (Rogue) and
  showed Wren (Wizard) beside her. Opening `/game/<code>` in a new tab still reconnects as the
  stored player on purpose (that is the rejoin-after-closing-the-tab path).
- `8b3cc26` damage numbers: the boss's `-4` hit on Quinn floated over her avatar, not at
  screen centre. Your own boss hits no longer flash your own avatar.
- Time Warp affecting allies: allies already show the purple cooldown-reduction buff icon
  (now 24px), so no separate indicator was added.
- Checks: tsc, eslint (0 errors), full suite 1586 passed, lint:names, lint:estimation.
