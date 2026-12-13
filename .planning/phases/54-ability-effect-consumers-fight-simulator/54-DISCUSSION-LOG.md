# Phase 54: Ability-Effect Consumers & Fight Simulator - Discussion Log

> **Audit trail only.** Do not use this log as input to planning, research or execution agents.
> The decisions are in CONTEXT.md. This log keeps the alternatives that were considered.

**Date:** 2026-12-12
**Phase:** 54-ability-effect-consumers-fight-simulator
**Areas discussed:** Effect strength numbers, Shield stacking rule, How effects look in-game, Simulator shape & balance band

---

## Effect strength numbers

| Question | Options presented | Selected |
|----------|-------------------|----------|
| Crit: who/how hard | Only under buff 40% x2; Base 5% + buff 40% x2; Only under buff 40% x1.5; You decide | Only under buff, 40%, x2 |
| Dodge chance | 50% per hit; Dodges next 1-2 hits; 75% per hit; You decide | 50% per hit |
| Time Warp | 30% new casts only; 30% + shrink running; 50% new casts only; You decide | 30% shorter, new casts only |
| Aura of Dread slow | +40% interval; +25%; +60%; You decide | +40% attack interval |
| Crit scope | Basic + abilities; Basic only; Abilities only | Basic attacks + damage abilities |
| Dodge scope | Every damage source; Boss attacks only | Every damage source |
| Same effect twice | Refresh, don't stack; Stack with a cap | Refresh, don't stack |

## Shield stacking rule

| Question | Options presented | Selected |
|----------|-------------------|----------|
| Holy Shield + Divine Intervention | Layers, both absorb; Keep bigger + refresh timer; Keep bigger as-is | Layers: both absorb |
| Cap | One layer per source, no cap; Hard cap (~80); N/A | One layer per source, no cap |
| Shield UI | One total + existing BLOCKED popup; Show each layer | One total, existing BLOCKED popup |

## How effects look in-game

| Question | Options presented | Selected |
|----------|-------------------|----------|
| Crit look | Bigger gold number + CRIT!; Same number + shake; Gold number only | Bigger gold number + "CRIT!" |
| Dodge look | DODGE popup; Popup + sidestep animation | "DODGE" popup over the avatar |
| Slow look | Status icon by boss HP bar; Tint boss sprite; Nothing extra | Status icon by boss HP bar |
| Buff icons | Icon row under each avatar; Own ability bar only; Not this phase | Small icon row under each avatar |
| Tooltips | Real effect for all; Only the changed ones; Leave copy | Yes, state the real effect (all abilities) |

## Simulator shape & balance band

| Question | Options presented | Selected |
|----------|-------------------|----------|
| Engine | Drive real managers; Separate math model | Drive the real managers |
| Simulated players | Fixed mixes, abilities on cooldown; Also solo-stacked classes; You decide | Fixed party mixes, abilities on cooldown |
| Balance band | 60-150s / <10% wipes; 45-90s / <5%; Report only; You decide | 60-150s to kill, wipes under 10% |
| Usage | npm script + determinism & band test in CI; Determinism-only test; Script only | npm script + determinism test in CI (band enforced) |
| Tuning scope | Effect values + boss HP/damage; Effect values only; Anything incl. patterns | Effect values + boss HP/damage |

## Claude's Discretion

- Simulated player attack rate and the exact party mixes
- EffectStore extraction shape and the read interfaces
- Icon art and placement for buffs and the Slowed indicator
- Report format

## Deferred Ideas

- None. (Shrinking already-running cooldowns under Time Warp was rejected for now.)
