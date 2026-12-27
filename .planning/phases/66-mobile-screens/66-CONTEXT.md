# Phase 66: Mobile Screens - Context

**Gathered:** 2026-12-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Make a whole game comfortable to play on a phone, upright and sideways: avatar selection, lobby, battle, voting, reveal, discussion, ticket results and the end screens. Layout and touch controls only: no new game mechanics, bosses or scoring. Tablets and desktops keep today's screens.

</domain>

<decisions>
## Implementation Decisions

### Battle layout and voting
- **D-01:** **Upright, before voting:** the boss with its name and HP bar takes the top third. The ticket, every vote button and Submit sit below it, with no scrolling at 375x667.
- **D-02:** **Sideways, before voting:** a clean split. The boss is centered in the left half with its name and HP bar; the ticket, every vote button and Submit fit on the right with no scrolling at 667x375.
- **D-03:** **After voting:** the panel shrinks to one slim line, such as "You voted 5, waiting for 2", and the fight gets the rest. Tapping the line opens ticket and team details.
- **D-04:** **Remove the "Rotate Your Device" prompt.** Both ways up work, so nothing asks players to turn the phone.
- **D-05:** **Discussion takes the voting panel's place** when votes disagree: the slim line grows back to full size under the boss (or on the right, sideways), with everyone's votes and the buttons to change yours or agree. It never covers the boss.

### Hero and touch controls (battle)
- **D-06:** **Heroes stand in a line below the boss**, JRPG style, and attack from there. No walking and no movement pad in battle on a phone. A hero never stands on the ticket or vote buttons.
- **D-07:** **Tap the boss's area to attack**, before and after voting. No Shoot button.
  - **Spectators (settled 2026-12-27):** a spectator's tap on the boss's area heals the boss, as clicking the boss does today. Hitting a player (Ctrl on a computer) is not offered on phones.
- **D-08:** **Abilities, items and the special attack appear as a row of round buttons under the boss once you have voted.** Before that, only the boss and vote buttons show.
  - **Sideways (settled 2026-12-27 from drawings):** the buttons and the voted line sit in a slim column on the right instead of a row, so the boss area stays as tall as before the vote and gets wider.
- **D-09:** **Revive by tapping the fallen teammate**, who shows a Revive label to players able to revive. On phones that is the bard and paladin, as in today's game. (The server would also accept a cleric, but the game never offers it, and that stays the same.)

### Menu and bottom bar (battle)
- **D-10:** **One menu button in the top corner** holds Settings, mute, Emote, Team Stats, help, Abandon Quest and the voting timer. None of them stays outside. Emote must be a real button there: today it is only an "E" key hint, so phones cannot emote in battle.
- **D-11:** **Timer exception:** for the last 30 seconds a small countdown appears by the ticket name, only for players who have not voted yet.
- **D-12:** **The bottom bar is one slim line:** portrait, health bar and tickets done (0/2). Tapping it shows name, class and level.
- **D-13:** **Phones only**, using the same detection as today (`useIsMobile`).

### Boss warnings and intro
- **D-14:** **Each warning ("Phased out", "Silenced" and the rest) shows once, in one reserved line directly under the HP bar.** Nothing moves when a warning appears.
- **D-15:** **The boss intro card keeps covering the whole screen, as today.** It closes by itself after a few seconds, or on a tap.

### Reveal
- **D-16:** **The Limit Break countdown (10 seconds) and multiplier play over the boss area only**, so results and discussion stay readable and usable.

### Lobby and avatar selection
- **D-17:** **Lobby tabs with a fixed bottom bar.** Ready Up (or Begin Battle for the host) and chat sit in the bar and never cover anything.
- **D-18:** **Four tabs: Party, Tickets, Invite and Tavern.** The Tavern tab shows the scene full size with its walking and jump controls. Nothing floats over the forms on the other tabs.
- **D-19:** **Avatar selection is a grid of small class portraits.** The chosen class's picture and description sit above, and Confirm stays in a bar at the bottom.

### Results and end screens
- **D-20:** **One main button (Next Ticket) in a slim fixed bar.** Copy Results sits with the results, and Abandon Quest goes in the menu.

### Main buttons
- **D-22:** **On phones, main buttons (Submit, Ready Up, Next Ticket and so on) get a gold border instead of red.** Red is kept for ending the game, such as Abandon Quest. Desktop buttons do not change.

### Simple mode
- **D-21:** **Run the same phone checks on the Simple round table and fix overlaps**, but keep its Phase 57 design.

### Claude's Discretion
- Exact sizes, spacing, icons and animations, within 44px touch targets, safe areas and reduced motion.
- How a phone player's hero appears to desktop players. Positions are shared, so the line must not put a hero somewhere odd on a desktop screen.
- How the hero line looks with many players (lobbies allow up to 32).
- Where the connection badge ("Online") goes; it overlaps controls today.
- How spectators see each screen. They cannot vote, so they start from the after-voting layout.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope
- `.planning/ROADMAP.md` (Phase 66) — goal, success criteria and known problems
- `.planning/REQUIREMENTS.md` — FIX-09, the D-pad in landscape, pending in Phase 62. D-06 removes the battle D-pad, so it now applies only to the Tavern tab
- `CLAUDE.md` — architecture, avatar selection flow, naming rule

### Earlier decisions
- `.planning/phases/59-new-bosses/59-UI-SPEC.md` — boss status strip, intro card and phone size rules
- `.planning/phases/59-new-bosses/59-WALKTHROUGH.md` — Stop 8, where this phase was requested
- `.planning/phases/57-simple-mode-round-table/57-CONTEXT.md` — phone layout and card deck decisions for Simple mode

</canonical_refs>

<code_context>
## Existing Code Insights

### What the screens do today (checked 2026-12-27 at 375x667 and 667x375 with touch on)
- Upright, the voting panel covers the boss completely until you vote.
- Sideways, the vote buttons are below the visible area, and the panel cuts the boss and its HP bar in half.
- The battle movement pad and the Shoot, Jump and Special buttons were not visible in either direction; the bottom bar and voting panel cover that area.
- Limit Break text is cut off at the edges upright and covers the results.

### Reusable Assets
- `client/src/hooks/use-is-mobile.tsx`: phone check (under 768px wide, or touch and at most 600px high)
- `client/src/hooks/useOrientation.ts`: upright or sideways
- `client/src/styles/mobile.css`: safe areas, `100dvh` and the current battle panel rules, many of them `!important`
- `client/src/components/game/MobileControls.tsx`: movement pad, still needed for the Tavern tab
- `client/src/components/game/BossStatusStrip.tsx`: phone copy of the boss warnings, and the source of the double warning
- `client/src/components/game/TimerDisplay.tsx`: already has an `inline` form and a "last 30 seconds" state
- `client/src/components/game/endScreens/EndScreenShell.tsx`: shared frame for the results and end screens

### Established Patterns
- Phases 21-25: 44px touch targets, safe-area insets and pointer events
- Narrow store selectors in battle parts. `client/src/test/battleRenderScope.test.tsx` guards against extra re-renders

### Integration Points
- `client/src/components/game/BattleScreen.tsx`: places every floating battle button with fixed offsets
- `client/src/components/game/PlayerController.tsx`: tap to shoot, revive (150px reach) and boss hits (300px reach). With heroes in a line, revive must not depend on distance on a phone. Boss shots already reach nearly everywhere on a 375px screen, so losing movement barely changes the difficulty
- `client/src/components/game/RotateDeviceOverlay.tsx`: removed by D-04. `BossIntroCard` and several browser tests refer to it
- `client/src/components/game/Lobby.tsx` (1823 lines) and `AvatarSelection.tsx`
- `client/src/components/game/CountdownOverlay.tsx` and `ComboNotification.tsx`: full-screen reveal effects

### Testing
- `e2e/new-bosses.spec.ts` has overlap-measuring helpers at 375x667, 667x375 and 844x390. It runs only through `scripts/e2e/forced-boss.mjs`, not in CI
- The browser test job has a 45-minute limit and has hit it twice, so keep new CI browser tests few

</code_context>

<specifics>
## Specific Ideas

Layouts the user picked:

```text
Upright, voting            Sideways, voting
+----------------------+   +------------------+-------------------+
| Heisenbug        [=] |   | Heisenbug        | Add login page [=]|
| ######## 4626 HP     |   | ####### 4626 HP  | [1] [2] [3] [5]   |
|       (  boss  )     |   |                  | [8] [13][21][34]  |
+----------------------+   |    (  boss  )    | [55][?]           |
| Add login page       |   |                  | [  SUBMIT: 5  ]   |
| [1] [2] [3] [5]      |   +------------------+-------------------+
| [8] [13][21][34]     |   | Host HP ####                    0/2  |
| [55][?]              |   +--------------------------------------+
| [   SUBMIT: 5    ]   |
+----------------------+
| Host  HP ####   0/2  |
+----------------------+

Lobby (a Tavern tab is added to these three)
+----------------------+
| Phone check      [=] |
| [Party][Tickets][Inv]|
+----------------------+
| Developers       2   |
|  Host *   Mira       |
| QA Engineers     1   |
|  Jonas               |
+----------------------+
| [chat] [ READY UP ]  |
+----------------------+
```

The user reviews finished screens as a walkthrough with screenshots, one screen per stop, and accepts this phase on a real phone.

</specifics>

<deferred>
## Deferred Ideas

- The same compact layout for tablets. The user chose phones only for this phase.

</deferred>

---

*Phase: 66-Mobile Screens*
*Context gathered: 2026-12-27*
