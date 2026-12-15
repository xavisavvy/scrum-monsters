# Phase 63: Per-team Consensus - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-15
**Phase:** 63-per-team-consensus
**Areas discussed:** Combined ticket value, Host finalize on a split, What the screens show, Partial agreement and the old rule

**Todo folded:** "Make it clear what the discussion Finalize buttons set" (user chose to fold it in).

---

## Combined ticket value

| Option | Description | Selected |
|--------|-------------|----------|
| Sum: 5 + 8 = 13 | Dev effort plus QA sub-task; 5/5 becomes 10 | ✓ |
| Developers' value only | QA recorded and shown, not added | |
| No single number | Show Dev and QA totals separately everywhere | |

| Option | Description | Selected |
|--------|-------------|----------|
| Accuracy vs. own team's value | A QA 8 on a QA 8 is 100% | ✓ |
| Accuracy vs. combined number | Today's behaviour; breaks under a sum | |

---

## Host finalize on a split

| Option | Description | Selected |
|--------|-------------|----------|
| Pick a value per split team | Agreed team locked; host picks only for split teams | ✓ |
| Pick per team, can override | Host may replace an agreed team's value | |
| One value for the ticket | Today's behaviour | |

| Option | Description | Selected |
|--------|-------------|----------|
| Only that team's votes | e.g. QA 5 and 8 | ✓ |
| Any card on the deck | | |

| Option | Description | Selected |
|--------|-------------|----------|
| All-"?" team: host picks any deck value | Today's escape hatch, per team | ✓ |
| All-"?" team: record no value | N/A, adds nothing, doesn't block | |

| Option | Description | Selected |
|--------|-------------|----------|
| Team rows + one Finalize button | "Finalize ticket: 3 + 5 = 8" | ✓ |
| Instant buttons per team | Closes when every team has a value | |

---

## What the screens show

| Option | Description | Selected |
|--------|-------------|----------|
| "Dev 5 + QA 8 = 13 SP" line | Replaces "Final Score: N" | ✓ |
| Just the total | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Keep Copy Results format, Z = sum | Phase 55 D-08 format unchanged | ✓ |
| Change to "Dev X + QA Y = Z" | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Per-team "Agreed: 3" / "Split" badge in discussion | | ✓ |
| No change | | |

| Option | Description | Selected |
|--------|-------------|----------|
| One-team lobby: hide missing team's block | | ✓ |
| Show it as N/A | Today's look | |

---

## Partial agreement and the old rule

| Option | Description | Selected |
|--------|-------------|----------|
| Advance Now disabled until all teams agree | Host uses per-team finalize on a split | ✓ |
| Always enabled | Prompts for the split team's value | |

| Option | Description | Selected |
|--------|-------------|----------|
| No setting for the old "must match" rule | One-team lobbies cover it | ✓ |
| Add it, off by default | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Team with no votes at all: skip it | N/A, adds 0, doesn't block | ✓ |
| Treat it like all "?" | Host must pick | |

---

## Claude's Discretion

- Badge styling, finalize-row copy and placement within the Phase 55 UI-SPEC conventions
- `hostFinalize` / `closeTicket` signature for per-team picks
- Removing the client's duplicate agreement check in `Discussion.tsx`
- Keeping consensus rewards exactly once from the per-team reveal rule

## Deferred Ideas

None.
