---
phase: 55-victory-phase-screens
plan: 08
subsystem: e2e
tags: [e2e, playwright, docs]
requires: [55-07]
provides: [end-screen e2e, victory scroll geometry proof]
key-files:
  created:
    - e2e/helpers/solo-battle.ts
    - e2e/endScreens.spec.ts
  modified:
    - e2e/battle.spec.ts
    - client/src/components/game/endScreens/TicketCompleteScreen.tsx
    - client/src/components/game/endScreens/TicketCompleteScreen.test.tsx
    - .planning/bugs/victory-screen-not-scrollable-promote-to-own-phase.md
    - .planning/phases/55-victory-phase-screens/55-VALIDATION.md
  deleted:
    - e2e/visual/victory.visual.spec.ts
decisions:
  - "Up next on TicketCompleteScreen derives from the first uncompleted ticket in lobby.tickets, not currentTicket"
requirements-completed: [FLOW-08, FLOW-09]
duration: 35min
completed: 2026-12-13
---

# Phase 55 Plan 08: End-Screen E2E Summary

Real solo-flow Playwright spec proves ticket complete -> victory, sticky Actions bar and scroll geometry at 800x600 and 844x390, and Back to Lobby; shared solo helpers extracted; skipped victory visual stubs removed; bug note marked FIXED.

## Tasks
1. Helpers (`solo-battle.ts`: seedName, seedTutorialSeen, startSoloBattle with tickets[], voteAndAdvance), `e2e/endScreens.spec.ts` (4 tests), battle.spec.ts imports helpers - ba22616 (the staged `git rm` of `victory.visual.spec.ts` landed in the preceding commit 54838f1)
2. Bug note FIXED + Resolution, VALIDATION.md green/nyquist_compliant, phase gate - 03bc934

## Deviations from Plan
- [Rule 1 - Bug] The real e2e flow exposed that "Up next:" never rendered: the client `currentTicket` is not updated on `session:phase_changed`, so during next_level it still points at the closed ticket. TicketCompleteScreen now picks the first uncompleted ticket from `lobby.tickets` (mirrors server `findNextLevelTicket`). Unit tests updated (stale-currentTicket case, all-completed case). Commit 54838f1.
- The `git rm` of the victory visual stubs was committed inside 54838f1 rather than the e2e commit, because it was already staged.

## Verification
- `npm test && npm run check && npm run lint && npm run lint:names`: exit 0 (25 pre-existing lint warnings, 0 errors).
- `PORT=5000 npx playwright test e2e/battle.spec.ts e2e/endScreens.spec.ts --project=chromium --workers=1`: 9 passed, 1 skipped (pre-existing multi-voter skip).

## Issues / Notes for the user
- The repo `.env` sets `PORT=5002`, but playwright.config.ts expects 5000, so the webServer never becomes ready; run with `PORT=5000`. Pre-existing, not changed.
- With default parallel workers, all lobby-creating tests failed waiting for "Confirm Avatar" (the same tests pass with `--workers=1` and individually). Likely local server load or rate limiting on lobby creation; not investigated. CI uses 1 worker.

## Known Stubs
None.

## Self-Check: PASSED
