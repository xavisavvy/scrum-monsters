# Phase 58 deferred items

Found during 58-14 and left alone: neither is caused by this phase.

- **The dev server exits on a browser `console.error` when run under a coding agent.** `server/vite.ts` calls `process.exit(1)` in Vite's `customLogger.error`, and Vite forwards the browser console into that logger when it sees `AI_AGENT`, `CLAUDECODE` or `CLAUDE_CODE`. It happened in a long local e2e run: after enough page loads `/api` is rate limited, the client logs "Auth check failed", and the server stops. A normal terminal and CI don't forward the console. Workaround: `env -u AI_AGENT -u CLAUDECODE -u CLAUDE_CODE` when starting the server.
- **In Firefox, Tab gets stuck in the hidden YouTube music frame.** The frame is the last thing on the page. In headless Firefox, focus had not left it after 400 Tab presses at the Simple table. Chromium moved on. Not checked in a desktop Firefox; if it holds there too, it is a keyboard trap (WCAG 2.1.2), and `tabindex="-1"` on the frame is the likely fix.
- **In Firefox, React sometimes can't read the browser's current event, and an update is lost.** This is the cause of the intermittent `simple-table.spec.ts` "manual reveal" failure. React reads `window.event` when state changes; on some loads Firefox returns an event the page may not touch, and reading it throws `Permission denied to access property "type"` (or `"timeStamp"` in the development build).
  - **Effect:** in a development build it can throw during render, which shows "Scrum Monsters was updated". In the production build the update is lost and no crash was seen in 130 table loads.
  - **How often:** 14 of 100 loads of the production table page in Playwright's Firefox 159. Launching that Firefox normally, with nothing controlling it, gave 4 of 30. A stock Firefox was not tested.
  - **Not from this phase:** the calls come from `useTableLayout.ts`, `useViewport` and store updates, which are older.
  - **Likely fix:** in `client/src/main.tsx`, before React starts, wrap the `window.event` getter so an unreadable event comes back as `undefined`.

Left open by the code review (`58-REVIEW.md`), all minor:

- **Keyboard focus is lost if the target leaves while the throw picker is open** (`TableSeat.tsx`). It drops to the page; moving it to the table would fix it.
- **32 players all throwing without pause reach the lobby cap of 8 a second**, and about half the throws are dropped with no message. If a playtest shows it, let the cap grow with the number of players.
- **Leaving and rejoining resets the thrower's 2-second wait.** The hit limit and the lobby cap still hold.
- **No test covers the per-connection flood caps** in `server/websocket.ts`: they are switched off under test.
- **A first vote cast during discussion doesn't count towards the class-move unlock**, because it sends no `estimation:vote_cast`.

Not tested on a real phone: flights (Android phones start on Low quality, which hides them, and the user kept that), and the table held sideways.
