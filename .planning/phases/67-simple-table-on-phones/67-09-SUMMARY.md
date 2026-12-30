---
phase: 67-simple-table-on-phones
plan: 09
subsystem: client
tags: [client, header]
requires: ["67-02"]
provides:
  - "PhoneHeader, WatchingButton, TicketPanel, SimpleMenu (simple/phone/)"
  - "useTicketPosition (simple/SimpleTicketCard.tsx)"
affects: [67-11]
tech-stack:
  added: []
  patterns: ["one element for both orientations, its look chosen by container query"]
key-files:
  created:
    - client/src/components/game/simple/phone/PhoneHeader.tsx
    - client/src/components/game/simple/phone/PhoneHeader.test.tsx
    - client/src/components/game/simple/phone/WatchingButton.tsx
    - client/src/components/game/simple/phone/TicketPanel.tsx
    - client/src/components/game/simple/phone/TicketPanel.test.tsx
    - client/src/components/game/simple/phone/SimpleMenu.tsx
    - client/src/components/game/simple/phone/SimpleMenu.test.tsx
    - client/src/components/game/simple/phone/phone-header.css
  modified:
    - client/src/components/game/simple/SimpleTicketCard.tsx
key-decisions:
  - "The header owns its 4px and 8px padding and the room for the two buttons over it"
  - "Closing the ticket panel by hand ignores taps briefly, because the sheet lies over the cards"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 09: Phone Header, Ticket Panel and Menu Summary

**The ticket line with its timer, the watching button, the ticket panel and the menu exist with the planned props and test ids; nothing mounts them until plan 11.**

C3 is not marked complete: it holds in unit tests, but the screen does not use the parts yet.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 66acab40 | Header, watching button, ticket panel, `useTicketPosition` |
| 2 | the commit that adds this file | Menu |

Each task is one commit with its tests, not a separate failing-test commit: every commit of this wave has to be green.

## Results

- `simple/` and `phone/`: 47 files, 966 tests pass. simpleParts.test.tsx and game/phone/ are unchanged.
- `npm run check` and `npm run lint:names` pass; eslint on `simple/` has 0 errors. The hook ran the whole unit suite for each commit.
- **Not run here:** any browser. Sizes, the ellipsis and the change of the watching button when the phone turns are only in the CSS and still to be seen on a screen.

## Deviations from Plan

- SimpleMenu needs no style of its own, so phone-header.css did not change in task 2.
- Closing `TicketPanel` by hand calls `ignoreTapsBriefly()`. The plan does not name it; 67-UI-SPEC.md "Panels" asks for it.

## For plan 11

- `.psh-header` brings its own padding: 4px above and below, 8px left, and 8px + `--watch-room` + `--menu-room` right. Do not pad the header's grid area as well. Without the two variables nothing is kept free.
- `.psh-watching` sets only its size: 44px, 56px from ten watchers, by its words sideways. The grid places it. Its words show only inside the size container `phone-simple`.
- `SimpleMenu` renders the menu button first and without a wrapper; place it by `data-testid="menu-button"`.
- `TicketPanel` closes itself on a phase change, and closing it by hand makes taps count for nothing for 500 ms. Browser tests must wait for that.
- `PhoneHeader` holds a `role="status"` region. A test that looks for a single status region on the screen will find more than one.

## Self-Check: PASSED

The eight new files and commit 66acab40 exist.
