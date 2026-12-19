# Tech plan: The map legend shows only the keys that apply to what is on screen

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive `release/dev` @ c31f2df6; DSL (C# site) `main` @ d0b4356e3 · Date: 2026-12-18
Standards: `docs/standards/typescript.md` (naming and layout, types, errors, testing), `docs/standards/javascript.md` ("DSL website page scripts (`wwwroot/js/maps`)", and "ShatteredArchive `scripts/`"), `docs/standards/csharp.md` (testing: one line in an existing xunit test), `docs/standards/css.md` (not needed: no stylesheet change)  ·  Data classification: public
Edge-case catalog: `world-map-identity.md`, `pointer-interaction.md`, `web-to-app-port.md`, `react-component-tests.md`, `theming-dark-mode.md`, `public-page-content.md`, `shared-workspace-packages.md`, `test-environments.md` (all read, rows or reasons below), `map-legend.md` (new)  ·  Classifiers added (user-approved 2026-12-18): LEGEND-01, LEGEND-02 (file `docs/standards/edge-cases/map-legend.md` and its index row are already written)

## Goal

On the C# world-map page, in the game window's map and in the Mapper, the legend lists only the keys for marks that are in the picture now (the drawn floor or continent), and it changes when the picture changes (floor, area, continent, fog of war, a route or the player's dot appearing). Every legend reads one list that the shared renderer writes on the picture, so a key can never be out of step with a mark. The owner decided on 2026-12-18: "on the screen" means the drawn floor or continent, not the scrolled viewport; all three legends change; the renderer holds the knowledge; when no key applies the legend stays and shows nothing (no new wording).

## Out of scope

- Following pan and zoom inside one floor (decision 1 chose the drawn floor).
- New keys for marks that have none today (striped "maybe" rooms, faint uncertain rooms, ghost floors, the search-match ring).
- Changing how any mark is drawn, or the terrain key (already per floor on the C# page and the phone).
- The phone app (`shatteredarchive-mobile`): it has no marks legend and fetches the site's bundle live (`dsl-client/features/world-map/api.ts:272`); it gets the new attribute, ignores it, and is not edited.
- Committing or deploying anything to production: the DSL repo's regenerated bundle is left in its working tree for the owner.

## Workflows (before and after)

### W1 — The C# page legend while the player explores        changed by: Phases 1, 2, 3
Before  (entry: `worldmap2-page.js:263` `show`, called from `renderArea` `:386` and `renderContinent` `:370`)
```mermaid
flowchart TD
  A["Player opens a continent or area, or changes floor<br/>worldmap2-page.js:370-412"] --> B["renderSvg draws the picture"]
  B --> C["show(svg) writes it and zooms<br/>worldmap2-page.js:263-270"]
  C --> D["showTerrainKey reads data-sectors<br/>worldmap2-page.js:273"]
  C --> E["Legend: 16 fixed rows, always listed<br/>WorldMapV2.cshtml:84-103"]
```
After  (NEW and CHANGED steps marked)
```mermaid
flowchart TD
  A["Player opens a continent or area, or changes floor<br/>worldmap2-page.js:370-412"] --> B["renderSvg draws the picture and names its marks in data-marks (NEW)"]
  B --> C["show(svg) writes it and zooms (CHANGED: calls the legend)"]
  C --> D["showTerrainKey reads data-sectors (unchanged)"]
  C --> F["Wm2Legend.update reads data-marks with parseMarks (NEW)"]
  F --> G["Each row with data-mark is hidden unless one of its ids is present (NEW)"]
  F --> H["No parseMarks in an older bundle: every row stays shown (NEW, fail open)"]
```

### W2 — The game window's legend and the marks a viewer adds        changed by: Phases 1, 5
Before  (entry: `WorldMapWindow.tsx:1146` mounts `MapLegend`, a constant list at `MapLegend.tsx:20-78`)
```mermaid
flowchart TD
  A["html memo draws the picture<br/>WorldMapWindow.tsx:345-374"] --> B["Effects add the you dot, route line, rings<br/>WorldMapWindow.tsx:465-592"]
  C["Legend button toggles panelOpen<br/>WorldMapWindow.tsx:1130-1146"] --> D["MapLegend lists every row and every terrain<br/>MapLegend.tsx:80-121"]
```
After
```mermaid
flowchart TD
  A["html memo draws the picture with data-marks (CHANGED)"] --> M["marks and sectors read from the picture (NEW)"]
  A --> B["Effects add the you dot, route line, rings (unchanged)"]
  B --> O["After the effects, overlays are read from the picture: route line, goal ring, dimming, you dot, selected ring (NEW)"]
  M --> D["MapLegend lists only rows whose ids are present and only drawn terrains (CHANGED)"]
  O --> D
  C["Legend button toggles panelOpen (unchanged)"] --> D
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): a new pure helper gets its own module under the package's `src/` (`marks.ts`, camelCase), co-located tests; no new `any`; a read that cannot parse fails safe to an empty set and never throws into the UI; tests assert observable output and cover every added branch.
- **JavaScript, DSL page scripts** (`docs/standards/javascript.md`, "DSL website page scripts"): old-style browser JavaScript (IIFE, `'use strict'`, `var`, no modules); the new feature goes in its own file `worldmap2-legend.js` beside `worldmap2-page.js`; `worldmap2.js` is generated and never hand-edited; both a `node:test` file and a Playwright check with screenshots.
- **JavaScript, `ShatteredArchive/scripts/`**: the publish script keeps its shape and its sibling `*.test.mjs`.
- **C#** (`docs/standards/csharp.md`): the xunit tests in `Server.Dsl.Tests` are edited (two assertions); no production C# changes.

## Mark ids (the one list; Phase 1 writes it)

| Id | Drawn by the renderer when | C# row (`WorldMapV2.cshtml`) | Game window row (`MapLegend.tsx`) | Mapper row (`SliceView.tsx`) |
|---|---|---|---|---|
| `walked` | a line is drawn for a confirmed link (a clean join, or a stub to another floor) | `:88` | Lines: Walked both ways | solid line |
| `candidate` | a line is drawn for a candidate link | `:89` | Lines: On the map, not confirmed | dashed |
| `conflict` | a line is drawn for a conflict link | `:90` | Lines: Seen to lead two places | red, dotted |
| `gap` | a `?` chip (an exit nobody has followed) | `:91` | Exits: Nobody has followed it | `?` row |
| `offpage` | a `→` chip (an exit that leaves the area) | `:92` | Exits: Leaves the area | `→` row |
| `beyond` | the layer of faded rooms past the edge | `:93` | none | none |
| `door` | an unlocked door glyph | `:94` | Exits: Door | none |
| `locked` | a locked door glyph | `:95` | Exits: Locked door | none |
| `stairs` | an up or down mark on a tile | `:96` | Exits: Stairs up and down | none |
| `twist` | a round chip (an exit that does not lead straight on) | `:97` and the click-a-room how-to `:99` | Exits: Does not lead straight on | round chip |
| `teleport` | a square chip (an exit that lands far away) | `:98` and `:99` | Exits: Lands far away | square chip |
| `oneway` | an arrowhead on a one-way join | `:100` | none | none |
| `pill` | an IN, OUT, END or 1-WAY label | `:102` | none | IN/OUT/END/1-WAY row |
| `maze` | a tile with `data-kind` (a maze, loop, teleport or tangled room) | `:103` | none | amber or purple tile |
| `arealink` | an arrow between two area boxes on a continent | `:101` | none | none (the Mapper shows no legend on a continent) |

Row `:99` (how a maze room's exits are traced) lists with `twist` or `teleport`. The game window's other rows come from the viewer, not the renderer: **Route** (the line: `[data-route-line]`; the goal ring: `[data-destination]`; the dimmed rooms: `data-route-active` on the root) and **You** (the dot: `[data-you-are-here]`; the selected room's ring: `[data-selected]`), set by the effects at `WorldMapWindow.tsx:465-592` and `:500-507`. Terrain rows come from the root's `data-sectors` (already on every area picture).

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/marks.ts` (new) | - | - | `MARK_IDS`, `MarkId`, `formatMarks`, `parseMarks`, `marksOfSvg`, `sectorsOfSvg` | 1 |
| `services/shattered-maps-core/src/marks.test.ts` (new) | - | - | unit tests of the five functions | 1 |
| `services/shattered-maps-core/src/render.marks.test.ts` (new) | - | - | every id drawn, absent, continent, message picture | 1 |
| `services/shattered-maps-core/src/render.ts` | 8-22 | `Link look (an attribute data-state ...)` header comment | add a "Marks" paragraph naming `data-marks` | 1 |
| `services/shattered-maps-core/src/render.ts` | 26-27 | `import { canonicalSector ... } from './terrainPalette.js'` | import `formatMarks` and `type MarkId` from `./marks.js` | 1 |
| `services/shattered-maps-core/src/render.ts` | 477 | `const boxes: string[] = areaConnectors(` | keep the connector list, note whether it holds any | 1 |
| `services/shattered-maps-core/src/render.ts` | 517 | `data-level="continent"` in `continentSvg` | write `data-marks` (`arealink` when connectors exist, else empty) | 1 |
| `services/shattered-maps-core/src/render.ts` | 642-648 | `const tangledRooms = new Set<string>()` | add `const marksSeen = new Set<MarkId>()` | 1 |
| `services/shattered-maps-core/src/render.ts` | 652-654 | `const door = (link: Link, x: number, y: number)` | add `door` or `locked` to `marksSeen` | 1 |
| `services/shattered-maps-core/src/render.ts` | 671, 709 | `lines.push(` in `mark` | add `walked`, `candidate` or `conflict` by `link.state` | 1 |
| `services/shattered-maps-core/src/render.ts` | 685 | `data-oneway-from=` | add `oneway` | 1 |
| `services/shattered-maps-core/src/render.ts` | 693-699 | `tangles += 1;` | add `twist` or `teleport` by `verdict` | 1 |
| `services/shattered-maps-core/src/render.ts` | 706, 724 | `const glyph = link.to === null ? '?' ...` | add `gap` for `?`, `offpage` for `→` | 1 |
| `services/shattered-maps-core/src/render.ts` | 738-751 | `const special = room.kind !== undefined ...` (the tile is pushed at 751) | add `maze` when `special` is set | 1 |
| `services/shattered-maps-core/src/render.ts` | 765 | `data-stairs=` | add `stairs` | 1 |
| `services/shattered-maps-core/src/render.ts` | 788 | `data-pill=` | add `pill` | 1 |
| `services/shattered-maps-core/src/render.ts` | 914 | `beyondLayer.push(` | add `beyond` | 1 |
| `services/shattered-maps-core/src/render.ts` | 956-958 | `const sectorsAttr = ...` and the closing `return` of `renderSvg` | build `data-marks` with `formatMarks(marksSeen)` and put it on the root after `data-tangles` | 1 |
| `services/shattered-maps-core/src/index.ts` | 14-16 | `export * from './render.js';` | `export * from './marks.js';` | 1 |
| `services/shattered-maps-core/src/.ai-context`, `.annotated` | - | folder indexes | the marks module and the invariant (one list, written by the renderer) | 1 |
| `scripts/publish-map-renderer.mjs` | 28-37 | `export const MODULES = [...]`, `export const PUBLIC_NAMES = [...]` | add `'marks.js'` before `'render.js'`; add `'parseMarks'` | 2 |
| `scripts/publish-map-renderer.test.mjs` | 67-110 and 118+ | `describe('bundle'`, `fake()` and `describe('the real build'` | the fake build gains a `marks.js`; the real build asserts `ShatteredMapsCore.parseMarks` and a drawn picture's `data-marks` | 2 |
| `C:/Projects/DSL/Server/Server.Web.Public/wwwroot/js/maps/worldmap2.js`, `.sha256` | whole file | generated | regenerated by the script, never by hand | 2 |
| `C:/Projects/DSL/Server/Server.Dsl.Tests/RendererBundleTests.cs` | 38 | `global.ShatteredMapsCore = Object.freeze({ renderSvg, sliceMap, ... TERRAIN });` | add `, parseMarks` to the expected line | 2 |
| `C:/Projects/DSL/Server/Server.Web.Public/wwwroot/js/maps/worldmap2-legend.js` (new) | - | - | `window.Wm2Legend`: `visible(marks, ids)` and `update(root, svg, core)` | 3 |
| `C:/Projects/DSL/Server/Server.Web.Public/Views/Maps/WorldMapV2.cshtml` | 88-103 | the 16 `<li>` rows | add `data-mark="<ids>"` to each row; wording untouched | 3 |
| `C:/Projects/DSL/Server/Server.Web.Public/Views/Maps/WorldMapV2.cshtml` | 110-114 | `<script src="~/js/maps/worldmap2-picker.js"` ... `worldmap2-page.js` | add the `worldmap2-legend.js` tag (with `asp-append-version`) before the page script | 3 |
| `C:/Projects/DSL/Server/Server.Web.Public/wwwroot/js/maps/worldmap2-page.js` | 14-20 | `var searchPart = window.Wm2Search;` and the `if (!root || ...) return;` guard | read `window.Wm2Legend` and require it | 3 |
| `C:/Projects/DSL/Server/Server.Web.Public/wwwroot/js/maps/worldmap2-page.js` | 263-270 | `function show(svgText)` | call `legendPart.update(root, svg, core)` after `showTerrainKey(svg)` | 3 |
| `C:/Projects/DSL/Server/scripts/worldmap2-page-parts.test.mjs` | 8-14 | the `require` block at the top | load `worldmap2-legend.js` and add a `describe` for it, on the fake DOM | 3 |
| `C:/Projects/DSL/Server/Server.Dsl.Tests/RendererBundleTests.cs` | 72 and 80+ | `foreach (var part in new[] { "picker", "search", "popup", "tutorial" })` | add `"legend"` here and in the "parts write html only from the escaping converter" test | 3 |
| `C:/Projects/DSL/Server/Server.Web.Public/wwwroot/js/maps/.annotated`, `Views/Maps/.annotated`, `.ai-context` | - | folder indexes | the legend script and the `data-mark` contract | 3 |
| `apps/shattered-maps-client/src/neutral/components/SliceView.tsx` | 119-131 | `<ul className={styles.legend} aria-label="How to read the map">` | read `marksOfSvg(svg)` once and show each mark row only when its id is present; the terrain row keeps `data-sectors` | 4 |
| `apps/shattered-maps-client/src/neutral/components/SliceView.test.tsx` | 52-62, 64-80 | `explains how to read the lines`, `explains the chips, the labels and the hexagon only when the picture has them` | update the expected rows; add a picture with a single gap | 4 |
| `apps/shattered-maps-client/src/neutral/components/.annotated` | - | folder index | the legend now reads `data-marks` | 4 |
| `apps/game-client/src/components/MapLegend.tsx` | 1-123 | `const KEYS`, `const MapLegend`, the terrain section | rows carry ids or an overlay name; props `marks`, `sectors`, `overlays`; empty groups are not rendered | 5 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 345-374 | `const html = React.useMemo(` | derive `marks` and `sectors` from `html.__html` with `marksOfSvg` and `sectorsOfSvg` | 5 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | after 592 | the route effect's closing `}, [html, ahead, ringed, unsure]);` | a layout effect that reads the overlays from the stage and sets state only when the set changed | 5 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 1146 | `{panelOpen === 'legend' && <MapLegend onClose=... />}` | pass `marks`, `sectors`, `overlays` | 5 |
| `apps/game-client/src/components/MapPanels.test.tsx` | 118-130 | `describe('MapLegend'` | tests per group, per terrain, empty panel | 5 |
| `apps/game-client/src/components/WorldMapWindow.test.tsx` | 1644-1700, 1788 | `describe('WorldMapWindow: legend, areas, selection and the tip'` | legend follows a floor change, a route, the dot | 5 |
| `apps/game-client/src/components/.annotated`, `.ai-context` | - | folder indexes | MapLegend now takes the picture's marks | 5 |
| `docs/shattered-maps/legend.md` (new) | - | - | developer doc: the marks list, who writes it, who reads it, the After diagrams of W1 and W2 | 6 |
| `docs/shattered-maps/user-guide.md` | 134, 143, 194 | `Terrain.` bullet, `The legend explains the lines`, `Legend.` bullet | say the legend lists only what is on the map shown | 6 |
| `docs/shattered-maps/surfaces.md` | 48 and the file table below it | `Views/Maps/WorldMapV2.cshtml` row | add the `worldmap2-legend.js` row | 6 |
| `docs/shattered-maps/terrain.md`, `app.md`, `continent-layout.md` | 47, 120, 54 | `The key above the legend`, `Under it: the legend`, `The Mapper's legend and the C# page's` | read, update or record "checked, still accurate" | 6 |
| `docs/shattered-maps/.ai-context` | - | folder index | the new doc | 6 |
| `apps/game-client/src/components/MapHelp.tsx` | 73 | `The <strong>legend</strong> button ... says what the lines, marks, doors and colours mean.` | read; still accurate unless the owner wants the sentence changed (no new wording without a yes) | 6 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | LEGEND-01 | a mark is drawn that has no id, or a row names a missing id | `render.marks.test.ts` draws one picture holding all 15 marks and asserts `MARK_IDS` equals the ids in its `data-marks`; each legend test asserts every row id is in `MARK_IDS` | Phase 1 (renderer), 3 (C# rows: node test reads the real `WorldMapV2.cshtml`), 4, 5 |
| E2 | LEGEND-02 | the picture changes (floor, area, fog, a route) | the keys are recomputed from every picture that is shown; a floor without stairs loses the stairs key | Phase 3 (node test: update with svg A then svg B), 4, 5 (rerender test) |
| E3 | - | the picture has no `data-marks` (a message such as "Nothing mapped here yet", or no picture) | `parseMarks` returns an empty set; no mark row shows; terrain key hidden as today; nothing throws | `marks.test.ts`, Phases 3, 4, 5 |
| E4 | - | the attribute holds an id this build does not know (a newer renderer) | unknown ids are dropped; the known ones still work | `marks.test.ts` |
| E5 | - | the attribute is page data inserted into a page | only toggles `hidden` or chooses rows from a constant list; no markup is written from it; the C# test that pins `innerHTML` use still passes with the legend part added to its list | Phase 3 (`RendererBundleTests`) |
| E6 | - | a row names two ids (`twist teleport`) | shown when either is present; hidden when neither | Phase 3 node test, Phase 5 |
| E7 | - | a chip's stroke follows the link state but a legend row describes lines | the three line ids are written only where a line is drawn; a chip alone adds `gap` or `offpage`, not `candidate` | `render.marks.test.ts` |
| E8 | - | a door sits on an exit drawn as a chip or a stub, not only on a clean line | `door` and `locked` are written from the shared `door()` function, so every exit form counts | `render.marks.test.ts` |
| E9 | - | a continent picture | only `arealink` or an empty list; the unplaced-areas note adds nothing | `render.marks.test.ts` |
| E10 | - | a 5,000-room floor (the render limit) | the marks cost one set insert per drawn mark; no new per-room allocation, and the existing 5,000-room picture tests still pass | existing `render.test.ts` and `render.options.test.ts` suites, rerun in Phases 1 and 6 |
| E11 | LEGEND-02 | game window overlays: a route that is on another floor, the "here" toggle off, no room selected | the route, goal, dim, you and selected keys show only while their mark is on the picture; each follows its mark on and off | Phase 5 (`WorldMapWindow.test.tsx`) |
| E12 | LEGEND-02 | the legend panel is open while the picture changes | the panel updates in place and does not close | Phase 5 |
| E13 | - | no key applies | owner's choice: the legend stays and shows nothing; the C# `<details>` keeps its summary; no new wording; the game panel keeps its title and close button | Phases 3 and 5 |
| E14 | PORT-06, PORT-04 | the phone draws the same picture from the fetched bundle | the new attribute is additive and the phone ignores it; no copy of the logic exists to drift | phone `features/world-map` suite run in Phase 2 |
| E15 | WSPKG-01 | the bundle recipe gets a new module | `marks.js` is listed before `render.js`, no declared name collides with another module, the public names list and the C# freeze line agree, the hash file is regenerated | Phase 2 (publish script test, `--check`, `RendererBundleTests`) |
| E16 | - | version skew: a new page script with an older cached bundle (no `parseMarks`) | the legend script finds no `parseMarks` and leaves every row shown (fail open); the new script tag carries `asp-append-version` so it is cache-busted | Phase 3 node test, Phase 3 view check |
| E17 | RTEST-01 | a hidden row | asserted through the rendered output (`queryByText` is null, `hidden` property), not through a CSS-module class; the test is proved real by removing the filter and watching it fail | Phases 3, 4, 5 |

Classifiers not applicable:
- **MAPID-01 to MAPID-14**: the work reads the marks of a drawn picture; it changes no room identity, route, locator, baseline, log, import or published map data.
- **POINTER-01 to POINTER-04**: no pan, zoom, drag or wheel handler is changed (decision 1 excludes the viewport), and the legend sits outside the panned surface, so a legend change cannot move the picture.
- **PORT-01, PORT-02, PORT-03, PORT-05**: nothing is ported, no event or storage is involved. PORT-04 and PORT-06 are E14.
- **RTEST-02**: no `jest.mock` harness with unreachable spies is added.
- **TH-01 to TH-12**: no colour, control or scrollbar is added or restyled; rows are only removed. TH-03 (states): no new interactive element; the existing Legend button keeps its state styles.
- **PUBPAGE-01**: no new text on a public page. The empty legend shows nothing by the owner's choice; every row keeps its present wording.
- **TESTENV-01 to TESTENV-04**: the checks use the local C# site and a local built game window, with no sign-in, no cloud write and no game connection.
- **WSPKG-01** (as E15 only): no new package or dependency edge.

## Verification toolbox

- Core: `pnpm --filter @shatteredarchive/shattered-maps-core build` then `pnpm --filter @shatteredarchive/shattered-maps-core test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`; a targeted file: `pnpm --filter @shatteredarchive/shattered-maps-core test -- marks` (the package script runs `--runInBand`).
- Bundle: `node --test scripts/publish-map-renderer.test.mjs`; `node scripts/publish-map-renderer.mjs` (writes into the DSL repo); `node scripts/publish-map-renderer.mjs --check` (must say up to date).
- DSL page scripts: `node --test C:/Projects/DSL/Server/scripts/worldmap2-page-parts.test.mjs`.
- C# tests: `bash -c 'cd C:/Projects/DSL && dotnet test Server/Server.Dsl.Tests --filter "FullyQualifiedName~RendererBundleTests"'`, then the whole project in the last phase.
- Local site for the browser check: run `Server/deploy-local.ps1` from the DSL repo (the owner's recorded way to see C# changes), then open `http://localhost:5000/maps/world-v2`.
- Mapper: `pnpm --filter @shatteredarchive/shattered-maps-client test`, `... typecheck`, `... lint`.
- Game client: `pnpm --filter @shatteredarchive/game-client test` (full) and, for one file, the same script with the file pattern appended; `pnpm typecheck`; `pnpm lint`; `pnpm --filter @shatteredarchive/game-client build` for the browser check.
- Phone, not edited: `pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client test --runInBand features/world-map`.
- Repo checks: `pnpm check:local-only`, `pnpm check:manifests`, `pnpm check:private-names`, `node scripts/check-doc-impact.mjs C:/Projects/ShatteredArchive/.ai-plans/proposed/2026-12-18_map-legend-shows-only-what-is-on-screen` (after the item moves, its new folder).
- Browser checks: Playwright through `C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs` (`withPage`) and `lib/showcase.mjs` (`saveShowcase`), scripts kept in the item folder's `playwright/`, the way the earlier map items did (`maps-terrain.mjs` is the C# page pattern; `route-guide-window.mjs --dist` the game window pattern).
- Coverage: jest `--coverage` on `marks.ts`, `render.ts` (the lines added), `MapLegend.tsx`, `SliceView.tsx` and the changed part of `WorldMapWindow.tsx`; the legend script is covered by the node test run with `node --test --experimental-test-coverage`.

## Phases

### [x] Phase 1 — The renderer names its marks
Goal:        every picture the renderer draws carries `data-marks`, a comma list of the mark ids it holds, and a pure module reads it back
Depends on:  nothing
Workflow:    W1, W2 (the data source)

Work
- [x] 1.1 `services/shattered-maps-core/src/marks.ts` (new): `MARK_IDS` (the 15 ids in the order of the table above), `type MarkId`, `formatMarks(set)` (canonical order, comma list), `parseMarks(value)` (accepts `string | null | undefined`, drops unknown ids, dedupes, returns an empty set for null), `marksOfSvg(svg)` and `sectorsOfSvg(svg)` (read the attribute from the root tag only: the text up to the first `>`).
- [x] 1.2 `render.ts:26-27` import, `:642-648` the `marksSeen` set, `:652`, `:671`, `:685`, `:693-699`, `:706`, `:709`, `:724`, `:751`, `:765`, `:788`, `:914` add to the set where each mark is pushed, and `:956-958` write `data-marks="..."` on the area root (always, empty when none). `:477` and `:517` write it on the continent root. The message pictures stay without it.
- [x] 1.3 `render.ts:8-22` header comment gains the Marks paragraph; `index.ts:14-16` exports the module.
- [x] 1.4 Tests: `marks.test.ts` (canonical order, dedupe, unknown id dropped, null and empty to empty set, the root tag only: a `data-marks` text inside a `<title>` does not count; E3, E4) and `render.marks.test.ts` (one fixture per id; one picture with all 15 whose list equals `MARK_IDS` (E1); a chip alone gives `gap` or `offpage` and no line state (E7); a door on a tangled exit (E8); a continent with and without connectors (E9); a one-room area gives `data-marks=""`; a message picture has no attribute (E3)). Existing renderer suites rerun for E10.
- [x] 1.5 Docs and indexes: the core `src` `.ai-context` and `.annotated` (the marks module, the one-list invariant). No user-visible effect yet: the end-user doc lands in Phase 6.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md: core build · core typecheck (build) · lint of touched files · all core tests · coverage of `marks.ts` and the added `render.ts` lines · doc-impact check 0 unresolved · W1 and W2 After diagrams match (the data source exists)

State on exit: pictures carry `data-marks`; no legend reads it yet; every consumer is unchanged and works.

### [x] Phase 2 — The bundle carries the reader
Goal:        the C# site's `worldmap2.js` exposes `parseMarks` and draws `data-marks`, and the hash and tests agree
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `scripts/publish-map-renderer.mjs:28-37`: `'marks.js'` added to `MODULES` before `'render.js'`, `'parseMarks'` to `PUBLIC_NAMES`.
- [x] 2.2 `scripts/publish-map-renderer.test.mjs` updated (the fake build, the order assertion, the real build asserting `parseMarks` and a drawn picture's `data-marks`; E15).
- [x] 2.3 Build the core, run the script into the DSL repo, then `--check` (up to date). The regenerated `worldmap2.js` and `worldmap2.js.sha256` stay uncommitted in the DSL working tree for the owner.
- [x] 2.4 `RendererBundleTests.cs:38`: the expected freeze line gains `, parseMarks`; run the `RendererBundleTests` filter, then run the phone's `features/world-map` suite (E14).
- [x] 2.5 Docs and indexes: no developer doc change here (the generated file is described in `surfaces.md`, updated in Phase 6); `scripts/.ai-context` and `.annotated` get the module-list note.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md: script tests · `--check` up to date · `RendererBundleTests` green · phone suite green · doc-impact check 0 unresolved · W1 After matches

State on exit: the live C# page runs its old page script with the new bundle (an added attribute and function; nothing reads them yet).

### [x] Phase 3 — The C# page legend follows the picture
Goal:        the C# page lists only the keys of the marks on the drawn floor or continent, and updates on every redraw
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `worldmap2-legend.js` (new): `window.Wm2Legend` with `visible(markSet, ids)` (pure) and `update(root, svg, core)`: finds `li[data-mark]` under `.wm2-legend`, sets each row's `hidden`; with no `core.parseMarks` it shows every row (E16); with no `svg` it hides every mark row (E3).
- [x] 3.2 `WorldMapV2.cshtml:88-103`: a `data-mark` on each row per the table (the `?` and `→` rows are `gap` and `offpage`; `:99` is `twist teleport`); `:110-114` the script tag with `asp-append-version`, before the page script. Row wording is not touched (PUBPAGE-01).
- [x] 3.3 `worldmap2-page.js:14-20` reads `Wm2Legend` and returns early if it is missing, as the other parts do; `:263-270` `show` calls `legendPart.update(root, svg, core)` after `showTerrainKey(svg)`.
- [x] 3.4 Tests: node tests on the fake DOM in `worldmap2-page-parts.test.mjs`: rows shown for a marks set, hidden otherwise (E6), update from picture A (stairs, door) to picture B (none) removes those rows (E2), no attribute gives no mark rows (E3), a bundle without `parseMarks` shows all (E16), the `<details>` and its summary stay when nothing applies (E13); a test reads the real `WorldMapV2.cshtml` and asserts every `data-mark` id is in `MARK_IDS` and every id of `MARK_IDS` is used by some row (E1). `RendererBundleTests.cs:72` and `:80+` list `legend` among the parts (E5).
- [x] 3.5 API check: none (no endpoint changes).
- [x] 3.6 UI check: deploy locally, then a Playwright script drives `/maps/world-v2` at 1440x900: the Icewall continent shows only the area-link row and no terrain; the Citadel area (a floor with its own marks) shows exactly the rows for the marks found in its `data-marks`; a floor change updates the rows; a maze area shows the chip rows and the trace how-to; the check compares the visible rows with the picture's own attribute. Shots `phase-03_icewall-legend.png`, `phase-03_citadel-legend.png`, `phase-03_floor-change.png` (git-ignored); the console has no error.
- [x] 3.7 Docs and indexes: `wwwroot/js/maps/.annotated` and `Views/Maps/.annotated` / `.ai-context` (the `data-mark` contract, the fail-open rule).

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md: node tests · full `Server.Dsl.Tests` · browser check done · doc-impact check 0 unresolved · W1 After matches

State on exit: the C# page legend is filtered; the other two legends are unchanged.

### [x] Phase 4 — The Mapper legend reads the same list
Goal:        the Mapper's legend uses the shared marks instead of searching the picture text
Depends on:  Phase 1
Workflow:    W1 (a consumer)

Work
- [x] 4.1 `SliceView.tsx:119-131`: one `marksOfSvg(svg)` call; each row shown when its id is present: `walked`, `candidate`, `conflict`, `gap`, `offpage`, `twist`, `teleport`, `pill`, `maze`; the terrain row keeps its `data-sectors` test. The wording and the `data-kind` attributes of the rows stay.
- [x] 4.2 Tests in `SliceView.test.tsx` (`:52-62`, `:64-80`): the rows follow the picture, a floor without gaps loses the `?` row (E2), an area with no marks keeps the list and shows no mark rows (E13), a continent still shows no legend (`:191`); rows asserted through text (E17).
- [x] 4.3 UI check: none beyond the test (the Mapper's own screen is not changed in look).
- [x] 4.4 Docs and indexes: `apps/shattered-maps-client/src/neutral/components/.annotated`.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md: client tests · typecheck · lint · coverage of the changed block · doc-impact check 0 unresolved · W1 After matches

State on exit: two legends filter; the game window's is unchanged.

### [x] Phase 5 — The game window legend follows the picture and its own marks
Goal:        the game window's legend lists only the keys of the marks on the shown floor, the terrains drawn, and the route and you marks that are on it
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 5.1 `MapLegend.tsx:20-78`: each row gets `ids` (renderer marks) or an `overlay` name (`route`, `goal`, `dim`, `you`, `selected`); `:80-121` takes `marks`, `sectors` and `overlays`, drops a group with no row, and lists only `TERRAIN` entries whose sector is in `sectors`. A panel with nothing keeps its title and close button (E13).
- [x] 5.2 `WorldMapWindow.tsx:345-374`: `marks` and `sectors` memoised from `html.__html`; after `:592` a layout effect reads `[data-route-line]`, `[data-destination]`, `data-route-active`, `[data-you-are-here]` and `[data-selected]` from the stage and sets the overlays state only when it differs (E11); `:1146` passes all three props.
- [x] 5.3 Tests: `MapPanels.test.tsx` (`:118-130`): each group and row by marks and overlays, a terrain not drawn is absent, nothing drawn leaves the panel without groups, every row id is in `MARK_IDS` (E1, E13, E17). `WorldMapWindow.test.tsx` (`:1644-1700`, `:1788`): a floor change drops the stairs row while the panel stays open (E2, E12); a route on the floor adds the route, goal and dim keys, a route on another floor adds none, the "here" toggle removes the dot key, a selection adds its key (E11).
- [x] 5.4 UI check: build the game client and drive it with the Playwright window script (the `route-guide-window.mjs --dist` pattern) against the local map: shots `phase-05_legend-floor-a.png`, `phase-05_legend-floor-b.png`, `phase-05_legend-with-route.png`.
- [x] 5.5 Docs and indexes: `apps/game-client/src/components/.annotated` and `.ai-context`.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md: game-client tests (full) · typecheck · lint · coverage of `MapLegend.tsx` and the changed `WorldMapWindow.tsx` lines · browser check done · doc-impact check 0 unresolved · W2 After matches

State on exit: all three legends filter.

### [x] Phase 6 — Documentation, full checks and showcase
Goal:        the feature is documented for developers and players, every check is green across the touched packages, and the showcase shots are saved
Depends on:  Phases 3, 4, 5
Workflow:    W1, W2

Work
- [x] 6.1 `docs/shattered-maps/legend.md` (new, developer doc): the marks table, who writes and who reads the list, how to add a mark (the LEGEND-01 checklist), the W1 and W2 After diagrams; indexed in `docs/shattered-maps/.ai-context`.
- [x] 6.2 End-user and other docs: `user-guide.md:134, :143, :194`, `surfaces.md:48` plus the file table (the legend script), `terrain.md:47`, `app.md:120`, `continent-layout.md:54`; each read and updated or recorded as `checked, still accurate`. `MapHelp.tsx:73` and the C# page's tip text are read; any change to their wording waits for the owner's yes (PUBPAGE-01). The phone's `docs/features/world-map.md` is read; a one-line note about the attribute is written only if its text describes the bundle's attributes (uncommitted, for the owner).
- [x] 6.3 Full checks: core, client, game-client, scripts and the whole `Server.Dsl.Tests` project; `pnpm lint`; `pnpm typecheck`; `pnpm check:local-only`; `pnpm check:manifests`; `pnpm check:private-names`; the phone's `features/world-map` suite; coverage figures recorded.
- [x] 6.4 Showcase: `showcase_01_citadel-legend.png`, `showcase_02_icewall-legend.png` (C# page), `showcase_03_game-window-legend.png`, saved with `saveShowcase` (feature `map-legend`) and copied to `screenshots/showcase/`; each opened and described.
- [x] 6.5 Report the files left uncommitted in the DSL working tree (the regenerated bundle and hash, the page, view and script files) for the owner to review, commit and deploy.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md: every command of 6.3 green · doc-impact check 0 unresolved · After diagrams in `docs/shattered-maps/legend.md` match the built behaviour

State on exit: the feature is complete and waiting for the owner's sign-off.

## Risks and rollback

- **A key hidden while its mark shows** (worse than today's long list). The ids come from the points where marks are pushed, one test draws every mark, and the C# test ties every row id to the list (E1, E7, E8).
- **Overlay keys in the game window** depend on effect order: the overlay effect must run after the route and dot effects, and it is proved by the E11 tests. A render loop is avoided by setting state only when the set changed.
- **Bundle drift.** A hand edit of `worldmap2.js` fails `RendererBundleTests`; the plan changes it only through the script.
- **Wider consumers.** The phone and any older cached page get an extra attribute they ignore (E14, E16).
- **Rollback:** revert the core change and republish the bundle together (the hash test fails if only one goes back); the page, view and legend script revert on their own, because the old page script does not need `data-marks`. Nothing is migrated and no stored data changes.
- **Not decided by this plan:** none; the owner's four decisions (viewport, all three legends, renderer, empty legend) are recorded in `scope.md` and above.

## Plan amendments

- **A1 (2026-12-18, Phase 1, minor).** The `data-marks` attribute is written at the end of the area picture root, after `data-sectors`, not after `data-tangles` as the Edit map said, so no existing test that matches the earlier part of the root tag is touched. The renderer helper names are as planned. Wider impact: none (same attribute, different position).
- **A2 (2026-12-18, Phase 2, significant, approved by the owner 2026-12-18).** The checked-in `worldmap2.js` in the DSL repo was older than the renderer source: it lacked `maybe.js` (the striped "maybe" rooms), the `copilot` source kind and the typed-exit constants that the Tempest item's uncommitted `schema.ts` adds. Regenerating the bundle for this item therefore ships those too (the script builds from the working tree, 152 lines added against the old file). Wider impact: a room sourced by Copilot alone is drawn striped on the C# page; no behaviour of this item depends on it. The owner chose to publish as built. The file stays uncommitted in the DSL tree for the owner to review.
- **A3 (2026-12-18, Phase 5, minor).** Two deviations from the Edit map. (1) The route tests live in WorldMapWindow.route.test.tsx, so the three route-key cases (E11) are added there instead of in WorldMapWindow.test.tsx; the floor, dot, selection and empty cases are in WorldMapWindow.test.tsx as planned. (2) The overlay effect carries an eslint-disable for react-hooks/set-state-in-effect, with its reason: it reads what the layout effects above it drew into the DOM and its updater returns the old list when nothing differs. The Playwright script is playwright/game-window-legend.mjs (the route-guide script it was modelled on is in a completed item). No wider impact: MapLegend has no other caller than WorldMapWindow and its test.

## Progress log

- 2026-12-18 — plan written against ShatteredArchive c31f2df6 and DSL d0b4356e3.
- 2026-12-18 — activated, baseline green (core 953, Mapper 265, game-client 6823, publish script 12, DSL page parts 30).
- 2026-12-18 — Phase 1 done: marks.ts and data-marks in render.ts (area root after data-sectors, continent root; A1); core 976/976 green; marks.ts and every added render.ts line covered. The doc-impact tool reports the whole working tree (other items' files too); the docs that matter to this item are handled in Phase 6.
- 2026-12-18 — Phase 2 done: `marks.js` and `parseMarks` in the bundle recipe, bundle regenerated into the DSL tree (hash 1b912639...), `RendererBundleTests` 5/5, phone `features/world-map` 395/395. The owner approved publishing the bundle as built (A2).
- 2026-12-18 — Phase 3 done: `worldmap2-legend.js`, `data-mark` on the 16 rows, the script tag, the hook in `show()`; node tests 37/37 (7 new; a mutation that shows every row fails 3 of them), full `Server.Dsl.Tests` 1825/1825, local site redeployed with `deploy-local.ps1 -NoVerify`, Playwright 9/9 on 40 Icewall areas (30 different mark sets; Citadel Keep lists 5 of 16 rows; a floor change updates the rows). Deviation: `RendererBundleTests` also asserts the page script names `Wm2Legend` (one extra line, same test file).
- 2026-12-18 — Phase 4 done: SliceView reads marksOfSvg(svg) (one memo) and shows each row only when its mark is present; the terrain row still follows data-sectors; Mapper tests 268/268 (3 new, 2 adjusted), typecheck and lint clean, SliceView.tsx 100% statements / 97.08% branches. No deviation from the plan.
- 2026-12-18 — Phase 5 done: MapLegend rows carry a MarkId or an Overlay and the panel lists only those on the shown floor (groups with no row and terrains not drawn are left out; the empty panel keeps its title and close button); WorldMapWindow reads marksOfSvg and sectorsOfSvg off the picture and an overlay list off the stage in a layout effect after the route effect. game-client 6835/6835, typecheck and lint clean, MapLegend.tsx 100%, browser check 18/18 (A3).
- 2026-12-18 — Phase 6 done: developer doc docs/shattered-maps/legend.md (W1 and W2 After diagrams) and the user guide, surfaces, terrain, continent-layout and app docs updated; every check green (core 976, Mapper 268, game-client 6835, publish script 13, C# page node tests 37, Server.Dsl.Tests 1825, phone world-map 395, lint 0 errors, check:local-only, check:manifests, check:private-names); showcase shots 01 to 03 saved and looked at; doc-impact check 0 unresolved (92 unrelated hits recorded by path). Awaiting the owner sign-off.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/shattered-maps/legend.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
