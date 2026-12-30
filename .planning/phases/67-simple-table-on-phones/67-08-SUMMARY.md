---
phase: 67-simple-table-on-phones
plan: 08
subsystem: client
tags: [client, voting]
requires: ["67-02"]
provides:
  - "PhoneStatus, PhoneCards, PhoneVotedLine, PhoneResults, PhoneRoundButtons (simple/phone/)"
  - "selectRevealing (simple/phone/PhoneVotedLine.tsx)"
affects: [67-11, 67-12]
tech-stack:
  added: []
  patterns: ["parts take hand and round as props, and send only through them"]
key-files:
  created:
    - client/src/components/game/simple/phone/PhoneCards.tsx
    - client/src/components/game/simple/phone/PhoneVotedLine.tsx
    - client/src/components/game/simple/phone/PhoneStatus.tsx
    - client/src/components/game/simple/phone/PhoneResults.tsx
    - client/src/components/game/simple/phone/PhoneRoundButtons.tsx
    - client/src/components/game/simple/phone/PhoneVoting.test.tsx
    - client/src/components/game/simple/phone/PhoneResults.test.tsx
    - client/src/components/game/simple/phone/phone-controls.css
  modified: []
key-decisions:
  - "Nothing is gold during the countdown, as in the mockup: there is no next step to take"
  - "The main button's label steps down from 16px to 14 and 12 by its own container's width"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 08: Cards, Results and the Next Step Summary

**The five parts below the phone's table exist with the planned props and test ids: vote cards, voted line, status line, result boxes with the host's number, and one row with the round's next step.**

C1 is not marked complete: no screen mounts these parts before plan 11.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 596c0fd0 | PhoneCards, PhoneVotedLine, PhoneStatus |
| 2 | the commit that adds this file | PhoneResults, PhoneRoundButtons |

Each task is one commit with its tests, because every commit of this wave has to be green.

## Results

- Unit tests of `simple/`, `npm run check`, `npm run lint` (0 errors) and `npm run lint:names` pass. The hook ran the whole unit suite for each commit.
- **Not checked:** how it looks. No browser ran, so sizes, label steps, the pulse, the sideways stacking and the cup's colour are CSS that nobody has seen yet.

## Deviations from Plan

- `ignoreTapsBriefly` is also called by Advance Now and Finalize, because the next ticket's buttons take their place, and when clearing a pick makes its button go away (T-67-23).
- Up and down arrows move between the card rows, besides left and right.
- `@testing-library/user-event` is not installed. The double-tap tests use `fireEvent.click` with `detail: 1`, which the guard treats as a real tap.

## For plan 11

- **Padding:** every part brings its own: 8px at the sides (4px on the left sideways), 4px above cards and results, 8px around the round buttons, and 8px below a part that is `lowest`. The area around them should add none, and no gap.
- **Low screens:** PhoneCards can shrink (`min-height: 0`) and its grid then scrolls. That needs a parent with a limited height: a flex column, or a grid row that may shrink.
- `phone-status` is plain centred text without a height; the status area sets that, and hides it.
- PhoneResults renders nothing outside discussion, since statuses computed earlier could hold votes.
- The countdown line is a `<p>`, not the button. If the button had focus when the countdown starts, focus falls to the body.
- With no online voter at all, the watching line still says `everyone is in` or `waiting for the host`; the UI-SPEC has no text for that case.
- `selectRevealing` answers "countdown, reveal or scoring" without reading the clock.

## Self-Check: PASSED

The eight files and commit 596c0fd0 exist.
