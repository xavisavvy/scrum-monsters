# Phase 57: deferred items

## Walkthrough feedback (user, 2026-12-19)

- **Empty oval after churn.** Seats never move once taken (D-02 / D-35): `assignSeat` in
  `server/domains/SessionManager.ts` gives a newcomer the lowest free index on its team, and nobody else is
  renumbered. So if many players leave while others join (within the 10-minute reconnect window, the
  leavers still hold their seats), the newcomers get high seat numbers and stay there. Once the leavers'
  seats expire, the oval can be nearly empty while everyone sits in the stool rows below it.
  - Seen in the 57-19 walkthrough: 11 bots disconnected, 14 long-named bots joined during the grace window
    and got seats 12+. After expiry the oval held only the host; all 14 sat on stools.
  - Options to weigh: compact seats when nobody is mid-vote (between rounds), or move a stool sitter onto a
    freed rim seat at round start. Either changes the "seats stay put" decision, so it needs a design call.
