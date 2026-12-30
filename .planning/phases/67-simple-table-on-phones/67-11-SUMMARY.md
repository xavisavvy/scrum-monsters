---
phase: 67-simple-table-on-phones
plan: 11
subsystem: ui
tags: [client, layout]
requires:
  - "67-03 to 67-10: the hand hook, table, seats, throws, controls, header and panels"
provides:
  - "PhoneSimple: the phone's whole Simple screen"
  - "SimpleScreen draws PhoneSimple or DesktopSimple"
  - "e2e helpers: botSpecs with teams, isPhoneTable, tapsCount, castVote, revealCards"
affects: [67-12, 67-13]
tech-stack:
  added: []
  patterns: ["one view function (phoneView) decides what the screen shows", "one panel at a time, the next opens after the last has closed"]
key-files:
  created:
    - client/src/components/game/simple/phone/PhoneSimple.tsx
    - client/src/components/game/simple/phone/PhoneSimple.test.tsx
    - client/src/components/game/simple/phone/phone-simple.css
    - client/src/components/game/simple/phone/phoneView.ts
    - client/src/components/game/simple/phone/phoneView.test.ts
    - client/src/components/game/simple/ThrowAnnouncement.tsx
    - client/src/components/game/simple/SimpleScreen.phone.test.tsx
  modified:
    - client/src/components/game/simple/SimpleScreen.tsx
    - client/src/components/game/simple/SimpleHand.tsx
    - client/src/components/game/simple/SimpleHostBar.tsx
    - client/src/components/game/simple/phone/PhoneRoundButtons.tsx
    - client/src/components/game/simple/phone/phone-controls.css
    - client/src/components/game/simple/phone/phone-header.css
    - client/src/components/game/simple/phone/phone-seats.css
    - client/src/lib/estimationScale.ts
    - client/src/lib/estimationScale.test.ts
    - client/src/test/phoneCopy.test.ts
    - e2e/helpers/simple-table.ts
key-decisions:
  - "Desktop and phone share the vote hook at screen level, so a pick survives turning the phone"
  - "Secondary phone buttons use the mock's quiet colours, without the retro glow and lift"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 11: The Phone's Simple Screen Summary

**Phones now get their own Simple screen, with the table, the cards and every button in view without scrolling. Desktop is unchanged.**

C1 to C5 are not marked complete here: plans 12 and 13 test and walk through them.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | efdb9056 | PhoneSimple, its grid, phoneView and tests |
| 2 | a28fd56d | One branch in SimpleScreen; desktop hand and host bar without phone paths |
| 3 | 1fe07090 | Fixes after the first look, browser helpers |

## Results

- Unit suite in the last hook run: 5336 passed, 3 skipped.
- `npm run check` and `npm run lint:names` pass. `npm run lint` has 0 errors and 75 warnings.
- Desktop comparison after the last client change: "desktop is unchanged", 0 element differences. Run `2026-12-30T06-31-47-939Z-52940` in the reference folder.
- In every measured state no hero, name or card left its seat, no button text was cut and the page did not scroll. The measuring script checked this, and `checkLayout` reported nothing.
- With motion on, heroes in pairs bob about 2px and stay inside their seats.
- A voter's table keeps the same box from voted through countdown to discussion.
- A pick survives turning the phone.

## The twelve pictures

In `C:\Users\Preston\AppData\Local\Temp\claude\s\438396193625\scratchpad\look67\`, not committed. Each name exists as `-375x667.png` and `-667x375.png`:

`voting-8`, `voted-8`, `discussion-8`, `voting-16`, `voted-16`, `discussion-16`

`final-up.png` and `final-side.png` show all twelve together. The folder also has 14 and 2, 16 in one team, 16 and 16 ("+9"), T-shirt cards, a spectator, a late joiner, a watching host, the countdown and the panels.

## Fixed after looking

| Seen | Fix |
|------|-----|
| Side buttons in bright retro blue competed with the gold button | The mock's `#1a1a2e` and `#4b5563` |
| The hover glow stayed on a button after a tap | No glow or lift on these buttons |
| Card backs and open cards were too dark on the table | The mock's `#5555a0`, `#9ca3af`, `#d1d5db` |
| The ticket number stood far from its title, in white | Next to the title, `#b0b0b0` as in the mock |
| "+9" and "7 voted" read as "+97 voted" | 12px between them |
| Reveal Cards turned into Change Vote and kept the focus, so Enter would have reopened the cards | Separate elements; focus goes to the table. Tested |

Only the last fix has a unit test. The others are colours and spacing, seen in pictures.

## For the walkthrough (nothing changed)

- Long names break inside a word, such as "Katarzy / na". With three-digit cards even "Preston" breaks.
- In pairs, long names are cut to about six letters, such as "Bartho...". The players list and the panel show them in full.
- "Watching, waiting for the host" and "You voted 64, waiting for 1" take two lines at 375px.
- With uneven teams, such as 14 and 2, the small team's half is mostly empty.

## Not checked

- The connection icon. Setting the store to disconnected brings up the App's own full page "Connecting to Server...", which was there before this phase. Whether the icon can ever be seen on this screen is open.
- `Time's up. Cards revealed.` and `Pick the ticket's number` sideways. They may need three lines (48px) in a 44px row.
- A real phone, and Safari.

## For plans 12 and 13

- Call `tapsCount(page)` after opening, closing or casting: real taps are swallowed for 500 ms then.
- `botSpecs(voters, _, _, { developers, qa })` puts bots in teams and throws if the sum is wrong. The host is a Developer on top of that.
- `castVote` and `revealCards` work on the phone table; `isPhoneTable` tells which screen is up.
- `data-state`, `data-cards`, `data-viewer` and `data-watching` on `simple-screen` say what is shown.
- Turning the phone needs about 350 ms before measuring.
- Under 650px upright height the status line is hidden visually while voting, as planned.
- Plan 12 should cover the two unchecked status texts and the connection icon.

## Deviations from Plan

- `ThrowAnnouncement.tsx` was moved out of SimpleScreen so both screens can use it.
- **[Rule 1 - Bug]** `getScoringOptions` threw for settings without a known scale, now that the hook runs for the whole screen. It falls back to Fibonacci. This touched `estimationScale.ts` and one line of its test, which the plan does not list.
- Tests are in the same commits as the code and were not seen failing first.
- SimpleHostBar still has class names that only phones used. They do nothing on desktop and were left alone.

## Known Stubs

None.

## Self-Check: PASSED

The created files and the three commits exist. No picture or throwaway script is in the repo.
