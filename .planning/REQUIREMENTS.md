# Requirements: ScrumMonsters v6.1 Simple Mode & Content Expansion

**Defined:** 2026-12-11
**Core Value:** Focused estimation that doesn't bore people. Voting should be distraction-free, but waiting for others should be fun.

Research: `.planning/research/SUMMARY-simple-mode-content.md`. REQ-ID numbering continues from earlier milestones where a prefix already exists (ABIL, FLOW, BOSS, AVAT, ITEM, BAL, FIX, DEBT).

## v6.1 Requirements

### Estimation Ownership

- [x] **ESTM-01**: Vote submission, reveal, discussion and consensus run in one server-side estimation module extracted from `server/gameState.ts`; no second copy of vote or round state exists anywhere
- [x] **ESTM-02**: Every ticket, not only the first, gets the 3-minute voting timeout, and a timer left over from an earlier ticket never fires into a later one
- [x] **ESTM-03**: Consensus rewards (account XP, class XP, combo ultimate, consensus stats) still fire exactly once per consensus after the extraction
- [x] **ESTM-04**: The dead duplicate paths are gone: `proceedNextLevel`, `startTimer`, `startGame`/`proceedToNextPhase`, the unreachable GameState disconnect copy and the duplicate `removePlayer` host transfer
- [x] **ESTM-05**: A lobby with a spectator host can move on from a discussion where every vote is '?'
- [x] **ESTM-06**: A player joining mid-battle does not jump the lobby to discussion

### Ability Effects

- [x] **ABIL-05**: A player under a crit boost sometimes lands critical hits, and other players see the crit
- [x] **ABIL-06**: A player under a dodge buff sometimes avoids a boss hit
- [x] **ABIL-07**: Cooldown reduction shortens a player's ability cooldowns, and the on-screen cooldown matches the server
- [x] **ABIL-08**: Aura of Dread visibly slows the boss's attack rate
- [x] **ABIL-09**: Divine Intervention never replaces a stronger Holy Shield, and damage is blocked correctly with both active

### Phase Screens

- [x] **FLOW-08**: Victory is its own phase and screen, and scrolls on short viewports with many tickets
- [x] **FLOW-09**: The victory, next-level and game-over screens are shared by Battle and Simple mode

### Simple Mode

- [x] **SIMPLE-01**: The host can switch a lobby between Battle and Simple in lobby settings before the first ticket starts; every player sees the current mode, and it is locked once the game starts
- [x] **SIMPLE-02**: In a Simple lobby no boss appears and no combat timers, combat events or combat-only XP happen on any ticket
- [x] **SIMPLE-03**: Players sit around a round table in the tavern at server-assigned seats that survive reconnects and don't shift when others join or leave
- [x] **SIMPLE-04**: A player's card appears face-down at their seat once they vote, and no client receives vote values before the reveal (reconnect snapshots included)
- [x] **SIMPLE-05**: On reveal the cards flip and the table shows the vote spread and the consensus or nearest card
- [x] **SIMPLE-06**: Players can change their vote before the reveal, play '?' and break cards, re-vote and move to the next ticket
- [x] **SIMPLE-07**: Spectators have a place at the table with no combat role
- [x] **SIMPLE-08**: Voting, consensus and participation XP, class mastery XP and lifetime stats count in Simple mode; combat-only XP does not
- [x] **SIMPLE-09**: The host can turn on the optional voting timer in a Simple lobby
- [x] **SIMPLE-10**: The host can turn on auto-reveal once everyone has voted (off by default)
- [x] **SIMPLE-11**: The table works on phones in portrait and landscape with 8+ players and 44px tap targets, and respects reduced motion

### Throwing

- [x] **THROW-01**: A player who has voted can throw an item at another player who has voted; it arcs across the table and leaves a splat that fades after a few seconds
- [x] **THROW-02**: Throws are refused during the countdown and reveal, at yourself, and at players still voting
- [x] **THROW-03**: The server rate-limits throws (per-thrower cooldown, per-target cap), and throws never give XP or do damage
- [x] **THROW-04**: A player can opt out of being thrown at; throws at them are silently refused
- [x] **THROW-05**: The host can turn throwing off while staying in Simple mode
- [x] **THROW-06**: Spectators can throw at eligible players
- [x] **THROW-07**: The session summary shows who was thrown at most (that session only)
- [x] **THROW-08**: A player who has voted on enough tickets in the session sometimes dodges or blocks a throw with a cosmetic class move, which leaves no splat and has no gameplay effect

### New Bosses

- [x] **BOSS-07**: Players can face Heisenbug, which targets at random and phases out for short windows where it can't be hit
- [x] **BOSS-08**: Players can face Meeting Lich, which debuffs players and silences abilities
- [x] **BOSS-09**: The new bosses appear only after a gate (a ticket number or team level), not from the first ticket
- [x] **BOSS-10**: Each new boss has its own sprite art (drafted by Claude, approved by the user), boss display and victory lines

### New Class

- [x] **AVAT-02**: Players can pick the Artificer class, with its own sprite art (drafted by Claude, approved by the user)
- [x] **AVAT-03**: The Artificer has two support/control abilities, one of which makes the boss vulnerable (takes more damage) for a short time
- [x] **AVAT-04**: The Artificer has combos with the classes it pairs with and three mastery tiers. Mastery is saved for signed-in players through the existing database schema (no migration needed), proven by a test against real Postgres

### Combat Items

- [x] **ITEM-05**: Players can receive 4 new combat consumables: Bomb, Revive token, Cold brew and Cleanse
- [x] **ITEM-06**: Every registered combat item can drop (the award pool comes from the item registry, not a hardcoded list)

### Boss Reanimation

- [ ] **REAN-01**: Spectators can reanimate a defeated boss by healing it past a threshold within a 20-30 s window, with progress visible to everyone
- [ ] **REAN-02**: A reanimated boss returns at about 25% HP and resumes attacking; a boss can be reanimated at most once per ticket
- [ ] **REAN-03**: Reanimation never stops the host from moving on, does nothing without spectators and is unavailable in Simple mode
- [ ] **REAN-04**: Combat XP and item drops for a kill pay out only once the boss stays dead, and each boss defeat is counted once per ticket

### Mobile Screens

Added 2026-12-27 from the user's Phase 59 walkthrough feedback.

- [x] **MOBL-01**: On a phone, upright and sideways, no control, label or character covers another control, the boss's name, the HP bar, the ticket or the vote buttons
- [x] **MOBL-02**: The boss is visible during battle on a phone, both ways up
- [x] **MOBL-03**: Each boss warning shows once on a phone, clear of the buttons
- [x] **MOBL-04**: Phones show no keyboard hints
- [x] **MOBL-05**: The lobby, avatar selection, voting, reveal, discussion and end screens can be used comfortably on a phone, accepted by the user on a real phone

### Balance

- [x] **BAL-02**: A seeded fight simulator runs deterministic fights at 2, 5 and 8 players for every boss and reports balance, and is used to tune the new effects, bosses and class

### Live Bug Verification

- [ ] **FIX-06**: When boss attacks down every player, the game ends (verified in live play)
- [ ] **FIX-07**: Combat runs on the first ticket of a battle (verified in live play)
- [ ] **FIX-08**: Downed players can be revived in live play, closing the deferred dual-boss-hp revive item
- [x] **FIX-09**: The D-pad shows on a phone in landscape (verified on a device, 2026-12-28, Phase 66: in the Tavern tab, because battle on phones has no walking pad)
- [ ] **FIX-10**: Other players see a remote avatar's jumps and movement in the lobby
- [ ] **FIX-11**: The deferred Phase 33 and Phase 35 verification items are closed

### Small Debt

- [ ] **DEBT-05**: A full `npm test` run prints no MaxListenersExceededWarning
- [ ] **DEBT-06**: The downed banner no longer overlaps the boss title
- [ ] **DEBT-07**: The unused `matter-js` dependency is removed
- [ ] **DEBT-08**: Planning docs match the code: PROJECT.md no longer refers to EstimationManager as live, and `.planning/codebase/STACK.md` lists the current R3F/drei versions

## Future Requirements

Deferred; tracked but not in this roadmap.

- Switching mode between tickets mid-game
- More throwable types
- Boss-side minion spawning (needed for a Dependency Hell Spider-style boss)
- Persistent cross-session "most thrown at" history
- More classes, including a taunt-based Tactician
- Energy Vampire boss: office worker by day who drains the energy of people around him (details in `FUTURE-ENHANCEMENTS.md`)
- Redis-backed reconnect tokens that survive a server restart (Phase 41 concern)

## Out of Scope

| Feature | Reason |
|---------|--------|
| XP or damage from throwing | Throwing is social fun; rewards would turn it into spam |
| Persistent splat stains | Stains fade in seconds so the table stays readable |
| A hidden boss running under Simple mode | Simple mode means no combat at all, not muted combat |
| Classes or abilities that alter or reveal votes | Would undermine honest estimation |
| Unlimited or full-HP reanimation | Would drag out estimation; capped at once per ticket at ~25% HP |
| Physics engine for throws | Throw arcs are a closed-form animation; no simulation state to sync |
| A 3D (R3F) round table | Lobby avatars are DOM sprites and the R3F canvas is droppable ambience; the table is built in the DOM |
| Custom-image or free-text throwables | Moderation risk |

## Traceability

Which phases cover which requirements. Filled in during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| ESTM-01 | Phase 53 | Complete |
| ESTM-02 | Phase 53 | Complete |
| ESTM-03 | Phase 53 | Complete |
| ESTM-04 | Phase 53 | Complete |
| ESTM-05 | Phase 53 | Complete |
| ESTM-06 | Phase 53 | Complete |
| ABIL-05 | Phase 54 | Complete |
| ABIL-06 | Phase 54 | Complete |
| ABIL-07 | Phase 54 | Complete |
| ABIL-08 | Phase 54 | Complete |
| ABIL-09 | Phase 54 | Complete |
| BAL-02 | Phase 54 | Complete |
| FLOW-08 | Phase 55 | Complete |
| FLOW-09 | Phase 55 | Complete |
| SIMPLE-01 | Phase 56 | Complete |
| SIMPLE-02 | Phase 56 | Complete |
| SIMPLE-08 | Phase 56 | Complete |
| SIMPLE-03 | Phase 57 | Complete |
| SIMPLE-04 | Phase 57 | Complete |
| SIMPLE-05 | Phase 57 | Complete |
| SIMPLE-06 | Phase 57 | Complete |
| SIMPLE-07 | Phase 57 | Complete |
| SIMPLE-09 | Phase 57 | Complete |
| SIMPLE-10 | Phase 57 | Complete |
| SIMPLE-11 | Phase 57 | Complete |
| THROW-01 | Phase 58 | Complete |
| THROW-02 | Phase 58 | Complete |
| THROW-03 | Phase 58 | Complete |
| THROW-04 | Phase 58 | Complete |
| THROW-05 | Phase 58 | Complete |
| THROW-06 | Phase 58 | Complete |
| THROW-07 | Phase 58 | Complete |
| THROW-08 | Phase 58 | Complete |
| BOSS-07 | Phase 59 | Complete |
| BOSS-08 | Phase 59 | Complete |
| BOSS-09 | Phase 59 | Complete |
| BOSS-10 | Phase 59 | Complete |
| AVAT-02 | Phase 60 | Complete |
| AVAT-03 | Phase 60 | Complete |
| AVAT-04 | Phase 60 | Complete |
| ITEM-05 | Phase 60 | Complete |
| ITEM-06 | Phase 60 | Complete |
| REAN-01 | Phase 61 | Pending |
| REAN-02 | Phase 61 | Pending |
| REAN-03 | Phase 61 | Pending |
| REAN-04 | Phase 61 | Pending |
| FIX-06 | Phase 62 | Pending |
| FIX-07 | Phase 62 | Pending |
| FIX-08 | Phase 62 | Pending |
| FIX-09 | Phase 66 | Complete |
| FIX-10 | Phase 62 | Pending |
| FIX-11 | Phase 62 | Pending |
| DEBT-05 | Phase 62 | Pending |
| DEBT-06 | Phase 62 | Pending |
| DEBT-07 | Phase 62 | Pending |
| DEBT-08 | Phase 62 | Pending |
| MOBL-01 | Phase 66 | Complete |
| MOBL-02 | Phase 66 | Complete |
| MOBL-03 | Phase 66 | Complete |
| MOBL-04 | Phase 66 | Complete |
| MOBL-05 | Phase 66 | Complete |

**Coverage:**
- v6.1 requirements: 61 total
- Mapped to phases: 61
- Unmapped: 0

---
*Requirements defined: 2026-12-11*
*Last updated: 2026-12-28: MOBL-01 to MOBL-05 and FIX-09 done in Phase 66*
