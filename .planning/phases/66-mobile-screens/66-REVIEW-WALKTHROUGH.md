---
phase: 66-mobile-screens
reviewed: 2026-12-28T07:20:00Z
depth: standard
diff_range: 326ca6a5..0d2587b0
files_reviewed: 42
files_reviewed_list:
  - client/src/components/game/AbilityButton.tsx
  - client/src/components/game/AvatarSelection.tsx
  - client/src/components/game/BattleScreen.tsx
  - client/src/components/game/BossDisplay.tsx
  - client/src/components/game/BossStatusStrip.tsx
  - client/src/components/game/LevelUp.css
  - client/src/components/game/LevelUp.tsx
  - client/src/components/game/Lobby.tsx
  - client/src/components/game/Nudge.tsx
  - client/src/components/game/PlayerCharacter.tsx
  - client/src/components/game/PlayerController.tsx
  - client/src/components/game/PlayerHUD.tsx
  - client/src/components/game/ScoreSubmission.tsx
  - client/src/components/game/TavernScene.tsx
  - client/src/components/game/endScreens/battleSlots.tsx
  - client/src/components/game/index.ts
  - client/src/components/game/phone/ActionButtons.tsx
  - client/src/components/game/phone/BattleFloats.tsx
  - client/src/components/game/phone/HeroLine.tsx
  - client/src/components/game/phone/HeroPlace.tsx
  - client/src/components/game/phone/LobbyMenu.tsx
  - client/src/components/game/phone/PhoneBattle.tsx
  - client/src/components/game/phone/PhoneBossArea.tsx
  - client/src/components/game/phone/PhoneCombat.tsx
  - client/src/components/game/phone/YourButtons.tsx
  - client/src/components/game/phone/phone-actions.css
  - client/src/components/game/phone/phone-avatar.css
  - client/src/components/game/phone/phone-results.css
  - client/src/components/game/phone/phoneArena.ts
  - client/src/components/game/phone/useHold.ts
  - client/src/components/game/simple/SimpleHand.tsx
  - client/src/index.css
  - client/src/lib/hooks/useDiscussion.ts
  - client/src/lib/hooks/useIncomingShots.ts
  - client/src/lib/hooks/usePhoneHeroPosition.ts
  - client/src/lib/hooks/useVoteSubmission.ts
  - client/src/lib/utils/fireflies.ts
  - client/src/lib/utils/heroSpot.ts
  - client/src/pages/GamePage.tsx
  - client/src/styles/mobile.css
  - client/src/styles/retro.css
  - server/websocket.ts
findings:
  critical: 0
  warning: 2
  info: 2
  total: 4
status: issues_found
---

# Phase 66: Code Review of the Walkthrough Changes

**Range:** 326ca6a5..0d2587b0, `client`, `server` and `shared`
**Depth:** standard, with call chains followed into the server
**Status:** issues_found (no blockers)

## Narrative Findings (AI reviewer)

No blockers. The `select_avatar` rule, the once-per-ring limit and the spectator
exemption hold up in the code. Two warnings: heroes start partly behind the bottom
bar on portrait tablets, and changing character throws away unsaved lobby input.

Nothing was run in a browser. Eight single Vitest files covering the changed code
passed.

## Warnings

### WR-01: On portrait tablets heroes start mostly behind the bottom bar

**Classification:** WARNING
**File:** `client/src/components/game/PlayerController.tsx:703-707`, `client/src/lib/utils/heroSpot.ts:5`, `client/src/components/game/avatarPlacement.ts:23`
**Confirmed:** the start height and the layering are in the code. The bar height is added up from its CSS, not measured.
**Issue:** The start height is 18% of the shared world times the window scale. The
scale follows the narrower side, so on a portrait window the hero starts low. The
bar (`.player-hud`, z-index 100) is about 123px high in battle, and heroes are now
at z-index 30.

| Window | Hero spans (px from bottom) | Hidden behind the bar |
|---|---|---|
| 768x1024 | 78 to 142 | about 45 of 64px |
| 820x1180 | 83 to 147 | about 40 of 64px |
| 1024x768 | 104 to 168 | about 19 of 64px |
| 1280x720 | 130 to 194 | none |

These sizes get the desktop battle (`MOBILE_QUERY` needs a width under 768, or a
touch screen at most 600px high). On `origin/main` your own hero started at a fixed
150px, clear of the bar, so this is a regression. `desktop-reference.spec.ts` only
runs at 1280x720 and cannot see it.

**Failure scenario:** A player joins on an iPad held upright at 820x1180. When the
battle starts, only the top third of every hero shows above the bar.

**Fix:** Raise the drawn floor in `avatarScreenBox`, which drawing and shots already
share. Shared positions stay the same:

```ts
/** Clear of the bottom bar (.player-hud). */
const FLOOR = 130;
const y = Math.max(FLOOR, Math.min(position.y, containerHeight - characterSize - 100));
```

Short windows (500px high at most) have a compact bar, so check that size too. Raise
the lower limit in `movePlayer` (50) to match, or the hero stops moving on screen
while its position still changes.

### WR-02: "Change character" throws away a half-typed ticket and other lobby state

**Classification:** WARNING
**File:** `client/src/pages/GamePage.tsx:455-457`, `client/src/components/game/Lobby.tsx:154-167`
**Confirmed:** yes, in the code.
**Issue:** `GamePage` swaps `<Lobby>` for `<AvatarSelection>`, so the lobby unmounts.
Its local state goes with it: the ticket text (`newTicketTitle`), a lobby name being
edited, the open tab, your place in the Tavern (back to x = 200) and the known places
of the others. Cancel loses it too.

**Failure scenario:** A host on a phone pastes a list of tickets into the Tickets
tab, opens the menu, taps "Change character", then Cancel. They land on the Party tab
and the pasted list is gone.

**Fix:** Keep the lobby mounted. Hold the `changingCharacter` flag in `Lobby` and
return the picker from there, after the hooks:

```tsx
if (changingCharacter) return <AvatarSelection onDone={() => setChangingCharacter(false)} />;
```

`Lobby` already keeps `phoneTab` above the layout choice for the same reason. Its
window key handlers stay active behind the picker, so make them ignore keys meanwhile.

## Info

### IN-01: A character change made while disconnected is lost without a word

**Classification:** WARNING (low; counted as info)
**File:** `client/src/components/game/AvatarSelection.tsx:28-31`
**Confirmed:** yes. `emit` in `useWebSocket.tsx:566` does nothing when the socket is down.
**Failure scenario:** The phone loses its connection for a moment while the picker is
open. The player taps Confirm, the picker closes, and they still have the old
character. The first pick doesn't have this problem, because that screen stays open
until the server answers.
**Fix:** Call `onDone` only when the socket is connected, or close the picker when
`session:avatar_selected` arrives.

### IN-02: A second level-up within 2 seconds is cut short

**Classification:** WARNING (low; counted as info)
**File:** `client/src/components/game/LevelUp.tsx:35-40`
**Confirmed:** yes, in the code. It should be rare.
**Failure scenario:** The timer effect depends on `showing` only. A level gained 1.8
seconds after the previous one replaces the number, then the first timer clears it
0.2 seconds later. There is no second sound.
**Fix:** Depend on `level` instead of `showing`.

## The 13th hero

**New compared with origin/main?** The repeat every 12 places is new, but overlapping
is not. On `origin/main` every desktop hero started at the same point, the middle of
their own window, 150px up. Before the walkthrough changes, phones on this branch
repeated after 10. So this is an improvement.

**Does it matter?** Not for the rules:

- **Rings:** each player checks only their own hit, at most once per ring, so sharing
  a place adds no damage.
- **Revive:** if two downed heroes share a place, the one earlier in the player list
  is picked first and the other is reachable once the first is up. Both can be revived.
- **Spectator shots:** the server picks the target itself, by nearest position.

It is cosmetic: the 13th hero covers the first until one moves, and a phone hero never
moves. Neighbours overlap from the 7th player on anyway, because places are then 3%
apart (about 38px at 1280x720, with 64px heroes). Spectators take places too, since the
index counts everyone. No fix needed. If large battles become common, a second row
would do more than extra places.

The 32 in the lobby is only a label (`Lobby.tsx`, "Players: N / 32"). I found no server
check that enforces it.

## Checked and found sound

- **`select_avatar`:** changes only the sender's own player. A token reconnect keeps
  `hasSelectedAvatar`, so rejoining mid-battle can't change the class. A late joiner
  can still make a first pick. If a battle starts while the picker is open, it closes
  and a late Confirm is refused by the server.
- **Ring damage:** a new ring resets the limit. Rings are at least 2 seconds apart and
  fly for 0.55 seconds, so they don't overlap. The server refuses damage aimed at
  someone else, to downed players, and during a boss introduction. Spectators are
  exempted in the client, not by the server; a spectator's client could only hurt itself.
- **Level-up and the intro card:** the server introduces only Heisenbug and the Meeting
  Lich, and both have a card, so a level-up can't wait forever.
- **Press and hold:** the timer is cleared on release, cancel, leave and unmount. A held
  description can't carry over to the next battle, because the buttons unmount.
- **Hero start position:** the 100,100 placeholder is never sent, and someone leaving
  mid-battle doesn't move desktop heroes.
- **Page height, Nudge and Tavern lights:** no defects found.

---

_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_

## Outcome (2026-12-28)

| Finding | Outcome |
|---|---|
| WR-01 hero behind the bar on tablets | Not a bug. Measured in Chromium at 820x1180, 768x1024, 1024x768, 1280x600, 1280x720 and 1920x1080, at the start and after walking down: the hero ends at least 25px above the bar. `avatarScreenBox` also keeps `top` at most `containerHeight - 200`, which the finding missed. |
| WR-02 unsaved lobby input lost | Fixed. The picker is returned from inside `Lobby`, which stays mounted. Checked in `e2e/phone-wide/avatar.spec.ts`. |
| IN-01 change made offline lost | Fixed. The picker stays open and says you are offline. |
| IN-02 second level-up cut short | Fixed. Each level gets its own sound and full 2 seconds. |
