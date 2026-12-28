---
type: proposal
title: The map router can navigate to a continent, an area or a subzone, ending at the closest room that fits
slug: 2026-12-19_route-to-continents-areas-and-subzones
created: 2026-12-19
state: active
data-classification: personal
---

# The map router can navigate to a continent, an area or a subzone, ending at the closest room that fits

## Problem or opportunity

The player wants to tell the map router to take them to a continent, an area or a subzone, without having to pick one room in it.

As of 2026-12-19 the web client can set a destination from a clicked room, a search match (or all matches in one area) and a whole area
(`apps/game-client/src/features/worldmap/route/destinations.ts`). There is no continent or subzone destination.

## Proposed work

"I would like my map router to be able to navigate to continents, and areas and subzones. These would map to the closest room that fits the
users selection, while obeying their route rules."

- The player can choose a continent, an area or a subzone as the destination.
- The route ends at the closest room that belongs to the selection.
- The player's route rules apply when that room is chosen and when the way to it is worked out.

## Who benefits

Players who use the map router.

## Constraints and known unknowns

- The player's route rules must be obeyed.
- Area destinations exist already. Not stated: whether they fall short today (which room they end at, or how they are chosen).
- Not stated: where the player picks a continent or a subzone (map click, area list, search, a command).
- Not stated: web client only, or the mobile app too.
- A destination currently holds at most 5000 rooms (`MAX_DESTINATION_ROOMS`); a continent may hold more (not counted).

## Related

- `.ai-plans/active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates/` (what the router says when a selection blocks a route)
- `.ai-plans/active/2026-12-17_mobile-goal-route-navigation-on-the-map/` (route navigation in the mobile app)
- `.ai-plans/active/2026-12-18_map-and-router-for-the-tempest-moonshard-region/`
