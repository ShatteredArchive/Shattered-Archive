---
type: proposal
title: Put the Tempest / Moonshard region on the map and make the router work there
slug: 2026-12-18_map-and-router-for-the-tempest-moonshard-region
created: 2026-12-18
state: active
data-classification: personal
---

# Put the Tempest / Moonshard region on the map and make the router work there

## Problem or opportunity

The map is weak or missing for a region around the Tempest, the Moonshard and the moonstone places, although the owner's game logs hold decent evidence of it. A read-only review of the Docker game-server logs of 2026 (2026-12-18) found:

- The map index and the room search have no area or room named Moonstone, Impact Site or Tempest, and none of those names is in the site's list of 491 areas.
- 11 room titles seen in the logs are not on the map: Inside the Tempest (air sector, ten exits, seen about 2,100 times over 5 days), Beneath the Tempest (mountain), The Heart of the Shard, Within the Moonshard, In the Shadow of the Moonshard, Before the Moonshard, Skirting the Devastation, Approaching the Devastation, A Ruinous Ravine, The Black Moonspring, The Eye of the Storm, and Sanctum of the Adherent. Amidst the Ruin has only partial matches.
- The moves between them were each seen 20 to 40 times: Beneath the Tempest west to Skirting the Devastation, north to Approaching the Devastation, north to Amidst the Ruin, west to A Ruinous Ravine, east to In the Shadow of the Moonshard, east to Before the Moonshard; Within the Moonshard up to The Heart of the Shard; The Ebony Path north to The Black Moonspring. Beneath the Tempest is entered from Low Mountain Paths, Southern Foothills and A Wide Roadway.
- Mapped neighbours include Umbrus Caelum, The Skies Above and Gahboom Hill.
- Moonstone items, golems, an altar and the "Blackest Moonstone" incident reports fit the same region.
- The words "Impact Site" appear once in the logs, in an unrelated line. What the owner means by it is not confirmed.

Because the rooms are not on the map, the position service cannot place the player there and the router cannot route to or through them.

## Proposed work

Fix the map and the router for this area, using the log evidence: add the missing rooms and their links to the map, and make the router handle the region (including the Tempest's air volume).

## Who benefits

The owner and the players who use the route tool, which today cannot place or route to these rooms. The quest bot and the route guide also depend on rooms being on the map.

## Constraints and known unknowns

- Several rooms share one title (the desert rooms, the Tempest air volume), so a title-to-title graph from the logs is ambiguous. Rebuilding the rooms needs the room descriptions and exit sets from the logs.
- GMCP room data gives title, sector and exits only, with no area name, so the area boundary has to come from the owner or the area files.
- Unknown: how the published map is built and where a fix is made (area files, the C# site data, the owner's own-rooms layer, DslMapper).
- Owner correction (2026-12-18): the Impact Site is on Arkania, not in this region. The roleplay line and story notes the owner had open are about another area, far away, near the Dragon Veil. Neither belongs to this item.
- Owner correction (2026-12-18): The Black Moonspring is probably not part of this region unless it is literally inside the Tempest; check before including it.
- Owner request (2026-12-18): the plan includes a proposed 2D map of how the neighbouring areas connect. Inside the Tempest is a maze with many loops, but one path leads to the Storm Huntress.
- Unknown: how the router should treat the Tempest air volume (a free-flight space with exits in all ten directions).
- Unknown: the areas of Low Mountain Paths, Southern Foothills and A Wide Roadway (the titles are in the index), and whether links from them to the Tempest exist.
- Reading the owner's game logs for this item was done with the owner's go on 2026-12-18; any further reading needs a new go.

## Related

- `.ai-plans/active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates` (the router's explanations and gate logic)
- `.ai-plans/active/2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router` (the quest bot and the route guide need rooms on the map)
- `.ai-plans/active/2026-11-19_realistic-world-and-continent-maps` (world drawing, not the same work)
