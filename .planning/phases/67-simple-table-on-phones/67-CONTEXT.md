# Phase 67: Simple Table on Phones - Context

**Gathered:** 2026-12-29
**Status:** Ready for UI design and planning

<domain>
## Phase Boundary

The Simple round screen on phones (`useIsMobile`), from the first vote to the end of discussion. You can vote, see the table and, as host, run the round without scrolling, at 375x667 and 667x375, with 8 and with 16 voters.

Desktop looks the same as before. The rules for votes, reveal, finalizing and throwing don't change, and neither do server events. The lobby, ticket-complete and victory screens are not part of this phase.

</domain>

<decisions>
## Implementation Decisions

### The table and big teams
- **D-01:** **Seats shrink as people join, up to about 16 voters. Past that, each team's last visible spot becomes "+N"**, and tapping it lists everyone. This is how battle's hero line on phones works.
- **D-02:** **People who are only watching show as a small label by the table, such as "2 watching".** A tap lists their names, with the host's actions there too. The tall "Watching" box goes away on phones.
- **D-03:** **One tap on a player opens one panel:** the full name, the items to throw and, for those allowed, the host's actions below. The separate "..." buttons go away on phones. Desktop keeps both.

### Screen layout
- **D-04:** **Upright, top to bottom:** ticket line with timer and menu button, table, cards with Cast Vote, and for the host one slim row.
- **D-05:** **Sideways: the table fills the left half; the ticket, cards and Cast Vote sit on the right**, split like battle.
- **D-06:** **The ticket is one line** (title and number, such as "SIMPLE-1 1/4"), beside the timer and menu button. A tap opens a panel with the full title, description and Jira link.

### Voting and results
- **D-07:** **After voting, the cards shrink to one line** such as "You voted 5, waiting for 2", and the table grows. Tapping the line brings the cards back to change the vote. On phones this replaces Phase 57 D-11's "the deck stays open after voting"; changing a vote quietly before the reveal still works.
- **D-08:** **After the reveal, the results take the place of the cards.** The table stays put with everyone's flipped card. Below it (on the right, sideways) are two small boxes side by side, one per team, each with its result and, for the host, the choice of number, plus a Change Vote button.

### Host controls
- **D-09:** **Only the next step stays on screen:** Reveal Cards, then Advance Now or Finalize, with Nudge beside it while people are voting. End Session, the throwing switch, Settings and mute go in one menu button in the top corner, like battle.

### Follows from the answers
- Your own seat always shows, never behind "+N". Someone behind "+N" can still be thrown at and managed from the list.
- "+N" must show how the people behind it are doing (for example how many have voted), so the host knows who is missing.
- Everyone gets the menu button, since Settings and mute live there. End Session and the throwing switch show only to those who may use them.
- A spectator, or a host who only watches, has no cards. They start from the after-voting layout with the bigger table.

### Carried forward (already locked)
- Phase 66 D-13: phones only, by `useIsMobile`. Turning the phone must not lose a picked card.
- Phase 66 D-22: one gold-bordered main button on a phone. Before everyone has voted it is Cast Vote, then the host's next step.
- Phase 66 D-11 shows a countdown for the last 30 seconds; here the timer stays visible beside the ticket instead.
- Phase 57 D-01, D-02, D-35: Developers on one half and QA on the other; seats come from server seat numbers, never from list order. Shrinking may resize seats, but must not reorder them.
- Phase 57 D-10, D-16, D-20: empty outline, face-down card, flip in place, and a changed vote flips to its new value.
- Phase 57 D-28, D-29: the host's number per team, sent in one confirm; any card on the scale is allowed.
- Phase 58 D-03, D-21: greyed-out items say why, and nothing reveals who opted out of throwing.
- Phase 58 D-10: splats land on the avatar only, never on a card or name.
- Phase 64: `ListedName` for shortened names, `ignoreTapsBriefly` for buttons that close over another button, dimmed offline players, and removal of offline players by host and co-hosts in the lobby and discussion.
- Vote values never reach a client before the reveal.

### Claude's Discretion
- Exact sizes, spacing, icons, wording and animations, within 44px touch targets, safe areas and reduced motion.
- The exact number of visible seats, and how names stay readable in 16 small seats (for example beside the hero, not under it).
- Where the status line ("Pick a card to vote", "Everyone has voted") goes, and whether it joins the voted line.
- Whether the table keeps its oval shape when seats are small.
- How "no team is taking part" (one number for the whole ticket) looks in the results area.
- How the one-time throwing hint shows.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### This phase
- `.planning/ROADMAP.md` (Phase 67) - goal, success criteria, known problems
- `.planning/phases/66-mobile-screens/66-WALKTHROUGH.md` (Stop 12) - where the phase came from

### The table
- `.planning/phases/57-simple-mode-round-table/57-CONTEXT.md` - D-01 to D-35, the table's rules
- `.planning/phases/57-simple-mode-round-table/57-UI-SPEC.md` - its looks and wording
- `.planning/phases/58-throwing/58-CONTEXT.md` - throwing, opt-out, class moves
- `.planning/phases/58-throwing/58-UI-SPEC.md` - the seat popover and splats

### Phone patterns
- `.planning/phases/66-mobile-screens/66-CONTEXT.md` - D-01 to D-22
- `.planning/phases/66-mobile-screens/66-UI-SPEC.md` - sizes, menu, voted line, hero line, gold button
- `.planning/phases/64-kick-disconnected-players/64-CONTEXT.md` - offline players and removal
- `.planning/phases/64-kick-disconnected-players/64-UI-SPEC.md` - long names, double-tap protection

</canonical_refs>

<code_context>
## Existing Code Insights

### Measured today (Chromium, simulated phone, 2026-12-29)
- Host with 8 voters: the page is 1296px tall at 375x667 and 1163px at 667x375 while voting; 1486px and 1275px after the reveal.
- The host bar takes about 120px upright and 62px sideways. Sideways, no seat is fully visible without scrolling.

### Reusable Assets
- `client/src/components/game/phone/GameMenu.tsx` - the menu used by battle, lobby and results; `BattleMenu.tsx` shows how a screen fills it
- `client/src/components/game/phone/PhoneBattle.tsx` with `phone-battle.css` - one grid for both ways up, so turning the phone remounts nothing
- `client/src/components/game/phone/VotedLine.tsx`, `TicketDetails.tsx`, `EveryoneList.tsx`, `heroLineSlots.ts` - voted line, ticket panel, list of everyone, who fits before "+N"
- `client/src/components/game/ListedName.tsx`, `client/src/lib/utils/ignoreTaps.ts`
- `client/src/components/game/PlayerActionsMenu.tsx` - host actions, used by the "..." button today

### Established Patterns
- `client/src/components/game/simple/SimpleScreen.tsx` is one scrolling page for every size, with `SimpleHostBar.tsx` stuck to the bottom. `SimpleHand.tsx` holds the picked card in its own state, so remounting it loses the pick.
- `client/src/components/game/simple/table/tableGeometry.ts` holds seat positions as tested pure functions: 6 seats per side, then stools below. Its phone sizes (28px hero, 18px nameplate) are fixed.
- `client/src/components/game/simple/table/useTableLayout.ts` picks the tall or wide oval from width and screen shape.
- `client/src/components/game/simple/table/ThrowLayer.tsx` draws throws over the seats, so it must follow resized seats and "+N".
- `client/src/components/game/simple/table/finalizePicksStore.ts` holds the host's picks; keep it as the single source.

### Integration Points
- `client/src/components/game/simple/SimpleScreen.tsx` is where a phone layout would branch off.
- Browser checks: `e2e/phone-wide/simple.spec.ts`, `e2e/phone-wide/simple-16.spec.ts`, `e2e/helpers/simple-measure.ts`, `e2e/simple-table.spec.ts`, `e2e/simple-throw.spec.ts`. Several assert today's scrolling page and need to change with it.

</code_context>

<specifics>
## Specific Ideas

- The user picked from drawings that show rows of name and card on each side of a centre line, Developers left and QA right.
- Battle on a phone is the reference throughout: same menu corner, same split sideways, same voted line, same "+N".
- Acceptance is on a real phone, as in Phase 66.

</specifics>

<deferred>
## Deferred Ideas

None. The discussion stayed within the phase.

</deferred>

---

*Phase: 67-simple-table-on-phones*
*Context gathered: 2026-12-29*
