---
phase: 66-mobile-screens
plan: 24
subsystem: testing
tags: [e2e, playwright, phone, battle]
requires:
  - phase: 66-18, 66-19, 66-20
    provides: action buttons, menu and bar, discussion and Limit Break
  - phase: 66-22
    provides: e2e/helpers/phone-battle.ts
provides:
  - "e2e/phone-wide/actions, menu and discussion specs"
affects: [66-25, 66-26, 66-27, 66-28]
key-files:
  created:
    - e2e/phone-wide/actions.spec.ts
    - e2e/phone-wide/menu.spec.ts
    - e2e/phone-wide/discussion.spec.ts
  modified:
    - client/src/components/game/phone/ActionButtons.tsx
    - client/src/styles/overlays.css
    - client/src/lib/hooks/usePillBar.ts
requirements-completed: [MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05]
completed: 2026-12-27
---

# Phase 66 Plan 24: Phone Actions, Menu and Discussion in a Browser Summary

**The ability buttons, menu, bar and discussion are measured in a real browser, after fixing a doubled wrapper and three notch problems.**

`requirements-completed` copies the plan. The requirements are not marked complete.

## Task Commits

1. Ability buttons and the doubled wrapper: `8809cfa3`
2. Menu, bar, toasts and badge, with the notch fixes: `23b34c63`
3. Reveal, discussion and Limit Break: `933abd04`
4. Lint: a browser global declared in the menu spec: `78b468f3`

## Fixes

- **Doubled wrapper (`ActionButtons.tsx`).** It drew a second `.pb-actions` inside the battle's own. The boss was 8px short and the side padding doubled.
- **Bottom sheets and the settings popover (`overlays.css`).** They used `env()` rather than `--safe-bottom` and `--safe-right`. Sideways, a centred dialog ran under the notch and the home bar.
- **Connection badge (`usePillBar.ts`).** The bar height was watched by its content box, so a turn that changed only the safe-area padding left the badge 16px off.

## Acceptance results

- `actions.spec.ts`: passes for bug-hydra and meeting-lich at six sizes.
- `menu.spec.ts`: passes at the four phone sizes and 667x325.
- `discussion.spec.ts`: passes at six sizes: four roles, split, all `?`, no team, 32 players, Limit Break.
- `phone-wide.mjs` (all parts): 15 parts passed, `tavern` failed. Its two "lobby walkthrough opens" tests also fail with this plan's three client files put back to `1653212d`, so the failure is older.
- `battle`, `overlays`, `phone-layout` specs: 12 passed, 1 skipped.
- `desktop-check.mjs --compare`: desktop unchanged.
- Full suite (commit hook): 4427 passed, 3 skipped. `npm run check`, `lint` (0 errors, 70 warnings) and `lint:names` pass.
- Screenshots at 375x667 and 667x375 are legible.

## Deviations from Plan

1. [Rule 1] `overlays.css` and `usePillBar.ts` changed, though not listed.
2. A lost socket swaps the whole app for "Connecting to Server..." (`App.tsx`), so `context.setOffline` cannot show the badge in the bar. The spec sets the state the server's shutdown warning sets.
3. "No team taking part" needs one vote and then that voter leaving the voting teams; the server refuses a reveal with no votes.
4. Set on the page, not reached in play: the silence, the Paladin's long ability name, the level up and the reveal phase. The Limit Break count is held by dropping the server's countdown ticks.
5. Commit trailer is `Claude Opus 5.6`, as the shared rules say; the model that ran is Claude Sonnet 5.6.

## For later plans

- While the connection state is `reconnecting`, the `ReconnectionStatus` banner covers the menu button and the top of the boss. It is an older, app-wide banner and was left alone.
- The tavern walkthrough failure needs an owner.
- `simple` (139s) and `tavern` (96s) are over the 90s part limit.

## Known Stubs

None.

## Self-Check: PASSED

The three specs exist, and `8809cfa3`, `23b34c63`, `933abd04` and `78b468f3` are in the log.
