---
phase: 58-throwing
plan: 05
subsystem: ui
tags: [client, state, zustand, socket, simple-mode]

requires:
  - phase: 58-throwing
    provides: "Plan 01 shared throw contract; plan 02 useAudio.playSplat"
provides:
  - "throwStore: timer-driven throws, cooldown, flip lock and announcement"
  - "throwEligibility: hasVoted and getThrowReason"
  - "throwMotion: flight, miss, stop-point and splat geometry"
  - "Three throw caps in QUALITY_BUDGETS"
  - "Listeners for simple:item_thrown and simple:throw_missed"
  - "useGameState.throwTitle"
affects: [58-10, 58-11, 58-12, 58-13]

tech-stack:
  added: []
  patterns:
    - "Animation stages are driven by store timers, never by animation callbacks"

key-files:
  created:
    - client/src/components/game/simple/table/throwStore.ts
    - client/src/components/game/simple/table/throwEligibility.ts
    - client/src/components/game/simple/table/throwMotion.ts
    - client/src/components/game/simple/table/throwStore.test.ts
    - client/src/components/game/simple/table/throwEligibility.test.ts
    - client/src/components/game/simple/table/throwMotion.test.ts
  modified:
    - client/src/lib/settings/qualitySettings.ts
    - client/src/lib/settings/qualitySettings.test.ts
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
    - client/src/lib/stores/useGameState.tsx
    - client/src/components/game/ProjectileSystem.test.tsx

key-decisions:
  - "reset() returns the store to inactive, so nothing is accepted after the table unmounts; reducedMotion is kept"
  - "Landed entries move to the end of the list, so array order is stacking order"

requirements-completed: [THROW-01, THROW-02, THROW-06, THROW-07]

completed: 2026-12-24
---

# Phase 58 Plan 05: Client throw state Summary

**A timer-driven throw store, one pure source of greyed-out reasons, tested motion geometry, per-quality caps, the two throw socket listeners and the summary title in game state.**

Nothing draws or throws yet. `requirements-completed` is copied from the plan frontmatter as the template asks; none of those requirements works in the app until plans 10 to 13 are in.

## Task Commits

1. **Task 1: Eligibility reasons and motion maths** - `3f375c4b` (feat)
2. **Task 2: Timer-driven throw store and quality caps** - `642651ba` (feat)
3. **Task 3: Socket listeners and summary title** - `266cadcf` (feat)

## Final API (for plans 10 to 13)

All four modules are in `client/src/components/game/simple/table/`.

### throwEligibility.ts

```ts
hasVoted(p: Pick<Player, 'hasSubmittedScore' | 'currentScore'>): boolean
getThrowReason({ lobby, viewer, target, flipLocked, coolingDown }: ThrowReasonInput): string | null  // null = ready
```

- `viewer` and `target` must both be entries of `lobby.players`. Never pass `useGameState.currentPlayer`.
- Reasons, first match wins: `Throwing is off`, `Cards flipping`, `Vote to throw` (not spectators), `Away`, `Still voting`, `One moment…`. `ThrowReasonInput` is exported.
- It has no input for an opt-out or the hit limit.
- It does not handle the viewer's own seat or the bench; those show no buttons at all.

### throwStore.ts

```ts
export const THROW_TIMING = { flightMs: 650, blockFlightMs: 520, blockMoveMs: 700, markMs: 900,
  missMs: 900, missMarkMs: 1500, splatHoldMs: 3000, splatFadeMs: 1000, announceMs: 3000 };

export interface ThrowEntry {
  throwId: string; kind: 'hit' | 'blocked' | 'missed'; stage: 'flight' | 'result';
  fromId: string; targetId: string; throwableId: ThrowableId; blockerClass?: AvatarClass;
  fading: boolean; landedAt?: number; spot: number;
}

useThrowStore: {
  active: boolean; reducedMotion: boolean; entries: ThrowEntry[];
  coolingDown: boolean; flipLocked: boolean; announcement: string;   // '' when silent
  setActive(on); setReducedMotion(on);
  receiveThrown(data); receiveMissed(data);   // the socket payloads
  startCooldown(); lockForFlip(); drop(throwId); reset();
}
```

What the later plans must know:

- **`reset()` also sets `active` to false** (same as `setActive(false)`). `reducedMotion` survives it. A test that calls `reset()` must call `setActive(true)` before feeding throws.
- **Nobody calls `lockForFlip` or `startCooldown` yet.** The store does not watch the phase. D-05 holds only once plan 11 calls `lockForFlip` on the change to discussion; plan 10 calls `startCooldown`.
- **Draw from `stage`, not from the reduced flag.** Over the flight cap, an entry starts at `'result'` even with full motion. That includes a miss, which then shows its miss mark for 1500 ms. A miss at `'flight'` never reaches `'result'`; it is just removed.
- An over-cap hit with full motion still fades (`fading` turns true). With reduced motion `fading` never turns true.
- Landed hits and blocks move to the end of `entries`, so array order is landing order: the newest splat is last and goes on top.
- `spot` matters only for hits; blocks and misses have 0.
- A second block replaces the first one's result when the second **lands**, not when it arrives.
- The layer must call `drop(throwId)` when the target's element is missing.
- `announcement` is set only for the viewer's own throw. The same sentence twice within 3 s does not change the text, so a screen reader would not repeat it.
- A dropped event (inactive or hidden tab) is not announced either.

### throwMotion.ts

```ts
interface Point { x: number; y: number }
interface LayerSize { width: number; height: number }
type LayerRect = Point & LayerSize
flightPath(from: Point, to: Point, layer: LayerSize, itemPx: number): { apex: Point }
missPath(from: Point, targetRect: LayerRect, layer: LayerSize, itemPx: number): { pass: Point; end: Point }
stopPoint(targetCentre: Point, from: Point, stopPx: number): Point
SPLAT_SPOTS: readonly Point[]                       // fractions of the free space
splatSpot(throwId: string, occupied: number[]): 0 | 1 | 2 | 3   // the store only
splatJitter(throwId: string): { dx: number; dy: number; flip: boolean }  // whole px, -2..2
```

- All points are where the item's **centre** goes, in px relative to the layer.
- `pass` puts the item's bottom edge 12 px above the avatar's top (UI-SPEC Surface 4). `end` is one item width past the nearer side edge, 24 px lower.
- `flightPath` clamps the apex to `y >= itemPx`. It does not use `layer`, and `missPath` does not use `from`; both are kept to match the contract.
- `stopPoint` puts the point straight above the target when the two inputs are equal.

### Elsewhere

- `QualityBudget` gained `maxThrowsInFlight`, `maxSplats`, `maxSplatsPerAvatar` (low 4/8/2, medium 8/16/3, high 12/24/3).
- `useGameState.throwTitle: ThrowTitle | null`; `setSessionSummaries(summaries, throwTitle?)`.

## Deviations from Plan

**1. [Rule 3] `ProjectileSystem.test.tsx` updated.** It builds a budget literal by hand, so it got the three new fields, as Task 2's action asks. The file is not in `files_modified`.

**2. Test-first not shown for Tasks 1 and 2.** Their tests and code were written in one step, so the tests were never seen to fail. Task 3's five new tests were run and failed before the code was written. Each task is one commit.

**3. Commit trailer.** `Claude Sonnet 5.6`, the model that wrote the commits, not the `Opus` line in the executor rules.

## Known Stubs

None.

## Not verified

- No server or browser was run. Nothing renders these modules yet.
- The listeners were tested with a mock socket, not against a real server.

## Self-Check: PASSED

- Files: the six new files and six modified files are in `git diff --stat be2894e3 266cadcf` (12 files).
- Commits: `3f375c4b`, `642651ba`, `266cadcf` are in `git log`.
- `npx vitest run client/src/components/game/simple client/src/lib/socket client/src/lib/settings`: 19 files, 376 tests passed.
- Pre-commit full suite on `266cadcf`: 205 files, 2893 passed, 3 skipped.
- `npm run check`: exit 0. `npm run lint`: exit 0 (0 errors, 70 warnings; ESLint on the new throw files and quality settings printed none). `npm run lint:names`: exit 0.
- Acceptance greps: no `optout|opt-out|allowThrows|limit` in `throwEligibility.ts`; neither pure module imports a store, React or framer-motion; 4 matches for the two event names in `eventHandlers.ts`.
