# The map legend: only the keys for what is on the screen

The developer view of the legend of the world map. Three surfaces have one (the C# page `/maps/world-v2`, the game client's map window, and the Mapper), and
each lists a key only while the picture it is next to holds that mark. "On the screen" means **the drawn floor or continent**, not the part of it that is
scrolled into view: panning and zooming never change a legend; choosing another floor, area or continent, a route, or the player's dot does.
For what a player sees see [user-guide.md](user-guide.md#the-map-on-the-shattered-archive-site) and [the game client section](user-guide.md#the-map-in-the-game-client). Where each surface is described: [surfaces.md](surfaces.md).

The Mapper (the map editor's `SliceView`) also keys the **trace** (the curves drawn from the selected room's tangled exits): that row is not a mark id, it is shown while the picture holds `data-layer="trace"`, so it goes when another room is selected. The same goes for the **search ring** (a yellow ring on a room that matches what was typed in the Find box, [finding-and-browsing.md](finding-and-browsing.md#the-mapper-the-map-editors-page)): a row for a state, not a mark id, shown only while a ringed room is drawn on the shown floor. The Mapper draws its picture with the renderer's **dark** theme since 2026-12-25, as the other two do; the legend keys are drawn by the renderer and are the same in both themes (see [app.md](app.md#the-picture-is-dark-2026-12-25)).

Work item: `2026-12-18_map-legend-shows-only-what-is-on-screen` (the plan, amendments A1 to A3 and the measured results).

## How it works

The shared renderer (`services/shattered-maps-core/src/render.ts`) lists the marks it drew in one attribute on the picture's root element, the way it lists
the terrains in `data-sectors`:

```
<svg ... data-sectors="city,forest" data-marks="walked,door,twist">
```

- The ids are those of `MARK_IDS` in `marks.ts`, in that order, comma separated. An area picture always has the attribute (empty when it holds no mark);
  a continent picture always has it (`arealink` when it draws an arrow between two area boxes, else empty); the "Nothing mapped here yet" picture has none.
- `marks.ts` has the pure helpers: `formatMarks` (set to text), `parseMarks` (text to a set, unknown ids dropped), `marksOfSvg` and `sectorsOfSvg` (read the
  root tag of a picture's text only, never the rooms inside it).
- Each legend keeps a row only while an id the row names is in the list. A row that names no id in the list can never show; a mark drawn without an id is
  explained by no legend. Both are why the id list is one list, in one file, and why there are tests on it (classifiers LEGEND-01 and LEGEND-02 in
  [../standards/edge-cases/map-legend.md](../standards/edge-cases/map-legend.md)).

## The marks

| Id | Drawn when | C# page row (`data-mark`) | Game window row | Mapper row |
|---|---|---|---|---|
| `walked` | a line for a confirmed join | A walked exit (confirmed) | Lines: Walked both ways | solid line |
| `candidate` | a line for a candidate join | A recorded exit not yet walked (candidate) | Lines: On the map, not confirmed | dashed line |
| `conflict` | a line for a join the sources disagree about | Sources disagree where it leads (conflict) | Lines: Seen to lead two places | red dotted line |
| `gap` | a `?` chip (an exit nobody has followed) | A gap: an exit nobody has followed yet | Exits: Nobody has followed it | `?` row |
| `offpage` | a `→` chip (an exit that leaves the area) | The exit leads off this page (another area) | Exits: Leaves the area | `→` row |
| `beyond` | the faded rooms past the edge | A faded room past the edge | none | none |
| `door` | an unlocked door | A door on the exit | Exits: Door | none |
| `locked` | a locked door | A locked door | Exits: Locked door | none |
| `stairs` | an up or down mark on a room | Stairs | Exits: Stairs up and down | none |
| `twist` | a round chip (an exit that does not lead straight on) | A round purple chip, and the "Click a room" how-to | Exits: Does not lead straight on | round chip |
| `teleport` | a square chip (an exit that lands far away) | A square orange chip, and the "Click a room" how-to | Exits: Lands far away | square chip |
| `oneway` | an arrowhead on a one-way join | A small arrow on a one-way join | none | none |
| `pill` | an IN, OUT, END or 1-WAY label | IN OUT END 1-WAY labels | IN/OUT/END/1-WAY row | label row |
| `maze` | a room drawn as a maze, loop, teleport or tangled room | An amber octagon (a maze room) | none | amber or purple tile row |
| `arealink` | an arrow between two area boxes on a continent | On a continent: a line with an arrow between areas | none | none (the Mapper has no legend on a continent) |

The terrain keys follow `data-sectors`, not `data-marks`: only the terrains the picture uses are listed.

## The three legends

| Surface | File | Reads | Notes |
|---|---|---|---|
| C# page | `Server.Web.Public/wwwroot/js/maps/worldmap2-legend.js` (DSL repo) | `ShatteredMapsCore.parseMarks` from the generated bundle | Each `<li>` of `Views/Maps/WorldMapV2.cshtml` carries `data-mark="id id"`; a row is hidden with `hidden` (nothing is written from the picture's data). An older cached `worldmap2.js` without `parseMarks` leaves every row shown (fail open). The terrain key is `showTerrainKey` in `worldmap2-page.js`, unchanged. |
| Game window | `apps/game-client/src/components/MapLegend.tsx`, `WorldMapWindow.tsx` | `marksOfSvg` and `sectorsOfSvg` of the picture's text, and an overlay list | Each row names a `MarkId` or an `Overlay`. A group with no row is not drawn. |
| Mapper | `apps/shattered-maps-client/src/neutral/components/SliceView.tsx` | `marksOfSvg(svg)` (one memo) | The list element stays when it is empty. |

**The window's own marks.** The game window draws five marks itself, over the renderer's picture, so they are not in `data-marks`. After the layout effects that draw
them, one more layout effect in `WorldMapWindow.tsx` reads them back off the stage and sets the overlay list only when it differs:

| Overlay | Key | Found by |
|---|---|---|
| `route` | The way to your destination | `[data-route-line]` |
| `goal` | Your destination, ringed | `[data-destination]` |
| `dim` | A room off the route is dimmed while a route is shown | `data-route-active` on the picture's root |
| `you` | Where you are (smaller is surer) | `[data-you-are-here]` |
| `selected` | Your room, outlined | `[data-selected]` |

The game window has never had a key for `beyond`, `oneway`, `pill`, `maze` or `arealink`, and this change did not add any.

**An empty legend** keeps its panel: the title and the close button stay and the list is empty (owner's decision, no hiding, no new wording).

## Adding a mark

1. Add the id to `MARK_IDS` in `services/shattered-maps-core/src/marks.ts`, and add it to `marksSeen` at the place `render.ts` draws it.
2. Add it to the "everything" picture in `render.marks.test.ts`; that test fails while a mark in `MARK_IDS` is not drawn by it.
3. Give each legend a row that names the id: `data-mark` in `WorldMapV2.cshtml` (and the id in the page-parts test), a `mark` in `MapLegend.tsx`, a row in `SliceView.tsx`. A mark with no row in a legend is simply not explained there.
4. If a viewer draws the mark itself, give it an `Overlay` and a line in the overlay effect instead.
5. Regenerate the bundle: `node scripts/publish-map-renderer.mjs` (it writes `worldmap2.js` and its `.sha256` into the DSL repo; the owner commits and deploys). Add the module or exported name to `MODULES` or `PUBLIC_NAMES` there if the change needs it.

## Workflows

### W1 — The C# page legend while the player explores

```mermaid
flowchart TD
  A["Player opens a continent or area, or changes floor"] --> B["renderSvg draws the picture and names its marks in data-marks"]
  B --> C["show(svg) writes it and zooms, then calls the legend"]
  C --> D["showTerrainKey reads data-sectors"]
  C --> F["Wm2Legend.update reads data-marks with parseMarks"]
  F --> G["Each row with data-mark is hidden unless one of its ids is present"]
  F --> H["No parseMarks in an older bundle: every row stays shown"]
```

### W2 — The game window's legend and the marks a viewer adds

```mermaid
flowchart TD
  A["html memo draws the picture with data-marks"] --> M["legendMarks and legendSectors are read from the picture's text"]
  A --> B["Layout effects add the you dot, the selected ring, the route line and the goal ring"]
  B --> O["The overlay effect reads them back off the stage and sets the overlay list when it differs"]
  M --> D["MapLegend lists only the rows whose mark or overlay is present, and only the terrains drawn"]
  O --> D
  C["The Legend button toggles the panel"] --> D
```

## Gotchas

- The phone app fetches `worldmap2.js` live and receives the new attribute; it ignores it and shows no legend of this kind, so it needs no change.
- `worldmap2.js` is generated; the checked-in copy was older than the renderer source when this was published, so regenerating it also shipped the striped "maybe" rooms and the other pending renderer changes (amendment A2 of the work item).
- `marksOfSvg` and `sectorsOfSvg` read up to the first `>` of the picture, which is the root tag: an attribute value never holds a `>`.
- The overlay effect lists its dependencies by hand (the picture, the route, the player's rooms, the dot toggle, the selection); a new overlay needs its source added there.

## Tests

| What | Where |
|---|---|
| Ids, parsing, the root tag | `services/shattered-maps-core/src/marks.test.ts` |
| Every mark drawn, absent, continent, message picture | `services/shattered-maps-core/src/render.marks.test.ts` |
| The bundle exposes `parseMarks` and the attribute reads back | `scripts/publish-map-renderer.test.mjs`, `Server.Dsl.Tests/RendererBundleTests.cs` (DSL repo) |
| The C# page legend | `Server/scripts/worldmap2-page-parts.test.mjs` (DSL repo) |
| The game window legend | `MapPanels.test.tsx`, `WorldMapWindow.test.tsx`, `WorldMapWindow.route.test.tsx` (`apps/game-client/src/components/`) |
| The Mapper legend | `apps/shattered-maps-client/src/neutral/components/SliceView.test.tsx` |
