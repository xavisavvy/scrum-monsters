# Phase 65: Link Previews - Context

**Gathered:** 2026-12-29
**Status:** Ready for planning

<domain>
## Phase Boundary

What people see when a ScrumMonsters link is pasted into Facebook, Google Chat, iMessage and similar apps: the title, the description and the picture. Covers the site's public pages, invite links (`/join/<code>` and the `/game/<code>` page they lead to) and recurring room links (`/room/<name>`).

It does not change what happens when a person opens a link.

</domain>

<decisions>
## Implementation Decisions

### Main picture (home page and other public pages)
- **D-01:** **Heroes against one boss.** A few heroes on one side face one large boss in its lair, with the game's name big across it. A few big shapes, because chat apps shrink the picture to about a phone's width.
- **D-02:** **The boss is the Deadline Dragon.**

### Invite picture
- **D-03:** **Two pictures in total:** the main one, and one for invites. No picture per game mode.
- **D-04:** **The invite picture shows a party with an empty spot:** heroes lined up before the boss with one glowing empty place, and the words "Your party needs you".

### Invite wording
- **D-05:** **Just the invitation.** The title and description are the same for every game: no game code, lobby name, game mode, player count or state.
- **D-06:** **Playful title, plain description.** Title: "Your party needs you!" Description, in this spirit: "Join your team's planning poker game on Scrum Monsters. No account needed." Someone in a work chat must be able to tell what the link is.

### Which links
- **D-07:** **Ended games and wrong codes preview as the same invitation.** The preview never looks the game up, so it cannot show which codes are live.
- **D-08:** **Recurring room links (`/room/<name>`) get the invite preview too.** It never repeats the room's name.

### Approved proofs (2026-12-29)
- **D-09:** **The user approved both pictures at full and chat size:** `proofs/main-v1.png` and `proofs/invite-v1.png` (chat view: `proofs/chat-size-v1.png`). Ship these compositions unchanged; only compression may differ. They are drawn from `proofs/main.html`, `proofs/invite.html` and `proofs/base.css` at 1200x630. A visible change needs a new approval.
- **D-10:** **The home page title becomes "Scrum Monsters: Planning Poker with Boss Battles"**, in both places that hold it.

### Recurring rooms (added 2026-12-29)
- **D-11:** **The invite link and QR code shown inside a recurring room use the room's own `/room/<name>` link.** Today they show `/join/<NAME>`, which ends on the home page with an error. The user approved adding this fix. It needs two more, found while building: rooms are saved in lower case but looked up in capitals, so nobody can get into one, and "Create Room" replaces a room that is already open.

### Carried forward from the roadmap
- Previews never show player names, tickets or votes, and fetching one never joins or changes a lobby.
- The user approves both pictures before they ship, seen at the small size chat apps use. Done, see D-09.

### Claude's Discretion
- File format and compression, as long as the pictures look the same as the approved proofs.
- Titles and descriptions of the other public pages. Today's texts can stay unless they read badly. The home title is decided (D-10).
- How invite and room links serve their preview, provided people who open them still land where they do today.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

- `.planning/ROADMAP.md` (Phase 65) - goal and success criteria
- `docs/features/RECURRING_ROOMS.md` - how `/room/<name>` links work
- `.planning/phases/59-new-bosses/59-IMAGE-PROMPTS.md` - how earlier art was described, if new art is needed

No external specs. Research must collect each app's current rules (picture size, file weight, redirects, caching) from the apps' own documentation.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `server/seoMiddleware.ts`: puts the title, description and picture tags into the page on the server, with escaping (`injectMetaTags`, `getMetaForPath`). Tests in `server/seoMiddleware.test.ts`.
- `client/public/images/`: `bosses/deadline-dragon.png` (1536x1024, see-through background), `avatars/*.png` (1024x1024), `lairs/*.png` (1408x768).
- `client/public/fonts/press-start-2p.woff2`: the game's pixel lettering.
- `client/public/og-image.png`: today's 1200x630 picture, only the name on purple. To be replaced.

### Established Patterns
- `server/seoMiddleware.ts` and `client/src/components/seo/metaConfig.ts` hold the same texts twice and must stay in step.
- The site writes its name as "Scrum Monsters" in titles.
- A missing file answers 404 with no saving (`server/vite.ts`). The proxy in front saves images for a while, so a new picture under an old address may show the old one: use a new file name.

### Integration Points
- `server/routes.ts` `/join/:lobbyId`: answers 302 to `/game/<CODE>`, or to `/?error=invalid-invite` when the code has the wrong shape.
- `server/routes.ts` `/room/:roomId`: answers 302 to `/?room=<name>`, which previews as the home page.
- `client/src/pages/GamePage.tsx`: sets its own page title with the lobby's name in the browser (`getGameMeta`). An app that runs the page's scripts could read it, which would break D-05.

### Checked on the live site (2026-12-29)
- `/` and `/game/ABC123` return their tags to Facebook, WhatsApp, Slack and Google crawler names.
- `/join/ABC123` returns a bare 302 with no tags. `/game/ABC123` is titled "ABC123 - Scrum Monsters Battle", which D-05 replaces.
- The user's 2026-12-25 screenshot showed an invite link with only the bare domain. The cause is not known: a redirect the app does not follow is a guess to check.

</code_context>

<specifics>
## Specific Ideas

- The user asked for a "pretty / informative / engaging image to unfurl".
- "No account needed" must be true when this ships. Production has no sign-in today; check again before release.

</specifics>

<deferred>
## Deferred Ideas

None - discussion stayed within phase scope

</deferred>

---

*Phase: 65-Link Previews*
*Context gathered: 2026-12-29*
