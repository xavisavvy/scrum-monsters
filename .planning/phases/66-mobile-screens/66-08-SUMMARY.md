---
phase: 66-mobile-screens
plan: 08
subsystem: client
tags: [client, refactor, lobby]
requires: ["66-01"]
provides:
  - "Lobby screen parts as elements inside Lobby(), ready for another frame"
  - "PlayerChipName in its own file, with a className for the name's maximum width"
  - "Dpad and ActionPad exported from MobileControls.tsx"
affects: [66-11, 66-20, 66-21]
key-files:
  created:
    - client/src/components/game/PlayerChipName.tsx
    - client/src/components/game/MobileControls.test.tsx
  modified:
    - client/src/components/game/Lobby.tsx
    - client/src/components/game/PlayerChipName.test.tsx
    - client/src/components/game/MobileControls.tsx
requirements-completed: []
duration: 20min
completed: 2026-12-27
---

# Phase 66 Plan 08: Placeable Lobby Parts Summary

**The lobby's markup is now a set of named elements inside `Lobby()`, and the walking pad and action buttons are two parts that can sit in normal flow. Nothing changed on desktop.**

MOBL-05 is not marked complete: the phone lobby comes in 66-11 and 66-21.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | e583ae61 | named parts in Lobby, PlayerChipName moved |
| 2 | 20f738b1 | Dpad and ActionPad, arrow names, pointer capture |

## Acceptance results

- `desktop-check.mjs --compare`: 0 element differences on all nine states, after Task 1 and again with both tasks in place.
- `lobbyPermissions.static`, `canvasIndependence`, `jiraLinkGuard` and the disabled button test in `PlayerController.test.tsx` pass unedited.
- Focus (temporary browser spec, chromium, removed afterwards): a bot joined while typing in the ticket field, and another while editing the lobby name. Both fields kept focus, the typed text and the same DOM node.
- `MobileControls.test.tsx` covers press and release, pointer cancel, release outside the button (capture), a disabled code and both gap sizes. It failed before the split (13 of 13).
- Release outside, in a real browser (temporary spec, 390x844, removed afterwards): the avatar walked from x 200 to 297 and stayed there.
- Full Vitest (pre-commit): 4088 passed, 3 skipped. `npm run check` passes. `npm run lint`: 0 errors. `lint:names` passes.
- The wave-level browser run in the plan's verification was not run here; it belongs after wave 2 is merged.

## For later plans

Parts, in `Lobby()` after the early return:

- `lobbyName`, `modeBar`, `codeRow`, `coHostNote`, `inviteButtons` (two buttons, no wrapper), `settingsDialog`, `copiedNotice`
- `renderQrCode(size = 128)`: a function, not the `qrCode` constant the plan named, so the phone can ask for 160. The desktop still gates it on `showQRCode`.
- `teamList` (empty state and team list; the card, title and help line stay in the desktop arrangement), `ticketForm`, `ticketList` (rows and empty text), `startButton`, `playerCount`, `waitingText`
- `tavernScene`, `emoteButton`, `emoteModal`, `controls`

They still carry their desktop classes. A phone layout will need to change some of them:

- `copiedNotice` is positioned absolutely.
- `tavernScene` is `fixed inset-0`.
- `teamList` holds `teamListRef` and its desktop height cap, and the desktop empty state copy.

`Dpad` takes `gap` (4 or 8). `ActionPad` takes `actionButtons`, `disabledCodes` and `labelClass` (`text-[10px]` by default). Neither positions itself. A press captures the pointer; there is no extra release on lost capture, so one press gives one `onKeyUp`.

## Deviations from Plan

- `renderQrCode(size)` instead of a `qrCode` constant (see above).
- Dpad and ActionPad also suppress the long-press menu on their own roots, since the overlay that did so is not there when they are placed elsewhere.

## Known Stubs

None.

## Self-Check: PASSED

The two created files exist, and commits e583ae61 and 20f738b1 are in the log.
