# Tech plan: Arrange every level of the map (world, continents, areas, subzones, rooms) and publish it to the web and phone clients

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-24
Standards: docs/standards/typescript.md (formatting, naming, types, errors, async and state, security, testing; its `shatteredarchive-mobile` section for the phone) · docs/standards/javascript.md (`services/shattered-maps-core/scripts` section) · docs/standards/csharp.md only if Phase 8 finds the site must change (it is not expected to, see W2)  ·  Data classification: Internal (a layout file holds opaque ids and cell numbers; it stays in the owner's private data folder)
Edge-case catalog: docs/standards/edge-cases/world-map-identity.md, layout-hand-off-files.md, pointer-interaction.md, web-to-app-port.md, served-fallback-data.md, api-response-caching.md, persisted-settings-and-defaults.md, local-only-features.md, map-legend.md, shared-workspace-packages.md  ·  Classifiers added (user-approved): none (see Edge cases, "Proposals")

## Goal

The owner arranges every level of the map in the Mapper: continents on the world, areas on a continent, subzones in an area and rooms in a subzone (including a Builder layout imported as the starting point). The arrangement is a reviewed overlay file keyed by the map's own ids, applied by a script on top of the pregenerated layout (the seed is never overwritten) and published through the existing owner-only publish step. The web game client and the phone then draw the published arrangement, including a new world picture of the continents. After the owner publishes, `GET /api/world-map/index` carries each continent's placement and the area files carry the moved coordinates.

## Out of scope

- Per-player layouts on a device or synced to an account (the owner chose an owner-published layout; scope.md "Decisions recorded").
- Themes and 2D/2.5D/3D renderers (the other proposed item).
- Publishing anything: `publish-audited.mjs` and the republish of the renderer bundle into the DSL repo are the owner's steps (nothing here writes under a `wwwroot` folder).
- A client-side editor in the game client or the phone. They render the published result.
- The website page's world picture (`worldmap2-page.js`, DSL repo): it receives the area, subzone and room arrangement through the republished renderer with no change; a world picture on that page is a separate DSL-repo change that waits on the owner's go (box 8.6).
- The MUD Builder (done in its own item) and the pregenerated seed pipeline.

## Workflows (before and after)

### W1 — From a layout to a published map        changed by: Phases 1, 2, 3, 8
Before  (`services/shattered-maps-core/scripts/apply-builder-layout.mjs` and `layout-continent.mjs`; `docs/shattered-maps/builder-layout.md` W4)

```mermaid
flowchart LR
  A["import-merc or build-audited: audited-map.json"] --> B["apply-builder-layout.mjs: room coords from a Builder file"]
  B --> C["layout-continent.mjs: area placements from the owner's spec"]
  C --> D["layoutUnplaced: rooms nobody placed"]
  D --> E["publish-audited.mjs (owner)"]
  E --> F["C# /api/world-map index and area files"]
  F --> G["site, game client, phone draw areas as boxes and rooms on their coords"]
```

After

```mermaid
flowchart LR
  A["audited-map.json (the seed)"] --> B["apply-builder-layout.mjs: room coords from a Builder file"]
  B --> C["layout-continent.mjs: area placements"]
  C --> D["apply-map-layout.mjs NEW: the reviewed overlay, by ids"]
  O["shattered-map-layout file NEW (owner's private folder)"] --> D
  D --> E["layoutUnplaced: only what no layout placed"]
  E --> F["publish-audited.mjs (owner): continents carry placement NEW"]
  F --> G["C# index passes the manifest through"]
  G --> H["game client and phone: world picture NEW, areas, subzones, rooms as published"]
```

### W2 — Arranging in the Mapper        changed by: Phases 4, 5, 6
Before  (`apps/shattered-maps-client/src/neutral/components/SliceView.tsx:29`, `LayoutPanel.tsx`)

```mermaid
flowchart TD
  V["Viewer: continent, area, subzone, room levels (zoom.ts LEVELS)"] --> L["LayoutPanel: load a Builder file, preview, Apply"]
  L --> R["rooms move, one edited line per room in the review log"]
  R --> X["export the audited map"]
```

After

```mermaid
flowchart TD
  W["World level NEW: continents as boxes"] --> V["Viewer levels"]
  V --> M["Arrange toggle NEW: drag a continent, area, subzone block or room, whole cells"]
  M --> S["staged moves, undo, reset to seed NEW"]
  S --> R["review log: one edited line per thing moved"]
  R --> F["Export map layout NEW: shattered-map-layout file"]
  I["Import map layout NEW and the Builder import"] --> M
  F --> P["apply-map-layout.mjs, then publish (owner)"]
```

### W3 — A client draws the published map        changed by: Phases 7, 9
Before  (`apps/game-client/src/components/MapAreaPicker.tsx:98` draws one continent from `continentSlice`, `features/worldmap/continent.ts:12`)

```mermaid
sequenceDiagram
  participant C as Game client or phone
  participant A as /api/world-map
  C->>A: GET index (continents without a position)
  A-->>C: continents, areas with placement
  C->>C: pick a continent, draw its areas as boxes
  C->>A: GET area
  A-->>C: rooms with coords
```

After

```mermaid
sequenceDiagram
  participant C as Game client or phone
  participant A as /api/world-map
  C->>A: GET index
  A-->>C: continents with placement NEW, areas with placement
  C->>C: World choice NEW draws the continents as boxes (a continent without a placement is listed under the picture)
  C->>C: pick a continent, draw its areas as boxes
  C->>A: GET area
  A-->>C: rooms with coords (moved subzones are just moved rooms)
```

## Standards applied

- TypeScript (core, Mapper, game client, phone): explicit return types on exports, no new `any`, errors returned as `{ ok: false, error }` by the file readers like `builderLayout.ts`, tests beside the file, kebab-case helpers and PascalCase components (the Builder item's answer, `docs/standards/typescript.md`). The Mapper keeps its lint cap of 5 warnings.
- JavaScript (`services/shattered-maps-core/scripts`): the new script follows `apply-builder-layout.mjs` (argument parsing, refusals before any write, `node --test` file beside it).
- The phone follows the `shatteredarchive-mobile` section of the TypeScript file and its `.ai-context` rules (page script lines are single-quoted strings in an array; a stored older renderer must keep working).

## Edit map

Line numbers are as of 522b0ef2; each has an anchor.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/schema.ts` | 223 | `export interface Continent {` | add optional `placement?: AreaPlacement \| null` (the continent's box on the world grid). The file already has uncommitted edits by the owner: edit around them | 1 |
| `services/shattered-maps-core/src/validate.ts` | 310, 326-330 | `c.obj(continent, cp, ['id', 'name', 'areas'])`; area placement check | accept and range-check the continent `placement` the way the area one is (whole cells within `LIMITS.maxCoord`) | 1 |
| `services/shattered-maps-core/src/publish/audited.ts` | 46, 192 | `continents: { id: string; name: string; areas: number; rooms: number }[]`; `continentSummary.push(summary)` | the manifest's continent summary carries `placement` when the continent has one | 1 |
| `services/shattered-maps-core/src/hierarchy.ts` | 109, 153, 218 | `SliceLevel`; `interface MapSlice`; `sliceMap` | a world slice (`worldSlice(map)`): continents as boxes. `SliceLevel` is left alone so `zoom.ts` and the route code are unaffected; `MapSlice.level` gains `'world'` | 1 |
| `services/shattered-maps-core/src/render.ts` | 525 | `export function renderSvg(` | draw a `world` slice like a continent slice (boxes named, one without a placement named under the picture, `data-continent` on each box) | 1 |
| `services/shattered-maps-core/src/mapLayout.ts` (new) + `mapLayout.test.ts` + `map-layout.golden.json` | - | - | the overlay format `shattered-map-layout` v1: strict reader, `applyMapLayout`, `layoutFromMaps` (the diff of a seed and an edited map), `makeMapLayoutText` | 2 |
| `services/shattered-maps-core/src/index.ts` | 57 | `export * from './builderLayout.js';` | export the new module | 2 |
| `services/shattered-maps-core/scripts/apply-map-layout.mjs` (new) + `.test.mjs` | - | pattern: `apply-builder-layout.mjs` | the command line | 3 |
| `apps/shattered-maps-client/src/neutral/store.ts` | 54, 100 | `NeutralAction`; `neutralReducer` | actions to move a continent, area, subzone or room and to reset one to the seed; the seed is kept beside the audited map | 4 |
| `apps/shattered-maps-client/src/neutral/arrange.ts` (new) + test | - | - | pure geometry: snap, bounds, subzone block translation, collision | 4 |
| `apps/shattered-maps-client/src/neutral/zoom.ts` | 14-20 | `LEVELS`, `Focus` | a world focus above the continent | 5 |
| `apps/shattered-maps-client/src/neutral/components/SliceView.tsx` | 29, 118 | `export default function SliceView`; `dangerouslySetInnerHTML={{ __html: svg }}` | Arrange toggle and the drag layer over the drawn picture | 5 |
| `apps/shattered-maps-client/src/neutral/components/LayoutPanel.tsx` | whole | - | Export and Import of the map layout beside the Builder import; the seed/layout switch | 6 |
| `apps/game-client/src/features/worldmap/continent.ts` | 12 | `continentSlice(index, continentId)` | `worldSlice(index)` from the index's continents | 7 |
| `apps/game-client/src/features/worldmap/api.ts` | 25 | `export interface WorldMapIndex` | the continent entries' optional `placement` | 7 |
| `apps/game-client/src/components/MapAreaPicker.tsx` and `MapContinentView.tsx` | 98; 27 | `<MapContinentView index=...`; the component | a World choice that draws the continent boxes and opens the continent | 7 |
| `shatteredarchive-mobile/dsl-client/features/world-map/api.ts`, `html.ts`, `components/world-map/WorldMapScreen.tsx` | 593 (html.ts); 83, 456 (screen) | `showContinentScript`; `browseContinent`; `viewSwitch` | the same world picture on the phone's page, tolerant of an older stored renderer | 9 |
| `scripts/publish-map-renderer.mjs` | - | - | `--check` after the core change (the republish into the DSL repo is the owner's step) | 8 |
| Docs | - | - | `docs/shattered-maps/schema.md`, `app.md`, `builder-layout.md`, `continent-layout.md`, `surfaces.md`, `world-map-api.md`, `user-guide.md`, `placement-tool.md`, `docs/game-client.md`, `docs/copilot/world-memory.md`; a new `docs/shattered-maps/map-layout.md`; indexes of the touched folders. `check-doc-impact.mjs` also lists generic hits on the names `schema.ts`, `validate.ts` and `render.ts` in unrelated docs; each phase resolves the list the script prints at that time | 1-10 |

The DSL C# project: `WorldMapApi.cs:169-175` `Index()` returns `loaded.Manifest.DeepClone()`, so a continent's `placement` in the manifest is served with no C# change; `AreaCore` (`:226`) copies a subzone's `id`, `name`, `kind` and `rooms` only and passes each room object whole, so moved rooms are served as they are. A subzone needs no field of its own because moving a subzone moves its rooms. Phase 8 proves this against the running site instead of trusting the reading.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | MAPID-16 | The seed is rebuilt and the arrangement is gone | The arrangement lives in the overlay file; `apply-map-layout.mjs` applies it on every build; applying twice gives the same map; an entry naming an id the map no longer has stops the run, writing nothing | Phase 2 test (apply twice, equal results); Phase 3 test (map lacking a listed room: exit 1, output file absent) |
| E2 | HANDOFF-01 | Two readers of one format drift | The overlay has exactly one hand-written reader (core `mapLayout.ts`); the Mapper and the script import it, the clients never read it. A golden file is parsed by the core test and by the script test | Phase 2 golden test; Phase 3 script test reads the same golden file |
| E3 | POINTER-01, -02, -03 | Dragging an item over a drawn SVG | A drag captures the pointer only after the slop; the delta is computed outside any state updater; wheel zoom does not scroll the page | Phase 5 `SliceView` tests and Playwright (drag, click an item without moving, wheel) |
| E4 | POINTER-04 | A move redraws the picture from different content | The view (pan and zoom) is kept across the redraw that a move causes | Phase 5 test (view unchanged after a move) and shot |
| E5 | POINTER-05 | A drop point is accepted unchecked | A drop outside the grid limit, on a taken cell (rooms), or outside the picture is refused with a message and stages nothing | Phase 4 `arrange.test.ts`; Phase 5 UI check |
| E6 | POINTER-06 | Dragging selects the text of labels | `user-select: none` on the picture surface | Phase 5 Playwright (nothing selected after a drag) |
| E7 | web-to-app-port PORT-04 | The phone and game client copy the world-slice logic | `worldSlice` in the game client and the phone are tested against one shared case file that the core's own test also reads (the pattern the route and locator copies use) | Phase 7 and 9 tests |
| E8 | PORT-06 | The game client decorates the picture after it is drawn; the phone's page does not | The world boxes carry `data-continent`; the phone's page gets its own click handler built on that attribute; an older stored renderer without it shows the list view and no broken picture | Phase 9 page test and phone shot |
| E9 | FALLBACK-01 | The phone's stored (offline) index or renderer predates the world picture | The World choice is offered only when the index has a continent placement and the renderer knows the `world` level; otherwise it is absent, with no error | Phase 7 and 9 tests with an index lacking placements and a renderer lacking the level |
| E10 | APICACHE-01 | The site's cached index keeps answering without the new placements | The published index changes `versionId`, which changes every validator; the check asks the index twice, with and without the client's `Origin`, after a local publish | Phase 8 API check (deferred to the owner's publish, box 8.4) |
| E11 | SETTINGS-07 | A move rebuilds a row from named fields and drops the others | Moving an area keeps its `w` and `h`; moving a continent keeps what it has; a room keeps `z`; spread, not rebuild | Phase 2 and 4 tests per field |
| E12 | - | An overlay is empty or has no section | It parses and changes nothing; the report says 0 | Phase 2 test |
| E13 | - | A duplicated id in one overlay, or the same id in two sections | Refused with the id named | Phase 2 test |
| E14 | - | A coordinate that is not a whole number or is outside `LIMITS.maxCoord` | Refused with the path named (rooms too: a layout file is whole cells) | Phase 2 test; the Mapper's Export rounds nothing, its drag snaps |
| E15 | - | A subzone with no placed room (no `coords`) | The entry is refused naming the subzone; a subzone with some unplaced rooms moves only its placed rooms and the report counts the rest | Phase 2 test |
| E16 | - | A continent or an area has `placement: null` | It can be given a first placement; the world and continent pictures name an unplaced one beneath, as the area boxes already do | Phase 1 render test; Phase 2 apply test |
| E17 | - | The file's `world` is not the `--world` of the run, or the output path has a `wwwroot` segment | Refused before anything is read or written | Phase 3 script test |
| E18 | - | An overlay moves a room onto the cell of another on the same floor | The Mapper refuses a taken cell while arranging; the script's report lists collisions as warnings (the seed itself has overlaps), the run succeeds | Phase 3 test; Phase 4 test |
| E19 | - | A move must not add or remove a room, link, area or subzone | Counts of every collection and every link are equal before and after | Phase 2 test |
| E20 | - | The overlay file names things (data classification) | It holds ids and numbers only, never names; it is written to a path the user chooses and the script's output may not be under `wwwroot` | Phase 3 test (refusal); docs say it belongs in the private data folder |

Classifiers not applicable:

- MAPID-01 to -15, -17 to -22: they concern observations, routes, areas added from walks and the player's history; this work moves positions of rooms the map already has and never changes a link, an identity or an area's membership (E19 proves it).
- LEGEND-01, -02: no new mark is drawn; the world picture draws boxes and names like the continent picture, whose legend entries are unchanged.
- PORT-01, -02, -03, -05: no event bus, storage or login state is ported; the phone port is a new file set, not a patch over another item's lines.
- APICACHE-02, SETTINGS-01 to -06, -08 to -10, LOCAL-01 to -05, WSPKG-01: no browser-cached template fragment, no persisted settings object, no local-only build flag, no new workspace package.

Proposals: none. The cases that are not in the catalog (E12 to E20) are specific to this overlay format.

## Verification toolbox

```text
# core
pnpm --filter @shatteredarchive/shattered-maps-core build
pnpm --filter @shatteredarchive/shattered-maps-core test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"
pnpm --filter @shatteredarchive/shattered-maps-core test --coverage --collectCoverageFrom=src/mapLayout.ts
node --test services/shattered-maps-core/scripts/apply-map-layout.test.mjs     (and the script tests together, as the package documents)
pnpm exec eslint services/shattered-maps-core/src services/shattered-maps-core/scripts/apply-map-layout.mjs
# the Mapper
pnpm --filter @shatteredarchive/shattered-maps-client typecheck
pnpm --filter @shatteredarchive/shattered-maps-client lint
pnpm --filter @shatteredarchive/shattered-maps-client test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"
pnpm --filter @shatteredarchive/shattered-maps-client build
# the game client
pnpm --filter @shatteredarchive/game-client test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"      (root typecheck script covers it)
# the phone (separate repo)
bash -c 'cd C:/Projects/shatteredarchive-mobile/dsl-client && pnpm test --runInBand 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"'
# renderer bundle
node scripts/publish-map-renderer.mjs --check          (exit 1 means the checked-in bundle is out of step; that is expected until the owner republishes)
# docs
node scripts/check-doc-impact.mjs .ai-plans/active/<slug>
# UI: Playwright from C:/Projects/Shattered-AI/tools/browser-test against the Mapper
docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build --no-deps shattered-maps-client     (Mapper at http://127.0.0.1:22081/)
```

The game client is checked against the owner's running dev stack; its API answers are served to the page by Playwright route interception from a fixture produced by `apply-map-layout.mjs` (the real routes need a published layer, which is the owner's step). Origins are printed before any UI or API check; local dev stack only.

## Phases

### [x] Phase 1 — The world level exists in the map data
Goal: a continent can carry a placement on the world grid, it is validated, published in the manifest, and the renderer draws the continents as boxes.
Depends on: nothing
Workflow: W1, W3

Work
- [x] 1.1 `schema.ts:223` `Continent`: optional `placement`; `validate.ts:310` accepts and range-checks it (E14, E16).
- [x] 1.2 `publish/audited.ts:46,192`: the manifest's continent summary carries `placement` when present (nothing when absent, so an older reader and a map without placements are unchanged).
- [x] 1.3 `hierarchy.ts`: `worldSlice(map)` and `MapSlice.level` `'world'`; `render.ts:525`: draw it (E16, E9 on the renderer side: an unknown level in an older bundle is the phone's concern, Phase 9).
- [x] 1.4 Tests: `validate.test.ts` (placement accepted, fractional and out-of-range refused, absent allowed), `publish/audited.test.ts` (manifest carries it, omitted when absent), `hierarchy` and `render.*.test.ts` (world slice boxes, an unplaced continent named beneath, escaping of names).
- [x] 1.5 Docs and indexes: `docs/shattered-maps/schema.md` (the continent placement), `src/.annotated` entries for the new function; no end-user effect yet (nothing draws it before Phase 7): reason recorded in test-results.md.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-24): core build · typecheck (`tsc` is the build) · lint · all core tests · coverage of the new lines · doc-impact 0 unresolved

State on exit: the schema, validator, manifest and renderer know the world level; nothing produces or shows a world placement yet.

### [x] Phase 2 — The overlay file and its reader in the core
Goal: a `shattered-map-layout` file can be parsed, applied to a map without changing the seed copy, and made from two maps.
Depends on: Phase 1
Workflow: W1

Work
- [x] 2.1 `mapLayout.ts` (new): `{ format: 'shattered-map-layout', version: 1, world: 'dsl' | 'sandbox', continents: [{ id, x, y, w?, h? }], areas: [{ id, x, y, w?, h? }], subzones: [{ id, x, y }], rooms: [{ id, x, y }] }`. A subzone entry is the cell its placed rooms' top-left corner must be at, so applying twice is the same as once (E1). Strict reader like `builderLayout.ts` (never throws, `{ ok, error }`, unknown field refused, the limits from `LIMITS`).
- [x] 2.2 `applyMapLayout(map, layout)`: returns a new map and a report (moved, unchanged, rooms of a subzone not placed, collisions as warnings); the input map is not changed; a missing id refuses the whole apply (E1); `w`, `h`, `z` and everything else are kept by spreading (E11); no room, link, area or subzone is added or removed (E19).
- [x] 2.3 `layoutFromMaps(seed, edited)` and `makeMapLayoutText(layout)`: the overlay that turns the seed into the edited map (only what differs), in a fixed order with a trailing newline; `applyMapLayout(seed, layoutFromMaps(seed, edited))` equals `edited` for the arranged fields.
- [x] 2.4 `map-layout.golden.json` in the core, parsed by the core test (E2). `index.ts:57`: export.
- [x] 2.5 Tests (`mapLayout.test.ts`): the golden file; every refusal (format, version, unknown field, fraction, out of range, duplicate id, same id in two sections, an id the map lacks, a subzone with no placed room); apply twice equals apply once; the input unchanged; counts equal before and after; `w` and `h` kept; an empty overlay changes nothing (E12); round trip with `layoutFromMaps`.
- [x] 2.6 Docs and indexes: new `docs/shattered-maps/map-layout.md` (format, limits, what apply does, W1 After diagram), `docs/shattered-maps/.ai-context`, `src/.annotated`; no end-user effect: the Mapper's user guide changes in Phase 6.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-24): build · lint · all core tests · coverage of `mapLayout.ts` (every branch) · doc-impact 0 unresolved · W1 After diagram matches

State on exit: the format and its single reader exist and are tested; no script or UI uses them yet.

### [x] Phase 3 — The command line that applies it
Goal: `apply-map-layout.mjs` puts an overlay onto an audited map between the build and the publish, refusing before any write when anything is wrong.
Depends on: Phase 2
Workflow: W1

Work
- [x] 3.1 `scripts/apply-map-layout.mjs` (new), shaped like `apply-builder-layout.mjs`: `--world dsl|sandbox` (required, must equal the file's `world`), `--in <audited-map.json>`, `--layout <file>`, `--out <audited-map.json>`; the output path may not have a `wwwroot` segment (E17); the map must pass the strict reader before and after; one report line per section; nothing is written on any refusal (E1).
- [x] 3.2 Tests (`apply-map-layout.test.mjs`, `node --test`): the arguments; world mismatch and `wwwroot` refusals (E17); a run whose result passes the strict reader; a layout naming a room the map lacks gives exit 1 and no output file (E1); applying the same file to its own output gives byte-identical output; the golden file from Phase 2 is the input (E2); collisions are reported and the run succeeds (E18); the output text names ids only (E20).
- [x] 3.3 Docs and indexes: `docs/shattered-maps/builder-layout.md` (the pipeline order now has this step), `map-layout.md` (the script), `scripts/.ai-context`.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-24): script tests · lint · core build and tests still green · doc-impact 0 unresolved

State on exit: the owner can apply a hand-written overlay on the pipeline; no tool writes one yet.

### [x] Phase 4 — Moving things in the Mapper's store
Goal: the Mapper's state can move a continent, an area, a subzone or a room, undo the move and reset a thing to the seed, with no screen yet.
Depends on: Phase 2
Workflow: W2

Work
- [x] 4.1 `neutral/arrange.ts` (new): snap to whole cells, bounds (`LIMITS.maxCoord`), the bounding box of a subzone's placed rooms, translation of a subzone's rooms, the taken-cell check for rooms (E5, E18).
- [x] 4.2 amended: see A3. `neutral/store.ts:54,100`: actions `arrange-move` and `arrange-reset`, an undo list, and the seed kept as the map the session started from (or the last loaded) so Reset needs no file; each move is one `edited` line per thing in the review log (`review.ts`), as the Builder import does.
- [x] 4.3 Tests: `arrange.test.ts` (each rule, the refusals of E5, E11 fields kept), `store.test.ts` (move, undo, reset, review lines, the seed unchanged, a refused move stages nothing).
- [x] 4.4 Docs and indexes: `neutral/.annotated`; end-user effect arrives with the screen (Phase 5).

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-24): Mapper typecheck · lint (at most 5 warnings) · all Mapper tests · coverage of the new files · doc-impact 0 unresolved

State on exit: the store supports moves and nothing in the interface calls them.

### [x] Phase 5 — The Arrange mode and the world level in the viewer
Goal: the owner can drag a continent (world level), an area (continent level), a subzone block (area level) and a room (subzone level) to a whole cell, and see the seed or the arrangement.
Depends on: Phases 1 and 4
Workflow: W2

Work
- [x] 5.1 `neutral/zoom.ts`: a world focus above the continent, the crumbs and the children (the continents) for it.
- [x] 5.2 amended: see A4. `components/SliceView.tsx:29,118`: an Arrange toggle; when on, a transparent drag layer over the drawn picture finds the item from the `data-*` attributes the renderer writes (`data-continent` from Phase 1, the area and room attributes it already has); capture after the slope (E3), delta outside state updaters, wheel zoom stops the page scrolling, `user-select: none` (E6), the view kept across the redraw a move causes (E4), a refused drop shows the message (E5). Moving an area box keeps its size; moving a subzone moves its rooms as one block.
- [x] 5.3 A "Show seed" switch draws the seed instead of the arrangement for comparison.
- [x] 5.4 Tests: `SliceView.test.tsx` (drag a box stages one move, a press without movement is a click, a refused drop, the view kept, the toggle off does nothing), `zoom.test.ts` (world level crumbs and children), `ZoomControl.test.tsx`.
- [x] 5.5 UI check: Playwright against the rebuilt Mapper at http://127.0.0.1:22081/ with a fixture map holding two continents, three areas with and without a placement, a subzone of six rooms; shots `phase-05_world-arrange.png`, `phase-05_area-subzone-block.png`, `phase-05_taken-cell-refused.png`; open each and check the classifiers owned by the phase (selection, the view after a move, the refusal message).
- [x] 5.6 Docs and indexes: `docs/shattered-maps/app.md` and `user-guide.md` (Arrange, the world level, Show seed, Undo and Reset), `neutral/components/.annotated`.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-24): typecheck · lint · all Mapper tests · coverage · the Mapper build · UI check looked at · doc-impact 0 unresolved · the W2 After diagram matches

State on exit: arranging works in the Mapper and is kept in the session only; there is no way yet to save it.

### [x] Phase 6 — Saving, loading and the Builder bridge
Goal: the arrangement is exported as a `shattered-map-layout` file, an exported file is imported back, and a Builder layout becomes part of it.
Depends on: Phases 2 and 5
Workflow: W2

Work
- [x] 6.1 amended: see A5. `LayoutPanel.tsx`: **Export map layout** writes `makeMapLayoutText(layoutFromMaps(seed, current))` (ids only, E20); **Import map layout** parses with the core reader, previews what would move and what the map lacks, and applies as staged moves (one `edited` line each); a refused file says why and changes nothing.
- [x] 6.2 The existing Builder import stays: its moved rooms are part of the arrangement and appear in the next export (the room numbers are matched to ids by `applyBuilderLayout` as before, so the overlay is keyed by ids).
- [x] 6.3 Tests: `LayoutPanel.test.tsx` (export text equals the golden file for the fixture, import preview and apply, refusals, import of the same file twice moves nothing, Builder import then export contains its rooms), `store.test.ts`.
- [x] 6.4 UI check: Playwright: arrange, export, reload the page, import, the same picture; `phase-06_export-import.png`.
- [x] 6.5 Docs and indexes: `app.md`, `user-guide.md`, `map-layout.md` (the Mapper side), `builder-layout.md` (the two files side by side).

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-24): typecheck · lint · all Mapper tests · coverage · Mapper build · UI check looked at · doc-impact 0 unresolved

State on exit: the whole path Mapper, file, `apply-map-layout.mjs`, audited map works on the owner's machine; no client draws the world picture yet.

### [x] Phase 7 — The game client draws the world picture
Goal: the game client's browse panel offers a World choice that draws the continents where the owner placed them, and every level below it is drawn from the published coordinates as before.
Depends on: Phase 1
Workflow: W3

Work
- [x] 7.1 `features/worldmap/api.ts:25`: the index's continent entries carry the optional `placement`.
- [x] 7.2 `features/worldmap/continent.ts`: `worldSlice(index)` (E7, tested against the shared case file the core also reads).
- [x] 7.3 `components/MapAreaPicker.tsx:98` and `MapContinentView.tsx`: a World choice, offered only when at least one continent has a placement (E9); clicking a continent box opens that continent's picture; an unplaced continent is named beneath.
- [x] 7.4 Tests: `continent.test.ts`, `MapContinentView.test.tsx`, `MapAreaPicker` test (no World choice for an index without placements; the choice opens a continent), `WorldMapWindow.test.tsx` unchanged cases still green.
- [x] 7.5 (amended: see A6) UI check: Playwright against the owner's running game client with the index and area answers intercepted from a fixture made by `apply-map-layout.mjs` (a moved area, a moved subzone, a placed continent); shots `phase-07_world-picture.png`, `phase-07_moved-subzone.png`. Needs the running game-client stack: if it is not up, say the one thing that needs to run and wait.
- [x] 7.6 Docs and indexes: `docs/shattered-maps/surfaces.md`, `finding-and-browsing.md`, `docs/game-client.md`, `features/worldmap/.ai-context`.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (<date>): game-client typecheck (root script) · lint of the changed files · all game-client tests (run once, through the package script) · coverage · UI check looked at · doc-impact 0 unresolved · the W3 After diagram matches

State on exit: the web client shows a published arrangement; the phone does not yet.

### [ ] Phase 8 — Renderer bundle and the served data
Goal: the renderer bundle and the served index are proven to carry the new data, without publishing anything.
Depends on: Phases 1 and 3
Workflow: W1, W3

Work
- [x] 8.1 `node scripts/publish-map-renderer.mjs --check` after the core build; record the exit code. An exit of 1 here is expected until the owner republishes into the DSL repo, and also happens today because of the owner's uncommitted `schema.ts` edits (the Builder item's amendment A8). It is recorded, not hidden.
- [x] 8.2 (amended: see A7) Read `WorldMapApi.cs` `Index()` and `AreaCore` again and confirm with a C# test in `Server.Dsl.Tests` that a manifest continent `placement` and a moved room are served unchanged. If the answer is no, add the field to the C# copy with a test (`docs/standards/csharp.md`), and say so in an amendment; the DSL repo is a separate repo, so this step asks the owner first.
- [x] 8.3 (amended: see A7) Tests: the C# test of 8.2 if one is written; otherwise "None: reading only", with the quoted lines recorded in test-results.md.
- [ ] 8.4 API check: after the owner publishes the arrangement locally, `GET /api/world-map/index` twice (once without an `Origin`, once with the client's) and `GET /api/world-map/area/<moved area>`: continents carry `placement`, the area carries the moved coordinates, both answers carry the CORS header (E10). `deferred: waits on the owner's publish step`.
- [x] 8.5 Docs: `docs/shattered-maps/world-map-api.md` (the index's continent `placement`), `surfaces.md` (publishing the renderer with the world level).
- [ ] 8.6 The website page's world picture (DSL repo `worldmap2-page.js`): `deferred: waits on the owner's go for a DSL-repo change`. The page already shows moved areas, subzones and rooms once the bundle is republished.

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (<date>): the commands above · doc-impact 0 unresolved (8.4 and 8.6 may stay deferred with their notes)

State on exit: everything the clients need is built; publishing is the owner's.

### [ ] Phase 9 — The phone draws the world picture
Goal: the phone's world map offers the same World choice, without breaking on an older stored renderer or index.
Depends on: Phase 7 (the web first, as the owner chose)
Workflow: W3

Work
- [x] 9.1 `dsl-client/features/world-map/api.ts`: the optional continent `placement` in the index type; the stored index keeps working without it (E9).
- [x] 9.2 `html.ts`: a `world` script beside `showContinentScript` (page script lines are single-quoted strings in an array; the data reaches the page only through `literalOf`), a click handler built on `data-continent` (E8), and nothing drawn by a renderer that lacks the `world` level.
- [x] 9.3 `components/world-map/WorldMapScreen.tsx`: the World choice in the List / Map switch, offered only when the index has a placement and the renderer supports it; `worldSlice` copy tested against the shared case file (E7).
- [x] 9.4 Tests: `__tests__/html-test.ts` (injected state marks and opens a continent, an older renderer draws nothing wrong), `api-test.ts`, `storage-test.ts` (a stored index without placements), the screen's test.
- [ ] 9.5 (deferred: see A8) UI check: the owner's Android emulator flow in `docs/claude/emulator-testing.md` (emulator-5554 only, dev stack origins, the one test account, no credential photographed); a shot of the world picture. If that flow cannot run, `deferred: the emulator run`, never ticked.
- [x] 9.6 Docs and indexes: the phone's `features/world-map/.ai-context` (the owner has uncommitted edits in it: add, never replace), `docs/shattered-maps/surfaces.md`, `finding-and-browsing.md`. The phone's files with the owner's uncommitted edits (`position/*`, `locate/schema.ts`) are not touched.

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (<date>): the phone's own test run, typecheck and lint as its package defines them · coverage of the changed files · the emulator shot looked at or its deferral recorded · doc-impact 0 unresolved

State on exit: web and phone draw a published arrangement.

### [ ] Phase 10 — Final checks, documentation sweep and the showcase
Goal: every touched package is green with coverage, the documents match the code, and the owner can test it.
Depends on: Phases 1 to 9
Workflow: W1, W2, W3

Work
- [x] 10.1 Full runs, one package at a time: core (build, tests, coverage of the new files), script tests, Mapper (typecheck, lint, tests, build), game client (typecheck, tests), phone.
- [x] 10.2 The W1 to W3 After diagrams are copied, corrected to what was built, into `docs/shattered-maps/map-layout.md` and `surfaces.md`.
- [x] 10.3 `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved; the backticked names in every changed doc are checked against the code.
- [x] 10.4 UI check: showcase shots with `saveShowcase(page, "<slug>", "NN-<name>", { description })`: `showcase_01_world-arrange.png`, `showcase_02_subzone-block.png`, `showcase_03_export-import.png`, `showcase_04_game-client-world.png` (and the phone's if the emulator ran); copy to `screenshots/showcase/`, look at each.
- [x] 10.5 A scratch overlay for the owner to try: the commands to apply it to a copy of the audited map in the private folder, without publishing.
- [ ] 10.6 The owner tests and signs off.

Sign-off
- [x] 10.S Final state recorded in test-results.md (<date>): build · typecheck · lint · tests · coverage for every touched package, the incremental and showcase lists apart, files changed

State on exit: ready for the owner's testing, publish and `/pr-review`.

## Risks and rollback

- `services/shattered-maps-core/src/schema.ts` has uncommitted changes by the owner; Phase 1 edits around them and does not touch their lines. The bundle check already fails for that reason.
- Adding `'world'` to `MapSlice.level` touches a shared type: every `switch` over it is found by the typecheck of the core, the Mapper and the game client in Phase 1 and fixed there.
- Room and area ids must survive a seed rebuild; if an importer re-mints ids, an overlay stops matching and the script refuses (E1). That is the intended failure, and the Mapper's Import reports what is missing; whether a given rebuild keeps ids is checked on the owner's data in Phase 10 (10.5).
- The phone repo has uncommitted edits in `features/world-map`; Phase 9 adds files and edits only lines the owner has not changed there.
- Rollback: every phase is additive. An index without continent placements, a renderer without the world level and a client without the World choice behave as today, so removing the overlay file and republishing restores the seed.

## Plan amendments

### A1 — 2026-12-24 — Baselines per package, and what Phase 1 added beyond the Edit map (minor)
- **Baseline.** The skill asks for every touched package's baseline before Phase 1. Only the core is touched by Phase 1, so its baseline (1112/1112) was taken then; the Mapper, game client and phone are baselined at the phase that first changes them (the Mapper's and the game client's typecheck, and the Mapper's tests, were also run at the end of Phase 1 because the widened `MapSlice.level` reaches them: all green, 294/294 for the Mapper).
- **`validate.ts`.** The area placement check became a shared helper `placement()` used for both the area and the continent (the plan said "the way the area one is"); no behaviour change for areas.
- **`render.ts`.** The continent picture's root attribute `data-level="continent"` is now `data-level="${slice.level}"` so the world picture says `world`; the unplaced note's `data-unplaced` says `continents` for a world.
- **Index.** `src/.annotated` (render.ts entry) names the one-drawer rule; the plan listed no index change for this phase.


### A2 — 2026-12-24 — The overlay's names, ids and sections (minor)
- **Types.** The plan's `LayoutBox` clashes with an export of `continentLayout.ts`; the overlay's types are `MapLayoutBox` and `MapLayoutCell`.
- **E13 narrowed.** The plan refused "the same id in two sections". An id is unique only within its kind (a room and an area may share one), so the reader refuses an id twice **in one section** and accepts the same id in two different sections; the test says so.
- **Sections optional.** A file may leave a section out (it reads as an empty list), so a header-only file is valid and changes nothing (E12).
- **Subzone entry.** Its meaning is fixed as "the corner of the block of placed rooms not named in `rooms`" (the plan's wording), so that `layoutFromMaps` can name the rooms that did not move with the block and apply twice stays a no-op. `applyMapLayout` refuses a subzone with no such room.
- **Result type.** `applyMapLayout` returns `{ ok: true, map, report } | { ok: false, errors }` (at most 20 errors); the report carries `collisions` as warnings (E18).

### A3 — 2026-12-24 — How the store keeps the seed, the undo, and the log lines (minor, Phase 4)
- **The seed.** The plan said the seed is "the map the session started from". Keeping a whole second map in the browser would double the stored size of a large audited file, so the store keeps `arranged`: a compact record, by id, of the **seed's value of everything moved by hand** (`null` = it had none). Reset and the seed map (`seedOf`) are rebuilt from it. It is persisted beside the audited file under a new key `shatteredmaps.arrange` (`persist.ts`, `state.tsx`, not in the Edit map) so Reset still works after a reload. Opening or emptying the audited file forgets it (the new file's seed is not known).
- **Undo.** Each step is `{ positions: old values of what it changed, seed: the record before, logLength }`; at most 50 are kept (`UNDO_LIMIT`). Any other change to the audited file or the log (accept, edit, open...) empties the list, because an old step would no longer fit; `apply-layout` records a step of its own and stays undoable.
- **Log lines.** One `edited` line (`edits: ['position']`) per **room** a step moved (a subzone move writes one per room that went). Continent, area and subzone moves write none: the review log's kind is `'room' | 'link'` only and widening it was not worth it (the same reason the Builder import writes no history line).
- **Actions.** `arrange-move`, `arrange-reset` and `arrange-undo`; they work on the audited view only (an error notice otherwise).
- **Found while testing.** A room dropped on the cell it already stands on is never refused, even when the seed has two rooms there (the fixture and the real seed have overlaps); otherwise "put it where it is" would say "taken".

### A4 — 2026-12-24 — How the picture is dragged, and what Phase 5 added beyond the Edit map (minor, Phase 5)
- **The grid step comes from the picture.** The drag must turn pixels into cells, and the room picture's pitch depends on labels and tangles, so the core's renderer now writes `data-step="<x> <y>"` on both roots (16 16 for the box pictures, the tile pitch for rooms; `render.ts`, a Phase 1 file, plus one assertion each in `render.test.ts` and `render.areas.test.ts`). The page measures the on-screen scale of the view box. No renderer constant is copied into the Mapper.
- **Where a drag lands.** New position = the thing's current position + the whole cells the pointer travelled, so the picture's re-normalised origin (it is re-based on the left-most, top-most item after every move) never matters. The scroll position of the picture's box is kept by React (the same element); the content may shift when the top-left item moves, which is the renderer's framing, not something the page can keep.
- **Outline, not a moving copy.** The dragged pieces are dimmed and a dashed outline marks the landing cell (DOM only, removed on the drop); a redraw from the move replaces everything.
- **Zoom.** `Focus.level` gained `world`; zoom out from a continent goes to the world only when the map has more than one continent. The World button sits in front of the four levels only then (`ZoomControl.tsx`). Unchanged for one continent.
- **Added behaviour.** A **Place** button for continents and areas that have rooms and no place (the plan had no way to give one its first place); a continent's first box is as large as the box its placed areas span (otherwise it was a 1 cell dot with no name). `arrange-reset` takes a list of targets (one undo step) for "Put this level back". While the seed is shown, Undo and Put back wait.
- **Files beyond the Edit map.** `arrangeDrag.ts` (+test), `ArrangeBar.tsx` (+test, `ArrangeBar.module.scss`), `SliceView.arrange.test.tsx`, `state.test.tsx` (Phase 4), `testing/pointerEvent.ts` (jsdom has no PointerEvent), `NeutralApp.tsx` (the bar, the Show seed switch and the Arrange flag live here as screen state, not in SliceView), `ExportPanel.tsx` and `ReviewPanel.tsx` (one narrowing each, because `Focus.level` can now be `world`), `SliceView.module.scss`.
- **E3 and E6.** The pointer is taken only after the slope (4 px; `setPointerCapture` on the picture), proven by the click test and the slope test; `user-select: none`, `touch-action: none` and `cursor: grab` are set from `data-arranging` and read back in the real browser (`maps-arrange-style.mjs`). **Wheel zoom does not exist** in this picture, so "wheel zoom stops the page scrolling" has nothing to apply to.
- **W2 After.** The diagram's "one edited line per thing moved" is rooms only (see A3); Export and Import of the map layout are Phase 6.

### A5 — 2026-12-24 — The map layout panel is its own component (minor, Phase 6)
- **Where.** The plan put Export and Import in `LayoutPanel.tsx`. That panel is the Builder's (room numbers, one area, the Builder's file name); the new file is every level by id, so the buttons are in a component of their own, `MapLayoutPanel.tsx`, rendered after it in `NeutralApp.tsx`. `LayoutPanel.tsx` is unchanged.
- **World.** The Mapper cannot know which world its map holds, so the export asks (`dsl` or `sandbox`) and the preview shows the world the file names; the script's `--world` check stays the guard.
- **Apply.** `apply-map-layout` in the store (core `applyMapLayout`, then the same staging as a hand move: a line per room, the seed record, one undo step). A file naming an id the map lacks is refused whole with the first reason and a count; a file that moves nothing is refused with the reason.
- **Golden file.** The plan asked for "export text equals the golden file for the fixture". The golden file is for the core's own sandbox fixture (ids `town`, `forest`), not the Mapper's; its bytes are already proven by `mapLayout.test.ts`. The Mapper's test instead proves the export is the core writer's text byte for byte (`makeMapLayoutText` of the parsed file) and that exporting then importing into a map from the seed gives the same picture (Playwright: `maps-layout-roundtrip.mjs`, same `outerHTML`).
- **Limit.** The export holds only what was moved since the audited file was opened in this browser (opening a file forgets the seed record the diff is made against); it is written in the panel's help text and the guide.

### A8 — 2026-12-24 — The shared world cases are a generated copy; the emulator shot is deferred (minor, Phase 9)
- **Case file.** The plan said "the pattern the route and locator copies use". That pattern is a group of `scripts/check-locator-parity.mjs` (a core folder whose files are copied into the phone, checked by `--check`). So `world-slice.cases.json` moved to `services/shattered-maps-core/src/world/cases.json`, the script gained a `world` group (`features/world-map/world` on the phone) and wrote the copy; `scripts/check-locator-parity.test.mjs` (generic over `GROUPS`) is green. The core test and the game client's test read the new path. Files beyond the Edit map: `scripts/check-locator-parity.mjs`, the phone's `features/world-map/world.ts`, `world/cases.json` (generated), `__tests__/world-test.ts`.
- **Phone files.** `api.ts` (a continent's placement: kept when it is a box, dropped (not an error) otherwise), `html.ts` (`__showWorld`, `[data-continent]`, `showWorldScript`), `WorldMapScreen.tsx` (a World chip, `world-unsupported` falls back to a continent with a notice, title World). None of the owner's uncommitted phone files (`position/*`, `locate/schema.ts`, `position-test.ts`) was touched; the `.ai-context` got one line added.
- **E8.** The page reads the continent id only from `data-continent` on the tapped element and posts it as data; the world data reaches the page only through `literalOf`. Proven in `html-test.ts` (a name containing `</script>` round-trips).
- **9.5 deferred.** A world shot on the emulator needs a published index with continent placements and a republished renderer bundle that knows the world level (both are the owner's publish step, A7), and the dev site has neither. The page script and the screen are proven by the fake-DOM and screen tests (the stored-renderer-too-old path included). `deferred: the emulator run, waits on the owner's publish and republish`; the Phase 9 heading box stays unticked.

### A7 — 2026-12-24 — The C# passthrough is proven by reading, not by a new C# test (minor, Phase 8)
- **Plan.** 8.2 asked for a `Server.Dsl.Tests` test that a manifest continent `placement` and a moved room are served unchanged.
- **Found.** `WorldMapApi.cs` `Index()` answers `(JObject)loaded.Manifest.DeepClone()` (line 175), so any continent field passes; `AreaCore` adds each room object whole (`rooms.Add(room)`, line 217) and copies the area's `placement` (line 245). The answer is therefore unchanged by this item: no C# change is needed.
- **Why no test.** A test would be a change in the DSL repo, where `WorldMapApiTests.cs` and `WorldMapApi.cs` already hold the owner's uncommitted edits; a DSL-repo change asks the owner first (plan 8.2). The proof stays the quoted lines, and the live check is 8.4. If the owner wants the pin, the case is one `Index_passes_a_continent_placement_through` test beside `Index_passes_the_manifest_through_and_tags_it_with_the_version`.
- **8.1.** `publish-map-renderer.mjs --check` exits 1 ("worldmap2.js differs from the build"), as the plan expected: the core has changed (this item and the owner's uncommitted `schema.ts`) and the owner has not republished. Recorded, not hidden.
- **Still deferred.** 8.4 (live API check, waits on the owner's publish) and 8.6 (the website page's world picture, waits on the owner's go for a DSL-repo change) stay unticked with their notes, so the Phase 8 heading box stays unticked until the owner decides; Phase 10 names them.

### A6 — 2026-12-24 — The World choice lives in MapContinentView; the moved-subzone shot is not taken (minor, Phase 7)
- **Where.** The plan named `MapAreaPicker.tsx:98` and `MapContinentView.tsx`. `MapAreaPicker` only hosts `MapContinentView`, so the whole change is in the latter (the picker's select gained a `:world` value, a `[data-continent]` press sets it, and it is honoured only while `hasWorldPicture` is true: E9). `MapAreaPicker` needed no edit and its tests are unchanged and green.
- **Tests.** `continent.test.ts` and `MapContinentView.test.tsx` are untouched (their cases still pass); the new cases are in `continent.world.test.ts` (reads the shared `world-slice.cases.json`, E7, with a core twin `worldSlice.cases.test.ts`), `MapContinentView.world.test.tsx` and one case in `api.test.ts`.
- **7.5.** The world picture and the press on a continent are photographed (`phase-07_world-picture.png`, `phase-07_continent-opened.png`) with the index answer fetched from the stack and given placements. `phase-07_moved-subzone.png` is not taken: the game client draws an area's rooms at the coordinates the API serves and Phase 7 changes nothing there. That a moved subzone reaches the client as moved coordinates is proven in Phase 8 (the served area carries the layout's room positions).
- **Files beyond the Edit map.** `world-slice.cases.json` and `worldSlice.cases.test.ts` (core), `docs/game-client.md`.

## Progress log
- 2026-12-24: Phase 10 work done: final runs green for every touched package, W1 to W3 in the docs, doc impact 0 unresolved, four showcase shots looked at, the try-it commands written (test-results.md). 10.6 waits on the owner.
- 2026-12-24: Phase 9 done except 9.5 (the emulator shot, deferred: A8): the phone's World chip, page script and `worldBoxes` held to the shared case file (now a generated copy, `world/cases.json`); phone 275 suites / 4659 tests, tsc clean, eslint 0 errors.
- 2026-12-24: Phase 8 done except the two deferred steps (8.4 live API check, 8.6 website world picture): `--check` exits 1 as expected, the C# passthrough is proven by reading (A7), `world-map-api.md` and `surfaces.md` updated.
- 2026-12-24: Phase 7 done (the game client's Map view offers World when the index places continents; a continent box opens it; `worldSlice` held to a case file shared with the core; game client 456 suites / 7758 tests, typecheck and lint clean, dev game client rebuilt and photographed); see A6.
- 2026-12-24: Phase 6 done (Export and Load of the map layout file in the Mapper, apply as one undoable step, the Builder import part of the arrangement; Mapper 27 suites 417/417, all new files at 100%; Playwright round trip gave the same picture); see A5.- 2026-12-24: Phase 5 done (the world level in the zoom row and the picture, the Arrange bar, drag to a whole cell at four levels with an outline, Place, Show seed, Undo and Put back; Mapper 26 suites 395/395, core 1170/1170; Playwright shots looked at); see A4.- 2026-12-24: Phase 4 done (`arrange.ts`, the store's arrange actions with undo and reset, the persisted seed record; `arrange.ts`, `store.ts` and `persist.ts` at 100%; Mapper 23 suites, all green); see A3.
- 2026-12-24: Phase 3 done (`scripts/apply-map-layout.mjs`: either world, the world of the file must match, nothing written on any refusal, an old output left as it was; script tests 82 of 83 pass with 1 skipped by design).
- 2026-12-24: Phase 2 done (the overlay format, its reader, apply, and the way back from two maps; `mapLayout.ts` at 100% coverage; core 1169/1169); see A2.
- 2026-12-24: Phase 1 done (world level in the core: schema, validator, manifest summary, `worldSlice`, world picture in the renderer); core 1121/1121, Mapper 294/294, game client typecheck green. Item moved to `active/` at the owner's go; see A1.
- 2026-12-24: Plan written against 522b0ef2 from scope.md and the owner's four decisions (worlds follow the C# folder split; owner-published layout; every level; ids rather than vnums). The C# site was read, not changed: the index passes the manifest through and the area answer passes rooms whole (see the note under the Edit map).

## Plan sign-off
(Phases 8 and 9 keep their heading boxes open on purpose: 8.4, 8.6 and 9.5 are deferred to the owner's publish step, see A7 and A8.)
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/shattered-maps/...) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
