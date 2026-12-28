---
type: proposal
title: Map findings the client reports (refused exits, unknown rooms), and the route follow-ups that rest on the route skeleton
slug: 2026-12-25_map-findings-reports-and-route-follow-ups
created: 2026-12-25
state: active
data-classification: internal
---

# Map findings the client reports (refused exits, unknown rooms), and the route follow-ups that rest on the route skeleton

## Problem or opportunity
The game refuses exits the published map lists (about a dozen distinct ones in a week of logs), shut gates the map does not flag, and rooms the map
does not have at all. Today each client rediscovers a refused exit by spending one refused command per session, and the map owner learns of none of
it. The route skeleton (item `2026-12-23_quest-tool-window-and-shadow-route-fixes`, Phase 16) also leaves five follow-ups open.

## Proposed work (the owner's words, 2026-12-25, in the order of the list that was offered)
1. Persist learned phantom exits and unflagged shut gates across sessions, and report them to the map owner through a new auto report beside item
   identification and creature lore: hashed, so a duplicate is refused, and each client sends a finding once.
2. The owner's local C# job processor reads the submissions of the local client and those sent to the production site.
3. A client that meets an off-map room (unknown, or one that does not exist) reports it the same way. Off by default, behind the local-only feature
   guard, with a setting to share unknown rooms for when the guard allows it.
4. Skip `recall` when a walk from where the character stands is shorter.
5. Reconsider the quest defaults `useShortcuts: true` and `returnByRecall: true`: propose the better implementation (a proposal, not a change).
6. A setting for the background map warm-up; metered connections detected from the browser, off by default there; a toggle to change it.
7. Refresh the route skeleton by changed area instead of by whole map version.
8. The site's `route-areas` takes the exits the game refused.

## Who benefits
Players (a way round a refused exit is found without a refused command, in every session), the map owner (findings arrive as a reviewable queue).

## Constraints and known unknowns
- The report is world data only: no character name, no connection id (as map discovery is today).
- Local-only guard: `__COPILOT_LOCAL__` build constant; nothing of the reporter may be in a production bundle (`scripts/check-local-only.mjs`).
- How the owner's local job reaches the production database is not recorded in the repository (the job reads one local SQLite file).
- Deploying the C# server is the owner's step unless the repo's local deploy script is used.

## Related
- `.ai-plans/active/2026-12-23_quest-tool-window-and-shadow-route-fixes` (Phases 14 to 16, A15 to A17)
- `docs/game/contribute.md`, `docs/shattered-maps/discovery.md`, `docs/shattered-maps/walk-replay.md`, `docs/shattered-maps/route-guide.md`
