# Phase 66 walkthrough: mobile screens

- **Reviewed:** plans 66-01 to 66-27, the ready count and nudge, and the fixes from 66-REVIEW.md
- **Date started:** 2026-12-27
- **Pictures:** 375x667 upright and 667x375 sideways, from the last wide run on the finished branch

## Dev-data setup

In-memory server only. Nothing to undo.

## Stops

| # | Screen (decisions) | How to reach | To mention | Feedback | Outcome |
|---|--------------------|--------------|------------|----------|---------|
| 1 | Stop 1 of 20: Avatar selection (D-19, D-22) | `phone-wide.mjs avatar` pictures |  | "Looks good" | accepted |
| 2 | Stop 2 of 20: Lobby: Party, Tickets, Invite (D-17, D-18, D-22) | `lobby`, `nudge` | New: ready count and nudge. Begin Battle may take two lines. | "Looks good" | accepted |
| 3 | Stop 3 of 20: Lobby: Tavern (D-18) | `tavern` | Name tags can overlap when heroes stand together. The lobby tour now shows up. | "Looks good" | accepted |
| 4 | Stop 4 of 20: Voting (D-01, D-02, D-06, D-07, D-12, D-13) | `voting`, `bosses` | Technical Debt Golem's lair has a second golem and a red ring painted in. | "Looks good". The question about a new Golem background got no separate answer, so it stays a suggestion | accepted |
| 5 | Stop 5 of 20: Intro card, warnings and the last 30 seconds (D-11, D-14, D-15) | `bosses`, `voting` | A ring attack hurts a phone player at most once. | "Looks good" | accepted |
| 6 | Stop 6 of 20: After voting: abilities (D-03, D-08) | `actions`, `voting` | Buttons stay enabled while you are down, as on desktop. A lost vote gives the cards back after 3 seconds. | Wanted the button descriptions in a tooltip on press and hold. Added; shown again; "proceed, keep the list". Found while preparing: "3.2s" ran past the button. Fixed | fixed and accepted |
| 7 | Stop 7 of 20: Menu and emote (D-04, D-10) | `menu` | Sideways, an emote from behind `+N` covers part of the vote panel for 3.5 seconds; taps pass through. | "Looks good" | accepted |
| 8 | Stop 8 of 20: Teammates down, and you (D-09) | `revive` | Clerics revive through their party heal and have no Revive button. | "Looks good" | accepted |
| 9 | Stop 9 of 20: Limit Break (D-16) | `discussion` | Level-up covered the cards for up to 4 seconds. | "Move the level-up". Moved over the boss on phones; shown again. The dark area had a hard edge and the number was in the way: now the whole lair darkens behind the boss and heroes, and the text floats over your own hero for 2 seconds. "That should be the same on desktop": it is. Shown again. Desktop: the hero should not start dead center, but on the left third, behind the side panel and bottom bar. Done; shown again. "Line them up": every hero, phone players too, has a place in one line from the left third, the same on every screen. Found: boss rings always missed desktop players, because the ring height was measured from the wrong end. "Make rings hit": they do now, at most once per ring, as on phones; never spectators. Shown again: "Looks good" | fixed and accepted |
| 10 | Stop 10 of 20: Discussion (D-05) | `discussion` | The hint now comes after the votes. | "Looks good". Offered a smaller Finalize button sideways; not wanted | accepted |
| 11 | Stop 11 of 20: Ticket complete and victory (D-20, D-22) | `end-screens` | "Bosses Slain 0" when the host moves on early (older). | Offered a smaller boss on the sideways lost-battle screen: "Shrink it". Done; shown again: "Looks good" | fixed and accepted |
| 12 | Stop 12 of 20: Simple table (D-21) | `simple`, `nudge` | Small phones: the host scrolls past the ticket and table to the cards; sideways the table is mostly hidden and names are cut short. | "Accept, add the phase": redesign for phones is Phase 67 | accepted |
| 13 | Stop 13 of 20: Desktop (D-13) | `desktop-check.mjs --compare` | Intended changes: a second emote stays its full 3.5 seconds (66-06); heroes start each ticket standing with full health (66-03). New: ready count, nudge, lost vote, lobby tour, level-up over your hero, start on the left third and heroes behind the side panel. | "Move Nudge": in battle it is in the bottom bar instead of down the voting panel. Shown again, then "Open the link" | fixed and accepted |
| 14 | Stop 14 of 20: Real phone: browser bars (D-01, D-02) | ngrok | Nothing to scroll to reach Submit. | "Looks good" | accepted |
| 15 | Stop 15 of 20: Real phone: notch and turning mid-vote (D-01, D-02, D-04) | ngrok | The log shows no vote sent after turning (quest restarted instead); sending one sideways is checked at stop 17. | "Looks good" | accepted |
| 16 | Stop 16 of 20: Real phone: on-screen keyboard (D-17) | ngrok | Ticket entry, lobby rename, emote. | "Looks good" | accepted |
| 17 | Stop 17 of 20: Real phone: thumb reach (D-08, D-09) | ngrok | Ability buttons and Revive, both ways up. Also submit a vote sideways (from stop 15). User asked at stop 16 for a way to change character: "Change character" is in the phone lobby menu (phones only). A hit cancels a revive in progress; tapping again works. User screenshot: header and menu had slid up under the address bar (body and `.retro-container` were 100vh, screens 100dvh). Fixed, with `browser-bar.spec.ts`. Log: character changed twice from the menu; no battle played on the real phone, so Revive, ability buttons and a sideways vote are still unseen there. | "proceed to Stop 18" | accepted, battle parts move to stop 18 |
| 18 | Stop 18 of 20: Real phone: readability and icons (D-08, D-12) | ngrok | Needs a battle, so also Revive, ability buttons and a sideways vote from stop 17. Log: no battle played since the menu fix, so those are not confirmed on the real phone. | "proceed to Stop 19" | accepted; battle parts open until stop 20 |
| 19 | Stop 19 of 20: Real phone: Tavern pad sideways (D-18) | ngrok | Hold and let go. Closes FIX-09 and MOBL-05. Screenshot from the phone shows the pad sideways, clear of the cutout. | "It looks good", but the floating lights bunched in the middle: they now fill the scene on every screen | fixed and accepted |
| 20 | Stop 20 of 20: Real phone: locking during a vote, sound (D-03) | ngrok | Also the nudge's sound and vibration (Android), and the volume fix from PR 318. Log: nobody joined the restarted lobby before it was closed, so the server has no record of this stop, or of Revive, the ability buttons and a sideways vote on the real phone. Revive, the ability buttons, a sideways vote and the nudge message pass on simulated phones; locking, vibration and volume are not simulated there. | "all worked, close the link and run the final checks" | accepted on the user's word |

## Phone used

Android phone, Chrome 159 (from the connection; Chrome hides the model). No iPhone checked yet.
