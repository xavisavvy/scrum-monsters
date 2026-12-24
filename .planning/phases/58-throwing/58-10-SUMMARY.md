---
phase: 58-throwing
plan: 10
subsystem: ui
tags: [ui, a11y, simple-mode, radix-popover]

requires:
  - phase: 58-throwing
    provides: "58-01 throw contract; 58-04 ITEM_ART and PixelArt; 58-05 throwStore and getThrowReason; 58-06 useThrowPrefs"
provides:
  - "ThrowPicker: four item buttons with one shared reason line"
  - "PlayerNameplate actions prop; other players' seats offer throws"
  - "44px avatar tap area on portrait and compact seats"
  - "Anchors for the throw layer on seats and the bench"
affects: [58-11, 58-12, 58-13]

tech-stack:
  added: []
  patterns:
    - "Store reads for a seat popover live in a component mounted only while it is open, so TableSeat stays props-only"

key-files:
  created:
    - client/src/components/game/simple/table/ThrowPicker.tsx
    - client/src/components/game/simple/table/ThrowPicker.test.tsx
  modified:
    - client/src/components/game/simple/table/PlayerNameplate.tsx
    - client/src/components/game/simple/table/TableSeat.tsx
    - client/src/components/game/simple/table/SpectatorBench.tsx
    - client/src/components/game/simple/table/tablePrimitives.test.tsx

key-decisions:
  - "The picker checks isConnected before emitting, because emit() drops events silently"
  - "The popover's autofocus uses preventScroll, so opening it never moves the page"

requirements-completed: [THROW-01, THROW-02, THROW-04, THROW-06]

completed: 2026-12-24
---

# Phase 58 Plan 10: Throw picker Summary

**Every other player's seat now opens a popover with tomato, pie, snowball and mug, greyed with one short reason when throwing isn't possible, with a 44px avatar tap area on phones.**

A throw is sent, but nothing draws it until 58-11 adds the layer. `requirements-completed` is copied from the plan frontmatter as the template asks; those requirements need the server and layer plans before they work in the app.

## Task Commits

1. **Task 1: ThrowPicker** - `7b8bf87c` (feat)
2. **Task 2: Popover, seat and bench wiring** - `6d657cf8` (feat)

## What the other plans can use

| Selector or prop | Where | Notes |
|------------------|-------|-------|
| `[data-player-id="<id>"]` | existing wrapper in `SimpleTable` | unchanged; `display: contents`, so measure something inside it |
| `data-testid="seat-avatar-box"` | `TableSeat` | now `relative`; portal target for splats and effects |
| `data-testid="seat-avatar-sprite"` | `TableSeat` | new; the box's first child, hide this one for a pose swap |
| `data-testid="seat-avatar-hit"` | `TableSeat` | new; portrait and compact only, `aria-hidden` |
| `data-throw-anchor="<id>"` | `SpectatorBench` sprite span | new; the flight start for a spectator |
| `data-testid="seat-fullname"` | `PlayerNameplate` | moved from the popover content to a wrapper around the name |
| `actions?: ReactNode` | `PlayerNameplate` | new prop |

- No refs were added and `TableSeat`'s props are unchanged.
- The popover has `role="dialog"` and, with actions, `aria-label="Throw at {Name}"`. It is portalled to `body`.
- Another player's nameplate button is now named `{Name}. Show name and throw`. No other test or e2e spec used the old name for another seat.
- The name row is now `relative`. A `ThrowLayer` with `z-10` as the last child of the table root still paints above it.
- **58-11:** the picker calls `startCooldown()`. It does not call `lockForFlip()`; that is still the layer's job.
- **58-12:** the picker calls `useThrowPrefs.getState().dismissHint()` on the first throw that is sent. A disconnected click does not dismiss the hint.

## Deviations from Plan

No code deviations.

- **Test-first shown for Task 2 only.** Its 8 new tests failed before the code was written. Task 1's test and component were written in one step, so the tests were never seen to fail.
- **Layout checked in a real browser (not asked for by the plan).** happy-dom has no layout. No server was started.
- **Commit trailer.** `Claude Sonnet 5.6`, the model that wrote the commits, not the `Opus` line in the executor rules.

## Layout check

A temporary harness rendered `SimpleTable` with a host viewer, built with Vite into the scratchpad and served to Playwright's Chromium by request interception. It was removed from the worktree before the commit. Viewports: 1280x800, 375x812, 320x640, 667x375 and 608x360 with 16 voters, and 320x640 and 608x360 with 32.

- Every other player's popover, opened by keyboard: 220x108px, 44x44 buttons, focus on tomato, inside the viewport.
- Opening moved no seat, did not scroll the page and added no horizontal overflow.
- No tap area covered a card or a `⋯` button. Sampled by `elementFromPoint`, the target is 44px tall and 43 to 44px wide on portrait, and 41px wide on compact. By element rectangles it is 44x44 and 42x44 as specified; the missing pixel is hit-test snapping on the shared fractional edge.
- Files are in `C:\Users\Preston\AppData\Local\Temp\claude\s\345097147442\scratchpad\harness-58-10\`.

## Issues seen, not changed

In the harness the host view overflowed horizontally by 1 to 8px at 1280, 320, 667 and 608 wide, with no popover open and with the tap areas hidden. The rightmost element was a `⋯` button or its seat at the table's edge. The harness pads the table by 8px, less than the real screen, so it may not happen in the app. Worth a look at the phase's browser walkthrough.

## Known Stubs

None.

## Threat Flags

None.

## Not verified

- Not run in the app against a server, so no throw has reached one.
- Not tried on a real touch device, including whether the tomato shows a focus ring after a tap.
- The greyed state and the popover over the bench were not looked at on screen; unit tests cover them.

## Self-Check: PASSED

- Files: the two new and four modified files are committed in `7b8bf87c` and `6d657cf8`.
- `npx vitest run client/src/components/game/simple`: 16 files, 340 tests passed.
- Pre-commit full suite on `6d657cf8`: 210 files, 3047 passed, 3 skipped.
- `npm run check`: exit 0. `npm run lint`: exit 0 (0 errors, 70 warnings). `npm run lint:names`: exit 0.
- Acceptance greps: no `optout|opt-out|allowThrows` and no `currentPlayer.hasSubmittedScore|currentScore|team` in `ThrowPicker.tsx`; no `useGameState|useThrowStore|useWebSocket` in `TableSeat.tsx`; `tableGeometry.ts` and its test are unchanged.
