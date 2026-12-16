---
created: 2026-12-14T18:40:00.000Z
title: Investigate WebGL context losses (13 unrecovered in one game)
area: ui
files:
  - server/metrics.ts
---

## Problem

During the live prod game on 2026-12-14 (about 12 players), clients reported
**13 WebGL context losses, all `recovered="false"`**
(`scrummonsters_webgl_context_loss_total` went from 1 to 14, through
`POST /api/telemetry/webgl-context-loss`). Players described the game as "a
little laggy". The server stayed at 1-2% CPU and about 120MB of memory, so the
lag was on the client side, and losing the 3D canvas is the strongest client
signal we have.

The likely load factors: many players and sprites on screen, effects
(afterimages, spells, projectiles: 1,770 `player_projectile_fired`), and
lobby-position fan-out (about 33k `lobby_player_pos` sent for about 12k
received). Some machines may be weak laptops or integrated GPUs.

## Solution

TBD:
1. Find the client code that sends `webgl-context-loss` and the R3F canvas
   setup. Add `webglcontextrestored` handling, and remount or recover the
   canvas so a loss doesn't stay broken for the rest of the session (the
   counter says none recovered).
2. Send more detail with the report (GPU renderer string through
   `WEBGL_debug_renderer_info` if available, player count, phase, device
   memory) to find which devices and scenes cause it.
3. Profile a 12-player battle: texture and geometry leaks (undisposed on
   unmount), particle counts, canvas DPR. Consider capping DPR and the effect
   count on low-end devices.
4. Make sure key UI that isn't 3D (the boss HP bar, votes) does not depend on
   the canvas.
