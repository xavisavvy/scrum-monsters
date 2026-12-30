# Throttled battle perf harness

Measures a CPU-throttled observer page (the host) in an 11-player lobby and battle (host + 10 socket bots). Used for the 55.1 BEFORE and AFTER numbers (plan 04 and plan 11).

It is not part of the Playwright suite (it lives outside `e2e/`) and is not type-checked by `npm run check`, so CI never runs it.

## Prerequisites

- A server running at the base URL. For realistic numbers use `npm run build` then `npm run start` (production build). Production start needs `DATABASE_URL` and related env; `npm run dev` also works but is slower, so compare dev with dev and prod with prod.
- Playwright Chromium installed.
- Never point `--base-url` at scrummonsters.com. The harness opens real sockets and generates load.

## Usage

```bash
npx tsx scripts/perf/throttled-battle.ts --cpu 4 --players 10 --quality none --label baseline --out perf.md
```

| Flag | Meaning | Default |
|---|---|---|
| `--cpu <4\|6>` | CPU throttle rate | 4 |
| `--players <n>` | bot players | 10 |
| `--quality <none\|auto\|low\|medium\|high>` | `none` leaves localStorage alone; otherwise seeds `scrum-monsters-quality-settings` | none |
| `--label <text>` | label column | run |
| `--lobby-seconds <n>` | lobby scene length | 15 |
| `--battle-seconds <n>` | battle scene length | 30 |
| `--out <path>` | markdown file rows are appended to | perf-results.md |
| `--base-url <url>` | server under test | http://localhost:5000 |
| `--build <dev\|prod>` | override build detection (dev serves `/@vite/client`, prod serves hashed `/assets`) | auto |
| `--headed` | show the browser | off |
| `--profile <path>` | record a CDP CPU profile (`Profiler`, 1 ms sampling) over the battle measurement window and write it to `<path>` (`.cpuprofile`, opens in DevTools > Performance). Implies `--snapshot`. | off |
| `--snapshot` | print a DOM/rendering snapshot of the battle window after the table (see below) | off |

One row per scene (lobby, battle) is appended:
`| label | build | cpu | quality | players | scene | median fps | p5 fps | frames >50ms | long tasks | script ms | style ms | layout ms |`

### Diagnostics (`--profile`, `--snapshot`)

Neither flag changes the table. With `--snapshot` the harness injects page probes before load and prints, after the table:

- DOM node count, running animations (`document.getAnimations()`, grouped by animation name and target element) and canvases, captured in a `requestAnimationFrame` callback at the end of the battle window;
- React commits in the window (a `__REACT_DEVTOOLS_GLOBAL_HOOK__` stub counting `onCommitFiberRoot`; the dev build's react-refresh wraps it) and, for the last 5 s, how often each component rendered and which components were the update origin (rendered while no ancestor did);
- WebSocket messages handled per second;
- how late CDP answered after the window (a large value means the main thread had a task backlog) and any WebGL/context console messages, tagged with the harness step.

The snapshot is taken in the page rather than through CDP, because a saturated main thread can serve `page.evaluate` many seconds late. Probe overhead is below 0.1 % of the profile.

Keep `.cpuprofile` files out of the repo (write them to a temp directory). Under CDP CPU throttling the profile's own clock runs slower than wall time (a 30 s window spans about 70 s of profile time), so compare percentages, not absolute milliseconds.

Both BEFORE and AFTER runs must use the same build mode and machine, or the numbers are not comparable. Headless Chromium uses software GL (SwiftShader) unless the machine exposes a GPU, so absolute FPS is low; compare ratios between runs.

# Throttled throwing harness

`simple-throw.ts` checks that a busy throwing table stays smooth on a slow machine (phase 58, plan 15). One throttled Chromium page is the host at 375x812 on an open Simple table. Socket bots fill the other seats, have all voted and are Expert, so class moves happen. It measures four windows in the order idle, throwing, idle, throwing. While throwing, every bot throws a random item at a random other voter every 2 s. The bots stay connected and voted in the idle windows.

The bar: throwing's slowest-5% fps is at least 90% of idle's.

## Set-up

It needs the production bundle. With `DATABASE_URL` unset (not empty, which fails validation), `NODE_ENV=test` serves the built client with in-memory storage and accepts `dev_grant_class_xp`:

```bash
npm run build
env -u DATABASE_URL NODE_ENV=test PORT=5013 LOG_LEVEL=warn node dist/index.js
```

The script stops if the page is not the production bundle, and refuses any host but `localhost` and `127.0.0.1`.

## Usage

```bash
npx tsx scripts/perf/simple-throw.ts --players 16 --quality low --label low-16 --out perf-throw.md
```

| Flag | Meaning | Default |
|---|---|---|
| `--players <n>` | seats, host included, 2 to 16: a phone's table has no more | 12 |
| `--quality <high\|low>` | quality level, always with Full animations | high |
| `--cpu <n>` | CPU throttle rate, on for the whole run | 4 |
| `--window-seconds <n>` | length of each window | 12 |
| `--label <text>` | label column | run |
| `--out <path>` | markdown file the row is appended to | perf-results.md |
| `--base-url <url>` | local server under test | http://localhost:5013 |
| `--slow-throwing-ms <n>` | self-test: block the page this long per frame in the throwing windows only | 0 |
| `--screenshot <path>` | picture of the table just before the first throwing window | off |
| `--profile <prefix>` | CPU profiles of the first idle and throwing windows, plus main-thread times and the top self-time functions. Build the client with `npx vite build --minify false` to get readable names; keep the files out of the repo. A profiled run is for diagnosis, not for the numbers. | off |

## Reading the output

Run nothing else heavy at the same time.

- **fps per second** lists the frames painted in each whole second (`requestAnimationFrame`, recorded in the page). Headless Chromium caps at 60.
- **median** and **p5** (slowest-5% fps) are the nearest-rank percentiles of those seconds, rounded down, as in `throttled-battle.ts`. The result row pools both windows of a kind.
- **noise** is the difference between the two idle windows' p5. Over 10%, the verdict is `NOISY, rerun`: use longer windows.
- **ratio** is throwing p5 over idle p5, and **verdict** is `MET` at 90% or more. A miss still exits 0.
- **start**, **end** and **max** count the thrown items, splats, marks and class moves on the page. The run fails if an idle window has any, if no item was ever seen in flight, if something is still there 15 s after throwing stops, or if the server refused a bot.

Limits: the CPU throttle slows the page's main thread only, not compositing or raster (software GL here). The server allows 8 throws a second per lobby and a flight takes 650 ms, so only about 5 items are ever in the air: the splat caps are exercised, the flight caps of Medium and High are not.

To check that the script can see a slowdown, run with `--slow-throwing-ms 40`. It must report `MISSED` with a far lower ratio than a plain run.
