---
type: proposal
title: The map legend shows only the keys that apply to what is on screen
slug: 2026-12-18_map-legend-shows-only-what-is-on-screen
created: 2026-12-18
state: active
data-classification: public
---

# The map legend shows only the keys that apply to what is on screen

## Problem or opportunity

On the C# Shattered Archive map (the public site's map page), loading an area (for example the Icewall continent or the Citadel) shows a legend with a lot of information. Most of it does not apply to the map being viewed, so the reader has to look through keys for marks that are not there.

## Proposed work

Show only the legend items that actually apply to the selected or loaded map the user is viewing. The legend should change as they explore the map: keys appear and disappear as the marks they describe come into or leave view. Only what is on the screen at that moment is listed.

## Who benefits

Players who use the public map page to read areas and continents.

## Constraints and known unknowns

- Observed in the code (not a plan): the legend on the C# site is `<details class="wm2-legend">` in `Views/Maps/WorldMapV2.cshtml` (repo `c:/Projects/DSL/Server/Server.Web.Public`, a separate repo from this one). It holds a fixed list of about 16 rows (line kinds, gap and off-page exit marks, doors, stairs, chips, maze labels, continent area links). Only the terrain key (`wm2-terrain-key`, written by `worldmap2-page.js`) is already built from what the floor draws.
- Known unknown: whether the legend of the game client's map (`apps/game-client/src/components/MapLegend.tsx`, also a fixed list) is meant to change too, or only the C# site's. The request names the C# map only.
- Known unknown: what counts as "on the screen" when the user pans or zooms, and when a key leaves the list (as soon as its last mark is out of view, or only when the floor, area or continent changes).
- Known unknown: what the legend shows for a map with no applicable keys.
- The map code lives in the DSL repo, so the work and its review follow that repo's rules, and the production deploy is the owner's step.

## Related

- `.ai-plans/active/2026-11-19_realistic-world-and-continent-maps` (also changes the maps; check for overlap)
- `apps/game-client/src/components/MapLegend.tsx` (the game client's legend, see the second unknown)
