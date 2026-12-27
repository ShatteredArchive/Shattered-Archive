---
type: proposal
title: Let users refine map layouts by drag and drop for continents, areas and subzones, keeping the pregenerated seeds
slug: 2026-12-24_user-refinable-map-layouts-for-areas-and-subzones
created: 2026-12-24
state: active
data-classification: internal
---

# Let users refine map layouts by drag and drop for continents, areas and subzones, keeping the pregenerated seeds

## Problem or opportunity

The realistic-map work is only partly done and only for the world and continent levels: a continent's silhouette and optional per-area
position hints steer the layout, and areas, subzones and rooms stay grids. A user who has a specific room layout in mind (a labyrinth, a
symbolic shape, a style of their own) cannot get it: the generated layout is the only layout.

## Proposed work

Expand the drag-and-drop layout logic from the continent level to areas as a whole and to subzones, so that users can apply it anywhere
on the map. The pregenerated seeds are preserved: they remain the starting layout, and users refine on top of them (move rooms or areas
to shape the layout they envision, for example a labyrinth or another symbolic shape) rather than replacing them.

Added 2026-12-24 (owner): the layout a builder saves and exports from the MUD Builder map (item
`2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button`, file format `shattered-room-layout`) is to be importable in the
DSL clients, where users can then modify the coordinates. Order chosen: the web Maps viewer's DSL-world view first
(`apps/shattered-maps-client`, ClassicApp), then the phone app (`shatteredarchive-mobile/dsl-client/features/world-map`).

## Who benefits

Players and builders who want a map that matches the layout they imagine, and the owner, whose generated seeds stay intact.

## Constraints and known unknowns

- The pregenerated seeds must be preserved. How a user's refinements are stored next to a seed, and what happens when the seed is
  regenerated, is not decided.
- Known unknowns: where a user's refinements live and who sees them (only that user, or shared); which map surfaces get the drag
  behaviour (game-client window, Maps viewer, MUD Builder, mobile); whether refinements can be reset to the seed.
- The earlier item stated "areas, subzones and rooms stay grids"; this proposal changes that for user refinements.
- Other viewers share the map renderer; a renderer change reaches them through `scripts/publish-map-renderer.mjs`.
- The served layout is the owner's: nothing is published until the owner says so.

## Related

- `.ai-plans/active/2026-11-19_realistic-world-and-continent-maps/` (the partly implemented continent work this expands)
- `.ai-plans/proposed/2026-12-24_map-themes-with-2d-2-5d-and-3d-renderers/` (themes over the same maps)
- `.ai-plans/proposed/2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button/` (drag placement in the builder's own map)
- `.ai-plans/proposed/2026-08-13_game-client-world-mapping/`
