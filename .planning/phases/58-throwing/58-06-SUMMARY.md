---
phase: 58-throwing
plan: 06
subsystem: ui
tags: [client, settings, privacy, zustand, localstorage]

requires:
  - phase: 58-throwing
    provides: "58-01: set_throw_preference event type and Zod schema"
provides:
  - "useThrowPrefs store: persisted allowThrows and hintDismissed"
  - "set_throw_preference re-sent on every lobby_sync"
  - "'Let others throw things at me' switch in the settings popover (Simple lobbies only)"
affects: [58-10, 58-12]

tech-stack:
  added: []
  patterns: ["Per-browser preference store following qualitySettings.ts"]

key-files:
  created:
    - client/src/lib/settings/throwPrefs.ts
    - client/src/lib/settings/throwPrefs.test.ts
  modified:
    - client/src/lib/stores/useWebSocket.tsx
    - client/src/lib/stores/useWebSocket.lobbySync.test.ts
    - client/src/components/ui/SettingsPopover.tsx
    - client/src/components/ui/SettingsPopover.test.tsx

key-decisions:
  - "The visible On/Off word is aria-hidden and the switch is named by the row text alone, because the switch already reports its state"
  - "Switch colours are set with className on the existing ui/switch; switch.tsx is unchanged"

requirements-completed: [THROW-04]

completed: 2026-12-24
---

# Phase 58 Plan 06: Throw opt-out Summary

**A Simple-lobby switch in the settings popover lets a player refuse throws. The choice is kept in localStorage and re-sent to the server on every `lobby_sync`, and never goes onto the lobby or player data.**

## Exports for plans 58-10 and 58-12

From `@/lib/settings/throwPrefs`:

```ts
export const THROW_PREFS_KEY = 'scrum-monsters-throw-prefs';
export interface ThrowPrefs { allowThrows: boolean; hintDismissed: boolean }
export function loadThrowPrefs(): ThrowPrefs;
export interface ThrowPrefsState extends ThrowPrefs {
  setAllowThrows(value: boolean): void;
  dismissHint(): void;
}
export const useThrowPrefs; // zustand store of ThrowPrefsState
```

- `setAllowThrows` saves but does not emit. The popover switch and the `lobby_sync` listener do the emitting.
- `dismissHint()` is ready for the first throw (D-04). Nothing calls it yet.

## Task Commits

1. **Task 1: Persisted preference and resend on lobby_sync** - `2d9fe2aa` (feat)
2. **Task 2: The switch in the settings popover** - `ebe44c49` (feat)

## Deviations from Plan

None - plan executed as written. Both tasks were written test first and seen failing, then committed once per task (no separate `test` commits).

## Notes for later plans

- This plan only sends `set_throw_preference`. At this base there is no server handler for it.
- The store does not listen for `storage` events, so two open tabs do not see each other's changes until reload, and the later save writes both fields. This matches `qualitySettings.ts`.

## Not verified

- No browser check: the label wrapping in the 240px popover, the 44px row height and the switch colours were not looked at.
- Nothing was exercised against a running server.

## Threat Flags

None.

## Self-Check: PASSED

- Files: both new files and all four modified files are present and committed.
- Commits: `2d9fe2aa`, `ebe44c49`.
- The plan's five vitest files: 5 files, 47 tests passed.
- Full suite (pre-commit hook on `ebe44c49`): 203 files, 2829 passed, 3 skipped.
- `npm run check`: exit 0.
- `npm run lint`: exit 0, 0 errors, 70 warnings, none reported against the files changed here.
- `npm run lint:names`: passed.
- `grep "allowThrows" shared/gameEvents.ts`: only the `set_throw_preference` signature.
- `grep -c "Let others throw things at me" SettingsPopover.tsx`: 1.
