# ScrumMonsters

## What This Is

A real-time multiplayer scrum poker estimation game with JRPG-style boss battles, RPG progression, and a polished mobile-responsive UI. Teams estimate story points while battling monsters with class abilities, team combos, and combat items. Full-stack TypeScript with Socket.IO for real-time sync, React Three Fiber for 3D graphics, JRPG design tokens with WCAG AA compliance, React Router v7 clean URLs with SEO, production-ready PostgreSQL persistence with graceful lifecycle management, structured Pino logging, and production hosting on AWS Lightsail with Docker Compose, blue-green deploys, and full observability. New players get a narrated tutorial, and the codebase is built for extension: typed class/boss/ability registries, compile-checked socket event contracts, and domain managers that each own one slice of game state.

## Core Value

Focused estimation that doesn't bore people. Voting should be distraction-free, but waiting for others should be fun.

## Requirements

### Validated

- ✓ Real-time multiplayer lobbies with invite links — existing
- ✓ Team assignment (Developers, QA, Spectators) — existing
- ✓ Ticket management (add, remove, Jira integration) — existing
- ✓ Avatar selection with class-based abilities — existing
- ✓ Boss battles with HP, damage, ring attacks — existing
- ✓ Player combat (HP, downed state, revival) — existing
- ✓ Voting with multiple scales (Fibonacci, T-shirt) — existing
- ✓ Consensus detection and countdown — existing
- ✓ Discussion phase with vote changes — existing
- ✓ Spectators fight for boss side — existing
- ✓ Reconnection with grace period and token — existing
- ✓ Timer settings for voting — existing
- ✓ Team competition stats — existing
- ✓ Domain separation (Session, Estimation, Combat managers) — v1.0
- ✓ EventBus-based cross-domain coordination — v1.0
- ✓ Fine-grained events replacing full-state broadcasts — v1.0
- ✓ Estimation-before-battle flow with countdown — v1.0
- ✓ Players in mixed states (estimating vs fighting) — v1.0
- ✓ Spectator minion system — v1.0
- ✓ Boss death wait state — v1.0
- ✓ ESLint configuration with TypeScript/React rules — v1.1
- ✓ E2E testing with Playwright — v1.1
- ✓ Kustomize overlays (dev/staging/prod) — v1.1
- ✓ Sealed Secrets for encrypted secrets in Git — v1.1
- ✓ cert-manager for automatic TLS certificates — v1.1
- ✓ Pino structured JSON logging — v1.1
- ✓ Prometheus metrics endpoint — v1.1
- ✓ Grafana + Loki monitoring stack — v1.1
- ✓ ArgoCD GitOps deployment — v1.1
- ✓ PR workflow with required reviews and templates — v1.2
- ✓ Security scanning (CodeQL SAST, gitleaks, audit-ci) — v1.2
- ✓ Test coverage thresholds with PR reporting — v1.2
- ✓ Visual regression testing with Playwright — v1.2
- ✓ Drizzle versioned migrations with CI validation — v1.2
- ✓ API contract testing with OpenAPI/Schemathesis — v1.2
- ✓ Load testing with k6 (HTTP + WebSocket) — v1.2
- ✓ Accessibility testing with axe-core — v1.2
- ✓ ArgoCD rollback automation with audit trail — v1.2
- ✓ Account-level XP with persistent progression and leveling curve — v1.3
- ✓ JRPG-styled XP UI (bar, floating numbers, level-up celebration) — v1.3
- ✓ Class mastery with three-tier progression and stat bonuses — v1.3
- ✓ 5 unique boss AIs with state machines and HP-phase transitions — v1.3
- ✓ Boss threat targeting and telegraph system — v1.3
- ✓ Boss difficulty scaling based on team level — v1.3
- ✓ 20 class-specific abilities with server-authoritative cooldowns — v1.3
- ✓ Team combo system with class-pair detection — v1.3
- ✓ Consensus ultimates with voting-speed damage scaling — v1.3
- ✓ Session-scoped combat items (heal/shield/damage boost) — v1.3
- ✓ Persistent lifetime statistics with session summaries — v1.3
- ✓ Production security: rate limiting, CSRF, secure randomness, Actions permissions — v2.0
- ✓ JRPG design system: CSS tokens, GamePanel/GameButton/StatBar/HealthBar components — v2.0
- ✓ WCAG AA contrast compliance with axe-core E2E test — v2.0
- ✓ Smooth phase transitions with Framer Motion AnimatePresence — v2.0
- ✓ UI sound effects on game events — v2.0
- ✓ Mobile-first responsive: 44px touch targets, safe-area handling, 100dvh — v2.0
- ✓ Adaptive Three.js rendering: DPR cap, PerformanceMonitor quality scaling — v2.0
- ✓ MobileControls virtual D-pad with pointer events — v2.0
- ✓ Orientation support with RotateDeviceOverlay — v2.0
- ✓ React Router v7 clean URLs with server-side SEO meta injection — v2.0
- ✓ Open Graph/Twitter card rich previews — v2.0
- ✓ Three.js code splitting (863KB isolated vendor chunk) — v2.0
- ✓ Player readiness system with ARIA accessibility — v2.0
- ✓ Idle sprite animations with Framer Motion bobbing — v2.0
- ✓ Emote system with magic word detection (40 unit tests) — v2.0
- ✓ Zod 4.x upgrade resolving shared/schema.ts TypeScript errors — v3.0
- ✓ Production OG image (1200x630 branded) replacing placeholder — v3.0
- ✓ Husky v10 deprecation warning resolved — v3.0
- ✓ Debug console.log removed from sprite code — v3.0
- ✓ PostgreSQL persistence with connection pooling and session store — v3.0
- ✓ Zod environment validation with fail-fast startup — v3.0
- ✓ Graceful shutdown with WebSocket client notification — v3.0
- ✓ Split Kubernetes health probes (livez/readyz) with DB connectivity — v3.0
- ✓ Global error handlers (unhandledRejection/uncaughtException) — v3.0
- ✓ Structured startup config logging (DB type, pool size, env) — v3.0
- ✓ Resource profiling infrastructure with MetricsCollector — v3.0
- ✓ Hosting cost comparison across 5 platforms (9 tiers) — v3.0
- ✓ Data-driven hosting recommendation (AWS Lightsail $5/mo) — v3.0
- ✓ All 394 console.log statements migrated/removed (228 server → Pino, 166 client removed) — v3.1
- ✓ ESLint no-console upgraded from warn to error with CI enforcement — v3.1
- ✓ Unused zod-validation-error dependency removed — v3.1
- ✓ Graceful server shutdown client notifications with auto-reconnect — v3.1
- ✓ Lightsail instance with firewall (80, 443, 22), Docker Compose 3-service stack — v4.0
- ✓ Custom domain HTTPS via Nginx Proxy Manager + Let's Encrypt — v4.0
- ✓ Systemd auto-start on VPS reboot, secrets via .env (never in git) — v4.0
- ✓ SIGTERM handler drains WebSocket connections for 30s (io.close()) — v4.0
- ✓ Daily PostgreSQL backups to S3 with 30-day retention — v4.0
- ✓ GHCR image tags (sha + semver) with rollback in under 5 minutes — v4.0
- ✓ Route 53 + CloudWatch + SNS uptime alerting within 5 minutes — v4.0
- ✓ CI/CD: auto-deploy staging on push to main, manual prod via workflow_dispatch — v4.0
- ✓ AWS OIDC auth for GitHub Actions (no stored long-lived keys) — v4.0
- ✓ Post-deploy Playwright smoke tests, Drizzle migrations before app start — v4.0
- ✓ Prometheus + Grafana dashboards (10 panels), Dozzle log aggregation — v4.0
- ✓ All monitoring ports localhost-only (SSH tunnel access) — v4.0
- ✓ End-to-end S3 database restore verified working — v4.0
- ✓ Blackbox Exporter TLS certificate monitoring with Prometheus alerts — v4.0
- ✓ Incident runbook: restart, restore, rollback, 5 failure scenarios — v4.0
- ✓ Themed empty, loading and error states with per-phase error boundaries — v5.0
- ✓ Button/vote-card feedback, toasts and JRPG phase interstitials — v5.0
- ✓ Tutorial system with spotlight hints, phase-aware walkthroughs and narrator dialogue — v5.0
- ✓ Reconnection keeps identity and host status (atomic snapshot/token storage) — v5.0
- ✓ Auth0 sign-in round trip with graceful unconfigured UX — v5.0
- ✓ Zero-downtime blue-green deploys with auto-rollback — v5.0
- ✓ Typed socket events end to end; ESLint `any` override removed — v5.0
- ✓ Persistent music controls with per-host history — v5.0
- ✓ Every ability effect applies (buff/shield/debuff) — v6.0
- ✓ Typed class and boss registries: a missing entry is a compile error — v6.0
- ✓ Compile-time socket event contract (typed emit, parity guards, `Sequenced<T>`) — v6.0
- ✓ Core server logic unit-testable (constructable GameState, damageInterceptor, wireDomains, mock socket) — v6.0
- ✓ One owner per piece of state: derived teams, CombatManager boss HP and revival — v6.0
- ✓ Field-scoped Zustand selectors with render-count guardrails — v6.0
- ✓ Lobby.tsx and PlayerController split along verified seams; tested buff reducer — v6.0
- ✓ Consensus XP, class XP and combo ultimate fire in live play — v6.0
- ✓ One server-side estimation owner (EstimationManager); every ticket gets its voting timeout, sized by the host's timer setting; dead duplicate paths deleted; mid-battle joins never move a lobby to discussion (ESTM-01..06) — v6.1 Phase 53
- ✓ Live playtest fixes: saved Low/Medium/High/Auto quality with FPS, projectile and particle caps; WebGL loss recovery plus device telemetry; smooth walk+jump and interpolated remote avatars; spell effects re-sent on rejoin; class-aware boss HP and capped minion heals and damage; every `game_error` logged with its reason; one saved master volume (default 75%) and a single mute; host transfer, co-hosts and one `canPerform` permission check — v6.1 Phase 55.1 (5 human items open in 55.1-HUMAN-UAT.md)
- ✓ Per-team consensus: Developers and QA each agree within their own team (values may differ), each team's value is recorded per ticket and `storyPoints` is their sum; the host finalizes per team, or picks one ticket value when no team is taking part; auto-advance waits for the team attack — v6.1 Phase 63 (all 3 live checks passed 2026-12-16)
- ✓ Game mode flag: the host picks Battle or Simple in the lobby (header toggle or Lobby Settings; locked once the game starts, remembered as the host's preset); Simple lobbies never create a boss or combat state, a single server guard drops combat events, and voting, consensus, participation and class XP plus lifetime stats still count (SIMPLE-01, 02, 08) — v6.1 Phase 56 (4/4 human checks passed 2026-12-18)
- ✓ Simple mode round table: seated avatars, face-down cards, reveal flip and spread, usable on phones — v6.1 Phase 57
- ✓ Throwing: voted players and spectators throw four items at the Simple table, with limits, class-move blocks, a private opt-out, a host switch and a Tomato Magnet title; no effect on XP, damage or votes (THROW-01..08) — v6.1 Phase 58 (speed goal missed in 3 of 4 set-ups and accepted; flights not seen on a real phone)
- ✓ New class and combat items: the Artificer (Weak Point, Supply Drop, Field Upgrade combo, mastery tiers, own art) and Bomb, Revive Token, Cold Brew and Cleanse; an item that would do nothing is refused and kept; drops come from one item registry (AVAT-02..04, ITEM-05, ITEM-06) — v6.1 Phase 60 (all 9 walkthrough stops accepted 2027-01-02; mastery saving proven against a test Postgres, not in production; real phones untested)

### Active

v6.1 requirements are defined in `.planning/REQUIREMENTS.md`. Themes:
- Simple mode: no-combat estimation at a tavern round table
- New combat content: 2 bosses, 1 class, abilities/items, spectator boss reanimation
- Gameplay debt from the v6.0 audit
- Live-play bug sweep, UAT oddities, small test/UI debt

## Current Milestone: v6.1 Simple Mode & Content Expansion

**Goal:** Add a no-combat Simple mode and new combat content, and finish the gameplay debt and live bugs left after v6.0.

**Target features:**
- **Simple mode:** host toggles it in lobby settings (default stays Battle). Avatars sit at a round table in the tavern, play their estimate cards onto the table, and throw items at each other with light playful effects (a splat stain for a few seconds, a "most thrown at" stat). Voting, consensus and participation XP still count; combat-only XP does not.
- **New combat content:** 2 new bosses with their own AI, 1 new avatar class (abilities, combos, mastery tiers), new abilities/items, and spectators reanimating a defeated boss.
- **Gameplay debt (v6.0 audit):** EstimationManager becomes the one estimation model (vote, reveal, discussion off GameState); the 3-minute voting timeout re-arms for every ticket; crit boost, dodge, cooldown reduction and Aura of Dread's slow get consumers.
- **Live-play bug sweep:** re-verify the "fixed, needs live check" bugs (boss downs ending the game, ticket-1 combat, revival, mobile landscape D-pad); victory screen promoted to its own phase; close the 3 deferred items (Phase 33/35 verification, dual-boss-hp revive).
- **UAT oddities:** Divine Intervention replacing a stronger Holy Shield (and the 38 unblocked damage after both), all-'?' discussion with a spectator host, remote avatar jump/movement sync, mid-battle join jumping a lobby to discussion.
- **Small debt:** MaxListenersExceededWarning in every test run, downed banner overlapping the boss title, dead duplicate `removePlayer` host transfer.

### Out of Scope

- Persistent inventory — items deliberately session-scoped
- Multi-class combo chains — 2-class combos sufficient
- XP penalties for "wrong" votes — undermines collaboration
- Pay-to-win progression — violates core value
- Microservices architecture — network latency kills real-time performance
- Pixel-perfect sprite animations — high complexity, diminishing returns for estimation app
- Dynamic lobby OG images — server-side image generation complexity, low SEO impact
- Lobby mini-games — scope creep risk, only warranted if wait times become problematic (v6.1 Simple-mode item throwing is a light social interaction, not a scored mini-game)
- Full SSR framework (Next.js) — overkill, vite-react-ssg handles marketing pages
- Player collision physics in lobby — fun but non-essential, high implementation cost
- Native mobile app (PWA/React Native) — responsive web sufficient for now
- Database read replicas — premature optimization for current scale
- Kubernetes production deployment — Docker Compose on single VPS sufficient at current scale
- ECS Fargate or EKS — exceeds budget, requires ops team knowledge
- Datadog/New Relic APM — incompatible with $5-20/mo budget
- Multi-region deployment — premature, single region sufficient for current user base

## Context

**Current State (post-v6.0):**
- ~69,000 lines of TypeScript across client/server/shared
- v6.0 structure: typed class/boss/ability registries, compile-checked socket event contract, `wireDomains` factory with mock-socket handler tests, CombatManager as the single owner of boss HP and revival, `registerSynced*Handler` client helpers, Lobby.tsx split into TavernScene/LobbySettingsDialog/LobbyAvatar/useLobbyMovement
- v5.0 UX: tutorial + narrator, themed empty/loading/error states, interstitials, music controls, Auth0 sign-in (off in prod), blue-green deploys
- Domain-separated architecture: SessionManager, EstimationManager, CombatManager, ProgressionManager, ClassMasteryManager, AbilityManager, ComboManager, ItemManager, StatsTracker
- EventBus-based coordination with scoped subscriptions
- Fine-grained events with 80-95% bandwidth reduction
- RPG progression: XP/leveling, class mastery tiers, 20 class abilities, team combos, combat items, lifetime stats
- Boss AI: 5 unique bosses with state machines, HP phases, threat targeting, telegraphing, level scaling
- JRPG design system: 53 CSS tokens, CVA components (GamePanel, GameButton, StatBar, HealthBar), WCAG AA verified
- Mobile-responsive: safe-area, 44px touch targets, adaptive DPR, virtual D-pad, orientation handling
- Modern routing: React Router v7, server-side SEO, Three.js code splitting, clean URLs
- Production security: rate limiting, CSRF, secure randomness, GitHub Actions permissions
- Production database: PostgreSQL with connection pooling, Zod env validation, fail-fast startup
- Server lifecycle: graceful shutdown with 30s WebSocket drain (io.close()), split health probes (livez/readyz), global error handlers
- Structured logging: Pino JSON logs (5 logger types), ESLint no-console at error level, zero unstructured console output
- Comprehensive CI/CD: ESLint (no-console enforced), Playwright E2E/visual/a11y, Vitest coverage (615 tests)
- Security scanning: CodeQL SAST, gitleaks, audit-ci, license-checker
- Production hosting: AWS Lightsail $5/mo, Docker Compose (app + postgres + nginx proxy manager)
- CI/CD pipeline: auto-deploy to prod on push to main (blue-green), AWS OIDC, post-deploy smoke tests
- Observability: Prometheus + Grafana (10-panel dashboard), Dozzle logs, all monitoring localhost-only
- Disaster recovery: daily S3 backups, verified restore, TLS cert monitoring, incident runbook

**Deployment:**
- Live at https://scrummonsters.com on AWS Lightsail ($5/mo)
- Static IP: 34.199.135.244 (scrummonsters-prod instance)
- CI/CD: push to main → Docker build → blue-green deploy to scrummonsters.com (single environment; manual workflow_dispatch for re-runs)
- Monitoring: SSH tunnel to localhost:9090 (Prometheus), :3001 (Grafana), :9999 (Dozzle)
- Budget: $5-20/mo
- Scale: handles 50 concurrent users, 58% headroom for 2x growth

**Known tech debt:**
- CI/CD doesn't git pull compose changes on VPS (manual deploy.sh needed for config changes)
- Grafana metric name mismatch: 1 of 10 panels shows "No data" (heap_used vs heap_size_used)
- deploy.sh vs CI/CD deploy not documented (which to use when)
- No Terraform/IaC — infrastructure provisioned via console (future ADV-02)
- Battle flow (vote/reveal/discussion) still lives in GameState; EstimationManager's voting path is dead in live play (v6.0 audit)
- Voting timeout armed only for the first ticket of a game (v6.0 audit)
- GameState's disconnect/reconnect copy is unreachable but still read by voting-completion checks (v6.0 audit)
- Full v6.0 debt list: `.planning/milestones/v6.0-MILESTONE-AUDIT.md`

## Shipped Milestones

- **v1.0 Domain Separation** (2026-02-02): Extracted domain managers, EventBus coordination, fine-grained events
- **v1.1 CI/CD Infrastructure** (2026-02-02): ESLint, Playwright E2E, Kubernetes/Kustomize, ArgoCD GitOps, observability
- **v1.2 SDLC Best Practices** (2026-02-03): PR gates, security scanning, migrations, contracts, load testing, rollback
- **v1.3 Game Progression** (2026-02-11): XP/leveling, class mastery, boss AI, abilities, combos, items, lifetime stats
- **v2.0 UI Redesign & Mobile** (2026-02-19): JRPG design system, mobile responsive, security hardening, routing/SEO, lobby polish
- **v3.0 Production Optimization** (2026-02-20): PostgreSQL persistence, graceful shutdown, health probes, hosting analysis
- **v3.1 Tech Debt Cleanup** (2026-02-24): Pino structured logging, ESLint no-console enforcement, dependency cleanup, shutdown UX
- **v4.0 Hosting & Deployment** (2026-03-11): AWS Lightsail hosting, Docker Compose, CI/CD pipeline, Prometheus/Grafana observability, S3 backups, disaster recovery
- **v5.0 UX & Onboarding** (2026-06-17): State polish, interaction feedback, tutorial + narrator, reconnection fixes, Auth0, blue-green deploys, typed sockets, music controls
- **v6.0 Maintainability & Extensibility** (2026-12-11): Data-driven registries, test seams, single sources of truth, GameState migration, compile-checked event contracts, client god-component decomposition

## Constraints

- **Tech stack**: TypeScript, Socket.IO, React, Zustand — no changes
- **Real-time**: Must maintain low-latency multiplayer sync
- **Backward compatibility**: None required — clean slate on types acceptable
- **Testing**: Maintain test coverage, add tests for new features
- **Budget**: $5-20/mo hosting (AWS Lightsail)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Three domains (Session/Estimation/Combat) | Natural boundaries based on concerns | ✓ Good |
| EventBus for cross-domain coordination | Decouples domains, enables reactive patterns | ✓ Good |
| Scoped subscriptions with cleanup contracts | Prevents memory leaks in long-running lobbies | ✓ Good |
| Fine-grained events over full-state broadcasts | 80-95% bandwidth reduction, better scalability | ✓ Good |
| Estimation before battle entry | Keep voting focused, combat as waiting entertainment | ✓ Good |
| Players in mixed states | Voters fight while non-voters estimate | ✓ Good |
| Spectator minion system | Makes spectator role engaging, adds boss-side combat | ✓ Good |
| Retain lobby_updated as fallback | Safety net during migration, documented edge cases | ⚠️ Revisited: fully retired in v5.0 (42-02b); tsc is the safety net |
| 10s countdown with scaling multiplier | Creates dramatic JRPG moment, rewards fast voting | ✓ Good |
| Kustomize overlays over Helm | Simpler, native kubectl support, good for single app | ✓ Good |
| Sealed Secrets over Vault | Lower complexity for self-hosted, encryption at rest | ✓ Good |
| ArgoCD over Flux | Better UI, easier debugging, wider adoption | ✓ Good |
| Pino over Winston | Better performance, native JSON, smaller bundle | ✓ Good |
| Prometheus + Loki over ELK | Lower resource usage, Grafana unification | ✓ Good |
| 12% coverage baseline over 70% target | Pragmatic start, prevents regression, raise incrementally | ✓ Good |
| CodeQL blocks high/critical only | Reduces noise from low-risk issues | ✓ Good |
| ArgoCD PreSync hook for migrations | Run once per sync, failed migrations block deployment | ✓ Good |
| Load tests never block PRs | Informational only, nightly runs track trends | ✓ Good |
| Auto-rollback disabled for production | Manual intervention ensures proper investigation | ✓ Good |
| JSONL audit trail for rollbacks | Simple append-only format, git history provides immutability | ✓ Good |
| Exponential XP curve (base=100, exp=1.5) | Balanced early progression with meaningful later grind | ✓ Good |
| Per-lobby ProgressionManager isolation | Each lobby manages its own XP state independently | ✓ Good |
| Fire-and-forget XP persistence | Non-blocking gameplay, async storage writes | ✓ Good |
| Three-tier mastery (Novice/Expert/Master) | Simple to understand, meaningful stat differences (1.0/1.1/1.2x) | ✓ Good |
| Award class XP to current class only | Encourages experimentation across classes | ✓ Good |
| Explicit FSM for boss state | Replaces boolean flags, prevents oscillation bugs | ✓ Good |
| HP-based boss phases (66%/33%) | Clear phase boundaries, one-way transitions only | ✓ Good |
| Data-driven boss behavior definitions | 9+ patterns per boss, easy to add new bosses | ✓ Good |
| Server-authoritative ability cooldowns | Prevents client-side cheating on cooldown timers | ✓ Good |
| Event-driven ability effects | Decoupled from CombatManager, clean architecture | ✓ Good |
| 3s ability window for combo detection | Balances coordination requirement vs network latency | ✓ Good |
| Consensus ultimate one-per-ticket | Prevents re-trigger on discussion phase return | ✓ Good |
| Session-scoped items (no persistence) | Simplicity, avoids inventory management complexity | ✓ Good |
| Event-driven stats tracking | StatsTracker subscribes to EventBus, zero coupling | ✓ Good |
| Three-tier rate limiting (auth/profile/api) | Defense in depth, different limits per sensitivity | ✓ Good |
| CSRF via x-csrf-token header (not form body) | SPA pattern, OAuth routes excluded (use state param) | ✓ Good |
| crypto.randomBytes for security, Math.random for gameplay | Secure IDs without slowing game randomness | ✓ Good |
| CSS custom property tokens over Tailwind-only | Framework-agnostic, works in plain CSS and Tailwind | ✓ Good |
| GamePanel/GameButton as canonical, RetroCard/RetroButton as re-exports | Avoids 30-file migration, backward compatible | ✓ Good |
| HealthBar standalone (not StatBar wrapper) | Threshold-based dynamic color is fundamentally different pattern | ✓ Good |
| viewport-fit=cover over maximum-scale=1 | Enables safe-area CSS while preserving WCAG pinch-to-zoom | ✓ Good |
| React Router v7 declarative mode (not framework) | No build changes, maintains existing Vite setup | ✓ Good |
| Server-state-driven game phases (URL reflects, doesn't drive) | Prevents state machine vs URL navigation conflicts | ✓ Good |
| Server-side meta injection for all requests | Ensures social previews work without client-side JS | ✓ Good |
| Three.js vendor chunk isolation (863KB) | Marketing pages load fast, game bundle lazy-loaded | ✓ Good |
| Zod 4.x upgrade over staying on 3.x | Resolves drizzle-zod peer dependency, fixes TypeScript errors | ✓ Good |
| Zod refinement for DATABASE_URL warning | Preserves MemStorage fallback while being loud about missing DB | ✓ Good |
| instanceof PgStorage over env var check | More reliable type detection, leverages storage abstraction | ✓ Good |
| Fail-fast on DB connectivity failure | Exit code 1 prevents limping along with broken database | ✓ Good |
| 15-min session pruning interval | Balances database load with timely cleanup (industry standard) | ✓ Good |
| Split health probes (livez/readyz) | Prevents restart loops from transient DB issues | ✓ Good |
| 3s health check timeout | Balances responsiveness with network variability | ✓ Good |
| ESLint no-console at error with exemptions | CI enforcement prevents regression, tests/scripts exempt | ✓ Good |
| AWS Lightsail $5/mo recommendation | 58% headroom for 2x growth, $240/yr savings vs Replit | ✓ Good |
| Object-first Pino API for all server logs | Structured JSON, parseable by Prometheus/Loki | ✓ Good |
| Silent catch for non-critical client errors | Audio autoplay errors expected, no logger needed | ✓ Good |
| Sonner toast for shutdown notifications | Non-blocking UX, already integrated | ✓ Good |
| Grace period timestamp for reconnection | Robust against race conditions between server_shutdown and disconnect | ✓ Good |
| Defer ARGO-01 to FUTURE-ENHANCEMENTS | No ArgoCD host deployed, workflow_dispatch prevents accidents | ✓ Good |
| Docker Compose over Kubernetes for production | Single VPS, 50 concurrent users, K8s is overkill | ✓ Good |
| Nginx Proxy Manager over Caddy/Traefik | GUI-based TLS, built-in Let's Encrypt, low ops overhead | ✓ Good |
| io.close() before server.close() in shutdown | Socket.IO 4.x server.close() does NOT close WS connections | ✓ Good |
| Custom pg17 backup sidecar | Upstream lacks :17 tag, pg_dump v16 refuses Postgres 17 | ✓ Good |
| Route 53 + CloudWatch + SNS over UptimeRobot | AWS-native, 30s interval, no third-party dependency | ✓ Good |
| workflow_run trigger for deploy chaining | Atomic Docker build → staging deploy without manual coordination | ✓ Good |
| AWS OIDC over stored access keys | Short-lived credentials, no secret rotation needed | ✓ Good |
| All monitoring ports localhost-only | Defense in depth, SSH tunnel required for access | ✓ Good |
| Blackbox Exporter for TLS monitoring | Probe-based cert expiry alerts, 32MB memory cap | ✓ Good |
| gunzip|psql for restore (not pg_restore) | Backup format is plain-text SQL, not custom format | ✓ Good |
| Blue-green deploys via NPM upstream swap (v5.0) | Zero downtime on a single VPS without a load balancer | ✓ Good |
| Isolated `useTutorial` store, persist excludes runtime state (v5.0) | Tutorial progress survives reloads without leaking game state | ✓ Good |
| Seams and tests before large refactors (v6.0) | Review council sequencing: characterization tests pin behavior first | ✓ Good |
| `Record<Union, ...>` registries for classes, bosses, effects (v6.0) | Adding an entry is a compile-checked single-file change | ✓ Good |
| `satisfies` parity guards on the event bridge and schemas (v6.0) | Event drift becomes a tsc error instead of a silent prod bug | ✓ Good |
| Battle methods NOT shim-migrated off GameState (v6.0) | Needs an ownership-transfer design; shims would hide the split | — Pending (INT-1 showed the cost) |
| Perf guardrails as acceptance criteria (v6.0) | Refactors must not add re-renders to 60fps loops | ✓ Good |
| Extract only verified god-component seams (v6.0) | Three proposed seams were debunked and left alone | ✓ Good |
| One `canPerform` check for host and co-host roles (v6.1 Phase 55.1) | Roles derive from hostId/coHostIds; no inline `hostId ===` checks, and client and server share the rule | ✓ Good |
| Game mode as a per-lobby profile, `Record<GameMode, GameModeProfile>` (v6.1 Phase 56) | Battle and Simple differ in one plugged-in profile on the estimation seam, plus one combat-event guard, instead of `if (simple)` checks spread through the code | ✓ Good |
| Per-team consensus, ticket total = sum of team values (v6.1 Phase 63) | A ticket carries a Dev estimate and a QA sub-task estimate; teams may agree on different values; absent teams show N/A and add nothing | ✓ Good |
| Quality tiers over a fixed budget (v6.1 Phase 55.1) | Low caps FPS at 30 and trims projectiles and particles; Auto steps down, never up | — Pending (dev-build stutter bar failed; user to record override or re-measure on a prod build) |
| Items that would do nothing are refused and kept (v6.1 Phase 60) | The server decides and names the reason; the client shows the same reason early | ✓ Good |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2027-01-02 after Phase 60 (New Class & Combat Items)*
