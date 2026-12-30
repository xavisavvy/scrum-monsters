---
phase: 67-simple-table-on-phones
reviewed: 2026-12-30T07:20:00Z
depth: standard
files_reviewed: 48
files_reviewed_list:
  - client/src/components/game/PlayerActionConfirm.tsx
  - client/src/components/game/PlayerActionsMenu.tsx
  - client/src/components/game/ScoreSubmission.tsx
  - client/src/components/game/simple/SimpleHand.tsx
  - client/src/components/game/simple/SimpleHostBar.tsx
  - client/src/components/game/simple/SimpleScreen.tsx
  - client/src/components/game/simple/SimpleTicketCard.tsx
  - client/src/components/game/simple/ThrowAnnouncement.tsx
  - client/src/components/game/simple/ThrowSwitch.tsx
  - client/src/components/game/simple/phone/MoreSeat.tsx
  - client/src/components/game/simple/phone/PhoneCards.tsx
  - client/src/components/game/simple/phone/PhoneHeader.tsx
  - client/src/components/game/simple/phone/PhoneResults.tsx
  - client/src/components/game/simple/phone/PhoneRoundButtons.tsx
  - client/src/components/game/simple/phone/PhoneSeat.tsx
  - client/src/components/game/simple/phone/PhoneSimple.tsx
  - client/src/components/game/simple/phone/PhoneStatus.tsx
  - client/src/components/game/simple/phone/PhoneTable.tsx
  - client/src/components/game/simple/phone/PhoneVotedLine.tsx
  - client/src/components/game/simple/phone/PlayerPanel.tsx
  - client/src/components/game/simple/phone/PlayerRow.tsx
  - client/src/components/game/simple/phone/PlayersList.tsx
  - client/src/components/game/simple/phone/SimpleMenu.tsx
  - client/src/components/game/simple/phone/TicketPanel.tsx
  - client/src/components/game/simple/phone/WatchingButton.tsx
  - client/src/components/game/simple/phone/WatchingList.tsx
  - client/src/components/game/simple/phone/phone-controls.css
  - client/src/components/game/simple/phone/phone-header.css
  - client/src/components/game/simple/phone/phone-panels.css
  - client/src/components/game/simple/phone/phone-seats.css
  - client/src/components/game/simple/phone/phone-simple.css
  - client/src/components/game/simple/phone/phoneSeatPlan.ts
  - client/src/components/game/simple/phone/phoneView.ts
  - client/src/components/game/simple/phone/types.ts
  - client/src/components/game/simple/table/SeatAvatar.tsx
  - client/src/components/game/simple/table/SeatCard.tsx
  - client/src/components/game/simple/table/SimpleTable.tsx
  - client/src/components/game/simple/table/TableSeat.tsx
  - client/src/components/game/simple/table/ThrowLayer.tsx
  - client/src/components/game/simple/table/ThrowPicker.tsx
  - client/src/components/game/simple/table/useSeatStatus.ts
  - client/src/components/game/simple/table/useThrowItems.ts
  - client/src/components/game/simple/useSimpleAnnouncements.ts
  - client/src/components/game/simple/useSimpleHand.ts
  - client/src/components/game/simple/useSimpleRound.ts
  - client/src/components/game/simple/useThrowSwitch.ts
  - client/src/components/game/usePlayerActions.ts
  - client/src/lib/estimationScale.ts
findings:
  critical: 0
  warning: 4
  info: 1
  total: 5
status: issues_found
---

# Phase 67: Code Review Report

**Scope:** `git diff main...9f753e78 -- client`, plus the client and server code it calls.
**Depth:** standard, with cross-file checks.
**Method:** reading only. Nothing was run, so no finding has been reproduced. The 21 changed test files were not reviewed; only some test names and the double-tap browser test were read, for coverage.

## Summary

No blocker. No lost or duplicated vote, no wrong total and no leak of another player's vote was found. Two warnings are missing double-tap guards new in this phase. Two are older bugs that the phone screen inherits; they also exist on `main`.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: A double tap on a seat presses whatever the panel puts under the finger

**Classification:** WARNING
**File:** `client/src/components/game/simple/phone/PhoneSimple.tsx:137-141` (`openPanel`)
**Issue:** Closing a panel calls `ignoreTapsBriefly()`, opening one does not. The second tap of a double tap therefore lands on the new panel. `Make co-host` (`PlayerPanel.tsx:138-146`) and the throw buttons act at once, without a question.

How it fails: sideways, the panel is centred (448px wide, from about x 110 at 667x375) and lies over the seats. Worked out from the CSS, not measured: with 4 and 4 voters at 667x375, the host's `Make co-host` row is at about y 271 to 319, over the fourth QA seat (centre about 250, 293). A double tap there makes that player co-host. Higher seats can hit a throw item. Upright, with 16 voters after voting, the lowest seats are under the host's throw items. A double tap on "+N" can open a random person's panel.

`e2e/phone-wide/simple-taps.spec.ts` double-taps Cast Vote, the voted line and Reveal Cards, but no seat.

**Fix:**
```ts
const openPanel = useCallback((opened: PhonePanel) => {
  ignoreTapsBriefly();
  // ...as now
```

### WR-02: A double tap on Cancel in the End Session question can reveal the cards

**Classification:** WARNING
**File:** `client/src/components/game/simple/phone/SimpleMenu.tsx:53, 65-70`
**Issue:** Neither the menu nor the End Session question calls `ignoreTapsBriefly()` when it closes. The UI-SPEC asks for it on every sheet, and `PlayerActionConfirm` does it for its own Cancel.

How it fails: upright, Cancel is at the bottom left of the sheet, over Reveal Cards. The sheet is gone after its 200ms exit. A second tap after that sends `force_reveal`, which cannot be undone. In discussion the same spot is Change Vote.

**Fix:**
```tsx
onClose={() => { ignoreTapsBriefly(); setAsking(false); }}
```
and the same in `GameMenu`'s `onOpenChange` here when it closes. `BattleMenu` has the same gap, outside this phase.

### WR-03: After an automatic reveal, throwing stays greyed out for the whole discussion (older than this phase)

**Classification:** WARNING
**File:** `client/src/components/game/simple/table/throwEligibility.ts:38`, cause in `client/src/lib/socket/eventHandlers.ts:212-217`
**Issue:** `lobby.revealCountdown` is only cleared by `estimation:reveal_countdown` with null. On a reveal the server clears its own copy without announcing it (`EstimationManager.revealRound` calls `cancelRevealCountdown(lobbyId, false)`), and neither `votes_revealed` nor `phase_changed` clears it on the client. `getThrowReason` tests it in every phase.

How it fails: auto-reveal on, everyone votes, the countdown ends in a reveal. The items then say `Cards flipping` until the next ticket or a full resync, on desktop and in the new panel. The server would accept the throw: `ThrowManager.ts:201` looks at the countdown in battle only. The browser test for throws in discussion uses the host's reveal, so it does not see this.

**Fix:**
```ts
const counting = lobby.gamePhase === 'battle' && !!lobby.revealCountdown;
if (counting || flipLocked || !open) return 'Cards flipping';
```

### WR-04: A short disconnect in discussion takes away the vote of someone who had not voted (older than this phase)

**Classification:** WARNING
**File:** `client/src/components/game/simple/useSimpleHand.ts:100, 121-124, 187-188`
**Issue:** Whether you were there for the voting is kept in a ref. `App.tsx` replaces the whole game with "Connecting to Server..." while disconnected, so the ref is lost. `main` has the same rule, but a phone that locks its screen meets it more often.

How it fails: time runs out before you vote, and you see `Cast Vote`. The phone loses its connection for a moment. Back in discussion, `joinedLate` is true and the button is replaced by `Vote from next ticket`, although the server still has you on the reveal roster and would accept the vote. A reload does the same.

**Fix:** Keep the ticket id and player id outside the component, in a module variable, and clear it when the player becomes a spectator. That covers disconnects. A reload would also need `sessionStorage`, or the roster from the server.

## Info

### IN-01: Desktop code that only phones used

**Classification:** WARNING (lowest priority, no effect on users)
**Files and lines:**
- `client/src/components/game/simple/SimpleHostBar.tsx:63`: the `max-sm:` rule and the narrow `--left-tools` value
- `client/src/components/game/simple/SimpleTicketCard.tsx:50, 54-61`: `Show more` is `sm:hidden`, but `DesktopSimple` is never drawn under 768px
- `client/src/components/game/simple/SimpleScreen.tsx:153`: the narrow `min-h` values
- `client/src/components/game/simple/table/SimpleTable.tsx` and `TableSeat.tsx`: the `portrait` branches. `DesktopSimple` is at least 768px wide, so its table is always `wide`
- `client/src/styles/retro.css:711-717`: the 4-column hand
- `client/src/components/game/simple/SimpleHand.tsx:24-26`: `OwnHand` is used by tests only

**Fix:** Remove in a separate clean-up, with the desktop comparison run again. Not needed for this phase.

## Checked and found sound

- **Votes:** one send per vote; an unconfirmed first vote comes back once and is never sent again by itself; a late confirmation; a ticket change (the screen also remounts by ticket id); a team change clears the vote; a changed vote and a discussion re-vote; a pick survives turning the phone.
- **Round:** reveal, advance and finalize check rights and phase, and the server checks again. Totals are agreed values plus valid picks. A team without votes takes no pick. The ticket's single number belongs to its ticket.
- **Secrecy:** seats, labels, lists, "+N" and announcements read other players' votes only after the reveal. `votes_revealed` arrives just before the phase change, and nothing shows a value in between.
- **Panels:** hand-over, focus return, the open player's removal, and closing on a phase change.
- **Clean-up:** the body class, listeners, observers and root variables are removed on unmount.
- **Measuring:** the table area takes its size from outside, and equal sizes set no state, so `ResizeObserver` cannot loop. `layoutKey` changes only with the plan or the card width.
- **Keyboard:** the tap guard lets keyboard presses through; arrow keys work in the cards and the throw items.
- **Desktop:** the changes to the shared parts keep its behaviour, apart from the intended Fibonacci fallback for an unknown scale.
- **Untrusted text:** names and titles are drawn as text. The Jira link needs an http(s) base URL and has `noopener noreferrer`.

---

_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_

## Outcome (2026-12-30)

- WR-01, WR-02, WR-03: fixed in b54c9ba0, each with a test that fails without the fix.
- WR-04: left alone. It is older than this phase, affects desktop too, and needs its own change.
- IN-01: left for a separate clean-up.
