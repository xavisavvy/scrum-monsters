# Project Milestones: ScrumMonsters

## v6.0 Maintainability & Extensibility (Shipped: 2026-12-11)

**Delivered:** Paid down the structural debt found by the 2026-06-21 adversarial review council, without regressing performance. Adding a socket event, avatar class, boss, ability or spell is now a compile-checked, mostly single-file change; core server logic is reachable by unit tests; each piece of game state has one owner; and the two client god components are split along verified seams.

**Phases completed:** 47-52 (6 phases, 26 plans; Phase 52 includes 6 UAT gap-closure plans)

**Key accomplishments:**
- Ability effects and registries: every buff/shield/debuff ability now applies; class and boss data live in `Record<Union, ...>` registries, so a missing entry is a `tsc` error (fixed the live golem-AI sprite mismatch) (Phase 47)
- Testability seams: constructable `GameStateManager`, a first-class `damageInterceptor` in place of a runtime monkey-patch, a `wireDomains` factory and mock-socket handler tests (Phase 48)
- Single sources of truth: `teams[]` derived from players, CombatManager owns boss HP, field-scoped Zustand selectors with a render-count guardrail (Phase 49)
- GameState to domain-manager migration: dead duplicate methods removed, revival moved into CombatManager (two 100ms watchdogs gone), `session:host_transferred` event (Phase 50)
- Event contracts: typed emit, `satisfies` parity guards over 88 server-to-client events, `Sequenced<T>`, and `registerSynced*Handler` helpers replacing ~30 copy-pasted client envelopes (Phase 51)
- Client decomposition: Lobby.tsx split into TavernScene, LobbySettingsDialog, LobbyAvatar, a tested buff reducer and `useLobbyMovement`; PlayerController deduplicated; healer threat cap, downed UX and dev class-XP tools from live UAT (Phase 52)
- Audit gap fixes: consensus XP, class XP and combo ultimate now fire in live play (INT-1); host-left toast, spectator boss heal, unused wire events removed, session stats on victory/game-over (INT-2 to INT-5)

**Stats:**
- 6 phases, 26 plans, 18/18 requirements (EXT-01..04, MAINT-01..14)
- 304 commits from 7f2b0ce to b003dff; 159 files changed in client/server/shared (+13,203 / -8,067)
- ~69,000 lines of TypeScript in client/server/shared at ship; 1,199 unit tests (91 files) passing at close
- Timeline: 2026-06-21 to 2026-12-11

**Known deferred items at close:** 3 (see STATE.md Deferred Items): debug note `dual-boss-hp-model` (revive part), Phase 33 verification gaps, Phase 35 human verification. All predate v6.0.

**Tech debt carried forward:** listed in `.planning/milestones/v6.0-MILESTONE-AUDIT.md` (about 20 items; highlights: voting timeout only armed for the first ticket, dead EstimationManager voting path, crit/dodge/cooldown/slow effects with no consumer, unreachable GameState disconnect copy).

**What's next:** not yet defined; start with `/gsd:new-milestone`.

---

## v5.0 UX & Onboarding (Shipped: 2026-06-17)

**Delivered:** Made ScrumMonsters welcoming to new players and polished for everyone — graceful empty/loading/error states, responsive interaction feedback and cinematic phase transitions, a full tutorial system with JRPG narrator dialogue, reconnection-state integrity, working Auth0 sign-in, zero-downtime blue-green deploys, a socket-schema drift reconciliation (typed sockets, ESLint override removed), and persistent music controls with history.

**Phases completed:** 37-46 (10 phases, 27 plans)

**Key accomplishments:**
- State polish: themed empty states, loading skeletons, JRPG error boundaries (Phase 37)
- Interaction feedback: button/vote-card animations, toasts, phase interstitials (Phase 38)
- Tutorial system: isolated `useTutorial` store, spotlight/hint overlays, phase-aware walkthroughs, typewriter narrator boxes (Phases 39-40)
- Reconnection bugfix: snapshot/token coherence, identity + host preservation on rejoin (Phase 41)
- Pre-ship fixes: boss-damage client feedback, auto-advance toggle, retired `lobby_updated` for fine-grained events, XP pacing (Phase 42)
- Auth: Auth0 round-trip working end-to-end, graceful unconfigured UX, env hardening + integration tests (Phase 43)
- Zero-downtime blue-green deploys via NPM upstream swap with auto-rollback (Phase 44)
- Socket schema drift reconciliation: typed `ServerToClientEvents`/`ClientToServerEvents`, ESLint `any` override removed, 4 runtime bugs fixed, dead events purged (Phase 45)
- Persistent music controls with per-host top-10 history (Phase 46)

**Stats:**
- 10 phases, 27 plans
- 825 tests passing at ship

**What's next:** v6.0 Maintainability & Extensibility (Phases 47-52), seeded by the 2026-06-21 adversarial review council (`.planning/reviews/MAINTAINABILITY-REVIEW-2026-06-21.md`)

---

## v3.1 Tech Debt Cleanup (Shipped: 2026-02-24)

**Delivered:** Clean codebase baseline — migrated 394 console statements to Pino structured logging, enforced ESLint no-console at error level, removed unused dependencies, and completed graceful server shutdown client UX.

**Phases completed:** 30-31 (2 phases, 4 plans completed, 1 deferred)

**Key accomplishments:**
- Migrated 228 server console.log/warn/error statements to Pino structured logging across 17 files using 5 logger types
- Removed 166 client-side console.log statements across 20 files
- Upgraded ESLint no-console from warn to error with CI enforcement and targeted exemptions
- Removed unused zod-validation-error dependency (peer dependency mismatch with Zod 4.x)
- Implemented graceful server shutdown client notifications with sonner toast and auto-reconnect

**Stats:**
- 2 phases, 4 plans completed (1 deferred: ARGO-01)
- 394 console statements addressed (228 server migrated, 166 client removed)
- 5 days from start to ship (2026-02-20 → 2026-02-24)

**Git range:** `feat(30-01)` → `docs(31-01)`

**Deferred:** ARGO-01 (ArgoCD auth token) — no ArgoCD host deployed, tracked in FUTURE-ENHANCEMENTS.md

**What's next:** Next milestone planning or feature work

---

## v1.2 SDLC Best Practices (Shipped: 2026-02-03)

**Delivered:** Engineering best practices for PR workflow, security scanning, test quality gates, database migrations, API contracts, load testing, and deployment safety.

**Phases completed:** 7-14 (21 plans total)

**Key accomplishments:**
- PR quality gates with required reviews, templates, and CI status checks
- Defense-in-depth security: CodeQL SAST, gitleaks secrets, audit-ci vulnerabilities, license compliance
- Database migration safety with versioned Drizzle migrations, CI validation, and ArgoCD PreSync hooks
- Comprehensive testing: visual regression, accessibility (axe-core), API contracts (Schemathesis), load testing (k6)
- Deployment resilience: ArgoCD rollback workflow with environment protection and JSONL audit trail
- Observability: nightly performance baselines, PR coverage reporting, contract test visibility

**Stats:**
- 120 files created/modified
- +27,295 lines of TypeScript/YAML
- 8 phases, 21 plans
- 2 days from start to ship

**Git range:** `feat(07-01)` -> `docs(14)`

**What's next:** v1.3 or feature work (XP/leveling, new boss types, UI redesign)

---

## v1.1 CI/CD Infrastructure (Shipped: 2026-02-02)

**Delivered:** Comprehensive CI/CD infrastructure including ESLint, E2E testing, Kubernetes deployment, observability, and GitOps.

**Phases completed:** 8

**Key accomplishments:**

- Configured ESLint with TypeScript, React, and React Hooks rules
- Added Playwright E2E testing with lobby and battle flow tests
- Restructured Kubernetes manifests into Kustomize base/overlays (dev/staging/prod)
- Implemented Sealed Secrets for encrypted secrets management
- Added cert-manager for automatic TLS certificates (Let's Encrypt)
- Created Pino structured logging with child loggers and field redaction
- Built Prometheus metrics endpoint with custom game metrics
- Configured Grafana + Loki monitoring stack
- Set up ArgoCD GitOps with auto-sync (dev) and manual sync (prod)

**Files created:**

- `eslint.config.mjs` - ESLint flat config
- `playwright.config.ts` - E2E test configuration
- `e2e/*.spec.ts` - Playwright test files
- `server/logger.ts` - Pino structured logging
- `server/metrics.ts` - Prometheus metrics
- `k8s/base/*` - Base Kubernetes manifests
- `k8s/overlays/*` - Environment-specific overlays
- `k8s/infrastructure/*` - Infrastructure components
- `k8s/argocd-apps/*` - ArgoCD Application CRDs
- `.github/workflows/e2e.yml` - E2E test workflow
- `.github/workflows/deploy.yml` - Deployment workflow
- `scripts/seal-secrets.sh` - Secrets helper script

**Git range:** `5cf8a62` → (current)

---

## v1.0 Domain Separation (Shipped: 2026-02-02)

**Delivered:** Refactored monolithic GameStateManager into three domain managers with EventBus coordination, fine-grained events, and new estimation-before-battle game flow.

**Phases completed:** 1-6 (30 plans total)

**Key accomplishments:**

- Extracted SessionManager, EstimationManager, and CombatManager from 2000+ line monolith
- Implemented EventBus-based cross-domain coordination with scoped subscriptions
- Replaced coarse lobby_updated broadcasts with fine-grained domain events (80-95% bandwidth reduction)
- Built new estimation-before-battle flow with 10s countdown and scaling damage multiplier
- Implemented spectator minion system with spawn, attack loop, and respawn mechanics
- Created comprehensive test suite with 284+ tests including E2E integration tests

**Stats:**

- 154 files created/modified
- 42,876 lines of TypeScript
- 6 phases, 30 plans, ~130 tasks
- 2 days from start to ship

**Git range:** `70db561` → `5cf8a62`

**What's next:** Polish, XP/leveling system, or production deployment

---

## v1.3 Game Progression (Shipped: 2026-02-11)

**Delivered:** Full RPG progression system with XP/leveling, class mastery, boss AI variety, class abilities, team combos, combat items, and lifetime statistics.

**Phases completed:** 15-20 (6 phases, 28 plans)

**Key accomplishments:**
- Account-level XP system with persistent progression, exponential leveling curve, and JRPG-styled UI (XP bar, floating numbers, level-up celebration)
- Class mastery with three-tier progression (Novice/Expert/Master), stat bonuses, and class-specific ability gating
- 5 unique boss AIs with explicit state machines, HP-phase transitions, weighted pattern selection, threat targeting, and telegraph system
- 20 class-specific abilities across 10 classes with server-authoritative cooldowns and role-based effects (tank/healer/DPS)
- Team combo system with class-pair detection, consensus ultimates with voting-speed damage scaling, and coordinated attack visuals
- Session-scoped combat items (heal/shield/damage boost) and persistent lifetime statistics with session summaries

**Stats:**
- 170 files created/modified
- +32,415 lines of TypeScript
- 6 phases, 28 plans
- ~8 days from start to ship (2026-02-03 → 2026-02-11)

**Git range:** `feat(15-01)` → `docs(phase-20)`

**What's next:** Phase 21 (Lobby Magic polish), or new milestone (UI redesign, mobile, leaderboards)

---


## v2.0 UI Redesign & Mobile (Shipped: 2026-02-19)

**Delivered:** Full UI overhaul with JRPG theming, mobile-first responsive layout, production security hardening, modern routing with SEO, and lobby polish — making ScrumMonsters a polished product on any device.

**Phases completed:** 21-25 (5 phases, 23 plans, 44 tasks)

**Key accomplishments:**
- Production security hardened: three-tier rate limiting, CSRF protection (csrf-sync), crypto.randomBytes for all IDs, GitHub Actions permissions lockdown
- JRPG design system: 53 CSS custom property tokens, reusable GamePanel/GameButton/StatBar/HealthBar CVA components, WCAG AA contrast verified with axe-core E2E
- Mobile-first responsive: viewport-fit=cover safe-area handling, 44px touch targets, adaptive Three.js DPR cap (1.0-2.0), MobileControls virtual D-pad, RotateDeviceOverlay
- Modern routing: React Router v7 clean URLs, server-side meta tag injection for social previews, Three.js code splitting (863KB isolated vendor chunk)
- Lobby polish: player readiness system with ARIA support, 2-frame idle sprite animations with Framer Motion bobbing, 40 unit tests for magic word detection

**Stats:**
- 126 files created/modified
- +14,529 / -1,310 lines of TypeScript/CSS
- 5 phases, 23 plans, 44 tasks
- 80 commits
- 9 days from start to ship (2026-02-11 → 2026-02-19)

**Git range:** `docs(21): research` → `docs(phase-25): complete`

**What's next:** New milestone (v3.0 or feature work)

---


## v3.0 Production Optimization (Shipped: 2026-02-20)

**Delivered:** Production-ready infrastructure with PostgreSQL persistence, graceful shutdown, split health probes, and data-driven hosting recommendation — making ScrumMonsters deployable with confidence.

**Phases completed:** 26-29 (4 phases, 9 plans)

**Key accomplishments:**
- Upgraded Zod 3.x to 4.3.6 resolving TypeScript compilation errors, replaced placeholder OG image, fixed Husky deprecation, removed debug console.log
- Production PostgreSQL with connection pooling (configurable max/idle/connect), Zod environment validation with fail-fast startup, session persistence with 15-min pruning
- Graceful shutdown with WebSocket client notification and 30s timeout, global unhandled rejection/exception handlers, structured startup config logging
- Split Kubernetes health probes (livez/readyz) with 3s database connectivity timeout, backward-compatible /api/health endpoint
- Resource profiling infrastructure: MetricsCollector with process/event loop/Prometheus sampling, synthetic profiling for reproducible benchmarks
- Hosting cost comparison across 5 platforms (9 tiers), data-driven recommendation: AWS Lightsail $5/mo with 58% headroom for 2x growth

**Stats:**
- 46 files modified
- +7,544 / -70 lines of TypeScript
- 4 phases, 9 plans
- 34 commits
- 2 days from start to ship (2026-02-19 → 2026-02-20)

**Git range:** `feat(26-02)` → `feat(29-03)`

**What's next:** New milestone (feature work, hosting migration, or scale testing)

---


## v4.0 Hosting & Deployment (Shipped: 2026-03-11)

**Delivered:** Production hosting on AWS Lightsail with Docker Compose, custom domain HTTPS, full CI/CD pipeline, Prometheus/Grafana observability, automated S3 backups, and verified disaster recovery — a clean break from Replit.

**Phases completed:** 32-36 (5 phases, 14 plans)

**Key accomplishments:**
- Deployed to AWS Lightsail ($5/mo) with Docker Compose 3-service stack, custom domain HTTPS via Nginx Proxy Manager, systemd auto-restart on reboot
- Graceful shutdown with 30s WebSocket drain (io.close()), daily PostgreSQL backups to S3 with 30-day retention, GHCR image rollback in under 5 minutes
- Full CI/CD pipeline: auto-deploy staging on push to main, manual prod promote via workflow_dispatch, AWS OIDC auth (no stored keys), post-deploy smoke tests
- Prometheus + Grafana monitoring (10-panel dashboard), Dozzle log aggregation, all monitoring ports localhost-only via SSH tunnel
- Verified disaster recovery: end-to-end S3 database restore proven, Blackbox Exporter TLS cert monitoring, incident runbook covering 5 failure scenarios

**Stats:**
- 5 phases, 14 plans
- 88 files modified
- +11,465 / -1,703 lines
- 54 commits
- 14 days from start to ship (2026-02-24 → 2026-03-10)

**Git range:** `feat(32-02)` → `feat(36-03)`

**Tech debt accepted:** CI/CD doesn't git pull compose changes (manual deploy.sh needed), Grafana metric name mismatch (1 panel), deploy.sh vs CI/CD not documented

**What's next:** Next milestone planning (`/gsd:new-milestone`)

---

