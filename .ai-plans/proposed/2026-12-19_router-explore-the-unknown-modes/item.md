---
type: proposal
title: Explore modes for the map router (where my character has not been, where I have not been, the unknown)
slug: 2026-12-19_router-explore-the-unknown-modes
created: 2026-12-19
state: proposed
data-classification: personal
---

# Explore modes for the map router (where my character has not been, where I have not been, the unknown)

## Problem or opportunity

The mapping router has no mode that helps a character explore the unknown.

## Proposed work

Expand the mapping router with new modes to help the character explore the unknown:

1. **Explore where my character has not been.**
2. **Explore where I have not been.**
3. **Explore the unknown**, categorized into two sections:
   1. **Not well defined:** areas where the mapping is confused, mixed, or not well defined.
   2. **Far reaches:** the true "edge of map" scenario, where the map just truly has not been explored.

Character and user levels are tied to the fog of war logic.

## Who benefits

Players using the map router to explore.

## Constraints and known unknowns

- Fog of war already records visits at two levels, user (the account) and character, in
  `apps/game-client/src/features/worldmap/fog/`. It records whether or not fog is switched on.
- A visit the client was less sure of is stored separately, with how sure it was. Whether such a room counts as "been there" is
  not decided.
- What marks an area as "not well defined" (which signals count as confused or mixed) is not defined yet.
- How an explore mode chooses where to go (for example nearest first), and whether it moves on to the next place after arriving,
  is not stated.
- Whether "Far reaches" means only mapped rooms with exits that lead nowhere on the map, or also places known to exist with no
  rooms mapped at all, is not stated.
- Whether the router's existing route options (such as avoid choices) apply to these modes is not stated.
- Whether the mobile app is in scope is not stated.

## Related

- `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map/` (the router these modes would extend)
- `.ai-plans/active/2026-12-19_route-to-continents-areas-and-subzones/` (other destination kinds for the router, awaiting sign-off)
- `.ai-plans/active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates/`
- `.ai-plans/active/2026-12-17_mobile-goal-route-navigation-on-the-map/`
- `.ai-plans/proposed/2026-08-13_game-client-world-mapping/` (personal auto-mapping)
