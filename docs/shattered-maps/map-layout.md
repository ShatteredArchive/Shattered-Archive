# Map layout: arranging every level on top of the seed (Developer notes)

The pregenerated layout (the seed: what the importers, `layout-continent` and `layoutUnplaced` make) is where every room, area and continent starts.
An **arrangement** is what the owner changed on top of it: continents on the world, areas on a continent, a subzone's block of rooms, single rooms.
It is kept as a file of its own, never written into the seed, and applied again after every rebuild, so a rebuild cannot lose it (MAPID-16).
Nothing is published by this: the owner publishes with `publish-audited.mjs`, as before. The Builder's room positions (`builder-layout.md`) are one
way to start an arrangement; this file is the one that covers every level and is keyed by the map's own ids.

Status: the format, its reader, its apply, the way back (`services/shattered-maps-core/src/mapLayout.ts`), the command line (`scripts/apply-map-layout.mjs`) and the Mapper's Arrange mode with its
**Map layout** panel (export and import) are built. The clients' world picture is a later phase of `2026-12-24_user-refinable-map-layouts-for-areas-and-subzones` and is described when it exists.

## The file

```json
{
  "format": "shattered-map-layout",
  "version": 1,
  "world": "sandbox",
  "continents": [ { "id": "c1", "x": 2, "y": -1, "w": 6, "h": 3 } ],
  "areas": [ { "id": "town", "x": 5, "y": 5, "w": 3, "h": 2 } ],
  "subzones": [ { "id": "town-main", "x": 10, "y": 20 } ],
  "rooms": [ { "id": "t2", "x": 30, "y": 30 } ]
}
```

| Section | Entry means | Written to |
|---|---|---|
| `continents` | the continent's box on the world grid | `Continent.placement` (optional field, `schema.md`) |
| `areas` | the area's box on its continent's grid | `Area.placement` |
| `subzones` | the cell the top-left corner of the subzone's **block** must stand on | `coords.x`, `coords.y` of the block's rooms |
| `rooms` | the room's cell, absolute | `coords.x`, `coords.y` (the floor `z` is kept) |

- Every id is the map's own id (letters, digits and `. _ : -`, at most 64), never a room number. `vnum` is optional in the map, so a layout does not depend on it.
- `w` and `h` are optional on a box: left out, the box keeps the size it has (a box with none gets none). A position and a size may carry up to two decimals (hundredths of a cell, `positions.ts`); every other number is whole. Cells are within ±100000 and a size is at least 1.
- **The block of a subzone** is its live rooms that have a position and are not named in `rooms`. It moves as one, so `subzones` is a way to say "move the maze to here", and
  applying the same file twice moves nothing the second time. A subzone with no such room left is refused.
- Sections may be missing (a file with only the header changes nothing). An unknown field, a number with more than two decimals, a different format name, a higher version, an id twice in one section, or a
  section over its limit (`LIMITS` in `schema.ts`) is refused with the section and the id named, and nothing is applied.
- `world` is `dsl` or `sandbox`: a layout belongs to one world (`worlds.md`) and the command line will refuse a map of the other.

## What the core does with it

| Function (`src/mapLayout.ts`) | What it does |
|---|---|
| `parseMapLayout(text)` | The strict reader; never throws, returns `{ ok: false, error }`. |
| `applyMapLayout(map, layout)` | Checks every id first. An id the map lacks (a rebuilt seed that lost it) refuses the whole layout with the list (at most 20) and changes nothing. Otherwise returns a copy with the arrangement and a report: entries named, moved and unchanged per section, rooms shifted by a subzone, rooms of a moved subzone that have no position (left alone), and **collisions** (cells a moved room shares with another live room of its area and floor, as warnings: the seed has overlaps of its own). No room, link, area or subzone is added or removed; the input is not changed. |
| `layoutFromMaps(seed, edited, world)` | The overlay that turns the seed into the edited map, only what differs. A subzone whose rooms mostly moved by the same step becomes one block entry and only the rooms that went elsewhere (or stayed) are named. Rounding and what a file cannot hold (a placement taken away, a room that changed floor) are counted. |
| `makeMapLayoutText(layout)` | The text: fixed order of sections, entries sorted by id by code point, one entry a line, a trailing newline. |

The fixture `src/map-layout.golden.json` is the text the writer makes for the layout in its tests. This format has one reader (this module): the Mapper and the script import it
and the clients draw the published map instead of reading the file (HANDOFF-01 is about two hand-written readers, so no second copy is made).

## The script

```text
pnpm --filter @shatteredarchive/shattered-maps-core build
node services/shattered-maps-core/scripts/apply-map-layout.mjs --world <dsl|sandbox> --in <audited-map.json> --layout <file.map-layout.json> --out <audited-map.json>
```

- Run it **after every rebuild** of the audited map, after `layout-continent.mjs` and `apply-builder-layout.mjs` and before `layoutUnplaced` and `publish-audited.mjs`: the arrangement lives in the file, not in the seed.
- `--world` must equal the file's `world`. The output path may not have a `wwwroot` segment: the audited layer reaches the site only through `publish-audited.mjs`, on the owner's word.
- Everything is checked before anything is written. A file that is not valid, a file for the other world, a map that is not valid, an id the map no longer has (the report lists each) or a
  result that is not a valid map stops the run with the reason; no output file is made and an existing `--out` is left as it was. Applying the same file to its own output gives the same bytes.
- It prints one JSON report: the entries named, moved and unchanged per section, the rooms a subzone shifted, the rooms of a moved subzone that have no position, and the collisions (warnings, the run still succeeds).
- The file belongs in the owner's private data folder with the other layout inputs: it holds ids and numbers only, but the ids name areas.

## The Mapper side

The Mapper (`apps/shattered-maps-client`, [app.md](app.md#arranging-by-hand-2026-12-24)) is where the file is made. **Arrange** moves things on the audited map and the store keeps the seed's value of each (`arranged`);
the **Map layout** panel (`components/MapLayoutPanel.tsx`) does two things with the core:

- **Export map layout** chooses the world (`dsl` or `sandbox`; the Mapper does not know which map it holds) and writes `makeMapLayoutText(layoutFromMaps(seedOf(audited, arranged), audited, world).layout)`
  as `map-layout-<world>-<date>.json`: the exact text the core writes. It says what it holds, how many entries it rounded to a position (hundredths of a cell: a position with more decimals is rounded, a free one is kept), and how many differences a file cannot hold (a placement taken away, a room that changed floor).
  The file can only hold what was moved since the audited file was opened in this browser (opening a file forgets the seed record).
- **Load a map layout file** parses it with `parseMapLayout`, previews it with `applyMapLayout` (the same function the script uses) without changing anything, and on **Apply** dispatches `apply-map-layout`: the moves are staged like hand moves
  (one `edited` review-log line per room that moved, the seed value kept, one Undo step). A file that names an id the map lacks is refused whole with the first reason and a count of the others; a file that moves nothing says so and offers no Apply.
  Applying the same file twice moves nothing the second time.

A room placed by a **Builder** layout file ([builder-layout.md](builder-layout.md)) is part of the arrangement too (it is a recorded step), so it appears in the next exported map layout. The two files are different things:
the Builder's file is room positions by room number for one area, from the Builder's Map tab; this one is every level by id and is what the owner applies to the published map.

## Workflow (W1)

```mermaid
flowchart LR
  A["audited-map.json (the seed)"] --> B["apply-builder-layout.mjs: room coords from a Builder file"]
  B --> C["layout-continent.mjs: area placements"]
  C --> D["apply-map-layout.mjs: the overlay, by ids"]
  O["shattered-map-layout file (private folder)"] --> D
  D --> E["layoutUnplaced: only what no layout placed"]
  E --> F["publish-audited.mjs (owner): continents carry placement"]
  F --> G["C# index passes the manifest through"]
  G --> H["game client and phone: world picture, areas, subzones, rooms as published"]
```

Every step is built. Publishing (`publish-audited.mjs`, then `publish-map-renderer.mjs` into the DSL repo) is the owner's; until the renderer is republished the website page does not draw the world level (the C# answers already carry the data: see [surfaces.md](surfaces.md)).

## Workflow (W2): arranging in the Mapper

```mermaid
flowchart TD
  W["World level: continents as boxes"] --> V["Viewer levels: World, Continent, Area, Subzone, Room"]
  V --> M["Arrange toggle: drag a continent, area, subzone block or room by whole cells, or between them when the host allows it"]
  M --> S["staged moves, Undo, Put this level back, Show seed"]
  S --> R["review log: one edited line per room moved (the other levels live in the layout file only)"]
  R --> F["Save layout file: shattered-map-layout, world dsl or sandbox"]
  I["Load layout file, and the Builder import"] --> M
  F --> P["apply-map-layout.mjs, then the owner publishes"]
```

Arranging works on the **Audited** view only. A move that would leave the grid, collide with something else on its level or name an id the map lacks is refused with a message and changes nothing.

## Tests

The Mapper side: `apps/shattered-maps-client/src/neutral/components/MapLayoutPanel.test.tsx` (export of each kind, the world chosen, rounding and the plural of what a layout cannot hold, import preview and apply, apply twice, every refusal, the Builder import then export) and the `apply-map-layout` cases of `neutral/store.test.ts`;
the container round trip is `maps-layout-roundtrip.mjs` in `Shattered-AI/tools/browser-test` (arrange, export, start again from the seed, import: the same picture).

`scripts/apply-map-layout.test.mjs` (`node --test`, 10 cases and one that runs only without a built package): the arguments, the world and `wwwroot` refusals, reading the golden file, a run whose result the strict reader accepts and that gives the same bytes on its own output, a layout naming a missing room (exit 1, the id named, no output, an old output left), a file for another world, a bad file, an invalid map, a collision as a warning, and that the file holds ids and numbers only.
`src/mapLayout.test.ts` (jest, 100% of the module): the golden file, every refusal, apply at each level, floors and sizes kept, applying twice, an empty file, a missing id and a block with
nothing to move, collisions, and `layoutFromMaps` giving the edited positions again when applied to the seed (blocks, a room moved after its block, a room gone from the edited map, ties).
