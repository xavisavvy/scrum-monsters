# Phase 58: Throwing - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-24
**Phase:** 58-throwing
**Areas discussed:** Throw controls, When and how often, Items and splats, Opt-out and summary, Class moves (raised by the user)

---

## Throw controls

| Question | Options | Selected |
|----------|---------|----------|
| How to throw | Tap seat, pick item / Pick item, then tap seats / Tap seat throws at once | Tap seat, pick item |
| Popover after a throw | Closes / Stays open | Closes |
| Target can't be thrown at | Greyed out with reason / Hide the items | Greyed out with reason |
| Discovery | One-time hint / Always in the status line / No hint | One-time hint |

---

## When and how often

| Question | Options | Selected |
|----------|---------|----------|
| During discussion | Open in discussion / Waiting only | Open in discussion |
| Cooldown | About every 2 seconds / Burst of 3, then wait / About every 5 seconds | About every 2 seconds |
| Hit limit per target | 3 in 10 seconds / 5 in 10 seconds / 1 every 5 seconds | 5 in 10 seconds |
| Refused throw | It misses / Nothing happens / A short message | It misses |

**Notes:** Claude had recommended 3 in 10 seconds; the user chose 5.

---

## Items and splats

| Question | Options | Selected |
|----------|---------|----------|
| Item set | Tomato, pie, snowball, mug / Tomato, pie, snowball, plane / Tomato and mug only | Tomato, pie, snowball, mug |
| Splat spot | On the avatar / Avatar and table edge / Anywhere at the seat | On the avatar |
| Fade time | About 4 seconds / About 8 seconds / Until the next ticket | About 4 seconds |
| Sound | Soft splat on landing / Only if you're involved / Silent | Soft splat on landing |
| Art | Simple pixel art / Emoji plus drawn splats | Simple pixel art |
| Reaction | Small wobble / Wobble plus note / No reaction | Small wobble |
| Reduced motion | Splat only / Nothing at all | Splat only |

---

## Opt-out and summary

The user did not answer these four questions and sent the class-moves idea instead. Claude said it would use its recommended answers unless the user changed them. The user did not object.

| Question | Options | Used |
|----------|---------|------|
| Opt-out privacy | Private enough as is / Add some random misses / Make it visible | Private enough as is |
| Opt-out location | Settings popover, remembered / Same, but both ways / On your own seat | Settings popover, remembered |
| Host switch | Lobby and during the game / Lobby settings only | Lobby and during the game |
| Summary | Playful title for one / Title plus your own count / Full list | Playful title for one |

**Notes:** Claude first said nobody could tell an opt-out from a miss, then corrected it: repeated misses at one player can be noticed.

---

## Class moves

**User's idea:** "anyone who has leveled up their characeter enough maybe they can use skills to dodge or block the hits. like a monk uses drunken fist and drinks the mug if it hits, or the priest prays away the tomato etc."

| Question | Options | Selected |
|----------|---------|----------|
| Scope | Add to Phase 58 / Own phase right after | Add to Phase 58 (new requirement THROW-08) |
| Unlock | Votes this session / Expert tier only / Everyone, from the start | Votes this session |
| Trigger | Automatic, by chance / You press a button / Tap as it flies in | Automatic, by chance |
| Variety | One per class, some specials / One per class / Every class and item | One per class, some specials |
| Draft move list | Good starting point / Cut the specials to one | Good starting point |
| "Most thrown at" counting | Only hits count / Blocks count too | Only hits count |

**Notes:** Expert needs 1,000 class XP and a Simple ticket gives at most about 60, so the existing tiers alone would hide the moves from almost everyone.

---

## Claude's Discretion

Exact tuning numbers, table-wide splat cap, items in flight when the countdown starts, whether blocks count towards the hit limit, "has voted" after a timer expiry, bench throwing details, and copy.

## Deferred Ideas

- More throwable types
- More special class-and-item pairs
- Player-triggered or timed blocks
