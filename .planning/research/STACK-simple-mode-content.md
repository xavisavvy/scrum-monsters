# Stack Research: v6.1 Simple Mode & Content Expansion

**Domain:** Real-time multiplayer scrum poker, 3D/2D tavern, JRPG boss content
**Researched:** 2026-12-11
**Confidence:** MEDIUM-HIGH. Package versions and code facts come from package.json and the source (HIGH). API-level claims about framer-motion, drei and R3F come from training knowledge and were not re-checked against Context7 (MEDIUM). Validate in a spike before committing the phase plan.

## Verdict

**Add zero new runtime dependencies.** Everything needed is already installed, and the right tool for each job is mostly not the R3F one.

## Key Finding That Changes the Question

The "3D tavern" is not a 3D scene for avatars. In the code:
- `client/src/components/game/TavernScene.tsx` is a purely decorative R3F `<Canvas>` (50 floating particle points, `PerformanceMonitor`, WebGL-context-loss remount logic). It renders no avatars.
- `LobbyAvatar.tsx`, `Lobby.tsx` and `PlayerCharacter.tsx` draw avatars as **DOM 2D sprites** (`SpriteRenderer`, `useSpriteAnimation`) positioned by an x coordinate plus jump height.
- The canvas is documented as "purely decorative", with a resilience policy of dropping it after `MAX_CONTEXT_REMOUNTS`.

Consequence: seating avatars "in R3F" would need 3D avatar models or billboarded sprite planes that do not exist. It would also put gameplay-critical UI (cards, hits) on a layer the app already treats as droppable. **Recommendation: build the round table, seats, cards and projectiles in the DOM layer (React + framer-motion + CSS 3D transforms) and keep R3F as ambience** (optionally a table-top glow or lamp light). If the team wants a true 3D table anyway, see "If a true 3D table is required" below.

## Recommended Stack (all already in package.json)

### Core Technologies

| Technology | Installed Version | Purpose for v6.1 | Why Recommended |
|------------|-------------------|------------------|-----------------|
| framer-motion | ^15.0.2 | Card play (slide to the seat's spot on the table), flip (`rotateY` 0 to 180 with `transformStyle: preserve-3d` and `backfaceVisibility: hidden` faces), thrown-item arcs, splat fade-out, seat enter | Already used in 11 components. Keyframe arrays plus `times` and `ease` give a parabola for an arc with no physics. `AnimatePresence` handles splat lifetime and card mount/unmount. Respects `useReducedMotion` for accessibility. |
| React 19 + Zustand 5 | ~19.3.1 / ^5.1.0 | Table state (cards played, revealed, active projectiles, splats, "most thrown at" counts) in the existing `useGameStore` | Same pattern as the existing stores. Projectiles and splats are transient client state driven by socket events. |
| Socket.IO (typed contract in `shared/gameEvents.ts`) | ^4.8.4 | `simple:throw` (client to server), `simple:thrown` and `simple:stats` (server to clients), `simple:mode_changed` | Server stays authoritative for the throw record, the rate limit and the "most thrown at" tally. Clients only animate. Follow the existing rule: define the interface, add the handler, then emit and listen. |
| Existing EventBus managers (SessionManager, EstimationManager) | n/a | Simple-mode flag lives in session settings. A thin `TableManager` (or an `EstimationManager` extension) holds throw counts. | Matches the v6.0 manager architecture. Voting XP already flows through EstimationManager and ProgressionManager, so Simple mode only needs a "skip combat XP" gate. |
| Typed `Record<Union, ...>` registries (v6.0) | n/a | New bosses, class, abilities, items and throwable types (mug, tomato) as registry entries | The compiler enforces exhaustiveness. Add new union members and the TS errors list every missing registry entry. |

### Supporting Libraries (already installed, use only where noted)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| gsap | ^3.15.1 | Already used in `CountdownOverlay.tsx` | Only if a multi-step choreography (throw wind-up, arc, impact shake, splat) becomes painful as framer-motion variants. The license-check script excludes gsap, so keep it a last resort. Do not use it for simple tweens. |
| howler | ^2.2.4 | Throw "whoosh" and splat sound, card flip sound | Reuse the existing sound-effects layer. Add sprite entries, not a new library. |
| @react-three/drei | ^10.7.9 | Optional: `Billboard`, `Instances`, `Decal` if a 3D table is built | Only used today for `PerformanceMonitor`. Not needed for the DOM approach. |
| three | ^0.187.0 | Already present | No change. |
| react-confetti | ^6.4.0 | Already present | Optional reuse for a "consensus reached" burst at the table. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Vitest + happy-dom | Test pure arc and layout math (seat angles, parabola keyframes), the throw reducer, and the registry exhaustiveness tests | Keep geometry helpers as pure functions in `client/src/lib/` so they test without a DOM or WebGL. |
| Playwright (`e2e/visual`) | Visual snapshot of the table (cards face-down, then revealed) | Disable animations in snapshots (existing visual-regression pattern). Mask the splat time-dependence. |

## Implementation Patterns (what to build, with what)

### Seated avatars at a round table (DOM)
- Compute seat positions as `angle = 2*PI*i/n` on an ellipse (`x = cx + rx*cos`, `y = cy + ry*sin`) in a pure helper. Render the table as a CSS ellipse or an SVG, and place the existing `SpriteRenderer` at each seat with a "sit" or "idle" animation.
- Reuse `LobbyAvatar` with a `seat` position prop rather than free-roam x movement. Do not run `useLobbyMovement` in Simple mode.
- Fixed 8 to 12 seat layouts are fine. Beyond the cap, use the existing spectator handling.

### Card placement and flip
- Each seat has a card slot on the table. Play: `motion.div` animates from the player's hand or avatar to the slot (layout position via `animate`, not `layoutId` across containers unless it proves simple). Face-down is the default.
- Flip on `estimation:revealed` using `rotateY: 0 -> 180`, a front and back face with `backface-visibility: hidden`, and a `perspective` on the table container. Stagger reveals by seat index using the `delay` transition option.
- This works with the existing fine-grained `estimation:*` events. No new library.

### Thrown projectile arcs and splat decals
- Server validates and broadcasts `{ fromId, toId, itemType, id, ts }`. Clients animate with framer-motion keyframes: `x` linear, `y` as `[y0, apex, y1]` with `times: [0, 0.5, 1]` and `ease: ['easeOut', 'easeIn']`. Add `rotate` for tumble.
- On `onAnimationComplete`, add a splat entry to a store (id, target seat, type, expiry) and show a `motion.div` with a CSS radial-gradient or a small SVG stain, removed after a few seconds with `AnimatePresence`. Cap concurrent splats per target (for example 3) to bound DOM nodes.
- "Most thrown at" is a server-side counter per player, reset per lobby session, included in the session summary.
- The arc is deterministic from the endpoints, so no simulation state needs syncing and late joiners lose nothing important.

## Installation

```bash
# Nothing to install.
# Optional, only if the cleanup below is accepted:
npm uninstall matter-js
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| DOM + framer-motion table | R3F 3D table with billboard sprites | If the product wants camera perspective, 3D lighting on the table, or the lobby to become fully 3D. Costs: seats become 3D positions, sprites become `<Billboard>` textured planes, and the cards become meshes. Gameplay would then depend on WebGL, which the app currently treats as droppable. |
| framer-motion keyframe arcs | Parabola computed in `useFrame` (R3F) | Only inside a 3D scene. Use a pure `position(t)` function with a precomputed apex, never a solver. |
| CSS/SVG splat elements | drei `<Decal>` projected onto a mesh | Only if avatars are 3D meshes. A decal needs a mesh surface to project onto, and the avatars are flat DOM sprites. |
| Server-recorded throws, client-side visuals | Shared physics simulation | Never, for this feature (see below). |

## What NOT to Add (and why)

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| A physics engine (`@react-three/rapier`, cannon-es, `@dimforge/rapier3d`, ammo.js) | The spec is a short, deterministic toss with a stain. Physics brings WASM payload (rapier is roughly 1 MB or more), non-determinism across clients, and the v6.0 "Out of Scope" rule already excludes player collision physics in the lobby. | A closed-form parabola via keyframes. |
| matter-js (already in package.json) | It is **declared but unused**: grep finds it only in package.json, the lockfile and `.planning/codebase/STACK.md`, with no source imports. Do not start using it for arcs. It is 2D rigid body physics for a problem that has none. | Remove it (`npm uninstall matter-js`) as small debt, or leave it, but do not build on it. |
| pixi.js, ogl, meshline for splats and trails | Already installed, but a second renderer or context for a few-second stain is heavy. Extra WebGL contexts also worsen the context-loss issues the app already guards against. | DOM or SVG elements. |
| A new particle or VFX library (three-nebula, tsparticles, `@react-three/postprocessing`) | Light, playful effects only; the spec does not need particles. | A few animated emoji or SVG fragments on impact. |
| Zustand middleware or a new state library | Table state is small and transient. | The existing `useGameStore`, or a small dedicated store following existing store conventions. |
| `@react-spring/three` or `react-three-a11y` | Duplicates framer-motion. | framer-motion. |
| A game engine or boss-AI library (behavior trees, XState) for the new bosses | The existing bosses use hand-rolled state machines in the server managers. Two more bosses do not justify a dependency, and a new pattern would split the codebase in two. | Copy the existing boss AI pattern, extend the typed boss registry, and add table-driven tests per state transition. |
| Sprite-sheet or atlas tooling (TexturePacker, Aseprite pipelines as dependencies) | New class and boss art is an asset, not a runtime dependency. | Whatever the existing `SpriteRenderer` and sprite config consume. Follow the current asset format. |
| Mounting avatars or cards into the R3F Canvas "for consistency" | The canvas is a decorative, droppable layer (see `MAX_CONTEXT_REMOUNTS`). Gameplay UI must not die with a lost WebGL context. | DOM overlay above the canvas. |

## New Combat Content (bosses, class, abilities, items, boss reanimation)

No new stack. This is registry and manager work:
- **Bosses:** add union members and registry entries (the compiler reports every missing site). Each boss gets its own AI state machine in the CombatManager pattern. Test with Vitest using fake timers and seeded RNG.
- **Class:** add to the avatar class union and registry. Add abilities, combos (2-class only, per Out of Scope) and ClassMasteryManager tiers. Reuse `AbilityButton` and the effect registry.
- **Items:** keep them session-scoped (persistent inventory is Out of Scope). Throwables in Simple mode should share the item registry type with combat items but live in a separate "throwable" category so Battle-mode items are not affected.
- **Spectators reanimating a defeated boss:** a socket event plus a CombatManager transition (defeated to revived with reduced HP). The existing event contract and the "dual-boss-hp revive" deferred item overlap. Resolve that debt in the same phase, since both touch boss HP state.
- **Sprites:** one more sprite sheet per boss and class through the existing `SpriteRenderer`. No tooling changes.

## If a true 3D table is required (not recommended)

Use only what is installed:
- `@react-three/fiber` ^9.8.2, `@react-three/drei` ^10.7.9 (`Billboard`, `useTexture`, `Text` for card faces) and `three` ^0.187.0.
- Cards as a `<mesh>` with a `planeGeometry` pair (front and back, offset slightly). Flip via `useFrame` lerp or `framer-motion-3d`-style manual interpolation. Note that `framer-motion-3d` is deprecated or unmaintained, and the stack should not take it on (LOW confidence; verify before relying on this claim).
- Instanced splats with `<Instances>` from drei, pooled to a fixed cap.
- Add an R3F-specific Playwright check for WebGL, and keep the existing context-loss resilience.
- Expect two to three times the effort of the DOM approach, plus a mobile performance risk on the D-pad layouts.

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| @react-three/fiber ^9.8.2 | React ~19.3.1, three ^0.187.0 | R3F v9 pairs with React 19. The existing code already uses the v9 `bufferAttribute args` form. |
| @react-three/drei ^10.7.9 | fiber ^9 | Matches. |
| framer-motion ^15.0.2 | React 19 | Already in use. Note the package may now ship under the `motion` name upstream, but the existing import path works, so do not migrate it in this milestone. |
| `three` override (`"three": "$three"`) | all | The package.json override pins one three copy. Do not install any package that brings its own three. |

**Stale doc warning:** `.planning/codebase/STACK.md` lists fiber 8.18.0 and drei 9.122.0. package.json says fiber ^9.8.2 and drei ^10.7.9. Treat package.json as the truth and refresh that doc.

## Sources

- `C:\Users\Preston\git\ScrumMonsters\package.json` (versions; HIGH)
- `client/src/components/game/TavernScene.tsx`, `LobbyAvatar.tsx`, `Lobby.tsx` (R3F is decorative, avatars are DOM sprites; HIGH)
- Grep of `client/src` imports for matter-js, gsap, meshline, ogl, pixi.js, drei (matter-js unused; only `PerformanceMonitor` from drei and `gsap` in `CountdownOverlay` are used; HIGH)
- `.planning/PROJECT.md` Current Milestone and Out of Scope (HIGH)
- framer-motion keyframe, `preserve-3d` flip and `AnimatePresence` behavior, plus drei component names: training knowledge, not re-verified against Context7 in this pass (MEDIUM)

---
*Stack research for: v6.1 Simple Mode & Content Expansion*
*Researched: 2026-12-11*
