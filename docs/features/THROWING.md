# Throwing

Players at the round table can throw a tomato, pie, snowball or mug at each other while they wait. It is only for fun:
it gives no XP, does no damage and never touches a vote.

Throwing exists only in **Simple mode**, where the team estimates at a round table with no boss. The host picks Simple
or Battle in the lobby.

- [For players](#for-players)
- [For hosts](#for-hosts)
- [How it works](#how-it-works)
- [Changing things](#changing-things)
- [Testing](#testing)
- [Known limits](#known-limits)

## For players

1. Vote. Spectators can skip this step.
2. Tap or click a teammate's seat. Their name opens with four items under it.
3. Pick an item. The menu closes, the item flies over and leaves a splat on their avatar for about 4 seconds.

A hit makes one soft splat sound, which follows the volume and mute settings. A splat never covers a card, a name or a
vote.

### When you can throw

Throwing is open while people vote, closes for the reveal countdown and the card flip, and opens again in discussion.
When you can't throw, the items are greyed out and say why:

| Message | Meaning |
|---------|---------|
| Throwing is off | The host turned it off |
| Cards flipping | The cards are being revealed |
| Vote to throw | You haven't voted yet |
| Away | That player is offline |
| Still voting | That player hasn't voted yet |
| One moment… | You threw less than 2 seconds ago |

You can't throw at yourself or at spectators.

### Class moves

After you vote on 3 tickets in a session, your class sometimes blocks a throw by itself. Players at Expert or Master in
their class can do it from the start. The chance is 25%, or 30% at Expert and 35% at Master. A blocked throw leaves no
splat and doesn't count as a hit.

Every class has its own move. Four pairs have a special one: monk and mug, bard and pie, sorcerer and snowball, ranger
and tomato.

### Opting out

Open **Settings** at the table and turn off **Let others throw things at me**. Throws at you then look like a miss to
the thrower, and nobody else sees anything. The game never says who opted out. You can still throw. The choice is
remembered in that browser.

### Less motion

Players who use Reduced animations, or whose device asks for reduced motion, see splats appear without the flight or the
wobble. Low quality uses Reduced animations unless you change it, and Auto quality picks Low on most Android phones. To
see items fly there, set **Animations** to **Full** in Settings.

### Tomato Magnet

When the last ticket is finished, the summary names the player who was hit most in that session. Tied players share the
title. The card stays away if nobody was hit. Ending the session early skips the summary.

## For hosts

Throwing is on by default. The host and co-hosts can turn it off for everyone:

- **Before the game:** in Lobby Settings, untick **Let players throw things**.
- **During the game:** tap the tomato button marked **On** or **Off** in the host bar.

The choice is remembered for the next lobby made in that browser.

## How it works

The server decides every throw. A client sends only who and what, and draws what the server answers.

```
ThrowPicker ── throw_item ──▶ websocket.ts ──▶ websocket.throwHandlers.ts ──▶ ThrowManager.attempt()
                                                                                │
     hit or blocked: simple:item_thrown, to the whole lobby ◀───────────────────┤
     miss: simple:throw_missed, to the thrower only ◀───────────────────────────┤
     not allowed: no answer ◀───────────────────────────────────────────────────┘
```

### Events

Defined in `shared/gameEvents.ts` and checked by `shared/socket-schemas.ts`.

| Event | Direction | Data |
|-------|-----------|------|
| `throw_item` | client → server | `targetId`, `throwableId` |
| `set_throw_preference` | client → server | `allowThrows` |
| `simple:item_thrown` | server → lobby | `throwId`, `fromId`, `targetId`, `throwableId`, `outcome` (`hit` or `blocked`), `blockerClass` when blocked |
| `simple:throw_missed` | server → thrower | `targetId`, `throwableId` |

`simple:item_thrown` has no sequence number on purpose, so an old throw never replays after a reconnect. The Tomato
Magnet title travels with `stats:session_summary` as `throwTitle`. The host switch is `throwingEnabled` in the lobby's
estimation settings; a missing value means on.

### Limits

The numbers are in `THROW_RULES` in `shared/throwableTypes.ts`, except the last one, which is in
`server/throwThrottle.ts`.

| Limit | Value | Past it |
|-------|-------|---------|
| Wait between a player's throws | 2 s shown, 1.8 s enforced | Dropped |
| Hits on one player, from everyone | 5 in 10 s | Looks like a miss |
| Throws in one lobby | bursts of 16, then 8 a second | Dropped |
| Closed after a reveal | 1.5 s | Dropped |
| `throw_item` per connection | bursts of 3, then 2 a second | Dropped |

### Privacy

These rules keep an opt-out secret. Keep them when you change this code:

- An opted-out player and a player at the hit limit go through the same branch and give the same answer.
- `simple:throw_missed` carries no reason and goes only to the thrower.
- Opt-outs live only in `ThrowManager`: never on the lobby or a player, never in a log or metric.
- The greyed-out messages have no case for either one.

Someone who throws at the same player many times could still guess. That was accepted.

### What is kept

Nothing about throwing is saved in the database. The server keeps hits, opt-outs and the tickets each player has
voted on in memory until the lobby closes; a new game clears all but the opt-outs. The browser stores the opt-out and whether the one-time hint was
dismissed under `scrum-monsters-throw-prefs`.

### Quality

`QUALITY_BUDGETS` in `client/src/lib/settings/qualitySettings.ts` caps what is drawn at once:

| Quality | Items in the air | Splats on the table | Splats on one avatar |
|---------|------------------|---------------------|----------------------|
| Low | 2 | 4 | 1 |
| Medium | 8 | 12 | 2 |
| High | 12 | 12 | 2 |

Past the first cap, an item skips its flight. Past the others, the oldest splat goes.

### Where the code is

| File | What it does |
|------|--------------|
| `shared/throwableTypes.ts` | Items, names and rules |
| `server/domains/ThrowManager.ts` | Decides throws, holds limits and opt-outs, counts hits |
| `server/websocket.throwHandlers.ts`, `server/throwThrottle.ts` | Socket handlers and flood caps |
| `client/src/components/game/simple/ThrowSwitch.tsx` | The host's switch |
| `client/src/components/game/simple/ThrowTitleCard.tsx` | The Tomato Magnet card |
| `client/src/lib/settings/throwPrefs.ts` | The opt-out and the hint |

The rest is in `client/src/components/game/simple/table/`:

| File | What it does |
|------|--------------|
| `ThrowPicker.tsx`, `throwEligibility.ts` | The four buttons, and why they are greyed out |
| `throwStore.ts` | What is on screen now, with every timer |
| `ThrowLayer.tsx`, `throwMotion.ts` | Draws flights, splats and marks |
| `ClassMoveFx.tsx`, `classMoves.ts` | Draws class moves, and which class does what |
| `throwArt.ts` | All pixel art, as text grids |

Timers live in the store rather than in animation callbacks, so a splat goes on time even when the page isn't painting.
Only `ThrowLayer` and its children read the list of throws, so a throw never redraws a seat.

### Accessibility

The items are buttons of 44 by 44 pixels, reached with Tab and the left and right arrow keys. Greyed-out items stay
focusable and are described by their reason. The thrower's own result is read aloud ("Your tomato hit Sam."); other
people's throws are not.

## Changing things

- **Tune a limit or chance:** change `THROW_RULES`. Client and server both read it.
- **Add an item:** add it to `THROWABLE_IDS` and `THROWABLE_NAMES`, then draw it in `throwArt.ts`. The type check fails
  until its art exists. Check that the menu still fits a 320-pixel-wide screen.
- **Add a class:** give it a move in `CLASS_MOVES`. The type check fails until it has one.

## Testing

```bash
# Unit tests
npx vitest run client/src/components/game/simple server/domains/ThrowManager.test.ts

# In real browsers (once per computer: npm run test:browsers)
npx playwright test e2e/simple-throw.spec.ts --project=chromium --project=firefox
```

Playwright runs with reduced motion and Auto quality, which can drop to Low on a busy computer. A browser test that
looks for flights, or counts splats, must call `withMotion(page)` before the page loads, which sets High quality.

To measure speed on a slowed-down page, see
[scripts/perf/README.md](../../scripts/perf/README.md#throttled-throwing-harness).

## Known limits

- **Speed.** The goal was to keep the slowest 5% of the frame rate within 10% of a quiet table on a computer slowed 4
  times. One of four set-ups met it. The result was accepted. Slowest-5% frames per second, quiet and then with
  everyone throwing:

  | Players | High | Low, with Full animations |
  |---------|------|---------------------------|
  | 12 | 59 → 51 | 60 → 55 |
  | 32 | 58 → 24 | 59 → 38 |

- **Real phones.** Flights, and the table held sideways, have not been checked on a real phone.
- **Very large tables.** If 32 players all throw without pause, the lobby limit drops about half the throws silently.

Smaller open items are in
[deferred-items.md](../../.planning/phases/58-throwing/deferred-items.md). The decisions behind the design are in
[58-CONTEXT.md](../../.planning/phases/58-throwing/58-CONTEXT.md), and the review with the project owner is in
[58-WALKTHROUGH.md](../../.planning/phases/58-throwing/58-WALKTHROUGH.md).
