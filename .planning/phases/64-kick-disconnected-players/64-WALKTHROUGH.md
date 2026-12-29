# Phase 64 walkthrough: removing offline players

- **Reviewed:** plans 64-01 to 64-05
- **Date started:** 2026-12-29
- **Pictures:** not kept in git, in `C:\Users\Preston\AppData\Local\Temp\claude\s\438396193625\scratchpad\phase64\`. That folder is temporary and can be cleared by a reboot.
- **Sizes:** desktop 1280x800, phone 375x667
- **Made-up data:** host Dana in the Simple table pictures, host "Host" in the Battle pictures, lobby "Phone battle". "Maximiliane Featherstonehaughs" is a long name on purpose.

## Dev-data setup

In-memory server only. Nothing to undo.

## Stop 1 of 7: Simple table, menu of an offline player

- **Where:** a Simple round during the vote. Sam has lost the connection and the host opens Sam's "⋯".
- **Look at:** `Offline` at the top, `Make host` and `Make co-host` greyed, `Remove from game` last under a line.
- **To mention:** on the phone the menu covers part of Sam's seat.
- **Pictures:** `stop1-desktop.png`, `stop1-phone.png`

Answer: "Yes" (2026-12-29)

## Stop 2 of 7: The question

- **Where:** after choosing `Remove from game`.
- **Look at:** the player is named, and what is and isn't kept.
- **To mention:** `Cancel` has the focus. On the phone it sits below `Remove player`, as in the app's other questions, and `Remove player` is where `Reveal cards` is once the question closes.
- **Pictures:** `stop2-desktop.png`, `stop2-phone.png`

Answer: "Add the double-tap protection" (2026-12-29). Done: on phones, taps are ignored for half a second after either button of the question. Measured first: without it, a double tap on `Remove player` also revealed the cards, and one on `Cancel` opened the End session question.

## Stop 3 of 7: The note for everyone and the table without the player

- **Where:** right after `Remove player`.
- **Look at:** the note is readable, Sam's seat is gone and the count went from `of 5` to `of 4`.
- **To mention:** the note leaves after 5 seconds. On the phone it covers part of the ticket card until then.
- **Pictures:** `stop3-desktop.png`, `stop3-phone.png` (without the note: `stop3-desktop-after-note.png`, `stop3-phone-after-note.png`)

Answer: "Yes" (2026-12-29)

## Stop 4 of 7: Battle's lobby with offline players

- **Where:** Battle's lobby, seen by the host. Sam and a co-host with a long name are offline.
- **Look at:** dimmed names with `Offline` below, on everyone's screen.
- **To mention:** the long name is cut to `Maxim...` on the desktop chip. The desktop team list scrolls, so it is scrolled to show both offline players.
- **Pictures:** `stop4-desktop.png`, `stop4-phone.png`

Answer: "Yes, show me Stop 5" (2026-12-29)

## Stop 5 of 7: Battle's discussion with an offline player without a vote

- **Where:** the discussion after the vote, seen by the host. Jordan is offline and did not vote.
- **Look at:** Jordan's dimmed row with `Offline`, `-` and "⋯".
- **To mention:** on the desktop a long name without spaces breaks over several lines, and the `Co-host` badge drops below it (scroll to see it).
- **Pictures:** `stop5-desktop.png`, `stop5-phone.png`

Answer: "Shorten long names tapping or long pressing to show the full one like tooltips" (2026-12-29). Done in the lobby and the discussion, on desktop and phone (`ListedName`). New pictures shown. Second answer: "Yes, show me Stop 6".

## Stop 6 of 7: The removed player's screen

- **Where:** Sam opens the game again after being removed.
- **Look at:** why it happened, `Rejoin` first and marked, `Back to menu` below.
- **To mention:** it says "the host" also when a co-host did it. It also fits a phone held sideways.
- **Pictures:** `stop6-desktop.png`, `stop6-phone.png`

Answer: "Yes, show me Stop 7" (2026-12-29)

## Stop 7 of 7: Back in the game after Rejoin

- **Where:** Sam's screen after pressing `Rejoin`.
- **Look at:** the same hero (wizard) on the same team (QA), with no name form and no hero choice.
- **Pictures:** `stop7-desktop.png`, `stop7-phone.png`

Answer: "Yes, run the final checks and open the PR" (2026-12-29)

**Found here, not from this phase:** on the desktop lobby, the player count and the waiting text overlap the hero names and the Ready Up button. To be fixed separately.
