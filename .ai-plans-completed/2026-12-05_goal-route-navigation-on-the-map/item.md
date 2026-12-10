---
type: proposal
title: Set a destination on the map and be guided there by the fastest route (with avoid options, and auto-use for the task master and tales)
slug: 2026-12-05_goal-route-navigation-on-the-map
created: 2026-12-05
state: completed
data-classification: personal
---

# Set a destination on the map and be guided there by the fastest route

## Problem or opportunity

The map feature shows where the player is, but there is no way to say "take me to that room" and be guided there. A player has to work out
the path by hand. The owner wants a user to be able to set a room (or an area) as a destination and be guided there as efficiently as possible.

## Proposed work

As the owner stated it:

1. Expand the map feature so the user can **set a goal route**, and, using the existing defined maps, **calculate the fastest route** to the location.
2. A **configuration screen** lets the user route around things like **ocean** and **select kingdoms**.
3. Options to **auto-enable** this:
   - while **questing for the task master**;
   - while **following tales**. There is some documentation about this, though it is light, and it is likely not fully possible yet for every tale.
     We should have **a list of the tales that we have mapped out**.

4. Added by the owner after capture: the ability to allow **gate posts** as part of a route. They can **check the user's level** and **whether or not
   the user has ever succeeded** (at using them), to help with **shortcuts**, and the user can **use or avoid shortcuts**.

5. Added by the owner on 2026-12-06: **improve the accuracy of "which room am I in"** where possible, with Gahboom Hill and Verminasia as test
   areas. Rooms may share names and exits but differ in description, and the longer tail of movement (the rooms moved through, their descriptions and
   how the player moved into them) can often pinpoint the room very accurately. Ideas given: expand the room tracker to 15 to 20 rooms; hashes of the
   rooms as a "sameness" indicator; measure by area (more history for mazes and areas of many repeated rooms, less for very unique areas); other
   strategies welcome. The goal is "pinpoint accuracy as often as possible, when it can be determined", with very high performance during quick
   movement (the map must not look like it lags). The underlying room storage may track new data, bearing in mind that rooms are edited temporarily
   (seasonal events such as Christmas) or for good (cataclysms): it is about weights of the surrounding rooms, with self-healing.

The primary goal: a user sets a room (or area) as a destination and is guided there as efficiently as possible.

## Who benefits

Players using the game client (and, if later extended, the other map viewers): faster, less error-prone travel, and hands-off guidance during
task master quests and tales.

## Constraints and known unknowns

- "Existing defined maps": the game client already has a world-map feature (`apps/game-client/src/features/worldmap/`) with room search, a position
  locator and fog/visit recording, and the maps are documented in `docs/shattered-maps/`. No pathfinding was seen in that folder during capture; whether the
  map data is complete and connected enough (exits, doors, one-way exits, maze/loop rooms, links between areas and continents) to route over is unknown.
- Rooms carry no room number and many print the same text (`docs/shattered-maps/locating.md`); how the start position is trusted when the locator is
  unsure is a question for scoping.
- Which things can be avoided (ocean, kingdoms, anything else such as dangerous or locked areas) and what "select kingdoms" means (avoid, prefer, or
  only pass through) is not defined yet.
- The task master quest flow exists today as the `questbot` plugin, which holds hard-coded step lists. How guidance would relate to it (replace, assist or
  stay beside it) is open.
- Tales: no tales documentation was found in the game-client docs during capture. The tales guide is synced from a Google Doc by a job in the DSL
  repo (`Server.Jobs`, `--tales-guide`). Which tales have enough map coverage to be followed, and where the "list of mapped tales" lives, are open.
- Gate posts: how they work in the game (what they cost, their level requirement, what a "success" is, where each one leads), where that data
  would come from, and how "has ever succeeded" is known for a character (a recorded history per character, a log scan, or asked of the user) are
  not yet defined. Whether the use/avoid shortcuts choice is global, per route or per gate post is open.
- Whether the destination can be set from the map, from a command, or from the quest/tale itself is not decided.
- Mobile and other viewers share the map renderer; whether this is game-client only first is not decided.

## Related

- `.ai-plans/active/2026-11-18_world-map-extensions-round-2/` (map viewer improvements; same area, no routing)
- `.ai-plans/active/2026-11-19_realistic-world-and-continent-maps/` (continent and world layout)
- `.ai-plans/proposed/2026-08-13_game-client-world-mapping/` (personal cartography / auto-mapping)
- `docs/shattered-maps/` (map docs, `locating.md` for the position locator)
- `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` (task master quest steps)
