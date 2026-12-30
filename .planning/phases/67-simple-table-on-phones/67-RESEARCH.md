# Phase 67: Simple Table on Phones - Research

**Researched:** 2026-12-29
**Domain:** React client only (layout, shared hooks, browser tests). No server work.
**Confidence:** HIGH for code facts (read in this session), MEDIUM for the plan split, LOW for iOS Safari

Unless a line says otherwise, facts are `[VERIFIED: codebase]` at the file and line given. Guesses are marked `[ASSUMED]`.
Short paths: `simple/` = `client/src/components/game/simple/`, `table/` = `simple/table/`, `phone/` = `client/src/components/game/phone/`, `hooks/` = `client/src/lib/hooks/`.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** **Seats shrink as people join, up to about 16 voters. Past that, each team's last visible spot becomes "+N"**, and tapping it lists everyone. This is how battle's hero line on phones works.
- **D-02:** **People who are only watching show as a small label by the table, such as "2 watching".** A tap lists their names, with the host's actions there too. The tall "Watching" box goes away on phones.
- **D-03:** **One tap on a player opens one panel:** the full name, the items to throw and, for those allowed, the host's actions below. The separate "..." buttons go away on phones. Desktop keeps both.
- **D-04:** **Upright, top to bottom:** ticket line with timer and menu button, table, cards with Cast Vote, and for the host one slim row.
- **D-05:** **Sideways: the table fills the left half; the ticket, cards and Cast Vote sit on the right**, split like battle.
- **D-06:** **The ticket is one line** (title and number, such as "SIMPLE-1 1/4"), beside the timer and menu button. A tap opens a panel with the full title, description and Jira link.
- **D-07:** **After voting, the cards shrink to one line** such as "You voted 5, waiting for 2", and the table grows. Tapping the line brings the cards back to change the vote. On phones this replaces Phase 57 D-11's "the deck stays open after voting"; changing a vote quietly before the reveal still works.
- **D-08:** **After the reveal, the results take the place of the cards.** The table stays put with everyone's flipped card. Below it (on the right, sideways) are two small boxes side by side, one per team, each with its result and, for the host, the choice of number, plus a Change Vote button.
- **D-09:** **Only the next step stays on screen:** Reveal Cards, then Advance Now or Finalize, with Nudge beside it while people are voting. End Session, the throwing switch, Settings and mute go in one menu button in the top corner, like battle.

**Follows from the answers**
- Your own seat always shows, never behind "+N". Someone behind "+N" can still be thrown at and managed from the list.
- "+N" must show how the people behind it are doing (for example how many have voted), so the host knows who is missing.
- Everyone gets the menu button, since Settings and mute live there. End Session and the throwing switch show only to those who may use them.
- A spectator, or a host who only watches, has no cards. They start from the after-voting layout with the bigger table.

**Carried forward (already locked)**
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

### Deferred Ideas (OUT OF SCOPE)
None. The discussion stayed within the phase.
</user_constraints>

The approved 67-UI-SPEC.md now settles the discretion items. No requirement IDs exist for this phase (ROADMAP says TBD). The five success criteria are called C1 to C5 below.

## Summary

Everything the UI-SPEC asks for can be built in the client with events and data that exist today. The work is mostly separation: today the vote rules live inside `SimpleHand`, the host's rules inside `SimpleHostBar`, and the player rules inside `PlayerActionsMenu`, each mixed with desktop markup. Move that logic into hooks first, with desktop markup unchanged, then build the phone screen on the same hooks.

The two riskiest parts are `ThrowLayer` and the tests. `ThrowLayer` re-measures only when its parent changes size; the phone root never does when the table grows or seats are re-planned, so it needs an extra signal. And at least seven test files or scripts drive the old phone page, several of them in CI.

**Primary recommendation:** call one `useSimpleHand()` in `SimpleScreen` above a single `useIsMobile` branch, give the phone its own grid in `simple/phone/`, and lay seats out with a pure `phoneSeatPlan.ts` that returns pixel boxes.

## Architectural Responsibility Map

| Capability | Primary tier | Secondary | Why |
|------------|-------------|-----------|-----|
| Layout, seats, panels, "+N" | Browser | - | Pure presentation |
| Vote state before confirmation | Browser | API confirms the first vote | Server announces only first votes (EstimationManager.ts:868-885) |
| Reveal, finalize, advance, remove | API (unchanged) | Browser hides buttons | Server re-checks permissions |
| Staged picks | Browser (`finalizePicksStore`) | - | Client only by design (finalizePicksStore.ts:1-6) |
| Throw result, opt-out | API (unchanged) | Browser draws it | ThrowManager.ts:96-140 decides |

## Project Constraints (from CLAUDE.md)

- The app is **ScrumMonsters**; `npm run lint:names` blocks the retired name.
- Tests sit beside the source (`*.test.tsx`), Vitest with happy-dom. Aliases `@` and `@shared`.
- Conventional Commits. PR titles accept only the scopes auth, game, ui, api, db, infra, deps, ci.
- Checks: `npm run check`, `npm run lint`, `npm test`. A push to `main` deploys.

## Standard Stack

Nothing to install. In use: React ~19.3.1, framer-motion ^15.0.2, `@radix-ui/react-dialog` ^1.1.2, zustand ^5.1.0, lucide-react ^1.88.0, Vitest ^5.1.2, Playwright ^1.65.2 (package.json). **Package Legitimacy Audit:** not applicable, no packages added.

## 1. Reuse, extract, build

### Reuse as is

| Piece | Where | Note |
|-------|-------|------|
| `GameMenu`, `MenuButton`, `MenuRow`, `SoundRow`, `SettingsRow`, `HelpRows`, `MenuDivider` | phone/GameMenu.tsx:45-195 | `closeFirst` opens a second dialog after focus is back; `closeKey` closes on phase change |
| `NudgeButton compact` | Nudge.tsx:28 | Hides itself when nobody else is missing; the caller hides it during the countdown |
| `AbandonQuestModal` + `END_SESSION_MODAL` | SimpleHostBar.tsx:181-191 | Same call from the menu |
| `useVotingTimeLeft`, `formatTimeLeft` | hooks/useVotingTimeLeft.ts | Gives `4:12`; null when the timer is off |
| `useRevealCountdown` | hooks/useRevealCountdown.ts | Renders its caller 4 times a second while active: read it in small components |
| `usePhoneToastArea`, `ignoreTapsBriefly`, `RoleBadge` rules, `TicketTitleLink` | as named | `TicketTitleLink` has the safe Jira check (SimpleTicketCard.tsx:32-36) |
| `finalizePicksStore` helpers, `describeTeamResult`, `formatVoteSpread`, `voteLabel`, `finalizeStoryPoints` | table/finalizePicksStore.ts, shared/ | `finalizeStoryPoints(statuses, picks)` is the total in `Finalize 11` |
| `getFlipRanks`, `getFlipDelayMs` | table/tableGeometry.ts:133-142 | Rank is by x, then y, as today |
| `getThrowReason`, `hasVoted`, `throwStore`, `Splat`, `OutcomeMark`, `ClassMoveFx` | table/ | Unchanged |

### Extract, so both layouts share the logic (desktop markup stays the same)

| New module | Taken from | Consumers after |
|------------|-----------|-----------------|
| `simple/useSimpleHand.ts` | SimpleHand.tsx:55-180: `selected`, `voted`, `pendingFirst`, `pendingDisc`, `sawBattleFor`, options, `pick`, `confirm`, `joinedLate` | `SimpleHand`, phone cards, voted line |
| `simple/useSimpleRound.ts` | SimpleHostBar.tsx:51-80 and the emits at 129, 146, 162: permissions, counts, statuses, valid picks, `reveal`, `advance`, `finalize`, total | `SimpleHostBar`, phone host row and results |
| `simple/useThrowSwitch.ts` | ThrowSwitch.tsx:14-36 (sends **all** settings, saves only this choice) | `ThrowSwitch`, phone menu row |
| `simple/useSimpleAnnouncements.ts` | SimpleScreen.tsx:152-189 | Both screens |
| `table/useThrowItems.ts` | ThrowPicker.tsx:27-54 (reason, `throwItem`, toast, cooldown, hint dismissal) | `ThrowPicker`, player panel |
| `game/usePlayerActions.ts` and `game/PlayerActionConfirm.tsx` | PlayerActionsMenu.tsx:116-131 (rules), 133-161 and 182-198 and 262-295 (dialog, "back online" close, wording) | `PlayerActionsMenu`, player panel |
| `table/SeatAvatar.tsx` | TableSeat.tsx:111-141, keeping every `data-testid` | `TableSeat`, phone seat, list rows |
| `table/useSeatStatus.ts` | SimpleTable.tsx:56-94 (15 s dimming, bob pause) | `SimpleTable`, phone table |

`SeatCard` has fixed sizes (`w-8 h-11` or `w-10 h-14`, SeatCard.tsx:114). Add a third size, `fill` (`w-full h-full`), so the phone seat's wrapper sets 28x32, 28x40 or 40 wide. Its flip counters live in refs, so **a remounted card loses its flip** (SeatCard.tsx:94-112).

### Build new, in `simple/phone/`

| New file | Closest analog |
|----------|----------------|
| `PhoneSimple.tsx`, `phone-simple.css` (root and grid) | phone/PhoneBattle.tsx, phone-battle.css:13-72 |
| `phoneSeatPlan.ts` and test (pure: shapes, places, "+N", boxes, name cutting) | phone/heroLineSlots.ts, table/tableGeometry.ts |
| `PhoneTable.tsx`, `PhoneSeat.tsx`, `MoreSeat.tsx` | phone/HeroLine.tsx:66-159 (measures itself), table/TableSeat.tsx |
| `PhoneHeader.tsx` (ticket button, timer), `WatchingButton.tsx` | phone/VotePanel.tsx:16-56 (announces 30 s once), TimerDisplay.tsx |
| `PhoneCards.tsx` | phone/VotePanel.tsx:59-100 |
| `PhoneVotedLine.tsx` | phone/VotedLine.tsx (its `ownUncounted` fix at 17-19 is needed too) |
| `PhoneResults.tsx`, `PhoneRoundButtons.tsx` | table/TeamHalfResult.tsx, phone/PhoneDiscussion.tsx |
| `SimpleMenu.tsx` | phone/BattleMenu.tsx, phone/ResultsMenu.tsx |
| `PlayerPanel.tsx`, `PlayersList.tsx`, `WatchingList.tsx` | phone/EveryoneList.tsx |
| `TicketPanel.tsx` | phone/TicketDetails.tsx |

**Do not reuse** `useVoteSubmission` (no break card, clears the pick differently, other toast text, useVoteSubmission.ts:46-53), `VotedLine`, `TicketDetails` or `EveryoneList` directly: they need `usePhoneArena`, which throws outside `PhoneBattle` (phoneArena.ts), or show HP.

## 2. The branch in SimpleScreen

Branch once on `useIsMobile()`, like BattleScreen.tsx:67-110:

```tsx
export function SimpleScreen() {
  const isMobile = useIsMobile();
  const hand = useSimpleHand({ keepPickOnTimeout: isMobile });
  const announcement = useSimpleAnnouncements();
  return isMobile
    ? <PhoneSimple hand={hand} announcement={announcement} />
    : <DesktopSimple hand={hand} announcement={announcement} />;
}
```

- **Turning a phone does not cross the branch.** The query is `(max-width: 767px), (pointer: coarse) and (max-height: 600px)` (use-is-mobile.tsx:11-12). 667x375 matches on width, 844x390 on touch and height. So remounts can only come from inside the phone tree: use one grid and CSS (container or orientation queries), never `isLandscape ? <A/> : <B/>`.
- **A desktop window crossing 768px does cross it.** Today that is one tree and loses nothing. After a plain branch it would lose: the picked card; the voted value (known only locally, so the line would say `Your vote is in`); an unconfirmed vote; `sawBattleFor`, after which someone who never voted is wrongly told they joined late (SimpleHand.tsx:146); open panels; throws on screen and the cooldown (`ThrowLayer` resets the store on unmount, ThrowLayer.tsx:252-255). Lifting `useSimpleHand` above the branch keeps the first four. The rest may go.
- Desktop reaches `SimpleHand` through `ScoreSubmission` (ScoreSubmission.tsx:47). Pass an optional `hand` prop through it. `SimpleHand` is also rendered alone in its tests, so make it a wrapper: with `hand` it draws, without it a small inner component calls the hook. Never call the hook conditionally.
- `GamePage` keys the screen by ticket id (GamePage.tsx:603), so each ticket starts clean. The phase change to `discussion` does not remount it.
- `BattleScreen` adds the body class `battle-mode-no-scroll` (BattleScreen.tsx:76-94, index.css:75). `PhoneSimple` should add the same class while mounted, or the page may still scroll.

## 3. ThrowLayer

### How it works today
1. Its parent element is the search area: `root = layerRef.current?.parentElement` (ThrowLayer.tsx:276, 291). The layer is `absolute inset-0 overflow-hidden`, so the parent needs `position: relative`, and the parent is also the clip box and the coordinate origin.
2. **Target:** `findAvatarBox` walks `[data-player-id]` and returns the `seat-avatar-box` inside (69-76). None found means the throw is dropped (298-301).
3. **Start:** the thrower's avatar box, else an element whose `data-throw-anchor` **equals the player id**, else the bottom centre (85-100).
4. **Size:** `box.offsetWidth` through `seatSizeFromAvatarPx` (307-308): under 34px `portrait`, under 44px `compact`.
5. **Landing:** splats, marks and class moves are portalled into `:scope > [data-testid="seat-avatar-content"]` with a non-null assertion (79-80, 420). A box without that direct child throws an error and takes the layer down. `ClassMoveFx` hides `:scope > seat-avatar-sprite` in the same parent (ClassMoveFx.tsx:363-367).
6. **Re-measuring:** only when an entry, the players or the **root's size** changes (275-283, 328).
7. The spoken line comes from `throwStore.announce` by player name (throwStore.ts:146-160). It does not depend on seats, so "+N" needs no change there.

### What the phone needs

| Change | Why |
|--------|-----|
| Mount it as the last child of the phone root, outside the table's error boundary | The watching button is outside the table; a broken table must leave controls usable |
| New optional prop `layoutKey` that counts as a resize | The root stays 100dvh when the table grows after a vote, someone joins, or a player moves behind "+N". Without it, splats keep their old size or stay in a removed box |
| Fallback in `findAvatarBox`: no seat, but the player is still in `players`, so use `[data-throw-overflow="<team>"]` | "+N" stands for them. If the player has left, still drop. Desktop has no such element, so nothing changes there |
| Mark the scene `overflow: true`: no wobble, no `ClassMoveFx`, at most the 3 newest splats | UI-SPEC. The store limits splats per **player** (throwStore.ts:104-113), not per button, so cap when drawing |
| Fixed portal key for "+N", for example `more-qa` | The key is the first entry's target id (355-362, 421). In a shared box it changes when that entry ends, which restarts every other splat |
| Fallback start `[data-throw-anchor="spectators"]` when the thrower is a spectator | One button stands for all of them, so equality by id fails |
| `MoreSeat` holds `seat-avatar-box` (28px, clipped) with `seat-avatar-content` as its direct child, and no `data-player-id` | Points 2 and 5 |

- 28px gives the 18px item and 16px splat, as the spec says.
- List rows with `data-player-id` are safe: dialogs are portalled to the body, outside the root.
- Seats glide for 200ms. A throw measured in that time uses an in-between position; its splat is still right, because it is drawn inside the box. Acceptable.
- `Splat`, `OutcomeMark` and `ClassMoveFx` all have `pointer-events: none`, so taps reach the seat button. Keep it: a tap on a portalled child would otherwise bubble to `ThrowLayer`, not the seat.

## 4. Seats

- **Flat list, absolute boxes.** Render every seat keyed by player id in one container, with width and height from the plan and `transform: translate(x, y)`, `transition: transform 200ms`. Rows, pairs, a team filling both halves and "+N" then never remount a seat, which protects the card flip, focus and splats.
- **Plan input:** voters with team and seat number, own id, table width and height. **Output:** row height, shape per team, a box per visible seat, hidden ids per team. Test it against the UI-SPEC table and `drawings/measurements.txt`.
- **Measuring:** a `ResizeObserver` as in HeroLine.tsx:85-97, plus a `useLayoutEffect` that measures again when the screen state changes, so the new table size and the new plan land in the same frame. happy-dom reports 0x0: stub sizes in tests and draw no seats at 0.
- **Table size before and after the reveal:** give the lower block one fixed height per viewer for voted, countdown and discussion (162, 114 or 62px). Do not let the results' content decide it: the host's third line goes away when a team agrees, and the table would jump.
- A voter without `seatIndex` is skipped today (SimpleTable.tsx:101-102). The plan should place them last instead of losing them.
- `seat-bob` lifts the hero 2px (table.css). In pair cells the hero starts at the seat's top edge, so leave 2px there or the "stays inside the seat" check fails with motion on.
- Own outline: `outline-offset: -2px` as in the mockup, not today's `2` (TableSeat.tsx:115), or it leaves the seat.
- **Names:** CSS line clamping cannot keep ` (2)` visible. Every character is 12px wide, so cut the name in a pure function (`fitName(name, charsPerLine, lines)`, suffix split as in PlayerChipName.tsx) and keep the CSS clamp for scripts the pixel font lacks, whose fallback widths differ `[ASSUMED]`.

## 5. Common Pitfalls

### Focus and dialogs
- iOS does not focus a tapped button, and `useReturnFocus` returns to whatever had focus on opening (useReturnFocus.ts:15-31). Every button that opens a panel must first call `e.currentTarget.focus({ preventScroll: true })`, as `MenuButton` does (GameMenu.tsx:58-62).
- If the opener is gone on closing (removed player, seat now behind "+N"), focus falls to the body. Pass `onCloseAutoFocus` and focus the table (`data-player-list`, `tabIndex={-1}`).
- **Panel to dialog, or list to panel:** keep one `panel` state in `PhoneSimple` and open the second only in the first one's `onCloseAutoFocus` (GameMenu.tsx:92-109). The confirm dialog must live outside the player panel, which unmounts.
- "After the reveal, focus the table" must run only if focus was on something that went away or on the body. An open player panel stays open through the reveal, and Radix would fight for the focus.
- A panel whose player leaves the lobby must close; `ThrowPicker` only renders nothing (ThrowPicker.tsx:39).

### `ignoreTapsBriefly` swallows test clicks
It blocks real clicks everywhere for 500ms (ignoreTaps.ts). After Cast Vote, a Playwright `click()` within that time does nothing and reports no error, and `userEvent` in unit tests is swallowed too (`fireEvent.click` has `detail` 0 and passes). Add one e2e helper that waits it out, and use fake timers in unit tests.

### Native select
- Use a real `<select>` with `opacity: 0` over the 44x44 chevron. `checkLayout` skips invisible elements (layout-checks.ts, `shown`), so the new check must measure that select itself.
- Give it 16px text: iOS zooms the page for smaller fields `[ASSUMED, from 66-RESEARCH Pitfall 6]`.
- Keep a placeholder option (`value=""`), or choosing the already shown number fires no change event.

### Connection icon (`usePillBar`)
- It measures the element once per `[navRef, active]` (usePillBar.ts:20-37). A ref moved to another element is not noticed. The lowest row changes with the state, so use **one container that always stays mounted**.
- The icon is centred at `(bar height + safe-bottom) / 2` from the screen's bottom (ConnectionIndicator.tsx, phone branch). For a 44px row with 8px above and below, the container's `offsetHeight` must be `60px + --safe-bottom`, reaching the screen edge like `.pb-bar` (phone-battle.css:213-218).
- `PHONE_PILL_PADDING` already includes `--safe-right`. Inside a root that pads for safe areas it would count twice; use `max(8px, var(--phone-pill-room, 0px))`.

### Toasts, sizes, stacking
- `usePhoneToastArea(ref)` on the table area works in both orientations. It publishes on size change and window resize only, which is enough because the table's top never moves by itself.
- Use `100dvh` with a `100vh` line before it. The old `svh` rule (SimpleTable.tsx:221-223) was for the scrolling page. Never lay out from `useViewport` numbers.
- `.score-hand-card` gets fan rotation, negative margins and a 56x80 size from 640px width (retro.css:747-765), so sideways phones would inherit it. Use a new class, and keep `data-option` for tests.
- `.phone-primary` forces 16px with doubled specificity (phone.css:20-28). The 14px and 12px steps need an equally strong rule.

### Watching button and header
The watching button sits in the header upright and in the status row sideways. Render it once as its own grid item and reserve its room with a CSS variable, as battle does for the menu button (phone-battle.css:61-64, 220-227). Two copies would lose focus on turning and give `ThrowLayer` two start points.

### Tutorial
`walkthrough:battle` also starts in Simple. It skips `boss-health`, shows `vote-cards`, `vote-submit`, skips the rest (useTutorial.tsx:185-216, TutorialOverlay.tsx:71-96). `useHintTarget` takes the **first** match in the page, so render each target once: `vote-cards` on the grid, `vote-submit` on Cast Vote, in that order. The menu button brings `help-menu`. The boss wording there exists today and is out of scope.

### Test ids with rules attached
`checkLayout` applies fixed rules by test id: `votes-list` must be 88px or taller and `action-row` exactly 48px. Do not use those two. `ticket-row`, `vote-button`, `vote-submit`, `voted-line` and `menu-button` fit. Add `data-phone-shell` to the root to get the "page does not scroll" rule.

### Values
- `estimation:discussion_vote_updated` sets `currentScore` but not `hasSubmittedScore` on the client (eventHandlers.ts:406-430). In discussion test votes with `hasVoted()`.
- T-shirt: `getScoreDisplayText` returns `M (8pt)`. The voted line, `Keep` and the cards need the bare size; `Use M` comes from `voteLabel`.

## 6. Tests and other files that depend on the old phone layout

`phone` below means the test runs where `useIsMobile` is true, which includes a plain 640x900 window.

| File | What breaks | Do |
|------|-------------|----|
| e2e/helpers/simple-measure.ts | Whole file measures the scrolling page and sticky bar | Rewrite to the UI-SPEC checks. Keep the "results" and "session-ended" steps, or confirm end-screens.spec.ts covers them, before dropping |
| e2e/phone-wide/simple.spec.ts, simple-16.spec.ts | Use that helper | Rewrite; split by viewer so a part stays near 60 to 90 s |
| e2e/simple-table.spec.ts (CI) | Layout tests at 320x640, 375x667, 667x375 and 640x900; "follows a phone rotation" (`table-centre`) | Keep 1024 and 1280 as they are; replace the phone ones with a small CI check of the new screen. All other tests are desktop: keep |
| e2e/simple-throw.spec.ts (CI) | The four tests for each of 320, 375 and 667 sizes (nameplate, `seat-avatar-hit`, "⋯", "Host controls", `table-oval`) | Keep 1280; write phone versions for the panel, splats and reduced motion |
| e2e/remove-offline-player.spec.ts:174-212 (CI, chromium) | Double-tap test on a phone table uses the "⋯" menu, and End Session under the dialog | Rewrite with the player panel; other tests there are desktop |
| e2e/phone-wide/end-screens.spec.ts:322-328 | `finishSimpleTicket` uses `.score-hand-card` and clicks straight on | Use the new helper |
| e2e/phone-wide/nudge.spec.ts:109-131 | Screenshots only; selectors still match | Re-run, update the comment |
| scripts/perf/simple-throw.ts:315-358 | Phone page, `.score-hand-card`, scrolls the table | Update selectors, drop the scrolling |
| simple/SimpleScreen.test.tsx | Mocks `ScoreSubmission`, `SimpleTable`, `TimerDisplay`; runs as desktop | Must stay green unchanged, plus new branch tests |
| simple/SimpleHand.test.tsx, simpleParts.test.tsx, table/*.test.tsx, PlayerActionsMenu.test.tsx | Desktop behaviour | Must stay green **unchanged**: they prove the extractions |
| client/src/test/phoneCopy.test.ts | Follows imports from `SimpleScreen` | New files are covered; no "click" or key names in texts |
| game/lobbyPermissions.static.test.ts | Looks for `<PlayerActionsMenu` in Lobby.tsx | Keep the name and export |

Names given to `getByRole` as strings ignore case, so "Cast vote" still finds "Cast Vote"; regular expressions such as `/^Cast vote$/` do not.

**Files with other users:** `PlayerActionsMenu` (Discussion, Lobby, PhoneDiscussion, TableSeat, SpectatorBench), `TeamFinalizePanel` (Discussion, PhoneDiscussion, SimpleTable), `ScoreSubmission` (battle), `GameMenu` (battle, lobby, results). Prefer a new `ThrowingRow` over changing `MenuRow`, which only knows `aria-pressed`.

**After the branch** the tall "portrait" oval is unreachable: at 768px the table container is about 672px, over the 640px limit (tableGeometry.ts:34). Leave geometry and its tests alone, as the UI-SPEC says; only remove the `isMobile` paths in `SimpleScreen`, `SimpleHand` and `SimpleHostBar`.

## 7. Where the UI-SPEC and the code disagree

None needs a server change.

| # | Conflict | Smallest fix within the spec's intent |
|---|----------|----------------------------------------|
| 1 | The host's pick line is for a "team not agreed", but a team where nobody voted takes no pick while the other team takes part (`getPickKind` returns `none` for `skipped`, teamConsensus.ts) | Show the pick only for `voted` and `deck`, as TeamHalfResult.tsx:63. `No votes` gets no controls, and "numbers missing" ignores it |
| 2 | A first vote that is not confirmed should reopen the cards with the card picked and a toast. Today the pick is lost and there is no toast (SimpleHand.tsx:108-116), and a desktop test expects that | An option on `useSimpleHand`, on for phones only. Keep `voted` there, so a late confirmation still shows the value |
| 3 | "Pulses as today" scales by 1.05 (SimpleHostBar.tsx:118-122). A 359px wide button grows about 9px on each side, past the 8px margin and off the screen | Pulse the ring, or scale by at most 1.02. The e2e pages use reduced motion, so check this one with motion on |
| 4 | `finalizePicksStore` is "the single source", but it has no place for the one ticket value | Keep that value in `PhoneSimple` state (survives turning); `TeamFinalizePanel` keeps it locally too |
| 5 | "Joined late" is a guess by the client: after a reload during discussion, someone who had not voted is told to wait, though the server would accept the vote (SimpleHand.tsx:91-94, 146) | Existing behaviour on desktop. Keep it; a real fix needs server data |
| 6 | Seat labels now say who voted, and the hidden `SrVoterList` says it again | Not mentioned, so it stays by the spec's own rule. Limiting it to people behind "+N" would also be fine |
| 7 | "Under 650px the status line goes while the cards are open" and "for the host the table does not move" when cards reopen in discussion | Apply the first rule to the voting layout only |
| 8 | The spec does not say what shows in phases `reveal` and `scoring`, which `SimpleScreen` handles today (SimpleScreen.tsx:116, SimpleTable.tsx:54) | Treat both like the countdown: cards closed, line not a button |

## Architecture

```
socket events -> useGameState ----------+----------------+
                                        v                v
                     SimpleScreen: useSimpleHand, useSimpleAnnouncements
                          | useIsMobile?
            no -----------+----------- yes
            v                           v
      DesktopSimple               PhoneSimple (grid, one open panel, open cards)
      (today's markup)             |        |          |          |
                                   v        v          v          v
                              header    PhoneTable   controls   panels and menu
                                        phoneSeatPlan  |          |
                                   v        v          v          v
                              ThrowLayer (last child; finds seats, "+N", watching button)
shared: useSimpleRound, useThrowItems, useThrowSwitch, usePlayerActions, finalizePicksStore
                                        |
                                        v  emit: submit_score, update_discussion_vote, force_reveal,
                                           finalize_estimate, advancePhaseNow, throw_item, ... (unchanged)
```

**Anti-patterns:** copying rules into phone files; two trees for upright and sideways; laying out seats from list order; reading the whole lobby in every seat; timers high in the tree.

## Don't Hand-Roll

| Problem | Use | Why |
|---------|-----|-----|
| Sheets, focus trap, return of focus | `ui/dialog`, `GameMenu` pattern | Safe areas and heights are done (overlays.css) |
| Number picker | Native `<select>` | Phone pickers and accessibility for free |
| Agreement, nearest card, totals | `shared/teamConsensus`, `shared/nearestCard` | The server uses the same functions |
| Throw rules and reasons | `getThrowReason` | Has no input that could reveal an opt-out |

## Suggested build order

Files in one wave do not overlap, so its plans can run in parallel worktrees.

| Wave | Plan | Files |
|------|------|-------|
| 1 | **01 Desktop baseline.** Add "simple voted", "simple discussion" and the seat popover to the desktop reference, then capture on unchanged client code | e2e/desktop-reference.spec.ts |
| 2 | **02 Vote and round hooks** | useSimpleHand, useSimpleRound, useThrowSwitch, SimpleHand, SimpleHostBar, ThrowSwitch, ScoreSubmission, tests |
| 2 | **03 Player actions and throw items** | usePlayerActions, PlayerActionConfirm, PlayerActionsMenu, useThrowItems, ThrowPicker, tests |
| 2 | **04 Seat parts** | SeatAvatar, useSeatStatus, SeatCard, TableSeat, SimpleTable, tests |
| 2 | **05 Seat plan** and the shared prop types | simple/phone/phoneSeatPlan.ts, simple/phone/types.ts, tests |
| 2 | **06 ThrowLayer** for "+N", `layoutKey` and the watching button | ThrowLayer.tsx, ThrowLayer.test.tsx |
| 3 | **07 Phone table** (after 04, 05) | PhoneTable, PhoneSeat, MoreSeat, phone-seats.css, tests |
| 3 | **08 Phone controls** (after 02) | PhoneCards, PhoneVotedLine, PhoneResults, PhoneRoundButtons, phone-controls.css, tests |
| 3 | **09 Header, menu, panels** (after 02, 03, 04) | PhoneHeader, WatchingButton, SimpleMenu, PlayerPanel, PlayersList, WatchingList, TicketPanel, phone-panels.css, tests |
| 4 | **10 Assembly** | PhoneSimple, phone-simple.css, SimpleScreen, useSimpleAnnouncements, removal of `isMobile` paths, e2e/helpers/simple-table.ts (vote and reveal helpers), tests |
| 5 | **11 Wide phone checks** | e2e/helpers/simple-measure.ts, e2e/phone-wide/simple*.spec.ts |
| 5 | **12 Existing specs** | simple-table.spec, simple-throw.spec, remove-offline-player.spec, end-screens.spec, nudge.spec, scripts/perf/simple-throw.ts |
| 6 | **13 Full run and real phone** | fixes only, walkthrough notes |

- Waves 2 and 3 change nothing a user sees. The branch goes in with plan 10, and CI specs fail until plan 12, so 10 to 12 belong in one PR.

## Environment Availability

| Needed | Available | Note |
|--------|-----------|------|
| Playwright Chromium and Firefox | used by CI and local scripts | not launched in this session |
| Desktop reference in the home folder | yes | From commit `614460e6`, 2026-12-27, before later merges. It has only `simple-voting`. Capture this phase's own with `DESKTOP_REF_DIR` set to a new folder, rather than `--force` on the shared one |
| Safari / WebKit | no project configured | Only a real phone covers it |

## Validation Architecture

| Property | Value |
|----------|-------|
| Unit | Vitest ^5.1.2, happy-dom, `vitest.config.ts` |
| Browser | Playwright ^1.65.2, Chromium and Firefox in CI (2 shards) |
| Quick run | `npx vitest run client/src/components/game/simple client/src/components/game/PlayerActionsMenu.test.tsx` |
| Full | `npm run check && npm run lint && npm run lint:names && npm test` |
| One browser spec | `node scripts/e2e/run.mjs e2e/simple-table.spec.ts` |
| Wide phone run | `node scripts/e2e/phone-wide.mjs simple simple-16 nudge end-screens --jobs 3` (names must match files; add new ones) |
| Desktop unchanged | `node scripts/e2e/desktop-check.mjs --compare` |

### Criteria and checks to tests

| What | Type | File |
|------|------|------|
| C1 cards and Cast Vote on screen, no scrolling, host too; UI checks 1 to 4 | browser | e2e/phone-wide/simple*.spec.ts (all sizes); small CI version in e2e/simple-table.spec.ts |
| C2 everyone at the table with 8 and 16; check 5 | unit + browser | phoneSeatPlan.test.ts; simple-16.spec.ts |
| Seat order, gaps, one team, own seat, "+N" counts, names with ` (2)` | unit | phoneSeatPlan.test.ts |
| C3 one-line ticket, full in one tap, unsafe Jira link stays text | unit + browser | TicketPanel.test.tsx; simple.spec.ts |
| C4 every seat 44px; hero, name, card inside it | browser | simple*.spec.ts |
| C4 names are readable | **person** | real phone |
| C5 desktop the same; check 10 | browser + unit | desktop-check.mjs; existing desktop tests unedited |
| C5 accepted on a real phone; check 11 | **person** | walkthrough, Safari included |
| Check 6, table box equal before and after the reveal | browser | simple.spec.ts: compare boxes, and read once inside the first 300ms for open cards |
| Check 7, pick, turn, cast sends that value | browser | simple.spec.ts, reading the sent frame (`sent` holds only event names, so read the payload) |
| Crossing 768px keeps the pick | unit | SimpleScreen.test.tsx with a switched `matchMedia` |
| Check 8, throw at someone behind "+N"; two targets in one box; spectator start; resize by `layoutKey` | unit + browser | ThrowLayer.test.tsx; simple-throw.spec.ts |
| Check 9, no value before the reveal | unit + browser | PhoneTable.test.tsx (scores planted in the store); page text and labels in simple.spec.ts |
| Unconfirmed vote, change without confirmation, disconnected | unit | useSimpleHand tests |
| Host picks, totals, `skipped` team, ticket value | unit | PhoneResults.test.tsx |
| Panels: who sees which rows, back online, player leaves, double tap | unit + browser | PlayerPanel.test.tsx; remove-offline-player.spec.ts |
| Pulse stays on screen with motion on (conflict 3) | browser | simple.spec.ts |
| Only a person: notch and home bar, browser bars, native select and zoom, VoiceOver, thumb reach | **person** | real phone |

**Sampling:** per task, the quick run and `npm run check`; per wave, the full command; after plan 10 also the wide run; before finishing, CI green and the phone walkthrough.

**Wave 0 gaps:** desktop captures (plan 01); `phoneSeatPlan.test.ts` (plan 05); a size stub for happy-dom; an e2e helper that votes and waits out the 500ms guard. Bots exist for 32 voters, but `botSpecs` only alternates teams, so uneven teams (14 and 2, 16 and 0) need an option.

## Security Domain

| ASVS | Applies | Control |
|------|---------|---------|
| V4 access control | yes | Same `canPerform` checks in the shared hooks; the server checks reveal (EstimationManager.ts:1139), settings, removal and end of session again |
| V5 input | yes | No new events; names, titles and descriptions as React text; Jira link only through `isSafeJiraBaseUrl` |

- **Votes before the reveal.** `vote_cast` carries no value (ClientEventEmitter.ts:110, 220-222). Keep a second guard: read `currentScore` only once revealed, as SimpleTable.tsx:140-143 and 255-275 do, in seats, "+N", lists and labels. Your own value comes from local state only, and never appears in a seat label.
- **Permissions.** The client only hides buttons. Take the rules from `usePlayerActions` and `useSimpleRound`; a second copy could drift.
- **Who opted out.** The client never learns it: an opt-out and the hit limit both come back as a plain miss (ThrowManager.ts:115-119). Do not add a "missed" text, count or list state for the target. A miss at someone behind "+N" shows only the thrower's mark, as at a seat.

## Assumptions Log
| # | Claim | Risk if wrong |
|---|-------|---------------|
| A1 | iOS zooms on fields under 16px, and does not focus tapped buttons (the second is stated in code comments) | Found on the real phone |
| A2 | Fallback fonts change name widths for scripts the pixel font lacks | A name wraps badly; the CSS clamp still contains it |
| A3 | `useLayoutEffect` measuring avoids a visible frame with the old plan | A flicker; check 6 would show it |

## Open Questions
None that block planning. The fixes in section 7 stay inside the approved design; 1, 2 and 3 should be named in the plans.

## Sources
Read in this session (HIGH): the files named above; 67-CONTEXT.md, 67-UI-SPEC.md, drawings/mock.html; ROADMAP "Phase 67"; 57-UI-SPEC.md (flip order); 66-RESEARCH.md. No web sources were used, and no tests were run.
**Valid until:** the next change to `simple/` or `phone/`; otherwise about 30 days.
