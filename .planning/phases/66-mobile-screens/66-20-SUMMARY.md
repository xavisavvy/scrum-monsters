---
phase: 66-mobile-screens
plan: 20
subsystem: ui
tags: [client, phone, battle, discussion, limit-break]
requires:
  - phase: 66-05
    provides: useDiscussion
  - phase: 66-10
    provides: PhoneBattle grid, phoneArena, slot files
  - phase: 66-14
    provides: LimitBreak rendered inside the sprite box
provides:
  - "PhoneDiscussion: status row, votes list, vote grid, action row, finalize dialog"
  - "LimitBreak: countdown and combo inside the sprite box"
  - "useLimitBreak and useComboDismiss, shared with the desktop components"
  - "TeamFinalizePanel confirmVariant prop (default 'primary')"
affects: [66-21, 66-22, 66-24]
key-files:
  created:
    - client/src/lib/hooks/useLimitBreak.ts
    - client/src/lib/hooks/useComboDismiss.ts
    - client/src/components/game/phone/phone-discussion.css
    - client/src/components/game/phone/LimitBreak.test.tsx
    - client/src/components/game/phone/PhoneDiscussion.test.tsx
  modified:
    - client/src/components/game/phone/LimitBreak.tsx
    - client/src/components/game/phone/PhoneDiscussion.tsx
    - client/src/components/game/CountdownOverlay.tsx
    - client/src/components/game/ComboNotification.tsx
    - client/src/components/game/discussion/TeamFinalizePanel.tsx
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 20: Phone Reveal and Discussion Summary

**On phones the Limit Break count now plays inside the boss area, and the discussion takes the voting panel's place with votes, vote grid and one action row.**

## Task Commits

1. Limit Break: `06cbe034`
2. Discussion panel: `26cec3be`

## Acceptance results

- Count, dropping at 3 seconds, STRIKE!, combo without a count, removal after 3 seconds, reduced animations: `LimitBreak.test.tsx`. Pass.
- `ComboNotification.test.tsx` passes unedited.
- One test per action table row and per status text, tally chip then Update Vote, T-shirt points, Finalize for a split, all `?` and no team: `PhoneDiscussion.test.tsx`. Pass.
- Full suite (pre-commit): 268 files, 4353 passed, 3 skipped. `npm run check`, `lint:names` pass; `npm run lint` 0 errors, 70 warnings.
- `desktop-check.mjs --compare`: exit 0, 0 element differences.
- The check does not draw the countdown or combo, so a throwaway test rendered old and new `CountdownOverlay`, `ComboNotification` and `TeamFinalizePanel` side by side (7 countdown states, 28 combo states, gsap calls, one finalize state): identical markup.
- `phone-wide.mjs battle-shell`: passed for all three bosses.
- Throwaway browser run at six sizes: `checkLayout` empty for discussion and for count, dropping, STRIKE and combo. Votes list 169 / 99 / 265 / 93 / 88 / 101px, action row 48px, panel 397 / 327 / 493 / 321 / 316 / 277px (375x667, 667x375, 390x844, 844x390, 375x548, 667x325), matching the UI-SPEC. Screenshots at 375x667, 375x548 and 667x325 are legible.
- Wave-wide browser specs were not run (after the wave is merged).

## Deviations from Plan

1. A voter with no vote reads `No vote yet` (the UI-SPEC gives only `Your vote 5` and `Spectating`).
2. A missed combo reads `Name! 1.3x MISS`, so it does not look like a hit.
3. The auto-advance sentence shows to everyone, as on desktop; the other host sentences only with `run_round`.
4. `No team is taking part. Finalize the ticket below.` keeps the desktop wording, though the phone button is above it. Worth a copy decision.
5. Commit trailer is `Claude Sonnet 5.6`, the model that ran, not the `Opus 5.6` line in the shared rules.

## For later plans

- `LimitBreak` always renders a `sr-only` `role="status"` inside the sprite box, so `getByRole('status')` over the boss area now finds more than one. Screen readers may ignore it while the box is a button (battle); the count normally runs in reveal and discussion.
- Test ids: `discussion-panel`, `status-row`, `status-line` (short panel), `votes-list`, `tally-chip`, `vote-row`, `vote-button`, `action-row`, `limit-break`, `limit-break-line`, `limit-break-count`.
- The countdown can still be running when discussion starts.

## Known Stubs

None.

## Self-Check: PASSED

The listed files are committed in 06cbe034 and 26cec3be.
