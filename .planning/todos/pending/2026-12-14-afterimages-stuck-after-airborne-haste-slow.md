---
created: 2026-12-14T18:15:00.000Z
title: Fix haste/slow afterimages that stay on screen after jumping or flying
area: ui
files:
  - client/src/components/game/Lobby.tsx:218-313
  - client/src/components/game/Lobby.tsx:1461
  - client/src/lib/hooks/useLobbyMovement.ts:170-200
---

## Problem

Seen in prod on 2026-12-14. While hasted or slowed, jumping (or moving while
flying) leaves afterimages on screen that never disappear. They should fade
after about 300ms. Reported as a client-side visual bug.

## Where to look

- Afterimages are added in two places in `useLobbyMovement.ts`: the movement
  tick, which reads `jumpHeightRef.current`, and the jump-arc rAF effect, which
  uses its own local `height`. The file header calls these two separate seams.
- They are cleaned up in `Lobby.tsx:303-313`: a 50ms interval drops entries
  older than 300ms, keyed on `[afterimages.length]`. Check for:
  - entries whose `timestamp` is not `Date.now()` (e.g. a rAF
    `performance.now()` timestamp, which is far smaller and would make
    `now - timestamp` huge, or one in the future that never expires);
  - afterimages that are kept, or rendered, somewhere other than the
    `afterimages` state (e.g. per-player remote afterimages, or ones drawn
    from the jump state) that this cleanup never reaches;
  - the flying path (`flyingPlayersRef`, `setFlyHeight`) adding afterimages
    with a y-offset that the render places but nothing removes.
- Confirm whether it happens only for your own player or also when watching a
  hasted player who jumps.

## Solution

TBD. Find which path creates the stuck entries. Use a single clock
(`Date.now()` or `performance.now()`, the same on add and expire), and route
every afterimage through the one cleaned-up state. Add a unit test: create an
afterimage during a jump while hasted, advance fake timers past 300ms, and
check the list is empty.
