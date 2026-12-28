---
type: bug
title: The map breaks when walking into the base of the Eclipse tower, and recovers further in
slug: 2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower
created: 2026-12-23
state: active
data-classification: personal
---

# The map breaks when walking into the base of the Eclipse tower, and recovers further in

## What happens / what should happen

**Happens (owner's words, 2026-12-23):** walking into the base of the Eclipse tower seems to make the map "break", and it recovers as the player
continues further in. What "break" looks like on screen (position lost, wrong room shown, the map blank, the route window wrong) was not stated.

**Should happen:** the map keeps the player's position, and route guidance, through the tower entrance.

## Steps to reproduce

Not captured. Seen by the owner while playing; no log or screenshot was kept.

1. Walk from the Shadow clan side recall trail to the Eclipse tower (it is west of the trail's end) and go in at its base.
2. Watch the map.

Whether it happens every time, from every direction, and for every character is unknown.

## Where

The web game client's world map (`apps/game-client`), on the local dev stack as the owner plays it. Branch at the time of capture: `enhancement/routing-questing`.
The Eclipse Tower area and the rooms at its base.

## Evidence

None yet. Nothing from the owner's logs is included (logs hold character names, which are Personal data).

Facts found while scoping the Quest tool item (2026-12-23), not evidence of the fault itself:

- The community map seed (`apps/shattered-maps-client/seed_data/mapdoc.json`, 176 rooms) has no rooms in the "Eclipse Tower" or "Eclipse Clan Hall" areas, though both areas are listed in `apps/web-server/src/offline/continents/Arkania/areas.json`.
- `docs/shattered-maps/verification.md` (around line 95) names Eclipse Tower, Eclipse Tower Gateway and Chamber of Repose among the most-viewed rooms the community map does not have.
- `docs/userscripts/room-hints/hidden-rooms.json` lists "eclipse tower" and "common room of eclipse tower" as hidden-room names.

## Impact

The owner, and any player who walks into the tower with the map open: the map is wrong for the first rooms inside and then recovers. No workaround stated, other than walking further in.
Related: players on the Shadow home pass the tower on the way to the hall, so the quest bot and the route guide both walk through it.

## Suspected area (unverified)

- `apps/game-client/src/features/worldmap/position/` (the room locator: `positionService.ts`, `roomVariants.ts`) and `docs/shattered-maps/locating.md`.
- The map data for the Eclipse Tower area (rooms that are missing, look alike, or are hidden rooms).

Split out of `.ai-plans/proposed/2026-12-23_quest-tool-window-and-shadow-route-fixes`.
