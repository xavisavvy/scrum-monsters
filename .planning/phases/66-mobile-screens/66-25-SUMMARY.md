---
phase: 66-mobile-screens
plan: 25
subsystem: ui
tags: [client, combat, revive, mobile]
requires: ["66-03", "66-14", "66-16"]
provides:
  - "useReviveByTap, reviveTag and claimReviveRefusal"
  - "the Revive tag in the hero line and the party list"
  - "DownedOverlay compact"
key-files:
  created:
    - client/src/lib/hooks/useReviveByTap.ts
    - client/src/lib/hooks/useReviveByTap.test.ts
    - e2e/phone-wide/revive.spec.ts
  modified:
    - client/src/components/game/phone/HeroPlace.tsx
    - client/src/components/game/phone/HeroLine.tsx
    - client/src/components/game/phone/EveryoneList.tsx
    - client/src/components/game/phone/PhoneBossArea.tsx
    - client/src/components/game/phone/phone-heroes.css
    - client/src/components/game/DownedOverlay.tsx
    - client/src/pages/GamePage.tsx
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 25: Phone Revive Summary

**A Bard or Paladin on a phone revives a fallen teammate with one tap, from the hero line or the party list, and your own knockdown is a small banner at the top of the boss.**

MOBL-01, MOBL-02 and MOBL-05 are not marked complete.

## Task Commits

1. Rules of the tag: `7482e88b`
2. Tags, list and banner: `a50fd9dc`
3. Browser spec (and one line of list CSS): `33effb3d`

## Acceptance results

- Every line of the behavior block is a test in `useReviveByTap.test.ts` (26 tests). "Any other error shows as today" is tested on `claimReviveRefusal`; GamePage has no test of its own.
- No event or field added to `shared/gameEvents.ts`.
- `HeroLine.test.tsx` covers the button name, one event per tap, Enter and Space, the focus rule and the list button. `DownedOverlay.test.tsx` covers the compact banner; its older cases are unedited.
- `node scripts/e2e/phone-wide.mjs revive`: 3 passed. One test revives two heroes through the real server, forces a refusal, waits out the 3 seconds, taps the same hero again, then checks the next ticket has four standing heroes, no tag and no banner.
- `phone-wide.mjs heroes combat`: passed.
- `desktop-check.mjs --compare`: exit 0, desktop unchanged.
- Full suite (commit hook): 4475 passed, 3 skipped. `npm run check`, `lint` (0 errors, 70 warnings) and `lint:names` pass.
- Screenshots of the new states, upright and sideways, are legible.
- The wave-wide browser run is left for after the merge.

## Deviations from Plan

1. The Revive button is the existing `hero-place` div with `role="button"`, not a `<button>` element. Swapping elements would redraw the sprite and replay its death when Healing starts.
2. `claimReviveRefusal` shows the phone's toast itself; GamePage only skips its own. The toast fix from `e6f23d69` is untouched.
3. The `Reviving {name}` announcement lives in HeroLine, so heroes behind `+N` are announced too.
4. [Rule 1] In the party list, "100 of 100 HP" wrapped and cut "Raider 6" to "Raider...". It is now 12px on one line.
5. The size checks inject the down, Out and Healing states on the page, because a real knockdown lasts 10 seconds. The refusal is forced by holding back server messages while a Paladin bot starts the channel first.
6. Commit trailer is `Claude Sonnet 5.6`, the model that ran, not the `Opus 5.6` line in the shared rules.

## For later plans

- The refusal toast covered only the top of the boss at 375x667 and 667x375, and did not get in the way of a second tap. It was not tried at the compact sizes.
- Winning a ticket in a spec can raise the full-screen level-up celebration; wait for it before `checkAt`.
- Seen, not changed: when you are down, your own gold outline crosses your `Down` tag (from 66-16).
- A reload during a channel shows the old tag until the next progress event; a tap then is refused (research A4).

## Known Stubs

None.

## Self-Check: PASSED

The three new files exist, and `7482e88b`, `a50fd9dc` and `33effb3d` are in the log.
