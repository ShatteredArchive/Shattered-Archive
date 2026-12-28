---
type: proposal
title: "Map editor: open the DSL and Simulacrum worlds from the page"
slug: 2026-12-25_map-editor-open-dsl-and-simulacrum-worlds
created: 2026-12-25
state: active
data-classification: personal
---

# Map editor: open the DSL and Simulacrum worlds from the page

## Problem or opportunity

Owner, 2026-12-25: "The mapping server seems to start empty, and there's no clear way on how to open anything."

The shared map editor (`apps/shattered-maps-server` and `apps/shattered-maps-client`, item `2026-12-25_map-editor-host-with-server-and-permission-gated-writes`) starts with an empty working copy. The only way to fill it is the host command `import-map`, so the page shows an empty map with nothing to open. It also holds ONE working copy, while the maps are two separate worlds: the DSL (`dsl`) and the Simulacrum (`sandbox`), which never mix (`docs/shattered-maps/worlds.md`).

## Proposed work

Owner: "I want to be able to edit the DSL maps and simulacrum maps by default, can you work on the ui for loading the appropriate world? DSL maps are sourced from the csharp server primarily (i believe) -- consumed by the web game client and mobile. Simulacrum is sourced from area files on disk (or, more generally, through the build tool - the maps should use the abstractions that the build tool provides)."

Owner decisions (2026-12-25):

1. The server holds one working copy per world (`dsl`, `sandbox`). The page lets a visitor pick the world and shows which worlds are empty. Permissions stay service-wide (not per world), as decided earlier.
2. DSL source: the published slice folder that the C# site itself serves (`wwwroot/data/world-map`, or `WORLD_MAP_DIR`, from the DSL repo's Server), mounted read-only into the maps server and reassembled with the core's `publishedMap()`. Not the C# HTTP routes, and not the private `audited-map.json`.
3. Simulacrum source: the MUD Builder's open read routes (`GET /api/areas`, `GET /api/areas/:file`), run through the existing core converter `import/merc.ts`. The owner allowed reading only the exported signature lines of that file. Clean-session rule: its body, `merc-area`, `merc-mud`, the listed dirty files and the MUD Builder plans stay unopened.
4. First copy: each world's working copy is filled by a "Load from source" button offered to a builder or higher, only while that world's copy is empty. Replacing a filled copy is a separate manager-or-higher action that shows what would be lost first.

## Who benefits

The owner, and the builders and trusted editors of the maps: they can open and edit either world from the page, without a host command.

## Constraints and known unknowns

- World ids `dsl` and `sandbox` are the ones `copilot-core` already uses.
- DSL data is private to DSL: it must never be committed to ShatteredArchive or appear in screenshots (sample and test data only). The Simulacrum is live in production since 2026-12-13; only the Arkane mirror stays local.
- How the maps server reaches the DSL folder and the Builder in dev and in production: mounts, service URLs, whether the Builder's read routes are reachable behind the edge.
- Whether the Builder's `/api/areas` model carries everything the converter needs.
- The stored working copy, the `/api/map` routes, the flags and the audit file are all single-world today, so the contract changes: a world segment in the routes, the data folder layout, the golden fixture.
- A migration is needed only if a saved copy already exists on a stack (the dev stack's is empty).
- What Replace should do to open flags and layout.
- Saving back to the Builder (layout files, the earlier bridge) may be wanted later; out of scope here.

## Related

- `.ai-plans/active/2026-12-25_map-editor-host-with-server-and-permission-gated-writes` (owner testing pending; owner-dependent steps 5.8, 7.6, 8.5a, 10.4a)
- `.ai-plans/active/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones`
- `docs/shattered-maps/worlds.md`, `docs/shattered-maps/world-map-api.md`, `docs/shattered-maps/map-editor-server.md`
