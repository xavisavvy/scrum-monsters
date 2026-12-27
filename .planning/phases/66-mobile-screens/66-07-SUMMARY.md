---
phase: 66-mobile-screens
plan: 07
subsystem: ui
tags: [phone, css, menu, dialog, radix]
requires:
  - phase: 66-01
    provides: desktop-check.mjs and the desktop reference
provides:
  - "styles/phone.css: --safe-* variables and phone-primary, phone-bar, phone-row, phone-focus, phone-tap"
  - "components/game/phone/GameMenu.tsx: MenuButton, GameMenu, MenuRow, MenuDivider, SoundRow, SettingsRow, HelpRows, MusicStatusRow"
  - "components/game/phone/phoneLayout.ts: usePhoneLayout preview gate"
  - "SettingsPopover trigger='hidden', useTutorialReplay, useMusicStatus"
affects: [66-09 onwards, 66-21, 66-26]
tech-stack:
  added: []
  patterns: ["menu rows that open something use closeFirst, which runs after the dialog has returned focus"]
key-files:
  created:
    - client/src/styles/phone.css
    - client/src/components/game/phone/phoneLayout.ts
    - client/src/components/game/phone/phoneLayout.test.ts
    - client/src/components/game/phone/GameMenu.tsx
    - client/src/components/game/phone/GameMenu.test.tsx
    - client/src/lib/hooks/useTutorialReplay.ts
    - client/src/lib/hooks/useMusicStatus.ts
  modified:
    - client/src/App.tsx
    - client/src/components/tutorial/HelpMenu.tsx
    - client/src/components/ui/MusicControls.tsx
    - client/src/components/ui/SettingsPopover.tsx
key-decisions:
  - "The .phone-primary class is doubled in its selector, so it beats .retro-button hover and Tailwind size utilities in any load order"
  - "MenuButton focuses itself on tap, because iOS does not, so focus can return to it"
requirements-completed: []
duration: 15min
completed: 2026-12-27
---

# Phase 66 Plan 07: Shared Phone Pieces Summary

**Phone screens now have one set of safe-area values, a gold main button and one menu dialog, behind a dev-only preview gate. No screen uses them yet.**

MOBL-01 and MOBL-05 are not marked complete.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 9bb8678e | phone.css, import in App.tsx, usePhoneLayout |
| 2 | e80594ae | GameMenu, two hooks, hidden settings trigger |

## Acceptance results

Task 1:
- usePhoneLayout: false on a phone without the key, true with it, false on desktop with it, false outside DEV (tested).
- phone.css has no selector without a class apart from `:root` (tested).
- `env(safe-area-inset` only in the four variables (tested).
- Verify command: 10 passed, `npm run check` clean.

Task 2:
- Tests cover focus into the dialog, Escape and focus return, Settings (menu closes, settingsOpen true, focus back on the menu button after closing), closeKey, one settings trigger. The four files: 46 passed.
- SettingsPopover and MusicControls tests pass unedited.
- `desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states. It does not open the help or settings popovers; their unit tests cover those.

Plan: full Vitest (pre-commit) 4091 passed, 3 skipped. Lint 0 errors (70 warnings, none in these files). `lint:names` passes. The wave-wide browser specs were not run (they belong after the wave is merged).

## Deviations from Plan

Small additions, no extra files:
- `MenuRow` has an optional `closeFirst` prop (used by SettingsRow and replay).
- `MenuDivider` is exported for the line above Abandon Quest.
- Danger text uses `--jrpg-text-danger`, not `#e94560`, which is under 4.5:1 on `#16213e`.
- The hidden trigger's test id is `settings-anchor`.

## For later plans

- Use: `<MenuButton aria-expanded={open} onClick={...}/>` plus `<GameMenu open onOpenChange closeKey={gamePhase}>rows</GameMenu>`.
- Rows that open a modal (Emote, Team Stats, Abandon, Lobby settings) need `closeFirst`.
- GameMenu mounts its own SettingsPopover. A phone screen with a GameMenu must not also render `MusicControls` or another full `SettingsPopover`: both follow `settingsOpen` and both would open.
- `phone-bar` sets only background, top border and bottom safe padding.
- The menu and `.phone-primary` have not been seen in a browser, since nothing mounts them yet.

## Known Stubs

`usePhoneLayout` is a temporary preview gate by design (66-21 and 66-26 replace it; 66-26 deletes the file).

## Self-Check: PASSED

The seven created files exist and commits 9bb8678e and e80594ae are in the log.
