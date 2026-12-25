# Phase 59: New Bosses - Context

**Gathered:** 2026-12-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Two new Battle-mode bosses, Heisenbug and Meeting Lich, each with one signature mechanic, its own approved art and lair, and victory lines. They appear only from the third ticket of a session. Covers BOSS-07 to BOSS-10. Simple mode is unaffected (it never creates a boss).

Boss selection changes for every boss (D-14), and victory lines are added for all seven (D-21).

</domain>

<decisions>
## Implementation Decisions

### Heisenbug: phase-out
- **D-01:** While phased out, Heisenbug takes no damage. Basic attacks and damage abilities show a miss, and **an ability cast in the window still goes on cooldown**.
- **D-02:** Each phase-out lasts **3 seconds, about every 15 seconds**, at every HP phase. A warning comes before each one.
- **D-03:** The sprite glitches and fades to see-through, with a "Phased out Ns" label by the HP bar in the style of the existing "Slowed" chip. Hits show "MISS". Reduced animations skips the flicker but keeps the fade and label.
- **D-04:** Heisenbug does not attack while phased out. Both sides pause.
- **D-05:** **The consensus team attack always lands.** It snaps Heisenbug back and hits in full.
- **D-06:** Every Heisenbug attack that picks targets picks them at random, never by threat.

### Meeting Lich: silence and Drained
- **D-07:** Silence hits **1 random player, or 2 in its last HP phase**. Never the whole team by design.
- **D-08:** Silence blocks **abilities only, for 5 seconds**. Ability buttons lock with a countdown. Basic attacks, items, reviving, voting and chat keep working.
- **D-09:** The second debuff is **Drained**: affected players deal about 25% less damage for a few seconds (meeting fatigue).
- **D-10:** Both are warned first. Shadow Step's dodge chance applies to them too. Otherwise they wear off; healing does not remove them, and there are no new controls.
- **D-11:** Meeting Lich mixes threat, random and whole-team targeting for its ordinary attacks, like the existing bosses.

### Gate and appearance
- **D-12:** Both unlock from **ticket 3 of the session** (tickets 1 and 2 always use the original five). Team level plays no part, so guests see them too.
- **D-13:** Once unlocked, every boss has the same odds.
- **D-14:** **No boss appears on two tickets in a row.** Applies to all bosses, on every ticket.
- **D-15:** The **first time each new boss appears in a session**, a full intro card (name, art and a one-line hint about its mechanic) shows for about **3 seconds before the round timer starts**, so no voting time is lost. Players can tap it away. Later appearances have no card.

### Art and text
- **D-16:** **Claude writes image prompts, the user generates the images** in a tool of their choice and picks favorites. Claude then cleans up, resizes and adds them. This is a blocking human checkpoint; plan the server work so it doesn't wait for art.
- **D-17:** Match the current boss paintings: detailed pixel-art style, transparent background, 1024x1024.
- **D-18:** **Heisenbug:** a huge moth-beetle breaking into pixels and duplicate afterimages, with red and green test marks flickering on its shell. Lair: a broken test lab with half-loaded walls.
- **D-19:** **Meeting Lich:** an undead executive. A skeletal lich in a tattered suit and crown, with a headset, a gavel staff and floating calendar invites. Lair: a crypt boardroom with an endless table.
- **D-20:** Each new boss gets its own lair background (four new images in total). The user approves all four before merge.
- **D-21:** **Victory lines for all seven bosses**, 2 or 3 each, in dry office humor (example: "Closed: could not reproduce."). They replace the generic "Boss Defeated!" text. No defeat lines.

- **D-22:** **The intro card must not read like AI-written copy** (user, 2026-12-25). It says what the boss does, in the plain words a teammate would use.
  - Banned: em dashes; "not X, but Y" and "it's not just X"; groups of three; rhetorical questions; one-word dramatic sentences; stock fantasy hype ("Beware", "unleash", "lurks", "emerges from the shadows", "prepare yourself"); puns that explain themselves; exclamation marks; emoji; a tagline or subtitle under the name.
  - Shape: the boss name, then one or two short sentences. One must state the mechanic plainly.
  - **Use allegory where it helps** (user, 2026-12-25): the boss stands for a real work problem, so the other sentence can describe it as that problem. Let the reader make the link; never explain it. Leave it out when it makes the mechanic harder to follow. The same goes for victory lines.
  - Drafts: Heisenbug, "It stops happening whenever someone looks. Attacks miss while it's gone." Meeting Lich, "This meeting ended years ago and nobody left. Its silence locks your abilities for 5 seconds."
  - The user approves the final wording along with the art. The same bans apply to the victory lines (D-21), which may still be jokes.

- **D-23:** **Standardize boss mechanics where it pays off** (user, 2026-12-25). Phase-out, silence and Drained should go through one shared, working and easily tested way of defining a boss mechanic, so that a later boss is mostly data. Only improvements that make the next boss meaningfully easier to add count; no framework for its own sake. The existing five bosses must keep playing the same. Design: `59-MECHANICS.md`, which overrides 59-RESEARCH.md where they differ.

- **D-24:** **Document how we create new bosses in `docs/`** (user, 2026-12-25). `docs/contributing/NEW_BOSSES.md` describes the code before this phase. The phase must update it to match what gets built (mechanics from D-23, client maps, gate, intro card, victory lines, dev override), and the last plan checks it by following its steps against the finished code.

- **D-25:** **Keep the existing five bosses' balance as it is** (user, 2026-12-25), even though the corrected simulator shows them ending rounds with 32-62% HP left. Tune Heisenbug and Meeting Lich to match them, as described in 59-MECHANICS.md. Rebalancing all seven is deferred until the live `battle ended: boss hp fraction` logs have been checked.

### Claude's Discretion
- Drained's duration, how often the Lich uses each debuff, and warning lengths. Keep warnings around 2 seconds.
- The rest of each boss's attack list. The existing shape is 9 patterns, 3 per HP phase.
- What happens to an attack already warned when a phase-out begins, and to projectiles in flight. It must be consistent and never hit players during the window.
- Whether spectators can heal Heisenbug during a phase-out.
- Draft wording of victory lines, hints and labels (within D-22), and the look of the silence and Drained icons (fit them into the existing buff row).
- HP and damage numbers, tuned with the simulator.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and scope
- `.planning/ROADMAP.md` (Phase 59) - goal, success criteria and the research flag on mechanics beyond pattern tables
- `.planning/REQUIREMENTS.md` - BOSS-07 to BOSS-10

### Research
- `.planning/research/FEATURES-simple-mode-content.md` section 2 - boss table stakes and anti-features (no punishing slow voting, no tiny timing windows, no boss minions)
- `.planning/research/PITFALLS-simple-mode-content.md` Pitfall 11 - registry gaps and the "list every file that names a boss" checklist
- `.planning/research/SUMMARY-simple-mode-content.md` - Phase 59 summary and open questions

### Balance and effects
- `.planning/phases/54-ability-effect-consumers-fight-simulator/54-CONTEXT.md` - crit, dodge and slow rules, injectable RNG (D-17) and simulator rules (D-16 to D-21)
- `.planning/phases/55.1-live-playtest-fixes/55.1-BALANCE.md` - **the current balance band**: median boss HP left at round end 10-30%, early kills and wipes 10% or less, at 2, 5 and 8 players. It supersedes Phase 54's time-to-kill band

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `server/domains/boss-ai/boss-definitions/` - one file per boss; `scopeCreepBeast.ts` is a clear template
- `server/domains/EffectStore.ts` - timed effects with applied/expired events. Today it holds player buffs, shields and **boss** debuffs; debuffs on players are new
- `client/src/components/game/BossDisplay.tsx` - `SlowedChip` is the model for the "Phased out" label
- `server/sim/` and `npm run sim` - balance report; picks up bosses from the registry

### Established Patterns
- `BOSS_BEHAVIORS` is a `Record<BossType, BossBehavior>`, so a missing server entry fails the build
- Gameplay rolls go through an injectable random function (Phase 54 D-17)
- `CombatManager` is the only writer of boss HP

### Integration Points
- `server/bossFactory.ts` `createBossFromTickets` - picks a boss with plain `Math.random` and knows neither the ticket number nor the previous boss. D-12 to D-14 need both
- `server/domains/modes/battleProfile.ts` - creates the boss at round start **and** pre-creates the next one when a ticket closes; the gate must hold on both paths
- `server/domains/CombatManager.ts` `performBossAttack` - only deals damage. `specialType` exists in the types but nothing reads it, so phase-out, silence and Drained need real server work
- Player damage reaches the boss by several paths (`applyBasicDamageToBoss`, abilities, combos, damage-boost bonus hits, the team attack). Every path must respect the phase-out except the team attack (D-05)
- `server/domains/AbilityManager.ts` `useAbility` - where silence is enforced; the server must reject the cast, not only the button
- Round timer start (EstimationManager) - the intro card delays it (D-15); reconnecting players and early taps must not desync it
- **Client maps are not type-checked against `BossType`:** `BOSS_IMAGE_MAP` exists in both `BossDisplay.tsx` and `endScreens/battleSlots.tsx`, plus `LAIR_BACKGROUND_MAP`. A missing entry silently falls back to Bug Hydra or the generic defeat image
- `client/src/components/utils/BossTools.tsx` and the marketing pages also name bosses

### Balance note
Phasing out makes Heisenbug unhittable about 20% of the time and pauses its attacks too, so its HP scale needs its own tuning.

</code_context>

<specifics>
## Specific Ideas

- Victory line tone (user, 2026-12-25): **epic funny**. Treat an office problem with the weight of a legend, told deadpan, within D-22.
- Draft victory lines, shown to the user; final wording still needs approval:
  - Bug Hydra: "The last head was a duplicate ticket." / "Fixed. Nobody has checked what the fix broke."
  - Sprint Demon: "The sprint ended. The leftovers moved to the next one." / "It burned for two weeks. The burndown chart never moved."
  - Deadline Dragon: "Shipped with four minutes to spare." / "For the first time in recorded history, the date did not move."
  - Tech Debt Golem: "Someone finally deleted the file called temp_final_2." / "The shortcut from three years ago is paid off."
  - Scope Creep Beast: "One of you said no in a meeting. Songs will be written." / "The one small extra request got its own ticket."
  - Heisenbug: "Closed: could not reproduce." / "It went away when we added logging."
  - Meeting Lich: "The recurring invite has been deleted." / "A thousand years of Thursdays, returned to the people."
- Intro card wording: see D-22.

</specifics>

<deferred>
## Deferred Ideas

- Defeat lines per boss, for when the team loses (considered, not chosen).
- Unlocking bosses by team level (considered, not chosen).
- Healing abilities that remove debuffs (considered, not chosen).

</deferred>

---

*Phase: 59-new-bosses*
*Context gathered: 2026-12-25*
