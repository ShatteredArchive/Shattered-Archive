# Tech plan: Map editor: bring the viewer features of the web game client and the C# map page (pan, zoom and the rest that apply)

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-25
Standards: `docs/standards/typescript.md` (Formatting and lint, Naming and layout incl. the Shattered-Maps section, Types and nullability, Errors, Async and state, Testing), `docs/standards/scss.md` (Formatting and lint, Naming and layout) · Data classification: internal
Edge-case catalog: `docs/standards/edge-cases/` files `pointer-interaction.md` (POINTER), `theming-dark-mode.md` (TH), `search-filters.md` (FILTER), `shared-workspace-packages.md` (WSPKG), `map-legend.md` (LEGEND), `react-component-tests.md` (RTEST), `persisted-settings-and-defaults.md` (SETTINGS), `overlay-layout.md` (OVERLAY), `world-map-identity.md` (MAPID), `test-environments.md` (TESTENV) · Classifiers added (user-approved 2026-12-25): POINTER-07, POINTER-08, MARKUP-01 (new file `injected-markup.md`, approved during Phase 2) (in `pointer-interaction.md`)

## Goal
On the editor page a person can pan the picture (drag on the empty sheet, arrow keys), zoom it (wheel around the pointer, buttons, keys) and fit it; change floor with the keyboard and see the other floors faintly behind; click stairs and exits that leave the area to go there and see the selected room's tangled exits traced; search room titles over the loaded map and open an area from a picture of its continent; and all of it is drawn on the dark picture theme the C# page and the game client use. Arranging by drag still works: a drag on an empty sheet pans, a drag that starts on a movable box or room arranges. The geometry of pan and zoom lives once, in `shattered-maps-core`, and the game client uses that copy.

## Out of scope
Everything in `scope.md` "Out of scope" (player position, fog, route and Walk, quest guidance, cloud backup, the phone app, the C# page itself, server routes and permissions, 2.5D and 3D themes, realistic layouts). Also: two-finger pinch zoom (the buttons and the wheel cover zoom; a touch screen pans by one finger), a labels toggle, a theme toggle (dark everywhere, owner's answer), a renderer change (the renderer already has `theme`, `ghosts`, `trace`, `align` and `data-bounds`, so the C# bundle is not republished), search through the server's `/api/world-map/search` (the map is already in the page).

## Workflows (before and after)

### W1 — A pointer or key on the picture        changed by: Phases 2, 4, 5
Before  (entry: `SliceView.tsx:264-275`, the picture div with `onPointerDown={press}`, `onClick={click}`; `SliceView.module.scss:47-53`, a scrolling box)
```mermaid
flowchart TD
  A["Pointer down on the picture (SliceView.tsx:270)"] --> B{"Arrange on and a movable thing under the pointer? (press, :165)"}
  B -->|"yes"| C["Drag past 4 px shows a ghost outline and drops on a whole cell (:186-209)"]
  B -->|"no"| D["Nothing happens: the picture is a scrolling box (scss :51)"]
  D --> E["Scroll bars or the page wheel move the view"]
  A --> F["Click selects a room, opens an area or continent box (click, :150-161)"]
  F --> G["Double click opens the room (open, :215)"]
```
After
```mermaid
flowchart TD
  A["Pointer down on the viewport"] --> B{"Arrange on and a movable thing under the pointer?"}
  B -->|"yes"| C["Arrange drag as before - CHANGED: cells are counted at the zoomed scale"]
  B -->|"no"| D["NEW: a pending pan"]
  D -->|"moves past 4 px"| E["NEW: capture the pointer and pan the stage"]
  D -->|"released under 4 px"| F["Click as before: select a room, open a box"]
  E -->|"released"| G["NEW: the click that ends the drag is swallowed once"]
  F --> H["NEW: a stairs arrow or an exit that leaves the area goes to its room"]
  F --> I["NEW: a ghost floor click chooses that floor"]
  W["NEW: wheel over the viewport"] --> X["NEW: zoom around the pointer, the page does not scroll"]
  K["NEW: a key on the focused viewport"] --> L["NEW: arrows pan, plus and minus zoom, Home fits, PageUp and PageDown change floor"]
  K --> M["NEW: keys typed in a field or with Ctrl, Alt or Meta are left alone"]
```

### W2 — Finding a place to look at        changed by: Phases 5, 6, 7
Before  (entry: `ZoomControl.tsx` levels and `SliceView.tsx:316-347`, the list of continents or areas under the picture)
```mermaid
flowchart TD
  A["Open a map"] --> B["The first continent's picture (NeutralApp.tsx, defaultFocus)"]
  B --> C["Pick an area from the buttons under the picture (SliceView.tsx:316)"]
  B --> D["Or press a level in the zoom row (ZoomControl.tsx)"]
  C --> E["Pick a floor button, a room button, or click a room"]
  E --> F["Zoom to a room (double click or the arrow button)"]
```
After
```mermaid
flowchart TD
  A["Open a map"] --> B["The first continent's picture"]
  B --> C["Pick an area from the buttons under the picture (as before)"]
  B --> D["NEW: type part of a room title in the search box"]
  D --> E["NEW: results grouped by continent and area with counts, cut at 500 with the true total"]
  E -->|"choose an area"| F["NEW: that area opens on the floor holding most matches, matches ringed"]
  E -->|"choose a room"| G["NEW: its subzone and floor open and the room is selected"]
  F --> H["NEW: Back to start returns to where the first search began"]
  G --> H
  B --> I["NEW: Areas panel with a List and a Map switch"]
  I -->|"Map"| J["NEW: the continent as a picture that pans and zooms, a box opens its area"]
  I -->|"List"| K["NEW: continent headings with area buttons"]
  B --> L["NEW: a stairs arrow or an exit that leaves the area opens its room"]
```

## Standards applied
- **TypeScript / TSX** (`docs/standards/typescript.md`): new modules in `src/neutral/` are camelCase helpers (`panZoom.ts`, `usePanZoom.ts`, `viewSettings.ts`, `goto.ts`, `find.ts`), components are PascalCase files with one SCSS module each (Shattered-Maps section); the geometry file in core is camelCase like its neighbours. Types: no new `any` in production code, storage payloads narrowed from `unknown`. Errors: a storage read or write fails safe (`try`/`catch`, fall back to the default, one fixed `console.warn` with no values). Async and state: the wheel listener and any window listener are removed on unmount, and a test proves no handler runs after unmount. Testing: co-located tests asserting observable behaviour, every added branch.
- **SCSS** (`docs/standards/scss.md`): one module per component, a palette variable block at the top, `color-scheme: dark` on the root surface (the stylesheet that holds the picture already declares its palette), no hard-coded colours outside the variable block; the picture sheet is a fixed island (TH-11), so its colours are its own variables.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/viewport.ts` (new) | - | - | the pan/zoom geometry moved from the game client (`View`, `Size`, `Point`, `Rect`, `MIN_SCALE`, `MAX_SCALE`, `IDENTITY`, `OPENING`, `clampScale`, `panBy`, `zoomAt`, `fit`, `centerOn`, `PlaceInput`, `placeView`) | 1 |
| `services/shattered-maps-core/src/viewport.test.ts` (new) | - | - | the cases of the game client's `viewport.test.ts` lines 27-157, moved | 1 |
| `services/shattered-maps-core/src/index.ts` | 14-15 | `export * from './render.js';` | `export * from './viewport.js';` (a duplicate name fails the build; `Point` and `Rect` of `continentLayout.ts:69-71` are not exported from the index) | 1 |
| `services/shattered-maps-core/src/.annotated` | - | - | entry for `viewport.ts` | 1 |
| `apps/game-client/src/features/worldmap/viewport.ts` | 1-151 | `export const MIN_SCALE` | `git mv` to `roomDots.ts`; keeps lines 96-151 only (`polygonCenter`, `polygonDot`, `MAX_DOTS`, `MIN_DOT_CONFIDENCE`, `Dot`, `floorLabel`, `floorName`) | 1 |
| `apps/game-client/src/features/worldmap/viewport.test.ts` | 159-229 | `describe('polygonCenter'` | `git mv` to `roomDots.test.ts`; keeps these cases | 1 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 85-97 | `} from '../features/worldmap/viewport';` | the geometry names come from the core, the dot and floor names from `roomDots` | 1 |
| `apps/game-client/src/components/WorldMapWindow.test.tsx` | 7 | `import { MIN_SCALE, polygonCenter }` | import from the two new places | 1 |
| `apps/game-client/src/components/MapContinentView.tsx` | 13 | `import { IDENTITY, fit, panBy, zoomAt` | import from the core (the file has uncommitted edits by the owner: touch the import line only) | 1 |
| `apps/game-client/src/components/MapContinentView.test.tsx` | 9 | `import { fit }` | import from the core | 1 |
| `apps/game-client/src/features/worldmap/.ai-context`, `apps/game-client/src/components/.annotated` | - | - | what moved and where | 1 |
| `apps/shattered-maps-client/src/neutral/panZoom.ts` (+ `.test.ts`) (new) | - | - | pure: `wheelFactor`, `keyAction`, `contentRect`, `anchorOffset` | 2 |
| `apps/shattered-maps-client/src/neutral/usePanZoom.ts` (+ `.test.tsx`) (new) | - | - | the hook: pose, non-passive wheel, press/move/up, click guard, fit, zoom, refit on a new view, anchor on a redraw | 2 |
| `apps/shattered-maps-client/src/neutral/components/PanZoomButtons.tsx` (+ test, + `styles/PanZoomButtons.module.scss`) (new) | - | - | zoom in, zoom out, Fit | 2 |
| `apps/shattered-maps-client/src/neutral/components/SliceView.tsx` | 1-7 | imports | the hook, the buttons, `buildIndex` | 2 |
| same | 22-37 | `export interface SliceViewProps` | new props: `matches`, `onGoTo`, `settings` | 4, 5, 6 |
| same | 112-115 | `const svg = useMemo(` | `theme: 'dark'`, `align: 'slice'`, `ghosts`, `trace` | 3, 4, 5 |
| same | 131-142 | `root.querySelectorAll('[data-room]')` | also mark `data-match` on the rooms a search found | 6 |
| same | 150-161 | `const click = (event: MouseEvent` | the click guard; `[data-offpage-to]`, `[data-stairs-to]`, `[data-ghost-floor]` before the room | 2, 4, 5 |
| same | 163-214 | `const press = (event: ReactPointerEvent` | says whether it claimed the press, so the pan does not start | 2 |
| same | 227-276 | `className={styles.picture}` | viewport and stage, focusable, keys | 2 |
| same | 248-256 | `className={styles.floors}` | "Other floors" select beside the floor buttons | 4 |
| same | 291-304 | `className={styles.legend}` | rows for the exit trace and the search ring, each only while drawn | 5, 6 |
| `apps/shattered-maps-client/src/styles/SliceView.module.scss` | 45-99 | `.picture {` | `.viewport` and `.stage`; the dark sheet; strokes tuned for it | 2, 3 |
| same | 185-189 | `.picture[data-arranging='true']` | cursor and touch rules move to the viewport | 2 |
| `apps/shattered-maps-client/src/neutral/viewSettings.ts` (+ test) (new) | - | - | `shatteredmaps.view` key: other floors, finder style | 4, 7 |
| `apps/shattered-maps-client/src/neutral/goto.ts` (+ test) (new) | - | - | where a room lives: subzone focus and floor | 5 |
| `apps/shattered-maps-client/src/neutral/store.ts` (+ `store.test.ts`) | 91-93, 291-296 | `| { type: 'focus'`, `case 'focus':` | new action `go-to` (focus, floor, selection in one step) | 5 |
| `apps/shattered-maps-client/src/neutral/find.ts` (+ test) (new) | - | - | title index, search, grouping, cap and total | 6 |
| `apps/shattered-maps-client/src/neutral/components/FindPanel.tsx` (+ test, + scss) (new) | - | - | search box, results, Back to start | 6 |
| `apps/shattered-maps-client/src/neutral/components/AreaFinder.tsx` (+ test, + scss) (new) | - | - | List and Map switch | 7 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.tsx` | 100, 115-150 | `<ZoomControl`, `<div className={styles.map}>` | the find bar, the matches state, `onGoTo` | 5, 6, 7 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.test.tsx`, `SliceView.test.tsx`, `SliceView.arrange.test.tsx` | - | `closest('div')` picture helper | the picture is now inside a viewport and a stage | 2 |
| `apps/shattered-maps-client/src/neutral/.annotated`, `neutral/components/.annotated` | - | - | entries for each new file | each phase |
| `C:/Projects/Shattered-AI/tools/browser-test/map-editor-view-check.mjs`, `map-editor-view-showcase.mjs` (new, sibling repo) | - | - | the real-browser checks and the final shots | 2-8 |
| `docs/shattered-maps/app.md` | 79-102, 207-213 | `## The neutral viewer`, `## Known limits` | viewing, finding, settings, tests | 2-8 |
| `docs/shattered-maps/user-guide.md` | 18-45 and a new section | `## Zooming`, `## Reading the picture` | moving around the picture, floors, links, finding, the area finder | 2-8 |
| `docs/shattered-maps/surfaces.md` | 114, 159-161 | `features/worldmap/viewport.ts` | the geometry's new home | 1 |
| `docs/shattered-maps/locating.md` | 44 | `viewport.ts` (`polygonDot`) | now `roomDots.ts` | 1 |
| `docs/shattered-maps/finding-and-browsing.md` | 105-120 | `## Website` | the Mapper as a fourth surface | 6, 7 |
| `docs/shattered-maps/legend.md` | 55 and the Mapper column | `The Mapper legend` | trace and search-ring rows, dark theme | 3, 5, 6 |

Documentation impact of the Edit map (`node scripts/check-doc-impact.mjs --files ...`, 2026-12-25): 20 docs name a changed file and 6 folder indexes. Each is an Edit-map row above, or recorded in `test-results.md` as "checked, still accurate" in the phase that changes the file: `docs/game-client.md`, `room-popup.md`, `route-guide.md`, `worlds.md` (they name `WorldMapWindow.tsx`, whose behaviour does not change), and the docs that matched the file name `viewport.ts` in prose only (`docs/copilot/client.md`, `docs/game/simulacrum-admin.md`, `docs/themes/*`, `docs/superpowers/*`, `docs/standards/edge-cases/map-legend.md`, `overlay-layout.md`, `README.md`, `.claude/skills/tech-plan/SKILL.md`), each opened in Phase 1 and either fixed or recorded.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | POINTER-01 | a press on a room that stays under 4 px, then release | the pointer is not captured; the click reaches the room (selects it); a drag past 4 px captures once | P2: hook test (capture call counted), real-browser click after plain press and after a drag |
| E2 | POINTER-01 | a drag ends and a click arrives | that one click is swallowed; a new press clears the guard; a drag that ends with no click does not swallow the next real click | P2: hook test with both orders |
| E3 | POINTER-02 | dragging by a known distance | the stage moves by exactly that distance (delta taken before the state updater) | P2: hook test asserting the exact offset |
| E4 | POINTER-03 | the wheel over the viewport | zoom changes, the picture point under the pointer does not move, the page does not scroll; the listener is non-passive and removed on unmount | P2: hook test (dispatch a `wheel` event, assert `defaultPrevented`, the point and the removal); browser script asserts `scrollY` unchanged |
| E5 | POINTER-04 | the picture is redrawn from different content while open (an arrange move shifts the frame, a data refresh, a selection that adds a trace) | a tile or box present in both pictures stays at the same screen point at the same zoom; a new focus refits; a floor change keeps the view (the frame is the slice's) | P2 and P4: hook test with a redraw that moves the origin, SliceView test on floor change; browser run with rooms visible before and after |
| E6 | POINTER-05 | an arrange drop while the picture is zoomed or panned | the cell under the pointer is the cell the item lands on; occupied, overlap, out of bounds and unchanged are still refused as before | P2: arrange tests repeated at scale 0.5 and 2 and after a pan |
| E7 | POINTER-06 | a drag on the picture | no text is selected (`user-select: none` on the viewport); the room lists beside it stay selectable | P2: browser script asserts `getSelection().toString()` is empty after a pan and an arrange drag; screenshot mid-drag |
| E8 | POINTER-07 | a press while Arrange is on, then off | on: a press on a movable thing arranges and never pans, a press on the empty sheet pans and never arranges; off: every press pans past 4 px and a plain click selects; one gesture never does both | P2: four-press matrix in `SliceView.arrange.test.tsx`; browser drag of each |
| E9 | POINTER-08 | arrow, plus, minus, Home, PageUp, PageDown typed in the search box, the other-floors select or a button, or with Ctrl, Alt or Meta held | no pan, zoom or floor change, and `preventDefault` is not called; with the focus on the viewport the action happens and `preventDefault` is called; Ctrl plus (browser zoom) and Alt Left (back) are untouched | P2: `panZoom.test.ts` key table; P6: input test in `FindPanel.test.tsx` |
| E10 | - | a wheel event with `deltaMode` lines or pages (a mouse in Firefox), a very large delta, `deltaY` 0, a Ctrl wheel (a pinch on a trackpad) | the factor is normalised, one event never zooms past the limits, a zero delta changes nothing, a Ctrl wheel zooms like a wheel | P2: `panZoom.test.ts` |
| E11 | - | Fit on a picture or a box with no size (jsdom, a hidden panel), a picture with no `data-bounds` | the identity view, no `NaN` in the transform; the whole svg size is the fallback | P2: `panZoom.test.ts`, hook test |
| E12 | - | zoom at the limits, repeated clicks, `+` held | stops at 0.02 and 6, buttons disable at the limit, the picture point under the pointer or the middle does not drift | P1: moved geometry tests; P2: button test |
| E13 | MARKUP-01 (added by this item, 2026-12-25) | a pan or zoom with a 352-room area (the largest real area) | the svg is not redrawn (CSS transform only), and React is handed one `{ __html }` object per drawing, so it does not set the markup again either (A4) | P2: hook test spying on `renderSvg`; browser run with an invented 352-room area |
| E14 | - | floors: 18 on one subzone, one floor, none placed | PageUp and PageDown clamp at the ends and do nothing with fewer than two floors; no floor control with none | P4: SliceView test |
| E15 | - | other floors with too many rooms (`data-ghosts="skipped"`) | the picture shows no ghosts and says so in words | P4: SliceView test with a fixture over the ghost cap (invented) |
| E16 | SETTINGS-01, -02 | the stored view setting | only a value that differs from the default is written (strict, structural compare); garbage, a wrong type or an unknown value reads as the default; a failed write or read never throws | P4: `viewSettings.test.ts` |
| E17 | SETTINGS-03 | the setting changes while the page runs | the live value is rebuilt from the stored one, so it equals what a reload gives; resetting to the default removes the key | P4: `viewSettings.test.ts` and a SliceView test |
| E18 | - | a stairs arrow or exit points at a room that is not in the map or is an alias | nothing moves; a notice says the room is not in this map | P5: `goto.test.ts`, SliceView test |
| E19 | - | a stairs arrow to another floor of the same subzone, another subzone, another area | same subzone: the floor changes and the room is selected; another subzone or area: that subzone opens on the room's floor and the room is selected, in one reducer step (focus, floor, selection) | P5: `store.test.ts`, `goto.test.ts`, NeutralApp test |
| E20 | - | the selected room is not on the drawn floor, has no tangled exit, or the level is a continent | no trace is asked for or drawn; no blank or error | P5: SliceView test |
| E21 | LEGEND-02 | the exit trace and the search ring appear and go | each legend row shows only while its mark is in the picture and goes when it does (a redraw from a picture with a mark to one without) | P5 and P6: SliceView legend tests |
| E22 | FILTER-03 | more matches than the cap, or a query that matches areas as well as rooms | the list is cut at 500 rooms and says "Showing 500 of N"; places (continents, areas by name) come first, at most 20 with the count of the rest | P6: `find.test.ts`, `FindPanel.test.tsx` |
| E23 | - | a query under 2 characters, over 100, empty, only spaces, regex characters (`(`, `[`, `*`, `\`), upper and lower case, accents | under 2 gives a hint and no results; over 100 is cut to 100 with a word; regex characters are literal; the match ignores case; no exception | P6: `find.test.ts` |
| E24 | - | search over the full map (30,000 invented rooms) | one pass, results grouped, no per-room button beyond the cap, the typed text is applied after the next frame (not per keystroke render of 500 buttons) | P6: `find.test.ts` with a generated map, `FindPanel.test.tsx` |
| E25 | - | the map changes under an active search (an edit, Replace from source, switching the audited and candidates view) | the results are worked out again against the new map; a ring for a room that is gone disappears; the world switch remounts and starts clean | P6: NeutralApp test |
| E26 | - | Back to start | hidden until a first search or area-finder step; returns the focus, floor and selected room of before the first step; following a stairs arrow or exit is not a step; a focus that no longer exists falls back to the default focus with a notice | P6: `FindPanel.test.tsx`, NeutralApp test |
| E27 | - | Escape | an arrange drag in progress is cancelled first (as today); else the search rings clear; Escape never changes the zoom | P2 and P6: tests |
| E28 | - | the area finder on a continent whose areas have no placement, a map with one continent, a map with more than one (World) | the picture is not drawn for an unplaced continent and the list says why; World is offered only when more than one continent exists; a box click opens the area | P7: `AreaFinder.test.tsx` |
| E29 | SETTINGS-01 | the List or Map choice | stored only when the switch is pressed, never on open | P7: `AreaFinder.test.tsx` |
| E30 | TH-01 | a results list, the area list or the room list overflows | its scrollbar follows the dark surface (`color-scheme: dark` on the module root) | P3, P6, P7: browser screenshot with enough content to overflow |
| E31 | TH-02, TH-04 | the search input and the other-floors select | native control and popup follow the dark scheme; placeholder, selection and caret legible | P4 and P6: computed `color-scheme` and a screenshot (the select popup cannot be photographed headless: assert the scheme, as A3 of the worlds item did) |
| E32 | TH-03, TH-08 | hover, focus-visible, active, disabled and selected states of the buttons, the viewport, the search results and the picture's rooms and boxes | every state differs from the resting one and keeps AA contrast on the dark sheet (3:1 for strokes) | P2, P3, P6, P7: a script that forces each state and prints the contrast numbers, plus screenshots |
| E33 | TH-11 | the picture sheet is a fixed island | its fill and its text come from the same fixed variables set on the island; the controls around it follow the page | P3: stylesheet test, screenshot |
| E34 | WSPKG-01 | geometry moves into `shattered-maps-core`, which a Vite browser build and a jest project import | no duplicate export, the core builds, each consumer builds, the Vite bundle holds `zoomAt` from the core, a test in each consumer imports it with no prior build, `pnpm check:manifests` passes | P1 |
| E35 | - | the C# bundle and the other surfaces | `node scripts/publish-map-renderer.mjs --check` prints the same as before the plan (the bundle lists its modules and `viewport.ts` is not one); the game client's own tests pass with their assertions unchanged | P1 and P8 |
| E36 | RTEST-01 | a state (pressed, open, selected) is read through a CSS-module class | tests assert an attribute, text or role (`aria-pressed`, `data-*`), never `styles.x` | every phase: reviewed in the tests |
| E37 | - | accessibility | the viewport is focusable with a name that tells the keys; every button has a label; keyboard users still reach everything through the lists and the zoom row | P2 and P8: `jest-axe` is not in the repo, so a role and label test plus `lib/a11y.mjs` in the browser script |
| E38 | - | data classification | no real DSL or Simulacrum name in a fixture, a doc, a screenshot or a log line; the browser scripts use the invented golden map and generated rooms | P8: the scan of changed files, as in the worlds item |
| E39 | TESTENV-01 | the browser scripts | dev origins only (`*.shatteredarchive.dev`), no production origin, asserted at the top of each script | P2-P8 |
| E40 | - | two zoom meanings (levels versus the picture) | the new buttons say "Zoom the picture in", "Zoom the picture out" and "Fit"; the level row keeps its names; the user guide separates the two | P2 and P8: label tests, doc |
| E41 | - | touch | the viewport has `touch-action: none` so one finger pans; the page still scrolls outside it; no pinch | P2: stylesheet test, browser run with touch emulation |
| E42 | - | partial deploy and rollback | client-only change; a stored view key left behind by a rollback is ignored | P8: noted in the risks |

Classifiers not applicable (silence is not allowed):
- POINTER-05: applies only to the existing arrange drop; E6 re-proves it under zoom.
- TH-05 (live theme switch): the editor has one fixed dark theme and no switch. TH-06, TH-07 (token layers and literal rewrites): no theme system in this package. TH-09 (audit across a client's surfaces): the maps client has one themed surface set and no skins; E32 and E33 cover its surfaces. TH-10: text and fill of the island come from the same variables (E33). TH-12: no window edits a theme.
- SETTINGS-06 (never set versus emptied), -07, -08, -09, -10: no empty-string settings, rebuilt rows, editable lists or layers here. SETTINGS-04, -05: no server write route and no migration. SETTINGS-11: the stored values are display preferences, not unsaved work for a document, so they are not per world (the drafts already are).
- OVERLAY-01: the results and area panels set their own height limit and scroll (covered inside E30); OVERLAY-02 (portals): none used; OVERLAY-03 (windows that appear by themselves): none; OVERLAY-04 (a field keeps the keyboard): there is no main input beside the panel; E9 covers keys typed in the field.
- MAPID-01 to MAPID-04 and MAPID-06 to MAPID-22: about player tracking, locating, routes and identity; the editor does none. MAPID-05 (a client filter over a paged result): the search runs over the whole map in the page, not over pages.
- FILTER-01, -02: no server filter and no numeric field. LEGEND-01: the renderer's mark list is unchanged (no new mark id); the new rows are viewer-added (E21).
- TESTENV-02 to -05: no certificate, pre-filled connection, device state or request interception beyond the existing scripted answers.

## Verification toolbox
- Core: `pnpm --filter @shatteredarchive/shattered-maps-core build` (this is also its type-check: it has no `typecheck` or `lint` script), `pnpm --filter @shatteredarchive/shattered-maps-core test`, `pnpm --filter @shatteredarchive/shattered-maps-core test --coverage --collectCoverageFrom=src/viewport.ts`; lint: `bash -c 'cd /c/Projects/ShatteredArchive/services/shattered-maps-core && pnpm exec eslint src/viewport.ts src/viewport.test.ts --max-warnings=0'`.
- Editor client: `pnpm --filter @shatteredarchive/shattered-maps-client build`, `... typecheck`, `... lint`, `... test`, and `... test --coverage --collectCoverageFrom=<the changed files>` (no `--` before the flags).
- Game client (Phase 1 and Phase 8): `pnpm typecheck` (root, covers it), `pnpm exec eslint <changed files>`, `pnpm --filter @shatteredarchive/game-client test` with the suites `WorldMapWindow`, `MapContinentView`, `roomDots` first, then the whole package once at the end of Phase 1 and again in Phase 8; `pnpm --filter @shatteredarchive/game-client build` (Vite) once in Phase 1 for WSPKG-01.
- Repo: `pnpm check:manifests`, `pnpm test:guards`, `node scripts/publish-map-renderer.mjs --check` (before Phase 1 and after Phases 1 and 8, output compared), `node scripts/check-doc-impact.mjs <item folder>`.
- Real browser: rebuild the dev client with the documented command `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build --no-deps shattered-maps-client` (the user's stack; the page is `https://map-editor.shatteredarchive.dev/`), then `node C:/Projects/Shattered-AI/tools/browser-test/map-editor-view-check.mjs` (scripted answers, the invented golden map and a generated invented 352-room area; shots to `screenshots/incremental/phase-NN_<name>.png`). Final shots with `saveShowcase(page, 'map-editor-view', ...)` from `lib/showcase.mjs`.
- No API call: no endpoint changes.

## Phases

### [x] Phase 1 — Move the pan/zoom geometry into the core
Goal:        one tested copy of the geometry in `shattered-maps-core`, used by the game client, with no change in behaviour anywhere
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 `services/shattered-maps-core/src/viewport.ts` (new): the geometry of `apps/game-client/src/features/worldmap/viewport.ts` lines 1-94, unchanged in behaviour; the header comment says "no DOM and no React" — amended: see A1
- [x] 1.2 `services/shattered-maps-core/src/index.ts:15`: add `export * from './viewport.js';` (a duplicate export name would fail the build)
- [x] 1.3 `services/shattered-maps-core/src/viewport.test.ts` (new): the cases of the game client's `viewport.test.ts` lines 27-157 moved as they are, plus one that `zoomAt` is reachable from the package index (E12, E34)
- [x] 1.4 game client: `git mv features/worldmap/viewport.ts roomDots.ts` and keep lines 96-151 only; `git mv viewport.test.ts roomDots.test.ts` and keep lines 159-229
- [x] 1.5 game client imports: `WorldMapWindow.tsx:85-97`, `WorldMapWindow.test.tsx:7`, `MapContinentView.tsx:13` (owner has uncommitted edits in it: the import line only), `MapContinentView.test.tsx:9`; any other importer found by `grep -rn "worldmap/viewport"` is amended in — amended: see A2
- [x] 1.6 Tests: core `viewport.test.ts`; the game client's `roomDots.test.ts`, `WorldMapWindow.test.tsx`, `MapContinentView.test.tsx` with their assertions unchanged; E34 proof: core build, game-client Vite build and a grep of its output for the code, `pnpm check:manifests`, one game-client test importing the geometry through the jest mapper with no prior core build
- [x] 1.7 E35: `node scripts/publish-map-renderer.mjs --check` run before the first edit and after, outputs identical
- [x] 1.8 Docs and indexes: `.annotated` of core `src` (viewport.ts) and the game client's `features/worldmap/.ai-context` and `components/.annotated`; `docs/shattered-maps/surfaces.md:114,159-161` and `locating.md:44` name the new homes; every other doc that matched `viewport.ts` in the doc-impact run is opened and fixed or recorded; no end-user effect (a refactor)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-25): core build, lint, tests with coverage of `viewport.ts`; game-client typecheck, lint of the changed files, the three suites and then the whole package, Vite build; client untouched but its suite run once; check:manifests; the renderer `--check` output unchanged; doc-impact 0 unresolved; the completion gate's `ui` kind for the game-client JSX files answered with the existing map-window showcase script if one exists, else with `OVERRIDE ui: import lines only, no rendered change`

State on exit: the geometry lives in the core and the game client works as before. The editor does not use it yet.

### [x] Phase 2 — Pan and zoom the picture
Goal:        the editor's picture pans by drag and keys, zooms by wheel, buttons and keys, and fits; an empty sheet pans while a movable thing still arranges
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `neutral/panZoom.ts` (new): `wheelFactor(deltaY, deltaMode)`, `keyAction(event)` (the key table of E9 and the floor keys of Phase 4, returns `null` for a field, a modifier or an unknown key), `contentRect(svg)` (`data-bounds`, else the svg's width and height), `anchorOffset(before, after)` for E5
- [x] 2.2 `neutral/usePanZoom.ts` (new hook): the pose, the non-passive wheel listener with cleanup, press and move and up with the 4 px slope and capture only past it, the click guard (E1, E2, E3), fit, zoom about the middle, refit when the view key changes, the anchor on a redraw (E5)
- [x] 2.3 `neutral/components/PanZoomButtons.tsx` (+ `styles/PanZoomButtons.module.scss`) (new): "Zoom the picture in", "Zoom the picture out", "Fit", disabled at the limits (E12, E40)
- [x] 2.4 `SliceView.tsx:264-275`: the picture div becomes a focusable viewport (name tells the keys) holding a stage; `press` (`:165`) reports whether it claimed the press so the pan does not start (E8); `click` (`:150`) honours the guard; the arrange drag keeps `scaleOf`, which reads the transformed rectangle (E6)
- [x] 2.5 `SliceView.module.scss:45-99, 185-189`: `.picture` becomes `.viewport` (fixed height, `overflow: hidden`, `touch-action: none`, `user-select: none`, grab and grabbing cursors, a visible focus ring) and `.stage` (`transform-origin: 0 0`); the `:global` rules for rooms and boxes stay
- [x] 2.6 Tests: `panZoom.test.ts` (E9, E10, E11), `usePanZoom.test.tsx` (E1-E5, E12, E13, unmount removes the listener), `PanZoomButtons.test.tsx` (labels, disabled at limits), `SliceView.arrange.test.tsx` (the four-press matrix E8, scale 0.5 and 2 and after a pan E6, Escape E27), `SliceView.test.tsx` and `NeutralApp.test.tsx` updated for the new structure (the `picture()` helper); states asserted through attributes, roles and text, never a CSS-module class (E36); the viewport has a role and a name and every button a label (E37); every added branch covered
- [x] 2.7 UI check: `map-editor-view-check.mjs` (new; it asserts a `*.shatteredarchive.dev` origin first, E39, and runs `lib/a11y.mjs` on the page, E37): wheel zoom, drag pan, click a room after a drag and after a plain press (E1, E2), the page does not scroll (E4), no text selected after a pan and after an arrange drag (E7), Arrange on: drag the sheet pans and drag a box shows the ghost (E8), touch emulation pans (E41), an invented 352-room area stays responsive (E13); hover, focus and disabled states with contrast numbers (E32); shots `phase-02_pan-zoom.png`, `phase-02_arrange-and-pan.png` — amended: see A5
- [x] 2.8 Docs and indexes: `neutral/.annotated` and `neutral/components/.annotated` entries; `docs/shattered-maps/app.md` (Viewing: the stage, the gesture rule, the keys); `user-guide.md` ("Moving around the picture", and a line separating level zoom from picture zoom)

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-25): client build, typecheck, lint, all tests, coverage of the changed and new files, UI check done and shots looked at, core and game-client suites unchanged, doc-impact 0 unresolved, the W1 After diagram (pan, wheel and key rows, claimed press) matches the code

State on exit: pan, zoom, fit and keys work on every level (world to room) and arranging still works. The picture is still the light sheet, floors have no keys yet, and there is no search or finder.

### [x] Phase 3 — The dark picture theme
Goal:        the editor draws its pictures on the dark theme the C# page and the game client use, with every state legible
Depends on:  Phase 2
Workflow:    none

Work
- [x] 3.1 `SliceView.tsx:113`: pass `theme: 'dark'` to `renderSvg` (the only call in the editor)
- [x] 3.2 `SliceView.module.scss`: the sheet is a fixed island, `$sheet: #17191d` (the renderer's label halo) in the palette block; hover, selected and review strokes (`#1d4ed8`, `#2e7d32`, `#ef6c00`, `#b71c1c` today, written for a light sheet) get dark-sheet values with 3:1 contrast against the sheet (E32, E33); `color-scheme: dark` on the root of the module
- [x] 3.3 Tests: a SliceView test that the drawing is the dark palette (a label's `fill` is the renderer's dark label colour) at world, continent, subzone and room levels; a stylesheet test that the sheet colour and the label halo colour are the same variable (E33)
- [x] 3.4 UI check: shots of every level and of every state on the dark sheet (resting, hover, selected, accepted, edited, rejected, gap, conflict, chips, legend) with the contrast numbers printed (E32), the room list's scrollbar (E30), focus-visible on the viewport: `phase-03_dark-area.png`, `phase-03_dark-states.png`, `phase-03_dark-continent.png`, plus `phase-03_dark-list.png` (the room list; amended: A7)
- [x] 3.5 Docs and indexes: `docs/shattered-maps/legend.md` (the Mapper's picture is dark), `app.md` (the island rule), `user-guide.md` if it describes the sheet's colour, `.annotated` entry for `SliceView.tsx`

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-25): client build, typecheck, lint, all tests, coverage of the changed code, shots looked at, doc-impact 0 unresolved

State on exit: dark picture everywhere in the editor. Floors, links, search and the finder do not exist yet.

### [x] Phase 4 — Floors: keys, other floors, ghost click
Goal:        PageUp and PageDown change floor, the floors above and below show faintly behind the drawn one (a stored choice), and a click on a faint floor chooses it
Depends on:  Phase 3
Workflow:    W1

Work
- [x] 4.1 `neutral/viewSettings.ts` (new): the `shatteredmaps.view` key, `floors: 'this' | 'near' | 'all'` (default `'near'`, the game client's default), maps to `ghosts` 0, 2 and 8; writes only a value that differs from the default, strict compare, garbage reads as the default, fail-safe (E16, E17)
- [x] 4.2 `SliceView.tsx:112-115, 248-256`: `align: 'slice'` and `ghosts` in the `renderSvg` options (non-room levels), an "Other floors" select beside the floor buttons (This floor only, Nearby floors (2 up and down), All floors), a note when the renderer reports `data-ghosts="skipped"` (E15)
- [x] 4.3 `SliceView.tsx:150` and the key table: PageUp and PageDown move to the next or previous floor, clamped, nothing with fewer than two floors (E14); a click on `[data-ghost-floor]` chooses that floor
- [x] 4.4 Tests: `viewSettings.test.ts` (E16, E17), SliceView tests (the option reaches `renderSvg`, a ghost click chooses its floor, keys clamp, the skipped note, the view does not move on a floor change E5, the select's states), `panZoom.test.ts` floor keys
- [x] 4.5 UI check: an invented multi-floor area: ghost floors visible, PageUp and PageDown, the select focused with its computed `color-scheme` (E31), the view unchanged across a floor change (E5): `phase-04_other-floors.png`
- [x] 4.6 Docs and indexes: `app.md` (floors, the stored setting), `user-guide.md` (floors and the setting), `.annotated` entries

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-25): client build, typecheck, lint, all tests, coverage, UI check, doc-impact 0 unresolved, the W1 After diagram's floor rows match

State on exit: floors work as in the game client's window. Links, search and the finder do not exist yet.

### [x] Phase 5 — Clickable links and the exit trace
Goal:        a stairs arrow or an exit that leaves the area opens its room, and the selected room's tangled exits are traced
Depends on:  Phase 4
Workflow:    W1, W2

Work
- [x] 5.1 `neutral/goto.ts` (new): `placeOf(map, roomId)` returns the subzone focus and the floor of a live room, `null` for an unknown room or an alias (E18)
- [x] 5.2 `neutral/store.ts:91-93, 291-296`: a `go-to` action (focus on the subzone, the floor, the room selected, in one step); `store.test.ts` covers it and that the other actions are unchanged (E19)
- [x] 5.3 `SliceView.tsx:150-161`: `[data-offpage-to]` and `[data-stairs-to]` call `onGoTo(roomId)`; precedence as the game client: exit, ghost floor, stairs, room; `NeutralApp.tsx` handles `onGoTo` (a missing room becomes the notice of E18)
- [x] 5.4 `SliceView.tsx:112-115, 291-304`: `trace: selectedRoom` when that room is on the drawn floor (E20); a legend row for the trace shown only while `data-trace=` is in the picture (E21; amended: see A9)
- [x] 5.5 Tests: `goto.test.ts`, `store.test.ts`, SliceView tests with an invented tangled-exit room and a stairs room, the legend row coming and going (E21), NeutralApp test for the whole click-to-room flow
- [x] 5.6 UI check: click a stairs arrow and an off-page exit in the browser, select a tangled room and see its trace and its legend row, select another and see them go: `phase-05_links-and-trace.png`
- [x] 5.7 Docs and indexes: `legend.md` (the Mapper's trace row), `app.md`, `user-guide.md` (links in the picture), `.annotated` entries

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-25): client build, typecheck, lint, all tests, coverage, UI check, doc-impact 0 unresolved, the W1 and W2 After diagrams' link rows match

State on exit: links and trace work. There is no search and no area finder yet.

### [x] Phase 6 — Room search over the loaded map
Goal:        a search box finds rooms, areas and continents by name in the loaded map, opens the choice with the matches ringed, and Back to start returns
Depends on:  Phase 5
Workflow:    W2

Work
- [x] 6.1 `neutral/find.ts` (new): a lower-cased title index per map, `search(index, query)` with the 2 to 100 character rule, case-insensitive literal match, alias rooms left out, places (continents and areas by name, at most 20 with the count of the rest) above rooms, rooms grouped by continent then area (alphabetical, a count per area), cut at 500 with the true total (E22, E23, E24)
- [x] 6.2 `neutral/components/FindPanel.tsx` (+ `styles/FindPanel.module.scss`) (new): the input (label, placeholder, `role="search"`), the grouped results with their own height limit and dark scrollbar (E30, OVERLAY-01), the cut note, "no match" text, choosing an area (`go-to` on its subzone, the floor with most matches) or a room (`go-to` and select), Back to start (E26), Escape clears the rings (E27), focus returns to the viewport after a choice
- [x] 6.3 `NeutralApp.tsx:100,115-150`: the find bar above the picture; the `matches` set lives here and goes to `SliceView` as a prop; the search is recomputed when the map changes (E25)
- [x] 6.4 `SliceView.tsx:131-142, 291-304` and the stylesheet: `data-match` set by the same effect that sets `data-selected`, a ring on the dark sheet, a legend row "blue ring: matches your search" only while a ringed room is drawn (E21)
- [x] 6.5 Tests: `find.test.ts` (E22-E24 with a generated 30,000-room invented map), `FindPanel.test.tsx` (typing, results, cut note, choices, Back to start rules, keys typed in the input do nothing to the picture E9, Escape), SliceView ring and legend tests, NeutralApp flow (E25, E26)
- [x] 6.6 UI check: search in the browser, choose an area, see the ring and the floor, choose a room, Back to start; input states and placeholder, selection and caret legible (E31, E32): `phase-06_search.png`, `phase-06_search-results.png`
- [x] 6.7 Docs and indexes: `finding-and-browsing.md` (the Mapper as a fourth surface and what differs: no server, no fog), `legend.md`, `app.md`, `user-guide.md` ("Finding a room"), `.annotated` entries

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-25): client build, typecheck, lint, all tests, coverage, UI check, doc-impact 0 unresolved, the W2 After diagram's search rows match

State on exit: search works. The area finder does not exist yet.

### [x] Phase 7 — The picture-based area finder
Goal:        an Areas panel with a List and a Map switch opens an area from the plain list or from a picture of its continent
Depends on:  Phase 6
Workflow:    W2

Work
- [x] 7.1 `neutral/viewSettings.ts`: `finder: 'list' | 'map'` (default `'list'`), written only when the switch is pressed (E29)
- [x] 7.2 `neutral/components/AreaFinder.tsx` (+ `styles/AreaFinder.module.scss`) (new): List (continent headings with area buttons and counts, areas with no rooms last), Map (a continent select, World first when more than one continent exists, the continent picture on the dark theme in its own pan and zoom stage with `PanZoomButtons`, a box click opens the area, the current area marked), a continent with no placed area says so and shows the list (E28); its own scrollbar and states (E30, E32)
- [x] 7.3 `NeutralApp.tsx`: an "Areas" button in the find bar opens the panel; choosing an area uses the same `go-to` path and is a Back to start step (E26)
- [x] 7.4 Tests: `AreaFinder.test.tsx` (E28, E29, a box click, the unplaced continent, World only with more than one continent, the stage's own view independent of the main picture), `viewSettings.test.ts`, NeutralApp flow
- [x] 7.5 UI check: the Areas panel on List and on Map, switching, a box click opening an area, the panel's scroll and states: `phase-07_area-finder-list.png`, `phase-07_area-finder-map.png`
- [x] 7.6 Docs and indexes: `finding-and-browsing.md`, `app.md`, `user-guide.md` ("Finding an area"), `.annotated` entries

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-25): client build, typecheck, lint, all tests, coverage, UI check, doc-impact 0 unresolved, the W2 After diagram's finder rows match

State on exit: all six feature groups exist. Final checks, the diagrams in the docs and the showcase shots remain.

### [x] Phase 8 — Final checks, documentation and showcase
Goal:        everything green with coverage for every touched package, the docs true to the code, the final shots taken
Depends on:  Phases 1-7
Workflow:    W1, W2

Work
- [x] 8.1 Full checks with coverage: core (build, lint, tests), client (build, typecheck, lint, tests, coverage of every new and changed file), game client (typecheck, lint of changed files, the whole package, Vite build), `pnpm check:manifests`, `pnpm test:guards`, `node scripts/publish-map-renderer.mjs --check` compared with the output before Phase 1 (E35)
- [x] 8.2 Documentation sweep: the W1 and W2 After diagrams copied (corrected to the built behaviour) into `docs/shattered-maps/app.md`; `surfaces.md` gets the Mapper's row in the feature comparison; `user-guide.md` and `legend.md` read against the finished page; every backticked name in the changed docs checked against the code; `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved and its summary line is recorded
- [x] 8.3 E38 scan: no real area, room or account name in the changed docs, fixtures, scripts and shots (invented names only)
- [x] 8.4 Showcase shots with `saveShowcase` (feature `map-editor-view`) from the invented golden map and a generated area: pan and zoom on an area, other floors behind, search results with the ring, the area finder on Map, a dark continent; copied to `screenshots/showcase/showcase_NN_<name>.png` and looked at; no `phase-*` file in `showcase/`
- [x] 8.5 E42 (partial deploy and rollback): the risks section is read against the built change (a client-only change plus the geometry move; a stored `shatteredmaps.view` key left by a rollback is ignored). Owner steps written down as deferred: look at the real DSL and Simulacrum maps on the page after the dev client is rebuilt (no screenshot of the DSL map is ever kept), judge the feel at the real sizes (the largest area has 352 rooms), and the sign-off

Sign-off
- [x] 8.S Final state recorded in test-results.md (2026-12-25): the full results and coverage per package, the list of changed files, the two screenshot lists kept apart (incremental, git-ignored; showcase, shipped)

State on exit: complete, awaiting the owner's testing and sign-off.

### [x] Phase 9 — Which mode a drag is in (added after the owner's own test, 2026-12-25)
Goal:        the owner can see whether a drag pans or arranges, and why Arrange is not offered
Depends on:  Phases 2 and 8
Workflow:    W1

Work
- [x] 9.1 Finding (owner, from a screenshot of a signed-out visit at a room): pan, zoom and the rest "feel good", but "I'm not sure how to trigger the arrangement, clicking objects don't appear to cause them to move and I don't see any icons indicating pan versus arrange". Cause: Arrange was off (it was also disabled: "Sign in to arrange the map." and the room view has nothing to move), and nothing in the picture said which mode a drag was in.
- [x] 9.2 `ArrangeBar.tsx` and its stylesheet: a mode pill (a mark and words, not colour alone): Pan mode, Arrange mode, Pan only; `SliceView.module.scss`: while `data-arranging`, the viewport's edge takes the accent and a movable box or room shows the `move` cursor.
- [x] 9.3 Tests: `ArrangeBar.test.tsx` (the four states of the pill, the reason beside Pan only, the two stylesheet rules); browser: pill, edge colour (3:1 against the sheet), cursors (`pointer` while panning, `move` over a box while arranging, `grab` on the sheet), shot `phase-09_arrange-mode.png`.
- [x] 9.4 Docs: `user-guide.md` ("Arranging the map by hand": the pill, the reasons, sign in), `app.md` ("Arranging by hand").

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-12-25)

State on exit: complete; awaiting the owner's testing and sign-off.

### [x] Phase 10 — A drag moves one room, and drops say they snap (added after the owner's second test, 2026-12-26)
Goal:        at an area a drag moves the room pressed (not the whole subzone), a switch moves the whole subzone, and the bar says drops snap to whole cells
Depends on:  Phase 9
Workflow:    W1

Work
- [x] 10.1 Finding (owner): "arrange appears to be dragging the zone around, rather than dragging tiles around, it's also not clear how to switch between snap to grid and free modes". Cause: `targetOf` mapped a press at an area to the room's SUBZONE (the block); there is no free mode: the shared map keeps whole cells (`snap` in `arrange.ts`, integers in the server validators and the layout file), free two-decimal positions exist only in the Builder's personal layout layers.
- [x] 10.2 `arrangeDrag.ts`: `ArrangeGrain` (`room` | `zone`) and `targetOf(map, focus, element, grain = 'zone')`; at an area `room` returns the room. `SliceView.tsx`: `arrange.grain`. `NeutralApp.tsx`: `grain` state, default `room`, passed to the bar and the picture; the sentence names what a drag moves. `ArrangeBar.tsx` (+ scss): a "Drag moves: One room / Whole subzone" switch at an area while arranging, and a "Snaps to whole cells" chip whose title says why there is no free placement.
- [x] 10.3 Tests: `arrangeDrag.test.ts` (grain at an area, other levels unchanged), `SliceView.arrange.test.tsx` (one room at an area), `ArrangeBar.test.tsx` (the switch: pressed states, click, hidden at other levels / off / nothing to move / seed shown; the snap chip and its title), `NeutralApp.test.tsx` (default One room moves one room and leaves its neighbour; Whole subzone moves every room; no switch at a subzone or continent). Browser (`map-editor-view-check.mjs`): at an area, one room moves to a whole cell and its neighbour and the floor above stay, then Whole subzone moves every room and floor together, with the chip visible.
- [x] 10.4 Docs: `app.md` ("Arranging by hand": table row, the grain paragraph, no free mode), `user-guide.md` ("Arranging the map by hand"), `neutral/.annotated` (`/arrangeDrag.ts`).
- [x] 10.6 Finding (owner, yes to "re-frame after a far move?"): the cause was not a missing re-frame. `anchorOffset` measured how far the picture moved on the FIRST tile in both drawings, which was the room just dragged, so the view followed it and left the rest behind. Now it takes the shift most tiles share (`panZoom.ts`); `panZoom.test.ts` (three cases: the dragged first tile, a frame that shifted, a tie); browser: an unmoved room stays at the same place in the window after a drop and the dropped room is inside it. `app.md` ("A new picture fits; the same one keeps the view"), `.annotated`.
- [ ] 10.5 deferred: owner decision whether a FREE (in-between) placement mode is wanted in the Mapper at all. It would change the stored shape (integers in `validators.ts` and the golden fixture, the layout file, the renderer) and belongs with the personal layout layers of the Stream A item; not built here.

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md (2026-12-26)

State on exit: complete except 10.5 (a decision); awaiting the owner's testing and sign-off.

### [x] Phase 11 — A draft keeps the changes, not the whole map (added after the owner's third test, 2026-12-26)
Goal:        moving a room on a map far larger than the browser's storage keeps the unsaved work as a small draft, with no red "would not keep a copy" notice
Depends on:  Phase 10
Workflow:    W1

Work
- [x] 11.1 Finding (owner): "When I move a room in the zone, I see this red banner: The browser would not keep a copy of your unsaved changes". Cause: `flushDraft` stored `s.audited` (the whole map) in localStorage; the DSL map is about 30 MB (24,358 rooms) and the browser keeps a few.
- [x] 11.2 `service/mapPatch.ts` (new): `diffMap(base, next)` (what is new or different, by id, with each level's own fields only; `{ ok: false }` for a removal or re-parent, which the editor never makes), `applyPatch(base, patch)` (a new map, `null` when a parent is missing), `isEmptyPatch`. The base's index is cached per map object.
- [x] 11.3 `service/draft.ts`: `Draft` is `WholeDraft` (version 1, still read) or `PatchDraft` (version 2); `draftMap(draft, base)` (validated); `draftFileText(draft, base)` (a map file on its own revision, the changes themselves for an older one); a version 2 draft is never the one-world editor's legacy draft. `serviceState.tsx`: `flushDraft` writes the patch against `baseline.audited` (the whole map only when `diffMap` says not expressible), `restoreDraft` puts it on `baseline.audited` and says "no longer fit the shared map" when it cannot, `downloadDraft` passes the base only for a draft of the current revision.
- [x] 11.4 Tests: `mapPatch.test.ts` (empty diff, moved room, placed area and continent, renamed subzone and changed link, additions of every kind, stamp set and cleared, removal and re-parent not expressible, round trip through JSON, field dropped, empty patch, three missing-parent cases, typed link changed / unchanged / removed); `draft.test.ts` (patch draft round trip, far smaller than the map, no map without its base or on a map it does not fit, an invalid result, not a legacy draft, download forms, offer, damaged version 2 drafts); `serviceState.test.tsx` (version 2 written and restored, whole-map fallback, a patch that no longer fits, download on the current and an older revision). Browser (`map-editor-view-check.mjs`): a map of 7.8 million characters that the browser's storage refuses; moving one room keeps a version 2 draft under 100,000 characters and shows no red notice.
- [x] 11.5 Docs: `app.md` (the bridge paragraph), `map-editor-server.md` (client contract paragraph), `user-guide.md` (unsaved work), `neutral/.annotated` (`/service/draft.ts`).

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (2026-12-26)

State on exit: complete; the draft of a large map is small and restorable. A draft made on an older revision downloads as the changes, not as a map file (documented).

### [x] Phase 12 — Back after an exit that leaves the picture (added after the owner's third test, 2026-12-26)
Goal:        after an exit chip, the "Leaving this page" list or a room-panel link takes the viewer to another picture, Back to start returns to where they were working
Depends on:  Phase 11
Workflow:    W1

Work
- [x] 12.1 Finding (owner): "when I click on it it properly goes to the althainian coast. Once clicked on, there's no clear way to go back to the previous zone I was working on - no back button". Cause: E26 said following an exit is not a step, so `go-to` from the picture never recorded an origin. amended: see A13.
- [x] 12.2 `NeutralApp.tsx`: `goTo(roomId, how)` records the origin (`remember()`) when the destination's subzone is not on the breadcrumb of the current focus, then dispatches `go-to` (picture exits) or `focus` (room-panel links). Stairs and links inside the same picture stay out of it; a room that is not in the map goes nowhere and records nothing.
- [x] 12.3 Tests (`NeutralApp.test.tsx`): an exit that leaves the picture offers Back to start and it returns to the Fields (replaces "does not count following an exit"); a room-panel link in the same subzone leaves nothing, one to another area does and Back returns; a room that is not in the map records nothing. Browser (`map-editor-view-check.mjs`): a stairs arrow shows no Back to start; the exit chip to the other area shows it beside Areas, and pressing it shows the Tower Keep again.
- [x] 12.4 Docs: `app.md` (Choosing paragraph and the flow), `finding-and-browsing.md` (the Mapper's Back to start), `user-guide.md`, `neutral/.annotated` (`/components/FindPanel.tsx`).

Sign-off
- [x] 12.S Exit gate verified and recorded in test-results.md (2026-12-26)

State on exit: complete.

## Risks and rollback
- **Pan against arrange** is the one interaction that can break existing work (arranging is the editor's newest feature). It is decided at press (E8) and proven both in tests and with a real drag; the four-press matrix is a required test.
- **The picture's structure changes** (a scrolling div becomes viewport and stage): the three SliceView and NeutralApp test files use `closest('div')` to find the picture and are updated in Phase 2; any other consumer of the markup is found by search before the edit.
- **The game client files**: `MapContinentView.tsx` has uncommitted edits by the owner; Phase 1 touches its import line only and does not stage, revert or reformat anything else. The geometry move changes imports, not behaviour; the existing suites run with their assertions unchanged.
- **The C# bundle** is not touched (no renderer change; `--check` output compared before and after).
- **Responsiveness at real sizes**: the largest area has 352 rooms (DSL) and a subzone has up to 18 floors; pan and zoom are CSS transforms and the svg is not redrawn (E13). Ghost floors can multiply the drawn rooms; the renderer already skips them past its cap (E15). Search over 24,358 rooms is one pass per query (E24). These are checked with invented data of those sizes, and the owner's look at the real maps is a deferred step.
- **Data**: the real DSL map must not appear in any screenshot, fixture or plan (E38).
- **Rollback**: client-only apart from the geometry move. Revert the editor files and the game-client imports together with the core move; a `shatteredmaps.view` key left in a browser is read as a stored preference by nothing and ignored. No server, route, storage-shape or deploy change.

## Plan amendments

- **A1 (2026-12-25, Phase 1, minor)** Original: the core's `viewport.ts` keeps the names `Point` and `Rect`. Found: `continentLayout.ts:69-71` exports `Point` (a tuple) and `Rect` (`x,y,w,h`) and `index.ts` re-exports that file, so a second `export *` of the same names would not compile (the planning note that they were "not exported from the index" was wrong). Change: the core's types are `PicturePoint` and `PictureRect` (same shape as before); `Size`, `View` and every function keep their names. The game client imports them as `type PicturePoint as Point` and `type PictureRect as Rect` in `WorldMapWindow.tsx`, so its body is untouched. Wider impact: the editor's later phases use `PicturePoint`/`PictureRect`; no other consumer.
- **A2 (2026-12-25, Phase 1, minor)** Original: importers of the game client's `viewport.ts` are `WorldMapWindow.tsx`, its test, `MapContinentView.tsx` and its test. Found: `features/worldmap/fog/visitRecorder.ts:12` also imports `MAX_DOTS` and `MIN_DOT_CONFIDENCE` (`'../viewport'`); the plan's grep pattern missed a relative import from a subfolder. Change: that import now reads `'../roomDots'`. Wider impact: none (a repo-wide search of `apps`, `services`, `scripts`, `docs` and the phone repo for `viewport'` finds no other importer).

- **A3 (2026-12-25, Phase 2, minor)** Original: the click that ends a drag is swallowed for a pan. Found while building: an arrange drag that moved something also ends in a click (the pointer was captured, so the click lands on the viewport and used to be harmless; with the pan the guard is the one place that decides). Change: `markDragged()` on the hook, called by the arrange drop when it moved, so an arrange drag also swallows its closing click (E2). Wider impact: none; tested in `SliceView.arrange.test.tsx` (a drag that arranged opens nothing).
- **A4 (2026-12-25, Phase 2, minor, new classifier approved by the user)** Original: E13 says the svg is not redrawn on a pan or zoom, and a hook test spying on `renderSvg`. Found: `renderSvg` is memoised, so it was never called again, but React sets the markup again whenever `dangerouslySetInnerHTML` is given a new `{ __html }` object, even for an equal string, so every pan move would have re-parsed all rooms. Change: `SliceView` memoises the object (`markup`); the proof is the svg element being the same one after a pan, a zoom and the buttons (a spy on `renderSvg` could not see this); the E13 tests failed before the memo and pass with it. Classifier MARKUP-01 added (`docs/standards/edge-cases/injected-markup.md`, index row in the README), approved by the user 2026-12-25. Wider impact: the same applies to later phases' pictures (the area finder's continent picture, Phase 7): memoise there too.
- **A5 (2026-12-25, Phase 2, minor)** Original: 2.7 and E37 run `lib/a11y.mjs` on the page. Found: `lib/a11y.mjs` holds the sitemap planning helpers of the site audit, not a page audit. Change: `map-editor-view-check.mjs` asserts the roles and names itself (a named focusable group, every button with a name, the touch-action and user-select of the viewport, the focus ring's contrast); the role and label unit tests stay. Wider impact: none.
- **A6 (2026-12-25, Phase 1 and later, minor)** Original: `check-doc-impact.mjs <item folder>` reports 0 unresolved at each phase's exit. Found: it reads the whole working tree, which holds the owner's and other items' uncommitted changes (hundreds of files), so it cannot reach 0 for this item alone. Change: each phase runs it with `--files` on the files that phase changed and records the triage in `test-results.md`; the whole-tree run, with every unrelated finding recorded by path as in the worlds item, is done in Phase 8 before the sign-off question. Wider impact: none.

- **A7 (2026-12-25, Phase 3, minor)** Original: 3.2 gives the review strokes dark-sheet values and 3.4 shows the states. Found: with the rejected state faded to 0.75 the tile behind the stroke is dark enough that `#ff8a80` reached only 2.79:1 against the faded tile. Change: rejected stroke `#ff9e94` at opacity 0.85 (3.51 against the tile, 6.71 against the sheet); the browser check forces the review states by attribute after selecting a room (the page's marks effect clears them on a selection re-render); an extra shot `phase-03_dark-list.png` shows the room list (E30). Wider impact: none; the unit test asserts the 3:1 floor for every state against both backgrounds.

- **A8 (2026-12-25, Phase 4, minor)** Original: 4.2 adds the select beside the floor buttons and nothing about how the floor in use looks. Found by looking at the first Phase 4 shot: the drawn floor's button looked like the others, because `.active` (specificity 0,1,0) loses to the controls mixin's `.view button` rule (0,1,1), so the state was invisible (E32; it was already so before this item). Change: the rule is `.floors button.active`; the floor test reads the stylesheet and the browser check reads the computed border colour (accent on the drawn floor only). Also found: the frame test cannot compare the svg's size (it has a minimum), so it compares where the lone room of another floor lies (a corner when the frame is the floor's, six cells in when it is the slice's). Wider impact: none; the room list's pressed buttons are not floor buttons and are untouched.

- **A9 (2026-12-25, Phase 5, minor)** Original: 5.4 shows the trace legend row only while `data-trace=` is in the picture; 5.3 makes clicks the only way to a linked room. Found: the renderer writes `data-trace` for ANY selected room (it is the option echoed back), so the key would show for a room with no tangled exit, with no curve on the screen, which breaks E21/LEGEND-02. The curve itself is `data-layer="trace"`, written only when a line was drawn. Change: the row keys on `data-layer="trace"`. Also: the drawing cannot be tabbed through, so the exits that leave the picture are also listed as buttons ("Leaving this page (n)", "The Well E → The Quay"), the keyboard way to the same go-to; `onGoTo` is an optional prop of `SliceView` (not given: those clicks do nothing, one extra branch, tested); `goto.ts` also exports `placeIn(index, id)` so the list builds the map index once. The store action is `{ type: 'go-to'; roomId }` and the reducer asks `placeOf(activeMap(state), roomId)` (one step: focus, floor, selection; the missing room sets the E18 notice). Browser fixtures: the keep gained a staircase up, an exit to the big area and a tangled exit. Wider impact: legend.md says the trace row is not a mark id.

- **A10 (2026-12-25, Phase 6, minor)** Original: the search ring is blue and the legend says "blue ring"; the store has the one action `go-to`; Escape clears rings. Found: blue is already the hover and selected stroke, so a ringed room that was also hovered or selected could not be told apart; the ring is yellow (`$stroke-match: #fff176`, 15.2:1 against the sheet and 7.0:1 against a tile, checked in the browser) and the legend says "yellow ring: a room that matches your search". Changes: (1) `go-to` takes `select?: false` (an area chosen from a search selects nothing) and a new action `go-back` restores focus, floor and the selection if it still exists, falling back to the start of the map with a notice when the origin has gone; (2) the origin (the place before the FIRST choice) lives in `NeutralApp`, not the store, and following an exit or stairs is not a step; (3) `SliceView` gained two optional props, `matches` (a set of room ids, applied as `data-match` after each redraw so the memoised markup is untouched) and `focusRequest` (a number: when it changes the picture takes the keyboard, so Escape works after a choice); Escape in `SliceView` calls `preventDefault` only when it cancelled an arrange drag and the window listener that clears rings ignores a `defaultPrevented` event; (4) results come from `useDeferredValue(text)` and the rings are recomputed from the query they were made with against the map being shown (E25); (5) the status hint is rendered only when it has words (an always-present empty `role="status"` made two status regions); (6) the search ring is overridden by the review-state strokes later in the stylesheet, as the selected stroke is. Browser script: the drag and touch points were clamped to the window because the Find bar made the picture reach below a 900 px window. Wider impact: `legend.md` row (not a mark id), `app.md` section "Finding a place".

- **A11 (2026-12-25, Phase 7, minor)** Original: 7.3 says choosing an area from the finder "uses the same `go-to` path". Found: `go-to` takes a room id and an area can hold no room (the catalog areas the list is for), so the finder dispatches the plain `focus` action for the area, which is exactly what a click on its box in the main picture does (`SliceView`); it is still a Back to start step (the same `remember()` as a search choice: one origin, kept from the first choice). Also: (1) `saveView` takes a partial change and lays it over what is stored now, because `SliceView` and `AreaFinder` each hold a copy of the settings and the last to save would otherwise undo the other's choice (a viewSettings test proves it); (2) the panel closes when an area is chosen, and an earlier search's rings are left alone; (3) the continent the picture shows starts as the continent the viewer is in, falls back to the world (several continents) or the first continent when the one shown has gone from the map; (4) a list is cut at 300 names with a note (a catalog lists hundreds); (5) the "Areas" button is an optional `onAreas`/`areasOpen` pair on `FindPanel`, so the panel stays a plain component. Browser script: the 60-area catalog and a second, placed continent are added to a copy of the map inside the Phase 7 section only (the other sections keep their one-continent map), and the finder's buttons are matched by exact name because "Map" also matches "Unmapped 01". Wider impact: `app.md` "The area finder", `finding-and-browsing.md`, `user-guide.md` "Finding an area"; no change to `legend.md` (the finder has no legend).

- **A12 (2026-12-25, Phase 8, minor, found by looking at the showcase shots)** Original: Phase 2 gave the stage `will-change: transform` for speed (2.2). Found: with it Chrome keeps the layer at its first scale, so a picture zoomed in with the wheel or the buttons showed soft, enlarged text (visible in the zoomed area finder and continent shots; the Phase 2 and 3 shots were taken at the fitted scale and did not show it). Change: the property is removed from `SliceView.module.scss` and `AreaFinder.module.scss`; the 352-room check still passes (20 wheel turns and 40 drag steps in 1341 ms, 1523 ms before). Wider impact: `app.md` "Moving around the picture" gotcha. The owner approved the classifier POINTER-09 (2026-12-25) and it is in `docs/standards/edge-cases/pointer-interaction.md` with its README index row.

- **A13 (2026-12-26, Phase 12, minor, owner finding)** Original: E26 "following a stairs arrow or exit is not a step". Found at the owner's third test: after an exit led to another area there was no way back. Now: an exit (or room-panel link) that leaves the picture being worked on IS a first step; stairs and links inside the same picture still are not. Wider impact: only the Mapper (`NeutralApp.tsx`); the website's Back to start (`finding-and-browsing.md` first list) is a different surface and unchanged.

## Progress log

- 2026-12-26 Phase 12 added after the owner's third test (no way back after an exit led to another area): exits that leave the picture are a Back to start step (A13); client 52 suites / 1079 tests, lint clean, browser script ALL OK.
- 2026-12-26 Phase 11 added after the owner's third test (red "would not keep a copy" banner on a move): drafts keep a patch against the shared map (version 2, `mapPatch.ts`), version 1 still read; client 52 suites / 1077 tests, typecheck and lint clean, mapPatch/draft/serviceState 100% coverage, browser script ALL OK with a 7.8M-character map.
- 2026-12-26 Phase 10, 10.6: the view no longer follows a room that was just dragged (anchorOffset = the shift most tiles share); client 51 suites / 1044 tests, browser script ALL OK.
- 2026-12-26 Phase 10 added after the owner's second test (arrange at an area dragged the whole subzone, and the snap-to-grid / free question): One room / Whole subzone switch (default One room), a "Snaps to whole cells" chip, no free mode (10.5 waits on the owner); core untouched, client only; client 51 suites / 1041 tests, typecheck and lint clean, browser script ALL OK.
- 2026-12-25 Phase 9 added after the owner's own test (arrange mode was not visible, and Arrange was disabled because the visit was signed out): mode pill, accent edge and move cursor while arranging; 1031 client tests green, ArrangeBar 100%, browser check ALL OK.
- 2026-12-25 plan written against `522b0ef2`; item still in `proposed/`.
- 2026-12-25 owner chose "Yes, start Phase 1"; item moved to `active/` (it was untracked, so a plain move), `state: active`, `screenshots/incremental` and `screenshots/showcase` created; baseline next.
- 2026-12-25 Hand-over: the owner approved classifier POINTER-09 (a CSS-transformed stage keeps its first raster scale), written to the catalog; sign-off question answered "Not testing yet": the item stays in `active/` for the owner's own test.
- 2026-12-25 Phase 8 done: full checks green for core (61 suites / 1215 tests), the editor client (51 / 1026, whole-package lint, build, typecheck) and the game client (496 / 8449, Vite build); `publish-map-renderer.mjs --check` identical to the baseline (exit 1, the known pending `worldmap2.js` diff), `check:manifests` and `test:guards` (363 tests) green; the whole-tree doc-impact check reconciled (0 unresolved, A6); W1 and W2 After diagrams corrected and copied into `app.md`; six showcase shots taken from invented data and looked at; amendment A12 (`will-change: transform` made zoomed text soft: removed). Owner steps deferred: look at the real maps, sign-off.
- 2026-12-25 Phase 7 built: `viewSettings.finder` (and `saveView` as a partial change laid over what is stored), `AreaFinder` (List and Map, World, own pan and zoom stage, current area outlined, unplaced says why), the Areas button in the find bar, the choice is a Back to start step; 1026 client tests green, AreaFinder/viewSettings/FindPanel 100%, NeutralApp 100/99.09/100/100; browser check ALL OK (list scrolls on the dark scheme, switch stored and removed, World, a continent box, an area box opens the area, the current area outlined at 8.4:1, the finder zoom leaves the map's pose, the choice survives a reload); amendment A11 (`focus` not `go-to`).
- 2026-12-25 Phase 6 built: `find.ts` (index and search), `FindPanel`, store `go-back` and `go-to select:false`, SliceView rings (`matches`), `focusRequest`, legend key, NeutralApp origin/rings/Escape; 976 client tests green, find/store/FindPanel 100%, NeutralApp 100/99.06/100/100, SliceView 100/98.79/100/100; browser check ALL OK (box colours, place/area/room choices, rings with 15:1 contrast, Back to start, Escape, keys typed in the box, 352-match results scroll in 59 ms); amendment A10 (yellow ring, go-back, focusRequest).
- 2026-12-25 Phase 5 built: `goto.ts`, the store's `go-to` step, SliceView `onGoTo` (exit, faint floor, stairs, room), the "Leaving this page" list, `trace` for the selected room and its legend row; 914 client tests green, goto/store 100%, SliceView 100/98.75/100/100; browser check ALL OK (stairs, exit chip, list, trace in and out, view unmoved); two shots viewed. Amendment A9 (the legend row keys on the drawn layer). Also fixed mixed line endings in `user-guide.md` (my LF lines in a CRLF file).
- 2026-12-25 Phase 4 built: `viewSettings.ts` (stored `floors` choice, GHOSTS_BY_MODE 0/2/8), SliceView `align: 'slice'` + ghosts, the Other floors select, the skipped note, PageUp/PageDown (next floor with rooms, clamped, only with 2+ floors), a faint-room click chooses its floor; 884 client tests green, SliceView 100/99/100/100, viewSettings 100/100/100/100; browser check ALL OK (faint floors, keys, click, stored choice, view unmoved, select scheme); shot viewed. Amendment A8 (the drawn floor button was not visibly different).
- 2026-12-25 Phase 3 built: `renderSvg` with the dark theme, the `$sheet` island equal to the renderer's label halo, dark-sheet strokes with measured contrast, `GHOST_STROKE`; `SliceView.theme.test.tsx`; 844 client tests green, SliceView coverage 100/98.9/100/100; browser check ALL OK with contrast numbers, four shots viewed; docs and index updated. Amendment A7.
- 2026-12-25 Phase 2 built: panZoom.ts, usePanZoom.ts, PanZoomButtons, SliceView viewport and stage, scss; 830 client tests green; real-browser check `map-editor-view-check.mjs` passes against the rebuilt dev client (wheel, fit, drag, keys, limits, arrange beside pan, touch, 352 rooms, click versus drag). Amendments A3 to A6; MARKUP-01 added to the catalog (approved).
- 2026-12-25 baseline green (the one-off 8-suite failure of the first game-client run did not repeat). Phase 1 done: geometry in core `viewport.ts` (types PicturePoint/PictureRect, A1), game client `roomDots.ts`, five importers (A2); all gates green, renderer check output unchanged. Completion-gate marker for the `ui` kind goes in the hand-over message.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (`docs/shattered-maps/app.md`) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
