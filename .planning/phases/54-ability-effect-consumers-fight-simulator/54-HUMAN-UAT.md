---
status: partial
phase: 54-ability-effect-consumers-fight-simulator
source: [54-VERIFICATION.md]
started: 2026-12-13T07:16:41Z
updated: 2026-12-13T07:16:41Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Crit popup seen by every player
expected: With a crit-boost ability active (Eagle Eye), some ability hits show a gold "CRIT! N" popup over the boss with doubled damage, on the caster's client and on a second client.
result: [pending]

### 2. DODGE popup on a dodge-buffed player
expected: With Shadow Step active, some boss hits on that player show "DODGE" over their avatar and their HP does not drop for that hit.
result: [pending]

### 3. Cooldown and buff ring drain with Time Warp
expected: With Time Warp active, ability cooldowns are shorter, the on-screen cooldown matches the server, and the buff icon ring under the avatar drains over the buff's real duration.
result: [pending]

### 4. Aura of Dread slows the boss
expected: After Aura of Dread, a "Slowed Ns" chip appears beside the boss health bar, boss attacks come visibly less often, and the chip clears when the effect expires.
result: [pending]

### 5. Boss difficulty feel after tuning
expected: With bosses at 5.8x HP and attack damage at ~12% of the old values (plus unchanged 2-4 client projectile hits), a 2-5 player fight lasts roughly 1-2.5 minutes and feels neither trivial nor punishing.
result: [pending]

## Summary

total: 5
passed: 0
issues: 0
pending: 5
skipped: 0
blocked: 0

## Gaps
