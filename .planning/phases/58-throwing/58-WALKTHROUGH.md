# Phase 58 walkthrough: Throwing

- **Reviewed:** throwing at the Simple round table (plans 58-01 to 58-15)
- **Date started:** 2026-12-24
- **Server:** local dev, in-memory storage, `http://localhost:5002` (preview `dev-inmemory`)
- **Players:** browser host "Host" (warrior, Developers) plus socket bots from a scratchpad controller (not in the repo):
  Robin (ranger), Bart (bard), Pat (paladin) on Developers; Mona (monk), Nyx (rogue), Olaf (warrior, opted out),
  Sleepy (wizard, never votes) on QA; Watcher (cleric) spectating. Throwaway lobby "Throwing Walkthrough".

## Stop 1 notes

The user chose "Change the rogue". A draft was made from art already in the repo: the rogue's own sheet recoloured
(dark hood and clothes), and the hooded portrait without its bow and arrows, darkened, with a face mask. It keeps every
pose, so the class move and its shadow still fit. The user answered "Use the new rogue". Both files were replaced; the
outline of every pose is unchanged, and the dodge was filmed at the table and looks right. Battle mode uses the same art.

## Speed decision

58-15 missed its speed bar in 3 of 4 set-ups, all at 4x CPU slowdown with everyone throwing without pause. The user saw
the numbers, including the milder runs, and chose "Accept it" on 2026-12-24. If a real phone stutters at Stops 7 or 8,
optimise before shipping.

## Dev-data setup

In-memory server only. Nothing to undo: stopping the server drops the lobby. The browser pane was set to High quality
and Full animations, and its tutorials were marked as seen.

## Stops

| # | Screen | How to reach | Feedback | Outcome |
|---|--------|--------------|----------|---------|
| 1 | Stop 1 of 8: Lobby (THROW-05) | Create a lobby, switch to Simple, open Lobby Settings | "Change the rogue", then "Use the new rogue", then "Proceed" | fixed and accepted |
| 2 | Stop 2 of 8: Round table while voting (THROW-01, 02, 03) | Start, vote, tap a seat | "Proceed" | accepted |
| 3 | Stop 3 of 8: Round table, class moves (THROW-03, 08) | Bots made Master, throw until they block | "Proceed" (wait, hit limit and block rate kept) | accepted |
| 4 | Stop 4 of 8: Settings popover (THROW-04) | Gear at the table | "Proceed" (found on the way: "Off" hung past the margin, fixed) | fixed and accepted |
| 5 | Stop 5 of 8: Host bar and reveal (THROW-02, 05, 06) | Tomato button, Reveal cards, spectator throws | "Proceed" | accepted |
| 6 | Stop 6 of 8: Session summary (THROW-07) | Finish the last ticket | "Proceed" | accepted |
| 7 | Stop 7 of 8: Your phone, upright (THROW-01) | Join the same table over the local network |  |  |
| 8 | Stop 8 of 8: Your phone, sideways (THROW-01) | Turn the phone |  |  |

## Checks before the walkthrough

- `npm run lint`: 0 errors. `npm run lint:names`: clean. `npm run check`: clean.
- `npm test`: 3235 passed, 3 skipped (on `604e0901`).
- Both Simple end-to-end files, Chromium and Firefox, 4 workers: 93 of 94 passed. The one failure never reached the
  table: in the lobby, the test's pointer rested on a toast, which stops it timing out, and the toast covered Add. The
  test helper now moves the pointer away and waits. The affected test then passed 6 of 6 before the helper change, and
  12 of 12 related tests passed after it.
