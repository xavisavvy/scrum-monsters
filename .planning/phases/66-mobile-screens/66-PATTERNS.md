# Phase 66: Mobile Screens - Pattern Map

**Mapped:** 2026-12-27
**Files analyzed:** 27 new or modified groups (names of new files are suggestions; the planner may change them)
**Analogs found:** 24 / 27

All paths are relative to the repo root. `game/` means `client/src/components/game/`.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `client/src/hooks/use-is-mobile.tsx` (modify: sync first read) | hook | event-driven | `client/src/hooks/useOrientation.ts` | exact |
| `game/phone/PhoneBattleScreen.tsx` | component (layout) | request-response | `game/BattleScreen.tsx`, `game/endScreens/EndScreenShell.tsx` | role |
| `game/BattleScreen.tsx` (modify: branch to phone) | component | event-driven | itself | exact |
| `game/phone/PhoneBossArea.tsx` (header, warning line, sprite box) | component | pub-sub | `game/BossDisplay.tsx`, `game/BossStatusRow.tsx` | exact |
| `game/phone/HeroLine.tsx` | component | pub-sub | `game/PlayerCharacter.tsx`, `game/PlayerController.tsx` | partial |
| `game/phone/PhoneVotePanel.tsx` | component | request-response | `game/ScoreSubmission.tsx` | exact |
| `game/phone/VotedLine.tsx` | component | pub-sub | `game/ScoreSubmission.tsx`, `game/BossStatusRow.tsx` | role |
| `game/phone/AbilityRow.tsx` | component | request-response | `game/AbilityBar.tsx`, `AbilityButton.tsx`, `combat/ItemBar.tsx` | exact |
| `game/phone/abilityIcons.ts` | utility | transform | `lib/bossMechanicsUi.ts` (`EFFECT_UI` record) | role |
| `game/phone/TicketDetailsDialog.tsx` | component | request-response | `components/ui/dialog.tsx` users (`PlayerController.tsx:1211-1265`) | exact |
| `game/phone/GameMenu.tsx` (battle, lobby, results) | component | event-driven | `components/tutorial/HelpMenu.tsx`, `ui/dialog.tsx`, `ui/MuteButton.tsx` | role |
| `game/phone/PhoneBottomBar.tsx` | component | pub-sub | `game/PlayerHUD.tsx` | exact |
| `game/phone/PhoneDiscussion.tsx` | component | request-response | `game/Discussion.tsx` | exact |
| `game/phone/PhoneLobby.tsx` (tabs, bar) | component | CRUD | `game/Lobby.tsx`, `ui/tabs.tsx` | role (no app tabs yet) |
| `game/Lobby.tsx` (modify) | component | event-driven | itself | exact |
| `game/MobileControls.tsx` (modify: 8px gaps, 12px) | component | event-driven | itself | exact |
| `game/AvatarSelection.tsx` (modify: phone grid) | component | request-response | itself | partial |
| `game/endScreens/*` (modify: bar, menu) | component | request-response | `EndScreenShell.tsx`, `TicketCompleteScreen.tsx` | exact |
| `game/CountdownOverlay.tsx`, `ComboNotification.tsx` (modify) | component | event-driven | themselves | exact |
| `game/DownedOverlay.tsx` (modify: compact) | component | event-driven | itself | exact |
| `game/PlayerController.tsx` + new hooks (`useTapToAttack`, `useBossShots`, `useRevive`) | hook | event-driven | `lib/hooks/useLobbyMovement.ts` (hook pulled out of `Lobby.tsx`) | role |
| `game/TimerDisplay.tsx` + `useVotingTimeLeft` hook | hook | event-driven | `lib/hooks/useRevealCountdown.ts` | exact |
| `client/src/styles/mobile.css` (modify) | config (CSS) | - | itself, `styles/overlays.css` | exact |
| `components/ui/sonner.tsx` (modify: phone position) | component | pub-sub | itself | partial |
| `game/RotateDeviceOverlay.tsx` + test (delete) | - | - | n/a | - |
| `game/phone/*.test.tsx` | test | - | `game/ScoreSubmission.test.tsx`, `test/battleRenderScope.test.tsx` | exact |
| `e2e/mobile-screens.spec.ts` | test | - | `e2e/new-bosses.spec.ts`, `e2e/helpers/*` | exact |

## Pattern Assignments

### Phone detection (`use-is-mobile.tsx`)

`use-is-mobile.tsx:14-25` starts `undefined` and reads in an effect. Copy the lazy initializer from `useOrientation.ts:8-12`:

```ts
const [isPortrait, setIsPortrait] = useState(
  () => typeof window !== 'undefined'
    ? window.matchMedia('(orientation: portrait)').matches
    : false
);
```

Keep `MOBILE_QUERY` (`use-is-mobile.tsx:11-12`) as the one definition. `BattleScreen.tsx:90,132`, `BossStatusStrip.tsx:36` and `mobile.css` have their own width rules; the phone tree must use only the hook. `useAudio.streams.test.tsx:273` stubs `matchMedia`, so check that stubbed shapes still work.

### Battle screen branch and layout

**Analog:** `game/BattleScreen.tsx`

Imports (lines 9-20): `@/components/ui/...` and `@/lib/...` aliases, `./Sibling` for game parts, `memo` wrappers for prop-less children (lines 35-40).

Narrow selectors (lines 64-75):
```ts
const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
const hasBoss = useGameState(s => !!s.currentLobby?.boss);
const playerTeam = useGameState(s => s.currentPlayer?.team);
const hasSubmittedScore = useGameState(selectOwnHasSubmitted);
```

Boss subscription kept in its own child (lines 46-50), and the attack emit (lines 52-60):
```ts
function BattleBossDisplay({ onAttack }: { onAttack: () => void }) {
  const boss = useGameState(s => s.currentLobby?.boss);
  if (!boss) return null;
  return <BossDisplay boss={boss} onAttack={onAttack} fullscreen />;
}
```

What the phone tree must keep from this file, so share it rather than copy it:
- `useAbilitySync()` (line 79), boss music effect (288-302), body `battle-mode-no-scroll` class (138-153).
- Emote socket listener, 3.5s removal with tracked timeouts (206-240) and submit (243-285). Candidate hook `useBattleEmotes`.
- `CountdownOverlay` and `ComboNotification` sit outside the phase switch (539-545).
- `renderGamePhase` keys the tree by phase (314). State that must survive a phase change cannot live below that key. Rotation does not change the key; do not add orientation to it.
- Static tests read this file for the literal `<AbilityBar />` and `useAbilitySync();` (`abilityBarMounted.test.ts`, `endScreens/noEndScreensInBattle.test.ts:20-22`). Keep both in `BattleScreen.tsx` (the desktop branch).
- Remove `RotateDeviceOverlay` (lines 25, 429) and the mock at `battleRenderScope.test.tsx:101`.

Shell with a `100dvh` scroll or flex root and safe-area padding: `EndScreenShell.tsx:48-52, 68-75`.

### Boss header, warning line, sprite box

**Analog:** `game/BossStatusRow.tsx` (reuse its hooks, do not rewrite them)

- `usePhasedOutSeconds()` (lines 16-35), `useHasVoted()` (38-46, already covers spectators), `useSpecialWarningText()` (52-79).
- Live region rule (lines 128-131):
```tsx
<span className="sr-only" role="status">
  {warning && hasVoted ? warning.spoken : ''}
</span>
```
- Fixed-height row (lines 96-99); the phone line is 16px. The short text is `warning.strip` (`BossStatusStrip.tsx:68`).
- `useOwnEffect('silenced')` for `Silenced Ns` / Slowed (`AbilityBar.tsx:26`), labels and colours from `EFFECT_UI` (`lib/bossMechanicsUi.ts:117`).

Name and HP bar (`BossDisplay.tsx:569-571, 591-601`):
```ts
const bossType = bossTypeFromSprite(boss.sprite);
const title = isMobile && bossType ? BOSS_NAMES[bossType] : boss.name;
```
```tsx
<div data-hint-target="boss-health">
  <HealthBar value={boss.currentHealth} max={boss.maxHealth} showValue size="md" label={`${boss.name} HP`} />
```
`HealthBar` (`ui/HealthBar.tsx:66-70`) already renders `4626/4626 HP`; `md` is 20px. `e2e` finds the bar by `role="progressbar"` with a name ending in `HP`.

Sprite: `BossDisplay.tsx` has `fullscreen` (394-495) and inline 300px (498-566) forms. Neither scales to a box. Add a third form (or a `fit` prop) that keeps `wrapSprite` (379-392), the damage filter (426-447), `getBossImage` / `getLairBackground` (375-376), the popups, and `handleBossClick` (354-372). Keep the lair image full screen. `boss-below-card` and `--boss-card-bottom` belong to the desktop card; the phone grid does not need them. Do not render the `Hit Tab for controls` block (605-611) or `SlowedChip` (602).

The sprite box itself is the attack target: a `<button aria-label={`Attack ${name}`}>` in battle only. In discussion pass no handler (today `BattleScreen.tsx:396` passes one).

### Vote panel

**Analog:** `game/ScoreSubmission.tsx` (reuse the logic; do not reimplement scale handling)

State and reset (lines 24-25, 42-53):
```ts
const [selectedScore, setSelectedScore] = useState<number | string | '?' | null>(null);
const submitted = hasSubmitted || !!playerHasSubmitted;
```
Submit (lines 55-68):
```ts
const scoreToSubmit = toSubmittedScore(selectedScore, estimationSettings);
emit('submit_score', { score: scoreToSubmit });
setHasSubmitted(true);
toast.success('Estimate Submitted!', { /* ... */ id: 'score-submitted' }); // omit on phones
```
Options: `getScoringOptions(estimationSettings)` plus `'?'`; label: `getScoreDisplayText(option, estimationSettings)` (lines 141-171, from `@/lib/estimationScale`). The voted value is local state, so both the vote grid and the voted line need it: lift it into one hook (for example `useOwnVote`) or keep both in one mounted component.

Selectors (lines 29-37), team counts (71-79). `VotedLine` "waiting for N" is `totalPlayers - submittedCount`.

Jira link (lines 95-103): `isSafeJiraBaseUrl(jiraBaseUrl)` then `target="_blank" rel="noopener noreferrer"`. `jiraLinkGuard.test.ts` lists files that must import `isSafeJiraBaseUrl`; add new files that render the link.

Force Reveal (lines 267-280): `canRunRound && submittedCount > 0 && gamePhase === 'battle'`, `emit('force_reveal')`. Phone version has no red class.

Pressed look: `.score-hand-card[aria-pressed="true"]` (`styles/retro.css:731-744`) is the existing gold-border pattern with a gold focus outline. Do not use `.fibonacci-button` (`retro.css:550-567`, `aspect-ratio: 1`, 18px). Do not use the `accent` variant (it maps to red `danger`, `retro-button.tsx:9-13`). `selectedGlow` scales 1.05 (line 14); drop it.

### Main button with gold border (D-22)

`ui/retro-button.tsx:15-18` passes `className` through to `GameButton`, which merges it with `cn` (`GameButton.tsx:59`). `.retro-button` (`retro.css:177-204`) sets `border: 2px solid var(--retro-border)`, the hover rule repaints the background red/accent, and both are plain CSS that a Tailwind utility may not beat. Add one class (for example `.phone-primary { border-color: #ffd700 }` plus a hover override) after those rules in `retro.css` or `mobile.css`, and use it on every phone main button. There is no such variant today.

`GameButton` already plays the click sound and handles reduced motion; use it instead of a bare `<button>` for main buttons.

### Ability row

**Analog:** `game/AbilityBar.tsx`

Store use (lines 23-27, 53-65):
```ts
const { activateAbility, pendingAbility } = useAbilities();
const config = CLASS_ABILITY_CONFIGS[playerClass];
const currentTier = getMasteryForClass(playerClass)?.currentTier ?? 'Novice';
```
Reuse `useSpokenOnce` (lines 14-20) and the two `role="status"` spans (97-98); export the helper rather than copy it. Keep `data-hint-target="ability-bar"` (68) and `"item-bar"` (`ItemBar.tsx:20`). Do not include `DevClassXPGrant` (96).

Button states: `AbilityButton.tsx:33-68` (cooldown rAF loop), `86-104` (lock, then silence, then cooldown), `123-167` overlays. Best approach is a `variant="round"` prop on `AbilityButton` that swaps the 64px square and name text (107-121) for a 48px circle and icon, so the state logic stays in one place. Its 10px lock caption (156) must be 12px.

Items (`ItemBar.tsx:16-26`):
```ts
const { inventory, pendingItem, useItem } = useItemStore();
const items: ItemType[] = ['heal_potion', 'damage_boost', 'shield'];
const count = inventory.get(itemType) ?? 0;
const info = getItemDisplayInfo(itemType);
```
(`useItem` needs the existing eslint-disable comment, line 30.)

Special: move `handleSpecialAttack` (`PlayerController.tsx:727-765`) and `startCooldown` (839-850) into a hook. Cleric emits `heal_party`; others emit `attack_boss` with class damage. The phone path must skip the revive branch (737-744). Silence gate is `isSpecialSilenced` (38-40).

### Ticket details, menu, "everyone" list, finalize (dialogs)

**Analog:** `ui/dialog.tsx`. Compose header, body, footer; only the body scrolls (lines 42-45). Under 640px it is already a bottom sheet (`overlay-shell.ts:9`), and focus return is built in (`useReturnFocus`, lines 51, 59).

```tsx
// shape from PlayerController.tsx:1211-1224
<Dialog open={open} onOpenChange={setOpen}>
  <DialogContent size="sm">
    <DialogHeader><DialogTitle>Menu</DialogTitle></DialogHeader>
    <DialogBody>...</DialogBody>
  </DialogContent>
</Dialog>
```
Close on phase change: `useEffect(() => setOpen(false), [gamePhase])`.

Menu rows:
- Replay and reset hints: move `handleReplay` and `resolveTutorialPhase` (`HelpMenu.tsx:18-41, 69-72`) into an exported hook; keep `data-hint-target="help-menu"` on the menu button. Row classes: `HelpMenu.tsx:64`.
- Sound: `MuteButton.tsx:7-8`: `useAudio(s => s.effectiveVolume() === 0)`, `toggleMute`.
- Settings: `useQuality(s => s.setSettingsOpen)(true)`. `SettingsPopover` renders its content with its own trigger (`SettingsPopover.tsx:106-138`), so exactly one instance stays mounted; it needs a trigger-less or visually hidden trigger form. Note its content is `z-[110]`, dialogs are `z-[9999]`: close the menu before opening it.
- Music status line: copy the logic in `MusicControls.tsx:13-26`.
- Abandon: reuse `AbandonQuestModal` unchanged (`PlayerHUD.tsx:15, 29, 37-39, 131-135`): `useCanPerform('end_game')`, `emit('abandon_quest')`.
- Team Stats: `<TeamCompetitionModal isOpen onClose />` (`BattleScreen.tsx:548-551`). Emote: `<EmoteModal isOpen onClose onSubmit />` (477-481); do not rely on the `openEmoteModal` window event for the button.
- Lobby settings: `LobbySettingsDialog` takes `open` / `onOpenChange` (`LobbySettingsDialog.tsx:125-133`), but check whether it also renders its own trigger; the e2e opens it by the button name `Lobby Settings`.

### Bottom bar

**Analog:** `game/PlayerHUD.tsx` selectors (lines 19-31) and HP fallback (44-45):
```ts
const combatState = useGameState(s =>
  s.currentPlayer?.id ? s.currentLobby?.playerCombatStates?.[s.currentPlayer.id] : undefined);
const hp = combatState?.hp ?? 100;
```
Portrait: `getAvatarImage` with letter fallback (lines 54-80). Keep `player-hud` and `player-info` targets (50, 53). Popover: `ui/popover` (`PopoverContent` already caps width and height; use `side="top" collisionPadding={16}` as in `HelpMenu.tsx:54-59`). XP: render `XPBar`. Connection pill: `usePillBar(barRef)` + `PILL_BAR_CLASS` / `PILL_BAR_PADDING` (`lib/hooks/usePillBar.ts:12-36`) and `useQuietConnectedPill()` (43-52). Note `PILL_BAR_PADDING` pads both sides by 56px; the UI-SPEC wants room at the right end only.

### Hero line and revive

**Analogs:** `PlayerCharacter.tsx` (sprite, popups, downed look), `PlayerController.tsx` (data).

Sprite: `<SpriteRenderer avatarClass animation direction isMoving size />` (`PlayerCharacter.tsx:253-269`). Popups: `FloatingDamage` / `AvatarDamageNumber`, `BuffIconRow targetKey={playerId}` (271-328). Downed label `aria-label={`${playerName} is down`}` (330-339). `PlayerCharacter` is absolutely positioned from screen coordinates and has name label and icons hanging outside 64px, so build a new place component from these pieces (or add a flow mode), not the component as is. Read its store slices with `useShallow` (`PlayerCharacter.tsx:141-144`).

Long names with suffix: reuse `PlayerChipName` (`Lobby.tsx:1814-1822`); move it to its own file rather than import `Lobby`.

Revive emit: `emit('revive_start', { targetId })` (`PlayerController.tsx:740`), for `avatar === 'bard' || 'paladin'`, no `findNearestDownedPlayer`. Channel state: store `revivalSessions[targetId].percent` (`useGameState.tsx:116-129, 398-402`). Refusal arrives as `game_error` with message `Cannot start revival` (`server/websocket.handlers.ts:440`); `GamePage.tsx:318-324` toasts every `game_error`, so the replacement copy has to be handled there or the generic toast suppressed. `lib/hooks/usePendingRequestRecovery.ts` is the existing `game_error` listener pattern.

Out state: `reviveEndsAt < Date.now()` (`eventHandlers.ts:543-545`); tick like `DownedOverlay.tsx:32-42`. `revivedBy` is set at `eventHandlers.ts:571`; I found no client code that clears it for a new fight, so verify against a fresh lobby sync before relying on it.

Own place: the phone must send its fixed spot once with `emit('player_pos', { x, y })` in percentages (`PlayerController.tsx:497`). Do not run the screen-to-world sync (159-177), the battle-entry reset (1013-1022) or the movement tick (486-586) on phones.

Emote bubble look: `BattleScreen.tsx:453-472`.

### Hooks pulled out of PlayerController

**Analog:** `lib/hooks/useLobbyMovement.ts`, called with a params object at `Lobby.tsx:468-494` (refs passed in, documented as not being deps). Put new hooks in `client/src/lib/hooks/` with a `.test.ts` beside them.

| Piece | Source lines |
|---|---|
| Tap shot and relay | `600-662` (`player_projectile`, percent coordinates) plus `665-680` emoji table |
| Shot landing, boss damage | `961-1010` (boss box is 30-70% x, 20-80% y of the viewport; a phone sprite box differs, so pass the real rect) |
| Incoming boss shot hit | `923-959` (300px, `boss_damage_player`) |
| Ring attack, `players_pos`, others' shots | socket effect `~300-458` |
| Special + cooldown | `727-765`, `839-850` |

Keep in `PlayerController`: the Tab handler (`tabKeyOwnership.test.ts:33-38` requires it to be the only file that handles Tab), the dialog focus guard (`1064-1085`), and `data-no-shoot` handling (`611-617`). The phone does not mount `MobileControls`, the Q card (`1165-1195`) or the hint text. `ProjectileSystem kind="own" | "boss" | "other"` (1144-1162) is reusable as is; its coordinates are top-left viewport pixels, so measure hero and sprite box with refs.

`PlayerController.test.tsx` mocks `useWebSocket`, `useAudio`, `useViewport`, `PlayerCharacter`, `ProjectileSystem`, `MobileControls` and toggles `mockIsMobile` (lines 17-75). Keep its assertions passing after extraction.

### Discussion panel

**Analog:** `game/Discussion.tsx`. Reuse, do not rewrite:

Imports (lines 11-16): `countVotes`, `sortByVote` (`@/lib/utils/voteSummary`), `computeTeamStatuses`, `allParticipatingAgreed`, `needsTicketPick` (`@shared/teamConsensus`), `TeamAgreementBadge`, `TeamFinalizePanel`, `RoleBadge`, `PlayerActionsMenu`.

Statuses (lines 85-93):
```ts
const published = currentLobby.discussionStatus;
const statuses = published && published.ticketId === currentTicket.id
  ? published.teamStatuses
  : computeTeamStatuses([...teams.developers, ...teams.qa]);
```
Emits:
```ts
emit('update_discussion_vote', { score: selectedScore });                 // line 63
socket?.emit('advancePhaseNow', { lobbyId, playerId });                    // lines 141-145
socket?.emit('finalize_estimate', picks);                                  // line 171
```
Selection is stored in story points: `toSubmittedScore(option, settings)` (line 282). Preselect own vote (54-58). Host sentence copy (128, 154-156). Put the shared logic in a hook (`useDiscussion`) so both layouts use it. This file calls `useGameState()` with no selector (48); the new one should use narrow selectors. `e2e/helpers/solo-battle.ts:98` clicks `Advance Now (Host)` on desktop; phone copy is `Advance Now`, so leave the desktop text.

`TeamFinalizePanel` confirm must lose its red look on phones (UI-SPEC Copywriting); add a prop.

### Lobby

**Analog:** `game/Lobby.tsx` for data and emits; `ui/tabs.tsx` for tabs (no app code uses it yet, only the wrapper). Override the defaults: `TabsList` is `h-9` and `TabsContent` has `mt-2` (`tabs.tsx:15,45`). For the Tavern panel use `forceMount` on `TabsContent` and `visibility: hidden` when inactive.

`Lobby.tsx` holds all movement, spell and emote state locally, so a second component cannot share the tavern. Branch inside `Lobby` (render the same JSX pieces into a phone frame) rather than writing a separate phone lobby with its own state. Extract presentational pieces (team list, ticket list, invite block, scene) as render functions or components.

| Piece | Lines |
|---|---|
| Permissions | `686-688` `useCanPerform('manage_tickets' / 'run_round' / 'lobby_settings')` |
| Emits | `add_tickets` 743, `remove_ticket` 752, `start_battle` 764, `change_own_team` 774, `update_lobby_name` 792, `lobby_emote` 845, settings 931-954 |
| Start button label | `getStartButtonLabel(gameMode, tickets.length)` 1319-1329 (`./gameModeCopy`) |
| Ready | `LobbyReadyButton` (`LobbyReadyButton.tsx:5-27`), add the gold class |
| Emote button | `1777-1787`, `aria-label="Send emote message"` |
| Scene ref and width | `movementAreaRef` 1351; positions scale from `clientWidth` 516-522, 840 |
| D-pad | `1800-1805`, `actionButtons={[{ label: 'JUMP', code: 'Space' }]}` |
| Team cards | `1161-1234` (roster is a sibling of the team button, never nested) |
| Height fit | `useFitAboveFloor` 267 (desktop only) |

Static guards on this file: `lobbyPermissions.static.test.ts` (no `isHost` checks, badge, menu and co-host hint wired in `Lobby.tsx`, actions menu not nested), `canvasIndependence.test.ts:39-44` (only `Lobby.tsx` may import `TavernScene`), `jiraLinkGuard.test.ts`.

`MobileControls.tsx`: change `gap-1` (lines 64, 74) to 8px on phones, `text-[10px]` (51) to 12px, and pass positioning for the strip or gutters (58, 61-62, 102-103 are absolute bottom corners today). Keep the pointer handlers (27-40) and `touchAction: 'none'`.

### Avatar selection

**Analog:** `game/AvatarSelection.tsx`: state and emit (lines 14-21) `emit('select_avatar', { avatarClass })`; sprite with fallback (23-51); mastery (73-74); `CharacterDetailsPanel` and `MasteryProgressBar` (111-121). Today's cards are clickable `div`s with `h4` headings, and `e2e/helpers/lobby-flow.ts:80-87` clicks by heading, so keep the desktop markup. For the phone `radiogroup` see `ui/SegmentedControl.tsx` or `ui/radio-group.tsx` (Radix, arrow keys built in). Carousel CSS to avoid: `retro.css:405-470`.

### Results and end screens

**Analog:** `EndScreenShell.tsx` (keep it). `actions` prop fills the sticky bar (65-79); replace the music controls corner (83-91) with the menu button on phones. `TicketCompleteScreen.tsx` builds `actions` around line 65: `isHost = canRunRound`, `advancing` lock on Next Ticket, `copy(formatTicketResult(lastCompleted))` via `useCopyFeedback`, `COPY_FAILED_MESSAGE` with `role="alert"`, and `AbandonQuestModal` with `END_SESSION_MODAL` overrides when `props.abandonLabel` is set. On phones move Copy and Abandon out of `actions`. Keep `abandonRef` focus return working when the trigger becomes a menu row. Existing tests: `TicketCompleteScreen.test.tsx`, `VictoryScreen.test.tsx`, `GameOverScreen.test.tsx`, `EndScreenShell.test.tsx`.

### Limit Break, combo, downed banner

`CountdownOverlay.tsx:11-34` (store read and early returns) stays; on phones change the root `fixed inset-0` (39) to `absolute inset-0` inside the sprite box, shrink the sizes (47, 54, 62, 77). `ComboNotification.tsx:8-39` owns the dismiss timers: fold its name and multiplier into the countdown's first line on phones, but keep something mounted that runs those timers. `DownedOverlay.tsx:46-53`: add a compact class (today `px-6 py-3`, `text-lg`, `top-6`); it sits inside the sprite box container.

### Countdown timer (D-11)

`TimerDisplay.tsx:14-39` computes remaining time (clamps a future `startedAt`). Extract as `useVotingTimeLeft()` in `lib/hooks`, shaped like `useRevealCountdown.ts:9-25`, and use it for the ticket-row chip and the menu row. Keep `data-testid="voting-timer"` and the desktop output (`TimerDisplay.test.tsx`).

## Shared Patterns

### Store reads
Narrow selectors (`BattleScreen.tsx:64-75`, `PlayerHUD.tsx:19-28`); `useShallow` from `zustand/react/shallow` for objects (`PlayerController.tsx:79-94`). Never subscribe to the whole store or to `boss` in a panel.

### Socket emits
`const emit = useWebSocket(s => s.emit)`, or `useWebSocket.getState().emit(...)` in module-level handlers (`BattleScreen.tsx:56`). Event names and payloads are typed in `shared/gameEvents.ts`. This phase adds no events.

### Permissions
`useCanPerform(action)` (`lib/permissions.ts:8-10`): `run_round`, `end_game`, `manage_tickets`, `lobby_settings`, `youtube`. Never `isHost`.

### Reduced motion
```ts
// BossDisplay.tsx:90-92, ThrowLayer.tsx:248
const prefersReduced = useReducedMotion();
const animations = useQuality(s => s.animations);
const reduced = !!prefersReduced || animations === 'reduced';
```
`HealthBar` checks only the media query (`HealthBar.tsx:28-31`).

### Safe areas and CSS
`env(safe-area-inset-*)` is used inline or through `mobile.css:18-50`. The UI-SPEC wants `--safe-*` variables: define them once in `mobile.css` and use only those in phone styles. `.player-hud` (`mobile.css:43-45, 168-170`) and `.battle-sidebar*` (86-192, many `!important`) apply by media query; give phone elements new class names so those rules do not leak. Keep the old rules that desktop and tablet use. Dialog heights: `overlays.css:24-71`.

### Test ids and names
`data-testid` kebab-case (`boss-status-row`, `downed-overlay`, `voting-timer`). Keep every `data-hint-target`.

### Unit tests
Store seeded with `useGameState.setState`, socket mocked (`ScoreSubmission.test.tsx:8-35`):
```ts
const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit };
    return selector ? selector(state) : state;
  },
}));
```
Phone on/off: `vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => false }))` (`battleRenderScope.test.tsx:91`), or a mutable `mockIsMobile` as in `PlayerController.test.tsx`. `test/setup.ts` only imports jest-dom.

Render scope: add a phone case to `test/battleRenderScope.test.tsx` (mocks 46-109, `seed()` 120-140, "boss HP update re-renders only the boss view" ~182). It counts via `RetroCard` title and `XPBar`, which phone parts may not render, so the phone case needs its own counters.

### E2E
- `e2e/*.spec.ts` all run in CI (`playwright test`, chromium and firefox, `.github/workflows/e2e.yml:104`). Add one spec that resizes one session.
- Setup helpers: `seedName`, `seedTutorialSeen`, `startSoloBattle`, `voteAndAdvance` (`e2e/helpers/solo-battle.ts`); bots: `addBots`, `disconnectAll` (`e2e/helpers/simple-table.ts`). `startSoloBattle` waits for the heading `submit your estimate` and `voteAndAdvance` clicks `Submit Score: N`; phone copy is `Submit: N` with no such heading, so run setup at desktop size and then resize, or add phone helpers. Touch needs `browser.newContext({ hasTouch: true, viewport })` (`new-bosses.spec.ts:102-107`).
- Measuring: `box`, `overlap`, `expectInViewport` (`new-bosses.spec.ts:205-231`), the `elementFromPoint` check (288-298), clipped-text check (282-285), sent-socket-frame capture (110-117, useful for "a tap never fires a shot"). Move them to `e2e/helpers/layout.ts` and import from both specs.
- 44px check: `overlays.spec.ts` `expectFits` (ends ~line 45).
- Notched phones: set the four `--safe-*` variables with `page.addStyleTag`.
- Forced-boss warnings: `scripts/e2e/forced-boss.mjs` with `DEV_FORCE_BOSS`.
- Must update for this phase: `e2e/new-bosses.spec.ts:166-183, 375, 418-419, 822, 923` (rotate prompt), `e2e/overlays.spec.ts:109-126` (rotate, `Help menu`, `Abandon Quest` outside a menu), and its `⚙️ Settings` button lookups if any run at phone size (lines 57-69: they loop all viewports).
- Also update: `BossIntroCard.test.tsx:272-296`, `simple/SimpleScreen.test.tsx:245`, delete `RotateDeviceOverlay.test.tsx`.

### Naming
The app is ScrumMonsters; `npm run lint:names` fails on the retired name. PR title scope: `ui`.

## No Analog Found

| File / part | Role | Reason |
|---|---|---|
| Hero line slot and `+N` algorithm (`heroLineLayout.ts`) | utility | No capped-row layout exists. Write a pure function with a table test from the UI-SPEC "Which heroes show" rules; `simple/table/tableGeometry.ts` and its test are the closest style |
| Lobby tabs frame and change dots | component | `ui/tabs.tsx` is unused by app screens; no unread-dot pattern |
| One-layout CSS grid for both orientations | layout | Existing phone layout is fixed-position overlays. Use the UI-SPEC budgets; `[@media(max-height:...)]:` Tailwind variants appear at `EndScreenShell.tsx:62` |

## Metadata

**Analog search scope:** `client/src/{components,hooks,lib,styles,test}`, `e2e/`, `scripts/e2e/`, parts of `server/` and `shared/`
**Pattern extraction date:** 2026-12-27
