---
type: proposal
title: Review the 47 conflict links left in the published world map
slug: 2026-12-26_review-the-remaining-map-conflict-links
created: 2026-12-26
state: proposed
data-classification: internal
---

# Review the 47 conflict links left in the published world map

## Problem or opportunity

The route planner refuses any map link marked `conflict` (confidence 0). A wrongly marked link can force a long detour: on 2026-12-26 the quest bot walked to the far west of Verminasia instead of north through the centre, because the Thieves Row north–south pair was marked `conflict`. Those two links were confirmed by hand that day from the game logs. 47 `conflict` links remain in the published map, and 4 of them have been walked 5 or more times in the logs, so the same kind of detour can still happen elsewhere.

## Proposed work

Review each of the 47 conflict links against the game logs and the room data, then confirm it, correct it, or remove it. Publish the audited map locally (the production publish is the owner's).

## Who benefits

Players using route guidance and the quest bot (shorter, correct walks); the owner, who maintains the map data.

## Constraints and known unknowns

- The production map publish is the owner's; only the local publish is part of this work.
- Known unknown: how many of the 47 are real one-way or broken exits, and how many are wrongly merged links.
- Known unknown: whether a repeatable report of walked-but-conflict links should be kept, so the review can be rerun as new logs arrive.
- The earlier hand fix (the Thieves Row pair) kept a backup of the published folder before the change; the same practice is wanted here.

## Related

- `.ai-plans/active/2026-12-25_map-findings-reports-and-route-follow-ups`
- Map data pipeline: `services/shattered-maps-core/scripts` (`publish-audited.mjs`)
