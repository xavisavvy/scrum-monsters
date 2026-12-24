---
phase: 58-throwing
plan: 07
subsystem: ui
tags: [client, settings, host, simple-mode, throwing]

requires:
  - phase: 58-throwing plan 01
    provides: EstimationSettings.throwingEnabled and its schema
  - phase: 58-throwing plan 04
    provides: PixelArt and ITEM_ART.tomato
provides:
  - "throwingEnabled in the saved lobby preset, on by default"
  - "Lobby Settings checkbox 'Let players throw things' (Simple only)"
  - "ThrowSwitch, a one-tap switch in the Simple host bar"
affects: [58-10, 58-11, 58-12, 58-13]

tech-stack:
  added: []
  patterns:
    - "A host-bar extra is placed absolutely in the left pill-room gutter, so the buttons do not move"

key-files:
  created:
    - client/src/components/game/simple/ThrowSwitch.tsx
  modified:
    - client/src/components/game/simple/SimpleHostBar.tsx
    - client/src/components/game/simple/simpleParts.test.tsx
    - client/src/lib/utils/lobbySettingsStorage.ts
    - client/src/lib/utils/lobbySettingsStorage.test.ts
    - client/src/components/game/LobbySettingsDialog.tsx
    - client/src/components/game/LobbySettingsDialog.test.tsx
    - server/domains/SessionManager.estimationSettings.test.ts

key-decisions:
  - "ThrowSwitch gates itself on useCanPerform('lobby_settings'), so the host bar renders it unconditionally"

requirements-completed: [THROW-05]

duration: 10min
completed: 2026-12-24
---

# Phase 58 Plan 07: Host switch for throwing Summary

**Hosts and co-hosts can turn throwing on or off in Lobby Settings, or with one tap on a 44px switch in the host bar during a round. It is on by default and saved with the other lobby settings.**

`requirements-completed` is copied from the plan frontmatter as the template asks. The switch works, but the parts of THROW-05 that react to it at the table come from other plans in this wave.

## Task Commits

1. **Task 1: Lobby setting, saved preset and server acceptance** - `b6eb2949` (feat)
2. **Task 2: Host-bar switch** - `acd24c96` (feat)

Tests were written first in both tasks. In Task 1 the 10 new client tests were seen to fail before the code was written. In Task 2 the tests and the component were written in one step, so the new tests were not seen to fail.

## What was built

- `lobbySettingsStorage.ts`: defaults to `throwingEnabled: true`. Only a real boolean survives a load; anything else loads as on.
- The preset reaches a new lobby like `autoReveal` does: `create_lobby` sends it in `initialSettings`, the schema keeps the field, and `createLobby` stores the object whole. This was read in the code, not run end to end.
- `LobbySettingsDialog.tsx`: the checkbox under auto-reveal, disabled only when the viewer cannot edit.
- `ThrowSwitch.tsx`: sends `{ ...current, scaleType: current?.scaleType ?? 'fibonacci', throwingEnabled }` and then saves the preset.
- No server code changed. The new server cases passed against the existing `updateEstimationSettings`.

## Layout check at 375px

The rendered bar was laid out in headless Chromium with the compiled Tailwind CSS, `index.css` and `retro.css`, at 320, 375 and 768px, for a voting state (throwing on) and a split discussion (throwing off). In all six cases the bar height and every button's position and size were identical with and without the switch. At 375px the switch spans x 8 to 52 and the first button starts at 56, with no horizontal overflow. Screenshots are in `C:\Users\Preston\AppData\Local\Temp\claude\s\345097147442\scratchpad\bar-58-07\`.

happy-dom drops inline `max()`/`env()` values, so the measuring script applied the bar's padding and the switch's `left` itself, using the same strings as the source. The unit tests do not cover `paddingLeft`.

## For later plans

- `ThrowSwitch` only writes the setting. Read it as `throwingEnabled !== false`.
- The lobby checkbox goes through the existing `Lobby.tsx` handler, so it shows the usual 'Settings Saved' toast. The host bar shows none, as the UI-SPEC asks.
- Like the dialog, the switch saves the preset without waiting for the server to accept the change.

## Deviations from Plan

None in the code. `origin/main` was fetched before starting and is already contained in BASE, so nothing needed merging.

## Known Stubs

None.

## Not verified

- No server or app was run. The round trip from tap to `session:settings_updated` to another player's screen was not exercised.
- Notch insets (`env(safe-area-inset-left)` above 0) and the connection pill were not part of the layout check.
- The switch's look has not been approved by the user.

## Self-Check: PASSED

- `ThrowSwitch.tsx` exists and is in `acd24c96`; the seven modified files are in `b6eb2949` and `acd24c96`.
- `b6eb2949` and `acd24c96` are in `git log`.
- The plan's five test files: 163 passed.
- Pre-commit full suite on `acd24c96`: 213 files, 3071 passed, 3 skipped.
- `npm run check`: exit 0. `npm run lint`: 0 errors, 70 warnings. ESLint on the eight touched files: 0 errors, 2 warnings, both on lines this plan did not write. `npm run lint:names`: no findings.
- `grep -c throwingEnabled lobbySettingsStorage.ts`: 3. The checkbox's `disabled` expression is `!canEdit`.
