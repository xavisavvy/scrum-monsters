# Phase 66: Mobile Screens - Research

**Researched:** 2026-12-27
**Domain:** Phone layouts and touch controls in an existing React 19 / Vite / Zustand / Socket.IO game
**Confidence:** HIGH for how the code is wired today (read, not run). MEDIUM for test impact and browser behaviour.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Battle layout and voting
- **D-01:** **Upright, before voting:** the boss with its name and HP bar takes the top third. The ticket, every vote button and Submit sit below it, with no scrolling at 375x667.
- **D-02:** **Sideways, before voting:** a clean split. The boss is centered in the left half with its name and HP bar; the ticket, every vote button and Submit fit on the right with no scrolling at 667x375.
- **D-03:** **After voting:** the panel shrinks to one slim line, such as "You voted 5, waiting for 2", and the fight gets the rest. Tapping the line opens ticket and team details.
- **D-04:** **Remove the "Rotate Your Device" prompt.** Both ways up work, so nothing asks players to turn the phone.
- **D-05:** **Discussion takes the voting panel's place** when votes disagree: the slim line grows back to full size under the boss (or on the right, sideways), with everyone's votes and the buttons to change yours or agree. It never covers the boss.

#### Hero and touch controls (battle)
- **D-06:** **Heroes stand in a line below the boss**, JRPG style, and attack from there. No walking and no movement pad in battle on a phone. A hero never stands on the ticket or vote buttons.
- **D-07:** **Tap the boss's area to attack**, before and after voting. No Shoot button.
- **D-08:** **Abilities, items and the special attack appear as a row of round buttons under the boss once you have voted.** Before that, only the boss and vote buttons show.
  - **Sideways (settled 2026-12-27 from drawings):** the buttons and the voted line sit in a slim column on the right instead of a row, so the boss area stays as tall as before the vote and gets wider.
- **D-09:** **Revive by tapping the fallen teammate**, who shows a Revive label to players able to revive. On phones that is the bard and paladin, as in today's game. (The server would also accept a cleric, but the game never offers it, and that stays the same.)

#### Menu and bottom bar (battle)
- **D-10:** **One menu button in the top corner** holds Settings, mute, Emote, Team Stats, help, Abandon Quest and the voting timer. None of them stays outside. Emote must be a real button there: today it is only an "E" key hint, so phones cannot emote in battle.
- **D-11:** **Timer exception:** for the last 30 seconds a small countdown appears by the ticket name, only for players who have not voted yet.
- **D-12:** **The bottom bar is one slim line:** portrait, health bar and tickets done (0/2). Tapping it shows name, class and level.
- **D-13:** **Phones only**, using the same detection as today (`useIsMobile`).

#### Boss warnings and intro
- **D-14:** **Each warning ("Phased out", "Silenced" and the rest) shows once, in one reserved line directly under the HP bar.** Nothing moves when a warning appears.
- **D-15:** **The boss intro card keeps covering the whole screen, as today.** It closes by itself after a few seconds, or on a tap.

#### Reveal
- **D-16:** **The Limit Break countdown (10 seconds) and multiplier play over the boss area only**, so results and discussion stay readable and usable.

#### Lobby and avatar selection
- **D-17:** **Lobby tabs with a fixed bottom bar.** Ready Up (or Begin Battle for the host) and chat sit in the bar and never cover anything.
- **D-18:** **Four tabs: Party, Tickets, Invite and Tavern.** The Tavern tab shows the scene full size with its walking and jump controls. Nothing floats over the forms on the other tabs.
- **D-19:** **Avatar selection is a grid of small class portraits.** The chosen class's picture and description sit above, and Confirm stays in a bar at the bottom.

#### Results and end screens
- **D-20:** **One main button (Next Ticket) in a slim fixed bar.** Copy Results sits with the results, and Abandon Quest goes in the menu.

#### Main buttons
- **D-22:** **On phones, main buttons (Submit, Ready Up, Next Ticket and so on) get a gold border instead of red.** Red is kept for ending the game, such as Abandon Quest. Desktop buttons do not change.

#### Simple mode
- **D-21:** **Run the same phone checks on the Simple round table and fix overlaps**, but keep its Phase 57 design.

### Claude's Discretion
- Exact sizes, spacing, icons and animations, within 44px touch targets, safe areas and reduced motion.
- How a phone player's hero appears to desktop players. Positions are shared, so the line must not put a hero somewhere odd on a desktop screen.
- How the hero line looks with many players (lobbies allow up to 32).
- Where the connection badge ("Online") goes; it overlaps controls today.
- How spectators see each screen. They cannot vote, so they start from the after-voting layout.

### Deferred Ideas (OUT OF SCOPE)
- The same compact layout for tablets. The user chose phones only for this phase.

The discretion items are already settled by `66-UI-SPEC.md`. Its numbers, copy and icons are fixed.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| MOBL-01 | No control, label or character covers another control, the boss name, HP bar, ticket or vote buttons | CSS grid layout with no `position: fixed` in battle; new phone tree that skips the `.battle-sidebar` rules; geometry checks (Validation Architecture) |
| MOBL-02 | The boss is visible upright and sideways | One grid for both orientations; sprite box of at least 96px; fix the tap hit test (Pitfall 1) |
| MOBL-03 | Warnings show once, clear of buttons | Reuse the hooks exported by `BossStatusRow.tsx`; do not render `BossStatusStrip` or the Slowed chip on phones |
| MOBL-04 | No keyboard hints on phones | Inventory: "Hit Tab for controls" (BossDisplay.tsx:605-610), "E" emote hint (BattleScreen.tsx:484-493), Special card and Q hint (PlayerController.tsx:1164-1195) |
| MOBL-05 | Lobby, avatar, voting, reveal, discussion and end screens comfortable; accepted on a real phone | Lobby panel split, avatar branch, `EndScreenShell` seam, real-phone checklist in UI-SPEC |

**Related, from REQUIREMENTS.md (both Phase 62, Pending):**

| ID | Does Phase 66 settle it? |
|----|--------------------------|
| FIX-09 "D-pad shows on a phone in landscape (verified on a device)" (line 101) | It can. D-06 removes the battle D-pad, so only the Tavern D-pad remains. Settle it by putting FIX-09 on the real-phone checklist for the Tavern tab held sideways, then mark it done. |
| DEBT-06 "Downed banner no longer overlaps the boss title" (line 108) | On phones, yes (UI-SPEC: banner at the top of the sprite box). Desktop keeps `DownedOverlay` at `absolute top-6` (DownedOverlay.tsx:51), which this phase must not change. Leave DEBT-06 open in Phase 62 for desktop. |
</phase_requirements>

## Summary

No new library is needed. The work is new phone layout components plus moving game logic out of two large components so both layouts can call it. Choose phone or desktop once per screen with `useIsMobile()`, then let CSS grid handle orientation. A real phone stays "phone" through rotation (width under 768px upright, coarse pointer with height under 600px sideways), so one phone tree keeps the picked vote and the open tab.

Three existing behaviours will break a phone layout if nobody plans for them. A shot only damages the boss when it lands inside the middle of the viewport (PlayerController.tsx:988-996), and the sideways boss is left of that. `useIsMobile` returns `false` on the first render. The lobby copy of player combat state is never reset between tickets, so a hero downed in one fight can show as Out in the next.

The largest cost risk is testing. Several browser tests and helpers drive the lobby at phone widths and will stop finding controls once it has tabs. The E2E job already runs 35 to 42 minutes of a 45-minute limit.

**Primary recommendation:** fix the three behaviours first, extract logic into hooks with the existing tests green, then build `components/game/phone/` screen by screen (battle, lobby, avatar, end screens), updating each screen's browser tests in the same plan.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Phone layouts, tabs, menu, bars | Browser | - | Presentation only |
| Tap to attack, hit test, projectiles | Browser | API | Client decides hit or miss; server applies damage |
| Phone hero position | Browser | API | Client sends a fixed percent; server clamps and relays |
| Revive by tap | Browser | API | Server already owns the rules |
| Reset of combat projection between fights | API | - | Server owns `lobby.playerCombatStates` |
| Voting countdown | Browser | API | Client computes from `currentTimer` |

## Project Constraints (from CLAUDE.md)

- The app is ScrumMonsters. The retired name must not appear in code, config or `.planning/`; `npm run lint:names` fails on it (pre-commit and CI).
- TypeScript checks with `npm run check`; lint with `npm run lint`; tests with Vitest beside source files; E2E with Playwright.
- Conventional Commits. PR titles accept only the scopes auth, game, ui, api, db, infra, deps, ci (from project memory). Use `ui` or `game`.
- New WebSocket events go through `shared/gameEvents.ts`, then handlers, then client. This phase needs no new event.
- State sync uses fine-grained `session:*`, `combat:*`, `estimation:*` events.
- Avatar selection is per player (`hasSelectedAvatar`), not a game phase.
- Path aliases `@` and `@shared`.
- Push to `main` auto-deploys (project memory), so each merged change must be shippable.
- No `.claude/skills/` rules in the repo that apply to this work (no directory found).

## Standard Stack

### Core (all installed; nothing to add)
| Library | Purpose here | Source |
|---------|--------------|--------|
| React 19, Zustand | Phone components, narrow selectors | [VERIFIED: codebase] |
| Tailwind 3.4 + CSS grid, `100dvh`, `env(safe-area-inset-*)` | Both orientations | [VERIFIED: codebase] `viewport-fit=cover` at client/index.html:5 |
| `components/ui/dialog` | Menu, ticket details, +N list, finalize | [VERIFIED: codebase] bottom sheet under 640px, `useReturnFocus` |
| `components/ui/tabs` (Radix) | Lobby tabs | [VERIFIED: codebase] exists; trigger needs a 44px override |
| `components/ui/popover` | Bottom bar details | [VERIFIED: codebase] used by HelpMenu |
| `lucide-react` | Ability and menu icons | [VERIFIED: codebase] the listed icons resolve in the installed package (spot check of the less common ones) |
| framer-motion, gsap, sonner | Existing motion and toasts | [VERIFIED: codebase] |

### Alternatives Considered
| Instead of | Could use | Why not |
|------------|-----------|---------|
| Separate phone components sharing hooks | `isMobile` branches inside BattleScreen, PlayerController, BossDisplay | UI-SPEC requires desktop unchanged and a different structure (grid against fixed offsets). Branching in place risks desktop and keeps `.battle-sidebar !important` rules in play |
| Container queries or `useOrientation` for rotation | CSS `@media (orientation: landscape)` on one grid | A JS orientation branch can remount the vote panel |

**Installation:** none.

## Package Legitimacy Audit

No external packages are installed in this phase. slopcheck not run.

## Architecture Patterns

### System Architecture Diagram

```text
 store (Zustand) <--- socket events <--- server (CombatManager, EstimationManager)
    |                                            ^
    v                                            |
 useIsMobile (sync at start)                     | attack_boss, player_projectile,
    |-- false --> today's desktop tree           | player_pos, revive_start,
    |-- true  --> phone tree (one, CSS grid)     | submit_score, battle_emote
                     |                           |
   header: name, HP, warning line                |
   sprite box -- tap --> useShots --> flight --> lands in boss rect? --> emit
   hero line  -- tap downed --> useReviveByTap --+
   panel: useVoteSubmission ---------------------+
   actions (after vote): useAbilityButtons, useSpecialAttack
   menu dialog: emote, stats, sound, settings, help, abandon
```

### Recommended Project Structure

```text
client/src/
  components/game/phone/       # PhoneBattle, PhoneBossArea, HeroLine, VotePanel,
                               # VotedLine, ActionButtons, PhoneMenu, PhoneBar,
                               # PhoneDiscussion, TicketDetails, PhoneLobbyShell, AvatarGrid
  lib/hooks/                   # useVoteSubmission, useSpecialAttack, useShots,
                               # useBossHits, useRemoteShots, useReviveByTap,
                               # useBossEffects, useDiscussion
  styles/phone.css             # --safe-* variables and grid areas, imported once
```

Do not put shared phone pieces under `endScreens/`: `noEndScreensInBattle.test.ts` bans strings such as `ScoreSubmission`, `EmoteModal`, `ComboNotification` in those files. [VERIFIED: codebase]

### Pattern 1: choose the tree once, never call hooks conditionally
Branch by rendering a different component (`return isMobile ? <PhoneBattle/> : <DesktopBattle/>`), with screen-level effects that must run in both (music, `useAbilitySync`, emote socket listener, body class) kept in the parent. A desktop window dragged across 768px then swaps components cleanly.

Three source guards constrain the parent [VERIFIED: codebase]:
- `BattleScreen.tsx` must still contain `<AbilityBar />`, `useAbilitySync();` and `battle-mode-no-scroll`.
- Only `PlayerController.tsx` may handle Tab (`tabKeyOwnership.test.ts`), so keyboard handling stays in that file.
- Only `Lobby.tsx` may import `TavernScene` (`canvasIndependence.test.ts`).

### Pattern 2: the seam for each screen

| Screen | Today | Phone seam |
|--------|-------|-----------|
| Battle | `BattleScreen.tsx`; fixed offsets; `key={phase-...}` wrapper at 308-318 and a GamePage key that includes phase (GamePage.tsx:~564) | Parent keeps effects; phase switch returns phone components. Each phase remounts, so state survives rotation within a phase only, which is all that is needed |
| Boss | `BossDisplay.tsx` holds death animation, explosion sounds, music fades (291-320), damage flash and sound (324-349), popups portalled to body at z55 (248-272), `--boss-card-bottom` (157-172) | Extract `useBossEffects` and `usePhaseLook`, then render a phone boss area that uses them. A phone view that skips this loses sound silently |
| Vote | `ScoreSubmission.tsx`: local `selectedScore` (24-25), reset effect (42-49), submit and toast (55-68) | `useVoteSubmission({ toast })`; phone passes `toast: false`. The voted line reads the value from the same mounted hook |
| Discussion | `Discussion.tsx`, unselected `useGameState()`, local pick seeded at 51-58, permission via `canRunRound` (136-160) | `useDiscussion()` with narrow selectors; keep a guarded Jira link in `Discussion.tsx` (`jiraLinkGuard.test.ts`) |
| Abilities, items | `AbilityBar.tsx`, `ItemBar.tsx` over their own stores | Extract the view model (tier, silenced, drained announcement, pending) and render round buttons. Do not render `DevClassXPGrant` |
| Warnings | `BossStatusRow.tsx` exports `usePhasedOutSeconds`, `useHasVoted`, `useSpecialWarningText` | Reuse; Silenced is `useOwnEffect('silenced')`, Slowed is `activeEffects[BOSS_EFFECT_KEY]` `attack_slow` |
| Countdown, combo | `CountdownOverlay` (fixed inset-0, no reduced-motion check), `ComboNotification` (owns timers and `dismissCombo`) | Share the timing as a hook; never mount both copies |
| Lobby | `Lobby.tsx` (1823 lines): state 141-276, keyboard 330-409, motion 431-508, sockets 510+, JSX 1009-1823 | Keep one `Lobby` with all state and effects. Turn JSX blocks into party, tickets, invite, scene panels, arranged by a desktop or phone shell. Do not write a second stateful lobby |
| Avatar | `AvatarSelection.tsx` (125 lines) | Plain separate phone branch; lift `selectedAvatar` above the branch |
| End screens | `EndScreenShell.tsx` used by TicketComplete, Victory, GameOver | Branch inside the shell (menu button, 60px bar); screens pass menu rows and where Copy sits |

### Pattern 3: PlayerController extraction order
Do one step per commit and run `npx vitest run client/src/components/game/PlayerController.test.tsx client/src/test/battleRenderScope.test.tsx` after each. The test mocks `PlayerCharacter`, `ProjectileSystem`, `MobileControls`, `useWebSocket` (no selector support), `useAudio` and `useViewport`, so new hooks must import from the same module paths and call them the same way.

1. `useSpecialCooldown` (cooldown, 839-850).
2. `useShots` (own projectiles, pointer down 600-663, landing 961-1010). Take the hit test and the shot origin as parameters. Desktop passes today's rectangle.
3. `useSpecialAttack` (727-765, including the silence rule: it blocks only the Cleric's heal). Take `findReviveTarget` as a parameter; phone passes none for Bard and Paladin, so Special attacks.
4. `useBossHits` and `useRemoteShots` (ring attack 348-370, collision 923-959, others' shots 406-444). Take the "where am I" position as a parameter.
5. Position sending (486-587) stays in the desktop controller. The phone gets its own tiny effect.

Attack (tap), emote and revive on the phone are then new small components over these hooks. The phone does not mount `PlayerController`, `MobileControls` or the keyboard handler. The tests that set `mockIsMobile = true` (PlayerController.test.tsx:893-979) move to the phone component's tests. Keep the `MobileControls` disabled-state test.

A phone with a hardware keyboard loses shortcuts in battle. That is acceptable.

### Pattern 4: phone hero position
On entering battle emit once `player_pos { x: 32 + 4 * (index in lobby.players % 10), y: 18 }`, re-emit on reconnect or index change, and ignore `players_pos`. Today's resting-position effect (489-500) sends a screen-derived position on mount, which is another reason not to mount the desktop controller.

Desktop converts percent to screen through a camera that follows its own server position (`useViewport.ts`), and `avatarScreenBox` clamps to 100px from left and top and 200px from right and bottom. The required "60 to 260px above the bottom" check therefore depends on the camera. My estimate (about 130px at 1280x720, 190px at 1080p) assumes the camera at world centre [ASSUMED]; add a geometry test.

### Pattern 5: lobby tabs and the Tavern
Radix `TabsContent` renders `hidden` when inactive; `forceMount` keeps it present with no `hidden` attribute (node_modules/@radix-ui/react-tabs/dist/index.mjs:158-175) [VERIFIED: installed package]. Render the scene panel with `forceMount` (or outside `TabsContent`) and set `visibility: hidden` yourself. Positions scale from `movementAreaRef.clientWidth` (Lobby.tsx:513-520, 840-842), so `display: none` breaks them.

`TavernScene` picks `frameloop` `'demand'` or `'always'` (TavernScene.tsx:149). A hidden canvas keeps rendering [ASSUMED], so pass an `active` prop and use `'never'` while hidden. Put the `inert` or `visibility` state on the wrapper so hidden avatars are not focusable.

Keep the open tab in state above the phone/desktop choice.

### Anti-Patterns to Avoid
- Reusing `.battle-sidebar`, `.battle-screen`, `.player-hud` classes in the phone tree: `mobile.css` styles them with `!important`, and `.battle-screen` is `100vh` (retro.css:569-575).
- Rendering both trees and hiding one with CSS: duplicate socket listeners, sounds, combo timers and test ids.
- A second `SettingsPopover`. Its open state is global (`useQuality`), and it positions against its own trigger. The menu row closes the menu, then sets it open; the single mounted trigger must be anchored somewhere visible (not `display: none`), since sideways at 640px and up it is a positioned popover.
- Unselected `useGameState()` in new components (`battleRenderScope.test.tsx`).

## Don't Hand-Roll

| Problem | Don't build | Use | Why |
|---------|-------------|-----|-----|
| Menu, ticket details, +N list | Custom sheet | `ui/dialog` | Focus trap, return focus, sheet below 640px |
| Tabs, avatar radiogroup | Custom ARIA | `ui/tabs`; native radio inputs styled as cells | Arrow keys come free |
| Phone detection | New media query | `useIsMobile` with a lazy initial value | D-13 |
| Countdown rules | New timer logic | The math in `TimerDisplay.tsx` as a hook | Same source as desktop |
| Projectile flight | New animation | `ProjectileSystem` | Has the quality budget and completion callback |
| Gesture handling | Gesture library | One `onPointerDown` on a button with `touch-action: manipulation` | Enough for single taps |

## Runtime State Inventory

Not a rename or migration phase. Omitted.

## Common Pitfalls

### Pitfall 1: taps miss the boss
`handleProjectileComplete` emits `attack_boss` only if the target is inside x 0.3-0.7, y 0.2-0.8 of the viewport (PlayerController.tsx:988-996). Damage is sent when the shot lands, not when fired. The sideways boss centre is near x 0.25 to 0.35, and the upright header pushes the sprite box partly above y 0.2 on short screens. **Phone hit test = the sprite box rectangle.** Cover with a unit test using a sideways rect. [VERIFIED: codebase]

Also: `BossDisplay`'s image has its own `onClick` that calls `onAttack` at once (354-372). The phone sprite box must have exactly one attack path. Which layer receives taps on desktop today depends on stacking that I did not verify in a browser.

### Pitfall 2: first render says "desktop"
`useIsMobile` starts `undefined` and returns `false` until an effect runs (use-is-mobile.tsx:17-26). With two trees, a phone would mount the desktop controller first and send a desktop position. Use `useState(() => window.matchMedia(MOBILE_QUERY).matches)`. The hook is also used by `ui/sidebar`, `BossDisplay`, `Lobby`, `PlayerController`; the change is safe for them.

### Pitfall 3: stale downed state in the next fight (pre-existing)
`CombatManager` builds fresh combat states per ticket but the lobby projection is only synced on damage, heal, revive and down (gameState.ts:131-147, 708-717). `start_battle` resets `hp` and `isDowned` but not `reviveEndsAt` (gameState.ts:302-311); `proceed_next_level` resets nothing and sends that lobby in `session:game_reset` (websocket.handlers.ts:588-620). A hero left downed on ticket 1 should therefore arrive on ticket 2 as downed with an expired timer, which the UI-SPEC renders as "Out". **Write a failing server test first, then reset the projection in the round-begin path** (`onRoundBegin` or `beginRound`). Read in code, not reproduced.

`revivedBy` is different: only the client writes it (eventHandlers.ts:559-580) and both new-fight messages replace the lobby (`setLobby` replaces, useGameState.tsx:264), so it does not carry over today. It is lost on reload, though: a revived player can show `Revive` again if downed, the server refuses, and the 3s `Down` fallback repeats. Recommended small fix: set `revivedBy` on the server projection at `combat:player_revived` and clear it in the same round reset.

### Pitfall 4: revive refusals and channel state
Server has no distance check (`CombatManager.startRevival` 1693-1760). Refusal for an already revived or channelled target returns `false`, sent as `Cannot start revival` (websocket.handlers.ts:438-441). `REVIVAL_NOT_ALLOWED` from a non-healer says "Only healer classes can do that." The error carries no target id, so remember the last tapped hero to build the copy, and suppress the generic toast on phones (GamePage.tsx:318-324). The channel `percent` comes only from events, so a reload mid-channel shows `Revive`/`Down` until the next progress event [ASSUMED].

### Pitfall 5: timer skew and browser bars
The client has the deadline: `currentTimer = { startedAt, durationMs }` in lobby snapshots and `estimation:timer_updated`, only when the timer is enabled (EstimationManager.ts:659-680). `TimerDisplay` compares it with `Date.now()` with no skew correction. Keep that (desktop does the same); clamp remaining to the duration. A phone clock that is wrong shifts the 30s countdown by the same amount.

`useViewport` reads `window.innerWidth/innerHeight`, not `visualViewport`. Phone layout must use `100dvh` and measured element rects, never `useViewport` numbers.

### Pitfall 6: iOS Safari [mostly ASSUMED]
- Inputs under 16px zoom the page on focus, and the page may stay zoomed. Give lobby inputs (ticket, rename, emote) 16px on phones. This meets the type table only as an exception, so note it.
- The keyboard does not shrink `dvh`; a fixed or grid bar can sit behind it. Let the tab content scroll the focused input into view; test on the device.
- `env(safe-area-inset-*)` needs `viewport-fit=cover` (present).
- `100vh` is taller than the visible area; use `100dvh`.
- Long press on the sprite or a hero can raise the callout and text selection: add `-webkit-touch-callout: none; user-select: none`.
- `touch-action: manipulation` already covers `button`, `a`, `input`, `[role=button]` (mobile.css), so make tap areas real buttons.
- Audio needs a user gesture; existing behaviour, unchanged.
- Playwright here has no WebKit project, so nothing automated covers Safari.

### Pitfall 7: frame cost
Projectiles already move by ref in one rAF loop. Do not put countdown ticks, HP or positions in state high in the phone tree. Measure the sprite box with `ResizeObserver` and store it in a ref. Animate with transform and opacity only.

### Pitfall 8: dialogs, toasts and coachmarks
- `TutorialOverlay` skips a missing target after about 350ms; keep every `data-hint-target` in the UI-SPEC table, including targets that only exist after voting (`ability-bar`, `item-bar`).
- Rotating across 640px changes a dialog between sheet and centred; it stays mounted if its owner stays mounted. Across the phone/desktop boundary it does not.
- The emote modal opens through a window `openEmoteModal` event (BattleScreen.tsx:185-196); the menu row can dispatch it. Submit computes screen pixels from the player position (243-285); receivers place bubbles by their own avatar positions and ignore the sent x,y (437-449), so a phone can send any in-range value.
- `sonner.tsx` spreads props, so `position` can be set for phones.
- `ConnectionIndicator` is `fixed`; use `useQuietConnectedPill` and `usePillBar`.

### Pitfall 9: a new fight and a new phase remount BattleScreen
Anything that must survive a phase change cannot live in BattleScreen. The menu and Ticket details are meant to close on a phase change, so they can.

## Code Examples

```typescript
// use-is-mobile.tsx: correct on the first render
const [isMobile, setIsMobile] = React.useState<boolean>(() => window.matchMedia(MOBILE_QUERY).matches)
```

```typescript
// Phone hit test: the sprite box, not the middle of the viewport
const r = spriteBoxRef.current?.getBoundingClientRect();
const hit = !!r && p.targetX >= r.left && p.targetX <= r.right && p.targetY >= r.top && p.targetY <= r.bottom;
if (hit) emit('attack_boss', { damage });
```

```css
/* phone.css: defined once; tests override the variables */
:root {
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --safe-left: env(safe-area-inset-left, 0px);
  --safe-right: env(safe-area-inset-right, 0px);
}
.phone-battle {
  display: grid; height: 100dvh; overflow: hidden;
  padding: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);
  grid-template: "head" auto "boss" minmax(96px, 1fr) "line" auto "panel" auto "bar" 48px / minmax(0, 1fr);
}
@media (orientation: landscape) {
  .phone-battle {
    grid-template: "head panel" auto "boss panel" minmax(96px, 1fr) "line panel" auto "bar bar" 48px
      / minmax(0, 1fr) minmax(0, 1fr);
  }
}
```

Grid children need `min-height: 0` or the sprite image will push the panel off screen.

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|-------|---------|---------------|
| A1 | Desktop sees the fixed phone spot about 130-190px above the bottom | Pattern 4 | Constants need tuning; geometry test catches it |
| A2 | A hidden R3F canvas keeps rendering | Pattern 5 | Unneeded `active` prop |
| A3 | iOS input zoom, keyboard and long-press behaviour | Pitfall 6 | Found on the real-phone pass |
| A4 | Revival channel progress is not restored on reload | Pitfall 4 | Minor |

## Open Questions (RESOLVED)

None needs the user before planning. Two to settle during execution:
1. Does the stale downed state reproduce (Pitfall 3)? The failing test answers it. **RESOLVED:** settled by the failing server test in plan 66-03.
2. "Desktop screenshots are unchanged" has no baselines for lobby, battle or results. Recommendation: before any source change, capture 1280x720 screenshots and element boxes locally (folder outside the repo), and compare after each screen. Do not add CI baselines. **RESOLVED:** captured in plan 66-01 with `desktop-check.mjs`, compared after every wave.

## Environment Availability

No new external dependency. Existing Node, Vitest and Playwright (chromium, firefox) are used. Committed visual baselines are generated in the Linux Playwright container (`mcr.microsoft.com/playwright:v1.65.2-noble`); Docker was not probed because no baseline change is expected.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Unit | Vitest 5, happy-dom; setup `client/src/test/setup.ts` |
| Browser | Playwright 1.65.2; `playwright.config.ts` (chromium, firefox; reduced motion; CI workers 1, retries 2) |
| Quick run | `npx vitest run <files>` |
| Full | `npm test && npm run check && npm run lint && npm run lint:names` |
| Phone check | `npx playwright test e2e/phone-layout.spec.ts --project=chromium` |

happy-dom does no layout, so every size and overlap claim needs Playwright.

### Phase Requirements to Test Map
| Req | Behaviour | Type | Command or file | Exists? |
|-----|-----------|------|-----------------|---------|
| MOBL-01 | No overlap, on screen, tappable, 44px | e2e | `e2e/phone-layout.spec.ts` | Wave 0 |
| MOBL-01 | Hero line slot algorithm (1, 4, 8, 32; 3 down) | unit (pure function) | `phone/heroLineSlots.test.ts` | Wave 0 |
| MOBL-02 | Sprite box at least 96px; tap in box damages, both orientations | e2e + unit on hit test | spec above; `useShots.test.ts` | Wave 0 |
| MOBL-02 | Rotation keeps the picked vote and lobby tab | e2e (same session resize) | spec above | Wave 0 |
| MOBL-03 | One warning, fixed height, priority order | unit | `phone/WarningLine.test.tsx` | Wave 0 |
| MOBL-03 | A warning moves nothing | e2e (forced boss) | wide runner | Wave 0 |
| MOBL-04 | No "Hit Tab", "E", "Q", "Click", rotate text | unit on phone render + e2e text scan | both | Wave 0 |
| MOBL-05 | Each state at each size | e2e | CI spec (core) + wide runner | Wave 0 |
| MOBL-05 | Comfort and acceptance | manual | UI-SPEC "Needs a real phone", plus FIX-09 | - |
| Fix | Projection reset between tickets | server unit | `server/gameState.test.ts` or domain test | Wave 0 |

### The overlap check
Write `e2e/helpers/layout-checks.ts`, one `page.evaluate` per state that returns violations (one round trip is much faster than a locator per element):
- collect `[data-testid]` rects from the UI-SPEC list;
- pairwise intersection with 0.5px tolerance, skipping parent/child pairs;
- inside `innerWidth/innerHeight` minus the safe variables;
- `elementFromPoint(centre)` is the control or inside it;
- visible `button, a, input, [role=tab]` at least 44x44 (hero places are the one edge-to-edge exception);
- `scrollHeight <= clientHeight`, `scrollWidth <= clientWidth`;
- computed `font-size >= 12` on elements with their own text;
- sprite box height at least 96; votes list at least 88; hero line children within the band.

`e2e/new-bosses.spec.ts:200-225` has `overlap`, `expectInViewport` and covered-by helpers to borrow.

**Touch matters.** 844x390 counts as a phone only with a coarse pointer, so use `browser.newContext({ hasTouch: true, isMobile: true, viewport })`; `setViewportSize` on Desktop Chrome would test the desktop layout. `isMobile` is Chromium-only in practice. Stand in for a notch with `page.addStyleTag` setting the four `--safe-*` variables.

**CI budget.** One file, `test.skip(browserName !== 'chromium')`, one session, resizing through 375x667, 667x375, 390x844, 844x390 (and 375x548, 667x325 for voting, voted, discussion). Aim for under 3 minutes. Recent runs took 35 to 42 minutes against a 45-minute limit (test step about 30), and two were cancelled near 52 minutes.

**Wide set (all states, all bosses), local only.** Extend the `scripts/e2e/forced-boss.mjs` pattern with a spec argument and a full boss list. It lists only heisenbug, meeting-lich, bug-hydra (line 27); there are seven: bug-hydra, sprint-demon, deadline-dragon, tech-debt-golem, scope-creep-beast, heisenbug, meeting-lich (shared/bossTypes.ts:16-24). Bosses without specials only need the layout pass at the four sizes. Use `addBots` from `e2e/helpers/simple-table.ts` for 8 and 32 players and downed teammates; forcing a downed state may need injected events (see `injectable` in simple-throw.spec.ts).

### Tests that will change

| File | Why |
|------|-----|
| `RotateDeviceOverlay.test.tsx` | delete with the component |
| `BossIntroCard.test.tsx:272-296`, `SimpleScreen.test.tsx:245`, `battleRenderScope.test.tsx:~101` | refer to the overlay |
| `PlayerController.test.tsx:893-979` | phone cases move |
| `BossDisplay.test.tsx` phone cases | if phones stop using it |
| `e2e/overlays.spec.ts:43-80, 110-124` | lobby settings, audio settings, Help and Abandon move into menus at phone sizes; the settings dialog is opened, then resized to phone, which swaps trees |
| `e2e/simple-table.spec.ts`, `simple-throw.spec.ts` (phone layouts) and `helpers/simple-table.ts` | `startSimpleTable` uses the team button, mode radio, ticket input and Add in one page; with tabs it must open Tickets first |
| `e2e/new-bosses.spec.ts` (local only) | rotate prompt helpers, strip assertions, `.battle-sidebar` selectors, `openLobby` |
| `helpers/solo-battle.ts`, any phone caller | "Submit Score: 5" becomes `Submit: 5` on phones |

Likely unaffected: `battle.spec.ts`, `endScreens.spec.ts` (844x390 without touch is desktop), a11y specs (desktop), visual baselines (home and play pages only; reveal is skipped and voting is fixme).

Add a helper `openLobbyTab(page, name)` that clicks the tab only when it exists, and use it in all lobby helpers.

`lobbyPermissions.static.test.ts` requires `Lobby.tsx` to keep `<PlayerActionsMenu` (within the `key={team}` block), `<RoleBadge`, the co-host sentence and `useCanPerform('run_round')`; keep those in the file when splitting.

### Sampling Rate
- Per task commit: `npx vitest run` on touched tests, `npm run check`.
- Per wave: full command above plus the phone check.
- Phase gate: full Vitest, E2E green in CI, wide run locally, then the real-phone walkthrough.

### Wave 0 Gaps
- [ ] Desktop 1280x720 reference capture (before any change)
- [ ] `e2e/helpers/layout-checks.ts`, `e2e/phone-layout.spec.ts`
- [ ] Failing test for the stale projection
- [ ] `openLobbyTab` helper

## Suggested plan order

1. Wave 0: desktop capture, `useIsMobile` lazy start, server projection fix, check helpers.
2. Hook extractions (PlayerController, then vote, boss effects, discussion). No visible change.
3. Phone battle: grid, header, warning line, vote panel, sprite box, hit test.
4. Hero line, position, revive, downed.
5. After-vote actions, menu, bottom bar, toasts, connection badge; delete the rotate prompt.
6. Reveal (keeps the boss; Limit Break in the box) and discussion.
7. Lobby; 8. Avatar and end screens; 9. Simple overlap fixes, CI spec, wide run, walkthrough.

Lobby, avatar and end screens do not share files with the battle work and can run in parallel.

## Security Domain

| ASVS category | Applies | Control |
|---------------|---------|---------|
| V2 Authentication, V3 Session | no | unchanged |
| V4 Access control | yes | Menu and bar rows gated by existing `canPerform` checks; the server already enforces them |
| V5 Input validation | yes | No new events; `player_pos` is clamped server-side (gameState.ts:540-550); render names and titles as React text |
| V6 Cryptography | no | - |

| Threat | STRIDE | Mitigation |
|--------|--------|------------|
| Host actions shown to the wrong player in the new menu | Elevation | Reuse the permission hooks; server checks remain |
| Client-chosen position or hit | Tampering | Already trusted today (no server distance or position check on attack or revive); this phase adds no exposure |
| Tap spam on attack | DoS | Same as today: `attack_boss`, `player_pos`, `revive_start` have no configured limit (socketRateLimiter.ts allows unlisted events); projectile relay is capped |

The Jira link must keep its existing URL guard in Ticket details (`jiraLinkGuard.test.ts` pattern).

## Sources

- Primary (HIGH): the repository files cited inline; installed `@radix-ui/react-tabs`; `gh run list` and `gh run view` for E2E durations.
- Secondary: `66-CONTEXT.md`, `66-UI-SPEC.md`, REQUIREMENTS.md, ROADMAP.md (673-690).
- Tertiary (LOW): iOS Safari behaviour from training knowledge. No web search was run.

## Metadata

**Confidence:** stack HIGH (nothing new); architecture HIGH on current wiring, MEDIUM on the proposed split; pitfalls HIGH for 1 and 2, MEDIUM for 3 (not reproduced), LOW for iOS.
**Valid until:** the files cited change; line numbers are from branch `docs/66-mobile-screens` on 2026-12-27.
