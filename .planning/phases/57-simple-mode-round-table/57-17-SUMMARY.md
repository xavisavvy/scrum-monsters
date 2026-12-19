---
phase: 57-simple-mode-round-table
plan: 17
subsystem: client-simple-mode
tags: [simple-mode, ui, polish, gap-closure]
requires: [57-13, 57-15]
provides: [BreakGlyph on revealed cards, full spectator names, quiet connected pill, Simple auto-advance wording]
affects: [SeatCard, SpectatorBench, LobbySettingsDialog, ConnectionIndicator, usePillBar, SimpleScreen, retro.css]
key-files:
  modified:
    - client/src/components/game/simple/table/SeatCard.tsx
    - client/src/components/game/simple/table/SpectatorBench.tsx
    - client/src/components/game/LobbySettingsDialog.tsx
    - client/src/components/ui/ConnectionIndicator.tsx
    - client/src/lib/hooks/usePillBar.ts
    - client/src/components/game/simple/SimpleScreen.tsx
    - client/src/styles/retro.css
  created:
    - client/src/components/ui/ConnectionIndicator.test.tsx
requirements: [SIMPLE-05, SIMPLE-07, SIMPLE-11]
duration: ~10 min
completed: 2026-12-19
---

# Phase 57 Plan 17: Simple-screen polish Summary

Four small walkthrough fixes: BreakGlyph on revealed break cards, spectator names up to 120 px, Simple wording for auto-advance, and the connected "Online" pill hidden on the Simple screen only.

## Tasks

| Task | Commit | Result |
|------|--------|--------|
| 1 SeatCard BreakGlyph + bench width | fbf4bc36 | Revealed card whose label equals BREAK_VOTE_GLYPH renders BreakGlyph (text still the cup); hidden cards show nothing; bench nameplate max-w-[72px] -> max-w-[120px] |
| 2 Simple auto-advance label | e1b90361 | Label drops ", after the team attack" in Simple; Battle keeps it (literal appears once, behind the mode check) |
| 3 Quiet connected pill | 3291ed16 | `data-connection-state` on ConnectionIndicator; `useQuietConnectedPill` sets `html[data-connection-pill=quiet]` while SimpleScreen is mounted; retro.css hides only the connected state |

## Verification

- Targeted vitest files pass; the pre-commit hook ran the full suite (2777 passed) on each commit.
- `npm run check` and `npm run lint:names` exit 0.
- Tests added for each behaviour, including hidden card has no break glyph, Battle wording kept, attribute removed on unmount, and each connection state value.

## Deviations from Plan

None to the implementation. Note: tests and source were written together rather than with a separately observed RED run; each test asserts new behaviour (break-glyph, max-w-[120px], new label, data attributes) that did not exist before.

Vitest must be run from the worktree root with `src/...` paths (the config root is `client`), not `client/src/...`.

## Known Stubs

None.

## Self-Check: PASSED

Commits fbf4bc36, e1b90361, 3291ed16 exist. STATE.md and ROADMAP.md untouched.
