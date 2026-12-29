# Phase 65 walkthrough: link previews

- **Reviewed:** plans 65-01 and 65-02, with the recurring room fix (D-11)
- **Date started:** 2026-12-29
- **Pictures:** not kept in git, from a local production build

## Dev-data setup

In-memory server only. Nothing to undo.

## "No account needed" (D-06), checked 2026-12-29

| Check | Result |
|---|---|
| `server/auth/auth0.ts` has `authRequired: false` | yes |
| `join_lobby` asks for no sign-in | yes |
| Browser test: a guest joins with only a name | passes in Chromium, Firefox and on the production build |
| Live site: `/api/auth/login` | answers 200 with the game page, no login |

## Stops

| # | Screen (decisions) | Pictures | To mention | Feedback | Outcome |
|---|--------------------|----------|------------|----------|---------|
| 1 | Stop 1 of 4: Main picture (D-01, D-02, D-09) | `stop-main.png` | 290 KB, was 1089 KB | "Looks good" | accepted |
| 2 | Stop 2 of 4: Invite picture (D-03, D-04, D-09) | `stop-invite.png` | 246 KB, was 965 KB | "Looks good" | accepted |
| 3 | Stop 3 of 4: The three cards (D-05 to D-08, D-10) | `stop-cards.png` | Our drawing from the real tags, not a real app | "Looks good" | accepted |
| 4 | Stop 4 of 4: Where links lead, Back, recurring rooms (D-11) | `stop-link-good.png`, `stop-link-bad.png`, `stop-link-room.png` | A room page's tab, and a new bookmark of it, is now named "Your party needs you!". Told: a broken link gives no message (as before), and a room link opens on "Create Room" | "Looks good" | accepted; no message for broken links added |
