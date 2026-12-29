---
phase: 66
slug: mobile-screens
status: approved
reviewed_at: 2026-12-27
shadcn_initialized: false
preset: none
created: 2026-12-27
---

# Phase 66: UI Design Contract

> Phone layouts and touch controls for a whole game, upright and sideways.
> D-01 to D-22 in 66-CONTEXT.md are locked. **[P]** marks a choice made here (all listed under "Choices made here"). "Verified" means read in code, with file:line. Everything else is a proposal.
> Heights come from arithmetic, not from a running build. The checks at the end are required.
> Drawings in `mockups/` (`design_upright.png`, `design_sideways.png`, `sideways_after_vote.png`) illustrate this. Where a drawing and a number here differ, the number wins.

---

## Read first

**Every locked decision fits.** These points need care or differ from what the context says.

1. **Real browsers are shorter than 375x667.** Browser bars cut an iPhone SE to about 550px upright (from memory, not measured). The layout below still fits without scrolling down to 544px upright and 320px sideways. Test those too.
2. **Revive is for Bard and Paladin only (D-09).** The server would also accept a Cleric (`HEALER_CLASSES`, CombatManager.ts:225-227), but the game never offers it, because a Cleric's special returns early with `heal_party` (PlayerController.tsx:728-732). That stays.
3. **There is no "agree" button today.** A team agrees when its votes match. **[P]** D-05 "agree" means: tap a value your team picked, then Update Vote. No new mechanic.
4. **Phones show only the first line of a boss warning** (D-14 allows one line). The second line stays in the screen reader text.
5. **Ability names do not fit round buttons**, and abilities have no icons in code (shared/abilityTypes.ts:144-360). This contract assigns icons.
6. **32 heroes cannot stand in one line.** The line shows at most 8 places, then "+N".
7. **A phone hero's shared position must be chosen, not measured.** See "Hero position on desktop screens".

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (no `components.json`; do not add one) |
| Preset | not applicable |
| Component library | Existing only: Radix wrappers in `client/src/components/ui/` (`dialog`, `alert-dialog`, `popover`, `tabs`), `GameButton`/`RetroButton`, `GamePanel`/`RetroCard`, `HealthBar` |
| Icon library | `lucide-react` (already used). Item emoji stay as they are |
| Font | `Press Start 2P`, monospace. Every character is as wide as the font size |
| Motion | CSS transitions, existing `framer-motion` and `gsap`. No new library |

**Phone** means `useIsMobile()` (D-13; `client/src/hooks/use-is-mobile.tsx:12-13`). Tablets and desktops keep today's markup and styles. A narrow desktop window counts as a phone, as today.

Two rules for the build:
- The hook returns `false` on the first render (`use-is-mobile.tsx:17-26`). Read the media query synchronously at start, so a phone never flashes the desktop layout.
- **One layout tree for both orientations.** Arrange it with CSS grid. Turning the phone must not remount the vote panel, or the picked value is lost (it is local state, ScoreSubmission.tsx:24).

---

## Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | HP bar to warning line, icon gaps |
| sm | 8px | Panel padding, gaps between buttons and rows |
| md | 16px | Dialog body padding, tab content padding |
| lg | 24px | Gap between sections inside a dialog |
| xl | 32px | Not used for layout |
| 2xl | 48px | Submit, ability buttons, bottom bar, menu rows |
| 3xl | 64px | Hero line |

Size exceptions:

| Size | Where | Reason |
|------|-------|--------|
| 2px | Borders, focus and own-hero outlines | Line width, not spacing |
| 12px | Gaps in the sideways ability grid | Keeps round buttons apart in a 200px column |
| 20px | Boss HP bar | Holds 12px text |
| 44px | Minimum touch target and row, compact hero line | Smallest comfortable tap |
| 52px | Vote button, normal | Three rows fit the panel budget |
| 56px | Jump button, lobby header, sideways lobby bar | Today's Jump size; 44px plus 6px above and below |
| 60px | Sideways voted line, upright lobby and results bars | 3 text lines plus padding; 44px plus 8px above and below |
| 88px | Named or downed hero place | Two 44px slots; fits `Revive` |
| 96px | Smallest sprite box | Boss stays readable |
| 112px | Tavern control strip | 4 + 104 (D-pad) + 4 |
| 160px | QR code, portrait on upright avatar screen | Scannable, readable |
| 200px | Sideways after-voting column | Holds a 168px ability grid |
| 164px, 72px | Sideways tavern gutters | D-pad is 160 wide, Jump 56 |
| 0px | Between hero places | 8 places must fit 359px; each place is at least 44 wide |

### Safe areas

`viewport-fit=cover` is set (client/index.html:5). Define these once and use only them:

```
--safe-top: env(safe-area-inset-top, 0px);      /* up to 47px upright */
--safe-bottom: env(safe-area-inset-bottom, 0px);/* up to 34px upright, 21px sideways */
--safe-left: env(safe-area-inset-left, 0px);    /* up to 47px sideways */
--safe-right: env(safe-area-inset-right, 0px);  /* up to 47px sideways */
```

Tests override these four variables to stand in for a notched phone. Phone screens are `100dvh` tall with these as padding. The lair art and backdrops still fill the whole screen.

**Usable height** below means the viewport height minus top and bottom insets.

---

## Typography

| Role | Size | Weight | Line height | Used for |
|------|------|--------|-------------|----------|
| Label | 12px | 400 | 16px | Ticket title (700), warnings, hero names, tabs, hints, list rows, discussion buttons (700) |
| Body | 14px | 400 | 1.5 | Boss name (700), descriptions, menu rows |
| Heading | 16px | 700 | 20px | Vote values, Submit, main buttons (not in discussion), screen titles |
| Display | 48px | 700 | 1 | Limit Break number |

Two weights: 400 and 700. **Nothing on a phone screen is below 12px.** Raise today's 10px text on phones (XP level in `XPBar.css`, the lock caption in `AbilityButton.tsx`, the level chip in Lobby.tsx).

Inherited sizes kept: 20px hit numbers over the boss, and the boss intro card (unchanged). Other larger headings on phone screens drop to 16px, including "Total Party Kill".

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | Lair art under the 20% black layer; `#1a1a2e` | Backdrops |
| Secondary (30%) | `#16213e`, border `#333366` | Vote panel, voted line, bars, tabs, menu, ticket row |
| Accent (10%) | `#ffd700` | Only the list below |
| Destructive | `#e94560` | Ending the game only: Abandon Quest, End Session, and their confirm buttons |

Accent reserved for: the picked vote value, the picked avatar, the active tab underline, the "new on this tab" dot, your own hero's name or outline, the revive progress bar, your vote in the voted line, the border of each screen's one main button, and the focus outline. The current team in the lobby keeps today's blue highlight (Lobby.tsx:1175-1176), so it is not on this list.

Main buttons (Submit, Ready Up, Begin Battle, Confirm Avatar, Next Ticket and so on) use the `primary` variant with a 2px gold border, on phones only (D-22). Desktop buttons do not change. Today Submit uses the red danger style (ScoreSubmission.tsx:179, retro-button.tsx:12).

Text uses the `--jrpg-text-*` tokens (tokens.css:37-41). All pass 4.5:1 on `#16213e`. Text over the lair sits on black at 70% or more. Hero names are white, not class colors; yours is gold. It also always stands in the middle of the line, so color is not the only sign. State is never color alone.

**Focal point** of each screen (what the eye should reach first):

| Screen | Focal point |
|--------|-------------|
| Avatar | The large picture of the picked class |
| Lobby, Party, Tickets, Invite | The bar's main button |
| Lobby, Tavern | Your avatar in the scene |
| Battle, voting | The boss, then the gold Submit |
| Battle, voted or spectating | The boss |
| Reveal | The Limit Break number |
| Discussion | The votes list |
| Ticket complete | The result card |
| Victory, Session ended | The headline |

---

## Battle: layout

A full-height grid, `100dvh`, with no page scroll. Nothing in it is `position: fixed`, except dialogs.

```
Upright, voting                     Sideways, voting
+---------------------------+       +------------------+------------------+
| Heisenbug            [=]  | header| Heisenbug        | Title...  0:29 [=]|
| ####### 4626/4626 HP      |       | ##### 4626 HP    | [1] [2] [3] [5]   |
| Phase 1 of 2              |       | Phase 1 of 2     | [8] [13][21][34]  |
|          (boss)           | boss  |      (boss)      | [55][?]           |
|    [h]  [YOU]  [h]        | heroes|  [h] [YOU] [h]   | [  Submit: 5   ]  |
+---------------------------+       +------------------+------------------+
| Add login page      0:29  | panel | [img] HP ########             0/2  |
| [1] [2] [3] [5]           |       +-------------------------------------+
| [8] [13][21][34]          |
| [55][?]                   |
| [       Submit: 5       ] |
+---------------------------+
| [img] HP #########    0/2 | bar
+---------------------------+
```

| Block | Contents |
|-------|----------|
| Header (88px) | 4px pad; 44px row with boss name (left, one line, 14px 700) and, upright, the menu button; 20px HP bar (`HealthBar` size `md`, with value); 4px gap; 16px warning line |
| Sprite box | The boss, `object-fit: contain`, with 16px headroom for the hover motion. This box is the tap-to-attack area |
| Hero line | Below the sprite box. See "Hero line" |
| Panel | Ticket row, vote grid, Submit |
| Bar (48px) | Portrait, HP, tickets done. Spans the full width, both ways |

Sideways **while voting**: two equal columns above the bar. Left is header, sprite box and hero line. Right is the panel, centred vertically. Sideways **after voting** (voted or spectating): columns `1fr / 200px`. Left stays the same and gets wider. Right is a slim column (D-08), see "Actions after voting". **Reveal and discussion** use two equal columns again, since their text does not fit 200px. The boss name uses `BOSS_NAMES`, as phones do today (BossDisplay.tsx:571). The longest, 20 characters, fits one line at 14px in both halves.

### Menu button position

| State | Upright | Sideways |
|-------|---------|----------|
| Voting (including countdown and warnings) | Right end of the boss name row | Right end of the ticket row |
| Voted, waiting | Same | Top of the right column, right aligned |
| Spectator | Same | Top of the right column, right aligned |
| Reveal | Same | Top of the right column, right aligned |
| Discussion | Same | Right end of the status row. In a short panel (under 316px) the right end of the boss name row, where a long boss name gets an ellipsis |

### Height budget: before voting, upright

| Part | 375x667 | 390x844 notched | 375x548 (browser bars) |
|------|---------|-----------------|------------------------|
| Insets | 0 | 81 | 0 |
| Header | 88 | 88 | 88 |
| Sprite box | 171 | 267 | 100 |
| Hero line | 64 | 64 | 44 |
| Panel | 296 | 296 | 268 |
| Bar | 48 | 48 | 48 |
| **Total** | **667** | **844** | **548** |

Boss with name and HP bar is 259px of 667, which meets D-01's top third (222px).

### Height budget: panel

| Part | Normal | Compact |
|------|--------|---------|
| Top pad | 8 | 8 |
| Ticket row (tap for details) | 44 | 44 |
| Gap | 8 | 8 |
| Vote grid: 3 rows, 8px gaps | 172 (52px buttons) | 148 (44px) |
| Gap | 8 | 8 |
| Submit | 48 | 44 |
| Bottom pad | 8 | 8 |
| **Total** | **296** | **268** |

### Height budget: before voting, sideways

| Part | 667x375 | 844x390 notched | 667x325 (browser bars) |
|------|---------|-----------------|------------------------|
| Bottom inset | 0 | 21 | 0 |
| Above the bar | 327 | 321 | 277 |
| Left: header + sprite + heroes | 88 + 175 + 64 | 88 + 169 + 64 | 88 + 145 + 44 |
| Right: panel | 296 (31 spare) | 296 (25 spare) | 268 (9 spare) |
| Bar | 48 | 48 | 48 |

Each right column is at least 286px wide, so four vote columns are at least 61px.

### What shrinks first

1. The sprite box, down to 96px, in every orientation and state.
2. Compact mode: vote buttons, Submit and hero line shrink to 44px. Use it when usable height is under 600px upright or 344px sideways.
3. Only below 544px upright or 320px sideways: the vote grid scrolls inside the panel. Submit and the bar stay put.

The ticket row, Submit and the bar never scroll away.

### Ticket row

- Title: 12px 700, clamped to 2 lines with an ellipsis, in both orientations, also while the countdown shows. `overflow-wrap: anywhere`. Titles have no length limit (shared/socket-schemas.ts:175). With the countdown it shows about 46 characters upright and 32 sideways.
- Right of the title: `2/4` (votes in), replaced by the countdown in the last 30 seconds. Sideways the menu button follows.
- The whole row is a button that opens "Ticket details". The description and the Jira link are there, not in the row.

### Vote grid

Verified values (shared/gameEvents.ts:729-750, ScoreSubmission.tsx:141-171):

| Scale | Buttons |
|-------|---------|
| Fibonacci (default) | 1 2 3 5 8 13 21 34 55 and ? = **10** |
| Doubling | 1 2 4 8 16 32 64 128 256 and ? = **10** |
| T-shirt | XS S M L XL and ? = **6** |

- Four columns, 8px gaps. Values 16px 700. Keep the square ratio off on phones (`.fibonacci-button` sets `aspect-ratio: 1`, retro.css:550).
- T-shirt: size at 16px with points under it at 12px ("8pt"), so nothing clips. Six buttons make 2 rows, and Submit moves up.
- Picked: gold border and gold value, `aria-pressed="true"`. No 1.05 scale.
- The grid is a group named "Your estimate".

---

## Battle: states

| State | Panel | Boss area | Ability buttons |
|-------|-------|-----------|---------------|
| Voting | Full panel | As above | Hidden (D-08) |
| Voted, waiting | Voted line | Upright: gets the freed height. Sideways: gets wider | Shown (row upright, grid sideways) |
| Spectator | Voted line, spectator copy | Same as voted | None |
| Last 30s, not voted | Countdown in ticket row | Same | Hidden |
| Warning showing | Same | Text in the warning line. Nothing moves | Same |
| Downed (you) | Same, voting still works | "You're down" banner inside the sprite box | As today |
| Teammate downed | Same | Downed hero widens, see "Revive" | Same |
| Revealing (`reveal` phase) | "Revealing estimates" | Boss stays visible, no attacking | Hidden |
| Discussion | Discussion panel | Boss only, no attacking | None |

The `reveal` screen has no boss today (BattleScreen.tsx:379-389). On phones it keeps the boss.

### Voted line (D-03)

Upright: one 44px button, full width, above the bar, up to 2 lines. Sideways: at the bottom of the right column, 200px column less 8px each side, 60px, up to 3 lines (about 12 characters each). 12px on 16px. Ends with a `ChevronUp` icon.

| Case | Copy |
|------|------|
| Voted | `You voted 5, waiting for 2` |
| Voted `?` or T-shirt | `You voted ?, waiting for 2` / `You voted M, waiting for 2` |
| Value unknown after a reload | `Your vote is in, waiting for 2` (the value stays secret, ScoreSubmission.tsx:196-203) |
| Nobody left | `You voted 5, revealing` |
| Spectator | `Spectating, waiting for 2` |

"2" is non-spectators who have not voted.

Tapping it opens **Ticket details**. While you are still voting, the ticket row does the same; in discussion, the status row does. Ticket details is a `ui/dialog`, size `sm`, shown as a bottom sheet under 640px. In order:

1. Ticket title in full, description, and the Jira link when a base URL is set.
2. Team status: `Developers 1/2`, `QA Engineers 0/1`, `All 1/3`, with "No members" as today.
3. Spectators: `You are watching. Developers and QA vote.`
4. **Your buttons**: icon, name and description of each ability and item. Only for a player who has voted and is not a spectator.
5. `run_round` holders (host, co-host), battle phase, once a vote is in: `Force Reveal Scores` with its caption.

There is no changing your vote from here. That matches today.

### Countdown (D-11)

- Only when the timer is on, under 30 seconds remain, and you can still vote.
- `0:29` in the ticket row: background `#7f1d1d`, border red-500, text red-100. No pulse with reduced animations.
- Announce "30 seconds left to vote" once. Do not read every second.
- Full remaining time is the first row of the menu at all times.

### Warning line (D-14)

One 16px line, 12px text, centred, under the HP bar. Its height never changes. Show the first that applies:

1. Special warning: the existing short text (`warning.strip`, today in BossStatusStrip.tsx:68). Longest is 23 characters.
2. `Silenced 4s` (you are silenced now), in `#ff6b6b`
3. `Phased out 3s`
4. `Slowed 4s`
5. `Phase 1 of 2`

- Each warning shows once (D-14). On phones, do not render `BossStatusStrip`, the two-line row, the Slowed chip beside the HP bar, or the ability bar's `Silenced` caption. Non-phone short windows keep the strip.
- Keep the polite live region with the full sentence (59-UI-SPEC Surface 2), and stay quiet before you vote.
- Remove "Hit Tab for controls" (BossDisplay.tsx:605-610).

---

## Battle: actions after voting

### Ability buttons (D-08)

Round 48px buttons. **At most 6**: ability 1, ability 2, Special, heal potion, damage boost, shield. Spectators get none. Order never changes. Locked or empty buttons stay in place, dimmed.

**Upright:** one row, 8px gaps. Six take 328px.

| Height, upright 375x667 | px |
|---|---|
| Header | 88 |
| Sprite box | 351 |
| Hero line | 64 |
| Caption line | 16 |
| Ability row | 48 |
| Gap | 8 |
| Voted line | 44 |
| Bar | 48 |
| **Total** | **667** |

**Sideways:** a 200px right column (8px side pad). From the top: menu button (44px, right aligned), a 3x2 grid of 48px buttons with 12px gaps (168 x 108, centred; abilities and Special on top, items below), 16px caption, then the voted line anchored at the bottom.

| Right column | 667x375 | 844x390 notched | 667x325 |
|---|---|---|---|
| Above the bar | 327 | 321 | 277 |
| Pad | 8 | 8 | 8 |
| Menu button | 44 | 44 | 44 |
| Gap | 8 | 8 | 8 |
| Ability grid | 108 | 108 | 108 |
| Gap | 8 | 8 | 8 |
| Caption | 16 | 16 | 16 |
| Gap | 8 | 8 | 8 |
| Voted line | 60 | 60 | 60 |
| Pad | 8 | 8 | 8 |
| Spare (above the voted line) | 59 | 53 | 9 |

| Left column | 667x375 | 844x390 notched | 667x325 |
|---|---|---|---|
| Header | 88 | 88 | 88 |
| Sprite box | 175 | 169 | 145 |
| Hero line | 64 | 64 | 44 |
| **Total** | **327** | **321** | **277** |
| Width | 467 | 550 | 467 |

The bar (48px) and bottom inset (21px notched) sit below. The boss keeps the height it had while voting.

Spectators get the same column without the grid and caption: menu button on top, voted line (spectator copy) at the bottom.

- Overflow: never wrap, never scroll. Upright, under 344px of width, buttons shrink to 44px (6 x 44 + 5 x 8 = 304px). A seventh button is a new decision.
- Caption: a pressed button's name for 1.5s, otherwise empty. It never says "Silenced" (the warning line does). Upright it is one line. Sideways it holds 15 characters a line; a longer name ("Divine Intervention", "Ballad of Heroes") takes a second 16px line in the gap and spare below, and nothing moves. Under 325px of usable height, use one line with an ellipsis.
- Press and hold (400ms, user request at walkthrough stop 6): a tooltip with the button's name, what it does and its lock, above the row upright and left of the grid sideways. Releasing hides it; a hold never uses the button.
- Cooldown, lock, silence and pending states keep today's rules (AbilityButton.tsx:81-103). A silenced button keeps its dimmed overlay with the seconds left. Special shows its 5s cooldown the same way. A countdown shows whole seconds in the icon's place. The "Special Attack" card and Q hint (PlayerController.tsx:1164-1196) do not show on phones.
- Special is labelled "Special attack". For a Cleric it is "Heal party" (`HeartPulse`), locked while silenced. On phones, Special never revives by distance for Bard or Paladin. **[P]**
- Items keep their emoji (16px) with the count under it (`x2`, 12px).
- Do not show the DEV XP grant in the phone layout.

Ability icons, `lucide-react`, 24px, each button named for screen readers by the full ability name **[P]**:

| Class | Ability 1 | Ability 2 |
|-------|-----------|-----------|
| Warrior | Shield Bash `ShieldAlert` | Berserker Rage `Flame` |
| Paladin | Holy Shield `Shield` | Divine Intervention `ShieldPlus` |
| Oathbreaker | Dark Smite `Sword` | Aura of Dread `Skull` |
| Cleric | Greater Heal `Heart` | Resurrection `Sunrise` |
| Bard | Inspire `Music` | Ballad of Heroes `ListMusic` |
| Ranger | Volley `ChevronsUp` | Eagle Eye `Eye` |
| Rogue | Backstab `Swords` | Shadow Step `Footprints` |
| Sorcerer | Fireball `Flame` | Meteor Strike `Zap` |
| Wizard | Arcane Missile `Wand2` | Time Warp `Hourglass` |
| Monk | Flurry of Blows `Hand` | Inner Peace `Wind` |

Special: `Star`. If an icon name is missing in the installed `lucide-react`, pick a close one, distinct within the class.

### Tap to attack (D-07)

- The sprite box is the only attack area, in the battle phase only, before and after voting. It is a button named `Attack {boss name}`, or `Heal {boss name}` for a spectator.
- In reveal and discussion it is not a button, and a tap does nothing. (Today discussion still passes an attack handler to the boss, BattleScreen.tsx:391-420.)
- A tap inside it does what a tap does today: a shot from your hero to the tap point (PlayerController.tsx:600-662). A spectator's shot heals the boss, as today (server/gameState.ts, attackBoss). `attack_player` is not offered on phones.
- Taps on the header, hero line, panel, voted line, ability buttons or bar never shoot. No Shoot, Jump or Special text buttons, and no D-pad in battle (`MobileControls` is not mounted here).

---

## Hero line (D-06)

A 64px band (44px compact) between the sprite box and the panel or ability row. It never overlaps the header, the panel or any control. Width W is the boss column, less 8px each side.

**What a place looks like**

| Place | 64px band | 44px band (compact) |
|-------|-----------|---------------------|
| Named (88 wide) | 44px sprite + 4px HP bar + 16px name = 64. 12px name, one line | not used |
| Standing (44 wide) | 40px sprite + 4px HP bar, bottom aligned | 40px sprite + 4px HP bar |
| Downed (88 wide) | 44px greyscale sprite + 4px gap (channel bar) + 16px red tag = 64 | The whole 88x44 place is a red tag over the dimmed greyscale sprite |
| Out (cannot be revived) | As standing or named, sprite greyscale at 40%, no HP bar, grey `Out` tag in the name row | 44x44: dimmed sprite with `Out` over it |

- **Your own hero:** where there is a name, the name is gold. Where there is no name, a 2px gold outline sits inside the place. Neither adds height.
- Long names get an ellipsis. A same-name suffix is kept: `Al... (2)`, never cut off.

**Which heroes show**

1. **Named layout:** the 64px band, and N x 88 is at most W. Everyone shows at 88px (4 upright; 3 in a sideways voting half; 5 in the after-voting column at 667x375).
2. Otherwise **slots**: S = the smaller of 8 and `floor(W / 44)`. A standing or Out hero costs 1 slot. A downed teammate costs 2. Your own hero always shows and costs 1, even when you are down (the banner tells you, and there is nothing to tap).
3. If everyone's cost adds up to S or less, show all.
4. Otherwise keep 1 slot for `+N`. Then add downed teammates in lobby order while 2 slots are free (at most 3). Then add standing heroes into what is left. `+N` counts everyone not shown.

The widest result is S x 44, which is never more than W.

| Where | W | S | 3 down, 32 players |
|-------|---|---|--------------------|
| 375 upright | 359 | 8 (352px) | you 1 + 3 downed 6 + `+N` 1 = 8 |
| 390 upright | 374 | 8 | same |
| 667x375 sideways, voting | 317 | 7 (308px) | you 1 + 2 downed 4 + 1 standing + `+N` 1 = 7 |
| 844x390 notched, voting | 359 | 8 | as 375 upright |
| 667x375 and 667x325, after voting | 451 | 8 | as 375 upright |
| 844x390 notched, after voting | 534 | 8 | as 375 upright |

- With nobody down: 1 player is centred; 32 players at 375 show 7 heroes and `+25`.
- Your hero is in the middle. Others fill right then left in lobby order, so places stay stable.
- `+N` is a 44x44 button named `{N} more players. Show everyone`. It opens a list (`ui/dialog`) of every player with HP, `Down` or `Out`, and Revive.
- Your own hero does not show a silence or slow icon, since the warning line says it (D-14). Teammates' icons stay.
- Status icons: at most 2, 16px, on the sprite's lower corner, debuffs first. Nothing hangs below the band.
- Damage, heal, DODGE, SILENCED and DRAINED popups rise no higher than the sprite box.
- Emote bubbles: above the hero, at most 2 lines, 3.5s as today, kept inside the screen and below the header. `pointer-events: none`.
- Spectators stand in the line at 70% opacity, as today.

### Revive (D-09)

- A downed teammate's tag reads `Down`.
- For a standing Bard or Paladin who is not a spectator, it reads `Revive` and the whole place (88x64, or 88x44) is a button named `Revive {name}`. It sends `revive_start`. **No distance rule.** The server does not check distance (the threshold at CombatManager.ts:210 is unused).
- While channelling (store `percent`, useGameState.tsx:116-129; 2.5s): everyone sees `Healing` (`Reviving` does not fit 88px) and a 4px gold bar. It is not tappable. Screen readers hear `Reviving {name}`.
- If the server refuses (`Cannot start revival`), show the refusal copy (see Copywriting) and keep the tag as `Down` for 3s, then return it to `Revive`. A refusal can be temporary.
- **Second knockdown:** the server allows one revive per fight (CombatManager.ts:1732). A downed hero who already has `revivedBy` in this fight reads `Down` with no button, for everyone. (A Cleric's party heal can still bring them back, so not `Out` yet.) `revivedBy` must not carry over from an earlier boss: reset it when a new fight starts if today's code does not.
- **Cannot be revived (`ghost`):** the server sends the client no ghost event, so a hero still down after `reviveEndsAt` has passed is Out (eventHandlers.ts:543-545). Tag `Out`, no button.
- **You are down:** the existing `DownedOverlay` text, placed at the top of the sprite box, never over the HP bar or the hero line. On phones cut its padding so it is at most 96px tall.

### Hero position on desktop screens

Positions are shared as world percentages (PlayerController.tsx:494-498, server/gameState.ts:540-550). A phone screen maps badly onto that space.

**[P]** A phone does not convert its screen position. On entering battle it sends one fixed spot: your place in the shared start line (`heroSpot`, by your index in lobby.players; `y = 18`). Desktop heroes start in the same line, which begins on the left third and stays left of the vote panel. Phones lay out their own line and ignore received positions. Shots and bubbles start at the hero as drawn on that screen. Your own boss-hit check uses your place in the line.

Required check: at 1280x720 and 1920x1080, a phone hero is drawn 60 to 260px above the bottom and within the middle 60% of the width. Tune the two constants if not.

---

## Menu (D-10)

**Button:** 44x44, `Menu` icon, secondary surface, top right. Accessible name `Menu`, `aria-haspopup="dialog"`.

**Panel:** `ui/dialog` (`DialogContent size="sm"`), title `Menu`. A bottom sheet under 640px, centred above that; the body scrolls, the X stays (dialog.tsx:36-75, overlays.css). Rows are full width, 48px, icon plus label, 14px.

| Order | Row | Shown | On tap |
|-------|-----|-------|--------|
| 1 | `Voting time left 4:12` (text, not a button) | Timer on, battle phase | nothing |
| 2 | `Emote` (`MessageCircle`) | battle phase only; the server drops emotes elsewhere (websocket.ts:827-840) | Closes menu, opens `EmoteModal` |
| 3 | `Team Stats` (`Trophy`) | team competition exists | Opens `TeamCompetitionModal` |
| 4 | `Sound on` / `Sound off` (`Volume2`/`VolumeX`) | always | Mutes all, `aria-pressed` |
| 5 | `Settings` (`Settings`) | always | Closes menu, opens the existing settings sheet |
| 6 | `Replay tutorial` (`HelpCircle`) | always | As `HelpMenu` |
| 7 | `Reset all hints` | always | As `HelpMenu` |
| 8 | divider, `Abandon Quest` (`LogOut`, red) | `end_game` holders in battle, scoring, reveal, discussion | Opens `AbandonQuestModal` |

- Abandon always confirms through the existing modal. Cancel has focus first (AbandonQuestModal.tsx:51-56).
- Focus moves into the dialog, is trapped, and returns to the menu button (`useReturnFocus`). Escape, the X and the backdrop close it.
- The menu and Ticket details close when the game phase changes.
- Keep exactly one `SettingsPopover` mounted, since its content lives with its trigger. It must open above everything.
- The menu button keeps `data-hint-target="help-menu"`.
- On phones remove: the corner mute and Settings, the timer box, the "E Emote" hint, the Team Stats button, the panel's show/hide arrow, the HUD help and Abandon buttons.

## Bottom bar (D-12)

48px plus `--safe-bottom`: portrait button (44px, 32px image), your HP bar (fills the width, 12px tall, named "Your HP 80 of 100"), then `0/2` (named "0 of 2 tickets done").

The portrait button is named `Your hero: {name}, {class}. Show details`. The bar keeps `data-hint-target="player-hud"`, the portrait button `player-info`.

Tapping the portrait or HP opens a `ui/popover` above the bar: name, class, team, level and XP bar, and `Host` or `Co-host`.

---

## Reveal and discussion

### Limit Break (D-16)

- On phones `CountdownOverlay` fills the sprite box only. It is not fixed to the screen. The HP bar stays visible. It does not block taps outside the box.
- Stack, 117px: combo line 16 + 4 + `LIMIT BREAK` 20 + 4 + number 48 + 4 + `Damage 2.7x` 21.
- Under 117px of box: number at left, the text lines at right.
- `ComboNotification` does not float separately on phones. Its name and multiplier take the first line, for example `Consensus Ultimate! 3.0x`, wrapping inside the box.
- With 3 seconds or less, the first line reads `Multiplier dropping!`.
- After the count, `STRIKE!` at 16px.
- Reduced animations: no pulse, scale or bounce (CountdownOverlay.tsx:15-22, 56, 77).

### Discussion (D-05)

The panel takes the voting panel's place. No hero line or ability buttons, as today (BattleScreen.tsx:391-420). No attacking.

Upright, the boss keeps header plus sprite box, 222px. It gives way to the votes list, down to 184px (88 + 96), so the list never drops under 88px. Sideways, the panel is the right column (half width).

| Panel part | px at 375x667 | at 667x375 | at 844x390 notched | at 375x548 |
|------------|---------------|------------|--------------------|------------|
| Pad | 8 | 8 | 8 | 8 |
| Status row | 44 | 44 | 44 | 44 |
| Gap | 8 | 8 | 8 | 8 |
| **Votes list (scrolls)** | 169 | 99 | 93 | 88 |
| Gap | 8 | 8 | 8 | 8 |
| Vote grid: 5 columns, 2 rows of 44px | 96 | 96 | 96 | 96 |
| Gap | 8 | 8 | 8 | 8 |
| Action row (pinned) | 48 | 48 | 48 | 48 |
| Pad | 8 | 8 | 8 | 8 |
| **Panel total** | **397** | **327** | **321** | **316** |
| Boss area (upright) | 222 | | | 184 |
| Bar | 48 | 48 | 48 + 21 inset | 48 |

**Short panel (under 316px, for example 667x325):** the status row leaves the panel. Its text becomes the first line of the list (still opening Ticket details), and the sideways menu button moves to the boss name row. Panel: 8 + list 101 + 8 + grid 96 + 8 + action 48 + 8 = 277.

**Widths.** The font is as wide as its size for each character. The panel has 359px for content upright and 317px sideways at 667.

- **Status row:** two 12px lines, left aligned. It is a button that opens Ticket details; sideways the menu button sits beside it (265px left for text).
  - Line 1: `All teams agree`; else `No team voting` (no team takes part); else `Votes differ` (a team is split); else `No agreement yet`.
  - Line 2: `Your vote 5`, or `Spectating`.
- **Votes list:** per team a heading (`Developers, split`, `QA Engineers, agreed`), then tally chips (`5 x3`, at least 44px tall; a developer or QA taps one to pick that value), then one row per player sorted by vote: name (ellipsis, suffix kept), `You`, role mark, value. Rows are 32px, or 44px for a host because of the actions button. The host or auto-advance sentence (`Every team agreed...`, `Advance Now unlocks when...`, `No team is taking part...`) is its first line and may wrap.
- **Large team:** only this list scrolls. With 32 players it is still one list.
- **Vote grid:** developers and QA only. At 317px five columns are 57px each.
- **Action row: always exactly one 48px row**, 8px gap, buttons sharing the width equally, 12px 700 text, 8px side padding. Each half is 154px at 317px, room for 11 characters.

| Who | Action row | Top of the list |
|-----|------------|-----------------|
| Developer or QA without `run_round` | `Update Vote` (disabled: `No Change`) | nothing |
| Developer or QA with `run_round` | `Update Vote` and `Advance Now` | `Finalize ticket` when not all agreed |
| Spectator with `run_round` (host or co-host) | `Advance Now` | `Finalize ticket` when not all agreed |
| Spectator without it | no action row, no grid; the list takes both | nothing |

- The action row follows the permission, not the team, as today (`canRunRound`, Discussion.tsx:136-160).
- `Advance Now` is disabled until all teams agree.
- `Finalize ticket` is a full-width 44px button. It shows whenever `!allAgreed`, as today (Discussion.tsx:167-173): a split, a team that voted all `?`, or no team taking part. It opens the existing `TeamFinalizePanel` in a dialog.
- **Order at the top of the list:** short-panel status text, `Finalize ticket`, host sentence, votes. All of it scrolls with the list. Exception (2026-12-27): `Advance Now unlocks when...` comes after the votes, because sideways it pushed them out of view.
- Gold border: `Advance Now` when it is enabled; otherwise `Update Vote`.
- Ticket title and description: tap the status row for Ticket details.

---

## Lobby (D-17, D-18)

```
Upright                          Sideways
+---------------------------+    +------------------------------------------+
| Phone check          [=]  |    | Phone check [Party][Tickets][Invite][Tavern][=]|
| 4/32 players, 2 tickets   |    | tab content (scrolls)                    |
| [Party][Tickets][Invite][Tavern]| [chat] [ Ready Up ]                     |
| tab content (scrolls)     |    +------------------------------------------+
| [chat] [    Ready Up    ] |
+---------------------------+
```

| Block | Upright | Sideways |
|-------|---------|----------|
| Header | 56px | joins the tab row |
| Tabs (`ui/tabs`) | 48px (44px triggers) | 48px |
| Content (only this scrolls) | rest (503px at 667) | rest (271px at 375) |
| Bar | 60px plus inset | 56px plus inset |

The bar is part of the grid, so it covers nothing. Sideways, the counts line moves to the top of the Party tab and the name truncates.

**Bar:**

| Who | Buttons |
|-----|---------|
| Player, co-host | Chat (48x48, `MessageCircle`, name "Send emote message"), `Ready Up` / `Ready` (`aria-pressed`) |
| Can start the round (`run_round`) | Chat, then `Begin Battle! (2 tickets)` or `Start Estimating! (2 tickets)` (existing `getStartButtonLabel`, may wrap to 2 lines). With no tickets: disabled, `Add a ticket first` |

**[P]** For anyone who can start the round, the Ready toggle moves to the top of the Party tab, so it is not lost.

"Can start the round" is `canRunRound` (Lobby.tsx:687), so a co-host with that right sees the start button.

**Tab widths.** At 12px the labels are 60 (Party), 84 (Tickets), 72 (Invite) and 72px (Tavern). With 4px side padding in each trigger (68, 92, 80, 80), 8px gaps and an 8px row margin: 320 + 24 = 344px of 359. Each trigger is 44px tall. The dot sits inside the trigger's top right corner. Sideways, the tabs (344) and menu button (44) leave the name 247px at 667 (153px with 47px side insets); it truncates.

### Every control in Lobby.tsx, and where it goes

| Today (Lobby.tsx lines) | Phone |
|-------------------|-------|
| Music status text, mute, audio Settings, top right (1016-1019) | Lobby menu |
| Lobby name, tap to edit, input, save, cancel (1022-1063) | Header. Save and cancel are 44px |
| Game mode badge, hint, Battle/Simple toggle (1064) | Party tab, top |
| Lobby code and copy button (1065-1076) | Invite tab |
| Co-host note (1077-1081) | Party tab |
| Copy Invite Link, "copied" notice (1086-1090, 1112-1120) | Invite tab. Notice sits in the flow under the button |
| Show/Hide QR Code, QR, caption (1091-1097, 1123-1137) | Invite tab. **[P]** QR is shown directly (160px), so no toggle. Sideways: QR left, buttons right |
| Lobby Settings dialog (1100-1108) | Lobby menu |
| Teams title, help, empty state (1145-1160) | Party tab. Copy becomes `Tap a team to join.` |
| Three team buttons with description and count (1161-1200) | Party tab, full width |
| Roster chips: class icon, name, level, role, ready tick, host actions menu (1202-1235) | Party tab. One 44px row per player; actions button 44px. A long name gets an ellipsis but keeps its same-name suffix ` (2)` |
| Ticket input, Add, tip, duplicate notice (1246-1276) | Tickets tab. Label `Add tickets`, placeholder `JIRA-1, JIRA-2` |
| Ticket rows with link and Remove (1280-1311) | Tickets tab. Title up to 2 lines; Remove is a 44px `Trash2` named `Remove {title}` |
| Empty ticket text (1313-1317) | Tickets tab |
| Start button (1319-1329) | Bar. Not repeated in the tab |
| Player count (1335-1337) | Header counts line |
| Waiting for host text (1338-1342) | Party tab, top |
| Tavern scene, avatars, tap own to jump, bubbles, spells, dark and chaos overlays, dragon (1348-1771) | Tavern tab |
| D-pad and Jump (1799-1805) | Tavern tab only |
| Emote button and Ready button (1774-1790) | Bar |
| Emote dialog (1792-1797) | Unchanged |

**Lobby menu** (same component and look as the battle menu). Rows in this order:

| Order | Row | Shown to (today's code) |
|-------|-----|-------------------------|
| 1 | `Lobby settings` | `lobby_settings`: host, co-host (LobbySettingsDialog.tsx:145) |
| 2 | `Sound on` / `Sound off` | everyone |
| 3 | `Settings` | everyone; its boss music section is host only (`youtube`) |
| 4 | Status line: `Music playing` or `Music stopped` (text, not a button) | `Music playing` while custom boss music plays: everyone. `Music stopped` otherwise: everyone but the host (MusicControls.tsx:19-26) |

### Tavern tab

- The scene fills the content area. Keep it mounted on other tabs with `visibility: hidden`, **not** `display: none`: positions are scaled from its width (Lobby.tsx:513-520, 840).
- Upright: a 112px strip under the floor holds the D-pad (left) and Jump (right), so controls never cover an avatar. The D-pad is up over left, down, right: 160 x 104 with 8px gaps (today 4px), 4px above and below. Drop today's 24px bottom padding in this strip; the lobby bar below handles the inset.
- Sideways: D-pad in a 164px left gutter, Jump in a 72px right gutter, scene between them.
- D-pad buttons 48px with 8px gaps, Jump 56px. The `JUMP` label goes from 10px to 12px (MobileControls.tsx:51). This is where FIX-09 applies now.
- Keyboard movement and spells keep working on all tabs as today.
- Screen shake is off with reduced animations.

### Change cues

- A gold 8px dot on a tab that is not open, cleared on opening it. Screen reader text: `new changes`.
- Party: join, leave, team or ready change. Tickets: added or removed. Tavern: another player's emote or spell. Invite: never.
- The header counts update live on every tab. Existing toasts stay.
- No automatic tab switching.

Default tab: Party. Keep the open tab through rotation.

Tutorial: see "Tutorial targets" under "Across screens".

---

## Avatar selection (D-19)

```
Upright                        Sideways
| Welcome, Host             |  | [picture]          | [c][c][c][c][c]  |
|        [picture]          |  | Name, description  | [c][c][c][c][c]  |
|   Name, description       |  | (scrolls)          |                  |
| [c][c][c][c][c]           |  |------- [ Confirm Avatar ] ------------|
| [c][c][c][c][c]           |
| [     Confirm Avatar    ] |
```

- Ten classes, **5 columns, 2 rows**, portrait only, square cells of at least 56px, 8px gaps. All ten show without swiping. Turn off the carousel on phones (retro.css:406-461).
- Above the grid: portrait (160px upright, 96px sideways), class name (16px), description (14px). Stats, specialties, combat effects and mastery bar follow in the same area, which is the only part that scrolls.
- Confirm in a 60px bottom bar.
- The grid is a `radiogroup`; each cell is named by class, with arrow key support. Picked: 3px gold border and a `Check` mark. Expert or Master shows a small `Star` on the cell, with the tier in its name.
- Default pick stays Warrior.

---

## Results and end screens (D-20)

Keep `EndScreenShell`. Its content scrolls. The bar is one 44px main button (60px bar plus inset).

| Screen | Host rights (today's code) | Bar, with rights | Bar, without | With the results |
|--------|----------------------------|------------------|--------------|------------------|
| Ticket complete | `run_round` (TicketCompleteScreen.tsx:65) | `Next Ticket` | `Waiting for host...` | `Copy Results` under the result card (`run_round`) |
| Victory | `end_game` (VictoryScreen.tsx:49) | `Back to Lobby` | `Leave Game` | `Copy All Results` above the ticket list (`end_game`) |
| Session ended | `end_game` (GameOverScreen.tsx:17) | `Back to Lobby` | `Leave Game` | none |

**Results menu.** A menu button replaces the corner mute and Settings at top right. Rows in this order:

| Order | Row | Shown to |
|-------|-----|----------|
| 1 | `Sound on` / `Sound off` | everyone |
| 2 | `Settings` | everyone; boss music section host only (`youtube`) |
| 3 | Status line `Music playing` / `Music stopped` | as in the lobby menu |
| 4 | divider, `Abandon Quest` in red (Simple: `End Session`) | ticket complete only, `run_round` |

- The button scrolls with the page, as the music controls do today (EndScreenShell.tsx:80-91).
- Content starts 56px down, so the button covers nothing.
- The copy error text shows under its button. Keep the 4s lock on Next Ticket.

---

## Across screens

**Connection badge [P].** On phones the "Online" badge is hidden (the `data-connection-pill="quiet"` rule, retro.css, via `useQuietConnectedPill`). Reconnecting, Offline and Issues show as the 44px-row icon at the right end of the bottom bar, which keeps room for it (`usePillBar`). Screens with a bar: battle, lobby, avatar, end screens.

**Toasts [P].** Today they sit top right (sonner.tsx:19) and would cover the HP bar or menu. On phones: top centre, just below the header, over the boss or content. In a sideways battle they are centred over the boss column and never cover the right column. Do not show the "Estimate Submitted!" toast in phone battle; the voted line says it.

**Other floating pieces** (`TeamCelebration` top right, `TierUpToast` bottom right): on phones keep them inside the sprite box or content area, with no pointer events. A level-up (`LevelUp.tsx`, user request at walkthrough stop 9, the same on desktop) darkens the lair behind the boss and heroes and floats "LEVEL UP!" with the level over your own hero for 2 seconds, once any intro card has closed. It never blocks taps.

**Over the boss.** Only these may cover the sprite box: damage, heal, DODGE, SILENCED and DRAINED popups; emote bubbles; toasts (including `TeamCelebration` and `TierUpToast`); the "You're down" banner; Limit Break; the level-up text. None blocks a tap outside itself. Full-screen layers (boss intro card, open dialogs) are a separate case.

**Tutorial targets.** Keep every existing `data-hint-target` on the element that replaces it. A step whose target is hidden already skips itself (TutorialOverlay.tsx:60-80).

| Target | Phone element |
|--------|---------------|
| `boss-health` | Boss HP bar |
| `vote-cards`, `vote-submit` | Vote grid, Submit (Simple's card hand keeps its own) |
| `ability-bar`, `item-bar` | The ability buttons (abilities and Special), the item buttons. Keep two wrappers, laid out as one row or grid |
| `player-hud`, `player-info` | Bottom bar, portrait button |
| `help-menu` | Battle menu button |
| `lobby-welcome`, `lobby-invite` | Lobby header, Invite tab trigger |
| `lobby-start`, `lobby-ready` | Bar start button; Ready toggle (bar, or Party tab for a starter) |
| `avatar-grid`, `avatar-confirm` | Class grid, Confirm Avatar |
| `boss-telegraph` | Unchanged (the component is not mounted today) |

**Removed on phones:** the rotate prompt (D-04; delete `RotateDeviceOverlay` and update BossIntroCard.test.tsx:272-296, SimpleScreen.test.tsx:245, battleRenderScope.test.tsx:101, e2e/new-bosses.spec.ts:166, e2e/overlays.spec.ts:114), and every keyboard hint.

**Boss intro card (D-15):** unchanged.

**Simple mode (D-21):** run the overlap checks on the lobby, round table, card hand, discussion and results. Fix overlaps with spacing only. Keep the Phase 57 design. The lobby and end screens are shared, so they get the phone layouts above.

---

## Accessibility

- Touch targets at least 44x44, with 8px between neighbours in rows and grids. This includes tab triggers, tally chips, ticket remove, player actions, save and cancel. The one exception is hero places, which sit edge to edge (see size exceptions).
- Text at least 12px. Contrast at least 4.5:1 for text and 3:1 for control borders and icons.
- Focus: 2px gold outline on every control.
- Reduced animations means `useReducedMotion() || useQuality(s => s.animations === 'reduced')`. Then: no panel or sheet slide, no pulse on Revive or countdown, no Limit Break scale, no screen shake, no boss hover. Changes happen at once. Otherwise transitions are 200ms or less.
- Voted line: announce its text once when you vote.
- Warnings, silence, drained and downed keep today's spoken sentences.
- Do not steal focus from dialogs (keep the guard in PlayerController.tsx, `ref` handler).
- Keep the re-render guard: narrow store selectors (battleRenderScope.test.tsx).

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA, voting | `Submit: 5`. Nothing picked: `Pick a value` (disabled) |
| Other main buttons | `Update Vote`, `Advance Now`, `Finalize ticket`, `Ready Up`, `Begin Battle! (N tickets)`, `Confirm Avatar`, `Next Ticket` |
| Voted line | `You voted 5, waiting for 2` (variants above) |
| Tabs | `Party`, `Tickets`, `Invite`, `Tavern` |
| Menu rows | See "Menu" |
| Empty state, no tickets | Host: `Add tickets to begin the battle`. Others: `Waiting for host to add tickets...` |
| Empty state, no players | `No Adventurers Yet` / `Share the lobby code to invite your party!` |
| Empty state, no votes | `No votes submitted yet` |
| Error, copy invite fails | `Couldn't copy. Press and hold the link to copy it.` with the link shown as text |
| Error, copy results fails | Existing `COPY_FAILED_MESSAGE` |
| Error, revive refused | `Couldn't revive {name}. Try again in a few seconds.` (replaces the server's `Cannot start revival` on phones; `{name}` is the hero you just tapped) |
| Error, server refuses any other action | Existing server message in a toast |
| Accessible names | Portrait: `Your hero: {name}, {class}. Show details`. Chip: `{N} more players. Show everyone` |
| Destructive: Abandon Quest | `Abandon Quest?` / `Are you sure you want to abandon this quest?` / `All progress will be lost and you'll return to the lobby.` / `This action cannot be undone!` Buttons `Cancel`, `Abandon Quest` |
| Destructive: End Session (Simple) | Existing `END_SESSION_MODAL` (`End this session?`, confirm `End Session`, red) |
| Remove ticket, Force Reveal | No confirm, as today. `Force Reveal Scores` and the confirm button in `TeamFinalizePanel` are not red on phones (D-22): standard border |

No keyboard words on phones ("Hit Tab", "E", "Q", "Click"). Say "Tap".

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | none added (existing `dialog`, `popover`, `tabs`) | not required |
| Third-party | none | not applicable |

---

## Checks that must pass

### Automated

Sizes: **375x667, 667x375, 390x844, 844x390**, touch on. Run the two notched sizes also with the safe variables set (upright 47/34, sideways 47 left and right, 21 bottom). Add 375x548 and 667x325 for the voting, voted and discussion states.

Mark these with test ids: boss name, HP bar, warning line, sprite box, hero line, each hero, ticket row, each vote button, Submit, voted line, ability caption, each ability button, menu button, status row, votes list, each tally chip, action row, Finalize ticket, bar, tabs, lobby bar buttons.

At every state and size:
1. **No overlap:** boxes of name, HP bar, warning line, ticket row, vote buttons, Submit, voted line, caption, ability buttons, menu button, status row, votes list, action row and bar do not intersect each other or the hero line.
2. **On screen:** every one is fully inside the viewport minus insets.
3. **Tappable:** `elementFromPoint` at each control's centre is that control or a child of it.
4. **Size:** every visible button, link, input and tab is at least 44x44.
5. **No page scroll:** `scrollHeight <= clientHeight` and `scrollWidth <= clientWidth` in battle and lobby shells.
6. **Text:** no visible text under 12px; no clipped text except the intended ellipsis.
7. **No keyboard hints** and no "Rotate Your Device" text.
8. **Boss visible:** the sprite box is at least 96px tall in every state, and nothing covers it except what "Over the boss" lists.
9. **Discussion:** the votes list is at least 88px tall and the action row is one 48px row.
10. **Hero line:** its contents are never wider than W or taller than the band.

States: avatar; each lobby tab (host and player, 0 and 2 tickets); voting (Fibonacci and T-shirt, 200-character ticket title); voted; spectator; countdown; special warning; downed (as downed and as Bard, 3 down); discussion (16 players, as voter, host, spectator host and spectator; split, all `?`, no team taking part); Limit Break; ticket complete; victory; session ended; Simple table.

Players: 1, 4, 8 and 32 for the hero line.

Behaviour:
- Turning the phone keeps the picked value and the open lobby tab.
- A tap on a vote button, bar or ability never fires a shot. A tap in the sprite box does.
- Revive works from any place in the line. A refused revive shows `Revive` again after 3s. An Out hero has no button.
- A tap in the sprite box during reveal or discussion does nothing.
- A warning appearing moves nothing by even 1px.
- Abandon Quest needs the confirm.
- Desktop 1280x720 screenshots of lobby, battle and results are unchanged.
- Phone hero position on desktop (see "Hero position").

Keep the CI addition to one spec that resizes one session, because the browser job has hit its 45-minute limit. The wider set can follow the `scripts/e2e/forced-boss.mjs` pattern.

### Needs a real phone (user acceptance)

- Safari and Chrome with browser bars shown and hidden: nothing to scroll to reach Submit.
- Notch and home bar clearance, both ways up, and rotating mid-vote.
- The on-screen keyboard on ticket entry, lobby rename and emote.
- Thumb reach and mis-taps on the ability buttons (both layouts) and hero Revive.
- Readability of 12px pixel text, and recognisability of the ability icons.
- Tavern D-pad hold and release.
- Screen locked and unlocked during a vote.

---

## Choices made here

| # | Choice | Reason |
|---|--------|--------|
| 1 | Panel is anchored to the bottom; the boss gets all spare height | Survives short browsers |
| 2 | Warning order: special, Silenced, Phased out, Slowed, Phase | One line (D-14) |
| 3 | Long ability names take a second caption line sideways | 15 characters fit the 200px column |
| 4 | Six-button cap, ability icons, caption line for names | Names do not fit |
| 5 | Phone Special never revives by distance | Revive is by tap (D-09) |
| 6 | Hero line: 8 slots, downed take two, then `+N` with a list | 32 players |
| 7 | Own hero: gold name, or gold outline where there is no name | No added height |
| 8 | Channel tag reads `Healing`; an unrevivable hero reads `Out` | `Reviving` does not fit 88px |
| 9 | Phones send a fixed position | Heroes look sensible on desktop |
| 10 | "Agree" is tapping a teammate's value | No new mechanic |
| 11 | Force Reveal lives in Ticket details | Not in D-10's menu list |
| 12 | Special attack, items and abilities stay hidden before voting | D-08 |
| 13 | Discussion buttons use 12px; Finalize sits at the top of the list | One action row |
| 14 | A short discussion panel drops its status row | Keeps 88px of votes |
| 15 | Connection badge: hidden when online, else in the bar | It overlapped controls |
| 16 | Toasts below the header; no vote toast | They covered the HP bar |
| 17 | QR shown directly on the Invite tab | It has its own tab |
| 18 | Starter's Ready toggle moves to the Party tab | The bar holds the start button (D-17) |
| 19 | Lobby and end screens use the same menu | One pattern |

---

## Checker Sign-Off

- [ ] Dimension 1 Copywriting: PASS
- [ ] Dimension 2 Visuals: PASS
- [ ] Dimension 3 Color: PASS
- [ ] Dimension 4 Typography: PASS
- [ ] Dimension 5 Spacing: PASS
- [ ] Dimension 6 Registry Safety: PASS

**Approval:** pending
