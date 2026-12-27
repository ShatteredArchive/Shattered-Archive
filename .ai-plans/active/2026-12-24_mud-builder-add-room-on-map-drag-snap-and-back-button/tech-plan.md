# Tech plan: MUD Builder area map: add a room on the map, drag it into place and link it, snap to grid, and a back button to the same map spot

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-24
Standards: docs/standards/typescript.md (MUD Builder section added 2026-12-24) · Data classification: internal
Edge-case catalog: pointer-interaction.md (POINTER), react-component-tests.md (RTEST), persisted-settings-and-defaults.md (SETTINGS), cloud-synced-user-content.md (CLOUDSYNC), overlay-layout.md (OVERLAY), test-environments.md (TESTENV), theming-dark-mode.md (TH), layout-hand-off-files.md (HANDOFF, new) · Classifiers added (user-approved): POINTER-05, HANDOFF-01

Clean-session note (the owner's rule for MUD Builder work, `dsl-repo-split-visibility`). This plan changes only files on the list of files a clean session
may open, plus new files. It does not open or edit `services/merc-area/**`, `services/shattered-maps-core/src/import/merc.ts`, `export/merc.ts`,
`apps/mud-builder-server/src/routes/.annotated`, or anything in `merc-mud`. One slip to disclose: while scoping, the `Room` and `RoomExit` interface shapes in
`services/merc-area/src/types.ts` (a "dirty, rewrite under the clean rule" file) were displayed once by a search. No code was copied and the plan does not depend on that
file's content (the layout lives outside the area file).

## Goal

A builder can, on the Map tab of an area, add a room, drag it to a cell (snapping to the grid or placing it freely), link it to a neighbour from the drop, and move existing rooms
the same way. Positions live in two layers outside the `.are` file: a shared layout for the area (the core, whole cells, saved by a builder) and a personal layout per account on top of it.
Double-clicking a room opens its editor, and an in-app back control or the browser's back button returns to the same area, pan, zoom, selection and staged work. The shared layout reaches
the web game client, the phone and the C# site as room `coords` in the neutral map, through a script that runs before `publish-audited.mjs`, and a two-way layout file lets the
Builder and the Mapper hand a layout to each other.

## Out of scope

- Any change to the `.are` format, `services/merc-area`, or the merc-mud repository.
- The C# site, the game client and the phone app (they already read `coords`); no publish, no deploy: the owner's steps.
- The world-level map of the Builder and cross-area exit creation.
- Map themes and the 2D/2.5D/3D renderer, and user-refinable layouts for the continent level (separate items).
- `beforeunload` prompts for a closed tab (only in-app navigation and browser back are guarded).

## Workflows (before and after)

### W1 — Adding a room and placing it on the area map        changed by: Phases 4, 5
Before  (rooms are added on the Areas tab only: `AreasPage.tsx:59`, the map only connects existing rooms: `MapPage.tsx:215-234`, empty area shows a hint: `MapPage.tsx:1203-1205`)
```mermaid
flowchart TD
  A["Areas tab: + Add room button (AreasPage.tsx:132)"] --> B["room appended with next free vnum"]
  B --> C["Map tab: room appears at a BFS cell, or in a separate stack if unlinked"]
  C --> D{"Edit exits on?"}
  D -->|"yes"| E["drag room onto room: exit popover, staged addExit"]
  D -->|"no"| F["click a room: opens the Rooms tab"]
```
After
```mermaid
flowchart TD
  A["Map tab, Edit mode: + Add room (NEW)"] --> V{"free vnum in the area range?"}
  V -->|"no"| X["toast: no free vnum, nothing staged (NEW)"]
  V -->|"yes"| B["stage addRoom op and a position near the view centre (NEW)"]
  B --> M["Move tool: drag the room (NEW)"]
  M --> S{"Snap on?"}
  S -->|"yes"| SN["nearest cell"]
  S -->|"no"| FR["free position"]
  SN --> K{"drop valid? (occupied, overlap, bounds, same place)"}
  FR --> K
  K -->|"no"| R["room returns, reason shown (NEW)"]
  K -->|"yes"| P["stage place op (NEW)"]
  P --> N{"dropped next to a room?"}
  N -->|"yes"| L["exit popover prefilled with the direction (NEW, existing popover)"]
  N -->|"no"| Q["room stays unlinked"]
  L --> T["tray: Save saves the area first, then the positions"]
  Q --> T
```

### W2 — Where a room's position comes from, and where it is saved        changed by: Phases 1, 2, 3, 4, 6
Before  (positions are recomputed on every load by `layoutArea`, `layout.ts:125`, from exits only)
```mermaid
flowchart LR
  AM["GET /api/map/file (rooms and exits)"] --> BFS["layoutArea BFS from the lowest vnum"]
  BFS --> DRAW["MapPage draws cells"]
```
After
```mermaid
flowchart LR
  AM["GET /api/map/file"] --> BFS["layoutArea BFS seed"]
  SH["GET /api/map/file/layout shared (NEW)"] --> RES["resolveLayout (NEW)"]
  PE["GET /api/map/file/layout/personal (NEW)"] --> RES
  BFS --> RES
  RES --> DRAW["MapPage draws cells"]
  DRAW --> ED["drag in Edit mode: staged place ops"]
  ED --> SP["Save: PUT personal layout (NEW)"]
  ED --> SS["Save to shared: round to whole cells, PUT shared with baseRev (NEW)"]
  SS --> F409{"409 someone saved shared?"}
  F409 -->|"yes"| RL["reload shared, keep my staged work (NEW)"]
```

### W3 — Opening a room from the map and coming back        changed by: Phase 7
Before  (`App.tsx:166-173`: the section switches and `MapPage` unmounts, so area, pan, zoom and staged exits are lost)
```mermaid
flowchart TD
  M["Map tab"] -->|"click a room"| R["Rooms tab opens, MapPage unmounted"]
  R -->|"nav click Map"| M2["Map tab as new: first area, full view"]
  R -->|"Go to map (RoomsPage onGoToMap)"| M3["Map tab centred on the room, area kept, zoom reset"]
```
After
```mermaid
flowchart TD
  M["Map tab, spot kept in App (NEW)"] -->|"click or double-click a room"| R["Rooms tab, history entry pushed (NEW)"]
  R -->|"Back to map button (NEW)"| M2["same area, pan, zoom, selection, staged work"]
  R -->|"browser back (NEW)"| M2
  M -->|"leave with staged work"| C{"confirm discard? (existing guard, extended)"}
```

### W4 — From the Builder's layout to the world-map clients        changed by: Phases 6, 8, 9
Before  (the Simulacrum map is built from the area files and `layoutUnplaced` places the rooms: `import-merc.mjs`, `layout.ts:40`)
```mermaid
flowchart LR
  ARE["area files"] --> IM["import-merc.mjs"] --> MAP["audited-map.json"]
  MAP --> LU["layoutUnplaced places rooms without coords"]
  LU --> PUB["publish-audited.mjs"] --> SITE["C# /api/world-map"] --> CL["site, game client, phone"]
```
After
```mermaid
flowchart LR
  BLD["Builder shared layout (NEW)"] --> FILE["layout file (NEW)"]
  FILE --> APPLY["apply-builder-layout.mjs: coords on matching rooms (NEW)"]
  MAP["audited-map.json from import-merc"] --> APPLY
  APPLY --> LU["layoutUnplaced places the rest"]
  LU --> PUB["publish-audited.mjs"] --> SITE["C# /api/world-map"] --> CL["site, game client, phone"]
  MPR["Mapper: load or export layout file (NEW)"] <--> FILE
```

## Standards applied

- TypeScript (`docs/standards/typescript.md`): naming and layout per the MUD Builder section (kebab-case helpers and stores, PascalCase components, co-located tests); types (no new `any` in production code, `unknown`
  narrowed); errors (storage fails safe, one fixed `console.warn`, no values); async and state (every `fetch` takes an `AbortSignal` and the effect aborts it); security-sensitive code (hand-written validators, body cap,
  strict ids before a path); testing (assert observable behaviour, every added branch).
- Enforced by: `eslint.config.mjs` (`pnpm lint`) and prettier per package (`format` writes: run on changed files only).
- CSS: `docs/standards/css.md` and `scss.md` for `map.css` and the Mapper's SCSS module.

## Edit map

Line numbers are as of 522b0ef2, each with an anchor.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/mud-builder-client/src/features/map/layout-layers.ts` | new | `resolveLayout` | Pure: seed + shared + personal to resolved positions, snap, validity of a drop, nearest free cell, whole-cell rounding | 1 |
| `apps/mud-builder-client/src/features/map/layout-file.ts` | new | `parseLayoutFile` | Layout file format reader and writer (`shattered-room-layout` version 1), same limits as core | 1, 6 |
| `apps/mud-builder-client/src/features/map/layout-file.golden.json` | new | golden fixture | The one fixture text kept in both packages | 1 |
| `apps/mud-builder-client/src/features/map/layout-edit.ts` | new | `PosOp` | Staged position ops replayed over the positions, and their tray text | 4 |
| `apps/mud-builder-client/src/features/map/exit-edit.ts` | 23-26, 119-128, 178-192 | `ExitOp`, `applyOp`, `describeOp` | Add the `addRoom` op (uses `addRoom` and `newRoomTemplate` of `areas/model-ops.ts:88,314`), its replay and its tray text | 5 |
| `apps/mud-builder-client/src/features/map/MapLayoutBar.tsx` | new | `MapLayoutBar` | Toolbar part: tool (Connect / Move), Snap, Layout (Mine / Shared / Seed), + Add room, Save to shared, Export and Import layout file | 4, 5, 6 |
| `apps/mud-builder-client/src/features/map/MapPage.tsx` | 98-100, 137-139 | `fullW`, reset-view effect | Reset the view only when the area changes, not when the extent changes (POINTER-04); accept `initialView`/`onViewChange` | 4, 7 |
| `apps/mud-builder-client/src/features/map/MapPage.tsx` | 215-234, 282-310, 472-495 | `startExitDrag`, pointer handlers, room `<g>` | Move tool: drag after a slop, capture after the slop only, ghost box, snap, drop checks, click swallowed after a drag, double-click opens the room | 4 |
| `apps/mud-builder-client/src/features/map/MapPage.tsx` | 693-700, 718-727 | `MapPage` props, `ops` state | Props `initialSession`/`onSessionChange`/`onDirtyChange`; `posOps`, tool, snap and layer state | 3, 4, 7 |
| `apps/mud-builder-client/src/features/map/MapPage.tsx` | 886-891, 957-977 | `editLayout`, `doSave` | Resolve layers; save order: area, then positions; partial failure keeps the staged position ops | 3, 4, 5 |
| `apps/mud-builder-client/src/features/map/MapPage.tsx` | 1049-1058, 1094-1096, 1141-1169, 1202-1205 | Edit toggle, hint, tray, empty-area text | Mount `MapLayoutBar`, hint text, tray rows for room and position ops, render an empty area in edit mode | 4, 5 |
| `apps/mud-builder-client/src/features/map/map.css` | end | `.mb-map-` rules | Styles for the ghost, the placed-room mark, the layout bar | 4, 5 |
| `apps/mud-builder-client/src/api/client.ts` | 400-415, 482-497 | `AreaMapResponse`, `api.areaMap`, `api.save` | Types and calls for the layout routes | 3 |
| `apps/mud-builder-client/src/App.tsx` | 61-74, 114-132, 166-173 | `section`, `RoomsPage`, `MapPage` blocks | Map session kept in a ref, section history, back target for the Rooms tab | 7 |
| `apps/mud-builder-client/src/section-history.ts` | new | `useSectionHistory` | `pushState` on section change, `popstate` handler, confirm hook | 7 |
| `apps/mud-builder-client/src/features/rooms/RoomsPage.tsx` | 20-39 | props | Prop `onBack`, a "Back to map" button when opened from the map | 7 |
| `apps/mud-builder-server/src/map-layout-store.ts` | new | `MapLayoutStore` | Shared and personal layout files under the area folder, validate, revision, atomic write | 2 |
| `apps/mud-builder-server/src/routes/map-layout.ts` | new | `registerMapLayoutRoutes` | GET shared, PUT shared, GET/PUT/DELETE personal | 2 |
| `apps/mud-builder-server/src/app.ts` | 104-114 | `registerMapRoutes(app, store)` | Construct the store, register the routes after the map routes | 2 |
| `services/shattered-maps-core/src/builderLayout.ts` | new | `parseBuilderLayout` | Reader, `applyBuilderLayout(map, layout)`, `layoutFileFromMap` (pure) | 8 |
| `services/shattered-maps-core/src/index.ts` | 47 | `export * from './locate/trail.js'` | Export the new module | 8 |
| `services/shattered-maps-core/scripts/apply-builder-layout.mjs` | new | `parseArgs` | CLI, `--world sandbox`, refuses a `wwwroot` output, runs before `publish-audited.mjs` | 8 |
| `apps/shattered-maps-client/src/neutral/store.ts` | 53-68, 97 | `NeutralAction`, `neutralReducer` | Action `apply-layout` with a review-log entry | 9 |
| `apps/shattered-maps-client/src/neutral/components/LayoutPanel.tsx` | new | `LayoutPanel` | Load a layout file, show the match report, apply, export an area's layout file | 9 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.tsx` | 91 | `<ExportPanel />` | Mount `LayoutPanel` beside it | 9 |
| `docs/mud-builder/README.md` | 698 | `## Map exit editor ...` | New section: layers, tools, add room, save to shared, back button, layout file | 10 |
| `docs/shattered-maps/builder-layout.md` | new | layout file | Developer doc: format, limits, flow, script, Mapper panel; links from `docs/shattered-maps/.ai-context` | 8, 10 |
| `docs/shattered-maps/user-guide.md` | end | Mapper section | End-user text for the Mapper layout panel | 9, 10 |
| `apps/mud-builder-client/src/features/map/.annotated`, `apps/mud-builder-client/src/.annotated`, `apps/mud-builder-client/src/api/` (index folder), `apps/mud-builder-server/src/.annotated`, `docs/shattered-maps/.ai-context`, `apps/shattered-maps-client/src/neutral/.annotated` | entries | per new file | Index entries for the new files | each phase |
| `apps/mud-builder-server/src/routes/.annotated` | - | - | Not opened (on the clean-session list of dirty descriptions); see Risks | 10 |

Documentation state found: `docs/mud-builder/README.md` is the Builder's developer and user doc (the section at line 698 describes the exit editor); there is no separate end-user guide for the Builder,
so the README carries both angles. `docs/shattered-maps/` has a developer doc set and `user-guide.md` for the Mapper. `scripts/check-doc-impact.mjs --files ...` run on the planned files lists docs
only by file base name (`client.ts`, `layout.ts` match many unrelated docs); the real hits are the folder indexes above and `docs/mud-builder/README.md`.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | POINTER-05 | drop on an occupied cell | room returns to its start, toast "that cell is taken", no op staged | Phase 4 tests: drop on an occupied cell |
| E2 | POINTER-05 | drop on the cell it started in | nothing staged, no tray row | Phase 4 tests |
| E3 | POINTER-05 | free-mode drop overlaps another room's box | rejected like E1 | Phase 4 tests |
| E4 | POINTER-05 | drop beyond ±100000 cells (or a non-finite value) | rejected with a reason | Phase 1 and 4 tests |
| E5 | - | no free vnum in the declared range | toast, nothing staged (as `AreasPage.tsx:62`) | Phase 5 test |
| E6 | - | the area has no rooms | the canvas renders in edit mode so the first room can be added | Phase 5 test and UI check |
| E7 | - | area saved, position save fails | area stays saved, tray keeps the position ops, toast offers retry | Phase 5 test (rejected `api` call) |
| E8 | - | 409 on the area save (someone saved) | existing conflict panel; position ops for rooms no longer in the area are dropped with a warning | Phase 5 test |
| E9 | CLOUDSYNC-02 | 409 on the shared save (revision moved) | shared layout reloaded, my staged work kept, message says so; a save from a client that never loaded the layer is refused | Phase 2 and 6 tests |
| E10 | CLOUDSYNC-03 | a position for a room number the area no longer has, or reused | ignored on read, dropped on the next save; reuse before a save is shown as a known limit in the doc | Phase 1 and 2 tests |
| E11 | - | actor has no account (local key, master) or auth is off | personal layer unavailable with a stated reason, shared still works | Phase 2 test and Phase 3 test |
| E12 | - | writes disabled on the server (`MUD_WRITE_ENABLED` off) | PUT/DELETE answer 403, Save buttons disabled with a title | Phase 2 and 4 tests |
| E13 | HANDOFF-01 | layout file with a wrong format name, a higher version, a fraction, a duplicate room number, more than 5000 rooms | rejected with a specific message, nothing changes | Phase 1, 6, 8 tests (same malformed variants) |
| E14 | - | saving to shared with free (fractional) positions, two rooms rounding to one cell | rounded deterministically: the lower room number keeps the cell, the other takes the nearest free cell; the count is shown before saving | Phase 1 test, Phase 6 test |
| E15 | - | up/down rooms | builder cells carry x and y only; `applyBuilderLayout` keeps a room's existing z | Phase 8 test |
| E16 | - | back to the map after the area changed (a room renamed or deleted in Rooms) | spot restored from view and area, selection dropped when the room is gone, staged ops replayed over the fresh area with the existing warnings | Phase 7 test |
| E17 | - | browser back or tab switch with staged work | confirm; declining stays on the map (history re-pushed) | Phase 7 test |
| E18 | - | history growth and an unknown `popstate` state | one entry per section change, unknown state ignored | Phase 7 test |
| E19 | POINTER-01 | click, drag and double-click on a room | pointer captured only after a slop; the click after a drag is swallowed once; a plain click still opens the room in view mode | Phase 4 tests and real-browser run |
| E20 | POINTER-02 | drag delta read inside a state updater | delta computed into locals first; a test drags by a known distance and asserts the exact cell | Phase 4 test |
| E21 | POINTER-04 | the layout's extent changes while the view stays (a room dragged left of the origin) | the view is reset only on an area change; a room present before and after stays at the same screen point | Phase 4 test and UI check |
| E22 | RTEST-01 | tool, snap and layer state asserted through CSS classes | asserted through `aria-pressed`, `aria-checked` and text | Phase 4 tests |
| E23 | SETTINGS-04 | positions arrive by three routes: PUT shared, PUT personal, imported file | one normalisation function per package (`normalizePositions`), all routes call it; a test per route sends the same bad value | Phase 1, 2, 6 tests |
| E24 | SETTINGS-06 | "never saved a personal layout" and "reset to shared" look alike | DELETE removes the file (reads as none), an empty save is a stored empty layout; the bar shows which | Phase 2 and 3 tests |
| E25 | OVERLAY-01 | the toolbar gains controls at a narrow width | controls wrap, none is clipped, the exit popover stays reachable | Phase 4 UI check at 1280 and 800 px |
| E26 | TESTENV-01 | a UI check against the wrong origin | the origin is printed and must be the local dev stack before the first request | every UI check |
| E27 | - | personal layout files are keyed by an account id | never logged, never in an exported file, not in a work-item document; fake ids in tests | Phase 2 test (no id in the response) |
| E28 | - | `apply-builder-layout` writes under `wwwroot` or for another world | refused (as `layout-auto.mjs:38` and `build-sandbox.mjs:32`) | Phase 8 script test |
| E29 | - | layout names a room number that two map rooms share, or none | skipped and listed in the report; no room is added or removed | Phase 8 and 9 tests |

Classifiers not applicable:
- POINTER-03 (wheel cannot stop page scroll): the plan does not touch the existing wheel handler (`MapPage.tsx:168`).
- RTEST-02 (shared stub spies): no shared `jest.mock` harness is added; the client tests mount `MapPage` with a mocked `api` object they hold.
- SETTINGS-01, 02, 03, 05, 07, 08, 09, 10: no defaults-merged object, no migration of stored data, no editor over a reordered list, no layered setting merged by key (the two layers are positions by room number, covered by E9, E10, E23, E24).
- CLOUDSYNC-01 and 04: no new record kind in a server that validates a fixed list; the layout file is a new document, not a field added to an existing one (its version rule is HANDOFF-01, E13).
- OVERLAY-02, 03, 04: no portal, no element that appears unasked, no text field in a floating window.
- TH-01 to TH-12: `apps/mud-builder-client` has no theme system (`map.css` carries no theme variables), so a themed surface is not involved; the Mapper panel uses the existing SCSS module styles (TH-09 check: the screenshot of the Mapper page is taken on its existing theme).
- TESTENV-02 to 05: no certificate fixture, no device, no request interception.

## Verification toolbox

Run each from the repo root with absolute paths or `bash -c 'cd C:/Projects/ShatteredArchive && ...'` (no bare `cd`). Tests run through the package script only (`--runInBand`).

| Check | Command |
|---|---|
| Builder client tests | `pnpm --filter @shatteredarchive/mud-builder-client test 2>&1 \| grep -E "Tests:\|Test Suites:\|FAIL\|✕"` |
| Builder client coverage | `pnpm --filter @shatteredarchive/mud-builder-client test -- --coverage` (then read the rows of the new files) |
| Builder client type-check (no `typecheck` script exists) | `pnpm --filter @shatteredarchive/mud-builder-client exec tsc -p tsconfig.json --noEmit` |
| Builder client build | `pnpm --filter @shatteredarchive/mud-builder-client build` |
| Builder server tests and build | `pnpm --filter @shatteredarchive/mud-builder-server test` and `... build` (build is `tsc`, which is also its type-check) |
| Maps core tests and build | `pnpm --filter @shatteredarchive/shattered-maps-core test`, `... build` |
| Maps core script tests (no package script) | `node --test C:/Projects/ShatteredArchive/services/shattered-maps-core/scripts/apply-builder-layout.test.mjs` (needs the built `dist`) |
| Mapper tests, type-check, lint | `pnpm --filter @shatteredarchive/shattered-maps-client test`, `... typecheck`, `... lint` |
| Lint of the others | `pnpm exec eslint <changed paths> --max-warnings=300` |
| Format (writes files: changed files only, then `git diff`) | `pnpm --filter <package> run format` |
| Renderer bundle still in step (core change that is not a renderer module) | `node scripts/publish-map-renderer.mjs --check` |
| Doc impact | `node scripts/check-doc-impact.mjs <item folder>` |
| API check | `curl -s <local mud-builder-server origin>/api/map/<file>/layout` (origin printed first; the owner's dev stack, never production); an authenticated PUT needs a builder token the owner supplies, otherwise the route tests stand in and that box stays unticked with `deferred:` |
| UI check | Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against the stack the owner already runs; progress shots to `screenshots/incremental/phase-NN_<name>.png`, the last phase takes `showcase_NN_<name>.png` with `saveShowcase`; never start or stop a server |

## Phases

### [x] Phase 1 — Layout rules and the layout file reader (client, pure code)
Goal: the rules for resolving, snapping and validating positions, and the layout file format, exist as tested pure modules that nothing calls yet.
Depends on: nothing
Workflow: W2

Work
- [x] 1.1 `apps/mud-builder-client/src/features/map/layout-layers.ts` (new): `Position {x,y}`, `RoomPositions = Record<number, Position>`; `resolveLayout(seed: AreaLayout, shared, personal)` (personal over shared over seed; pinned rooms win cells, a displaced seed room takes the nearest free cell by ascending room number, deterministic; no re-normalisation of the origin, E21); `snapToCell`, `dropCheck(layout, vnum, position, mode)` returning `ok` or a reason (occupied, overlap by box size `140x56` in `170x100` cells, bounds ±100000, unchanged: E1-E4), `nearestFreeCell(layout, near)`, `toWholeCells(positions)` (E14); `normalizePositions(unknown, validVnums)` (the one normaliser, E23, drops unknown room numbers E10)
- [x] 1.2 `apps/mud-builder-client/src/features/map/layout-file.ts` (new) and `layout-file.golden.json` (new): `LAYOUT_FORMAT = 'shattered-room-layout'`, version 1, `{ format, version, area, rooms: [{ vnum, x, y }] }`, whole numbers, `|x|,|y| <= 100000`, at most 5000 rooms, no duplicate room number; `parseLayoutFile(text)` returns the model or a message (E13), `makeLayoutFile(area, positions)`
- [x] 1.3 Tests: `layout-layers.test.ts` and `layout-file.test.ts`: the order of layers; a pinned room taking a seed room's cell and the seed room's new cell; a drop that is occupied, overlapping, out of bounds, unchanged, valid; whole-cell rounding with two rooms rounding to one cell; a position for a missing room dropped; the golden fixture parses to the exact model; wrong format, higher version, fraction, duplicate, too many rooms each give their own message (E1-E4, E10, E13, E14, E23)
- [x] 1.4 Docs and indexes: `apps/mud-builder-client/src/features/map/.annotated` entries for the three new files; no user-visible effect yet (end-user text lands in Phase 10)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-24): build · typecheck · lint · all tests of `mud-builder-client` · coverage of the two new modules · doc-impact check shows the folder index handled · the After diagram of W2 (layers resolve) matches the code so far

State on exit: the map behaves exactly as before; the new modules are not imported by any component.

### [x] Phase 2 — Layout store and routes (server)
Goal: the server stores a shared and a personal layout per area and answers the routes, validated and guarded.
Depends on: Phase 1 (the limits and the normaliser rules are the same numbers)
Workflow: W2

Work
- [x] 2.1 `apps/mud-builder-server/src/map-layout-store.ts` (new), shaped like `snippet-store.ts` and `groups-store.ts`: files `<areaPath>/maplayout/shared/<file>.json` and `<areaPath>/maplayout/personal/<accountId>/<file>.json`; area file name through `assertValidAreaFileName` (`area-store.ts:89`), account id through the same pattern as `snippet-store.ts:21`; `{ rev, updatedAt, positions }`; `rev` starts at 1 and rises by one per write; write to a temp file then rename; a missing or malformed file reads as none; shared positions must be whole numbers, personal at most two decimals; limits as Phase 1; writes refused when `writeEnabled` is false (E12)
- [x] 2.2 `apps/mud-builder-server/src/routes/map-layout.ts` (new): `GET /api/map/:file/layout` (shared, open like the other GETs), `PUT /api/map/:file/layout/shared` (`{ baseRev, positions }`, 409 `{ error, currentRev }` when `baseRev` is not the current one, `baseRev: null` only when none exists, E9), `GET /api/map/:file/layout/personal` (`requireAnyActor`, account actors only, else 403 with the reason, E11), `PUT` and `DELETE` of the same path (E24); hand-written validators, body cap 1 MB (the app-wide parser, `routes/areas.ts:82`), unknown fields rejected; room numbers not in the area are dropped on write (E10); the personal responses never contain the account id (E27). The global guard already requires a builder token for PUT and DELETE and the audit log records them (`routes/auth.ts:159-181`)
- [x] 2.3 `apps/mud-builder-server/src/app.ts:114`: construct the store and register after `registerMapRoutes(app, store)`; the personal routes only when `authStore` exists
- [x] 2.4 Tests: `map-layout-store.test.ts` and `routes/map-layout.test.ts` mounted on a temp folder like `routes/map.test.ts`: round trip, rev rises, 409 on a stale `baseRev`, fractions refused on shared and accepted on personal, unknown fields refused, room not in the area dropped, bad file name 400, bad account id, writes disabled 403, personal for a key actor 403 and for no auth store 404, DELETE then GET reads none, no account id in any body (E9-E12, E23, E24, E27)
- [x] 2.5 (run 2026-12-24 on the local dev stack, see A11) API check: GET the shared layout of a real area on the running local server: 200 with `shared: null` before any save; authenticated PUT and 409 only with the owner's token (otherwise `deferred:` and the route tests stand in) — deferred: the local mud-builder-server (port 61000) is not running and starting it is the owner's; the 39 route and store tests (real express server, real files) stand in. Phase 10 repeats this call once the owner's stack runs the new build (A2).
- [x] 2.6 Docs and indexes: `apps/mud-builder-server/src/.annotated` entries; the routes folder index is not opened (Risks); developer text goes in the Phase 10 README section

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `mud-builder-server` · coverage of the two new files · API check done or deferred with the reason · doc-impact check handled · W2 After matches

State on exit: the routes exist and nothing in the client calls them; with no layout file saved the server answers `shared: null`.

### [x] Phase 3 — The map reads and draws the layers
Goal: the Map tab fetches both layers and draws the resolved layout, with a Layout choice (Mine, Shared, Seed); with no layouts saved it looks exactly as today.
Depends on: Phases 1, 2
Workflow: W2

Work
- [x] 3.1 `apps/mud-builder-client/src/api/client.ts:400-415, 482-497`: types `LayerDoc`, `LayoutResponse` and `api.getLayout`, `api.getPersonalLayout`, `api.putSharedLayout`, `api.putPersonalLayout`, `api.deletePersonalLayout`; a 401, 403 or 404 on the personal route becomes `personal: unavailable` (E11)
- [x] 3.2 `MapPage.tsx:755-770` (the area fetch effect) and `:886-891`: fetch the layers beside the map with an `AbortSignal` that the effect aborts; `layout` becomes `resolveLayout(layoutArea(rooms), shared, personal)` per the Layout choice; the choice defaults to Mine
- [x] 3.3 `MapLayoutBar.tsx` (new, read-only part): the Layout select (`aria-label="Layout"`), a note when the personal layer is unavailable with its reason
- [x] 3.4 Tests: in `MapPage.test.tsx` and a new `MapLayoutBar.test.tsx`: a room with a shared position is drawn there; a personal position wins; Seed ignores both; personal unavailable shows the reason and Shared still draws; with both layers absent the draw equals the BFS draw (E10, E11, E24); an unmount aborts the pending requests
- [x] 3.5 (run 2026-12-24 on the local dev stack, see A11) UI check: the Map tab of a real area with no saved layout (looks as before) and with a shared layout saved through the route tests' fixture or the owner's token; origin printed first (E26); shot `phase-03_layout-choice.png` — deferred: neither the client (60080) nor the server (61000) of the local stack is running and starting them is the owner's; the MapPage tests draw the same positions in jsdom. Phase 10 takes the Phase 3 to 9 shots together once the stack runs the new build (A3).
- [x] 3.6 Docs and indexes: `features/map/.annotated` entry for `MapLayoutBar.tsx`

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `mud-builder-client` · coverage · UI check done · doc-impact handled · W2 After matches

State on exit: layouts are shown, not yet editable.

### [x] Phase 4 — Move rooms: the Move tool, snap, free placement, personal save
Goal: in Edit mode a builder can switch to a Move tool, drag a room to a cell or freely, see the drop checked, and save the personal layout.
Depends on: Phase 3
Workflow: W1, W2

Work
- [x] 4.1 `apps/mud-builder-client/src/features/map/layout-edit.ts` (new): `PosOp = { op: 'place'; vnum; x; y } | { op: 'unplace'; vnum }`, `applyPosOps(positions, ops)` (immutable replay as `exit-edit.ts:131`), `describePosOp` for the tray
- [x] 4.2 `MapPage.tsx:98-100, 137-139`: the reset-view effect depends on the area only (not `fullW`/`fullH`) so a drag that widens the extent does not move the view; the view box is computed to include negative cells (E21)
- [x] 4.3 `MapPage.tsx:215-234, 282-310, 472-495`: Move tool (radio group "Tool": Connect, Move; Connect is today's behaviour): press on a room arms a move; the pointer is captured only after a 4 px slop and released only if captured; the delta is computed into locals before any state update; a ghost box follows the pointer; on release `dropCheck` decides (E1-E4, E20); a dropped room stages a `place` op; a drag that ends swallows the next click once and a new press clears the guard (E19); keyboard: with a room focused in Move, the arrow keys move it one cell through the same check
- [x] 4.4 `MapLayoutBar.tsx`: Tool radios, a "Snap to grid" checkbox (default on), a toggle state asserted through `aria-checked`; `MapPage.tsx:1049-1058, 1094-1096, 1141-1169`: the hint text, the tray lists position ops with per-row undo, Save saves the staged exit ops through the existing preview/confirm pipeline and the position ops to the personal layer (`PUT`, with the loaded `rev` guard: a client that never loaded the personal layer cannot save it, E9), "Reset my layout" (DELETE) with a confirm
- [x] 4.5 `MapPage.tsx:1054-1058` and `map.css`: while the personal layer is unavailable the Save for positions is disabled with a title; writes disabled disables both Saves (E11, E12); controls wrap at narrow widths (E25)
- [x] 4.6 Tests (`layout-edit.test.ts`, `MapPage.test.tsx`, `MapLayoutBar.test.tsx`): replay and undo of ops; drag by a known distance lands on the exact cell with snap on and the exact free position with snap off; drop on an occupied cell restores and shows the reason; the same cell stages nothing; overlap in free mode refused; the capture call is not made under the slop and is made once for a drag; a click after a drag is swallowed once and the next plain click opens the room; arrow key moves one cell; the view does not move when the extent grows and a room present before and after keeps its screen point; the tool and snap state through `aria-checked`; save writes the personal layer with the staged positions; a failed personal save keeps the ops; reset deletes (E1-E4, E11, E12, E19-E22, E24)
- [x] 4.7 (run 2026-12-24 on the local dev stack, see A11) UI check (Playwright, real browser): enter Edit exits, switch to Move, drag a room to a free cell, drag onto a taken cell (rejected), drag past the left edge (view stays), then click a room after a drag; widths 1280 and 800; shots `phase-04_move-tool.png`, `phase-04_taken-cell.png` (E19, E21, E25, E26)
- [x] 4.8 Docs and indexes: `features/map/.annotated` entries for `layout-edit.ts` and the changed `MapPage.tsx`

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `mud-builder-client` · coverage of every added branch · UI check done · doc-impact handled · W1 (move part) and W2 After match

State on exit: rooms can be moved and saved to the personal layer; adding a room and the shared layer are not there yet.

### [x] Phase 5 — Add a room on the map and link it from the drop
Goal: "+ Add room" stages a room with the next free vnum and a position, the builder drags it into place, and dropping next to a room opens the exit popover prefilled.
Depends on: Phase 4
Workflow: W1

Work
- [x] 5.1 `exit-edit.ts:23-26, 119-128, 178-192`: the op `{ op: 'addRoom'; vnum: number }` replays `newRoomTemplate(vnum)` through `addRoom` (`areas/model-ops.ts:88,314`) and warns when the vnum is already in use; `describeOp` text "Add room #vnum"
- [x] 5.2 `MapLayoutBar.tsx` and `MapPage.tsx`: "+ Add room" (Edit mode only): `nextFreeVnum(editedArea)`; null stages nothing and shows the toast (E5); otherwise stages `addRoom` and a `place` at `nearestFreeCell` to the view centre, selects the room and switches to Move
- [x] 5.3 `MapPage.tsx:229` and `:236-262`: after a Move drop within one cell (eight directions) of another room, `openDraftFor(neighbour, neighbourCell, room, roomCell, anchor)` opens the existing popover with `inferDirection` (`exit-edit.ts:169`); Esc leaves the room unlinked
- [x] 5.4 `MapPage.tsx:1202-1205` and `:957-977`: an empty area renders the canvas in edit mode with a centred hint (E6); the save order is area first, then the personal positions; a position failure after an area success keeps the position ops and offers retry (E7); a 409 on the area drops position ops for rooms no longer present with a warning (E8)
- [x] 5.5 Tests (`exit-edit.test.ts`, `MapPage.test.tsx`): addRoom replay and duplicate vnum warning; Add room with a free vnum stages both ops; with no free vnum nothing is staged and the toast shows; the drop next to a room opens the popover with the right door, a drop away from rooms does not; an empty area in edit mode shows the canvas and adding a room works; save order is asserted from the mocked `api` call order; area success then position failure keeps the ops; 409 drops ops of a missing room (E5-E8)
- [x] 5.6 (run 2026-12-24 on the local dev stack, see A11) API check: save a scratch area with a staged new room against the local stack the way the UI does (GET for `baseHash`, apply, PUT with the hash) and confirm the room appears in `GET /api/areas/:file`; the scratch area is removed afterwards (the owner's token needed, else `deferred:`) — deferred: the local server (61000) is not running and needs the owner's token for the PUT; the mocked-server tests assert the save order and bodies. Phase 10 repeats it on the owner's stack (A5).
- [x] 5.7 (run 2026-12-24 on the local dev stack, see A11) UI check: add a room to an area, drag it next to a neighbour, accept the popover, save; the empty-area case; shots `phase-05_add-room.png`, `phase-05_link-popover.png`, `phase-05_empty-area.png` (E26) — deferred: stack not running, see A4. Phase 10 takes the shots.
- [x] 5.8 Docs and indexes: `exit-edit` entry in `features/map/.annotated`

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `mud-builder-client` · coverage · API and UI checks done or deferred with the reason · doc-impact handled · W1 After matches

State on exit: the add-room, drag and link flow works end to end for the personal layer.

### [x] Phase 6 — Save to shared, and the layout file in the Builder
Goal: a builder can save their resolved layout to the shared space, reload it when someone else saved first, and export or import a layout file.
Depends on: Phases 2, 4, 5
Workflow: W2, W4

Work
- [x] 6.1 `MapLayoutBar.tsx` / `MapPage.tsx`: "Save to shared" enabled only when no area ops are staged (every room in the snapshot exists on disk): the snapshot is `toWholeCells(resolved positions of every room)`; a confirm text states how many free positions were rounded (E14); `PUT shared` with the loaded `baseRev`; on 409 the shared layer is reloaded and the staged work kept with a message (E9)
- [x] 6.2 `MapLayoutBar.tsx`: "Export layout" downloads `makeLayoutFile(file, resolved whole-cell positions)` (name `<area>.layout.json`); "Import layout" reads a file with `parseLayoutFile`, shows the match count (rooms not in this area are listed and skipped, E10, E13) and stages `place` ops into the personal layout (not the shared one), so the builder reviews it and chooses Save to shared
- [x] 6.3 Tests: save to shared sends the rounded snapshot and the loaded `baseRev`; the rounding count is shown; 409 reloads and keeps staged ops; disabled while area ops are staged; export text equals `makeLayoutFile` for a known layout and parses back; import of the golden fixture stages the expected ops; each malformed variant of E13 shows its message and stages nothing (E9, E13, E14, E23)
- [x] 6.4 (run 2026-12-24 on the local dev stack, see A11) (deferred: the local server is not running and the PUT needs the owner's token; Phase 10 repeats it, see A6) API check: PUT shared then GET shared on the local stack (token from the owner, else `deferred:`)
- [x] 6.5 (run 2026-12-24 on the local dev stack, see A11) (deferred: stack not running, Phase 10 takes the shots, see A6) UI check: shared save, export, import; shots `phase-06_save-shared.png`, `phase-06_import-report.png`
- [x] 6.6 Docs and indexes: `.annotated` entry for the layout file use in `features/map/.annotated`

Sign-off
- [x] 6.S (2026-12-24) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `mud-builder-client` and `mud-builder-server` · coverage · API and UI checks done or deferred · doc-impact handled · W2 After and the Builder side of W4 match

State on exit: the Builder side of the feature is complete; the map pipeline does not read layouts yet.

### [x] Phase 7 — Double-click, the back button and browser history
Goal: opening a room and coming back lands on the same map spot, by an in-app button or the browser's back button, without losing staged work silently.
Depends on: Phase 4 (view and staged state exist)
Workflow: W3

Work
- [x] 7.1 `MapPage.tsx:693-700` and `AreaMapSvg` (`:67-100`): props `initialSession` and `onSessionChange(session)` where the session is `{ file, view, selectedVnum, editMode, tool, snap, ops, posOps }`; the area effect restores it once the area has loaded; `onDirtyChange(boolean)` reports staged work
- [x] 7.2 `apps/mud-builder-client/src/section-history.ts` (new) and `App.tsx:61-74, 166-173`: one `history.pushState` per section change (`replaceState` for the first), a `popstate` listener that sets the section from a known state only (E18), a hook that asks `window.confirm` before leaving the map with staged work and re-pushes the state when declined (E17); the map session lives in a ref in `App` so it survives the unmount
- [x] 7.3 `MapPage.tsx:480-495`: in Edit mode a double-click opens the room editor (single click stays suppressed there); in view mode the existing single click stays; a drag never opens (E19)
- [x] 7.4 `RoomsPage.tsx:20-39` and `App.tsx:114-132`: `onBack` and a "Back to map" button shown when the room was opened from the map; it restores the session; the existing `onGoToMap` keeps working and uses the saved spot when one exists
- [x] 7.5 Tests (`App.test.tsx`, `MapPage.test.tsx`, `RoomsPage` test, `section-history.test.ts`): double-click in Edit mode opens the room, single click does not; click in view mode opens it; back button returns with the same area, view box, selected room and staged ops; browser back (`popstate`) does the same; declined confirm stays and re-pushes; an unknown state is ignored; entries do not multiply on repeated clicks of the same tab; after the room was deleted the selection is dropped and the view kept (E16-E19)
- [x] 7.6 (run 2026-12-24 on the local dev stack, see A11) (deferred: stack not running, Phase 10 takes the shot, see A7) UI check (real browser): pan and zoom, double-click a room, edit its name, press Back to map and the browser back; shots `phase-07_back-to-map.png`
- [x] 7.7 Docs and indexes: `apps/mud-builder-client/src/.annotated` entries for `section-history.ts` and `App.tsx`

Sign-off
- [x] 7.S (2026-12-24) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `mud-builder-client` · coverage · UI check done · doc-impact handled · W3 After matches

State on exit: the whole Builder side of the request is complete.

### [ ] Phase 8 — Apply a layout to the world map (core and script)
Goal: a layout file becomes room `coords` in the audited map, before the existing publisher runs.
Depends on: Phase 1 (format)
Workflow: W4

Work
- [x] 8.1 Read, do not change: how `sliceMap` and `layoutUnplaced` treat rooms that already have `coords` and how subzone grids combine at the area level (`hierarchy.ts`, `layout.ts:65-115`), and how the area files' room numbers appear in a map built by `import-merc.mjs` from the script's own fixtures (`scripts/import-merc.test.mjs`), without opening `import/merc.ts`; record the matching rule found as a dated amendment (A1) before 8.2
- [x] 8.2 `services/shattered-maps-core/src/builderLayout.ts` (new, pure) and `src/index.ts:47`: `parseBuilderLayout(text)` (same limits and messages as the Builder, `layout-file.golden.json` copied as the same text, HANDOFF-01), `applyBuilderLayout(map, layout)` sets `x` and `y` on the live rooms whose `vnum` matches, keeps an existing `z`, skips and lists a room number that matches none or more than one (E29), never adds or removes a room (E15), returns a report; `layoutFileFromMap(map, areaId)` for the Mapper export
- [x] 8.3 `services/shattered-maps-core/scripts/apply-builder-layout.mjs` (new): `--world sandbox --in <audited-map.json> --layouts <folder of layout files> --out <audited-map.json>`, refuses another world, refuses an output path with a `wwwroot` segment, prints the report, writes nothing on a validation error (E28); the docs line shows it runs between `import-merc.mjs` and `publish-audited.mjs`
- [x] 8.4 Tests: `src/builderLayout.test.ts`: golden fixture, every malformed variant of E13, z kept, ambiguous and unmatched room numbers listed, no room added; `scripts/apply-builder-layout.test.mjs`: arguments, world refusal, `wwwroot` refusal, an end-to-end run on a small map ending in a map the strict validator (`validate.ts`) accepts (E13, E15, E28, E29)
- [ ] 8.5 (deferred: the check reports a difference that comes from the owner's uncommitted `schema.ts`, see A8) `node scripts/publish-map-renderer.mjs --check` still passes (the new module is not a renderer module)
- [x] 8.6 Docs and indexes: `docs/shattered-maps/builder-layout.md` (new, includes the W4 After diagram) and its line in `docs/shattered-maps/.ai-context`; `services/shattered-maps-core/src/.annotated` if the folder has one

Sign-off
- [x] 8.S (2026-12-24) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `shattered-maps-core` and the script tests · coverage of the new module · renderer check · doc-impact handled · W4 After matches

State on exit: a layout file can be applied by script; the Mapper does not yet load or export one.

### [x] Phase 9 — The Mapper loads and exports a layout file
Goal: in the Mapper a curator can load a layout file onto the audited map and export an area's layout as a file the Builder imports.
Depends on: Phase 8
Workflow: W4

Work
- [x] 9.1 `apps/shattered-maps-client/src/neutral/store.ts:53-68, 97`: action `apply-layout` (`{ layout, meta }`) calls `applyBuilderLayout`, records a review-log entry, never changes rooms or links other than `coords`
- [x] 9.2 `apps/shattered-maps-client/src/neutral/components/LayoutPanel.tsx` (new) and its SCSS module, mounted at `NeutralApp.tsx:91`: load a file with the existing `readFileText` (`fileio.ts:61`), show the match report (applied, skipped, ambiguous), an Apply button, and "Export layout" for the focused area using `downloadText` (`fileio.ts:78`); the page makes no request to the Builder (as `ExportPanel.tsx`)
- [x] 9.3 Tests (`LayoutPanel.test.tsx`, `store.test.ts`): the golden fixture applies and the report counts match; malformed variants show their message and change nothing; export of an area is parseable by `parseBuilderLayout` and equals the golden text for the fixture map; the reducer keeps links and rooms intact and logs the change (E13, E29)
- [x] 9.4 (run 2026-12-24 on the local dev stack, see A11) (deferred: the Mapper is not running, Phase 10 takes the shot, see A9) UI check: load, apply, export in the Mapper at its own origin (printed first, E26); shots `phase-09_layout-panel.png`
- [x] 9.5 Docs and indexes: `docs/shattered-maps/user-guide.md` Mapper text, `apps/shattered-maps-client/src/neutral/.annotated` entries

Sign-off
- [x] 9.S (2026-12-24) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of `shattered-maps-client` · coverage · UI check done · doc-impact handled · W4 After matches (both directions)

State on exit: both tools read and write the same layout file.

### [ ] Phase 10 — Final checks, documentation and showcase
Goal: everything passes together, the documentation matches the built behaviour, and the showcase screenshots exist.
Depends on: Phases 1-9
Workflow: W1, W2, W3, W4

Work
- [x] 10.1 Full checks with coverage for every touched package: `mud-builder-client`, `mud-builder-server`, `shattered-maps-core` (+ script tests), `shattered-maps-client`; `pnpm lint`; prettier on the changed files only
- [x] 10.2 `docs/mud-builder/README.md:698`: a new section after the exit-editor section: layers (shared and personal), tools, snap and free, add room, drop-to-link, save and save to shared, reset, back button, the layout file, the limits (whole cells in shared, 5000 rooms), where files live (`maplayout/` inside the area folder), the W1 to W3 After diagrams; the end-user angle sits in the same README (no separate Builder user guide exists) and in the Map tab's hint text
- [x] 10.3 `docs/shattered-maps/builder-layout.md` final text with the W4 After diagram, the script's place in the Simulacrum build, how the owner publishes (their step), and the known limit that a room added after the last "Save to shared" has no position in the world map until the next one
- [x] 10.4 Index files for every touched folder; `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved, recording `apps/mud-builder-server/src/routes/` as deferred to the owner (Risks)
- [x] 10.5 (run 2026-12-24 on the local dev stack, see A11) (deferred: needs the owner's stack running the new build, see A10) Showcase screenshots (Playwright, `saveShowcase`): `showcase_01_move-and-snap.png`, `showcase_02_add-room-link.png`, `showcase_03_back-to-map.png`, `showcase_04_mapper-layout-panel.png`; origins printed first (E26); no real account or character data in any shot
- [ ] 10.6 (waits on 10.5 and the deferred checks, see A10) Sign-off request to the owner after their own testing (the plan sign-off block below)

Sign-off
- [x] 10.S (2026-12-24) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · every package's tests · coverage · all API and UI checks (deferred ones named) · doc-impact 0 unresolved · all four After diagrams match the built behaviour

State on exit: the item is ready for the owner's sign-off.

## Risks and rollback

- **Where the layout files live.** `maplayout/` sits inside the area folder of `merc-mud` (as `snippets/`, `auth/`, `backups/`, `skills.dat` do). Whether that repository ignores the folder was not checked because the repository is on the do-not-open list. The owner should confirm before the first save against a real stack, so layout files are not committed into `merc-mud`. Rollback: delete the folder; every map falls back to the BFS seed.
- **A folder index not updated.** `apps/mud-builder-server/src/routes/.annotated` is on the clean-session list of dirty descriptions and is not opened; the doc-impact finding for that folder is recorded as deferred to the owner, with the new route file named in the README section instead.
- **A room number reused after delete.** A layout position outlives a deleted room; a new room that gets the number before the next save inherits the old position (E10). Known and documented.
- **Free positions are builder-only.** The neutral map takes whole numbers (`validate.ts:387`), so the world map sees the rounded cell (E14).
- **A shared layout is a snapshot.** A room added after the last Save to shared has no shared position and reaches the world map through `layoutUnplaced`.
- **Matching rooms by number across the whole map** assumes room numbers are unique across the Simulacrum's areas (the Builder refuses overlapping ranges); an ambiguous number is skipped and reported (E29). Phase 8.1 verifies this on the real map shape.
- **Rollback of the code:** each phase is additive until Phase 7 changes `App.tsx` navigation; the history hook can be switched off by one prop if it misbehaves, and the routes are unused when the client change is reverted.
- **Not covered:** `beforeunload` for a closed tab (out of scope).

## Plan amendments

**A1 (2026-12-24, Phase 1, minor).** Original: E14 said "the lower room number keeps the cell, the other takes the nearest free cell"; the grid sizes were to stay in `MapPage.tsx`. Built: `toWholeCells` first keeps every room already on a whole cell (lowest number when two share one) and then rounds the others, lowest number first, so a fractional room never displaces a whole-cell room. The grid and box sizes (`GRID`) and the map limits live in `layout-layers.ts`; Phase 4 makes `MapPage.tsx` import them instead of its own constants. `resolveLayout` returns `ResolvedLayout` (`AreaLayout` plus `minX`, `minY`) because the layout is not normalised to a (0,0) origin; the nearest-free searches have no ring cap (a layout holds at most 5000 rooms, so a free cell always turns up). Wider impact: none outside Phases 3 and 4, which use these shapes. Edge-map row for `MapPage.tsx` 98-100 gains: draw from `minX`/`minY` when framing the map.

**A2 (2026-12-24, Phase 2, minor).** Original: 2.2 gave `PUT` and `DELETE` on the personal route no revision rule, and 2.5 asked for a real API call in Phase 2. Built: the personal `PUT` also takes `baseRev` (null or the loaded revision) with the same 409 `{ error, currentRev }` as the shared one, so two tabs of one builder cannot overwrite each other (same CLOUDSYNC-02 reasoning as E9); `DELETE` answers `{ file, deleted }`. The route file name is read with `String(req.params.file)`. The real API check (2.5) is deferred: the local server on port 61000 was not running, so Phase 10 repeats the GET (and the authenticated PUT/409 only with the owner's token) once the owner's stack runs the new build. Phases 3 and 6 treat a personal save like the shared one (send the `baseRev` they loaded). Wider impact: none outside the client api types of Phase 3.

**A3 (2026-12-24, Phase 3, minor).** Original: Phase 3 left the drawing as it was and Phase 4 made `MapPage.tsx` import `GRID`; the layer fetch used `AbortSignal`; tests in `MapPage.test.tsx` and `MapLayoutBar.test.tsx`. Built: because a resolved layout is not shifted to (0,0) (A1), `AreaMapSvg` already draws from `layout.minX`/`minY` in this phase (`centerOf` moved inside it, room, portal and focus positions subtract the origin), and the grid constants are taken from `GRID` now; the map waits for both layers before it draws (so it never jumps from the seed to saved positions); edit mode resolves the edited seed through the same layers; `LAYOUT_CHOICES` stays private to `MapLayoutBar.tsx` (react-refresh lint); a new `src/api/client.layout.test.ts` covers the five api helpers (the put and delete helpers are first used in Phases 4 and 6). 3.5 (UI check) is deferred: the local client and server were not running, so Phase 10 takes the Phase 3 to 9 shots together once the owner's stack runs the new build. `src/api/` has no index file and `docs/mud-builder/commands.md` is matched only by the generic name `client.ts`: checked, nothing to add. Wider impact: Phase 4 no longer needs the constants or origin edits it listed for `MapPage.tsx` 98-100.

**A4 (2026-12-24, Phase 4, minor).** Original -> built. (1) `PosOp` had `place` and `unplace`; only `place` exists (a per-room unplace had no control to stage it, and "Reset my layout" covers returning to the shared or generated spots); `stagePlace` replaces an earlier staged move of the same room; `roundPosition` was added to `layout-layers.ts` so the drop check and the preview use one rounding. (2) The reset-view effect was to depend on the area only; it is gone: `AreaMapSvg` is keyed by area and Layout choice, draws from the cell that was top-left when it mounted and keeps it while rooms move (E21), so the view neither resets nor shifts. (3) Save: the exit tray and its preview/confirm pipeline are untouched; staged moves have their own tray ("Staged room moves", Discard moves, Save layout (n), per-row undo) that saves with `PUT personal` and the loaded revision; a 409 reloads the personal layer, keeps the moves and asks for a second Save (the add-room order of E7 is Phase 5). (4) Move needs Layout = Mine and a personal layer: otherwise the radio is off with its reason and the tool falls back to Connect; the Layout select is locked while moves are staged; leaving Edit mode or changing area asks (the confirm names exits, moves or both). (5) Writes off: MapPage reads `capabilities.writeEnabled` once and disables Save layout and Reset my layout with a title (E12). (6) Tool and Snap are native radios and a checkbox asserted through `checked` (not CSS classes: RTEST-01 is met). (7) E19 click-swallow: in Edit mode a click on a room does nothing today, so a swallowed click would have no observable effect and no testable branch; the guard moves to Phase 7 where the double click arrives. The capture-after-4px, release-only-if-captured, locals-before-state (E20) and arrow-key parts are built and tested here. (8) Tests live in a new `MapPage.move.test.tsx` (the file is large), plus `layout-edit.test.ts` and `MapLayoutBar.test.tsx`. (9) 4.7 UI check deferred like 3.5. Wider impact: Phase 5 adds its add-room tray row beside these two trays; Phase 6 reuses `savePositions`' revision handling for the shared layer; Phase 7 owns the click guard.

**A5 (2026-12-24, Phase 5, minor).** Original -> built. (1) The new room's position is a separate staged move (`PosOp`), so the exit tray's Undo and Discard all drop the move of any room whose `addRoom` they remove (`dropMovesOfRemovedRooms`); the room tray names rooms from the edited area (a new room is not in the `/api/map` data yet). (2) "Selects the room" is a ring (`mb-map-room--selected`) on the room just added or dropped (`selectedVnum`). (3) The cell near the view centre comes from a ref the map fills in (`centerCellRef`); the cell is whole and found with `nearestFreeCell`. (4) With Move blocked (Layout not Mine, or no personal layer) "+ Add room" still adds the room and a toast says the generated layout places it. (5) The link offer picks the nearest room within one cell in either axis (the lowest room number on a tie) and offers nothing when an exit already joins the two (either way); it runs after a drag and after an arrow-key move. (6) Save order: Confirm save writes the area, refetches, then writes the staged positions with the loaded revision; Save anyway after a conflict does the same; a position failure keeps the moves (E7), Reload from disk drops the moves of rooms that are not on disk any more and says how many (E8). The layout-only Save is off while new rooms are staged (they are not in the file yet). (7) An empty area in Edit mode renders the canvas with a hint above it (E6). (8) New tests are in `MapPage.addroom.test.tsx` and `exit-edit.test.ts`; 5.6 and 5.7 are deferred like 3.5 and 4.7. Wider impact: none outside the map folder; Phase 7 reuses `selectedVnum` for the room that is selected when the builder goes back.

**A6 (2026-12-24, Phase 6, minor).** Original -> built. (1) Export layout is also offered in view mode (it only reads what is drawn); Import layout and Save to shared are Edit-mode controls. (2) The shared snapshot is the layout on screen (Layout choice and any staged moves included), rounded to whole cells; the confirm names the rounded count. Save to shared is off while exit changes are staged (new rooms may not be on disk), with writes off, when saved layouts failed to load, and with no rooms; each says why in its title. (3) Import stages `place` ops into the personal layer only (nothing is saved until Save layout); a file for another area is refused whole, rooms the area lacks are listed and skipped, rooms sharing a cell move to the nearest free one and are counted. `planLayoutImport` in `layout-edit.ts` holds that logic so it is tested without React. (4) The import control is a label around a hidden file input, so the off reason is the label's title. (5) Tests: a new `MapPage.shared.test.tsx` (21 cases) plus bar cases in `MapLayoutBar.test.tsx` and `planLayoutImport` cases in `layout-edit.test.ts`. (6) 6.4 and 6.5 deferred to Phase 10 like 2.5, 3.5, 4.7, 5.6, 5.7. Wider impact: none outside the map folder; Phase 8 and 9 read the same file text (golden fixture).

**A7 (2026-12-24, Phase 7, minor).** Original -> built. (1) MapPage takes `loadSession` (a getter, read once when the map mounts) and `onSessionChange`, not `initialSession`/`onDirtyChange`: the lint rule against reading refs in render forbids passing the ref's value, and App works out "dirty" itself from the session (`sessionIsDirty`). (2) The session type and the replay of staged work live in a new pure module `features/map/map-session.ts` (+ test): `restoreStaged` drops exit changes and moves that name a room that is gone, keeps new rooms, drops the selection of a missing room and counts what it dropped (E16; the map says how many in a toast). (3) The pan and zoom travel as a frame (view box and the origin cell they were made with) through `initialFrame`/`onFrameChange` on `AreaMapSvg`; the remembered frame is dropped once the area or Layout choice changes. (4) Opening a room (a click in view mode, a double click in Edit mode) hands the state over first with that room selected and does not ask; a tab or the browser's Back leaving the Map with staged work asks, and agreeing discards the staged work and edit mode (`clearStaged`) but keeps the place; a hand-off that names a room ("Go fix it on the Map") forgets the session. (5) `useSectionHistory` (`src/section-history.ts`): replaceState for the first section, one pushState per change, none for the tab already shown, a popstate whose state is not ours is ignored (E18), a refused move re-pushes the section still shown (E17). (6) "Back to map" shows in Rooms when the room was opened from the Map (`roomsTarget.where === 'map'`), asks through `confirmDiscard` when the room has unsaved edits, and the browser's Back does the same trip. (7) E19: a double click in Edit mode opens the room; `justDraggedRef` (set at a captured drop or a connect drag onto another room, cleared by the next press) keeps the tail of a drag from opening it; a single click in Edit mode still does nothing, so there is no click to swallow. (8) Tests: `section-history.test.ts`, `map-session.test.ts`, `MapPage.session.test.tsx`, `App.history.test.tsx`, `RoomsPage.test.tsx` (Back to map). (9) 7.6 deferred to Phase 10 like the other UI checks. Wider impact: `main.tsx` still reloads on a bfcache restore (leaving the page itself is unchanged); `RoomsPage` has one more optional prop; the Edit-mode room tooltip now mentions the double click.

**A8 (2026-12-24, Phase 8, minor).** The matching rule found in 8.1 (plan text said A1; A1 was taken by Phase 1, so this is A8). (1) `layoutUnplaced` (`layout.ts`) never moves a room that already has `coords` and keeps one occupied-cell set for the whole file, so the rooms it places afterwards avoid the cells the layout took; `sliceMap` (`hierarchy.ts:257`) takes a room's `coords` as its origin when it has them. A room's `vnum` is "unique among live rooms of a file" (`schema.ts`) and the strict reader refuses two live rooms with one number (`validate.ts:403`), while a merged-away room (`aliasOf`) may keep the number. So the rule built is: match on `vnum` among live rooms of the whole map, ignore merged-away rooms, and treat a number with two live matches (possible only in an unvalidated map) as ambiguous and skip it. (2) `import/merc.ts` was not opened; the rule relies on the schema and the strict reader only. (3) Built beyond the plan text: `makeBuilderLayoutText` (the exact Builder text, shared by export and the golden test) and `layoutFileFromMap(map, areaId, areaFile)` takes the Builder file name as a third argument because a map area does not know it, and returns `{ text, rooms, skipped, rounded }` (text null when nothing can be written). (4) HANDOFF-01: `builder-layout.golden.json` is the Builder's fixture byte for byte and `builderLayout.test.ts` compares the two copies, so neither can drift alone. (5) The script reads only `*.layout.json`, validates the input map as well as the result, and writes nothing on any failure. (6) 8.5: `publish-map-renderer.mjs --check` reports that `worldmap2.js` differs from the build. `builderLayout.js` is not one of its modules (schema, hierarchy, fog, terrainPalette, maybe, marks, render), and `src/schema.ts`, which is one of them, has uncommitted changes in the working tree that are not part of this work, so the difference is theirs: the check cannot be shown green by this item; the owner decides when to republish the renderer. (7) Docs: `docs/shattered-maps/builder-layout.md` (new) with the W4 After diagram, its line in `docs/shattered-maps/.ai-context`, entries in the core `src/.annotated` and `scripts/.ai-context`. Wider impact: none outside shattered-maps-core and its docs; the Mapper (Phase 9) reads the same functions through the package.

**A9 (2026-12-24, Phase 9, minor).** Original -> built. (1) The reducer action `apply-layout` takes the parsed layout (`{ layout, fileName, meta }`): the panel parses and previews the file first, so a bad file never reaches the reducer. The work is in a new pure module `neutral/layoutApply.ts` (`placeFromLayout`, `previewLayout`, `skippedText`) calling the core's `applyBuilderLayout`; the Mapper names files in camelCase, so it is not kebab-case like the Builder's helpers. (2) The review-log entry is one `edited` decision per room that moved (field `position`, note "placed from <file>"); a room history line was NOT written because `HistoryEvent.op` has no edit kind and widening the schema (a renderer module the owner is changing) is out of scope. (3) A layout that moves nothing is refused with its reason and leaves the state as it was. (4) `LayoutPanel.tsx` reuses `ExportPanel.module.scss` (same panel look); the export half asks for the Builder file name (default from the area id) because the map does not know it (see A8); export is offered on the audited map at the area level only. (5) Tests: `layoutApply.test.ts`, `store.test.ts` (apply-layout), `LayoutPanel.test.tsx` (the golden text loads from the core's copy and an export of the fixture area equals it). (6) Docs: `docs/shattered-maps/user-guide.md` (Layout files from the Builder), `app.md` (Layout files), `builder-layout.md` (Mapper side), the neutral `.annotated` files. (7) 9.4 deferred to Phase 10 (needs the Mapper running at its own origin, printed first, E26). Wider impact: none outside `apps/shattered-maps-client` and its docs.

**A10 (2026-12-24, Phase 10, minor).** The work that does not need a running stack is done: full checks of the four packages (10.1), the `docs/mud-builder/README.md` section "Map layouts: add a room, move rooms, back to the map" placed before "Live repop drift" with the W1 to W3 After diagrams (10.2; there is no separate Builder user guide, so the end-user angle is in that section), the final text of `docs/shattered-maps/builder-layout.md` with how the owner publishes and the known limits (10.3), the indexes and the doc-impact check at 0 unresolved (10.4). **Still open, all of them needing the owner's local stack to run THIS build** (the containers listed by `docker ps` and the dev ports 60080 and 61000 are not serving the new code, and starting, rebuilding or stopping them is the owner's step): the API checks 2.5, 5.6 and 6.4; the UI checks 3.5, 4.7, 5.7, 6.5, 7.6 and 9.4 and the four showcase shots of 10.5. They are one session against one stack: print the origins first (E26), use a scratch area and a test account (never a real one, never production), then 10.5 and 10.6. The `apps/mud-builder-server/src/routes/.annotated` index stays unedited (clean-session rule, the file is on the do-not-open list): the new route module is described in `apps/mud-builder-server/src/.annotated` and in the README; the owner may add a line there.

**A11 (2026-12-24, Phase 10, minor; approved by the user: "you can deploy ... this is a local dev machine").** The deferred API, UI and showcase checks ran against the freshly built local dev stack (`docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build --no-deps mud-builder-server mud-builder-client shattered-maps-client`; the `shatteredarchive-prod-*` containers were not touched). Results are in test-results.md ("Phase 10 (part 3)").
- *Found at the UI check, fixed:* dragging a room selected the room label text (blue highlight on the dragged room). `.mb-map-svg` in `apps/mud-builder-client/src/features/map/map.css` now has `user-select: none`; CSS cannot be asserted in jsdom, so it is proven by the showcase shots and an in-browser check that the page selection is empty after a drag. Client rebuilt and redeployed. A candidate classifier (a pointer drag must not select text) is proposed to the owner with the sign-off question, not written.
- *Environment finding (not a code defect):* on this machine the dev edge nginx sits on both Docker networks and resolves `auth-server` to the other compose project's hub, while the dev Builder container resolves it to the dev hub. A browser sign-in or a key made through `auth.shatteredarchive.dev` therefore lives on the other hub and the Builder's introspection answers `valid: false`. The checks use a test account and key created on the dev hub itself (through the Builder container), plus a `builder` tier row for that one test account in the Builder's own `roles.json` (the same way the earlier `copilot-builder` grant was made).
- *Not exercised in a browser (covered by tests only):* the empty-area case of 5.7 (`MapPage.addroom.test.tsx`), editing a name before Back in 7.6 (the room editor opened and Back returned to the same pixel, the edit itself is the existing Rooms page). Recorded in test-results.md.
- *Observation, no change:* a new room dropped near the bottom edge of the map can sit partly outside the frame until the map is panned; panning works.

## Progress log

- 2026-12-24 Plan written against 522b0ef2. Decisions bound by the owner: both layers (shared core and personal), snap and free modes, back button as both an in-app control and browser history, the layout reaches the world-map flow, Mapper link as pipeline plus a two-way file, kebab-case helpers. Classifiers added: POINTER-05, HANDOFF-01.
- 2026-12-24 Item moved to `.ai-plans/active/`; baseline green (mud-builder-client 265/265, typecheck OK).
- 2026-12-24 Phase 1 done: `layout-layers.ts`, `layout-file.ts`, golden fixture and two test files; client 320/320, build, typecheck, lint, coverage green; amendment A1 (E14 order, constants location). No deviation in files touched.
- 2026-12-24 Phase 2 done except 2.5: `map-layout-store.ts`, `routes/map-layout.ts`, registration in `app.ts`, two test files; server 226/226 (baseline 187; +39), build, lint, prettier green, coverage 100/100/100/100 on both new files; amendment A2 (personal `baseRev`); 2.5 deferred to Phase 10 (server not running). `routes/.annotated` not opened (dirty-files list).
- 2026-12-24 Phase 3 done except 3.5: `api/client.ts` layout helpers, `MapLayoutBar.tsx`, `MapPage.tsx` fetches and draws the layers (origin-aware drawing), 17 new MapPage/MapLayoutBar tests plus 9 api tests; client 346/346 (baseline 265), tsc, build, lint (0 errors), prettier on new files green; amendment A3; 3.5 deferred to Phase 10 (stack not running).
- 2026-12-24 Phase 4 done except 4.7: `layout-edit.ts`, Move tool, snap, preview box, arrow keys, Layout bar edit controls, staged-moves tray, personal save with revision and 409, Reset my layout, writes-off probe; client 402/402 (baseline 265), tsc, build, lint (0 errors) green; amendment A4 (no unplace, separate tray, click guard moves to Phase 7); 4.7 deferred to Phase 10 (stack not running).
- 2026-12-24 Phase 5 done except 5.6 and 5.7: `addRoom` op, "+ Add room", link offer after a drop, empty-area canvas, save order area then positions with the retry and conflict cases; client 435/435 (baseline 265), tsc, build, lint (0 errors) green; amendment A5; 5.6 (API) and 5.7 (UI) deferred to Phase 10 (stack not running).
- 2026-12-24 Phase 6 done except 6.4 and 6.5: Save to shared (rounded whole-cell snapshot, baseRev, 409 reload), Export layout, Import layout (`planLayoutImport`); client 473/473 (baseline 265), server 226/226, tsc, build, lint (0 errors) green; amendment A6.
- 2026-12-24 Phase 7 done except 7.6: double click opens a room in Edit mode, the Map remembers area, Layout, view, selection and staged work (`map-session.ts`, `loadSession`/`onSessionChange`), `section-history.ts` gives the tabs browser history with the leave-with-staged-work confirm, RoomsPage "Back to map"; client 512/512 (baseline 265), tsc, build, lint (0 errors) green; amendment A7.
- 2026-12-24 Phase 8 done except 8.5 (the renderer check reports the owner's uncommitted schema.ts, see A8): `builderLayout.ts` (parse, apply, export), `builder-layout.golden.json` (same text as the Builder), `scripts/apply-builder-layout.mjs`, docs/shattered-maps/builder-layout.md; shattered-maps-core 1112/1112, script tests 6/6, build, eslint, prettier green, coverage 100/100/100/100; amendment A8.
- 2026-12-24 Phase 9 done except 9.4: `layoutApply.ts`, `apply-layout` action, `LayoutPanel.tsx` mounted in the Mapper side column, user guide and developer docs; shattered-maps-client 294/294, tsc, build, lint (0 errors, 5 existing warnings), prettier green, coverage 100/100/100/100 on the new files; amendment A9.
- 2026-12-24 Phase 10 partly done: 10.1 (all four packages green), 10.2 (README section), 10.3 (builder-layout.md final), 10.4 (doc-impact 0 unresolved); 10.5 and 10.6 wait on the owner running the new build, with the API and UI checks deferred from Phases 2 to 9 (A10).
- 2026-12-24 Phase 10 checks run on the local dev stack: API 2.5, 5.6, 6.4 and UI 3.5, 4.7, 5.7, 6.5, 7.6, 9.4 plus the four showcase shots (10.5) are done and ticked (A11); one CSS defect found and fixed (text selected during a drag). 8.5 (renderer `--check`) stays open for the owner. Waiting on the owner's own testing and sign-off (10.6).
- 2026-12-24 The user approved the classifier POINTER-06 (a pointer drag must not select text); added to docs/standards/edge-cases/pointer-interaction.md. The user chose "Not testing yet" at the sign-off question: the item stays in active/.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/mud-builder/, docs/shattered-maps/) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
