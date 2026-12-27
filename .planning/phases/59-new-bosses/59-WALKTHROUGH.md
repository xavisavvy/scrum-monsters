# Phase 59 walkthrough: Heisenbug and Meeting Lich

- **Reviewed:** plans 59-01 to 59-18, with the approved art
- **Date started:** 2026-12-26
- **Server:** local dev, in-memory storage, `http://localhost:5002`, with `DEV_FORCE_BOSS` set to `heisenbug` for stops 1 to 4 and `meeting-lich` for stops 5, 6 and 8, and not set for stop 7

## Dev-data setup

In-memory server only. Nothing to undo: stopping the server drops the lobby.

## Stops

| # | Screen | How to reach | Feedback | Outcome |
|---|--------|--------------|----------|---------|
| 1 | Stop 1 of 8: Heisenbug's intro card (BOSS-10) | Start a battle with Heisenbug forced | None ("proceed") | accepted |
| 2 | Stop 2 of 8: Heisenbug, the phase-out (BOSS-07) | Vote, then wait for the warning | "move MISS": it was hard to read over the HP bar. Fixed; shown again | fixed and accepted |
| 3 | Stop 3 of 8: Consensus during a phase-out (BOSS-07) | Everyone votes the same while it is out | None ("proceed") | accepted |
| 4 | Stop 4 of 8: Objective Complete (BOSS-10) | Finish the ticket | "show the boss": the random portrait looked like it was Heisenbug. Fixed for all seven bosses; shown again | fixed and accepted |
| 5 | Stop 5 of 8: Meeting Lich, silence (BOSS-08) | Start a battle with Meeting Lich forced, get silenced | "move the lich down": the boss card covered his crown. Fixed for tablets and desktops; shown again | fixed and accepted |
| 6 | Stop 6 of 8: Meeting Lich, Drained (BOSS-08) | Get drained, then attack | "fix the level-up": an older bug seen here. The celebration covered the whole screen and swallowed the next click. Fixed | fixed and accepted |
| 7 | Stop 7 of 8: A normal game over several tickets (BOSS-09) | No forced boss, at least 6 tickets | Found while preparing: when the host moved on early, Limit Break froze over the next boss and the Consensus Ultimate banner replayed (older bugs). Fixed before showing | fixed and accepted |
| 8 | Stop 8 of 8: Phone size, reduced animations (BOSS-07, 08, 10) | 375x667 and 667x375 | "fix the title and icon": the long title filled the card on phones, and the rotate icon kept spinning with reduced animations. Fixed; shown again. The user finds the whole phone battle screen "not usable" and wants the mobile screens reworked in a later phase | fixed and accepted |
