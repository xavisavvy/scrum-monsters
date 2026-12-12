# Phase 53: Estimation Extraction & Per-Ticket Timeout - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md. This log preserves the alternatives considered.

**Date:** 2026-12-12
**Phase:** 53-estimation-extraction-per-ticket-timeout
**Areas discussed:** Host timer setting, Timeout visibility & no-vote case, Mid-battle joiner, Pure refactor vs fixing oddities, Timer changed mid-round, Players leaving or switching, Duplicate host force paths

---

## Host timer setting

| Option | Description | Selected |
|--------|-------------|----------|
| It sets the timeout | One timer: the per-ticket voting timeout. Off = 3-min default; on = host's minutes. TimerDisplay shows it. | ✓ |
| Delete the setting | Remove toggle, TimerDisplay and timerSettings; fixed 3 min only. | |
| Keep both, wire the setting | Host timer and 3-min safety net as separate timers. | |

| Option | Description | Selected |
|--------|-------------|----------|
| Always a safety net | Even with the setting off, 3 min applies (FIX-05: never gated). | ✓ |
| Off means no timeout | With it off, voting waits for everyone or the host. | |

**User's choice:** The setting sets the timeout length; a 3-minute safety net always applies.

---

## Timeout visibility & no-vote case

| Option | Description | Selected |
|--------|-------------|----------|
| Only when host enabled it | Countdown shown only with the host timer on; safety net silent. | ✓ |
| Always visible | Every ticket shows a countdown. | |
| Last 30s only when off | Silent until the final 30 s of the safety net. | |

| Option | Description | Selected |
|--------|-------------|----------|
| Re-arm and keep waiting | Another timeout period; stay in voting. | ✓ |
| Reveal anyway | Go to discussion with no votes; host finalizes with any deck value. | |
| Leave as today | Stay in voting with no further timer. | |

| Option | Description | Selected |
|--------|-------------|----------|
| Keep 1-15 min choices | Server accepts only 1, 2, 3, 5, 10, 15; otherwise 3. | ✓ |
| Any positive minutes | Trust the schema as is. | |

---

## Mid-battle joiner

| Option | Description | Selected |
|--------|-------------|----------|
| Vote on current ticket | Joins as a voter; counts toward "everyone voted". | ✓ |
| Sit out this ticket | Doesn't count until the next ticket. | |
| Join as spectator | Lands on Spectators mid-round. | |

| Option | Description | Selected |
|--------|-------------|----------|
| Watch until next ticket | A joiner during reveal/discussion has no discussion vote. | ✓ |
| Can cast a discussion vote | May vote in discussion and count toward consensus. | |

---

## Pure refactor vs fixing oddities

| Option | Description | Selected |
|--------|-------------|----------|
| Keep as is | Voting rules (all / all connected / 75% after 30 s) unchanged. | ✓ |
| Revisit the 75% rule | Open it for change in this phase. | |

| Option | Description | Selected |
|--------|-------------|----------|
| Stop combat at reveal | Combat loops stop when voting ends. | ✓ |
| Record it, fix later | Keep the move pure; log for Phase 62. | |

| Option | Description | Selected |
|--------|-------------|----------|
| Fix if in moved code | Fix bugs inside the extracted code, each with a test and commit. | ✓ |
| Log only | Behavior-identical except ESTM-02/05/06. | |

---

## Timer changed mid-round

| Option | Description | Selected |
|--------|-------------|----------|
| Applies from next ticket | Running countdown untouched. | ✓ |
| Restart countdown now | Restart with the new length. | |
| Recompute from round start | New length from when voting began. | |

---

## Players leaving or switching

| Option | Description | Selected |
|--------|-------------|----------|
| Advance to reveal now | Re-check completion on leave/team switch. | ✓ |
| Wait for timeout | Completion only re-checks on a vote. | |

| Option | Description | Selected |
|--------|-------------|----------|
| Drop it | A voter who switches to Spectators loses the vote; vote XP kept. | ✓ |
| Keep it | Vote still revealed and counted. | |

---

## Duplicate host force paths

| Option | Description | Selected |
|--------|-------------|----------|
| One path, ≥1 vote | Keep the live force_reveal; delete forceVotingProgression and forceReveal. | ✓ |
| Allow with zero votes | Host can reveal an empty round. | |

---

## Claude's Discretion

- EstimationManager internal API, stale-timer guard mechanism, file split
- Where the reveal-cascade emission lives (wire events and order unchanged)
- Plan/commit sizing within the flow-by-flow cut
- Folding `force_reveal`'s duplicated "teams agree" logic into the manager

## Deferred Ideas

- Revisiting the 75% / 30-second majority rule
- Bugs outside the moved estimation code → Phase 62
