---
phase: 65
slug: link-previews
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-12-29
---

# Phase 65 - Validation Strategy

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (supertest for the server), Playwright |
| **Quick run command** | `npx vitest run server/seoMiddleware.test.ts server/vite.test.ts` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names` |
| **Browser command** | `node scripts/e2e/run.mjs e2e/link-previews.spec.ts` |
| **Estimated runtime** | quick about 10 s, full about 2 min |

## Sampling Rate

- After every task commit: quick run
- After every wave: full suite
- Before verify-work: full suite and the browser spec

## Verification Map

| Criterion | Secure behavior | Test type | Where |
|-----------|-----------------|-----------|-------|
| SC1 home preview | Path stays escaped | unit | `server/seoMiddleware.test.ts` |
| SC2 invite and room preview answer 200 | No game lookup | integration | `server/vite.test.ts` |
| SC2 people land where they do today, Back works | Only fixed same-site targets | browser | `e2e/link-previews.spec.ts` (new) |
| SC3 picture size and weight | - | unit | `server/seoMiddleware.test.ts` |
| SC4 same invitation for every code and room; opening a game link with empty storage joins nothing | No code or room name outside `og:url` and canonical | unit, browser | `server/seoMiddleware.test.ts`, client tests |

## Wave 0 Requirements

- [ ] `e2e/link-previews.spec.ts`

## Manual-Only Verifications

| Behavior | Criterion | Why manual | Instructions |
|----------|-----------|------------|--------------|
| Cards in Facebook, Google Chat, iMessage | SC1, SC2 | Only the real apps show their cards; Google Chat publishes no rules | After release, paste the home page, a `/join` link and a `/room` link. For Facebook, run the Sharing Debugger first. For a link shared before, add `?v=2` |
| Compressed pictures match the approved proofs | SC3 | Judged by eye | Compare each JPEG with its proof at full and chat size |
