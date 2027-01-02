# Phase 60 walkthrough: the Artificer and four new items

- **Reviewed:** plans 60-01 to 60-18, with the approved art
- **Date started:** 2027-01-01
- **Server:** local dev, in-memory storage, `http://localhost:5002`, with `DEV_START_ITEMS` giving two of each item

## Dev-data setup

In-memory server only. Nothing to undo: stopping the server drops the lobby.

## Stops

| # | Screen | How to reach | Feedback | Outcome |
|---|--------|--------------|----------|---------|
| 1 | Stop 1 of 9: Avatar screen, desktop and phone (AVAT-02) | Create a lobby, pick the Artificer | "most of them walk backwards atm": not this screen; the older classes walked backwards in battle and the lobby. Fixed for all 11 (`2a88326c`, `81cb301e`). The screen itself: "Accept" | accepted |
| 2 | Stop 2 of 9: Battle on desktop, Weak Point (AVAT-03) | Begin a battle as the Artificer, cast Weak Point | "Fix names and numbers": ability names were cut off; damage and XP numbers overlapped on the HP bar. Full names now show on one or two lines in every state; damage is white with an outline over the visible boss; boss XP starts left of it. Both balance choices accepted (25% for 8s every 20s; boss +10% HP per Weak Point Artificer, up to 25%). | fixed and accepted |
| 3 | Stop 3 of 9: Battle on a phone, Weak Point (AVAT-03) | The same at 375x667, with a slow | Accepted with the "Weak Point Activated!" message as it is. The phone damage number was made white with an outline, as on desktop (`803539ab`). | fixed and accepted |
| 4 | Stop 4 of 9: Supply Drop (AVAT-03) | Cast Supply Drop with two allies | No changes asked. Rules kept: fewest items first, fighters before downed, nothing for offline players. The user went on to Stop 5. | accepted |
| 5 | Stop 5 of 9: Phone Items button and panel (ITEM-05) | Vote, then tap Items at 375x667 | "Change the two names": Revive token and Cold brew are now Revive Token and Cold Brew everywhere, to match the other items. | fixed and accepted |
| 6 | Stop 6 of 9: Desktop item bar (ITEM-05) | Hold none, three and seven types; Bomb on a phased-out Heisenbug | No changes asked. Bombs giving XP kept. The user went on to Stop 7. | accepted |
| 7 | Stop 7 of 9: Revive token, Cold brew and Cleanse (ITEM-05) | Use each one, and get downed | No changes asked. The user went on to Stop 8. | accepted |
| 8 | Stop 8 of 9: Field Upgrade and mastery (AVAT-04, ITEM-06) | Combo with a Rogue, Monk or Warrior; finish a ticket | "Fix both messages": the combo line is readable on phones, and promotions are announced again. | fixed and accepted |
| 9 | Stop 9 of 9: Simple table, the claw (AVAT-02) | Throw at an Artificer from both sides | "Go ahead" on a smaller claw that keeps her face clear; it also starts behind her now (`c21f9e27`). Then: "Accepted". | fixed and accepted |
