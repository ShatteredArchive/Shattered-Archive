---
type: proposal
title: Map themes that restyle the map renderer in 2D, 2.5D and 3D with textures, including a room "peek" in 3D
slug: 2026-12-24_map-themes-with-2d-2-5d-and-3d-renderers
created: 2026-12-24
state: proposed
data-classification: internal
---

# Map themes that restyle the map renderer in 2D, 2.5D and 3D with textures, including a room "peek" in 3D

## Problem or opportunity

The map renders one way. The engine platform themes style the client, but nothing lets a user restyle the map itself to feel more like a
visual game.

## Proposed work

Let users apply themes over their maps. These are similar to, but different from, the engine platform themes: a map theme stylistically
reworks the map renderer so that it can render in 2D, 2.5D or 3D, and applies textures and other visual touches so the map feels more like
a visual game.

Example in the user's words: in 3D mode it renders the scene, and as the user looks around, the exits give them a "peek" at the next room.

This could be either a different mode on the map itself, or a secondary pop-out panel for immersion.

## Who benefits

Players who want a more immersive, game-like view of the map, and builders previewing the areas they make.

## Constraints and known unknowns

- Undecided: a mode of the map itself or a secondary pop-out panel for immersion.
- Known unknowns: which surfaces get it (game-client, Maps viewer, MUD Builder, mobile); how a map theme is stored and selected next to
  the engine platform themes; what the "peek" shows for a room the user has not seen; where textures come from and their licensing.
- Other viewers share the map renderer; a renderer change reaches them through `scripts/publish-map-renderer.mjs`.

## Related

- `.ai-plans/proposed/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones/` (the layouts a theme would be applied over)
- `.ai-plans/active/2026-11-19_realistic-world-and-continent-maps/`
- `.ai-plans/active/2026-12-04_four-new-themes-level-9-and-more/` (engine platform themes, for the contrast)
