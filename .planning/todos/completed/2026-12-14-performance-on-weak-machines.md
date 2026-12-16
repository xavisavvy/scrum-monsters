---
created: 2026-12-14T18:45:00.000Z
title: "HIGH PRIORITY: Stop the game choking weaker machines (FPS cap, quality settings, projectile budget)"
area: ui
priority: high
files:
  - client/src/components/game/ProjectileSystem.tsx
  - client/src/components/game/TavernScene.tsx:73-105
  - client/src/components/game/MagicEffect.tsx:25-96
  - client/src/components/game/Lobby.tsx:218-313
  - client/src/lib/hooks/useLobbyMovement.ts
---

## Problem

**The user called this a big issue to fix.** In the live prod game on
2026-12-14 (about 12 players), several players on weaker machines said the
game "chokes their computer". The same session had 13 unrecovered WebGL
context losses (separate todo: `2026-12-14-webgl-context-loss-in-live-game.md`),
and the server stayed at 1-2% CPU, so the cost is entirely client-side.

What a first look at the code shows:
- **Projectiles are DOM nodes re-rendered by React on every animation
  frame.** `ProjectileSystem.tsx` keeps them in `useState` and calls
  `setAnimatedProjectiles(prev => prev.map(...))` in a rAF loop. With many
  projectiles in flight that is a React reconcile every frame. Each one also
  has a CSS `filter: drop-shadow(...)`, which is expensive to paint. The
  session fired 1,770 `player_projectile_fired` across about 12 clients, and
  there is no cap on how many are alive at once.
- **Lobby movement** runs a 16ms `setInterval` with `setState` (position,
  afterimages, screen shake) plus a separate rAF jump loop, and every remote
  `lobby_player_pos` (about 33k fanned out that session) triggers another
  `setPlayerPositions`. That is a lot of React state churn per second on every
  client.
- **Afterimages** add to React state at the movement-tick rate, with a 50ms
  cleanup interval.
- **The canvas:** only `TavernScene` uses `PerformanceMonitor`, and that only
  lowers DPR to 1 (starting at up to 2). There is no FPS cap, no
  `frameloop="demand"`, and no quality setting. `MagicEffect` particle counts
  (8-20 per effect) are fixed.

## Solution

TBD. Likely parts, roughly in order of payoff:
1. **Quality setting** (Low / Medium / High, or Auto), saved per browser and
   kept with the planned volume setting
   (`2026-12-14-volume-control-setting.md`). Auto picks a starting level
   from `navigator.hardwareConcurrency`, `deviceMemory`, and the GPU renderer
   string, then steps down when FPS drops (`PerformanceMonitor` /
   `onDecline`).
2. **Projectile budget:** cap the number on screen (e.g. Low 10 / Medium 25 /
   High 60). Drop or merge the oldest ones and skip remote players' cosmetic
   projectiles first. Move the animation out of React state (refs plus direct
   transform writes, or a single canvas or instanced-mesh layer), and remove
   `drop-shadow` on Low.
3. **FPS cap:** cap rendering at 30 FPS on Low (R3F
   `frameloop="demand"` plus a throttled `invalidate`, or skip frames in
   `useFrame`). Throttle the DOM rAF loops (projectiles, jump arc) on Low too.
4. **Cut React churn:** batch remote position updates once per frame instead
   of a `setState` per socket message. Run the movement tick on rAF instead of
   a 16ms interval (this also helps the walk+jump smoothing todo). On Low,
   reduce or disable afterimages and screen shake.
5. **Particles:** scale `MagicEffect.particleCount` by quality level.
6. **Measure before and after:** throttle the CPU 4-6x in Chrome DevTools
   during a 10+ player battle (use the load-test harness or several browser
   tabs), and record FPS and main-thread time per frame.

Related todos: the WebGL context loss todo, the walk+jump smoothing todo, the
stuck afterimages todo, and the volume control todo (they share a settings
panel).
