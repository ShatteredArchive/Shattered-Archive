---
type: proposal
title: Map editor: a free placement mode beside snap to whole cells
slug: 2026-12-26_map-editor-free-placement-mode
created: 2026-12-26
state: active
data-classification: internal
---

# Map editor: a free placement mode beside snap to whole cells

## Problem or opportunity

Owner's words (2026-12-26, third test of the map editor): "I can also see the snap to grid move now, but I can't see any way to change it to free mode." Arranging in the editor now snaps rooms, subzones, areas and continents to whole cells; there is no in-between placement. The shared map stores whole cells (integers in the server validators, the golden fixture and the layout file); two-decimal positions exist today only in the MUD Builder's personal layout layers.

## Proposed work

As stated: a way in the editor to switch between snapping to the grid and free placement.

## Who benefits

The owner and the map editors who want to place things between cells.

## Constraints and known unknowns

- Free positions would change the stored shape (server validators, the golden fixture, the layout file, the renderer and every other viewer that shares it); whether the shared map or only a personal layer should hold them is not decided.
- Which levels (room, subzone, area, continent) should allow free placement is not decided.
- How free positions relate to the Builder's two-decimal personal layers is unknown.

## Related

- `.ai-plans/active/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones`
- `.ai-plans/active/2026-12-25_map-editor-viewer-features-pan-zoom-find` (its deferred step 10.5)
- `docs/shattered-maps/app.md` ("Arranging by hand")
