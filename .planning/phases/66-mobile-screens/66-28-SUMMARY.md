---
phase: 66-mobile-screens
plan: 28
subsystem: client
tags: [walkthrough, uat, phone, e2e]
requires:
  - phase: 66-27
    provides: the finished phone screens and the wide check
provides:
  - 66-WALKTHROUGH.md, 20 stops with the user's answers
  - final run of every check on 57e0966d
affects: [62, 67]
requirements-completed: [MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05, FIX-09]
completed: 2026-12-28
---

# Phase 66 Plan 28: Walkthrough and close Summary

The user went through all 20 stops and accepted each one, 14 to 20 being the real phone. Their changes are built, reviewed and tested.

## Changed because of the walkthrough

Every request and its outcome is in 66-WALKTHROUGH.md. The larger ones: Nudge, press-and-hold descriptions, boss rings that hit, level-up over the hero, heroes in a line on the left third, character change from the phone lobby menu, screens no longer sliding under the address bar, Tavern lights over the whole scene. The Simple table redesign became Phase 67.

## Final checks (57e0966d)

| Check | Result |
|---|---|
| `npm test` (commit hook) | 4489 passed, 3 skipped |
| `npm run check`, `npm run lint`, `lint:names`, `lint:estimation` | no errors |
| `phone-wide.mjs` | all 27 parts passed |
| `forced-boss.mjs` | all runs passed |
| `run.mjs` | 78 passed, 98 skipped (local-only specs that the two runners above switch on) |
| `desktop-check.mjs --compare` | unchanged from the reference |

## What the real phone showed

One Android phone, Chrome 159.

- Server log: joining, voting, changing character
- Screenshot: the Tavern pad sideways
- The user's word only: stop 20 (nudge, volume, locking), Revive, ability buttons, a sideways vote. Nobody joined the lobby restarted for stop 20. On simulated phones the nudge message, Revive, the ability buttons and a sideways vote pass. Locking the phone, the vibration and the volume have no browser test on a phone.
- Not tried: iPhone or Safari

## Reviews

- 66-VERIFICATION.md: 5 of 5 criteria hold in the code; open for a person: one ticket on an iPhone
- 66-REVIEW-WALKTHROUGH.md: three findings fixed, one measured and not a bug

## Left open

- CI covers avatar selection, the lobby tabs and one battle round on phones; the rest runs only locally
- 66-REVIEW.md IN-04: knockdown time after a reload on a phone whose clock is seconds off
- A host who creates a lobby from `/play` gets no Copy Invite Link or QR button (older than this phase)
- DEBT-06 stays open for desktop

The public tunnel, test server and test players are stopped. Nothing is pushed.
