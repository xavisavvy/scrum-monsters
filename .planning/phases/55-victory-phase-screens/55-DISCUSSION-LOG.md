# Phase 55: Victory & Phase Screens - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-13
**Phase:** 55-victory-phase-screens
**Areas discussed:** Victory screen layout, Ticket-won screen, Mode-neutral wording, What stays around them

---

## Victory screen layout

| Option | Description | Selected |
|--------|-------------|----------|
| Sticky bottom bar | Return Home and the host's Copy All Results in a bar fixed to the bottom | ✓ |
| Top action bar | Buttons pinned at the top beside the headline | |
| Keep in the HUD | Leave Return Home in the PlayerHUD; just fix the scrolling | |

| Option | Description | Selected |
|--------|-------------|----------|
| Collapsed by default | "Show all N tickets" toggle under the totals | ✓ |
| Always shown, below the fold | The full list is visible and the page scrolls | |
| Own scroll box | The list is capped at about 40vh with its own scrollbar | |

| Option | Description | Selected |
|--------|-------------|----------|
| Headline, totals, Battle Report, tickets | Today's order | ✓ |
| Headline, totals, tickets, Battle Report | Team results before personal stats | |
| You decide | | |

| Option | Description | Selected |
|--------|-------------|----------|
| 800x600 and phone landscape | Both, with 20+ tickets | ✓ |
| 800x600 only | | |
| Also phone portrait | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Everyone gets a leave button | | ✓ |
| Host only, as now | | |

**Follow-up:** the host's Return Home moves the whole lobby (`return_to_lobby`). For non-hosts, the options were "Leave to home page" ✓, "Host only after all", and "Same label, host moves all". The result: the host gets "Back to Lobby" and non-hosts get "Leave Game".

---

## Ticket-won screen

| Option | Description | Selected |
|--------|-------------|----------|
| Proceed on the screen, sticky bar | Host: Next Ticket + Copy Results; non-hosts: "Waiting for host…" | ✓ |
| Keep Proceed in the HUD | | |

| Option | Description | Selected |
|--------|-------------|----------|
| As today, plus "up next" | Adds the title of the next ticket | ✓ |
| As today | | |
| As today, plus Battle Report | Per-ticket stats card | |

| Option | Description | Selected |
|--------|-------------|----------|
| Keep two names | TicketCompleteScreen (next_level) and VictoryScreen (end of session) | ✓ |
| Last ticket is the victory | Same, but stated explicitly | |

| Option | Description | Selected |
|--------|-------------|----------|
| No auto-advance, host only | | ✓ |
| Note auto-advance for later | | |

---

## Mode-neutral wording

| Option | Description | Selected |
|--------|-------------|----------|
| Neutral core + Battle slot | Shared estimation results; Battle flavour passed in as slots | ✓ |
| Extract as-is | Phase 57 makes them neutral later | |
| Mode prop now | `gameMode` prop switches the wording | |

| Option | Description | Selected |
|--------|-------------|----------|
| Share game over, neutral "Session ended" | Battle passes in the defeat art and text | ✓ |
| Battle-only | | |

| Option | Description | Selected |
|--------|-------------|----------|
| One shared ticket-result row | Used on both the ticket-complete and victory screens | ✓ |
| You decide | | |

---

## What stays around them

| Option | Description | Selected |
|--------|-------------|----------|
| No HUD; actions go in the sticky bar | Abandon moves into the ticket-complete bar with its confirm modal | ✓ |
| Keep the HUD | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Background and music controls | Victory sound still plays | ✓ |
| Background only | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Drop emotes on end screens | | ✓ |
| Show emotes as toasts | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Short fade, reduced motion respected | | ✓ |
| Instant swap | | |

**Extra (found in the scout):** the game-over screen has an estimate form that the server probably rejects. The options were "Remove it" ✓, "Make it work", and "Keep as-is".

---

## Claude's Discretion

- File locations and names beyond the three screen names; the slot API shape; whether `RotateDeviceOverlay` applies; the fade length; cleanup of the `PhaseContainer` and `phases/index.ts` leftovers.

## Deferred Ideas

- Auto-advance on the ticket-complete screen
- Making the game-over estimate actually count
- Emotes as toasts on end screens
- Boss HP versus consensus (carried over from Phase 54)
