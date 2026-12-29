---
phase: 66-mobile-screens
plan: 02
subsystem: testing
tags: [e2e, playwright, tooling, mobile]
requires:
  - phase: 66-01
    provides: "scripts/e2e/server.mjs, run.mjs, desktop-check.mjs"
provides:
  - "checkLayout(page, { state, ignore }) for UI-SPEC checks 1 to 10"
  - "openPhonePage, setNotch, resizePhone, openLobbyTab"
  - "e2e/phone-layout.spec.ts: the one phone spec CI runs"
  - "scripts/e2e/phone-wide.mjs: the local wide runner"
affects: [66-mobile-screens plans 03-28]
tech-stack:
  added: []
  patterns: ["layout rules measured in one page.evaluate that returns lines of text"]
key-files:
  created:
    - e2e/helpers/layout-checks.ts
    - e2e/helpers/phone.ts
    - e2e/phone-layout.spec.ts
    - scripts/e2e/phone-wide.mjs
  modified:
    - e2e/helpers/simple-table.ts
    - e2e/helpers/solo-battle.ts
    - e2e/helpers/lobby-flow.ts
key-decisions:
  - "A marked box cut off by a box that does not scroll counts as off screen (check 2)"
  - "data-over-boss counts on any ancestor (the toast library marks the section, plan 66-09)"
  - "The wide runner opens at most 4 browsers by default (4 parts, one worker each)"
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 02: Phone Layout Checks Summary

**`checkLayout` turns the ten UI-SPEC size and overlap rules into lines of text, each proven against a planted fault, with a CI self-test and a parallel local runner for everything wider.**

MOBL-01 to 04 are not marked complete: this plan builds the measuring tools only.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 4209a4b8 | layout checks, phone helpers, helper updates |
| 2 | 178d34de | phone-layout.spec.ts, phone-wide.mjs |
| follow-up | 7c1ce3ff | browser limit written into phone-wide.mjs |

## Acceptance results

- With each of the ten check calls commented out in turn, the self-test failed, naming that check. With check 8 reading the mark from the element itself only, the "8 marked ancestor" case failed.
- The self-test opens no app page (it ran with BASE_URL pointing at nothing). Chromium: 2 passed. Firefox: 2 skipped.
- Two throwaway wide specs ran at once on ports 5020 and 5021, printed the table and left both ports free. A failing one gave exit 1. An empty folder and an unknown name gave exit 1 with a message. The throwaways are deleted.
- `openLobbyTab` on today's lobby sent no socket event and did not navigate.
- `checkLayout` returned an array on a page with no marked element and on today's screens.
- Specs: the first run of six specs at default workers, beside another agent's browser run, had 22 failures and 43 passes in 13.5 minutes. Rerun with `--workers=2`: battle, lobby, overlays, endScreens 18 passed, 1 skipped; simple-table, simple-throw 47 passed.
- `desktop-check.mjs --compare`: 0 differences in all nine states.
- `npm run check`, `npm run lint` (0 errors), `lint:names`, a temporary type check of the e2e files (`tsc` does not include e2e) and Vitest (4074 passed, 3 skipped) are clean.
- Not tried: Ctrl+C on phone-wide.mjs (same signal handling as run.mjs), the `long` mark (no part passed 90 s).

## Deviations from Plan

**1. [Rule 3] `e2e/helpers/lobby-flow.ts` changed (not listed).** The helpers now confirm through `confirmAvatar`, whose lobby wait was 10 s against the 15 s they had. "Loading Game..." outlasted 10 s once under load, so it is now 20 s.

**2. [Rule 2] Check 2 also covers all buttons, links, inputs and tabs**, not only marked boxes.

## For later plans

- `ignore` drops lines containing a string or matching a RegExp. Say why at the call.
- While a Radix dialog is open only the dialog is checked, so dismiss today's rotate prompt first. Popovers do not count as dialogs.
- Checks 2, 3, 4, 6 and 7 look at every control and text, not only marked ones. Check 6 flags text cut off by `overflow: hidden` without an ellipsis or line clamp.
- Check 5 runs only where an element has `data-phone-shell`.
- Check 8: anything painted over the sprite box needs `data-over-boss` on it or an ancestor, including full-screen effect canvases. No marked box may intersect the sprite box.
- Check 9 wants `action-row` exactly 48px.
- Wide specs go in `e2e/phone-wide/`, start with `test.skip(!process.env.E2E_PHONE_WIDE)`, and may start with `// bosses: a, b`. `E2E_FORCED_BOSS` names the part's boss.
- `startSoloBattle`, `startSimpleTable` and `voteAndAdvance` accept the phone texts and tabs. `startSoloBattle` waits for `data-hint-target="vote-submit"`.
- Keep the browsers on this machine at about 3 or 4 in total. With more, lobby loads exceed the helpers' wait, on old code too.

## Known Stubs

None.

## Self-Check: PASSED

The four created files exist, and commits 4209a4b8, 178d34de and 7c1ce3ff are in the log.
