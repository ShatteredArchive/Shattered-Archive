---
type: proposal
title: "MUD Builder area map: add a room on the map, drag it into place and link it, snap to grid, and a back button to the same map spot"
slug: 2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button
created: 2026-12-24
state: active
data-classification: internal
---

# MUD Builder area map: add a room on the map, drag it into place and link it, snap to grid, and a back button to the same map spot

## Problem or opportunity

A feature request made on the area builder: rooms cannot be added on the map and placed there, and after a double click on a room to edit
it, there is no way back to the same spot in the map.

## Proposed work

As requested:

- On the area builder, a way to add a room to the map, drag it in place and link it there.
- Probably a snap to grid, so the rooms order the way the map already orders them.
- Then probably a back button for the app, so that after a double click on a room to edit it, the user can go back to the same spot in the
  map they were on.

## Who benefits

Area builders using the MUD Builder.

## Constraints and known unknowns

- Known unknowns: whether the position a user drags a room to is stored or only used to place and link it; how the snap to grid relates
  to the grid the map already uses; whether "back" is the browser back button or an in-app button; what "the same spot" restores (pan,
  zoom, selected room, mode).
- Read before touching MUD Builder, merc-area or merc-mud files: the DSL repo split and clean-room note in memory (`dsl-repo-split-visibility`).

## Related

- `apps/mud-builder-client/src/features/map/MapPage.tsx` (the map; it already has an "Edit exits" drag-to-connect mode and an open-room action)
- `.ai-plans/proposed/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones/` (drag-and-drop layout logic across maps)
