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

One row per scene (lobby, battle) is appended:
`| label | build | cpu | quality | players | scene | median fps | p5 fps | frames >50ms | long tasks | script ms | style ms | layout ms |`

Both BEFORE and AFTER runs must use the same build mode and machine, or the numbers are not comparable. Headless Chromium uses software GL (SwiftShader) unless the machine exposes a GPU, so absolute FPS is low; compare ratios between runs.
