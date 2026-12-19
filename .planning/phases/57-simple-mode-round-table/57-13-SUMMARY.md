---
phase: 57-simple-mode-round-table
plan: 13
subsystem: ui
tags: [simple-mode, layout, geometry, mobile, gap-closure]
requirements-completed: [SIMPLE-11, SIMPLE-03]
key-files:
  modified:
    - client/src/components/game/simple/table/tableGeometry.ts
    - client/src/components/game/simple/table/tableGeometry.test.ts
    - client/src/components/game/simple/table/TableSeat.tsx
    - client/src/components/game/simple/table/tablePrimitives.test.tsx
metrics:
  tasks: 2
  completed: 2026-12-19
---

# Phase 57 Plan 13: Seat geometry rework Summary

Seat geometry now passes a drawn-box test (avatar, name row, card, host actions button) for 32 seats per team on both teams at all eight real viewport sizes. The test replaces the old centre-distance check.

## Commits
- 202a8fb5 feat(ui): seat drawn-box model (`getSeatRects`, `SEAT_METRICS`, `getTableExtentPct`, `TABLE_TOP_CLEARANCE_PX`, `CENTRE_TEXT_BOX_PX`, `getSeatSize`) and TableSeat reading `SEAT_METRICS`, seat root gets `pointer-events-auto`.
- f82f0890 fix(ui): geometry rework plus the scenario test. RED was confirmed first (16 scenario failures on the old geometry), then fixed in the same commit.

## Final constants
- Portrait: one column per side for every index, x = 4 / 96, y = 15 + 14 * i; ring 0 for 0..5, ring 1 for 6+. The x = -10/110 stool column and the 3-per-row grid are gone.
- Wide stools (index 6+), below the oval: colX [3, 18, 33], startY 117, stepY 21, ring = 1 + row.
- Compact stools: colX [5, 29], startY 122, stepY 25.
- Compact rim levers chosen (found with a scratchpad search): rim half-span 64 degrees (wide stays 70), COMPACT_INSET 0.9 (was 0.95, rim seats only), card dx 38 and dy -2, nameplate max 56 px (was 72), host actions button moved to 'avatar-side' (outer side of the avatar) instead of the row end.
- ROW_TAIL_PCT portrait 8 / compact 14 / wide 11, PORTRAIT_OVAL_MIN_PCT 50 (as the plan suggested; the extent test passes with them).
- LANDSCAPE_WIDE_MIN_PX unchanged (576). A solution exists at the 528 px box, so no layout falls back; a test confirms a 667x375 phone (container 619) gets the wide oval.

## Deviations from Plan
1. **Named deviation from D-04/D-34 wording:** stools are rows below the oval, not an outer ring of stools. Rings above and beside the table collided with the team labels and the side gutter, as the plan anticipated. 57-19 should ask the user to confirm the layout.
2. `getSeatRects` takes no `team` argument. The seat's position already carries the mirror and the card side comes from its angle, so a team parameter would be unused.
3. Compact rim at the 528 px box passes only with zero clearance: the compact rim is cramped (no lever set leaves a 1 px gap there). It passes at the test's 0.5 px tolerance, and with margin at 571 and 672 px. Worth a look in the 57-18 browser check at 608x360.
4. Compact nameplates are capped at 56 px (long names truncate sooner). The compact scenarios in the test use 56 px as the worst-case width. The portrait worst case is still 72 px (64 px under 361 px).
5. The old compact test (all seats pulled by 0.95) no longer holds, since compact rim angles changed. It now checks that compact rim seats stay ring 0 on their own half.

## Known Stubs
None.

## Threat Flags
None. `sanitizeIndex` still guards every formula; the finiteness test covers 0..63 plus NaN/Infinity/negative input.

## Verification
`npx vitest run client/src/components/game/simple/` 162 passed; `npm run check` and `npm run lint:names` pass. Pre-commit hook ran the full suite on both commits. Real-browser proof is 57-18.

## Self-Check: PASSED
