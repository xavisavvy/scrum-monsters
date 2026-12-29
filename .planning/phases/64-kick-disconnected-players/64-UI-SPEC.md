---
phase: 64
slug: kick-disconnected-players
status: approved
reviewed_at: 2026-12-29
shadcn_initialized: false
preset: none
created: 2026-12-29
---

# Phase 64: UI Design Contract

> Removing an offline player: menu item, confirm dialog, "Offline" label, a note for everyone, and the removed player's screen.
> D-01 to D-08 in 64-CONTEXT.md are locked. **[D]** marks a choice made here under "Claude's Discretion".

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (no `components.json`; do not add one) |
| Preset | not applicable |
| Component library | Existing only: `ui/dropdown-menu`, `ui/alert-dialog`, `ui/retro-button`, `ui/retro-card`, `ui/sonner` toasts |
| Icon library | `lucide-react`; this phase needs no new icon |
| Font | `Press Start 2P` (each character is as wide as the font size) |

Phone rules, tokens and button colours come from 66-UI-SPEC.md. "Phone" means `useIsMobile()`.

---

## Spacing, Typography, Color

**Spacing** (existing scale): xs 4px, sm 8px, md 16px, lg 24px. Every touch target is at least 44x44. No new exceptions.

**Typography** (no new sizes or weights):

| Role | Size | Weight | Line height | Used for |
|------|------|--------|-------------|----------|
| Label | 12px | 400 | 16px | "Offline", menu header, toasts' description |
| Body | 14px | 400 | 1.5 | Menu items, dialog and removed-screen text |
| Heading | 16px | 700 | 20px | Removed-screen title (dialog titles keep their existing style) |

**Color:**

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#1a1a2e` | Removed screen backdrop |
| Secondary (30%) | `#16213e` | Menu, removed-screen card |
| Accent (10%) | `#ffd700` | Focus outline, and the Rejoin button's border on phones. Nothing else new |
| Destructive | `#e94560` | Ending the game only on phones (66 D-22). On desktop the Remove confirm uses the existing `accent` variant, as "Remove co-host" does |
| Offline text | `--jrpg-text-secondary` `#b0b0b0` | Offline player's name and the "Offline" label |

---

## Player menu

### Who sees what

"⋯" stays `PlayerActionsMenu`. **Remove from game** shows when the target is offline, is not the viewer, and the viewer is allowed (D-01, D-02).

| Viewer | Target | Menu |
|--------|--------|------|
| Host | Online player or co-host | As today (no Remove) |
| Host | Offline player | `Offline` header, `Make host` (disabled), `Make co-host` (disabled), separator, `Remove from game` |
| Host | Offline co-host | `Offline` header, `Make host` (disabled), `Remove co-host` (disabled), separator, `Remove from game` |
| Co-host | Offline player | `Offline` header, `Remove from game` |
| Co-host | Offline host or co-host; anyone online | No "⋯" at all |
| Player, spectator without a role | Anyone | No "⋯" at all |

- **[D]** The item reads `Remove from game`, so it cannot be mistaken for `Remove co-host`. It is last, at least 44px tall, in the normal menu text colour (not red), with a separator above it on the host's menu.
- **[D]** The host keeps the disabled role items. They are today's behaviour.
- The rule is **per target**. `SimpleTable.tsx:46` passes one `canManage` (`manage_co_hosts`) to every seat and the bench; co-hosts must get "⋯" on offline seats only. No empty 44px gap on other seats.
- Battle fight: no menu (D-04). Simple table: any phase, voting included.

### Confirm dialog

Same `AlertDialog` as the co-host confirm, desktop and phone.

| Part | Content |
|------|---------|
| Title | `Remove {name}?` (`break-words`) |
| Body | `They can rejoin with the invite link or code. Their votes and any co-host role are not kept.` |
| Cancel | `Cancel`, `secondary`, 44px, focused first |
| Confirm | `Remove player`, 44px; `secondary` on phones, `accent` on desktop |

Escape, Cancel and the backdrop close it as the existing dialog does, and send nothing.

### States

| State | Behaviour |
|-------|-----------|
| Request pending | **[D]** The dialog closes at once. No spinner and no optimistic removal: the row stays, still "Offline", until the server says the player left. A second request is harmless and gets no error |
| Success | Row, seat and team entry go; vote counts update; everyone gets the note below |
| Already gone (another host or co-host, or the 10 minutes ran out) | Menu or dialog closes with the row. No error |
| Target comes back, menu open | `Remove from game` disappears. Host: role items become enabled. Co-host: the menu closes and "⋯" goes. No toast |
| Target comes back, dialog open | **[D]** Dialog closes and the viewer gets `{name} is back online.` Nothing is sent. The component must stay mounted long enough to do this, including on table seats for co-hosts |
| Target came back first (server refuses) | Toast `{name} is back online.` Same toast id as above, so it shows once |
| Viewer loses the right while the dialog is open | Dialog closes. The existing role toast explains it |
| Not permitted (server refuses) | Toast, copy in "Copywriting" |

### Keyboard, focus and screen readers

- Trigger keeps `Player actions for {name}`. Arrow keys move through the menu, Enter picks, Escape closes (Radix, unchanged).
- Cancel or Escape returns focus to "⋯" (existing `onCloseAutoFocus`).
- When the row or "⋯" disappears while it, its menu or its dialog has focus, focus moves to the list that held it (team list, votes list, spectator bench or table; `tabIndex={-1}`, no scroll). Never leave it on `body`.
- Toasts are announced by sonner's live region. Do not add a second announcement.

---

## Offline label (D-07)

Where: Battle's lobby roster (desktop chips and phone Party tab, spectators included) and discussion vote rows (desktop and `PhoneDiscussion`). Shown to everyone. The Simple table and bench keep their own dimming; no label there.

- **[D]** The label sits **on its own line under the name**, inside the name's column: `Offline`, 12px/16px, `#b0b0b0`, no border, no wrap. This adds no width to rows that already hold a sprite, level, badge, ready mark and "⋯".
- Name column: `min-w-0`, but at least 84px wide when offline ("Offline" is 7 characters at 12px).
- **Offline players without a vote** have no row in Battle's discussion today, so they would get neither label nor menu. **[D]** List them under their own team, after the players who voted, on desktop and phone: same row, dimmed, `Offline` under the name, `-` as the value (read out as "no vote"), and the "⋯" where allowed. They do not count in any total or average. Online players without a vote and spectators stay unlisted, as today; spectators can be removed in the lobby. A player who reconnects without a vote leaves the list again.
- On offline rows in the phone lobby the co-host badge uses the existing `<RoleBadge compact />` (`+`, still labelled "Co-host"). With the full badge only about 61px is left for the name at 375px wide.
- The name keeps `PlayerChipName`: long names get an ellipsis, a ` (2)` suffix stays visible.
- **Dimming:** the name turns `#b0b0b0` (about 4.8:1 on the lightest chip background, gray-700) and the sprite or class emoji goes to 50% opacity. **Never put opacity on the row or on any text.**
- Host `*`, `Co-host`, level, ready `✓` and the vote value keep today's colours and places. An offline player's ready mark and vote still show, since they are still recorded.
- Phone rows keep their height: two 16px lines fit both the 44px lobby row and the 32px discussion row.
- On desktop discussion rows where "You" sits under the name, the two never meet: you cannot see yourself as offline.
- Screen readers read the name, then "Offline", as visible text. No `aria-label` on the row.
- The label and dimming clear as soon as the player reconnects.

---

## Note for everyone (D-08)

- `{name} was offline and has been removed.` Existing `toast.info` with `duration: 5000` (the Toaster sets none, so its default is 4s), one per removed player (id `player-removed-{playerId}`).
- Everyone in the lobby sees it, the person who asked included. It is their confirmation.
- Only for a removal by a host or co-host. A grace-period expiry or a normal leave stays as silent as today.
- Position is the existing toaster (top right on desktop, top centre under the header on phones).

---

## The removed player (D-05, D-06)

### Where and when

**[D]** A screen of its own on `/game/{lobbyId}` that replaces the game, the same on desktop and phone. It appears when the removed player's page reconnects, reloads or comes back to the lobby through the menu's Rejoin link. A dialog or toast over a stale game would be easy to miss.

A centred `RetroCard`, `max-w-md`, 16px side margin, safe-area padding, `min-h-[100dvh]`; it scrolls if the window is very short.

| Part | Content |
|------|---------|
| Title (`h1`) | `You were removed` |
| Text | `You were offline, so the host removed you from the game.` (also when a co-host did it **[D]**) |
| Main button | `Rejoin`: full width, 48px, `variant="primary"` plus the `phone-primary` class (gold border on phones, as in `AvatarSelection.tsx`), focused on arrival |
| Second button | `Back to menu`: full width, 48px, `secondary`, 8px below. Goes to `/play` |

The title and text are announced on arrival (the Rejoin button is `aria-describedby` the text). Escape does nothing.

### Rules

- **One message only.** No "Lobby session ended", "Your previous session expired.", "Lobby no longer exists" or "Reconnected!" toast, no connection-failed banner, and no note-for-everyone toast.
- **No join without a tap.** GamePage's auto-join effect runs after every render and would rejoin them at once. It must not run while this screen is up.
- The client keeps the lobby id and player name for Rejoin before it clears the dead session token.
- **The invite link and the code do the same (D-05).** After `Back to menu`, joining through either one under the same name brings back hero and team and skips avatar selection. How the returning person is recognised, on another device too, is a server rule: see 64-RESEARCH.md. It never gives back a role.
- **Rejoin** joins straight back under the same name with the same hero and team: no name form, no avatar selection. They land in whatever phase the game is in.

| State | Behaviour |
|-------|-----------|
| Pending | Button reads `Rejoining...`, disabled, `aria-busy="true"`; `Back to menu` stays usable |
| Fails (no connection, timeout) | Under the buttons, `role="alert"`: `Couldn't rejoin. Check your connection and try again.` Button reads `Rejoin` again |
| Lobby has closed since | Existing behaviour: `Lobby no longer exists`, go to `/play` |
| Name taken meanwhile | Existing same-name suffix, for example `Sam (2)` |

**[D]** Hero and team are remembered for as long as the lobby lives. If the server has restarted and forgotten, today's expired-session behaviour applies. Reloading after this screen behaves like opening the invite link.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA | `Rejoin` |
| Menu item | `Remove from game` |
| Destructive confirmation: remove player | `Remove {name}?` / `They can rejoin with the invite link or code. Their votes and any co-host role are not kept.` / `Cancel`, `Remove player` |
| Offline label | `Offline` |
| Note for everyone | `{name} was offline and has been removed.` |
| Came back first | `{name} is back online.` |
| Error, not permitted | `Only the host or a co-host can do that.` |
| Error, co-host targets a co-host | `Only the host can remove a co-host.` |
| Error, co-host targets the host | `The host can't be removed.` |
| Error, any other failure | `Couldn't remove {name}. Try again.` |
| Removed screen | `You were removed` / `You were offline, so the host removed you from the game.` / `Rejoin`, `Back to menu` |
| Rejoin pending / error | `Rejoining...` / `Couldn't rejoin. Check your connection and try again.` |
| Empty state | None new. Existing list empty states apply when the last member of a list is removed |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | none added (existing wrappers only) | not required |
| Third-party | none | not applicable |

---

## Checks that must pass

- Menu contents for every row of "Who sees what", on lobby, discussion, table seat and bench.
- At 375x667 and 667x375: an offline co-host with a 30-character name, `(2)` suffix, level, ready mark and "⋯" causes no overlap or sideways scroll; name is still partly visible. 66-UI-SPEC overlap checks still pass.
- Player returns with the dialog open: it closes, one toast, nothing sent.
- Removed player, by auto-reconnect and by reload: only the removed screen, no toast, no join until Rejoin is tapped.

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-12-29 (three notes from the check are worked in)
