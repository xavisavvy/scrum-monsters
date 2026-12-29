---
phase: 65-link-previews
plan: 01
completed: 2026-12-29
requirements-completed: [SC1, SC2, SC3, SC4]
---

# Phase 65 Plan 01: Pictures and preview texts

The approved pictures ship as JPEG, and every page has its title, description, picture and alt text on the server and in the client.

| Picture | Size | Mean difference from the proof (of 255, R/G/B) |
|---|---|---|
| `og-main-v2.jpg` | 290,280 bytes | 2.78 / 2.03 / 2.98 |
| `og-invite-v1.jpg` | 245,741 bytes | 2.28 / 1.69 / 2.46 |

- One test compares the server's and the client's copy of the texts.
- The tab shows the lobby's name only to players in the lobby, and never the code.
- `$&` in an address no longer copies page text into the tags.
