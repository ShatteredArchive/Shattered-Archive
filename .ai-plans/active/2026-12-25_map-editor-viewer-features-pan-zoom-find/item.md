---
type: proposal
title: "Map editor: bring the viewer features of the web game client and the C# map page (pan, zoom and the rest that apply)"
slug: 2026-12-25_map-editor-viewer-features-pan-zoom-find
created: 2026-12-25
state: active
data-classification: internal
---

# Map editor: bring the viewer features of the web game client and the C# map page (pan, zoom and the rest that apply)

## Problem or opportunity
Owner's words (2026-12-25), after the editor opened both worlds with their real maps: "This looks better from a data load perspective, it seems to be missing a lot of the map features such as pane [pan], zoom, etc that the web game client and csharp server support. Can we add the applicable features to this implementation?"

The editor page (`apps/shattered-maps-client`, neutral app) draws a picture of one level at a time (world, continent, area, subzone, room) with a breadcrumb and a level zoom control. With the real DSL map loaded (391 areas, 24,358 rooms) and the Simulacrum (51 areas, 3,149 rooms) it is hard to move around in. The C# map page (`/maps/world-v2`) and the web game-client map window have a set of viewer features that the editor does not appear to have.

## Proposed work
Add the viewer features of those two surfaces that apply to an editor, so a big world can be explored comfortably. In the owner's wording: pan and zoom, "etc." As captured, not designed:
- Smooth pan (drag, arrow keys) and zoom (wheel around the pointer, buttons, keys) on the drawn picture, with Fit and reset, as the other two surfaces have them.
- "The applicable features" of the C# page and the game-client window, to be listed in scope (candidates named in `docs/shattered-maps/surfaces.md`: area finder, room search, floor (Up/Down) buttons, legend, selected-room details, links in the picture); which of them apply to an editor, and which are already there, is not decided.

## Who benefits
The owner, builders and trusted editors who review and arrange the DSL and Simulacrum maps in the editor.

## Constraints and known unknowns
- Which features are "applicable" is the main unknown: needs a side-by-side of the editor, the C# page and the game-client window (a list in scope, with the owner choosing).
- Not yet checked in depth: which of these the editor already has (it has a level zoom control, a breadcrumb, a legend and floors in `neutral/zoom.ts`, `ZoomControl.tsx`, `SliceView.tsx`); a first search of the editor found no wheel or drag-pan handling.
- The renderer is shared (`shattered-maps-core`); whether pan and zoom are built the way the game client does it (`features/worldmap/viewport.ts`, a CSS-transformed stage) or reuse that code is open.
- Editing interactions must keep working while panning and zooming: drag-to-arrange (`arrangeDrag.ts`), selecting rooms, flags, the room panel.
- Size of the real maps: the DSL map is 29 MiB unpacked; drawing a whole continent or world must stay responsive.
- DSL data is private to DSL: screenshots and tests use the invented golden map only, never the real DSL map.
- Overlaps in area with the themes item (`2026-12-24_map-themes-with-2d-2-5d-and-3d-renderers`) and the layouts items (`2026-12-24_user-refinable-map-layouts-for-areas-and-subzones`, `2026-11-19_realistic-world-and-continent-maps`); scope decides where the lines are.

## Related
- `.ai-plans/active/2026-12-25_map-editor-open-dsl-and-simulacrum-worlds` (opens both worlds; awaiting owner sign-off)
- `.ai-plans/active/2026-12-25_map-editor-host-with-server-and-permission-gated-writes`
- `.ai-plans/active/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones`
- `docs/shattered-maps/surfaces.md` (the C# page and the game-client window), `docs/shattered-maps/finding-and-browsing.md`, `docs/shattered-maps/legend.md`, `docs/shattered-maps/user-guide.md`
