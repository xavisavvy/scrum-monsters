# Phase 58 deferred items

Found during 58-14 and left alone: neither is caused by this phase.

- **The dev server exits on a browser `console.error` when run under a coding agent.** `server/vite.ts` calls `process.exit(1)` in Vite's `customLogger.error`, and Vite forwards the browser console into that logger when it sees `AI_AGENT`, `CLAUDECODE` or `CLAUDE_CODE`. It happened in a long local e2e run: after enough page loads `/api` is rate limited, the client logs "Auth check failed", and the server stops. A normal terminal and CI don't forward the console. Workaround: `env -u AI_AGENT -u CLAUDECODE -u CLAUDE_CODE` when starting the server.
- **In Firefox, Tab gets stuck in the hidden YouTube music frame.** The frame is the last thing on the page. In headless Firefox, focus had not left it after 400 Tab presses at the Simple table. Chromium moved on. Not checked in a desktop Firefox; if it holds there too, it is a keyboard trap (WCAG 2.1.2), and `tabindex="-1"` on the frame is the likely fix.
- **`simple-table.spec.ts` "manual reveal" failed intermittently on Firefox.** 3 of 24 local runs ended on the app's "Scrum Monsters was updated" screen, which catches any error thrown while a route renders. It did not recur with tracing on, so the error is unknown. It was not run against the code before 58-14.
