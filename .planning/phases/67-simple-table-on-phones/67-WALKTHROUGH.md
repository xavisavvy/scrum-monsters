# Phase 67 walkthrough: Simple table on phones

- **Reviewed:** plans 67-01 to 67-13 and the fixes from 67-REVIEW.md
- **Date started:** 2026-12-30
- **Pictures:** 375x667 upright and 667x375 sideways, taken from the finished branch, kept outside the repo

## Dev-data setup

In-memory server only. Nothing to undo.

## Stop 1 of 9: Voting upright

Host with 8 voters (D-04, D-06, D-09). Timer on, one player offline. Mention: long names break inside a word.

Answer: "Proceed" (accepted; long names keep splitting)

## Stop 2 of 9: Voting sideways, and turning the phone

D-05. A picked card stays picked.

Answer: "proceed to Stop 3" (accepted)

## Stop 3 of 9: After voting

D-07, choice 6: upright the table grows, sideways it stays the same. Mention: the voted line takes two lines sideways.
Text for a watcher when every voter is offline is not in the UI-SPEC; today it says "everyone is in".

Answer: "Good, change the text" (accepted; a watcher now reads "Watching, nobody is online" when every voter is offline)

## Stop 4 of 9: Up to 32 voters

D-01, choices 0, 2, 3, 4: 8 and 8, 14 and 2, the short screen with "+3", 16 and 16. Names in pairs are cut to about six letters.
The screen reader label of "+9" does not contain "+9".

Answer: The user asked to go through stops 4 to 8 without waiting, fixing what is found. Checked by Claude, not by the user. 16 voters all have a seat; 16 and 16 shows 7 each and "+9"; 14 and 2 on 375x548 shows "+3". Fixed: names no longer leave one letter on its own line; the "+9" label starts with its visible words.

## Stop 5 of 9: Tapping a player, the player list and who is watching

D-02, D-03, choice 1. After the reveal an offline player's row shows the vote instead of "offline".

Answer: Checked by Claude, as above. Fixed: after the reveal the list says "Offline, 8" or "Offline".

## Stop 6 of 9: Ticket panel and menu

D-06, D-09.

Answer: Checked by Claude, as above. Fixed: sideways "End Session" was hidden below the edge; the menu now shows all rows at 375px height (all phone menus).

## Stop 7 of 9: Results

D-08, choice 5. Two status texts take three lines sideways.

Answer: Checked by Claude, as above. Fixed: "Pick one number" and "Time's up. Discuss." replace two texts that took three lines sideways.

## Stop 8 of 9: Desktop

C5, beside its picture from plan 01. One change reaches desktop: throws work again after an automatic reveal.

Answer: Checked by Claude, as above. No visible change beside the reference pictures.

## Stop 9 of 9: The real phone

C4, C5. Ask before opening the public link.

Answer: "all worked, close the link and open the PR" (accepted). Android phone, Chrome 159 (from the connection; Chrome hides the model). The server log shows joining as host, a vote, a nudge and the reveal with 16 voters. It cannot show turning the phone or opening panels; changing a vote and Finalize are not in it. Safari is still untested.
