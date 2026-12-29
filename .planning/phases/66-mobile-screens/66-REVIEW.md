---
phase: 66-mobile-screens
reviewed: 2026-12-28T01:15:00Z
depth: standard
files_reviewed: 115
files_reviewed_list:
  - client/src/App.tsx
  - client/src/components/game/AbilityBar.tsx
  - client/src/components/game/AbilityButton.tsx
  - client/src/components/game/AvatarDamageNumber.tsx
  - client/src/components/game/AvatarSelection.tsx
  - client/src/components/game/BattleScreen.tsx
  - client/src/components/game/BossDisplay.tsx
  - client/src/components/game/BuffIconRow.tsx
  - client/src/components/game/ComboNotification.tsx
  - client/src/components/game/CountdownOverlay.tsx
  - client/src/components/game/Discussion.tsx
  - client/src/components/game/DownedOverlay.tsx
  - client/src/components/game/EmoteModal.tsx
  - client/src/components/game/FloatingXPManager.tsx
  - client/src/components/game/LevelUpCelebration.css
  - client/src/components/game/LevelUpCelebration.tsx
  - client/src/components/game/Lobby.tsx
  - client/src/components/game/LobbyReadyButton.tsx
  - client/src/components/game/LobbySettingsDialog.tsx
  - client/src/components/game/MobileControls.tsx
  - client/src/components/game/Nudge.tsx
  - client/src/components/game/PlayerActionsMenu.tsx
  - client/src/components/game/PlayerCharacter.tsx
  - client/src/components/game/PlayerChipName.tsx
  - client/src/components/game/PlayerController.tsx
  - client/src/components/game/ScoreSubmission.tsx
  - client/src/components/game/TavernScene.tsx
  - client/src/components/game/TeamCelebration.tsx
  - client/src/components/game/TimerDisplay.tsx
  - client/src/components/game/XPBar.css
  - client/src/components/game/discussion/TeamFinalizePanel.tsx
  - client/src/components/game/endScreens/EndScreenShell.tsx
  - client/src/components/game/endScreens/GameOverScreen.tsx
  - client/src/components/game/endScreens/TicketCompleteScreen.tsx
  - client/src/components/game/endScreens/VictoryScreen.tsx
  - client/src/components/game/phone/ActionButtons.tsx
  - client/src/components/game/phone/AvatarGrid.tsx
  - client/src/components/game/phone/BattleFloats.tsx
  - client/src/components/game/phone/BattleMenu.tsx
  - client/src/components/game/phone/EmoteBubbles.tsx
  - client/src/components/game/phone/EveryoneList.tsx
  - client/src/components/game/phone/GameMenu.tsx
  - client/src/components/game/phone/HeroLine.tsx
  - client/src/components/game/phone/HeroPlace.tsx
  - client/src/components/game/phone/LimitBreak.tsx
  - client/src/components/game/phone/LobbyMenu.tsx
  - client/src/components/game/phone/PhoneBar.tsx
  - client/src/components/game/phone/PhoneBattle.tsx
  - client/src/components/game/phone/PhoneBossArea.tsx
  - client/src/components/game/phone/PhoneCombat.tsx
  - client/src/components/game/phone/PhoneDiscussion.tsx
  - client/src/components/game/phone/PhoneLobby.tsx
  - client/src/components/game/phone/ResultsMenu.tsx
  - client/src/components/game/phone/TicketDetails.tsx
  - client/src/components/game/phone/VotePanel.tsx
  - client/src/components/game/phone/VotedLine.tsx
  - client/src/components/game/phone/WarningLine.tsx
  - client/src/components/game/phone/YourButtons.tsx
  - client/src/components/game/phone/abilityIcons.ts
  - client/src/components/game/phone/heroLineSlots.ts
  - client/src/components/game/phone/phone-actions.css
  - client/src/components/game/phone/phone-avatar.css
  - client/src/components/game/phone/phone-bar.css
  - client/src/components/game/phone/phone-battle.css
  - client/src/components/game/phone/phone-combat.css
  - client/src/components/game/phone/phone-discussion.css
  - client/src/components/game/phone/phone-heroes.css
  - client/src/components/game/phone/phone-lobby.css
  - client/src/components/game/phone/phone-results.css
  - client/src/components/game/phone/phone-vote.css
  - client/src/components/game/phone/phoneArena.ts
  - client/src/components/game/simple/SimpleHand.tsx
  - client/src/components/game/simple/SimpleHostBar.tsx
  - client/src/components/game/simple/SimpleScreen.tsx
  - client/src/components/game/simple/ThrowSwitch.tsx
  - client/src/components/game/simple/table/SimpleTable.tsx
  - client/src/components/tutorial/HelpMenu.tsx
  - client/src/components/tutorial/TutorialOverlay.tsx
  - client/src/components/ui/ConnectionIndicator.tsx
  - client/src/components/ui/MusicControls.tsx
  - client/src/components/ui/SettingsPopover.tsx
  - client/src/components/ui/sonner.tsx
  - client/src/hooks/use-is-mobile.tsx
  - client/src/lib/hooks/useBattleEmotes.ts
  - client/src/lib/hooks/useBossEffects.ts
  - client/src/lib/hooks/useComboDismiss.ts
  - client/src/lib/hooks/useDiscussion.ts
  - client/src/lib/hooks/useIncomingShots.ts
  - client/src/lib/hooks/useLimitBreak.ts
  - client/src/lib/hooks/useLobbyChangeCues.ts
  - client/src/lib/hooks/useMusicStatus.ts
  - client/src/lib/hooks/usePhaseLook.ts
  - client/src/lib/hooks/usePhoneHeroPosition.ts
  - client/src/lib/hooks/usePhoneToastArea.ts
  - client/src/lib/hooks/usePillBar.ts
  - client/src/lib/hooks/useReviveByTap.ts
  - client/src/lib/hooks/useShots.ts
  - client/src/lib/hooks/useSpecialAttack.ts
  - client/src/lib/hooks/useTutorialReplay.ts
  - client/src/lib/hooks/useVoteSubmission.ts
  - client/src/lib/hooks/useVotingTimeLeft.ts
  - client/src/lib/nudgeAlert.ts
  - client/src/lib/projectiles/projectileEmoji.ts
  - client/src/lib/socket/eventHandlers.ts
  - client/src/pages/GamePage.tsx
  - client/src/styles/overlays.css
  - client/src/styles/phone.css
  - server/domains/SessionManager.ts
  - server/domains/modes/battleProfile.ts
  - server/gameState.ts
  - server/websocket.nudgeHandler.ts
  - server/websocket.ts
  - shared/gameEvents.ts
  - shared/nudge.ts
  - shared/socket-schemas.ts
findings:
  critical: 1
  warning: 2
  info: 5
  total: 8
status: issues_found
---

# Phase 66: Code Review Report

**Reviewed:** 2026-12-28T01:15:00Z
**Range:** `acf80ff6..326ca6a5` (`client/src`, `server`, `shared`, without tests)
**Depth:** standard
**Files Reviewed:** 115
**Status:** issues_found

## Summary

One serious problem, two that should be fixed and five small ones. The serious one is a vote that is
lost without a word when the phone has no connection.

All findings come from reading and tracing the code. Nothing was run: no tests, no type check, no
browser. "Sure" below means how sure the trace is.

Three findings (CR-01, WR-01, WR-02) are older logic that this phase moved into shared hooks or gave
phone controls to. Each says so.

No fault was found in these areas:

- **Server:** the nudge checks the `run_round` permission, picks its own targets, has a cooldown per
  lobby and drops old cooldown entries. `revivedBy` is cleared with the rest of the combat projection.
- **Leftovers:** timers and listeners in the new hooks are cleaned up on unmount.
- **Phone and desktop:** `BattleScreen` mounts only one of the two layouts.

The phone branches that can no longer be reached (PlayerController, BossDisplay, BossStatusStrip,
mobile.css) were left out, as asked. So were the settled choices.

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: A vote sent while disconnected is lost, and the player can't vote again

**Classification:** BLOCKER
**File:** `client/src/lib/hooks/useVoteSubmission.ts:44-51` (reset at 32-38), `client/src/lib/stores/useWebSocket.tsx:566-585`, `client/src/components/game/phone/VotedLine.tsx:17-22`
**Sure:** high

**Steps:**
1. In a battle round, the phone's socket is down (screen just unlocked, weak signal).
2. The player picks 5 and taps Submit. `emit` drops the event, because the socket is not connected.
3. `submit` still sets `hasSubmitted` to true. The deck gives way to "You voted 5, waiting for N".
   `VotedLine` even takes the player's own missing vote out of N (`ownUncounted`).
4. The phone reconnects. The server never had the vote, so `playerHasSubmitted` was false and stays
   false. The reset effect depends only on that value, so it does not run. A reconnect does not remount
   the battle either: the key in `GamePage.tsx:568` has the remount counter, phase and ticket.

**Result:** the player sees a vote that does not exist and has no deck to vote with. The team waits for
them, and a nudge tells them to vote. It ends with a reload, or when the round is revealed another way
(timer, majority rule, Force Reveal). The same happens if the server refuses the vote, since `castVote`
returns null without an answer.

**Origin:** the old desktop `ScoreSubmission` had the same logic, so desktop has it too. Phones lose
their connection far more often. `SimpleHand.tsx` already guards against it with
`VOTE_CONFIRM_TIMEOUT_MS`.

**Fix:** give the deck back if the lobby has not confirmed the vote in time. Keep the picked value, so
one tap sends it again.

```ts
useEffect(() => {
  if (!hasSubmitted || playerHasSubmitted) return;
  const timer = setTimeout(() => {
    setHasSubmitted(false);
    toast.error("Your vote didn't go through. Submit it again.", { id: 'score-submitted' });
  }, VOTE_CONFIRM_TIMEOUT_MS);
  return () => clearTimeout(timer);
}, [hasSubmitted, playerHasSubmitted]);
```

Add a test that submits with a disconnected socket and expects the deck back.

## Warnings

### WR-01: The discussion shows your vote from the previous ticket

**Classification:** WARNING
**File:** `client/src/lib/hooks/useDiscussion.ts:55-63,100`, `client/src/lib/socket/eventHandlers.ts:288-295,307-331,383-391`, `client/src/components/game/phone/PhoneDiscussion.tsx:132,196-199`
**Sure:** high

**Steps:**
1. Vote 5 on ticket 1. The reveal writes `currentScore: 5` to `currentPlayer`.
2. The host starts ticket 2. `session:game_reset` and `session:ticket_advanced` clear the votes in
   `currentLobby.players` only, never in `currentPlayer`.
3. Don't vote on ticket 2. The round is revealed without you (Force Reveal, timer, or the majority rule).
   `votes_revealed` has no entry for you, so the old 5 stays.
4. The status row says "Your vote 5", 5 is picked, and the button reads "No Change" and is disabled.

**Result:** the player believes they voted. If 5 is the vote they want, they can't send it without first
sending another value. A reload or reconnect clears it.

**Origin:** desktop has the same fault ("Current vote", `Discussion.tsx:228,252`). The phone panel
repeats it through the shared hook.

**Fix:** read your own vote from the lobby, which is reset for each ticket. The reveal and
`discussion_vote_updated` handlers already write it there.

```ts
const ownVote = useGameState((s) =>
  s.currentLobby?.players.find((p) => p.id === s.currentPlayer?.id)?.currentScore);
```

Alternatively, clear `currentPlayer.currentScore` in both ticket handlers.

### WR-02: Space does not press buttons in the lobby, the new phone buttons included

**Classification:** WARNING
**File:** `client/src/components/game/Lobby.tsx:373-406`
**Sure:** high for the code path, not tried in a browser

**Steps:**
1. Open the phone lobby with a keyboard connected, or in a narrow desktop window.
2. Move focus to Ready Up, the start button, a team row, the nudge or a trash button, and press Space.

**Result:** the window handler calls `preventDefault` and starts a jump, so the button is not pressed.
The jump is also sent to everyone. It happens on every tab, also when the Tavern is hidden. On a tab,
Space opens the tab and makes the avatar jump as well. Enter does work, so there is a way round it.

**Origin:** desktop had this already. The phase let tabs keep their arrow keys (line 384) but not Space,
and the new phone controls all fall under it. `overlayKeys.ts` describes the same problem for dialogs.

**Fix:** leave Space to a focused control.

```ts
if (event.code === 'Space' && target.closest?.('button, a[href], [role="tab"]')) return;
```

A mouse click on a desktop lobby button leaves focus on it, so after that Space would press the button
again instead of jumping. If that is unwanted, test for `:focus-visible` too.

## Info

### IN-01: A stray backslash breaks a class on the desktop lobby

**File:** `client/src/components/game/Lobby.tsx:2193`
**Sure:** certain that it is there; low effect
**Issue:** the class list ends in `overflow-x-hidden\"`. JSX keeps the backslash, so the class is
`overflow-x-hidden\` and does not apply. It came in with `da50be32`; the base version was correct.
`body` also has `overflow-x: hidden` (`index.css:51`) and the tavern scene is `fixed`, so no visible
change is expected.
**Fix:** remove the backslash.

### IN-02: "Waiting for N" counts players who are offline

**File:** `client/src/lib/hooks/useVoteSubmission.ts:66-85`, against `shared/nudge.ts:21` and `server/domains/EstimationManager.ts:984-1001`
**Sure:** high
**Issue:** with one player still to vote and one offline, the phone says "waiting for 2" while the nudge
says 1. The server does not wait for the offline player and reveals after one vote. The number is only
too high; nothing gets stuck.
**Fix:** leave out `offlinePlayerIds` in `waitingFor`, or take the number from `nudgeState`.

### IN-03: The nudge and Revive act as if they were sent while disconnected

**File:** `client/src/components/game/Nudge.tsx:57-61`, `client/src/lib/hooks/useReviveByTap.ts:144-148`
**Sure:** high
**Issue:** `emit` drops both events when the socket is down. The nudge still shows "Nudged" and stays
locked for 10 seconds. A revive tap blocks further taps for 5 seconds without a message, out of the 10
seconds the hero has.
**Fix:** do nothing when `useWebSocket.getState().socket?.connected` is false, before setting the state.

### IN-04: After a reload, the end of a knockdown depends on the phone's clock

**File:** `server/gameState.ts:160`, `client/src/lib/hooks/useReviveByTap.ts:38`, `client/src/components/game/phone/HeroLine.tsx:45`
**Sure:** medium; needs a phone clock that is seconds off
**Issue:** live events set `reviveEndsAt` from the phone's clock (`eventHandlers.ts:554`), but a full lobby
state carries the server's time. A player who reloads or reconnects while a hero is down, with a clock 5
seconds fast, sees "Out" 5 seconds early and can no longer tap Revive.
**Fix:** send the time left with the full state and add it to the client's clock on arrival, as
`estimation:reveal_countdown` does.

### IN-05: Holding Enter on the boss keeps firing

**File:** `client/src/components/game/phone/PhoneBossArea.tsx:90-94`
**Sure:** medium; not tried in a browser
**Issue:** a held Enter repeats the click on a button, and each click is a shot. A tap is meant to be one
shot (D-07). `HeroPlace` already ignores repeated keys.
**Fix:** on `keydown`, call `preventDefault` when `event.repeat` is true.

---

_Reviewed: 2026-12-28T01:15:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_

## Outcome (2026-12-27)

- **CR-01:** fixed with the 3 second check, covered by a unit test and `voting.spec.ts`. The effect was smaller than described: once the app notices a lost connection it shows "Connecting to Server..." instead of the game, and the deck is back after reconnecting. The false "You voted 5" lasted until then, or for the round when the server refused the vote.
- **WR-01, WR-02, IN-01, IN-02, IN-05:** fixed. Space presses a control only while keyboard focus shows on it; after a mouse click it still jumps.
- **IN-03:** no change. Neither button is on screen while disconnected.
- **IN-04:** left as is. It needs a fast phone clock and a reload during a knockdown, and desktop works the same way.
