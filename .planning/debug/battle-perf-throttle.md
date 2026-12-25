---
status: diagnosed
trigger: "Diagnose why a 10-bot battle is still slow under CPU throttle after 55.1 plans 01-10, why Low ~= High, and why WebGL context loss appears in battle"
created: 2026-12-15
updated: 2026-12-15
---

## Current Focus

hypothesis: confirmed — (1) whole-tree React re-render per useGameState change (GamePage/CheatMenu selector-less subscriptions), (2) :root hue-cycle animation of an inherited registered custom property forces full style recalc every frame, (3) Low gates neither; WebGL loss is R3F's own forceContextLoss at TavernScene unmount
test: done (CPU profiles Low/High, in-page origin attribution, store-change probe, CSS A/B, unthrottled context-loss repro)
expecting: n/a
next_action: hand diagnosis to caller; fixes listed in .planning/phases/55.1-live-playtest-fixes/55.1-PERF-TRACE.md (F1-F10)

## Symptoms

expected: Low quality sheds main-thread work; battle at 4x reaches playable fps
actual: ~4 fps on Low at 4x, ~155 ms script/frame, ~8.3 s style recalc per 30 s, Low ~= Auto ~= High
errors: WebGL "context lost ... not restored after 5000 ms" once per run in battle
reproduction: npx tsx scripts/perf/throttled-battle.ts --cpu 4 --players 10 --quality low (dev server)
started: present in baseline and after plans 01-10

## Eliminated

- hypothesis: battle WebGL loss is GPU/throttle pressure on a battle canvas
  evidence: 0 canvases in battle; loss logged in the unthrottled "begin battle" step; reproduced with no throttle at all
  timestamp: 2026-12-15
- hypothesis: quality-budgeted work (projectiles, sprite clock, particles) dominates battle cost
  evidence: ProjectileSystem 0.8-0.9 %, useSpriteAnimation 0.3 % of samples; Low and High profiles identical within 0.4 pt
  timestamp: 2026-12-15
- hypothesis: useWebSocket/useAudio store churn triggers GamePage re-renders
  evidence: store probe saw 0 notifications from either during battle; only useGameState (~40/s)
  timestamp: 2026-12-15

## Evidence

- timestamp: 2026-12-15
  checked: CPU profile battle window, Low and High (4x, dev)
  found: React work 61 % of samples (render 40, passive 16, mutation/layout 5); dev-only instrumentation 23-34 %; top client file PlayerCharacter ~5 %; Low == High
  implication: cost is reconciler volume, independent of quality
- timestamp: 2026-12-15
  checked: in-page commit attribution (last 5 s)
  found: update origin GamePage + CheatMenu in 100 % of commits; ~60 component types / ~250 instances per commit
  implication: every commit re-renders the whole battle tree
- timestamp: 2026-12-15
  checked: zustand store-change probe (dev modules imported in page)
  found: useGameState 1211 notifications / 30 s (currentLobby 475, currentBoss 439, attackAnimations 197, pendingDamageEvents 100)
  implication: GamePage's selector-less useGameState() is the trigger
- timestamp: 2026-12-15
  checked: document.getAnimations + CSS A/B with :root{animation:none}
  found: hue-cycle on html; disabling it cut battle style 7.8-8.2 s -> 0.87-0.99 s, fps 3-5 -> 5-6; no CSS reads html[data-animations]
  implication: root inherited custom-property animation = ~25 % of main thread, not gated by Low/Reduced
- timestamp: 2026-12-15
  checked: lobby->battle->abandon->lobby->battle, unthrottled, High
  found: one "[webgl] context lost" per Lobby unmount; loss count 2 after second battle -> quality forced to low/reduced (persisted)
  implication: R3F forceContextLoss on unmount is miscounted as a real loss

## Resolution

root_cause: see Current Focus; full write-up in .planning/phases/55.1-live-playtest-fixes/55.1-PERF-TRACE.md
fix: (diagnose only)
verification: n/a
files_changed: []
