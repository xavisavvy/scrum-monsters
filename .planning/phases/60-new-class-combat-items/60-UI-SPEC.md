---
phase: 60
slug: new-class-combat-items
status: approved
shadcn_initialized: false
preset: none
created: 2026-12-31
---

# Phase 60: UI Design Contract

> The Artificer and four new combat items: phone Items button and panel, desktop item bar, the Exposed indicator, class identity, avatar picking, mastery, combo and the claw block move.
> D-01 to D-21 in 60-CONTEXT.md are locked. **[Default]** marks a choice made here; the user can review them all under "Defaults chosen". "Verified" means read in code.
> Sizes come from arithmetic, not from a running build. The checks at the end are required.
> Player-facing text follows 59-CONTEXT.md D-22 (no em dashes, no exclamation marks, no hype, no groups of three).
> Combat effects are Battle mode only. In Simple mode the Artificer is an avatar with a block move.

---

## Read first: where the code and the context disagree

| # | Finding (verified) | What this contract does |
|---|--------------------|-------------------------|
| 1 | D-10 says the Bomb **misses** a phased-out Heisenbug. D-14 says an item that would do nothing **isn't used up**. A miss does nothing. | **Settled by the user, 2026-12-31:** the Bomb is refused and kept. D-10 is updated. |
| 2 | `useItemStore` sets `pendingItem` on use and clears it only on `item:used` / `item:effect_applied`. A refusal (`game_error`) never clears it, so **one refused item would block every item** until the lobby changes. D-14 makes refusals normal. | Must fix: clear `pendingItem` on `game_error` (as `useAbilities` does for `pendingAbility`). |
| 3 | The server never re-sends inventory on rejoin or reload (`ItemManager.getInventory` has no caller). With D-17 the bar then looks empty while the server still holds items. | **[Default]** Send the counts on rejoin. |
| 4 | `ItemManager.useItem` consumes a Heal Potion at full HP today. | D-14: refused, not used up. |
| 5 | `item:awarded` carries no giver, and there is no event that clears cooldowns. | Needs a `fromPlayerId` on the award and a new cooldowns-reset event. |
| 6 | The Special's 5 s cooldown is client-only (`useSpecialAttack`). | **[Default]** Cold Brew finishes the two **ability** cooldowns only (D-12). |
| 7 | Phone action buttons, items included, show only **after you have voted** (66 D-08). A silenced phone player who hasn't voted can't use a Cleanse yet. | Unchanged. Silence does not block items on the server, so Cleanse works once the button is there. |
| 8 | The phone `WarningLine` shows one thing at a time. | Exposed and Slowed share one line, and the HP bar gets an outline (Surface 4). |
| 9 | No combo has an icon today (`ComboNotification` is text only). | **[Default]** Field Upgrade gets none either. |
| 10 | The `hint:first-item` tutorial text says items "expire on victory". `resetInventories` is never called, so they don't. It also has an em dash. | **[Default]** New text in Copywriting. |

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (no `components.json`; do not add one) |
| Preset | not applicable |
| Component library | Existing only: `ui/dialog`, `RoundButton` (`AbilityButton.tsx`), `HealthBar`, `AvatarGrid` |
| Icon library | `lucide-react` (`Backpack`, `ScanSearch`, `PackagePlus` are all present in the installed version). Items keep emoji |
| Font | `Press Start 2P`, `Courier New`, monospace |
| Motion | CSS transitions and the existing `ClassMoveFx`. No new library |

---

## Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Gap between stacked boss chips, desktop item cells in a short window |
| sm | 8px | Gaps between item buttons, panel rows and grid cells |
| md | 16px | Dialog body padding |
| lg | 24px | Desktop left offset of the item bar (existing) |
| xl, 2xl, 3xl | 32, 48, 64px | 48px round button and panel row minimum |

Exceptions: 2px outlines and borders; 3px picked-avatar border (existing); 12px gap in the sideways ability grid (66); 44px compact buttons; 56px desktop item cell (existing); 12px desktop avatar card gap (existing); 1px outline offset (existing on avatar cells); 28px boss HP bar row (existing); 72px sideways avatar cell.

---

## Typography

| Role | Size | Weight | Line height | Used for |
|------|------|--------|-------------|----------|
| Label | 12px | 400 / 700 | 16px | Panel item name (700) and effect (400), counts, chips, warning line, banner |
| Body | 14px | 400 | 1.5 | Toasts, avatar description |
| Heading | 16px | 700 | 20px | Avatar class name, panel title `Items` at 640px and wider |

Two weights: 400 and 700. On phones the panel title is 14px, from the shared `overlayTitleClass`; don't override it. Nothing on a phone is below 12px. Existing desktop sizes are unchanged.

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#1a1a2e` and lair art | Backdrops (unchanged) |
| Secondary (30%) | `#16213e`, border `#333366` | Items panel, rows, dialogs |
| Accent (10%) | `#ffd700` | No new use. Focus outline, picked avatar, main button border (existing) |
| Artificer teal | `#2DD4BF` | Artificer class colour, Exposed chip border, Exposed HP bar outline, Exposed phone text |
| Teal pale | `#CCFBF1` | Exposed chip text |
| Neutral grey | `#9ca3af` | Items button border |
| Destructive | `#e94560` | Nothing. Using an item needs no confirm |

Teal is reserved for the Artificer's identity and the Exposed effect. Do not use it for items or generic controls.

**Art copper:** `#C87941`. Art only, never a label (D-19).

### Contrast (computed, WCAG 2.1)

| Foreground | Background | Ratio |
|------------|------------|-------|
| `#2DD4BF` | `#16213e` | 8.54 |
| `#2DD4BF` | `#1a1a2e` | 9.16 |
| `#2DD4BF` | `#1f2937` (details panel) | 7.89 |
| `#2DD4BF` | `#213e48` (specialty tag, teal at 12.5% on `#1f2937`) | 6.11 |
| `#2DD4BF` | `#4d4d4d` (70% black over white, worst case chip) | 4.54 |
| `#CCFBF1` | `#4d4d4d` | 7.50 |
| `#2DD4BF` | `#000000` | 11.28 |
| white | `#2DD4BF` | **1.86, fails** |

White text on teal is not allowed. The letter fallbacks in `AvatarGrid` and `CharacterDetailsPanel` draw white on the class colour, so the Artificer must have placeholder image files until the art is approved.

### Distinct from all ten class colours (CIEDE2000 difference from `#2DD4BF`)

| Cleric `#F0F8FF` | Ranger `#228B22` | Paladin `#FFD700` | Bard `#9370DB` | Wizard `#4169E1` | Rogue `#2F4F4F` | Oathbreaker `#8A2BE2` | Monk `#8B4513` | Sorcerer `#FF4500` | Warrior `#B22222` |
|---|---|---|---|---|---|---|---|---|---|
| 27.1 | 30.3 | 40.1 | 45.6 | 46.4 | 46.5 | 55.3 | 59.6 | 64.0 | 71.1 |

All are far apart (the closest is 27). Copper `#C87941` is only 14.4 from Sorcerer and 20.6 from Monk, which confirms D-19.

---

## The Artificer

### Identity

| Field | Value |
|-------|-------|
| Id / name | `artificer` / `Artificer` |
| Order | Last (11th) in `AVATAR_CLASSES` |
| Description | `Tinkerer who keeps the party stocked` |
| Color | `#2DD4BF` |
| Class icon | 🔧 |
| Projectile | ⚙️ |
| Role | `dps` (never `healer`, D-05) |
| Stats **[Default]** | str 10, dex 14, con 12, wis 12, int 20, cha 10 (78, the panel's total) |
| Specialties | `Gadgets`, `Weak Spots`, `Supplies` |

### Abilities and combo

| Slot | Name **[Default]** | Tier | Icon (round button) | Border (existing rule) | Description |
|------|------|------|------|--------|-------------|
| 1 | `Weak Point` | Expert | `ScanSearch` | blue (debuff) | `The boss takes 25% more damage for 8s. The team attack is not boosted.` |
| 2 | `Supply Drop` | Master | `PackagePlus` | blue (buff) | `Gives 3 random items. You get one, and so do the 2 allies holding the fewest.` |
| Special | `Special attack` | all | `Star` | yellow (existing) | unchanged |
| Combo | `Field Upgrade` | - | none | - | With Rogue, Monk or Warrior |

- Descriptions are generated from the definition's numbers (Phase 54 D-15). `describeAbility` must word the new debuff separately, or it will say the boss attacks slower.
- Cooldowns: 20 s and 60 s.
- Phone: names fit the sideways caption (15 characters). Desktop square buttons truncate names as they do today, with the full text in the tooltip.
- `ComboNotification` shows `Field Upgrade!` in its existing amber style, with no change to the component. (The exclamation mark is the component's own.)

**Supply Drop edge cases [Default]:**

| Case | Rule |
|------|------|
| "Allies" | Every connected non-spectator except the caster. Fighting allies first, then downed ones. Ties go to lobby order |
| Anyone, caster included, is at 5 of the rolled item | Roll another type they have room for. An ally full of all seven is skipped for the next ally |
| Fewer than two allies can take one | The spare items go to the caster, so the total stays 3 (D-04) |
| The caster is full of all seven | Allies still get one each; the caster's share is lost |
| Nobody can take any | Refused, no cooldown: `Everyone's bags are full. Supply Drop not used.` |

### Mastery

No new component. `MasteryProgressBar`, `MasteryBadge`, the phone grid star and `TierUpToast` work from the class id, with tiers Novice, Expert and Master. Locked abilities show the existing lock overlay and `Locked until Expert` / `Master`.

### Avatar selection (11 classes)

| Width | Layout |
|-------|--------|
| Phone upright | **6 columns, 2 rows (6 + 5)**, centred second row (flex-wrap with a fixed basis). 8px gaps, 8px side padding. Cells are square: 53px at 375 wide, 44px at 320. **[Default]** This lowers 66's 56px minimum to 44px so the picker does not take a third row from the class details |
| Phone sideways | **4 columns, 3 rows (4 + 4 + 3)**, centred last row. Grid fixed at 312px wide on every sideways phone (4 x 72px cells + 3 x 8px gaps), 232px tall, inside the 265px above the bar at 667x325. This replaces `clamp(312px, 46vw, 376px)`: larger cells would make three rows too tall |
| Desktop, 700px and up | **4 per row (4 + 4 + 3)**, centred last row (flex-wrap; card width `(100% - 36px) / 4`). This replaces `repeat(5, 1fr)`, which would leave one card alone |
| Below 700px, not a phone | Existing carousel, unchanged |

- Phone cells keep today's states: 3px gold border and `Check` when picked, `Star` for Expert or Master, accessible name `Artificer` or `Artificer, Expert`. Arrow keys move through all 11.
- `AvatarGrid`'s "all ten portraits" comment and README "10 classes" become 11.
- Desktop cards are clickable `div`s today with no keyboard support. That is not changed here.

---

## Items

### The seven items

Order is fixed everywhere (bar, panel, ticket details). Define it once in `shared/itemTypes.ts`. **[Default]** The existing three keep their places.

| # | Id | Name | Icon | Colour (border and count) | On `#000` | On `#16213e` | Short effect (the `description`, 25 characters max) |
|---|----|------|------|---------|------|------|--------------|
| 1 | `heal_potion` | `Heal Potion` | 💚 | `#4ADE80` | 12.05 | 9.12 | `Restores 30 HP` |
| 2 | `damage_boost` | `Damage Boost` | ⚔️ | `#F87171` | 7.59 | 5.75 | `+50% damage for 10s` |
| 3 | `shield` | `Shield Charm` | 🛡️ | `#60A5FA` | 8.26 | 6.25 | `Blocks 50 damage for 15s` |
| 4 | `bomb` | `Bomb` | 💣 | `#FB923C` | 9.28 | 7.02 | `Hits the boss for 100` |
| 5 | `revive_token` | `Revive Token` | 🕊️ | `#FACC15` | 13.71 | 10.38 | `Revives a downed ally` |
| 6 | `cold_brew` | `Cold Brew` | 🥤 | `#E7D3B8` | 14.41 | 10.90 | `Resets ability cooldowns` |
| 7 | `cleanse` | `Cleanse` | 🧼 | `#F0ABFC` | 11.94 | 9.03 | `Ends silence and Drained` |

Items are told apart by icon and name; colour is extra. The closest colour pair differs by 21 (CIEDE2000). Numbers in the text come from the item definitions. Use whole Tailwind class names; `ItemBar` builds `border-${...}` at run time today, which Tailwind can't see.

### When an item is refused (D-14)

The server decides and sends the sentence. The client shows the same sentence early for conditions it can see. Put the strings in `shared/` so both use one copy. A refused item is **not** used up.

| Item | Refused when | Exact text |
|------|--------------|-----------|
| any | you are downed or out | `You're down. Items can't be used.` |
| any | not in a battle | `Items only work during a battle.` |
| any | you hold none | `You don't have that item.` |
| Heal Potion | HP is full | `Your HP is full. Heal Potion not used.` |
| Bomb | the boss is phased out | `The boss is phased out. Bomb not used.` |
| Bomb | boss is already defeated | `The boss is already down. Bomb not used.` |
| Damage Boost | boss is already defeated (added after the code review) | `The boss is already down. Damage Boost not used.` |
| Shield Charm | boss is already defeated (added after the code review) | `The boss is already down. Shield Charm not used.` |
| Revive Token | no ally is down | `Nobody is down. Revive Token not used.` |
| Revive Token | every downed ally was already revived this fight, or is out | `No downed ally can be revived again. Revive Token not used.` |
| Cold Brew | neither ability is cooling down (the Special doesn't count) | `No ability is cooling down. Cold Brew not used.` |
| Cleanse | not silenced or drained | `You aren't silenced or drained. Cleanse not used.` |

Damage Boost and Shield Charm are never refused for having no effect: a second use restarts the timer. **[Default]** A Revive Token also refuses someone already revived this fight, and interrupts a healer's channel on the target.

**Who a Revive Token picks (D-11):** of the downed allies it can revive, the one with the least time left before they're out for good. The server chooses; a tie goes to lobby order. The toast names them.

**Delivery:** one toast, id `item`, so repeats replace it. It replaces the server's `Player not in combat`, `Combat not active`, `Item not in inventory` and `Items only usable in battle phase`. `GamePage`'s `onGameError` already toasts every `game_error`, so give item refusals their own `code` and have one place show them. Never two toasts.

### When an item works

| Item | Seen by | Feedback |
|------|---------|----------|
| Heal Potion | user | Existing HP bar rise and heal popup. No toast |
| Damage Boost, Shield Charm | user | Existing `BuffIconRow` icon. Toast `Damage Boost on` / `Shield Charm on` |
| Bomb | user; everyone sees the hit | Existing boss hit number and flash. Toast `Bomb hit for {damage}` with the server's final number. |
| Revive Token | user and the revived | Existing revive update. User: `You revived {name}`. Revived: `{name} revived you` |
| Cold Brew | user | Both ability sweeps clear at once. Toast `Cooldowns finished` |
| Cleanse | user | Silence lock and debuff icons go. Toast `Silence removed`, `Drained removed` or `Silence and Drained removed` |
| Supply Drop, caster | caster | Two allies: `Supply Drop: you got a {item}, and {name} and {name} got one each`. One ally: `Supply Drop: you got 2 items, and {name} got one`. No ally able to take one: `Supply Drop: you got 3 items`. Caster full: `Supply Drop: {name} and {name} got one each`, or `Supply Drop: {name} got one` |
| Supply Drop, recipient | each ally | `{name} gave you a {item}` |
| Ticket drop | recipient | No toast, as today |

- Toasts follow 66 (phones: top, below the header; no vote-panel cover). 2.5 s.
- When a count rises, the Items button or bar cell scales to 1.15 and back in 200 ms. No scale with reduced animations.
- Long player names use the existing same-name suffix and wrap; never cut the item name.

---

## Surface contracts

**Focal points:** Items panel: item names. Battle while Exposed: the boss, then the HP bar outline. Avatar screen: the large portrait. Downed banner: the countdown.

### 1. Phone Items button (D-16)

Replaces the three item buttons. It is the fourth round button.

| | |
|--|--|
| Shape | `RoundButton`, 48px (44px under 344px of battle width), border `#9ca3af` |
| Content | `Backpack` 20px over the total `x7` (12px). Total 0: `x0`, 50% opacity |
| Upright | One row: ability 1, ability 2, Special, Items. 4 x 48 + 3 x 8 = 216px, centred |
| Sideways | Abilities and Special on row 1 (168px), Items alone, centred, on row 2. Same 168 x 108 box as today, so nothing else moves |
| Shown | When the other action buttons show: voted, battle phase, not a spectator |
| Name | `Items, 7 held` / `Items, none held`; `aria-haspopup="dialog"` |
| Hold | Existing tooltip: `Items` / `Tap to see and use your items.` |
| Caption | `Items` |
| Tutorial | Keeps `data-hint-target="item-bar"` |

A tap always opens the panel, including at 0 and while downed. It is never disabled by silence.

### 2. Phone Items panel

A `ui/dialog`: title `Items`, X button, body scrolls. A bottom sheet under 640px wide, centred above. It is modal, so a tap outside closes it and **never reaches the boss, a hero or a button**. Escape closes it. Focus returns to the Items button.

```
+---------------------------------+
| Items                       [X] |
| [💚] Heal Potion x2             |
|      Restores 30 HP             |
| [💣] Bomb x1                    |
|      Hits the boss for 100      |
+---------------------------------+
```

| Part | Contract |
|------|----------|
| Rows | Held items only, fixed order. Each row is one full-width button, min 48px, 8px gaps: 24px icon, `{name} x{count}` (12px 700), effect (12px 400, may wrap), 2px left border in the item colour |
| Size | `size="sm"` upright: seven rows are about 440px, inside the 524px sheet at 375x548. Sideways `size="md"`, two columns filled left to right; at 325px high the body may scroll |
| Safe areas | From `overlays.css` (bottom inset on sheets, notch offsets sideways). Add nothing |
| Initial focus | The dialog itself, not a row |
| Accidental taps | Rows ignore taps for 500 ms after opening (`DOUBLE_TAP_GUARD_MS`), and for 500 ms after the list changes. Keyboard activation is not delayed |
| Ready row | Tap: send `use_item`, close the panel, call `ignoreTapsBriefly()` so a double tap can't press what was underneath |
| Unavailable row | `aria-disabled="true"`, 50% opacity on the icon only, the effect text replaced by the reason (first sentence of the refusal). Tap does nothing but announce it. The panel stays open |
| Pending | All rows inert until the server answers |
| Downed | Banner above the rows: `You're down. Items can't be used.` All rows unavailable |
| Empty | `No items yet` (700) and `You get one when a ticket closes.` |
| Fight ends or phase changes | The panel closes, as the menu does (66) |
| Last item used | The panel has already closed. If it empties any other way, show the empty state |
| Items arrive while open | Rows insert in order, live; the 500 ms guard restarts |
| Rotation | Stays open |

**Ticket details, "Your buttons":** list the two abilities, the Special, then the held items with counts. With none: `Items` / `You get one when a ticket closes.`

### 3. Desktop item bar (D-17)

- Position unchanged (`top-72 left-6`). Holding nothing renders **nothing**: no box, no placeholder. **[Default]** The tutorial step already skips a missing target.
- Only held items, fixed order, so positions close up as items run out. After any change, ignore clicks on the bar for 300 ms.
- **Grid of 3 columns**, 56px cells, 8px gaps: 184px wide, at most 3 rows (184px). A single row of seven would be 440px and run under the boss card.
- Window height 500px or less: 4 columns of 44px with 4px gaps (188 x 92px). The bar's right edge stays at 208px, which `BossStatusStrip` relies on, but it grows from 56px to 184px tall (bottom at 472px). Check it against the bottom HUD at window heights of 501 to 600px.
- Cell: icon 18px, `x2` in the item colour, 2px border in the item colour.
- `title` and `aria-label`: `{name}, {count} held. {effect}`. Unavailable: add the reason (for example, the boss is phased out).
- Unavailable (see the table): dimmed, `aria-disabled`, still clickable; a click shows the reason toast and sends nothing.
- **Keyboard:** there are no item shortcuts today (E, Q, Tab, Space, arrows and WASD are taken). **[Default]** Add none. Cells are native buttons reachable by Tab; the 2px gold focus outline applies.
- Spectators see no bar.

### 4. Exposed boss indicator (D-01, D-02)

Three cues, so it never depends on colour or on the one phone line.

| Cue | Desktop | Phone |
|-----|---------|-------|
| HP bar outline | 2px solid `#2DD4BF`, `outline-offset: 1px`, on the `HealthBar` wrapper | Same. It stays while the warning line shows something else |
| Words | Chip `🔍 Exposed 6s`: `bg-black/70`, 2px `#2DD4BF` border, `#CCFBF1` text, 12px, the `SlowedChip` shape | Warning line `Exposed 6s` in `#2DD4BF` |
| Spoken | `Boss exposed for 8 seconds. It takes 25% more damage.` once, on start | Same |

- **Desktop, both at once:** Exposed above Slowed in one column beside the HP bar, 4px gap. The column is fixed at the bar's 28px height and overflows evenly above and below, so the boss card does not change size. Position the column absolutely, so the HP bar never moves sideways when a chip comes or goes (Slowed shifts it today). Both desktop `BossDisplay` branches.
- **Phone, both at once:** one line, `Exposed 6s · Slowed 4s`, teal then indigo (22 characters, 264px; fits 301px at 667 sideways). Priority stays: special warning, `Silenced`, `Phased out`, then this status line, then `Phase 1 of 2`.
- Chip accessible name: `Boss exposed, takes 25% more damage, 6s left`.
- A recast restarts the count; it never stacks. Both cues go when the time ends or the boss dies.
- Spectators see it too. No motion.

### 5. Downed banner

`DownedOverlay`, desktop: `A healer can revive you: {Bard, Paladin or Cleric}. So can a Revive Token.` The Artificer is not listed. Phones: `Healers and Revive Tokens can revive you.`, because the longer line would pass the 96px limit at 320 wide. Someone already revived this fight sees only the existing healer line on both, since a token refuses them.

### 6. Simple table block move (D-20)

`CLASS_MOVES.artificer = { cell: { row: 2, col: 0 }, faces: 'right', effect: 'claw', fate: 'toss' }`. `claw` is a new effect and `toss` a new `ItemFate` value. All four throwables use it; no special pair.

| Time (ms) | Full motion |
|-----------|-------------|
| 0-200 | The `claw` art reaches from behind the sprite (the side away from the thrower) at waist height to the grip point, in 2 steps, while the item drops from the stop point into the grip. Pose swaps to the standing side cell (changed at the art approval, 60-APPROVALS.md) |
| 200-300 | Claw closes on the item and holds |
| 300-500 | Claw and item lift 10% of the avatar size |
| 500-700 | Item is flung 30% toward the thrower and upward, fading 550-700. Claw retracts and fades |

- **Size and place (changed at walkthrough Stop 9, so her face stays clear):** the claw is two thirds of the effect size. The grip point is 32% of the avatar size in front of the centre and 66% down the box.
- It reads differently from `bounce`: the item goes **up** after being held.
- Everything stays inside the avatar box and is clipped by it, as in 58 Surface 5. Shield mark for 900 ms. Mirrored when the thrower is on the other side.
- `claw` is a new 16 x 16 grid in `throwArt.ts`, 1-cell `#14101c` outline, steel `#c0c7d1` / `#7a828f`, plus two new palette entries: copper `#c87941` and teal `#2dd4bf`.
- **Reduced motion:** pose cell, one still frame of the claw at the grip point, and the shield mark for 900 ms. No movement.
- **Low quality:** spin and effect art are off as today; keep the claw for `toss`, since the fate needs it.

---

## Art checkpoint

Claude writes the prompts in `60-IMAGE-PROMPTS.md` (format of 59); the user generates, picks and approves both (D-21). Code uses placeholder files at the same paths until then.

| File | Size |
|------|------|
| `client/public/images/avatars/artificer.png` | 1024x1024, transparent |
| `client/public/images/sprites/artificer.png` | 1024x1024, transparent, 4 x 4 cells of 256px |

**Legibility rules** (the portrait is drawn at about 44 to 160px, sprites at 28 to 60px):

- Portrait: head and shoulders fill most of the frame; goggles readable at 44px. Keep the face out of the top-left and bottom-right 30% corners, where the star and check sit. No text.
- Silhouette: the backpack and the big wrench must show outside the body outline. That is what separates the Artificer from Monk, whose sheet is mostly orange.
- Colour: copper body, with teal on the goggle lenses and backpack in large enough blocks to survive 28px. Thick dark outline. No magenta in the figure (it is the removal background).
- Each pose stays inside its cell with clear space around it, same baseline and scale in all 16.

**Cells** (row, col, zero-based; verified in `useSpriteAnimation.ts`):

| Cells | Use | Draw |
|-------|-----|------|
| Row 0, cols 0-3 | idle (0-1), walk down | front |
| Row 1, cols 0-3 | walk left (the game mirrors it) | **facing right** |
| Row 2, cols 0-3 | walk right | facing right, walking only; no action poses |
| 3,0 | walk up | back |
| 3,1 | attack | wrench swing |
| 3,2 | cast (the block move uses 2,0 since the art approval) | facing right, mechanical claw sprung from the backpack |
| 3,3 | down | crouched or hurt |

Approval sheet: portrait at 160, 53 and 32px, all 16 cells at 60 and 28px, on `#16213e` beside Monk and Sorcerer.

---

## Accessibility and motion

- Touch targets at least 44x44 with 8px between them (the short-desktop 44px cells use 4px).
- Focus: existing 2px gold outline on every new control.
- Live announcements, polite, once each: item count gained (`You got a Bomb`; the Supply Drop toast covers its own), refusal reason, success toast, Exposed start. Do not announce countdown seconds.
- Silence and drained keep their existing sentences. After a Cleanse the debuff message clears.
- Reduced motion means `useReducedMotion() || animations === 'reduced'`: no count pulse, dialog slide or claw movement; state changes at once.
- No state relies on colour: items have icon and name, Exposed has words, unavailable rows have a reason.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary actions | Item row: `{name} x{count}` plus effect. Avatar: `Confirm Avatar` (existing) |
| Empty state heading | `No items yet` |
| Empty state body | `You get one when a ticket closes.` |
| Error state | The refusal table above. Where the item itself was refused, the sentence says it wasn't used |
| Server or socket failure | `Couldn't use the item. Try again.` (and clear `pendingItem`) |
| Destructive confirmation | None. No destructive action in this phase |
| Tutorial `hint:first-item` | `You got an item. Use it during a battle.` |
| Abilities, combo, class | As in "The Artificer" |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | none (existing `dialog` only) | not required |
| Third-party | none | not applicable |

---

## Checks that must pass

Sizes: 375x667, 667x375, 390x844, 844x390, 375x548, 667x325, 320 wide, desktop 1280x720, 1024x768 and a short desktop window 500px high.

1. Phone action row: four 44px-or-larger buttons, no wrap or scroll; the warning line and boss do not move.
2. Items panel: every row reachable, X always on screen, no horizontal scroll; a tap outside closes it and fires no shot.
3. A double tap on the Items button uses nothing. A double tap on a row uses one item.
4. Each refusal, including a Bomb on a phased-out boss, leaves the count unchanged, shows its sentence in one toast, and the next item still works (the `pendingItem` fix).
5. Desktop bar with 0, 1, 3 and 7 item types: no overlap with the ability bar, boss card or status strip.
6. Downed banner at 320 wide stays within 96px. Exposed and Slowed together, desktop and phone, plus a warning on top: both readable or outlined, nothing shifts.
7. Avatar screen: 11 classes, no lone card, all cells 44px or more, arrow keys reach all.
8. Claw move at all three seat sizes, both sides, reduced and Low quality.
9. No new text under 12px on phones.

Needs a real phone: thumb reach and mis-taps on the Items button and rows, emoji rendering on iPhone and Android, readability of the portrait at 53px.

---

## Defaults chosen (review)

| # | Default |
|---|---------|
| 1 | Settled by the user: a Bomb on a phased-out boss is refused and kept |
| 2 | Names `Weak Point` and `Supply Drop`; icons `ScanSearch`, `PackagePlus` |
| 3 | Teal `#2DD4BF`, art copper `#C87941` |
| 4 | No combo icon |
| 5 | Item order, emoji, colours and short effect texts (the three old descriptions are shortened) |
| 6 | Panel closes after one use; unavailable items stay listed with a reason |
| 7 | Items button stays at 0 and opens the empty state |
| 8 | Desktop bar is 3 columns, hidden when empty, no keyboard shortcuts |
| 9 | Exposed: HP bar outline plus chip or warning-line text |
| 10 | Avatar grid 6+5 phone upright (44px minimum), 4+4+3 sideways and desktop |
| 11 | Supply Drop overflow goes to the caster; downed allies can receive |
| 12 | Cold Brew leaves the Special alone |
| 13 | Class stats, specialties and description; block move timing and `toss` |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** passed by the UI checker 2026-12-31, with its findings applied afterwards. The defaults above still await the user's review.
