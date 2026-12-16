---
status: partial
phase: 63-per-team-consensus
source: [63-VERIFICATION.md]
started: 2026-12-16T18:23:08Z
updated: 2026-12-16T18:23:08Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Agreement at reveal auto-advances after the team attack (SC-1, D-17)
expected: In a two-team lobby with Auto Advance on, Dev votes 5,5 and QA votes 8. After the reveal the team attack hits this ticket's boss first, and the ticket closes by itself about 15 s after the reveal as "Dev 5 + QA 8 = 13". With Auto Advance off, the screen reads "Every team agreed. The host can advance." and the ticket waits for the host.
result: [pending]

### 2. Single host pick when no team took part (D-16)
expected: After the reveal, every voter leaves or moves to Spectators while a roster member who never voted stays on a team. The host sees a single "Ticket" row, and picking 5 closes the ticket as "Dev N/A + QA N/A = 5 Story Points".
result: [pending]

### 3. Host can close a discussion that everyone left (D-16, fix 1671d2c)
expected: After the reveal, every Developer and QA player moves to Spectators or leaves. The host still sees a single "Ticket" row reading "No team is taking part in this ticket. Pick one value for the ticket:", and picking a value closes the ticket with that value as the total.
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
