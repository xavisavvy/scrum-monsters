# Phase 58: Throwing - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Players at the Simple-mode round table can throw items at each other for fun, safely and with no gameplay effect:
- tap a seated player, pick an item, and it arcs across the table and leaves a splat that fades;
- some throws are blocked by a cosmetic class move (added to this phase during discussion);
- the server decides every throw, limits the rate, and honours opt-outs and the host's switch;
- the session summary names who was hit most.

Requirements: THROW-01 to THROW-07, plus **THROW-08** (class moves), which the user added to this phase in this discussion.

**Not in this phase:**
- Throwing in Battle mode or in the lobby.
- More than four items, custom items, or stains that last (see Deferred and REQUIREMENTS "Out of Scope").
- Any XP, damage, or saved history from throwing or blocking.
- New mastery tiers or changes to mastery XP.

</domain>

<decisions>
## Implementation Decisions

### Throw controls
- **D-01:** **Tap a seat, then pick an item.** The seat's full-name popover (Phase 57-19) gains a row of four item buttons under the name. There is no item tray and no "armed item" mode.
- **D-02:** The popover **closes after a throw**, so the arc and splat are visible. Throwing again means tapping the seat again.
- **D-03:** When throwing isn't possible right now, the item buttons are **shown but greyed out with a short reason** (for example "Still voting" or "Vote first to throw"). **An opt-out never produces a reason or a greyed-out button**: it must look like any other player.
- **D-04:** **One-time hint:** the first time a player has voted and is waiting, a small line says something like "Waiting? Tap a teammate to throw something." It goes away after their first throw and isn't shown again on that browser.

### When and how often
- **D-05:** Throwing is **open while voted players wait** for the reveal, and **open again during discussion** once the cards have finished flipping. It is closed during the reveal countdown and the flip (THROW-02).
- **D-06:** **Cooldown: about 2 seconds per thrower.** Keep it as a named constant for tuning after a playtest.
- **D-07:** **Hit limit: 5 hits on one player in 10 seconds**, across all throwers. Also a named constant.
- **D-08:** **A refused throw looks like a miss, to the thrower only.** The item flies past the target and off the table. This covers both the hit limit and an opted-out target. Nobody else sees anything.

### Items and splats
- **D-09:** Four items: **tomato, pie, snowball, mug**. Each leaves its own mark: red splat, cream, snow puff, ale splash. Unlimited, no inventory.
- **D-10:** Splats land **on the avatar only**, at a slightly different spot each time. They never cover the card, the name or the vote.
- **D-11:** A splat stays **about 4 seconds**: about 3 solid, then a 1-second fade.
- **D-12:** **Sound:** one soft splat on landing, following the existing volume and mute controls, with a cap on overlapping sounds. Needs one new short sound file.
- **D-13:** **Art:** small pixel-art items and splats that match the class sprites. **The user approves the art before it is merged** (human checkpoint).
- **D-14:** The avatar gives a **small wobble** when hit. The wobble never moves the player's card or their hand of cards.
- **D-15:** **Reduced motion: splat only.** No flight and no wobble; the splat just appears and disappears. Respect both the OS setting and the in-app Animations "Reduced" choice.

### Class moves (THROW-08)
- **D-16:** A player's class can **dodge or block an incoming throw with a short cosmetic move**. A blocked throw leaves no splat. It gives no XP, does no damage and changes nothing else.
- **D-17:** **Unlock:** after voting on **about 3 tickets in this session**, or straight away for a player already at Expert or Master mastery in that class. Expert alone is not enough as the rule: it needs 1,000 class XP, a Simple ticket gives at most about 60, and progress isn't saved while production has sign-in off.
- **D-18:** **Automatic, by chance.** An unlocked player blocks **about 1 throw in 4**, a little more often at higher mastery. There is no button and no timing input, so it doesn't pull people away from estimating.
- **D-19:** **One move per class that works on every item, plus a few special pairs.** The user accepted this draft as the starting point; details may shift with the art, which the user approves (D-13):

  | Class | Move (any item) |
  |---|---|
  | Warrior | bashes it away with a shield |
  | Paladin | holy shield flashes, the item bounces off |
  | Oathbreaker | dark smite burns it to ash |
  | Cleric | prays, the item fades into light |
  | Bard | plays a chord, the item dances past |
  | Ranger | shoots it out of the air |
  | Rogue | shadow-steps aside |
  | Sorcerer | fireball burns it up |
  | Wizard | blinks it away with magic |
  | Monk | palm-strikes it aside |

  | Special pair | Move |
  |---|---|
  | Monk + mug | catches it and drinks it |
  | Bard + pie | catches it and takes a bite |
  | Sorcerer + snowball | melts it into a puddle |
  | Ranger + tomato | pins it with an arrow |

### Opt-out, host switch and summary
D-20 to D-23 are Claude's recommended answers. The user replied to those questions with the class-moves idea, was told these answers would be used unless changed, and did not object.
- **D-20:** **Opt-out:** a "Let others throw things at me" switch in the settings popover, beside volume and animations. On by default, changeable at any time, remembered on that browser. Opted-out players can still throw.
- **D-21:** **Privacy:** the game never says who opted out, in the UI or in data sent to other clients. Someone who throws at the same player many times could still guess; that is accepted.
- **D-22:** **Host switch:** a lobby setting **and** a control in the host bar at the table, so throwing can be stopped mid-game. Host and co-hosts can use it. On by default, remembered with the host's other lobby settings.
- **D-23:** **Summary:** one playful title card, such as "Tomato Magnet: Sam, hit 14 times". Ties share it. It is hidden if nobody was hit. Other players' counts are not listed.
- **D-24:** **Only hits count** towards the title. Blocked and refused throws don't.

### Decided after research (2026-12-24)
- **D-25:** **The title appears only after a finished game**, when the Simple summary is shown. "End Session" still goes straight to the lobby with no summary.
- **D-26:** **Low quality keeps its reduced animations by default**, so those players see splats but no flights unless they pick Full animations. No exception is added to the existing setting. Confirmed at the walkthrough (2026-12-24), after the user was told that Auto puts nearly every Android phone on Low: "Keep it as is".
- **D-27:** **Offline players can't be thrown at.** Their item buttons are greyed out with the reason "Away", and the server drops such a throw without an animation.
- **D-28:** **Swap the ranger's and rogue's art.** Today the rogue's portrait and sprite show a green-hooded archer with a bow, while the ranger's portrait is an armoured knight and its sprite is a byte-for-byte copy of the old warrior sheet (copied in `d0e0f16d`). Swap both files for both classes: `client/public/images/sprites/{ranger,rogue}.png` and `client/public/images/avatars/{ranger,rogue}.png`. The ranger's bow moves in D-19 then fit. The user knows this changes how both classes look across the whole game, Battle included, and that a knight portrait is still an odd fit for a rogue. Class names, descriptions, stats and saved class choices don't change. The older ranger sheet in git isn't a drop-in: it has 12 poses instead of 16 and an opaque background.

### Carried forward (already locked)
- No throws at yourself or at players still voting. Spectators can throw from the bench (THROW-06) but have not voted, so they can't be targets.
- Phase 57 D-02/D-35: positions come from server-assigned seats. A client sends only the target and the item, never coordinates.
- Phase 57 D-33: the host's `PlayerActionsMenu` stays separate from the seat popover.
- Phase 56 D-23: "host" means host and co-hosts (`canPerform('lobby_settings')`).
- Research: no new runtime dependencies, no physics engine, DOM and framer-motion only.

### Claude's Discretion
- Exact constants for D-06, D-07, D-11, D-17 and D-18, as named values that are easy to tune.
- The cap on splats and items in flight for the whole table, and what Low quality drops first.
- Whether an item still in the air when the countdown starts lands or disappears.
- Whether a blocked throw counts towards the hit limit (suggested: no, since it leaves no splat).
- Who counts as "has voted" in discussion after a timer expiry. THROW-01 says both players must have voted; keep to that unless it plays badly.
- How spectators on the bench throw, using the same seat popover.
- Exact copy for the reasons, hint, switches and summary title.
- How a miss (D-08) shows under reduced motion, where nothing flies. Research suggests a short "Missed" label for the thrower only.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` § Phase 58: goal, success criteria, research flag (splat caps, cooldown and per-target numbers, mobile performance)
- `.planning/REQUIREMENTS.md` § Throwing (THROW-01 to THROW-08) and § Out of Scope

### Prior decisions
- `.planning/phases/57-simple-mode-round-table/57-CONTEXT.md`: seats, table layout, reveal rules
- `.planning/phases/57-simple-mode-round-table/57-UI-SPEC.md`: table visual contract the popover and splats must fit
- `.planning/phases/57-simple-mode-round-table/57-WALKTHROUGH.md`: phone layout problems that must not come back
- `.planning/phases/57-simple-mode-round-table/deferred-items.md`: the empty-oval item. It is not in this phase, but stool seats must be throwable too
- `.planning/phases/56-game-mode-flag-profile/56-CONTEXT.md`: mode profile, host rules, Simple summary (D-21)

### Research (v6.1 Simple mode)
- `.planning/research/FEATURES-simple-mode-content.md` § Throw design: the safety rules this phase follows
- `.planning/research/PITFALLS-simple-mode-content.md` § Pitfall 7: throw spam and abuse
- `.planning/research/ARCHITECTURE-simple-mode-content.md` § (d): `throw_item` / `simple:item_thrown` shape. Where it differs from the decisions above (allowed phases, limits), the decisions win
- `.planning/research/STACK-simple-mode-content.md` § Thrown projectile arcs and splat decals

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `client/src/components/game/simple/table/TableSeat.tsx` and `PlayerNameplate.tsx`: tapping the avatar or name opens the full-name popover that gains the items (D-01). `TableSeat` is props-only and memoised so 32 seats stay cheap; don't add per-seat store reads that break that.
- `client/src/components/game/simple/table/SpectatorBench.tsx`: uses the same `PlayerNameplate`, so bench names open a popover too. It must not offer items.
- `client/src/components/game/simple/table/tableGeometry.ts`: seat positions, for arc start and end points.
- `client/src/components/ui/SettingsPopover.tsx` and `client/src/lib/settings/qualitySettings.ts`: home and storage pattern for the opt-out (D-20), and the in-app Animations and Quality choices (D-15).
- `client/src/components/game/simple/SimpleHostBar.tsx`: home for the in-game host switch (D-22).
- `client/src/components/game/LobbySettingsDialog.tsx` ("Simple mode" block) and `client/src/lib/utils/lobbySettingsStorage.ts`: the lobby switch and its saved preset.
- `client/src/components/game/simple/SimpleReport.tsx`: the Simple session summary, where the title goes (D-23).
- `client/src/lib/audio/masterVolume.ts`: the volume layer that D-12 must follow.
- `server/middleware/socketRateLimiter.ts` (`TokenBucket`) and `server/projectileRelayThrottle.ts`: rate limiting with an injectable clock, and the pattern for dropping silently.
- `shared/classMasteryTypes.ts` and `server/domains/ClassMasteryManager.ts`: mastery tier per class (D-17, D-18).

### Established Patterns
- Send the throw event unsequenced, so it can't replay after a gap (58-RESEARCH.md §1).
- New events: define in `shared/gameEvents.ts`, validate in `shared/socket-schemas.ts`, handle through the `on(...)` wrapper, bridge in `ClientEventEmitter`, and keep the parity guards passing.
- `WS_RATE_LIMITS` in `server/websocket.ts` sends a `game_error` toast on refusal. Throws must not toast, so follow `projectileRelayThrottle.ts` instead.
- Don't reuse `use_item`, `ItemManager` or `player_projectile`: they carry combat behaviour.
- Registry-first: `Record<ThrowableId, …>` and `Record<AvatarClass, …>`, so a missing entry fails the build. Phase 60 adds the Artificer, which will then need a class move.

### Integration Points
- Session-only hit tally: **don't add it to `SessionSummary`**. Every client receives every player's record, which would list everyone's counts (58-RESEARCH.md §7). Send only the title.
- `StatsTracker.handleVoteCast` adds to `totalVotes` on every `estimation:vote_cast` event. Check whether a changed vote fires it again; the unlock in D-17 must count tickets, not vote changes.
- `SessionManager.updateEstimationSettings` locks auto-reveal outside the lobby. The throwing switch must be accepted mid-game (D-22).
- The server picks the outcome (hit, blocked, refused) with an injectable random source so tests are deterministic. The refusal sent to the thrower must not carry the reason (D-08, D-21).
- The opt-out must survive a reload and reconnect. Research found that `redactLobbyForWire` passes the lobby through unchanged in discussion, so **keep the opt-out off the `Lobby` and `Player` objects entirely** (58-RESEARCH.md §3) instead of stripping it.

</code_context>

<specifics>
## Specific Ideas

- From the user: "like a monk uses drunken fist and drinks the mug if it hits, or the priest prays away the tomato". Class moves should be recognisable jokes about the class, not generic shields.
- Players who have earned it get the moves. The levelling feel matters, even though the unlock is short enough to see in one meeting.
- Throwing is for people who are waiting. It must never cover or move the cards of someone who is estimating.

</specifics>

<deferred>
## Deferred Ideas

- More throwable types (already in REQUIREMENTS "Future Requirements").
- More special class-and-item pairs beyond the four in D-19, up to the full 40.
- A player-triggered block button or a timed tap to block (considered and not chosen, D-18).

</deferred>

---

*Phase: 58-throwing*
*Context gathered: 2026-12-24*
