# Creating a New Boss

How to take a boss from an idea to production. A boss is a work problem in monster form, so start with the problem.

Most of a boss is data. A definition file and a few map entries give you damage attacks, silences, drains, a phase-out cycle, an intro card, warnings, victory lines and simulator coverage. You only write mechanic code for something the game has never done before.

## 1. Write the concept

Settle these before writing code:

| Question | Example (Meeting Lich) |
|---|---|
| Which work problem is it? | The meeting that never ends |
| What does it look like? | A crowned skeleton in a torn suit and a headset |
| Where does it live? | A boardroom in a crypt |
| How does it fight differently from the others? | It silences players and drains their damage |

If you can't answer the last one in one sentence, the boss isn't ready.

Bosses attack while the team is discussing and voting. A mechanic must never block voting or chat, and players need to understand it within a few seconds.

## 2. Add the boss's identity

Add the new id to `BossType` in `shared/bossTypes.ts`, then run `npm run check`. These maps are typed by `BossType`, so **the build fails until each one has an entry**:

| Map | File | What it holds |
|---|---|---|
| `BOSS_SPRITES` | `shared/bossTypes.ts` | Image file name, also sent to the client |
| `BOSS_NAMES` | `shared/bossCopy.ts` | Name shown to players |
| `BOSS_INTRO_TEXT` | `shared/bossCopy.ts` | Intro card text, or `null` for no card |
| `BOSS_VICTORY_LINES` | `shared/bossCopy.ts` | Two or three lines for the victory screen |
| `BOSS_ASSETS` | `client/src/lib/bossAssets.ts` | Paths of the boss image and the lair. Add `headAtTop: true` if the face is at the top of the picture, so the card doesn't cover it |
| `BOSS_BEHAVIORS` | `server/domains/boss-ai/boss-definitions/index.ts` | The definition from step 3 |

The battle screen, end screens and developer tools all read these maps, so there is nothing else to register on the client.

## 3. Define the boss

Create `server/domains/boss-ai/boss-definitions/<boss>.ts` and export a `BossBehavior`. Good templates:

- `scopeCreepBeast.ts`: damage only
- `heisenbug.ts`: phases out
- `meetingLich.ts`: silences and drains

Register it **last** in `BOSS_BEHAVIORS`. `name` and `sprite` must match the shared maps.

Fields on the boss:

| Field | Meaning |
|---|---|
| `hpMultiplier` | Scales the boss's HP. Tuned in step 7 |
| `unlockTicket` | First ticket of a session on which the boss can appear. Above 1, the boss also gets an intro card and needs intro text. At 1 or left out, the intro text must be `null` |
| `available` | `false` keeps the boss out of the random pick. **Start with `available: false`** and remove it when the art and wording are approved |
| `phaseOut` | See step 4 |

A boss without `available: false` is in the random pick as soon as it is registered, and **merging to `main` deploys to production**. The hidden boss's name still shows in the in-game developer menu, so don't merge a boss that must stay secret.

Existing bosses use nine or twelve attack patterns, three or four per HP phase. The contract test needs at least two per phase.

| HP phase | HP left | Usual feel |
|---|---|---|
| 1 | 100-67% | Light, mostly without warning |
| 2 | 66-34% | Heavier, with warnings |
| 3 | 33-0% | Hits the whole team or several players |

Fields on a pattern:

- `id`: unique across all bosses.
- `weight`: how often the pattern is picked compared with others in the same phase. Above 0.
- `telegraphDurationMs`: the delay between the warning and the hit. `0` means no warning. Give anything heavy at least 1000. At least one damaging pattern needs a warning.
- `targetMode`: `random`, `highest_threat`, `lowest_hp`, `multi` (set `targetCount`) or `all`.
- `baseDamage`: damage before scaling.
- `onLand`: effects such as a silence. See step 4.

**Players don't see the messages of ordinary damage attacks.** They are switched off by `SHOW_ORDINARY_WARNINGS` in `client/src/components/game/BossStatusRow.tsx`. Turning that on affects every boss, and the older messages need a rewrite first. Warnings for silences, drains and phase-outs are always shown, with the client's own wording.

## 4. Special mechanics

### The ones that exist

**Silence and drain** go in a pattern's `onLand` list:

```ts
baseDamage: 0,
telegraphDurationMs: 2000,
onLand: [{ kind: 'silence', durationMs: 5000 }],
// or: [{ kind: 'drain', percent: 25, durationMs: 6000 }]
```

- A pattern with `onLand` deals no damage and warns for at least 1500 ms.
- The game never silences the whole group. One player always keeps their abilities.
- If the intro text states a number, add a test that ties it to the data. `shared/bossCopy.test.ts` does this for Meeting Lich.

**A phase-out** goes on the boss. The boss can't be hit and doesn't attack while it is out:

```ts
phaseOut: { periodMs: 15_000, warnMs: 2_000, durationMs: 3_000, message: 'Someone opened the debugger. It is leaving.' },
```

- `warnMs` is at least 1500, and `warnMs + durationMs` is less than `periodMs`.
- A boss that phases out can't use `highest_threat` or `lowest_hp`.

### Adding a new landing effect

1. Add the kind to `LandingEffect` in `server/domains/boss-ai/types.ts`.
2. Run `npm run check`. It fails in `createDebuffApplier` in `server/domains/combatEffects.ts` until the kind has a case.
3. Add the effect's name to `PlayerDebuffType` in `shared/abilityTypes.ts` and to `PLAYER_DEBUFFS` in `server/domains/EffectStore.ts`, then read it wherever it changes the rules.
4. Add the kind to `BossMechanicKind` in `shared/bossTypes.ts`. The build then asks for its warning text in `client/src/lib/bossMechanicsUi.ts`.
5. Show it to players: the icon in `BuffIconRow.tsx`, the popup in `FloatingDamage.tsx`, and the event in `client/src/lib/socket/eventHandlers.ts`. **The build doesn't catch a missing one of these.**
6. Count it in `server/sim/runFight.ts`, and add its rules to `server/domains/boss-ai/bossContract.test.ts`.

### Rules for any new mechanic

- **The server decides.** The client only shows the result.
- **Put the rule in a pure function** in `server/domains/boss-ai/mechanics.ts`, with the time and the random function passed in.
- **Clean up every timer** when the fight stops, the boss is defeated and the lobby closes. The contract test checks all three.
- **Never call `Math.random` in a rule**, or the simulator stops being repeatable.
- **Cover every path.** Damage, healing and abilities each have more than one entry point.
- **Warn players first**, don't show a state by color alone, and respect the reduced animations setting.

New socket events start in `shared/gameEvents.ts`.

## 5. Make the art

| Image | Location | Format |
|---|---|---|
| Boss | `client/public/images/bosses/<boss>.png` | 1024x1024, transparent background |
| Lair | `client/public/images/lairs/<place>-lair.png` | 1408x768, no transparency |

- Match the existing detailed pixel art, and give the boss a color and outline that no other boss has.
- **Make the boss about as tall as it is wide.** The picture is square, so a very wide boss looks small next to the others.
- It must be recognizable at 144 pixels.
- Keep the center of the lair dark and calm, with no lights behind the boss. Phones in portrait show only the middle third.
- Leave creatures and readable text out of the lair.

`.planning/phases/59-new-bosses/59-IMAGE-PROMPTS.md` has example prompts. Ask for a flat magenta background, then clean and resize a copy (needs Python with Pillow):

```bash
python -I scripts/art/prepare_boss_art.py --kind boss --in <picture> --out <folder>/<boss>.png
python -I scripts/art/prepare_boss_art.py --kind lair --in <picture> --out <folder>/<place>-lair.png
```

The script exits with an error if any magenta is left. If the figure itself has pink or purple in it, a few of its own pixels can trip this check. Look at them, and shift their color slightly if they belong to the figure.

To show the art and text on one page for approval, set `NEW_BOSSES` in `scripts/art/boss-approval-sheet.ts` to your boss, then:

```bash
npx tsx scripts/art/boss-approval-sheet.ts --images <folder> --out <folder>/sheet.html
```

Copy the files into `client/public` once they are approved. `client/src/lib/bossAssets.test.ts` fails if a boss without `available: false` is missing a file.

## 6. Write the text

Every line should sound like a teammate wrote it.

- State mechanics plainly.
- An allegory is welcome where it helps: describe the boss as the work problem it stands for, and never explain the comparison.
- Jokes are epic and deadpan. Treat the office problem like a legend.
- Leave out em dashes, exclamation marks, emoji, rhetorical questions, lists of three, "not X, but Y" and fantasy hype such as "beware" or "unleash".
- The intro card shows for 4 seconds (`BOSS_INTRO_MS`), so keep the text to two sentences and about 16 words.

`shared/bossCopy.test.ts` catches some of the banned patterns in names, intro texts and victory lines. It doesn't read attack messages. Older attack messages predate these rules.

## 7. Tune the balance

`npm run sim` plays fights with the real combat code and picks up registered bosses by itself, including hidden ones.

```bash
npm run sim -- --quick                 # 3 seeds, for a first look
npm run sim -- --seeds 30 --strict     # the full check, about 15 seconds
```

`--strict` needs 30 seeds. A new boss must meet all of these with 2, 5 and 8 players, for both party mixes:

- the median HP left at the end of the round is within 5 points of the middle of the five original bosses
- at most 10% of fights end early with a kill
- at most 10% end with the whole party down

The five original bosses are pinned: each must stay within 0.5 points of its own recorded result. If your change moves them, you changed shared combat code, not just your boss.

Start with `hpMultiplier` around 5.5 and adjust that first, then `baseDamage` and `weight`. More HP leaves more HP at the end. The test suite runs this check too, so **the commit hook rejects a registered boss that is off target**. Tune it before the first commit.

## 8. Test it

The contract test covers every registered boss without any edits. It checks the data rules above, that a boss runs one attack loop, and that nothing happens after a fight ends.

```bash
npx vitest run server/domains/boss-ai server/sim server/bossFactory.test.ts shared client/src/lib/bossAssets.test.ts
npm test
npm run check
npm run lint
npm run lint:names
```

For a test of one mechanic, use `createBossHarness` from `server/test/bossHarness.ts`. It runs a real fight on fake timers, and can force a pattern or patch a boss's data.

To meet the boss on every ticket of a local game, set `DEV_FORCE_BOSS=<boss id>` in `.env` and restart the server. It works only in development and tests, and also on a hidden boss.

`scripts/e2e/forced-boss.mjs` plays bosses in a real browser at five screen sizes:

```bash
node scripts/e2e/forced-boss.mjs heisenbug
```

To include a new boss, add it to `BOSSES` in that script, and to `NewBoss`, `NEW_BOSS` and `LAIRS` in `e2e/new-bosses.spec.ts`. A new mechanic needs its own tests there.

Then play a fight yourself at phone, tablet and desktop sizes. Check the art, the warnings, reduced animations, reconnecting during a mechanic, and the end screen.

## 9. Release it

1. Get the art and all wording approved.
2. Remove `available: false`.
3. Update the boss count on `client/src/components/marketing/PricingPage.tsx`. Decide whether the boss belongs on `client/src/components/marketing/LandingPage.tsx`, or should stay a surprise.
4. Run every check in step 8 again, and the strict simulation.

## Checklist

- [ ] Concept written, with one sentence on how it fights differently
- [ ] Id and all six map entries added
- [ ] Definition registered last, with `available: false`
- [ ] New mechanics decided by the server, cleaned up, and counted in the simulator
- [ ] Strict simulation passes at 2, 5 and 8 players
- [ ] Boss and lair art approved and committed
- [ ] Text approved
- [ ] Full tests, type check and lint pass
- [ ] Played on phone, tablet and desktop
- [ ] `available: false` removed and marketing pages checked
