# Phase 65: the cards on the live site and in the apps

Checked 2026-12-29, after pull request 325 was merged and deployed (`b4a27fa1`).

## What the live site sends

| Address | Status | Title |
|---|---|---|
| `/` | 200 | Scrum Monsters: Planning Poker with Boss Battles |
| `/join/ABC123` | 200 | Your party needs you! |
| `/join/ABC123.` | 200 | Your party needs you! |
| `/room/daily-standup` | 200 | Your party needs you! |
| `/game/ABC123` | 200 | Your party needs you! |
| `/images/no-such-file.png` | 404 | none, plain text |

- `og-main-v2.jpg` (290,280 bytes) and `og-invite-v1.jpg` (245,741 bytes) answer 200 as `image/jpeg` and match the files in the repo byte for byte.
- "No account needed" is still true: `/api/auth/login` answers with the page, so sign-in is not set up on the live site.

## What the apps showed

| App | Home page | Invite link | Room link |
|---|---|---|---|
| Facebook (Messenger, Android) | shown, screenshot | shown, screenshot of the preview while typing | not tested alone |
| Google Chat | shown, user's report | shown, user's report | not tested alone |
| iMessage | shown, user's report | shown, user's report | not tested alone |

- The room link sends the same title, text and pictures as the invite link, so the user was told it needs no test of its own.
- Messenger makes a card for only the first link in a message.
- Messenger's preview while typing crops the picture to a square; the empty spot stays in the middle.
- Not tested: a Facebook post, WhatsApp.
