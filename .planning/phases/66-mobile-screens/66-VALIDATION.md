---
phase: 66
slug: mobile-screens
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-27
---

# Phase 66 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 66-RESEARCH.md, Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with happy-dom (no layout); Playwright for every size and overlap claim |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `npx vitest run <touched test files>` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names` |
| **Phone check** | `npx playwright test e2e/phone-layout.spec.ts --project=chromium` |
| **Estimated runtime** | ~40 seconds for the full Vitest suite, measured 2026-12-27; phone check under 3 minutes (target) |

---

## Sampling Rate

- **After every task commit:** touched test files and `npm run check`
- **After every plan wave:** full suite, plus the phone check once it exists
- **Before `/gsd:verify-work`:** full suite, E2E green in CI, the wide local run (all bosses, all states), then the real-phone walkthrough
- **Max feedback latency:** 60 seconds, except browser checks

---

## Per-Task Verification Map

Filled in from the plans once they pass their check.

---

## Wave 0 Requirements

- [ ] Desktop 1280x720 reference pictures, taken before any source change
- [ ] `e2e/helpers/layout-checks.ts` and `e2e/phone-layout.spec.ts`
- [ ] Failing server test for combat state left over between tickets
- [ ] `openLobbyTab` test helper

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Comfortable on a real phone, upright and sideways | MOBL-05 | Thumb reach, browser bars and notch differ from emulation | UI-SPEC "Needs a real phone", in a walkthrough headed "Stop N of M" |
| Tavern D-pad held sideways | MOBL-05, FIX-09 | FIX-09 asks for a device | Open the Tavern tab sideways and walk |

---

**Approval:** pending
