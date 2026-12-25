# Creating a New Boss

How to take a boss from an idea to production. A boss is a work problem in monster form, so start with the problem.

This guide describes the code as it works today: a boss is a set of damage attacks. Mechanics beyond damage are covered in [Special mechanics](#4-special-mechanics).

## 1. Write the concept

Settle these before writing code:

| Question | Example (Tech Debt Golem) |
|---|---|
| Which work problem is it? | Shortcuts nobody went back to fix |
| What does it look like? | A stone giant with circuit boards showing through the cracks |
| Where does it live? | An overgrown temple |
| How does it fight differently from the others? | Write one sentence. If you can't, the boss isn't ready. |

Bosses attack while the team is discussing and voting. A mechanic must never block voting or chat, and players need to understand it within a few seconds.

## 2. Define the boss

1. Add its id to `BossType` in `server/domains/boss-ai/types.ts`.
2. Create `server/domains/boss-ai/boss-definitions/<boss>.ts`, using `scopeCreepBeast.ts` as the template. Export a `BossBehavior`.
3. Register it **last** in `BOSS_BEHAVIORS` in `boss-definitions/index.ts`. `bossFactory.test.ts` relies on the first entry staying first.

TypeScript reports an error if the id has no registry entry. The sprite lookup is built from the registry.

Existing bosses use nine attack patterns, three per HP phase:

| HP phase | HP left | Usual feel |
|---|---|---|
| 1 | 100-67% | Light, mostly without warning |
| 2 | 66-34% | Heavier, with warnings |
| 3 | 33-0% | Hits the whole team or several players |

Pattern fields worth knowing:

- `weight`: how often the pattern is picked compared with others in the same phase.
- `telegraphDurationMs`: the delay between the warning event and the hit. `0` means no warning. Give anything heavy at least 1000. **The client does not show the warning today:** it receives `combat:boss_telegraph`, but no screen renders `BossTelegraph.tsx`. Phase 59 adds a visible warning for special mechanics. Each boss needs some attacks with a warning, because the simulator checks that players can avoid them.
- `targetMode`: `random`, `highest_threat`, `lowest_hp`, `multi` (set `targetCount`) or `all`.
- `baseDamage`: damage before scaling.

Registering a boss puts it in the random pool straight away. **Merging to `main` deploys to production**, so don't merge before the art and balance are approved.

## 3. Add the client entries

These maps are plain strings. **A missing entry doesn't fail the build; the game quietly shows the wrong image.** Check each one:

- `client/src/components/game/BossDisplay.tsx`: boss image and lair background
- `client/src/components/game/endScreens/battleSlots.tsx`: boss image on the end screen
- `client/src/components/utils/BossTools.tsx`: the developer tools list

Decide whether the boss belongs on `marketing/LandingPage.tsx`, and update the boss count on `marketing/PricingPage.tsx`.

## 4. Special mechanics

Attack patterns can only deal damage. `specialType` exists in the types, but nothing reads it. Anything else, such as a shield or a debuff, needs server code in `CombatManager` or `EffectStore`. Rules for that code:

- **The server decides.** The client only shows the result.
- **Clean up every timer** in both `stopAttackLoops` and `cleanupLobby`, and have callbacks check that the fight is still the same one.
- **Use the injected random function**, never `Math.random`, or the simulator stops being repeatable.
- **Cover every path.** Damage, healing and abilities each have more than one entry point.
- **Warn players first**, and don't show a state by color alone. Respect the reduced animations setting.
- **Wire it into `server/sim/runFight.ts`**, or the balance numbers will ignore it.

New socket events start in `shared/gameEvents.ts`.

## 5. Make the art

Each boss needs two images:

| Image | Location | Format |
|---|---|---|
| Boss | `client/public/images/bosses/<boss>.png` | 1024x1024, transparent background |
| Lair | `client/public/images/lairs/<place>-lair.png` | 1408x768, no transparency |

- Match the existing detailed pixel art, and give the boss a color and outline that no other boss has.
- The boss must be recognizable at 200 pixels wide.
- Keep the center of the lair dark and calm, because the boss is drawn there. Phones in portrait crop off the sides.
- Leave creatures and readable text out of the lair.

If the image tool can't produce transparency, ask for a flat color that the boss doesn't contain, and remove it afterwards. `.planning/phases/59-new-bosses/59-IMAGE-PROMPTS.md` has example prompts.

## 6. Write the text

Every line should sound like a teammate wrote it.

- State mechanics plainly.
- An allegory is welcome where it helps: describe the boss as the work problem it stands for, and never explain the comparison.
- Jokes are epic and deadpan. Treat the office problem like a legend.
- Leave out em dashes, exclamation marks, emoji, rhetorical questions, lists of three, "not X, but Y" and fantasy hype such as "beware" or "unleash".

Older attack messages predate these rules.

## 7. Tune the balance

`npm run sim` plays fights with the real combat code.

> **Known problem (2026-12-25):** the simulator starts one boss attack loop per player instead of one per fight, so its results are wrong for groups, and so is the 10-30% target below. Phase 59 fixes it and will update this section.

```bash
npm run sim -- --quick                 # 3 seeds, for a first look
npm run sim -- --seeds 30 --strict     # the full check
```

At each party size (2, 5 and 8 players), a boss must meet all of these:

- the median fight ends with 10-30% of the boss's HP left when voting closes
- at most 10% of fights end early with a kill
- at most 10% end with the whole party down

Adjust `hpMultiplier` first, then `baseDamage` and `weight`. The simulator picks up registered bosses by itself. CI runs the same check, so a boss that isn't tuned fails the build. Tune it in the same change that registers it.

## 8. Test it

Update the boss count in `server/domains/boss-ai/BossAI.test.ts`, then run:

```bash
npx vitest run server/domains/boss-ai server/sim server/bossFactory.test.ts
npm test
npm run check
npm run lint
```

Then play a fight at phone, tablet and desktop sizes. Check the art, the warnings, reduced animations, reconnecting during a mechanic, and the end screen.

## Checklist

- [ ] Concept written, with one sentence on how it fights differently
- [ ] Type, definition and registry entry added
- [ ] All three client files updated
- [ ] Mechanics decided by the server, cleaned up, and wired into the simulator
- [ ] Boss and lair art approved
- [ ] Text approved
- [ ] Strict simulation passes at 2, 5 and 8 players
- [ ] Full tests, type check and lint pass
- [ ] Played on phone, tablet and desktop
- [ ] Marketing pages checked
