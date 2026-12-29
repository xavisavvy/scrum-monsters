---
phase: 66-mobile-screens
plan: 22
subsystem: testing
tags: [e2e, playwright, phone, battle]
requires:
  - phase: 66-14 to 66-20
    provides: all parts of the phone battle
provides:
  - "e2e/phone-wide/voting, heroes, combat and combat-shots specs"
  - "e2e/helpers/phone-battle.ts: lobby, raider bots, checkAt, dropRingShots"
affects: [66-24, 66-25, 66-26]
key-files:
  created:
    - e2e/phone-wide/voting.spec.ts
    - e2e/phone-wide/heroes.spec.ts
    - e2e/phone-wide/combat.spec.ts
    - e2e/phone-wide/combat-shots.spec.ts
    - e2e/helpers/phone-battle.ts
  modified:
    - client/src/components/game/phone/PhoneBossArea.tsx
    - client/src/components/game/phone/PhoneBossArea.test.tsx
    - client/src/styles/overlays.css
requirements-completed: [MOBL-01, MOBL-02, MOBL-03, MOBL-05]
duration: 35min
completed: 2026-12-27
---

# Phase 66 Plan 22: Phone Voting, Heroes and Attacking in a Browser Summary

**Voting, the hero line and tap to attack hold in a real browser with all battle parts together, after two fixes the measurements found.**

`requirements-completed` copies the plan. The requirements are not marked complete.

## Task Commits

1. Voting and the notch fix: `9fe24986`
2. Heroes: `5d7d3e9b`
3. Tap to attack and the stray-shot fix: `d27a1090`
4. Split of the combat spec: `40eb3d81`

## Fixes

- **Stray shot (`PhoneBossArea.tsx`).** Chromium's touch adjustment hands the sprite box a finger that lands just beside it. A tap on the warning line fired a shot (`player_projectile`, no `attack_boss`). A press whose point is outside the box is now ignored. A unit test covers it.
- **Sheet close button under the notch (`overlays.css`).** At 390x844 with a notch, Ticket details grew to within 24px of the top and its close button sat 17px inside the safe area. Bottom sheets and large popovers under 640px now subtract `--safe-top` from their maximum height. This applies to every dialog on a phone. `--safe-top` is 0 on desktop.

## Acceptance results

- `voting.spec.ts`: passes at six sizes. Panel within 1px of the budget (296, compact 268 at 375x548 and 667x325), no vote grid scroll. Also T-shirt sizes, countdown, voted, unknown after a reload, spectator, a turn keeping the picked value, details fitting and closing at phase change. The shot counter reads 1 before it is used to show that vote and Submit taps add nothing.
- `heroes.spec.ts`: passes for 1, 4, 8, 32 players, voting and voted, with the `+N` list opened, and for 32 with three down.
- Desktop position: passes at 1280x720 and 1920x1080 for index 0 and 9. Runs measured 140 to 194px up and 0.23 to 0.70 across. `phoneHeroSpot` is unchanged.
- `combat.spec.ts`: passes at four sizes before and after voting: five taps in the box each send one shot and one attack and lower boss health; other taps send nothing; reveal and discussion send nothing; a turn after a tap and the Enter key work.
- `combat-shots.spec.ts`: the desktop page starts the phone shot at that hero; a shot and a bubble from behind `+N` start at the button; bubbles stay on screen.
- `phone-wide.mjs battle-shell voting heroes combat end-screens`: all passed (before the combat split). `phone-layout`, `battle`, `overlays` specs: 12 passed, 1 skipped. `desktop-check.mjs --compare`: exit 0, 0 element differences. `npm run check`, `lint` (0 errors, 70 warnings), `lint:names` and the commit-hook test suite pass.
- Screenshots of voting, countdown, voted, spectator and 32 players at 375x667 and 667x375 are legible.

## Deviations from Plan

1. [Rule 1] The two fixes above are in files the plan does not list.
2. New helper `e2e/helpers/phone-battle.ts` and a fourth spec, `combat-shots.spec.ts`, because the combat spec passed 90 seconds.
3. Boss ring shots are dropped on their way to the phone in the combat specs, and no spec counts hits or health lost. That balance decision is waiting for the user. `PhoneCombat.tsx` and `useIncomingShots.ts` are untouched.
4. The voted state in `heroes.spec.ts` is set on the store, so that a lone player is not revealed.
5. Commit trailer is `Claude Opus 5.6`, as the shared rules say; the model that ran is Claude Sonnet 5.6.

## For later plans

- A toast rests over the top of the sprite box and takes taps there. A spec that taps the boss must wait for toasts, with the mouse moved away first.
- Retro buttons ease into a new height after a turn; wrap size checks in `toPass`.
- The hero line follows a turn one frame later; read who is in it after `checkAt`.
- Only heroes in the lobby when the battle starts can be downed.
- Balance note: in one long run the desktop player of a 12-player lobby was knocked down, probably by ring shots. 66-17 measured 0 ring hits on a standing desktop player.
- Sideways, a bubble from behind `+N` can reach a little over the vote panel. It takes no taps.
- `combat.spec.ts` took 76 to 104 seconds depending on machine load.

## Known Stubs

None.

## Self-Check: PASSED

The created files exist, and `9fe24986`, `5d7d3e9b`, `d27a1090` and `40eb3d81` are in the log.
