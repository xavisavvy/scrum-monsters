---
phase: 66-mobile-screens
verified: 2026-12-28T07:13:58Z
status: human_needed
score: 5/5 roadmap success criteria verified in the code (criterion 5 rests partly on the user's word)
overrides_applied: 2
overrides:
  - must_have: "66-19: Experience tracking and celebrations keep working on phones, and the level-up hint says `Tap to skip`"
    reason: "The full-screen level-up is gone. A 2 second text floats over your own hero, so there is nothing to skip. The user asked for this (66-WALKTHROUGH.md stop 9)"
    accepted_by: "user"
    accepted_at: "2026-12-27T00:00:00Z"
  - must_have: "66-27, D-13: desktop matches the pictures from before the phase"
    reason: "Desktop changed on purpose: heroes start in one line from the left third, level-up over the hero, boss rings hit, Nudge in the bottom bar, ready count (66-WALKTHROUGH.md stops 9 and 13)"
    accepted_by: "user"
    accepted_at: "2026-12-27T00:00:00Z"
gaps: []
deferred:
  - truth: "At the Simple table on a phone, the cards are in view without scrolling, the host bar does not hide the table, and nameplates are 44px to tap"
    addressed_in: "Phase 67"
    evidence: "Phase 67 criteria 1, 2 and 4. The user accepted this split at stop 12"
human_verification:
  - test: "On an iPhone in Safari, play one ticket upright and sideways: vote sideways, use the ability buttons, Revive as Bard or Paladin, and open the Tavern pad"
    expected: "Submit is reachable without scrolling with the browser bars shown and hidden, and nothing sits under the notch or the home bar"
    why_human: "66-UI-SPEC.md 'Needs a real phone' names Safari. No iPhone was used, and every automated phone check is Chromium only"
suite_results: "recorded in 66-28-SUMMARY.md by the orchestrator; not run by the verifier"
---

# Phase 66: Mobile Screens Verification Report

**Phase Goal:** Players can comfortably play a whole game on a phone, upright and sideways
**Verified:** 2026-12-28 UTC (HEAD 0d2587b0, branch `feat/66-mobile-screens`, compared with `origin/main`)
**Status:** human_needed
**Re-verification:** No, initial verification

The phone screens exist, are mounted for every phone without a preview flag, and hold the decisions. I found no gap that blocks the goal. The status is `human_needed`, not `passed`, for one reason: the phase's own acceptance list names Safari, and no iPhone was tried.

**Condition met:** the final run on 57e0966d passed; results in 66-28-SUMMARY.md.

## Goal Achievement

### Observable Truths (roadmap success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | At 375x667 and 667x375 nothing covers a control, the boss's name, the HP bar, the ticket or the vote buttons | VERIFIED (code; the browser proof is the orchestrator's run) | `BattleScreen.tsx:110` mounts `PhoneBattle` or `DesktopBattle`, never both. `phone-battle.css` gives header, boss, heroes, panel, actions, voted line and bar their own grid areas in both orientations. `e2e/helpers/layout-checks.ts` measures overlap, covered centres, 44px targets, safe areas, page scroll and clipped text; `e2e/phone-layout.spec.ts` plants a fault for each rule. Accepted exceptions are listed below. |
| 2 | The boss is visible during battle, both ways up | VERIFIED | `PhoneBossArea` is rendered in every battle state (`PhoneBattle.tsx`), and its row is `minmax(96px, 1fr)` or taller in every grid. Check 8 fails when it is under 96px or covered by anything not on the allowed list. |
| 3 | Each boss warning shows once, clear of the buttons | VERIFIED | `WarningLine.tsx` picks one text for a fixed 16px line under the HP bar. The older copy, `BossStatusStrip`, is mounted only by `DesktopBattle` (`BattleScreen.tsx:408`). |
| 4 | Phones show no keyboard hints | VERIFIED | `phoneCopy.test.ts` follows every import from what a phone mounts and bans key and click wording; I ran it and it passes. Its three allowed texts are desktop-only and each names a test of the phone wording. The rotate prompt's code is gone. |
| 5 | Lobby, voting, reveal, discussion and end screens pass the same checks, and the user accepts them on a real phone | VERIFIED, with limits | Specs exist for each screen in `e2e/phone-wide/`. All 20 walkthrough stops are accepted. See "What the real phone showed". |

**Score:** 5/5 verified in the code.

### What the real phone showed

One Android phone with Chrome 159.

| Evidence | Covers |
|----------|--------|
| Server log | Joining, voting, a character change |
| Screenshot from the phone | The Tavern pad sideways, clear of the cutout |
| The user's word ("all worked", stop 20); simulated phones cover these except locking and vibration | Revive, the round ability buttons, a vote sent sideways, locking during a vote, nudge sound and vibration |
| Nothing | iPhone, Safari |

### Decisions

| Decision | Status | Evidence |
|----------|--------|----------|
| D-01, D-02 | Holds | Grid areas for `voting`, upright and sideways; the panel height is worked out from the number of vote rows |
| D-03, D-11 | Holds | `VotedLine.tsx`; the countdown in `VotePanel.tsx` shows under 30 s and only to someone who can still vote |
| D-04 | Holds | No `RotateDevice` or `useOrientation` left in `client`, `e2e` or `scripts` |
| D-05, D-16 | Holds | `PhoneDiscussion` is in the panel area. `LimitBreak` is inside the sprite box; the full-screen `CountdownOverlay` and `ComboNotification` are desktop only |
| D-06 | Holds | `HeroLine` has its own grid row. Battle mounts no pad |
| D-07 | Holds | One attack path, `PhoneBossArea` to `PhoneCombat`, limited to `gamePhase === 'battle'`. A touch beside the box is refused |
| D-08 | Holds | `ActionButtons` only in state `voted`. Press and hold for a description was added at stop 6 |
| D-09 | Holds | `useReviveByTap.ts`: Bard and Paladin, any distance, own words for a refusal |
| D-10, D-12 | Holds | `BattleMenu.tsx` has every row listed; `PhoneBar.tsx` is one 48px line |
| D-13 | Holds for phone detection; desktop part overridden | `useIsMobile` keeps the same query and is right on the first render. Desktop changed at the user's request |
| D-14 | Holds | See criterion 3 |
| D-15 | Holds | `BossIntroCard` is still mounted in `GamePage` for both layouts |
| D-17, D-18 | Holds | `PhoneLobby.tsx`: four tabs and a bar in its own grid row; the hidden Tavern tab is `inert` |
| D-19 | Holds | `AvatarSelection.tsx` with `AvatarGrid`. "Change character" was added at stop 17, and the server allows it only in the lobby |
| D-20, D-22 | Holds | One `phone-primary` button per end screen; Abandon Quest in the menu |
| D-21 | Holds as scoped | Overlap fixes only; the redesign is Phase 67 |

### Plan must-haves

The 28 plans list 104 truths. I checked the ones behind the criteria and decisions above against the code. Truths about browser measurements rest on the recorded runs. Two are overridden (see frontmatter).

Of the artifacts, only `phoneLayout.ts` (66-07) is missing, because 66-26 removed the preview flag as planned. The checking tool also reported failures that are not real:

- It could not read patterns such as `useShots\\(`. I confirmed those links by search.
- `voting`, `combat`, `actions`, `discussion` and `simple` specs lack the word `checkLayout` because they call it through `checkAt` and `simple-measure.ts`. The exception is `combat.spec.ts`, which checks taps only.
- 66-14 names `usePhoneLayout`, which 66-26 replaced with `useIsMobile`.

### Requirements Coverage

| Requirement | Status | Evidence |
|-------------|--------|----------|
| MOBL-01 | SATISFIED | Criterion 1 |
| MOBL-02 | SATISFIED | Criterion 2 |
| MOBL-03 | SATISFIED | Criterion 3 |
| MOBL-04 | SATISFIED | Criterion 4 |
| MOBL-05 | SATISFIED on the user's acceptance | Criterion 5, Android only |
| FIX-09 | SATISFIED | `Lobby.tsx:2157-2169` places `Dpad` and `ActionPad` in the Tavern tab; seen sideways on the phone |

### Review findings (66-REVIEW.md)

| Finding | State in the code |
|---------|-------------------|
| CR-01 lost vote | Fixed: `useVoteSubmission.ts` gives the deck back after 3 s and keeps the pick |
| WR-01 old vote shown | Fixed: `useDiscussion.ts` reads the vote from the lobby |
| WR-02 Space in the lobby | Fixed: `Lobby.tsx` leaves Space to a control with visible keyboard focus |
| IN-01, IN-02, IN-05 | Fixed |
| IN-03 nudge and Revive while disconnected | Not changed, on purpose. Confirmed: `App.tsx:186` replaces the game with "Connecting to Server...". Until the app notices a dead line, the buttons can still look as if they worked |
| IN-04 knockdown time after a reload | **Still open**, on purpose. Needs a phone clock seconds off and a reload during a knockdown |

### Tests I ran

Eleven single Vitest files, all passing (152 tests): `phoneCopy`, `useVoteSubmission`, `useDiscussion`, `useReviveByTap`, `PhoneBattle`, `WarningLine`, `HeroLine`, `ActionButtons`, `PhoneLobby`, `PhoneCombat`, and `server/gameState.playerHp`. No browser test, build or full suite.

### Anti-Patterns

No TODO, FIXME, XXX or stub in the code this phase added. The skipped specs are the local-only ones, which `scripts/e2e/phone-wide.mjs` turns on. CI runs `e2e/phone-layout.spec.ts`: avatar, lobby tabs and one battle round. Revive, the menu, end screens after the first ticket and the browser-bar check run only locally, so CI would not catch a break there.

### Accepted exceptions to criterion 1

- Sideways, an emote from behind `+N` covers part of the vote panel for 3.5 s. Taps pass through (stop 7).
- Simple table: nameplates are 18px tall and skipped by the 44px check, and the page scrolls under the host bar (stop 12, Phase 67).

## Warnings (none blocks the goal)

1. **Later code had no review.** 66-REVIEW.md ends at `326ca6a5`. Commits after it changed the battle start line, boss ring hits, level-up, press and hold, character change (with a server rule), page height and the Tavern lights. I read most of that diff and found no fault, but that is not a full review.
2. **FIX-09 is in two phases.** `ROADMAP.md:583` and Phase 62's criterion 2 still list it, `ROADMAP.md:678` does not list it for Phase 66, and REQUIREMENTS.md maps it to Phase 66 as complete. Phase 62 would plan it again.
3. **66-VALIDATION.md was never updated.** Every row still says `pending`.
4. **More than 12 heroes overlap on desktop.** `heroSpot.ts` has 12 places and repeats them, so the 13th player starts on top of the first. Lobbies allow 32. Phones are not affected.

## Human Verification Required

### 1. One ticket on an iPhone in Safari

**Test:** Play one ticket upright and sideways. Vote while sideways, use the ability buttons, revive someone as Bard or Paladin, and walk in the Tavern tab.
**Expected:** Submit is reachable without scrolling, with the browser bars shown and hidden. Nothing sits under the notch or home bar.
**Why human:** The UI-SPEC's phone list names Safari, and the automated checks are Chromium only. This would also give direct evidence for the battle parts that now rest on the user's word.

If the user accepts shipping without an iPhone check, record that here and the status becomes `passed`, provided the final run is green.

---

_Verified: 2026-12-28 UTC_
_Verifier: Claude (gsd-verifier)_
