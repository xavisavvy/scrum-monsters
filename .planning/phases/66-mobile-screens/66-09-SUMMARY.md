---
phase: 66-mobile-screens
plan: 09
subsystem: ui
tags: [client, ui, mobile, sonner]
requires:
  - phase: 66-mobile-screens plan 01
    provides: desktop-check.mjs and the desktop reference
provides:
  - "Phones hide the connected badge and show a named 44px icon for a connection problem"
  - "PHONE_PILL_PADDING and usePublishPillProblem in usePillBar.ts"
  - "usePhoneToastArea(ref): where toasts appear on a phone"
affects: [66-11, 66-12, 66-13, 66-19]
key-files:
  created:
    - client/src/lib/hooks/usePhoneToastArea.ts
    - client/src/components/ui/sonner.test.tsx
  modified:
    - client/src/components/ui/ConnectionIndicator.tsx
    - client/src/components/ui/ConnectionIndicator.test.tsx
    - client/src/components/ui/sonner.tsx
    - client/src/lib/hooks/usePillBar.ts
key-decisions:
  - "Phone toaster position is set with inline styles, which beat Sonner's own CSS both above and below 600px wide"
  - "data-over-boss is set on Sonner's outer section through its ref, so desktop markup is unchanged"
requirements-completed: []
duration: 8min
completed: 2026-12-27
---

# Phase 66 Plan 09: Connection Badge and Toasts Summary

**On phones the Online badge is gone, a connection problem is a named 44px icon at the right end of the bottom bar, and toasts sit top centre in an area each screen chooses.**

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | e134223f | badge, toasts, the two hooks and their tests |

## Acceptance results

- Tests for phone connected (nothing rendered), phone reconnecting, failed and issues (icon with its title, T-66-15) and desktop (labelled badge): pass.
- `npx vitest run client/src/components/ui client/src/App.sessionTeardown.test.tsx`: 69 passed. `npm run check`: passed.
- `node scripts/e2e/desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states.
- Full suite (pre-commit): 4083 passed, 3 skipped. `npm run lint`: 0 errors, 70 warnings. `npm run lint:names`: passed.
- The wave-wide browser run in the plan's verification section was not run here; it needs the merged wave.
- Toast placement was not measured in a real phone browser; the tests check the styles the Toaster sets.

## Deviations from Plan

- Added `client/src/components/ui/sonner.test.tsx` (not in files_modified) to test the phone Toaster and `usePhoneToastArea`.
- `PHONE_PILL_PADDING` also keeps an 8px minimum on the right, so a bar's last button does not touch the edge when connected.
- `usePhoneToastArea` also republishes on window resize, because turning the phone can move the area without resizing it.

## For later plans

- Bars: spread `PHONE_PILL_PADDING` into `style` (it sets `paddingRight` and includes `--safe-right`). Also call `usePillBar(barRef)` so the icon is centred in the bar above the bottom inset. Do not use `PILL_BAR_CLASS` or `PILL_BAR_PADDING` on phones.
- `usePhoneToastArea(ref)`: the element must exist when the screen mounts, and only one caller at a time. Toasts start at the element's top, so pass the area below the header.
- A screen that does not call it gets toasts 8px below `--safe-top`, which can cover a menu button at the top. Plan 13 (end screens) lists no call.
- `data-over-boss` is on the toasts' ancestor `section`, so layout checks must use `closest('[data-over-boss]')`.
- The "Estimate Submitted!" toast is still shown; dropping it on phones belongs to the vote plan.
- While there is a problem, the root element has `data-connection-problem` and `--phone-pill-room: 52px` (phones only).

## Known Stubs

None.

## Self-Check: PASSED

The two created files exist and commit e134223f is in the log.
