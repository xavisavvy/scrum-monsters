---
phase: 67-simple-table-on-phones
plan: 14
subsystem: ui
tags: [review, walkthrough, phone]
requires:
  - "67-13: browser specs of the phone screen"
provides:
  - "The reviewed phone screen of the Simple table, accepted by the user on a real phone"
affects: []
key-decisions:
  - "The user accepted stops 1 to 3 and 9; stops 4 to 8 were checked by Claude at the user's request"
requirements-completed: [C1, C2, C3, C4, C5]
completed: 2026-12-30
---

# Phase 67 Plan 14: Full Run, Review and Walkthrough Summary

**The user accepted the phone screen of the Simple table on an Android phone.**

## Results

- 5345 unit tests, type check, lint (0 errors) and names check pass.
- 17 groups of phone tests pass in Chromium. The desktop comparison ends with "desktop is unchanged".
- simple-table, simple-throw and remove-offline-player: 48 passed in Chromium; Firefox 45 passed, 2 skipped, 1 failed.
- The Firefox failure: a joiner's page stayed on the character screen though the server had saved the choice.
  It passed 6 of 6 when repeated. The code involved is older than this phase; a separate session looks into it.
- No server file, shared event or dependency changed.

## Fixed

- Review (b54c9ba0): a double tap could press what a panel opened over; closing the menu had no guard; throws
  stayed blocked after an automatic reveal (desktop too).
- Walkthrough: the text for a watcher when every voter is offline (7fc9a308); one letter alone on a line, the
  "+9" label, "Offline" in the list after the reveal, two status texts, the last menu row sideways (abcffac6,
  "polish the phone's Simple table after the walkthrough").

## The eight conflicts of 67-RESEARCH.md section 7

| # | Solved in |
|---|-----------|
| 1 a team where nobody voted | `phone/PhoneResults.tsx` |
| 2 an unconfirmed first vote | `useSimpleHand.ts` |
| 3 the pulse past the edge | `phone/PhoneRoundButtons.tsx`, `phone/phone-controls.css` |
| 4 the ticket's one number | `phone/PhoneSimple.tsx` |
| 5 "joined late" is a guess | kept as on desktop, see below |
| 6 votes read twice | kept, as the research suggests |
| 7 the status line under 650px | `phone/phone-simple.css` |
| 8 phases reveal and scoring | `phone/PhoneVotedLine.tsx` (`selectRevealing`) |

## Left open

- WR-04 of the review, older and on desktop too: someone who had not voted and reconnects during the discussion is
  told to wait for the next ticket, though the server would accept the vote.
- IN-01: phone-only leftovers in the desktop code, harmless.
- Not tested: Safari, VoiceOver.
