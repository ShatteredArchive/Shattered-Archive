# Builder layout: from the MUD Builder's map to the world map

The MUD Builder's Map tab lets a builder drag rooms to the places they want (a maze, a symbol, a tidy grid) and save that as a **layout**.
A layout is only positions: it is not part of the `.are` file and changes nothing in the game. This page is how that layout reaches the
world map that the website, the game client and the phone draw, and how a layout drawn in the Mapper goes back to the Builder.

The user-facing side (the buttons, Save to shared, Reset my layout) is in `docs/mud-builder/README.md`. The format has one owner of each
reader and a shared fixture (HANDOFF-01), described below.

## The layout file

One JSON document per Builder area, named `<area>.layout.json` by the Builder's **Export layout**:

```json
{
  "format": "shattered-room-layout",
  "version": 1,
  "area": "tiny.are",
  "rooms": [
    { "vnum": 100, "x": 0, "y": 0 },
    { "vnum": 101, "x": 1, "y": 0 }
  ]
}
```

- Whole cells only. `x` grows to the right and `y` grows downward, the same grid the renderer uses (north is `y - 1`).
- At most 5000 rooms and every cell within ±100000. A room number appears once. An unknown field, a fraction, a different format name or a
  higher version is refused with a specific message and nothing is applied.
- Two hand-written readers of the same format: `apps/mud-builder-client/src/features/map/layout-file.ts` and
  `services/shattered-maps-core/src/builderLayout.ts`. `layout-file.golden.json` (Builder) and `builder-layout.golden.json` (core) are the
  same text; both readers' tests parse it and a core test compares the two copies, so a limit or a message changed on one side fails the
  other's test. Change the fixture in both packages or in neither.

## What the core does with it

| Function (`src/builderLayout.ts`) | What it does |
|---|---|
| `parseBuilderLayout(text)` | The strict reader. Never throws; returns `{ ok: false, error }` with the Builder's own wording. |
| `applyBuilderLayout(map, layout)` | Sets `coords.x` and `coords.y` of the **live** rooms (not merged-away ones) whose `vnum` equals a room number in the file. A room's floor (`z`) is kept, every room the file does not name is untouched, and no room, link or area is added or removed. A number that matches no live room, or more than one, is skipped and listed in the report. The input map is not changed. |
| `layoutFileFromMap(map, areaId, areaFile)` | The way back: one area of a map as a layout file. Rooms without a room number or a position, and merged-away rooms, are left out and counted; a position that is not whole is rounded and counted. |
| `makeBuilderLayoutText(area, positions)` | The exact text the Builder writes (rooms in room-number order, a trailing newline). |

Matching on `vnum` is safe because the strict map reader refuses two live rooms with the same room number (`validate.ts`), and the Builder
refuses overlapping room ranges. Rooms of every area of the map are searched, so the file's `area` name is a label, not a filter. Coordinates
are written on the room, which sits in a subzone: an area split into subzones therefore has its rooms at area-wide cells in each subzone's
own grid.

## The script

```text
pnpm --filter @shatteredarchive/shattered-maps-core build
node services/shattered-maps-core/scripts/apply-builder-layout.mjs --world sandbox --in <audited-map.json> --layouts <folder of *.layout.json> --out <audited-map.json>
```

- Runs between `import-merc.mjs` (which makes the audited map from the area files) and `publish-audited.mjs` (which slices and publishes it).
  `layoutUnplaced` then places only the rooms the layout did not name, because a room that has a position is never moved. The owner's arrangement of the other levels (`apply-map-layout.mjs`, `map-layout.md`) is applied after this step and may move the same rooms again: it wins, because it is the later and reviewed one.
- **The Simulacrum's map only**: `--world` must be `sandbox`; another world is refused. The output path may not have a `wwwroot` segment: the
  audited layer reaches the site only through `publish-audited.mjs`, on the owner's word (the same rule as `layout-auto.mjs`).
- Every `*.layout.json` of the folder is read first, in file-name order. One bad file (the message names it), an input that is not a valid map,
  or a result that is not a valid map stops the run **before anything is written**.
- It prints one report per file: rooms named, placed, unchanged, the room numbers that matched nothing or more than one, and the map areas
  that had a room placed.

## Beside the map layout file

The Mapper reads this file (**Layout files** panel) and also makes and reads the other one, the `shattered-map-layout` file of [map-layout.md](map-layout.md) (**Map layout** panel): this file is room positions by room number for one area;
that one is every level by id. Rooms placed from this file are recorded as hand moves, so they are in the next exported map layout. When both are applied to the published map the map layout wins (it runs later).

## Workflow (W4)

```mermaid
flowchart LR
  BLD["Builder shared layout"] --> FILE["layout file"]
  FILE --> APPLY["apply-builder-layout.mjs: coords on matching rooms"]
  MAP["audited-map.json from import-merc"] --> APPLY
  APPLY --> LU["layoutUnplaced places the rest"]
  LU --> PUB["publish-audited.mjs"] --> SITE["C# /api/world-map"] --> CL["site, game client, phone"]
  MPR["Mapper: load or export layout file"] <--> FILE
```

The Mapper's side is `apps/shattered-maps-client` `neutral/components/LayoutPanel.tsx`: it loads a file onto the audited map (a preview, then Apply, one `edited` review-log line per room that moved) and exports the focused area with `layoutFileFromMap`. See `app.md` (Layout files) and `user-guide.md`.

## In the Simulacrum build, and publishing

The order for the Simulacrum's map: build the audited map from the area files (`import-merc.mjs`), put the layouts on it (`apply-builder-layout.mjs`, this page),
let `layoutUnplaced` place the rooms no layout named, then publish (`publish-audited.mjs`). **Publishing is the owner's step**: the script never writes under
`wwwroot`, and the site, the game client and the phone show a layout only after the owner has published the slices. Getting the layout files is also manual: a builder
presses **Export layout** on the Builder's Map tab (for the layer they want the world to show, usually after **Save to shared**) and the owner collects the files in one folder.

## Known limits

- A room added in the Builder after the last layout file was exported has no position in the world map until the next export is applied; `layoutUnplaced` places it from its exits meanwhile.
- The Builder's grid is per area and its cells are whole numbers; the world map keeps one grid per subzone. An area that is split into subzones has its rooms at area-wide cells in each subzone's own grid.
- Rooms are matched on room number only. A map whose rooms carry no room number (a walked layer that was never matched to the game's numbers) is not changed by a layout.
- Whether `merc-mud` ignores the `maplayout` folder that the Builder keeps inside the area folder is not checked from this repository.

## Tests

- `services/shattered-maps-core/src/builderLayout.test.ts` (jest): the golden fixture, every refusal of the reader, apply (floor kept, ambiguous,
  unmatched, merged-away rooms, no room added, input unchanged), export (exact text, skipped, rounded, the limit).
- `apps/shattered-maps-client/src/neutral/layoutApply.test.ts`, `store.test.ts` and `components/LayoutPanel.test.tsx`: the Mapper's apply, log lines, refusals and export (the export of the fixture map equals the golden text).
- `services/shattered-maps-core/scripts/apply-builder-layout.test.mjs` (`node --test`): the arguments, world and `wwwroot` refusals, reading a
  folder, a run that ends in a map the strict reader accepts, and nothing written on a bad layout, a bad map or a refused argument.
