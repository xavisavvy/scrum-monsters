---
phase: 66-mobile-screens
plan: 26
subsystem: ui
tags: [client, e2e, battle, mobile]
requires:
  - phase: 66-21
    provides: "useIsMobile() already switching the lobby"
  - phase: 66-25
    provides: "the finished phone battle parts"
provides:
  - "The phone battle for every phone, and only a phone"
  - "No rotate prompt, no preview flag, no useOrientation"
  - "One CI session through lobby, voting, voted, discussion and results"
  - "new-bosses.spec.ts checking the warning line on phones"
affects: [66-27, 66-28]
tech-stack:
  added: []
  patterns: ["counted(): a mocked component inside a Profiler to count its commits"]
key-files:
  created:
    - client/src/test/countedRender.tsx
  modified:
    - client/src/components/game/BattleScreen.tsx
    - e2e/phone-layout.spec.ts
    - e2e/overlays.spec.ts
    - e2e/new-bosses.spec.ts
key-decisions:
  - "The 'without the preview flag' case in battle-shell.spec.ts is removed, not renamed: every other case there now runs without a flag"
  - "In new-bosses.spec.ts 844x390 without touch stays a short desktop window, so the status strip keeps a check"
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 26: Switch the Phone Battle On Summary

**`BattleScreen` now picks the phone battle with `useIsMobile()`, the rotate prompt is deleted, and CI plays a whole phone round at every size.**

MOBL requirements are left unmarked for the orchestrator.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 89039b0b | switch on; delete prompt, flag, useOrientation; unit tests |
| 2 | cf6ea916 | phone round in CI; Help and Abandon Quest through the menu |
| 3 | 73d55c8e | new-bosses spec on the phone battle |

## Acceptance results

- `git grep -in "RotateDevice\|usePhoneLayout\|phone-preview" -- client e2e`: nothing.
- Desktop cases in battleRenderScope.test.tsx: unedited (mocks around them changed, see below).
- D-06 in voting, voted, spectator, reveal and discussion: unit test in battleRenderScope.test.tsx; in the browser for voting, voted and discussion.
- phone-layout.spec.ts with one worker, all four tests: 19.1s, 18.2s, 25.4s (three passes in a row).
- Firefox: overlays 4 passed, phone-layout 4 skipped.
- forced-boss.mjs (3 workers): heisenbug 29 passed, bug-hydra 5 passed, meeting-lich 26 passed and 1 failed (below).
- phone-wide.mjs `--jobs 3`: all 18 parts passed.
- run.mjs: 78 passed, 93 skipped.
- desktop-check `--compare`: 0 differences in all nine states.
- Vitest 4473 passed, 3 skipped. check clean, lint 0 errors, lint:names clean.

## One forced-boss failure

"silence locks the abilities" at 375x667 failed once in the full run: in 7.2 minutes the host was never silenced. Alone it then passed four times of four (35s to 2.2m). A silence picks one of the two fighters at random and the voting timer is 3 minutes, so a whole round can miss the host. That cause is read from `pickDebuffTargets` and the test's setup, not proven from the failed run, whose output folder the next boss run cleared. Desktop sizes use the same odds. Nothing was widened or skipped.

## Deviations from Plan

1. [Rule 3] Files not listed: `client/src/test/countedRender.tsx` (new); `e2e/phone-wide/battle-shell.spec.ts` (preview case removed), `end-screens.spec.ts` (rotate prompt handler removed), `simple.spec.ts` and `tavern.spec.ts` (`preview` option removed).
2. [Rule 3] battleRenderScope.test.tsx: the AbilityBar, PlayerCharacter and MobileControls mocks keep their other real exports, because the phone parts use them.
3. new-bosses.spec.ts: layout-checks.ts exports no measuring helper that matches, so no copy was deleted.
4. new-bosses.spec.ts, phone sizes: the card-height cases check the boss name and the warning line (no card exists); the time left is read from the menu, written `3:00`; Heisenbug uses a second bot so a warning can be seen before the host votes; silence raises mastery by sending `dev_grant_class_xp`, as there is no dev button.

## For later plans

- 66-27: DesktopBattle's phone-only branches can no longer be reached.
- At 844x390 in discussion, the vote chips are almost wholly below the fold of the votes list (the list scrolls; every CI rule passes).

## Known Stubs

None.

## Self-Check: PASSED

countedRender.tsx exists and commits 89039b0b, cf6ea916 and 73d55c8e are in the log.
