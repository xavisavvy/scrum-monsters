# Phase 57 walkthrough: Simple round table

- **Reviewed:** the Simple round table (plans 57-02..57-11) at the 57-12 phone-walkthrough checkpoint
- **Date:** 2026-12-18
- **Server:** local dev, in-memory storage, `http://localhost:5002` (preview `dev-inmemory`)
- **Players:** browser host "Host" (Developers) plus socket bots from a scratchpad controller (not in the repo):
  Ada, Cleo, Eli, Gus (QA); Ben, Dev, Fay (Developers); Watcher (Spectators). Throwaway lobby "Table Walkthrough".

## Dev-data setup

In-memory server only. Nothing to undo: stopping the server drops the lobby.
- The browser pane's app setting **Animations** was "Reduced" (left from an earlier session); switched to
  **Full** for Stop 3. Restore it to Reduced in ⚙️ Settings after the walkthrough.
- Ticket 1 was finalized (Dev 8, QA 5) to reach a fresh round on ticket 2 for Stop 3.
- For Stop 5: "Back to Lobby" after the session ended, the estimation timer turned off in Lobby Settings,
  and ticket 1 started again (all voted, revealed).

## Stops

| # | Screen | How to reach | Feedback | Outcome |
|---|--------|--------------|----------|---------|
| 1 | Voting at 375 px portrait, 8 seats | Start round with 8 voters + 1 spectator | Seats stacked on each other; names cut off | Fixed (phone portrait, 8 voters): see commit below. Landscape phones and 32-voter tables still overlap: gap |
| 2 | Everyone voted, manual reveal | All 8 vote | Face-down cards covered the nameplates (regression from the Stop 1 fix) | Fixed: phone cards sit straight beside the seat, clear of the name row |
| 3 | Reveal with motion on | Host taps "Reveal cards", reduced motion off | None yet | Pass: staggered flip, all face-up 1.0 s after the tap (captured headless; see notes) |
| 4 | Discussion, ☕, re-vote, finalize | After reveal | None yet | Pass. Observation: empty lower half of the phone oval with 4 per side (the 1 px overflow was a misreading, see notes) |
| 5 | Landscape 667x375 and desktop 1280 | Back to Lobby, start ticket 1 again, all vote, reveal, resize | Landscape phone unusable; desktop cards cover names. User: fix both now | Fixed in 7432be4a and 9389dbd4 (also a layout hook that never updated after a reload) |
| 6 | The user's own phone over the LAN | http://192.168.0.161:5002/play (QR code), join 4FUQMM | Joined as "Phone test" on the Developers side, online; no issues reported. Before it: the screen-reader reveal line named the wrong nearest card. User: fix it now | No change for the phone; announcement fixed in 4d3e78a4 |

## Notes

- Stop 1 found: at 8 voters on 375 px, seat boxes were 109 px tall but placed 49 px apart, so the avatars
  stacked on each other and covered the nameplates and the "DEVELOPERS" label. The 57-12 e2e layout test
  checked seat count, scroll and target size, not overlap.
- Causes: `SpriteRenderer` always draws 60 px and ignores `size` (seats assumed 40/48 px); the host-only
  actions button (44 px tap target) added 44 px of row height; the host `*` badge used the page font size;
  `DEVELOPERS` in the pixel font is wider than its half of a phone oval.
- Fix: seat avatars scaled to 28 px (phone) / 48 px (wide); the actions button keeps its 44 px hit area with
  negative margins; nameplate text-xs; phone oval 3:5 (was 3:4); team labels in a row above the phone oval;
  phone nameplates 72 px (64 px under 360 px). Verified at 320x640 and 375x812: no overlap, no truncation.
- The e2e layout test now has a seat-overlap check, gated to phone portrait with 8 voters.
- **Gap (needs a geometry rework):** with the check on, these still overlap: 667x375 with 8 voters (the
  container is under 640 px so it uses the portrait layout, and 60dvh caps the oval at about 225 px); every
  32-voter case; and at 1024x768 with 32 voters the outermost stools are cut off at the screen edges.
- Correction: the "⋯" after each nameplate is the host-only player actions button (D-33), not a vote mark.
- Stop 2: after the Stop 1 fix shrank phone avatars to 28 px, the 32x44 card (anchored on the avatar and
  leaning toward the centre) reached down over the nameplate. On phones the card now sits straight across
  toward the centre line, 54 px out (76 px when the host's 44 px actions button shares the name row). The e2e
  overlap check now covers cards and the whole name row, and a seat's own card versus its own name row.
- Stop 2 checks that passed: status "Everyone has voted. Reveal when you're ready."; all 8 seats face-down
  (`data-state=hidden`) with no auto-reveal; "Reveal cards" pulses (framer-motion scale 1 to 1.05, ~1 s) with
  a green ring; the screen-reader count speaks at quarter steps and at "8 of 8 voted" (by design).
- **Fixed (was a regression from 81d65f93):** with the phone cards moved toward the centre line, the two card
  columns leave a 58 px gap at 375 px (cards at x 127-159 and 217-249), and the centre text ("8 of 8 voted",
  "☕ 1 wants a break", 128 px wide) now sits on top of the third and fourth rows of cards. The phone oval is
  too narrow for avatar + name row (116 px with the host actions button) + card + centre text.
  Phone layout redo (user chose "redo now"): the host actions button sits on the outer side of the avatar
  (left for Developers, right for QA), so the name row is one nameplate and the card offset is 54 px for
  everyone; the centre count and break line sit in a line above the phone oval. Verified at 320x640 and
  375x812, revealed state: no collisions, buttons on screen. The e2e helper now checks every piece (avatar,
  name row, card, actions button, centre text) and runs on phone portrait in both voting and revealed states.
- e2e "seats are stable when players come and go" failed once under 2 workers (`during[name]` undefined right
  after a bot disconnects) and passed 3/3 alone: a timing flake in the test, not the layout.
- The 15-minute round timer expired during the Stop 2 fixes and revealed the round ("Time's up. Cards
  revealed."); Stop 3 needs a new round.
- The ⚙️ Settings panel (not Phase 57) does not close on Escape, and it is translucent, so the page text
  shows through and makes it hard to read; it closes on an outside click.
- The spectator bench nameplate truncates "Watcher" to "Watc…".
- The ☕ hand card renders as a small faint cup glyph in the pixel font.
- Stop 3: the hidden browser pane throttles animation frames to 1 per second, so the flip was captured in a
  separate headless Chromium (375x812, reduced motion off) with a temporary spec, now deleted. Each card's
  rotateY was sampled every frame. Order: the Developers column top to bottom (Host 393 ms, Bot2 443, Bot4
  477, Bot6 526), then the QA column top to bottom (Bot1 560 ... Bot7 677); each flip lasts about 0.35 s and
  the last card lands at 1026 ms. This matches `getFlipDelayMs`: a 300 ms beat, then 40 ms per rank. The ☕
  card turns face-up like the others.
- The host's hand needs two taps: a card, then "Cast vote" (by design, D-11). A card tap alone highlights the
  card but leaves the seat empty.
- On a 375x812 phone the "Host switched to Simple mode" toast sits over the lobby's "Start Estimating!"
  button until it fades, so a quick tap after switching modes hits the toast.
- Stop 4 (375x812, ticket 2 in discussion): copy "Votes are in. Discuss and agree on an estimate." and
  "Changed your mind? Pick a card and tap Change vote."; "☕ 1 wants a break" above the oval; per-team results
  below: Developers "5 ×2, 8 ×1, 13 ×1 / Nearest: 8" with a value picker and "Finalize 8"; QA "5 ×3, ☕ ×1 /
  ✅ Consensus: 5". The host's hand keeps their revealed 5 selected; "Change vote" stays disabled until a
  different card is picked.
- Bot Fay re-voted 13 to 8: her card flipped in place (data-flips 1 to 2, same rect) and the Developers tally
  became "5 ×2, 8 ×2". The host picked 5 (not the suggested 8): "Picked: 5" with "Change"; "Finalize ticket"
  enabled only once Developers had a pick; "Advance Now" stayed disabled ("Advance Now unlocks when every
  team agrees."). Finalize ended the session (ticket 2 of 2): "Victory! All Objectives Complete!", Developers
  13 (8 + 5), QA 10 (5 + 5), total 23. "Victory!" wording is the deferred Simple end-screen item; "Avg. vote
  speed 2463.8s" reflects the long pause during the Stop 2 fixes.
- Observation: phone seats sit at fixed rows (y 15 + 14 per seat, sized for 6 per side), so with 4 per side
  the bottom ~40% of the oval is empty. Spreading seats by count would move seats as players join (seats are
  meant to stay put), so a fix probably shrinks the oval to the occupied rows instead. Belongs with the
  geometry gap.
- Observation: in discussion the page measured 376 px wide at a 375 px viewport (1 px sideways overflow);
  not seen in the voting state checks. Belongs with the geometry gap.
- The host bar is `sticky bottom-0` inside a container, but the window scrolls, so on phones it sits at the
  end of the page (228 px tall in discussion) rather than staying on screen.
- Stop 5, 667x375 (landscape phone), revealed: the container is under 640 px, so the portrait layout is
  used, but 60dvh caps the oval at 225 x 135 px. The two card columns (54 px out from each side) land on top
  of each other, hiding most of the Developers cards, and every avatar sits on the nameplate of the seat
  below. 42 collisions. Worse than the Stop 1 note, because the redo's 54 px card offset now crosses the
  centre line in a 135 px oval. Needs the layout picked by available height or aspect ratio (wide layout
  on short, wide screens), not width alone.
- Stop 5, 1280x800, revealed: the wide oval is 928 x 464 and the centre line "☕ 1 wants a break" sits inside
  it. The cards of the top seats (Host, Ada, Cleo, Eli) cover their own nameplates, the "DEVELOPERS" label
  runs into the host's nameplate, and the page is 1 px too wide (1281 at 1280). Not caused by the walkthrough
  fixes: before 5b5a7643 the wide card already sat 36 px from a 60 px avatar's centre along the seat angle,
  which reaches the name row for top seats. The e2e overlap check is gated to phone portrait, so it never
  looked at the wide layout.
- **Fixed after Stop 5 (user chose "fix both now"):**
  - 7432be4a: landscape screens use the wide oval down to 576 px. Wide tables under 800 px are compact: a
    1.6:1 oval, 40 px avatars, small cards, seats pulled 5% toward the centre so outer name rows (up to
    116 px with the host button) stay on screen. Wide cards sit straight beside the avatar toward the centre
    line, lifted above the name row; the host button sits at the outer end of the Developers name row. Team
    labels sit above the oval on every layout. The e2e overlap check now runs at every size with 8 voters
    (adds 1280x800), voting and revealed, and also checks team labels and off-screen seats.
  - 9389dbd4: `useTableLayout` read its container once on mount. After a reload the table renders nothing
    until the lobby arrives, so the layout never changed again (a rotated phone kept its first layout). It
    now uses a callback ref and also re-measures on orientation change. New unit test, plus an e2e test that
    reloads, rotates 375x812 to 667x375 and back, and checks overlaps; it fails on the old hook.
  - Verified: 13/13 Simple table e2e (32-voter cases excluded), 120 Simple unit tests, full unit suite in the
    pre-commit hook. In the pane: 320x640, 375x812, 640x900, 667x375, 768x1024, 1024x768 and 1280x800 all
    clear of collisions.
- Correction: the "1 px too wide" readings at Stops 4 and 5 were the emulated viewport (innerWidth 376 at a
  375 setting, 1281 at 1280); scrollWidth always matched innerWidth, so there is no sideways overflow.
- The hidden browser pane draws about one frame every 3 s, so resize events and ResizeObserver barely fire
  there; layout switching was verified in headless Chromium instead.
- The e2e helper now waits for the "Host switched to Simple mode" toast, which sits over the tickets panel's
  Add button at 1280 (the same toast covers "Start Estimating!" on a 375 px phone; see Stop 3).
- e2e runs against the dev server hit page-load stalls ("Loading Game...") when several ran at once; reruns
  passed. Separate from the layout.
- The fixed "Online" connection badge in the bottom-right corner covers whatever scrolls under it (Gus's
  name at 667x375).
- Lobby Settings: the Simple-mode "Auto-advance to next ticket on consensus" option still says "after the
  team attack" (Battle wording).
- Found while setting up Stop 6: the screen-reader reveal line disagrees with the team result panel. With
  Developers on 3, 5, 3 and a break, the panel says "Nearest: 3" but the live
  region says "Developers: Nearest 5". `SimpleScreen.tsx:123` passes `agreement.votedValues`, which is the
  de-duplicated set {3, 5}, while `TeamHalfResult` gets every vote. Reproduced after a reload.
  Correction: the nearest card is the median rounded up to a deck card, not the mean (3, 3, 5 gives 3;
  3, 5 gives 4, so 5). User: fix it now. Fixed in the next commit: the announcement now gets every vote of
  the team; a unit test covers it, and the pane's live region reads "Developers: Nearest 3".
- Stop 6 feedback (user, after the stop): on the phone, things changed size while scrolling as the address
  bar slid away. Cause: the portrait oval's height cap was `60dvh`, and dvh grows when the bar hides, so
  the oval and every seat moved mid-scroll. Now `60svh` (the height with the bar shown), which stays put.
  A unit test pins the unit (it fails on dvh). The pane confirms the cap applies at 375x812; a headless
  browser has no address bar, so the scroll itself needs a recheck on a real phone. The page's
  `min-h-dvh` only changes empty space below the content and was left alone.

## Gap closure walkthrough (57-13..57-18)

- Date: 2026-12-19. Reviewed: plans 57-13 to 57-18 (seat geometry, table sizing, reveal and hand fixes, Simple-screen
  polish, ungated e2e). Plan 57-19 checkpoint.
- Server: in-memory dev server on port 5002 (`dev-inmemory`), restarted at HEAD 46ee7710 so the server code is current.
- Lobby: "Gap Closure Walkthrough", code FCQHF5. Host in the browser pane (Developers); bots from a scratchpad controller
  (socket.io-client, not in the repo): 7 voters plus "Watcher" on the bench, topped up with long-named bots for Stops 3-4.
  The player cap is 32, so the 32-voter stop drops the spectator.
- Phone: started on http://192.168.0.161:5002/play, but the phone was away from the LAN, so a temporary ngrok tunnel
  (`ngrok http 5002`, an ngrok-free.app URL, stopped after the walkthrough) carried it. Joined as "Test phone".

| # | Screen | How to reach | Feedback | Outcome |
|---|--------|--------------|----------|---------|
| Stop 1 of 5 | Phone portrait, 4 voters per team | Phone joined FCQHF5 mid-round (late joiner) on Developers; round 1 LOGIN-42 | Looks right: oval fits the seats, "Watcher" in full, no Online pill, cast card stays cast | No change |
| Stop 2 of 5 | Phone address-bar scroll, 8+ seats | Phone in portrait, scrolled until the address bar hid and back | No resizing (60svh holds). The phone had dropped after the 9-minute grace, so it showed its last table (9 seats), not the 13 on the server | No change |
| Stop 3 of 5 | Phone, 16 voters with long names, upright then sideways | Host plus 14 long-named bots plus the phone on the rim, Watcher on the bench | Both look right: long names truncate with "…", no overlaps; stool rows below the oval accepted in place of the outer ring (D-04/D-34) | No change |
| Stop 4 of 5 | Desktop 1280 px, 32 voters revealed | New lobby 43QW42 (FCQHF5 was reaped while the machine slept): host plus 31 long-named bots, no spectator (the lobby screen shows "Players: N / 32"; the server does not enforce it); bots voted ☕/5/8, host 5, revealed | Looks right: 14 rim seats plus 18 on stool rows, no overlaps (checked by bounding box), no sideways scroll, per-team results below. Pane screenshots were taken with a 0.84 CSS scale because the pane crops wide frames at devicePixelRatio 1.19 | No change |
| Stop 5 of 5 | Revealed ☕ on seat card and phone hand card; Lobby Settings wording | 43QW42 cut to host plus 7 bots, ticket 2 CART-7; phone rejoined as "Preston" (its first ☕ went to last night's dead page) and voted ☕; host revealed. Settings checked in a throwaway Simple lobby (P8OTUH) in a second pane tab | All looks right: ☕ face up on the phone's seat and hand card, "☕ 4 want a break", "Preston: need a break"; the setting reads "Auto-advance to next ticket on consensus (5s countdown)" with no team-attack clause | No change |

Notes:

- Empty oval after churn (setup for Stop 3): new bots that joined while the old ones were still in their
  reconnect window got seats 12+; when those seats expired nobody moved up, so the oval held only the host.
  Seats staying put is by design. The user asked to note it for later: `deferred-items.md`. The bot
  controller now sends `leave_lobby` before disconnecting, so a reset frees seats at once.
- Overnight reap (before Stop 4): the machine slept with the host tab connected; on wake the host's grace
  expired and the idle reaper removed FCQHF5 with all its bots. Stops 4 and 5 used a new lobby, 43QW42.
- The pane's screenshots crop wide frames when the page's devicePixelRatio is 1.19. The Stop 4 shots were
  taken with a temporary `transform: scale(0.84)` on `<html>` (layout unchanged), removed afterwards.
- A phone left on a dead page still lets you tap cards; nothing tells you the vote went nowhere. Reload fixed it.

- After Stop 5 (user, 2026-12-20): "tapping on individuals I wish it would show a tooltip with the full
  name". Names past about four letters truncate and `title` never shows on touch. Fixed in cc437967: the
  nameplate is a button that opens a full-name popover; tapping the avatar opens it too.

Result: all five gap-closure stops passed. One follow-up fix (cc437967, full-name popover). Only deferred
item: empty oval after churn.
