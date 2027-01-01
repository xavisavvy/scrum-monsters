# Phase 60: New Class & Combat Items - Context

**Gathered:** 2026-12-31
**Status:** Ready for planning

<domain>
## Phase Boundary

The Artificer, an 11th class with a support/control role, with approved art, two abilities, one combo of its own and the usual three mastery tiers. Four new combat consumables, with every registered item able to drop. Covers AVAT-02 to AVAT-04, ITEM-05 and ITEM-06.

Combat effects are Battle mode only. In Simple mode the Artificer is a normal selectable avatar with a block move.

</domain>

<decisions>
## Implementation Decisions

### Artificer abilities
- **D-01:** Ability 1 (Expert) exposes the boss: **all player damage is increased**, from everyone's basic attacks, abilities and combos (and the Bomb). **The consensus team attack is not boosted**, so a vote's payoff doesn't depend on having an Artificer. Consensus causes two hits, the team attack and the `consensus_ultimate` combo; neither is boosted.
- **D-02:** Starting numbers: **+25% for 8 seconds, 20 second cooldown**. The simulator may adjust them. A recast refreshes and never stacks (Phase 54 D-07).
- **D-03:** Ability 2 (Master) **hands out random combat items**, with a long cooldown of about 60 seconds. It draws from the same pool as ticket drops.
- **D-04:** Each use gives **three items: one to the Artificer and one each to the two allies holding the fewest items**. The total is the same for any team size.
- **D-05:** The Artificer **cannot revive** like Bard, Paladin and Cleric. Its Special does damage, as for other non-healers. It helps with reviving only through Revive tokens.

### Combo
- **D-06:** **One new combo, "Field Upgrade"**, which only fires with an Artificer. The existing five combos don't change.
- **D-07:** Partners: **Rogue, Monk and Warrior**. Rogue and Monk were in only one combo each.
- **D-08:** It deals **bonus damage only**, mid-range among the existing combos. No side effects.

### New items
- **D-09:** **Four new items: Bomb, Revive token, Cold brew and Cleanse**, seven in total. This raises the roadmap's "2-3" (user, 2026-12-31).
- **D-10:** **Bomb:** instant boss damage, about 100. The simulator may adjust it. While Heisenbug is phased out it is **refused and kept**, as in D-14 (user, 2026-12-31; this replaces "it misses").
- **D-11:** **Revive token:** instantly brings back **the downed ally with the least time left** before they're out for good. One tap, no targeting.
- **D-12:** **Cold brew:** finishes the user's own running ability cooldowns at once.
- **D-13:** **Cleanse:** removes silence and Drained from the user only. This is a deliberate exception to Phase 59 D-10 (they only wear off): **a Cleanse is the only way to remove them early**. Healing still doesn't.
- **D-14:** **An item that would do nothing isn't used up**, for example a Revive token when nobody can be revived. The player is told why.
- **D-15:** **Drop odds: Revive token and Cleanse are rarer; the other five are equally likely.** The pool and its odds come from the item registry. Who gets a ticket drop doesn't change: one item for each non-spectator per ticket.

### Item buttons
- **D-16:** **Phones: one Items button** replaces the three item buttons and shows the total held. A tap opens a small panel listing the items you hold, with name, count and effect. Tapping one uses it.
- **D-17:** **Desktop: the bar shows only items you hold**, always in the same order.

### Look and art
- **D-18:** **A goggled tinkerer:** brass goggles, a leather apron over a coat, a big wrench and a backpack of gadgets. It must be easy to recognise at small sizes and match the current chunky pixel art.
- **D-19:** **The art is copper with a teal glow; labels and effects in the UI use teal.** Copper labels would be too close to Sorcerer (#FF4500) and Monk (#8B4513).
- **D-20:** **Block move at the Simple table: a mechanical claw** springs from the backpack, grabs the item and tosses it away. The sprite sheet needs a pose for it.
- **D-21:** Same art process as Phase 59 D-16: **Claude writes the prompts, the user generates and picks the images, Claude cleans them up.** Two 1024x1024 images: a portrait and a 4 x 4 sheet of 16 poses. The user approves them before merge. Plan code work so it doesn't wait for art.

### Mastery
- **D-22:** **No migration, and no sign-in work in this phase** (user, 2026-12-31). `avatar_class` is plain text, so Artificer rows save with the existing schema. A test against real Postgres, run in CI, proves it. Production saves mastery for nobody until sign-in (Auth0) is turned on there; summaries must say so and not claim it was seen working in production.

### Claude's Discretion
- Names of the two abilities, icons, and the exact copper and teal shades. The user sees them before merge. Player-facing text states the real effect (Phase 54 D-15) and follows the writing rules in Phase 59 D-22.
- How the exposed effect is shown. The "Slowed" chip by the boss HP bar is the model.
- How +25% combines with crit, Inspire, Damage Boost and Drained, as long as it is one consistent rule with tests.
- What the item ability does when an ally is already at the cap of 5 of an item, or when fewer than two allies are fighting.
- Exact drop weights, base stats, base damage, combo numbers and the class's `role` value (within D-05).
- Whether a Revive token works on someone already revived this fight. The channelled revive refuses that; the Cleric's group heal does not check it. Default to refusing.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and scope
- `.planning/ROADMAP.md` (Phase 60) - goal, success criteria, art checkpoint
- `.planning/REQUIREMENTS.md` - AVAT-02 to AVAT-04, ITEM-05, ITEM-06

### Research
- `.planning/research/FEATURES-simple-mode-content.md` sections 3 and 4 - class and item table stakes and anti-features (no ability may reveal or change votes; no more than two abilities)
- `.planning/research/PITFALLS-simple-mode-content.md` - registry gaps, the new-class checklist and persistence notes
- `.planning/research/SUMMARY-simple-mode-content.md` - Phase 60 summary

### Effects, balance and text
- `.planning/phases/54-ability-effect-consumers-fight-simulator/54-CONTEXT.md` - crit, refresh rule, generated descriptions, injectable RNG, simulator rules
- `.planning/phases/55.1-live-playtest-fixes/55.1-BALANCE.md` - the current balance band
- `.planning/phases/59-new-bosses/59-CONTEXT.md` - phase-out, silence and Drained, writing rules (D-22), existing boss balance stays (D-25)
- `.planning/phases/59-new-bosses/59-MECHANICS.md` - shared boss mechanics and effect handling
- `.planning/phases/59-new-bosses/59-IMAGE-PROMPTS.md` - the format for image prompts

### Phone layout and block moves
- `.planning/phases/66-mobile-screens/66-UI-SPEC.md` - the action buttons that D-16 changes
- `.planning/phases/58-throwing/58-UI-SPEC.md` Surface 5 - class block moves

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `shared/abilityTypes.ts` - ability definitions with generated descriptions. `DebuffType` holds only `attack_slow`, and `describeAbility` words every debuff as a slow, so a second type needs its own text
- `server/domains/EffectStore.ts` - timed boss and player effects
- `client/src/components/game/BossDisplay.tsx` `SlowedChip` - model for an "exposed" chip
- `server/sim/` and `npm run sim` - balance report
- `scripts/art/` - art preparation and approval-sheet scripts from Phases 58 and 59

### Established Patterns
- `Record<AvatarClass, ...>` registries fail the type check until the Artificer is added: `AVATAR_CLASSES`, abilities, `AVATAR_IMAGES`, `CLASS_MOVES`, `PROJECTILE_EMOJIS`, `CLASS_DPS`
- Gameplay rolls go through an injectable random function. `selectRandomItemType` still calls `Math.random` directly

### Integration Points
- **Persistence:** `class_mastery_progress.avatar_class` is a plain `text` column with no enum or check in `shared/schema.ts` or `migrations/`. An Artificer row should save without a schema change, so `drizzle-kit generate` would probably produce nothing. Confirmed in research; see D-22
- `AvatarClassSchema` in `shared/socket-schemas.ts` is a hand-written list; derive it from `AVATAR_CLASSES`
- **`role: 'healer'` grants reviving** (`CombatManager.HEALER_CLASSES`), and `useSpecialAttack.ts` and `DownedOverlay.tsx` read it too. The Artificer must not use that role
- `shared/itemTypes.ts` `selectRandomItemType` is a hard-coded list (ITEM-06). `ItemBar.tsx` and `phone/ActionButtons.tsx` repeat the same list
- `ItemManager.useItem` takes the item away **before** applying its effect, and every effect targets the user. D-11 and D-14 need a check first
- Ticket drops are awarded in `server/domains/index.ts` on `estimation:discussion_ended`
- Player damage reaches the boss by several paths; each must respect the exposed effect except the team attack
- `CLASS_DPS` in `server/domains/bossHp.ts` is measured with the simulator and sets boss HP. A support class scored only on its own damage would get a boss that ignores its party boost; adding a class also shifts the median and the simulator's seeded random parties
- `phone/abilityIcons.ts` lists ability ids by hand. The README and several tests say "ten classes"

</code_context>

<specifics>
## Specific Ideas

- Field Upgrade: the Artificer builds the gear, the fighters use it.
- The phone Items panel lists each item on its own row: icon, name, count and a short effect, such as "Bomb x1, Hits the boss".

</specifics>

<deferred>
## Deferred Ideas

None. The discussion stayed within the phase.

</deferred>

---

*Phase: 60-new-class-combat-items*
*Context gathered: 2026-12-31*
