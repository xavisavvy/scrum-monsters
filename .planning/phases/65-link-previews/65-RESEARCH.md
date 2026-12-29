# Phase 65: Link Previews - Research

**Researched:** 2026-12-29
**Confidence:** HIGH for our code, MEDIUM for app rules (several apps publish none)

## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** **Heroes against one boss.** A few heroes on one side face one large boss in its lair, with the game's name big across it. A few big shapes, because chat apps shrink the picture to about a phone's width.
- **D-02:** **The boss is the Deadline Dragon.**
- **D-03:** **Two pictures in total:** the main one, and one for invites. No picture per game mode.
- **D-04:** **The invite picture shows a party with an empty spot:** heroes lined up before the boss with one glowing empty place, and the words "Your party needs you".
- **D-05:** **Just the invitation.** The title and description are the same for every game: no game code, lobby name, game mode, player count or state.
- **D-06:** **Playful title, plain description.** Title: "Your party needs you!" Description, in this spirit: "Join your team's planning poker game on Scrum Monsters. No account needed." Someone in a work chat must be able to tell what the link is.
- **D-07:** **Ended games and wrong codes preview as the same invitation.** The preview never looks the game up, so it cannot show which codes are live.
- **D-08:** **Recurring room links (`/room/<name>`) get the invite preview too.** It never repeats the room's name.
- **D-09:** **The user approved both pictures at full and chat size:** `proofs/main-v1.png` and `proofs/invite-v1.png` (chat view: `proofs/chat-size-v1.png`). Ship these compositions unchanged; only compression may differ. They are drawn from `proofs/main.html`, `proofs/invite.html` and `proofs/base.css` at 1200x630. A visible change needs a new approval.
- **D-10:** **The home page title becomes "Scrum Monsters: Planning Poker with Boss Battles"**, in both places that hold it.
- Carried forward: previews never show player names, tickets or votes, and fetching one never joins or changes a lobby. The user approves both pictures before they ship (done, D-09).

### Claude's Discretion
- File format and compression, as long as the pictures look the same as the approved proofs.
- Titles and descriptions of the other public pages. Today's texts can stay unless they read badly. The home title is decided (D-10).
- How invite and room links serve their preview, provided people who open them still land where they do today.

### Deferred Ideas (OUT OF SCOPE)
None.

## Phase Requirements

None assigned yet (ROADMAP says TBD). Use the four success criteria, called SC1 to SC4 below.

## Summary

The tag injection already works. Four things are missing: the two pictures, invite wording, tags on `/join` and `/room`, and a few extra picture tags.

For `/join` and `/room`, **delete the two server redirects**. The ordinary page is then served with 200 and invite tags, and the client router forwards people. The client already has both routes. No inline script, no meta refresh, no new code on the server apart from one line in `server/vite.ts`. The catch: the client loaders must use `replace()`, not `redirect()`, or the Back button gets stuck.

Ship the pictures as **JPEG, quality 88, no color subsampling (4:4:4)**: about 290 KB (main) and 246 KB (invite), from 1.09 MB and 965 KB. That is under WhatsApp's documented 600 KB and the widely reported 300 KB.

No new packages, so no package legitimacy audit is needed.

## Project Constraints (from CLAUDE.md)
- Conventional Commits; PR title scopes limited to auth/game/ui/api/db/infra/deps/ci.
- The retired app name must not appear anywhere (`npm run lint:names`).
- Tests: Vitest beside the source; Playwright in `e2e/`.
- A push to `main` deploys to production. There is no staging.

## Architectural Responsibility Map

| Capability | Tier | Why |
|---|---|---|
| Preview tags | Server (`server/seoMiddleware.ts`) | Preview fetchers mostly run no scripts |
| Forwarding people from `/join`, `/room` | Browser (`client/src/routes.tsx`) | Fetchers must stay on the tagged page |
| Pictures | Static files (`client/public/`) | Served by express.static, cached by the proxy |
| Tab title in game | Browser (`GamePage`, `metaConfig.ts`) | Set after load |

## 1. Rules per app

D = documented by the app, C = community-reported, U = unknown.

| App | Picture | Redirects / fetch | Cache and refresh |
|---|---|---|---|
| Facebook, Messenger | D: under 8 MB; 1200x630 best, 600x315 minimum for large, about 1.91:1. Give `og:image:width/height` so the first share shows the picture | D: uses the last page of the redirect chain; tags within first 1 MB; "a few seconds"; gzip; honor or ignore Range | D: cached by URL, a changed picture needs a new URL; refresh with Sharing Debugger |
| WhatsApp | **D: under 600 KB**, at least 300 px wide, ratio 4:1 or less; `og:title`, `og:description`, `og:url` not empty; `<head>` within 300 KB. **C: often fails above about 300 KB** | U: redirects. D: preview should appear within 10 s | U |
| iMessage | D: at least 900 px wide; page under 1 MB, all assets under 10 MB; advises against text in pictures | **D: follows server redirects; does not follow meta refresh; runs no JavaScript** | U. C: add `?v=2` to re-fetch |
| Discord | D: png, jpg, gif, webp, avif | D: one GET, no scripts, at most 5 redirects, 2xx, 10 s total | D: about 30 min; `?v=2` |
| Slack | U: size limit | D: uses Range to read as little as it can; ignores robots.txt. U: redirect limit | D: about 30 min |
| LinkedIn | D: under 5 MB, at least 1200x627, about 1.91:1; `og:title/image/description/url` | U | C: Post Inspector refreshes |
| X | C (quoted from X docs by search): under 5 MB; jpg, png, webp, gif; needs `twitter:card` | U | U |
| Google Chat | U (no public rules) | C: reads Open Graph, runs no scripts, agent `Google-Chat/1.0` | C: cached; a new query string re-fetches |
| Teams | U | U | U |

The main unknowns are Google Chat and Teams. Only real use after release settles them.

Note: Apple advises against text in pictures. The approved pictures have large text and passed the chat-size check, so nothing to change.

## 2. Redirect or 200

| | (a) keep 302, fixed tags on `/game` | (b) 200 with tags on `/join`, `/room` |
|---|---|---|
| Apps | Facebook, iMessage, Discord follow (D). WhatsApp, Google Chat, Teams unknown | Every app reads a plain 200 |
| `/room` | Redirects to `/?room=`, which needs extra handling to preview as an invite | Falls out of the same change |
| Risk | The 2026-12-25 bare-domain screenshot stays unexplained | Client routing must preserve today's landing |

**Recommend (b).** Why the screenshot showed only the domain is still unknown; (b) removes the redirect as a possible cause.

**How (b) works**
- Delete `app.get('/join/:lobbyId')` and `app.get('/room/:roomId')` in `server/routes.ts`. The requests fall through to the page (`serveStatic` in production, the Vite catch-all in dev).
- In `server/vite.ts`, exempt these paths from the "a dot means a missing file" 404: `if (!path.extname(req.path) || /^\/(join|room)\//i.test(req.path)) return next();`. Without this, a link with a trailing period (`/join/ABC123.`) returns 404.
- The client does the checks the server did:

```ts
import { replace } from 'react-router';
// join/:lobbyId
loader: ({ params }) => {
  const code = params.lobbyId ?? '';
  return replace(/^[A-Z0-9]{6}$/i.test(code) ? `/game/${code.toUpperCase()}` : '/?error=invalid-invite');
}
// room/:roomId: invalid -> replace('/?error=invalid-room-id');
// not lowercase -> replace(`/room/${lower}`); otherwise return null
// index loader: change its redirect() calls to replace()
```

**Checked points**
- **Back button:** in react-router 8.5.3, `redirect()` from a loader adds a history entry (`PUSH`); only `replace()` replaces it (read in `lib/router/router.js`). Today `/room/x` already goes 302, `/?room=x`, then `redirect()`, so Back is probably trapped now (inferred, not reproduced).
- **CSP:** the server sends none (no helmet; live headers confirm). No inline script is added anyway.
- **Scripts disabled:** the app is blank without scripts today too. No loss.
- **Query strings:** `replace()` to a bare path drops them, as today.
- **Invalid code:** same landing as today, and the preview is the same invitation (D-07).
- **Tests expecting 302:** none found in `server/`, `tests/`, `e2e/` or client tests. E2E uses `page.goto('/join/<id>')` then clicks Join, which keeps working.
- **Docs:** update the redirect code shown in `docs/features/RECURRING_ROOMS.md`.

**og:url and canonical on invite pages: use the page's own address** (path only, as the code does today).
- The card shows title, description, picture and domain, not the path. The address contains only what the person pasted.
- Facebook treats `og:url` as the real address and takes the preview from it. Pointing it at `/` gives the home preview. Pointing it at a shared `/join` page hides the code, but a click on the card would likely lose the invite (C: clicks follow `og:url`).
- Leaving it out breaks WhatsApp's documented requirement.
- "Never shows the code or room name" therefore applies to title, description and picture. State this in the plan.

## 3. Fetching never joins or changes a lobby

- Server: `/game/*` and `/join/*` only read the path and return HTML. No lobby lookup, no session cookie (`saveUninitialized: false`).
- Socket connection alone creates nothing; lobbies change only on emitted events.
- Client `/game/<CODE>`: `GamePage` sends `join_lobby` or reconnect **only if localStorage holds a saved name or token**. A fresh fetcher is sent to `/play?join=CODE`, where nothing is sent until Join is pressed.
- Client `/room/<name>`: `RoomJoin` sends nothing until a button is pressed.
- iMessage and Discord document that they run no scripts.

**Title leak:** `GamePage` sets `<title>`, `og:*` and canonical from the lobby name and code. A fetcher cannot join, so it never gets the name, but it could read the code in the title or canonical.

**Smallest fix:** `getGameMeta()` takes no arguments and returns title `Scrum Monsters Battle`, the invite description and picture, and no `canonicalPath`. In `PageMeta`, render `og:url` only when `canonicalPath` exists (today it falls back to the home address). Side effect: a player's browser tab no longer shows the lobby name.

## 4. Picture tags today

| Item | Finding |
|---|---|
| Absolute URL | Yes: `process.env.SITE_URL` or `https://scrummonsters.com`; the client hardcodes the same |
| `og:image:width/height/type/alt`, `twitter:image:alt` | **Missing. Add all** |
| `twitter:card` | `summary_large_image`, keep |
| Duplicates with `index.html` | None: it has no title, description or OG tags |
| robots.txt | None (404), so nothing is blocked |
| Bot or user-agent blocks | None in the app; live GETs as Facebook, WhatsApp and Slack got 200 |
| Rate limit | `htmlLimiter`, 2000 per 15 min per IP, covers pages and pictures. Not a concern |
| CSP, CORP, COEP | None sent |
| Compression, Range | Live HTML is gzipped by the proxy; static files answer Range with 206 |
| Proxy cache | Pictures cached about a day. **Use new file names** |
| http, www | `http` answers 301 to https; `www` answers 200 |

## 5. Compression (measured on the approved PNGs, files in scratchpad)

| Encoding | Main | Invite | Verdict |
|---|---|---|---|
| Original PNG | 1089 KB | 965 KB | Too heavy |
| Lossless PNG | 1026 KB | 904 KB | Too heavy |
| 256-color PNG, no dither | 329 KB | 303 KB | Visible banding in dark gradients |
| **JPEG q88 4:4:4** | **290 KB** | **246 KB** | **Looks identical at 200% crop (main checked)** |
| JPEG q90 4:4:4 | 318 KB | 269 KB | Main just over 300 |
| WebP q90 | 181 KB | 148 KB | Color resolution halved; support in WhatsApp and iMessage unconfirmed |

One-off command using Pillow 12.3 already on this machine (no repo dependency; ImageMagick is also installed):

```bash
python -c "from PIL import Image;import sys;Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2],quality=88,subsampling=0,optimize=True,progressive=True)" IN.png OUT.jpg
```

Output names: `client/public/og-main-v2.jpg` and `client/public/og-invite-v1.jpg`. Keep `og-image.png`, since old shares still point at it (Facebook advises keeping old pictures online). Compress the approved PNGs; do not re-render the HTML. Compare both outputs to the proofs by eye.

## 6. "No account needed"

True. The `join_lobby` handler (`server/websocket.ts`) has no sign-in check, so it holds even if Auth0 were switched on. A guest needs only a name.

## 7. Places to change

| File | Change |
|---|---|
| `server/seoMiddleware.ts` | Home title, new main picture, one invite entry for `/join`, `/game`, `/room` (no path values in text), picture tags |
| `client/src/components/seo/metaConfig.ts` | Home title, default picture, `getGameMeta()` |
| `client/src/components/seo/PageMeta.tsx` | Picture tags to match; `og:url` only with `canonicalPath` |
| `client/src/pages/GamePage.tsx` | Call `getGameMeta()` |
| `client/src/routes.tsx` | Join, room and index loaders |
| `server/routes.ts`, `server/vite.ts` | Remove two routes; one-line 404 exemption |
| `server/seoMiddleware.test.ts` | Current tests expect the code in the `/game` title ("escapes the lobbyId where it flows into title"). Rewrite: the path now reaches only `og:url`/canonical, and escaping must stay |
| `docs/features/RECURRING_ROOMS.md` | New routing |

No other hits: `index.html` has no title, `manifest.json` has no home title, there is no JSON-LD, and no e2e test asserts the title or picture. `MenuPage.tsx:117` shows "Battle Tickets in Epic JRPG Style!" as an on-screen heading; D-10 does not cover it, leave it. Other public page titles and descriptions can stay.

## Patterns

```
pasted link -> GET /join|room|game/... -> page + invite tags (200)
                 fetcher: reads tags, fetches og-invite-v1.jpg, stops
                 person:  scripts load -> replace() -> same landing as today
```

```ts
if (/^\/(join|game|room)(\/|$)/i.test(path)) return INVITE_META;
```

**Don't hand-roll:** no user-agent sniffing for bots (every new app would be missed), no meta refresh (iMessage does not follow it), no inline forwarding script, no image pipeline in the build.

## Common Pitfalls
1. `redirect()` in place of `replace()` traps the Back button.
2. A trailing period on a link returns 404 without the `vite.ts` exemption.
3. Escaping: the path still goes into `og:url` and canonical. Keep `escapeHtmlAttr`.
4. Reusing `og-image.png` shows the old picture from the proxy and app caches.
5. The two text copies drift. Add a test comparing them.
6. Checking with a link already shared shows the cached card. Add `?v=2`.

## Runtime State
Not a rename. The only stored state is preview caches in third-party apps (Facebook keeps them until re-scraped). Old messages keep their old cards. No data migration.

## Environment Availability

| Tool | Used for | Available |
|---|---|---|
| Pillow 12.3 / ImageMagick 7.1.2 | One-off compression | Yes |
| Vitest, supertest, Playwright | Tests | Yes, in repo |

## Validation Architecture

| Property | Value |
|---|---|
| Framework | Vitest (supertest for server), Playwright |
| Quick run | `npx vitest run server/seoMiddleware.test.ts server/vite.test.ts` |
| Full | `npm test && npm run check && npm run lint && npm run lint:names` |

| SC | Automated check | Type / file | Only a person can check |
|---|---|---|---|
| SC1 | `/` has the new title and all picture tags; picture files exist, are 1200x630 (read the JPEG header) and under 300,000 bytes; server and client texts match | unit, `server/seoMiddleware.test.ts` (extend) | Card appears in Facebook, Google Chat, iMessage |
| SC2 | GET `/join/ABC123`, `/room/daily-standup`, `/join/ABC123.` answer 200 with invite tags (`serveStatic` + supertest) | integration, `server/vite.test.ts` (extend) | Invite reads as an invitation in those apps |
| SC2 landing | `/join/abc123` ends on `/game/ABC123` or `/play?join=`; bad code ends on `/?error=invalid-invite`; `/room/X` ends on `/room/x`; Back leaves the app | e2e, new `e2e/link-previews.spec.ts` | - |
| SC3 | File size and dimensions as above | unit | Compressed JPEG against proof; approval already given (D-09) |
| SC4 | Title, description and picture identical for any code or room name; neither appears outside `og:url`/canonical; with empty storage, opening `/game/<CODE>` sends no `join_lobby`; `getGameMeta()` has no name or code | unit, `server/seoMiddleware.test.ts` and a `GamePage` routing test | - |

- Per task: quick run. Per wave: full. Before verify: full plus the new e2e spec.
- Wave 0: only the new `e2e/link-previews.spec.ts`.

**After release (person):** paste home, a `/join` link and a `/room` link into Facebook (run the Sharing Debugger first), Google Chat, iMessage; WhatsApp if handy. Optional check before release: run a production build behind ngrok with `SITE_URL` set to the ngrok address, and send the user a QR code.

## Security Domain

| ASVS | Applies | Control |
|---|---|---|
| V2, V3, V6 | No | Nothing changes |
| V4 Access control | Yes | Preview never looks a game up (no code probing) |
| V5 Input validation | Yes | Keep `escapeHtmlAttr` on the path; client loaders validate code and room shape and only redirect to fixed same-site paths |

## Assumptions Log

| # | Claim | Risk if wrong |
|---|---|---|
| A1 | Facebook card clicks follow `og:url` (community) | None for the recommendation: own address is safe either way |
| A2 | 300 KB WhatsApp ceiling (community) | None: we are under both limits |
| A3 | JPEG 4:4:4 progressive is read by every listed app | Low: JPEG is universal; verify after release |

## Open Questions (RESOLVED)
1. **Tab title and the lobby name. RESOLVED (orchestrator, 2026-12-29):** keep today's tab title for players who are in the lobby; set the name only when `currentLobby` exists, which a fetcher never has. Without a lobby, use the fixed invite texts. Drop the code and the canonical address in both cases. This replaces the "takes no arguments" fix in section 3.
2. **`/play?join=CODE`** (address bar of a new player) previews as the Play page. Outside the three link types. RESOLVED: leave it.

## Sources

Official:
- https://developers.facebook.com/docs/whatsapp/link-previews/
- https://developers.facebook.com/docs/sharing/webmasters/images/
- https://developers.facebook.com/docs/sharing/webmasters/crawler/
- https://developers.facebook.com/docs/sharing/webmasters/getting-started/versioned-link/
- https://developer.apple.com/library/archive/technotes/tn2444/_index.html (now TN3156)
- https://docs.discord.com/developers/link-previews/overview
- https://api.slack.com/robots
- https://www.linkedin.com/help/linkedin/answer/a521928

Community or search summaries (low confidence): WhatsApp 300 KB reports (support.wix.com, support.rankmath.com), Google Chat (opengraphplus.com/consumers/googlechat), X card limits (developer.x.com/cards/markup via search).

Code and live site: files named above; a few GETs on scrummonsters.com with crawler agents and code `ABC123`.

**Valid until:** about 2027-01-28.
