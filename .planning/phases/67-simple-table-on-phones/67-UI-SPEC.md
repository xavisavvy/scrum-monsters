---
phase: 67
slug: simple-table-on-phones
status: approved
shadcn_initialized: false
preset: none
created: 2026-12-29
---

# Phase 67: UI Design Contract

> The Simple round screen on phones, from the first vote to the end of discussion, without scrolling.
> D-01 to D-09 in 67-CONTEXT.md are locked. **[P]** marks a choice made here. What this file does not mention stays as 57, 58, 64 and 66-UI-SPEC say. Desktop does not change.
> The numbers were measured in Chromium on a static mockup with the app's font, sprites and item art. The app itself is not built yet, so the checks at the end are required. Where a picture and a number differ, the number wins.

---

## Read first

1. **16 voters fit at 375x667 and 667x375 with nobody hidden**, for a host who votes, in every state and however the teams are split. Every target is at least 44px.
2. **Two seat shapes make that possible.** *Rows*: hero, name, card side by side. *Pairs*: two seats per line in a team's half, name under hero and card. Rows are used whenever they fit.
3. **Where it falls short of the roadmap:**
   - **Short screens with a lopsided split.** When browser bars cut the screen to 375x548, 360x560 or 667x325, 14 Developers and 2 QA do not all fit while the host votes: 11 Developers show, then "+3". At 375x548 and 667x325 that is also so after voting. An 8 and 8 split still fits there.
   - **Names in pairs with low rows** get one line of 6 or 7 characters ("Bartho..."). At 375x667 this happens only when one team has more than 8 voters. The full name is one tap away.
   - **Long names in rows** get two lines of 7 or 8 characters, so names over about 14 characters end in an ellipsis.
4. **Sideways the table does not grow after voting.** It already has the full height of the left half (D-05). It grows upright only.
5. **The table does not move at the reveal once your cards are closed.** Its size after voting is worked out from the discussion layout, so cards flip in place. If your cards are still open (time ran out, or the host revealed early), they close and the table takes its new size at once, within the 300ms beat before the first card flips.

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (no `components.json`; the project keeps its own system, as in Phase 66) |
| Preset | not applicable |
| Component library | Existing only: Radix wrappers in `client/src/components/ui/`, `RetroButton`, `GameMenu`, `MenuRow` |
| Icon library | `lucide-react`: `Eye`, `BellRing`, `ChevronUp`, `ChevronDown`, `Check`, `Menu`, `Crown`, `Shield`, `UserMinus`, `LogOut` |
| Font | `Press Start 2P`. Every character is as wide as the font size |
| Motion | Existing `framer-motion` and CSS. No new library |

Phone means `useIsMobile()`. No new dependencies, server events or server state.

**One tree for both orientations.** `SimpleScreen` branches once to a phone layout, a CSS grid like `PhoneBattle`. Turning the phone rearranges areas and remounts nothing, so a picked card stays picked.

---

## Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Gaps in the header, between cards across, inside a seat, box padding |
| sm | 8px | Screen side padding, gaps between card rows and between button rows |
| md | 16px | Panel (sheet) padding |
| lg | 24px | Not used |
| xl | 32px | Not used |
| 2xl | 48px | Menu and list rows |
| 3xl | 64px | Tallest seat row |

Size exceptions:

| Size | Where |
|------|-------|
| 2px | Borders, own-hero outline |
| 16px | Team label line |
| 20px | Status line upright |
| 44px | Smallest target; header buttons, main buttons, voted line, seat height, cards upright |
| 52px | Header block (4 + 44 + 4); cards sideways, and upright from 700px of usable height |
| 56px | Throw buttons in the player panel |
| 80px | Tallest pair cell |

Safe areas: use only `--safe-top`, `--safe-bottom`, `--safe-left`, `--safe-right` (phone.css). **Usable** size means the viewport minus these. Screen height is `100dvh`.

---

## Typography

| Role | Size | Weight | Line height | Used for |
|------|------|--------|-------------|----------|
| Label | 12px | 400 | 16px | Names, status, voted line, timer, results; 700 for team labels, card faces and secondary buttons |
| Body | 14px | 400 | 1.5 | Menu rows, ticket text; 700 for "+N" |
| Heading | 16px | 700 | 20px | Vote cards, main buttons, result numbers, panel titles |

Two weights, 400 and 700. Nothing below 12px. Two fit rules:
- Three-digit vote cards use 14px.
- A main button whose label does not fit at 16px uses 14px, then 12px. It never wraps or clips.

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#1a1a2e` and the tavern art under 60% black | Backdrop, vote cards |
| Secondary (30%) | `#16213e`, border `#333366` | Table top, header buttons, voted line, result boxes, sheets |
| Accent (10%) | `#ffd700` | Only the list below |
| Destructive | `#ff6b6b` text in the menu, `#e94560` in the confirm dialog | End Session only |

Accent reserved for: the picked card, your own hero's outline and name, the host and co-host mark, your vote in the voted line, the result number, the border of the one main button, the Jira link, the focus outline.

Other states: agreed box border `#4ade80`, always with the word "Agreed". Last 30 seconds: `#7f1d1d` background, `#ef4444` border, `#fee2e2` text. Offline: name `#b0b0b0`, hero at 50%; never dim text by opacity. Empty card: dashed `#6b7280`. State is never colour alone.

**Focal point:** voting, the gold Cast Vote under the cards. Waiting, the table. Discussion, the two results and the gold button beside or below them.

---

## Layout

```
Upright, voting                        Sideways, voting
+--------------------------------+     +---------------------+---------------------+
| [SIMPLE-1 1/4 ] [4:12][o2][=]  |     | Developers 5/8  QA  | [SIMPLE-1 1/4][4:12][=]
| Developers 5/8          QA 6/8 |     | (h) Preston [ ]|[#] | Pick a card  [2 watching]
| (h) Preston  [ ] | [#] Max (h) |     | (h) Mia     [#]|[#] |                     |
| ...            8 rows          |     | ...      8 rows     | [1][2][3][5][8][13] |
|        Pick a card to vote     |     |                     | [21][34][55][?][cup]|
| [1] [2] [3] [5] [8] [13]       |     |                     | [    Cast Vote    ] |
| [21][34][55][?] [cup]          |     |                     | [Reveal Cards ][b5] |
| [         Cast Vote          ] |     +---------------------+---------------------+
| [     Reveal Cards     ] [b5]  |
+--------------------------------+
```

Sideways: two equal columns in every state. Left is the label line and the table. Right is header, status row, then the controls pushed to the bottom, near the thumb.

### Header (52px)

Left to right, 4px gaps:

| Part | Size | Notes |
|------|------|-------|
| Ticket button | fills the rest, 44px high | Title 700 on one line with an ellipsis, then `1/4`, which is never cut. Opens the ticket panel |
| Timer | 60px (72px for `14:59`) | `4:12`. Shown while voting when the timer is on. Red in the last 30 seconds, no pulse with reduced motion. Announce "30 seconds left to vote" once |
| Watching, upright only | at least 44px | Eye icon and number. Label "2 watching" |
| Menu button | 44x44 | `MenuButton` |

**[P]** Upright, the watching label is an icon and a number, because the full words need a 136px button. Sideways it is the full `2 watching` button at the right end of the status row. It is not rendered when nobody watches.

### Team label line (16px)

`Developers 5/8` at the left edge, `QA 6/8` at the right: voted of seated. After the reveal, the names only. If anyone played the break card, a cup and `x2` stand between them, read out as "2 want a break". A team with nobody seated has no label.

### Height budget, upright (host who votes, 11 cards)

| Part | 375x667 | 360x640 | 390x844 (763 usable) | 375x548 |
|------|---------|---------|----------------------|---------|
| Header | 52 | 52 | 52 | 52 |
| Label line | 16 | 16 | 16 | 16 |
| **Table** | **367** | **360** | **447** | **268** |
| Status line | 20 | 0 | 20 | 0 |
| Cards: 4 + two rows + 8 between | 100 | 100 | 116 | 100 |
| Gap + Cast Vote | 52 | 52 | 52 | 52 |
| Host row: 8 + 44 + 8 | 60 | 60 | 60 | 60 |
| **Total** | **667** | **640** | **763** | **548** |

- Under 650px usable, the visible status line is dropped **while the cards are open**; its text stays for screen readers. The line returns after voting.
- Without the host row the table gets 52px more (8px stays under Cast Vote).

### Height budget, upright, after voting and in discussion

| Part | 375x667 | 360x640 | 390x844 | 375x548 |
|------|---------|---------|---------|---------|
| Header, label line, status line | 88 | 88 | 88 | 88 |
| **Table** | **417** | **390** | **513** | **298** |
| 4 + result boxes (98) + 8 + buttons (44) + 8 | 162 | 162 | 162 | 162 |

In the voted state the same 162px hold, from the bottom up: 8px, host row 44, 8px, voted line 44, then the throwing hint when it shows.

Non-hosts: the boxes are 50px, so the block is 114px. Spectators without host rights have no buttons, so it is 62px.

### Height budget, sideways

| Part | 667x375 | 640x360 | 844x390 (369 usable) | 667x325 |
|------|---------|---------|----------------------|---------|
| Left: 4 + label 16 + table | table **355** | **340** | **349** | **305** |
| Right, voting: 52 + 44 + 4 + 112 + 8 + 44 + 60 | 324 | 324 | 324 | 324 |
| Right, host's discussion: 52 + 44 + 4 + 98 + 8 + 44 + 8 + 44 + 8 | 310 | 310 | 310 | 310 |

The mockup had 3px less, so its measured seats are the smallest case.

At 667x325 the voting column has 1px to spare. Under 324px usable, cards go to 44px (308px in total). Upright the table gives way first, down to 4 lines (456px usable in total). Below 308px sideways or 456px upright, the card grid scrolls inside its own area; Cast Vote and the host row never do.

---

## The table

### Which shape, and how many seats

Pure functions beside `tableGeometry.ts`, tested like it. Desktop geometry is untouched.

```
R        = floor(table height / 44)            lines that fit
want     = min(voters in team, max(8, 16 - voters in the other team))
columns  = 1 if want <= R, else 2               (rows, else pairs)
places   = min(want, columns * R)
if voters in team > places: the last place is "+N", N = voters - (places - 1)
row height = min(64 for rows or 80 when any team uses pairs, floor(table height / most lines in a team))
```

- **16 places are shared [P].** Each team can always have 8; a team may use what the other leaves free. So 14 and 2 show everyone, 16 and 16 show 7 and "+9" on each side.
- Each team picks its shape on its own. Both use the same row height.
- **Seat numbers with gaps:** `want` above uses `slots` instead of the voter count while the highest seat number + 1 is no more than the team's allowance and fits the places; otherwise gaps close and it uses the voter count. "+N" always counts people, not places.
- **Only one team has players:** it takes both halves. `want = min(voters, 16)`; rows in two columns if `ceil(want / 2) <= R`, else pairs in four, with `places = min(want, 4 * R)`. Lines are filled left to right. The label stands at the left. When someone joins the other team, it goes back to its half.
- **Order:** by server seat number, left to right, then down. An empty seat number keeps its gap while everyone still fits; when they do not, gaps close. Never sort by name, vote or list order.
- **Your own seat always shows.** If its place would be behind "+N", you take the last place before "+N".
- Everyone counts here, offline players included.

### Measured with 16 voters (host voting; `rows` or `pairs`; seat size)

| Size | 8 and 8 | 14 and 2 (Developers) | 16 and 0 | 16 and 16 |
|------|---------|-----------------------|----------|-----------|
| 375x667 | rows, 180x45 | pairs, 90x52, all | rows, 180x45, all | rows, 7 "+9" each |
| 667x375 | rows, 163x44 | pairs, 81x50, all | rows, 163x44, all | rows, 7 "+9" each |
| 360x640 | rows, 172x45 | pairs, 86x51, all | rows, all | rows, 7 "+9" each |
| 640x360 | pairs, 78x80 | pairs, 78x48, all | pairs, all | pairs, 7 "+9" each |
| 390x844 | rows, 187x55 | pairs, 94x63, all | rows, all | rows, 7 "+9" each |
| 844x390 | pairs, 92x80 | pairs, 92x49, all | pairs, all | pairs, 7 "+9" each |
| 375x548 | pairs, 90x67 | pairs, 90x44, **11 "+3"** | pairs, all | pairs, 7 "+9" each |
| 360x560 | pairs, 86x70 | pairs, 86x46, **11 "+3"** | pairs, all | pairs, 7 "+9" each |
| 667x325 | pairs, 81x75 | pairs, 81x50, **11 "+3"** | pairs, all | pairs, 7 "+9" each |

8 voters (4 and 4): rows, 64px high, at every size.

### A seat

The whole seat is **one button**. It holds hero, name and card, and opens the player panel.

| Part | Rows | Pairs |
|------|------|-------|
| Order | hero, name, card, towards the centre line; mirrored for QA | hero and card on top (card nearer the centre line), name centred below |
| Hero | 32px; 40px when the row is at least 52px high and the seat at least 171px wide | row height minus the name lines, 28 to 40px |
| Card | 28px wide, 32px high (40 from 52px rows); 40px wide on the doubling scale, for `256` | 28px wide (40 doubling), up to 40px high, never above the hero |
| Name | 2 lines, 3 from 56px rows; breaks anywhere | 1 line, 2 from 60px |
| Name room | 7 or 8 characters a line | 6 or 7 characters a line |

- The end of a long name gets an ellipsis. A same-name suffix such as ` (2)` always stays visible.
- Host `*` and co-host `+`: a 14px gold mark on the hero's outer top corner, not in the name. It sits outside the clipped hero box, so splats do not cover it.
- Table shape **[P]**: a rounded rectangle (24px corners) instead of an oval, with the centre line. Outer heroes sit on its edge. With few players it is only as tall as its rows, centred in the space.
- Cards keep empty outline, face-down back, flip in place and re-flip on a changed vote. The flip runs left to right, then down.
- Screen reader label: `Mia, Developer, has voted`; also `has not voted`, `offline`, `host`, `your seat`; after the reveal `voted 8`, `no vote` or `needs a break`. Before the reveal it never holds a value, your own included.

### "+N"

- Same size as a seat, solid border. Rows: `+9` and `7 voted`. Pairs: `+9` over `7/9`. After the reveal: `see votes`, or `votes` in pairs.
- Label: `+9 7 voted, more Developers. Show all players`. It starts with the visible words.
- A tap opens the Players list.

### Throws on small seats

- `ThrowLayer` becomes the last child of the **phone screen's root**, not of the table: it looks for the thrower inside its parent and clips to it, and the watching button is outside the table. It takes no pointer, sits under panels, and measures the real boxes, so it follows any seat size. Keep `seat-avatar-box`, `seat-avatar-content`, `seat-avatar-sprite` and `data-player-id` on phone seats.
- `seatSizeFromAvatarPx` already picks the sizes: heroes under 34px get the 18px item and 16px splat, up to 40px the 24px item and splat. The hero box clips, so nothing lands on a name or card.
- **Player behind "+N":** the throw flies to the "+N" button. A hit leaves its splat there, clipped to a 28px box in the button's outer top corner. No name, no wobble, no class move; a block or miss shows its mark in the same box. The screen reader line keeps the name, as today. Today's layer drops a throw whose target has no `seat-avatar-box`, so the "+N" button carries that box with `seat-avatar-content` inside it, and the lookup falls back from a hidden player's id to the "+N" button of their team.
- Thrown **by** someone behind "+N": it starts at the "+N" button. By someone who only watches: it starts at the watching button.
- At most 3 splats on a "+N" button. A resize or a turn re-measures; a throw in the air may end early.

---

## States

### Voting

| Viewer | Cards | Status line | Bottom row |
|--------|-------|-------------|------------|
| Host or co-host who votes | Yes | `Pick a card to vote` | Reveal Cards, Nudge |
| Voter | Yes | Same | None |
| Host who watches | None; line `Watching, waiting for 4` | Empty | Reveal Cards (gold), Nudge |
| Spectator | None; same line, not a button | Empty | None |

- **Cards:** six columns, 4px between columns and 8px between rows, at least 47x44. Fibonacci and doubling: 11 cards in 2 rows. T-shirt: 7 cards in **4 columns**, 2 rows, size at 16px with points under it at 12px. These three are the only scales. Custom T-shirt points change the small text only; if it is too long for the card, leave the points out.
- **Cast Vote:** full width, 44px, gold. Disabled until a card is picked.
- **Reveal Cards:** disabled until someone has voted. Then it works at any time, as today.
- **Nudge:** the compact `NudgeButton`, bell and number, at least 44x44. Hidden when nobody else is missing; Reveal Cards then takes the full width.

### Voted, waiting

- The cards close as soon as the vote is sent. **First vote only:** if the server does not confirm in time, they reopen with the card still picked and the toast `Couldn't send your vote. Try again.`
- **Changing a vote before the reveal** gets no confirmation from the server (`castVote` announces only the first one), so the cards close at once and there is no timeout. When disconnected, the cards stay open and the same toast shows.
- Voted line: 44px button, up to 2 lines, `ChevronUp` at the end. The count is **online** non-spectators who have not voted, the same rule as battle, Nudge and "everyone has voted".
- A tap reopens the cards in the voting layout, with your card marked. The button row becomes `Keep 5` (116px, secondary) and `Change Vote` (gold). `Keep 5` closes without sending. After a reload the value is unknown, so it reads `Keep vote` and is 132px wide.
- **Throwing hint:** 2 lines, 32px, above the voted line. Same rule and dismissal as 58-UI-SPEC Surface 7. It uses free space, so nothing moves when it goes.

### Everyone has voted, manual reveal

- Host: `You voted 5, everyone is in`. Reveal Cards turns gold and pulses as today; no pulse with reduced motion.
- Others: `You voted 5, waiting for the host`.

### Countdown

The voted line reads `Revealing in 3` and is not a button. Reveal Cards stays in place, disabled; Nudge is gone. If the cards are open, they close.

### Discussion

Results replace the cards (D-08): one box per team, side by side, 8px apart. A team with no members has no box, and the other takes the full width.

| Line in a box | Content |
|---------------|---------|
| 1 (16px) | `Developers` or `QA` |
| 2 (20px) | `Agreed` or `Nearest`, and the number at 16px gold. `No estimate` when all voted `?` or the cup. `No votes` when nobody voted |
| 3 (44px), host only, team not agreed | See below |

**Host's number per team** (`finalizePicksStore` stays the single source):
- `Use 8` (the nearest card) and, beside it, a 44x44 `ChevronDown` over a native select with every card on the scale.
- Either one picks that number: the button becomes `Check` and `8`, with `aria-pressed`. Tapping it again clears the pick.
- No nearest card: one full-width select, `Pick one`.
- If a vote changes after a pick, the pick stays while it is valid, as today.

**Buttons:**

| Situation | Host | Others |
|-----------|------|--------|
| Every team agrees | `Change Vote`, `Advance Now` (gold) | `Change Vote` (gold) |
| Split, numbers missing | `Change Vote`, `Finalize` (gold border, disabled) | Same |
| Split, all picked | `Change Vote`, `Finalize 11` (gold) | Same |
| No team takes part | `Change Vote`, `Finalize` then `Finalize 8` | Same |

- Upright they share one row: Change Vote 142px, the main button the rest. Sideways they are stacked, main button last.
- `Finalize 11` shows the ticket's total: agreed values plus picks. On the T-shirt scale `Use M` shows the size and `Finalize 8` shows points, since totals are in points.
- Only one of `Advance Now` and `Finalize` is ever on screen. One confirm sends everything.
- **No team takes part:** one full-width box, `Ticket`, `No team is taking part`, and for the host the select `Pick one`. It sends the single ticket value, as `TeamFinalizePanel` does. Phones do not render that panel.
- **Change Vote** puts the cards in place of the results, with `Keep 8` and `Change Vote` under them, and no host button while they are open. The cards are 44px high here at every size, so for the host the table does not move; for others it shrinks by 46px. After sending, the results return.
- **You had not voted at the reveal:** the button says `Cast Vote` instead of `Change Vote`. In the opened cards, `Results` stands where `Keep 8` would be and closes them.
- **Joined late:** the text `Vote from next ticket` stands where Change Vote would be. Sideways it is one line.
- **Host who watches:** the main button takes the full width.
- The full vote spread (`5 x6, 8 x2`) moves to the ticket panel.

### Gold button

One at a time: Cast Vote or Change Vote while the cards are open; otherwise the host's next step once everyone has voted; in discussion as in the table above. While you wait for others, nothing is gold, except Reveal Cards for a host who only watches: they have no cards, so it is their one main button, as today.

### Offline players

The seat dims after 15 seconds, as today: hero 50%, name `#b0b0b0`, card unchanged. The panel and the list say `offline`. When a removed player's seat had focus, focus goes to the table.

---

## Panels

All are `ui/dialog`, size `sm`: bottom sheet under 640px, centred sideways. Title 16px, 44x44 close button. One at a time. They return focus to what opened them. Players list, watching list and ticket panel close when the phase changes. The player panel stays open and its items grey out with the reason, so a reveal does not cut a host's action short.

Buttons in a sheet lie over the host's row, so call `ignoreTapsBriefly()` whenever a tap in a panel closes it.

### Player panel (one tap on a seat)

1. Title: the full name, wrapped, never cut.
2. `Developer`, plus `host`, `co-host`, `offline` as they apply.
3. Four throw buttons, equal width, 56px high, 32px art, 8px gaps. Not for your own seat.
4. Reason line, always 16px high, so nothing moves: `Throwing is off`, `Cards flipping`, `Vote to throw`, `Away`, `Still voting`, `One moment…`. Unchanged from Phase 58. Nothing hints at who opted out.
5. Divider and 48px rows, only for those allowed, with the rules of `PlayerActionsMenu`: `Make host`, `Make co-host` or `Remove co-host`, `Remove from game`. For an offline player the first two are disabled. Not red.

- A throw closes the panel. `Make host`, `Remove co-host` and `Remove from game` close it and open the existing confirm dialog. If the player comes back online, the Phase 64 rules apply.
- Your own seat opens name and team only, with `This is you`.
- `PlayerActionsMenu` keeps its "..." on desktop. Share its rules and confirm dialog; do not copy them.

### Players list ("+N")

- Title `Players`. Both teams, tapped team scrolled into view, each headed `Developers 12/16`. Seat order.
- 48px rows, the whole row a button: 32px hero, name on up to 3 lines, then `Voted`, `Not yet` or `Offline`. After the reveal: the vote, or `No vote`; `Offline, 8` or `Offline` for someone offline.
- A row closes the list and opens that player's panel.

### Watching list

Title `2 watching`. Same rows, without a state unless `Offline`. Where the viewer has host actions, a row opens the player panel without throw items. Otherwise the rows are plain text.

### Ticket panel

Title `Ticket 1 of 4`. Full ticket title (a Jira link when the base URL is safe), description, and after the reveal one line per team with the vote spread. Long text scrolls inside.

### Menu

| Row | Who |
|-----|-----|
| `Throwing`, with `On` or `Off` at the right | `lobby_settings` holders |
| `Sound on` / `Sound off`, `Settings`, `Replay tutorial`, `Reset all hints` | Everyone |
| Divider, `End Session` (`#ff6b6b`), then the existing confirm dialog | `end_game` holders |

`Throwing` switches in place, `role="switch"`, and the menu stays open. Reuse the logic in `ThrowSwitch`. Sideways the host's menu is taller than the screen and scrolls to `End Session`, as battle's does.

---

## Motion, touch and other rules

- **Table growing or shrinking:** seats move to their new place in 200ms, transform only. Heroes and cards change size at once. Reduced motion: no animation.
- **Reduced motion** otherwise as in 57 and 58: no flip, bob, pulse, flight or fade. Results and splats appear at once.
- **Turning the phone** keeps the picked card, open cards, host picks, an open panel and focus. A native select may close.
- **Double taps:** Cast Vote, Change Vote and the voted line swap places with other buttons, so each calls `ignoreTapsBriefly()`. So does Reveal Cards.
- **Focus:** after Cast Vote it goes to the voted line; after opening the cards, to your marked card; after the reveal, to the table.
- **Toasts** show below the header, over the table, via `usePhoneToastArea`. They do not cover the cards or main buttons.
- **Connection icon:** hidden while connected. On trouble it takes 44px at the right end of the lowest row (`usePillBar`), and that row shrinks.
- `data-hint-target` stays on the cards, Cast Vote and the menu button.
- If the table fails to render, the existing error text takes its place and the controls stay usable.

---

## Copywriting Contract

Copy written here in sentence case may render in capitals where `.retro-button` does so.

| Element | Copy |
|---------|------|
| Primary CTA | `Cast Vote` |
| Reopened cards | `Keep 5` / `Keep vote` / `Results`, `Change Vote` / `Cast Vote` |
| Status, voting | `Pick a card to vote` |
| Voted line | `You voted 5, waiting for 2` |
| Voted line, value unknown | `Your vote is in, waiting for 2` |
| Everyone in, host / others | `You voted 5, everyone is in` / `You voted 5, waiting for the host` |
| Watching line | `Watching, waiting for 2`; `Watching, everyone is in` for a host; `Watching, waiting for the host` for others; `Watching, nobody is online` for both when every voter is offline |
| Countdown | `Revealing in 3` |
| Throwing hint | `Waiting? Tap a player to throw something.` |
| Status, discussion | First that applies: `Pick a number per team` (host, split); `Pick one number` (host, no team); `Waiting for the host` (others, no team); `Everyone agrees`; `Time's up. Discuss.`; `Votes are in. Discuss.` |
| Host buttons | `Reveal Cards`, `Advance Now`, `Finalize`, `Finalize 11`, `Use 8` |
| Joined late | `Vote from next ticket` |
| Empty state heading | `Nobody is at the table yet` |
| Empty state body | `Players sit down when they join as Developers or QA.` |
| Error state, vote | `Couldn't send your vote. Try again.` |
| Error state, throw | `Couldn't throw that. Check your connection and try again.` |
| Destructive confirmation | End Session: the existing `END_SESSION_MODAL` text. Remove from game: the Phase 64 text |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | none | not required |
| Third party | none | not applicable |

---

## Checks to run on the build

Replace the scrolling-page checks in `e2e/helpers/simple-measure.ts` with these.

1. Sizes: 375x667, 667x375, 360x640, 640x360, 375x548, 667x325, and 390x844 and 844x390 with insets.
2. Voters: 3, 4 and 4, 8 and 8, 14 and 2, 16 and 0, 16 and 16.
3. Each as host who votes, voter, spectator, host who watches; voting, voted, reopened, everyone in, countdown, discussion (split, agreed, one team, no team, joined late).
4. In each: the page does not scroll; every control is inside the safe area; no two controls overlap; every button is at least 44x44; hero, name and card stay inside their seat; no button text is cut.
5. With 16 voters at 375x667 and 667x375: every voter has a seat, and there is no "+N".
6. For viewers whose cards were closed, the table's box is the same before and after the reveal. For the others it has its final size before the first card flips.
7. Pick a card, turn the phone, cast: the picked value is sent.
8. A throw at a player behind "+N" lands on that button.
9. No vote value is in the page before the reveal, except your own in the voted line, `Keep 5` and the marked card.
10. Desktop screenshots are unchanged.
11. On a real phone, Safari included: the user accepts the screens. The mockups ran in Chromium only.

---

## Choices made for the user to check

0. **Short screens with lopsided teams hide some voters.** With 14 and 2 at 375x548, 360x560 and 667x325, three people sit behind "+3".
1. **Upright, the watching label is an eye and a number.** The words "2 watching" show sideways, where there is room.
2. **More than 16 voters: the 16 places are shared between the teams.** A big team may use places the other team leaves free. With 16 and 16, each side shows 7 people and "+9".
3. **A team too big for one column sits two to a line, with shorter names.** The other way is hiding people behind "+N" sooner.
4. **The table is a rounded rectangle on phones**, not an oval, so rows can use the full width.
5. **The host picks each team's number with "Use 8" or a list, then taps "Finalize 11"**, which shows the ticket's total.
6. **Sideways the table stays the same size after you vote.** Only upright does it grow.

---

## Mockups

In `drawings/` beside this file: `mock.html`, `measurements.txt` and three overview pictures. 350 combinations of state and size were measured, with no overlap, cut-off control or target under 44px. Not drawn or measured, only specified: cards reopened during discussion, the connection icon, and throws at "+N".

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** checked 2026-12-29. The checker's three blocking and eight other findings were fixed in the text; it did not run a second time. The user accepted the drawings on 2026-12-29 ("Looks right, plan it").
