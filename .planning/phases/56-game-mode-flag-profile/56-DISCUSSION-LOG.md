# Phase 56: Game Mode Flag & Profile - Discussion Log

> **Audit trail only.** Do not use this file as input to planning, research or execution agents.
> CONTEXT.md holds the decisions. This log keeps the alternatives that were considered.

**Date:** 2026-12-17
**Phase:** 56-game-mode-flag-profile
**Areas discussed:** Interim Simple screen, Mode picker & badge, Switching rules, Simple rewards & stats

---

## Interim Simple screen

| Option | Description | Selected |
|--------|-------------|----------|
| Plain voting screen | Minimal Simple screen: tavern backdrop, card deck, who-has-voted list, existing reveal/discussion/end screens; Phase 57 replaces the middle | ✓ |
| Battle screen minus combat | Reuse BattleScreen and hide combat parts when Simple | |
| Hide toggle until 57 | Server flag now, mode control off in prod until the table ships | |

| Option | Description | Selected |
|--------|-------------|----------|
| Reuse existing list | Existing voted/waiting indicators as a list or grid | ✓ |
| Avatar row with checkmarks | Avatar sprites with a check once voted | |
| You decide | Cheapest clear option | |

| Option | Description | Selected |
|--------|-------------|----------|
| No movement | No PlayerController or D-pad in Simple rounds | ✓ |
| Keep tavern movement | Avatars wander while voting | |

| Option | Description | Selected |
|--------|-------------|----------|
| Current ticket card | Ticket title, Jira key/link, "Ticket N of M" in the boss's place | ✓ |
| Ticket + tavern art | Same plus a decorative banner | |
| You decide | Whatever reads clearly | |

| Option | Description | Selected |
|--------|-------------|----------|
| Same screen, no deck | Spectators watch the ticket and vote status | ✓ |
| Same screen + emotes | Plus the emote button | |

| Option | Description | Selected |
|--------|-------------|----------|
| Tavern/lobby music | Keep the lobby track | ✓ |
| Battle music anyway | Keep per-phase music | |
| You decide | Calm track of Claude's choice | |

| Option | Description | Selected |
|--------|-------------|----------|
| Usable, not polished | Stacked layout, 44px targets; full polish in Phase 57 | ✓ |
| Full mobile polish now | Tune for phones now | |

| Option | Description | Selected |
|--------|-------------|----------|
| All estimation controls | Force reveal, finalize, next ticket, end session | ✓ |
| Minimal: reveal + next | Only reveal and next ticket | |

**User's choice:** the recommended option each time.
**Notes:** the user asked for a second round of questions on this area (spectators, music, mobile, host controls) before moving on.

---

## Mode picker & badge

| Option | Description | Selected |
|--------|-------------|----------|
| Settings dialog + lobby shortcut | Game Mode section in Lobby Settings, plus a header toggle beside the badge | ✓ |
| Settings dialog only | Only the dialog section | |
| Also at lobby creation | Dialog plus a choice on the Create Lobby form | |

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, like other presets | Save in LobbySettingsStorage, send at creation | ✓ |
| No, always Battle | Every lobby starts in Battle | |

| Option | Description | Selected |
|--------|-------------|----------|
| Header badge + one-line hint | Badge under the lobby name with a short explanation | ✓ |
| Header badge only | Badge, no explanation | |
| Badge + tooltip | Explanation in a tooltip | |

| Option | Description | Selected |
|--------|-------------|----------|
| Toast for everyone | Toast to all players plus a badge update | ✓ |
| Badge update only | Silent badge change | |

**User's choice:** the recommended option each time.

---

## Switching rules

| Option | Description | Selected |
|--------|-------------|----------|
| Back in the lobby | Locked from the first ticket until the lobby phase returns | ✓ |
| Never for this lobby | Fixed for the lobby's lifetime | |

| Option | Description | Selected |
|--------|-------------|----------|
| Clear everyone's Ready | A mode switch resets all Ready flags | ✓ |
| Keep Ready | Ready flags stay | |

| Option | Description | Selected |
|--------|-------------|----------|
| Disabled with a reason | Visible but disabled, "Locked until the game ends" | ✓ |
| Hidden | Section disappears during a game | |

| Option | Description | Selected |
|--------|-------------|----------|
| Badge only | Non-hosts see the badge and hint; the settings section is read-only | ✓ |
| Disabled toggle | Non-hosts see a greyed-out toggle | |

**User's choice:** the recommended option each time.

---

## Simple rewards & stats

| Option | Description | Selected |
|--------|-------------|----------|
| No drops in Simple | Skip the per-ticket combat item award | ✓ |
| Keep drops | Award items anyway | |

| Option | Description | Selected |
|--------|-------------|----------|
| Off in Simple | No combo callout or ultimate; consensus XP still counts | ✓ |
| Callout only, no attack | Celebration banner with no combat effect | |

| Option | Description | Selected |
|--------|-------------|----------|
| Estimation stats only | Votes, consensus, speed; hide combat fields | ✓ |
| Same card, zeros shown | Battle summary with zeros | |

| Option | Description | Selected |
|--------|-------------|----------|
| Same as Battle minus combat | XP, votes and consensus count; no separate Simple counter | ✓ |
| Track Simple separately | Add a "Simple games played" counter | |

**User's choice:** the recommended option each time.

---

## Claude's Discretion

- Wire shape (optional vs required `gameMode`, event naming)
- `GameModeProfile` file layout
- How combat-only events are rejected
- Defence in depth at the XP layer
- Badge/hint/toast copy and toggle style
- List vs grid for the interim vote status

## Deferred Ideas

None.
