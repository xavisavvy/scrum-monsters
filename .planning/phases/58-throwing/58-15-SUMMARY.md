---
phase: 58-throwing
plan: 15
subsystem: testing
tags: [performance, simple-mode, playwright, cdp]

requires:
  - phase: 58-throwing
    provides: "Plan 14: the finished throwing feature and its end-to-end checks"
provides:
  - "scripts/perf/simple-throw.ts: idle against throwing frame rate on the production bundle"
  - "Splat caps halved in QUALITY_BUDGETS, with the numbers behind them"
  - "An open question for the walkthrough: the bar is missed in 3 of 4 set-ups"
affects: [58-16]

tech-stack:
  added: []
  patterns:
    - "Frame times are recorded and windowed inside the page, so late CDP answers don't stretch a window"

key-files:
  created:
    - scripts/perf/simple-throw.ts
  modified:
    - scripts/perf/README.md
    - client/src/lib/settings/qualitySettings.ts
    - client/src/lib/settings/qualitySettings.test.ts
    - client/src/components/game/simple/table/throwStore.test.ts
    - e2e/simple-throw.spec.ts

key-decisions:
  - "Kept the halved caps although the bar is still missed: they raised the ratio in all four set-ups. The user can revert them"
  - "Medium (not measured) takes High's splat caps, so it never keeps more than High"
  - "Stopped tuning at half the original caps, as the plan says. No product code was optimised"

requirements-completed: [THROW-01, THROW-03]

completed: 2026-12-24
---

# Phase 58 Plan 15: Speed test for throwing Summary

**With throwing on, a machine slowed 4 times misses the frame-rate bar in three of four set-ups even at half the splat caps; only 12 players on Low meets it (91.7%).**

## Open question for the walkthrough

The bar is that throwing's slowest-5% fps is at least 90% of idle's. **The user decides what to do about the three misses.** At 32 players it is far off (41% on High, 64% on Low), and the caps are not the lever that would close that gap.

## Results

Production bundle, 4x CPU, 12-second windows, 375x812, Full animations, headless Chromium with software graphics. "idle" and "throwing" pool both windows of a kind; each value is fps as median / slowest-5%.

| label | players | quality | idle | throwing | noise | ratio | most items | most splats | verdict |
|---|---|---|---|---|---|---|---|---|---|
| base-12-high | 12 | High | 60 / 60 | 55 / 43 | 1.7% | 71.7% | 4 | 20 | missed |
| base-12-low | 12 | Low | 60 / 59 | 58 / 52 | 0.0% | 88.1% | 4 | 8 | missed |
| base-32-high | 32 | High | 60 / 58 | 18 / 11 | 1.7% | 19.0% | 7 | 24 | missed |
| base-32-low | 32 | Low | 60 / 58 | 37 / 32 | 3.4% | 55.2% | 4 | 8 | missed |
| half-12-high | 12 | High | 60 / 59 | 55 / 51 | 1.7% | **86.4%** | 4 | 12 | **missed** |
| half-12-low | 12 | Low | 60 / 60 | 59 / 55 | 1.7% | **91.7%** | 2 | 4 | **met** |
| half-32-high | 32 | High | 60 / 58 | 31 / 24 | 1.8% | **41.4%** | 6 | 12 | **missed** |
| half-32-low | 32 | Low | 60 / 59 | 51 / 38 | 1.7% | **64.4%** | 2 | 4 | **missed** |

| label | marks / moves seen at once | splats landed (both windows) | frames over 50 ms, idle / throwing | long tasks, idle / throwing |
|---|---|---|---|---|
| base-12-high | 3 / 3 | 122 | 0 / 5 | 0 / 0 |
| base-12-low | 4 / 3 | 103 | 0 / 3 | 0 / 0 |
| base-32-high | 5 / 5 | 184 | 2 / 193 | 0 / 3 |
| base-32-low | 5 / 4 | 152 | 2 / 49 | 0 / 0 |
| half-12-high | 4 / 3 | 101 | 0 / 6 | 0 / 0 |
| half-12-low | 4 / 3 | 94 | 0 / 3 | 0 / 0 |
| half-32-high | 5 / 5 | 156 | 1 / 84 | 0 / 0 |
| half-32-low | 5 / 4 | 134 | 0 / 12 | 0 / 0 |

Per window, as median / slowest-5%:

| label | idle 1 | throwing 1 | idle 2 | throwing 2 |
|---|---|---|---|---|
| base-12-high | 60 / 59 | 55 / 42 | 60 / 60 | 55 / 48 |
| base-12-low | 60 / 59 | 57 / 49 | 60 / 59 | 58 / 54 |
| base-32-high | 60 / 58 | 19 / 11 | 60 / 57 | 16 / 9 |
| base-32-low | 60 / 58 | 35 / 32 | 60 / 56 | 37 / 29 |
| half-12-high | 60 / 59 | 56 / 52 | 60 / 58 | 54 / 49 |
| half-12-low | 60 / 59 | 59 / 53 | 60 / 60 | 59 / 56 |
| half-32-high | 60 / 58 | 29 / 24 | 60 / 58 | 33 / 24 |
| half-32-low | 60 / 59 | 46 / 35 | 60 / 59 | 53 / 49 |

- **Set-up by set-up.** 12 High: missed by 3.6 points; splats cut from 24 to 12 and from 3 to 2 per avatar. 12 Low: met after splats 8 to 4, 2 to 1 per avatar, flights 4 to 2. 32 High and 32 Low: missed by a wide margin with the same changes.
- **What was tested.** The server allows 8 throws a second per lobby, so the splat caps were tested and the flight caps mostly were not. High's cap of 12 flights was never reached (most seen: 10, in a profiled run). Low's cap of 4 was reached before the change, and its new cap of 2 during it.
- **How sure.** Noise is idle 2 against idle 1. It does not show how much throwing windows vary: throws are random, and half-32-low's two throwing windows gave 35 and 49. 12 Low's pass is one run, 1.7 points above the bar.
- **Machine.** The computer was in use: CPU load read just before each run was 30 to 49%. No tests or builds ran during a measurement.

### Runs not used for the verdicts

| Runs | Ratio | Why not used |
|---|---|---|
| 3 smoke runs, 12 High, original caps, 5 s windows | 84.7%, 81.0%, 52.5% | Checking the script; windows too short (one bad second sets the number) |
| Self-test, 12 High, 40 ms busy loop per frame while throwing | 16.9% | Deliberately slowed |
| 2 profiled runs, half caps, unminified build | 41.4% (32), 84.7% (12) | Profiler running |
| 2 traced runs, half caps, unminified build | 36.2% (32), 88.3% (12) | Tracing running |
| 2 profile attempts | none | Failed before measuring: the server still served the old `index.html` after a rebuild |

The first smoke run counted 0 seats in view (it measured the wrong element) and the second ran scrolled down, with 10 of 12 seats in view. The script now scrolls to the top of the table before the windows, in all four.

## Where the time goes (half caps, High)

Renderer main thread, seconds busy in about 12.3 s, from a DevTools trace:

| | 32 idle | 32 throwing | 12 idle | 12 throwing |
|---|---|---|---|---|
| All | 5.4 | **12.2** | 3.4 | 9.2 |
| Script (`FunctionCall`) | 0.47 | 3.93 | 0.39 | 2.33 |
| Style (`UpdateLayoutTree`) | 1.55 | 1.93 | 0.76 | 1.63 |
| `Layerize` | 0.04 | 1.49 | 0.02 | 0.81 |
| `PrePaint` | 0.78 | 0.65 | 0.43 | 0.66 |
| `HitTest` | 0.03 | 0.60 | under 0.02 | 0.22 |
| `Commit` | 0.48 | 0.46 | 0.30 | 0.48 |
| `Paint` | 0.06 | 0.44 | 0.02 | 0.30 |
| `Layout` | under 0.03 | 0.27 | under 0.02 | 0.15 |

- At 32 players the main thread is full while throwing. The idle table already uses 44% of it, mostly style work.
- The cost is spread out: script, then layers, paint and hit testing. No single item is large enough to close the gap alone.
- **One cheap target, not changed here.** `ThrowLayer`'s layout effect searches every seat (`findAvatarBox`) for every entry each time the entries change. In the CPU profile it and its DOM query take 6.0% of samples at 32 players and 1.7% at 12. Reusing the box already measured for an entry would remove most of that. It would not turn 41% into 90%.
- **Not tried:** whether class moves, splat fade-outs, flights or React re-renders cost most. That needs runs with each switched off.

Profiles and traces (not in the repo, and in a scratch folder that may be cleared): `C:\Users\Preston\AppData\Local\Temp\claude\s\345097147442\scratchpad\58-15\`.

## The script detects a slowdown

With `--slow-throwing-ms 40` (a busy loop in the page, in the throwing windows only) the run gave throwing 13 / 10 fps against idle 60 / 59, a ratio of 16.9%, 110 frames over 50 ms, and MISSED. A plain run of the same length just before gave 81.0%. Idle windows stayed at 60 fps.

## Task Commits

1. **Task 1: Throttled throw scenario** - `f57ba816` (test)
2. **Task 2: Measure, tune the caps** - `e2168668` (perf)

## Checks

| Check | Result |
|---|---|
| Smoke run of the plan's verify command, and eslint on the script | exit 0, four windows, noise, ratio, flights above 0 |
| `--base-url https://scrummonsters.com` | refused, exit 2, before a browser starts |
| `qualitySettings` and Simple table vitest files | 15 files, 399 passed |
| `e2e/simple-throw.spec.ts`, Chromium, 1 worker, built server with the new caps | 22 of 22 |
| Full unit tests (commit hook) | 217 files, 3235 passed, 3 skipped |
| `npm run check`, `npm run lint`, `npm run lint:names` | exit 0; 0 errors and 70 warnings; passed |

## Decisions Made

- **Metric.** "Slowest-5% fps" is the definition `throttled-battle.ts` already uses: the nearest-rank 5th percentile of frames per whole second, rounded down. It was fixed before the first run and not changed.
- **"Half" of 3 splats per avatar** is taken as 2.
- `dev_grant_class_xp` is accepted by the built server with `NODE_ENV=test`: class moves appeared, and the script fails on any refusal.

## Deviations from Plan

- **[Rule 1] Medium's caps changed without being measured** (16 to 12 splats, 3 to 2 per avatar). With High at 12, stepping down from High to Medium would otherwise have kept more splats.
- **Two more test files changed with the caps:** `throwStore.test.ts` (Low keeps one splat per avatar) and `e2e/simple-throw.spec.ts` (High shows two splats after three hits; the "hit 3 times" title is unchanged).
- **Added to the script:** `--slow-throwing-ms`, `--screenshot` and `--profile`.
- **The traces** came from a temporary copy of the script, deleted afterwards. They are not reproducible with the committed flags.

## For later plans

- The walkthrough should show the three misses and ask what to do. Options: accept them; optimise throwing (start with the seat search, then find the costly effect); or lower what Low draws at large tables. Reverting the caps is a one-line change per level plus the two test expectations.
- The server keeps `index.html` in memory: restart it after every `npm run build`.

## Not verified

- A real slow device or phone, Firefox and Safari. CDP slows the main thread only, not compositing or raster, which run in software here.
- Medium quality, and table sizes other than 12 and 32.
- The page sampler that counts thrown elements costs about 1% of main-thread samples while throwing and less while idle, so the ratios may be slightly pessimistic.
- `e2e/simple-throw.spec.ts` in Firefox and in the CI container with the new caps.
- At 32 players only 14 seats are in the 375x812 view, so throws at the others are not painted.

## Known Stubs

None.

## Added after landing: milder conditions

Same script and halved caps, High quality, one 12 s x 4 run each. `--throwers` was added for this: how many of the other players throw, each every 2 s.

| set-up | players | throwing | cpu | idle | throwing | noise | ratio |
|---|---|---|---|---|---|---|---|
| all32-full-speed | 32 | all | 1x | 60/60 | 60/60 | 0.0% | 100.0% |
| all32-half-speed | 32 | all | 2x | 60/60 | 60/60 | 0.0% | 100.0% |
| six-of-32 | 32 | 6 | 4x | 60/60 | 54/50 | 3.4% | 83.3% |
| four-of-12 | 12 | 4 | 4x | 60/60 | 59/58 | 1.7% | 96.7% |

So the big misses need both a slow device and nearly everyone throwing without pause. The profile puts about 65% of the time in the browser's own drawing work, not in this app's code. A fix would aim there: flights as compositor-only transforms, and art as cached images instead of inline SVG. Neither has been tried.

## Self-Check: PASSED

- `scripts/perf/simple-throw.ts` exists, is over 150 lines and sends `throw_item` every 2 s.
- Commits `f57ba816` and `e2168668` are on top of `64573270`.
- `QUALITY_BUDGETS` holds low 2/4/1, medium 8/12/2, high 12/12/2 (flights / splats / per avatar), and its test passes.
- Checks as in the table above. Nothing listens on port 5013.
