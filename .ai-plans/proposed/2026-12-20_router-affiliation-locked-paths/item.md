---
type: proposal
title: The map router avoids affiliation-locked paths, and players can mark a path they cannot follow
slug: 2026-12-20_router-affiliation-locked-paths
created: 2026-12-20
state: proposed
data-classification: personal
---

# The map router avoids affiliation-locked paths, and players can mark a path they cannot follow

## Problem or opportunity

A cross-continent quest route went through the Black Tower, then the Conclave common room, then the Red Tower. That route cannot be walked: it
would require the character to belong to both the black robes (evil) and the red robes (neutral).

Nothing in the game visibly says "you must be part of (organization) to proceed", so a locked passage of this kind cannot be recognised from a
message at the door. A route can also be unusable because the game has changed since the map was made.

## Proposed work

As the owner stated it:

- For now, **block paths through the Conclave common room by default** when they cross between the black, red and white towers.
- Add some form of mechanism that lets users mark **"No, this is not a path I can follow"**, whether because the game has changed or because the
  route goes through an affiliation-locked area.

## Who benefits

Players using the map router, including for quests.

## Constraints and known unknowns

- "For now": the common-room block is wanted as an immediate measure.
- Unknown: whether a player who does belong to a tower's robes can lift the default block for that tower, or set their affiliation.
- Unknown: whether routes that only start or end in the common room, or that enter and leave it by the same tower, stay allowed.
- Unknown: whether other affiliation-locked passages exist elsewhere and are known today.
- Unknown: what a mark applies to (one exit, a room, an area or a whole route), how it is undone, and whether it belongs to a character, a
  browser or everyone.
- Unknown: whether this is wanted in the mobile app and in other features that use the same routing, as well as the web map router.

## Related

- `.ai-plans/active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates` (telling the player why a route is blocked)
- `.ai-plans/active/2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router` (quest routing)
