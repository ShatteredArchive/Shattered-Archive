---
type: proposal
title: Define fixed portals and where they lead so the router uses them, and give players a personal map editor with no back end
slug: 2026-12-28_fixed-portals-and-personal-map-editor
created: 2026-12-28
state: active
data-classification: personal
---

# Define fixed portals and where they lead so the router uses them, and give players a personal map editor with no back end

## Problem or opportunity

The game has fixed portals: warp points at set rooms, used with `enter {keyword}`, that can lead to a place on the same continent or on
another one. These are not the spell portal. There is no way, as the owner sees it today, to define which rooms have such portals and
where they lead, so that the router can use one and carry on with the route. This matters for the quest bot, and for routing in general.

Players also have no lightweight way to design a personal map of their own.

## Proposed work

Part 1, fixed portals:

- Extend the game client's mapper and router, particularly for the quest bot but also more generally.
- Be able to define rooms that have portals, and what destinations those portals lead to.
- The router knows how to `enter {keyword}` to use the portal and continue the route.
- Destinations can be on or off the continent.

Part 2, personal map:

- Work on designing the map for the end user.
- "A users personal map would be nice if they could have a very lightweight version of the map-editor service that acts only for their
  own personal store and doesn't require back end server."

## Who benefits

Players of the web game client, in routing generally and with the quest bot.

## Constraints and known unknowns

Constraints:

- "Portal" here means the fixed in-game warp points, not the spell portal.
- The personal map is for the player's own store only and needs no back-end server.

Already in the code (read on 2026-12-28, not researched further):

- The map schema has `typedLinks`: a way on that is a typed command such as `enter tempest`, with a destination and a state
  (`docs/shattered-maps/schema.md`, "Typed exits"). The router and walker already cross them (`docs/shattered-maps/route-guide.md`,
  "Typed exits in the game client"). The schema says they are added by hand or by a later counter.
- A search of the map editor's source (`apps/shattered-maps-client/src`) found no way to add or edit a typed link.
- The area corridor of a route search reads compass area links only and does not see typed links (`route-guide.md`).
- Quest routes write `enter …` steps out by hand (`apps/game-client/src/features/questing/questHomes.ts`).
- The game client already keeps a player's own rooms on the device in IndexedDB (`apps/game-client/src/features/worldmap/mine/`).

Known unknowns:

- What is missing for fixed portals beyond the typed exits above: authoring, data, routing across continents, the quest bot using them, or
  several of these.
- Whether portals have any conditions (level, affiliation, keyword that varies, a random or changing destination).
- Whether a portal a player defines in a personal map should be used by that player's router.
- Which parts of the map editor the personal version needs, and where it lives (inside the game client or a page of its own).
- Whether personal maps need export, import or sharing, and how they relate to the published map when both change.
- The two parts may be better as two items.

## Related

- `.ai-plans/proposed/2026-08-13_game-client-world-mapping` (personal cartography, auto-mapping; never scoped)
- `.ai-plans/active/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones`
- `.ai-plans/active/2026-12-25_map-editor-host-with-server-and-permission-gated-writes`
- `.ai-plans/active/2026-12-26_map-editor-publish-to-game-clients`
- `.ai-plans/active/2026-12-19_route-to-continents-areas-and-subzones`
- `.ai-plans/active/2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router`
- `.ai-plans/proposed/2026-12-20_router-affiliation-locked-paths`

## Added by the owner, 2026-12-28 (during planning)

"I would also like to allow users to send their submitted room / routes to the csharp service for review, stored on production csharp
service, accessible from local by a sync job from the csharp adhoc job, and approval using the map-editor service for review and
publishing to the whole public. No direct client end user to publish pipeline exists without going through the safety gates for review."

Answered the same day: "routes" includes **named travel routes**; a player creates one by saving the shown route or by recording a walk;
following one is a setting (exact steps, or through its waypoints); a player may edit a route and send it again as a correction; the
player sees the outcome of a submission; a submitted room includes its description text.
