# Scope: Map editor: bring the viewer features of the web game client and the C# map page (pan, zoom and the rest that apply)

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-25
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT: the document still says "owner to confirm"; this scope follows it as written)

## What the work is
The editor page (the neutral app of `apps/shattered-maps-client`) now opens the real DSL and Simulacrum maps, and the owner finds its picture missing the viewer features of the web game-client map window and the C# map page (`/maps/world-v2`): pan and zoom first, "etc." after. This scope lists what the editor has and lacks next to the two surfaces, and what each candidate would touch, so the owner can choose which features apply. Nothing is designed here.

## What each surface has today (read this session)

| Feature | C# page `/maps/world-v2` | Game-client window | Editor today |
|---|---|---|---|
| Drag to pan | yes (`surfaces.md:53`) | yes, a press becomes a drag past 4 px (`surfaces.md:159-164`) | no: the picture is a scrolling box (`SliceView.module.scss:47-53`, `overflow: auto`, `max-height: 70vh`); no wheel, translate or scale handling in `src/neutral` (grep, 0 hits outside the arrange drag's `setPointerCapture`, `SliceView.tsx:194`) |
| Wheel zoom around the pointer, +/- buttons and keys | yes | yes (`viewport.ts` `zoomAt`, scale 0.02 to 6) | no: the only zoom is the level zoom (world, continent, area, subzone, room) of `ZoomControl.tsx` and `zoom.ts` |
| Fit, Reset view, keyboard pan, Home | yes | yes (Fit uses the renderer's `data-bounds`, `render.ts:975`) | no |
| Floors: Up / Down, PageUp / PageDown | Up / Down buttons | floor strip, keys, "other floors shown" setting | floor buttons with counts (`SliceView.tsx:248-256`); no keys, no other floors shown |
| Area finder (List / Map switch) | yes (`worldmap2-picker.js`) | browse panel | a list of continent or area buttons under the picture (`SliceView.tsx:316-347`); a chooser when an area has several subzones; no switch, no picture-based finder |
| Room search by title, grouped by continent and area, matches ringed, "Back to start" | yes (`worldmap2-search.js`, `finding-and-browsing.md:105-120`) | yes, fog-aware (`finding-and-browsing.md:30-78`) | none (no search in `src/neutral` besides review and export code) |
| Click a link in the picture (stairs, chips, an exit that leaves the area) to go there | yes (`surfaces.md:53`) | yes | no: a click selects a room, a double click opens the room view (`SliceView.tsx:150-218`); leaving links are only counted and listed |
| Selected room ringed, its tangled exits traced | yes | yes | ringed (`data-selected`, `SliceView.tsx:131-142`); trace not found |
| Room details | popup with the description | status line | the room panel: description, exits, baseline, record (`RoomPanel.tsx`), more than either |
| Legend of the marks in the picture | yes | yes | yes (`SliceView.tsx:291-304`) |
| Picture theme | the renderer's dark theme on `#17191d` | the same | the picture sits on a light sheet (`#f4f1ea`, `SliceView.module.scss:48`) |
| Labels, fog of war, "you are here", route and Walk, quest guidance, add a room by hand, history, cloud backup | no (or not all) | yes | not applicable to an editor on a shared file, except add a room by hand which the editor has as its own panel (`CreatePanel.tsx`) |

The editor has things neither surface has: the review queue, flags, arranging by drag, the room panel's baseline and record, and Save to server.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/shattered-maps-client/src/neutral/components/SliceView.tsx` and `src/styles/SliceView.module.scss` | the one picture: markup, the scrolling box, floors, legend, selection, the arrange drag; pan and zoom would live around or inside it | change | `SliceView.tsx:96-386`, `:264-275` |
| `.../neutral/components/ZoomControl.tsx`, `neutral/zoom.ts` | the level zoom; the new pan and zoom controls sit beside it and must not be confused with it (two meanings of "zoom") | change | `ZoomControl.tsx` (67 lines), `zoom.ts` (155 lines) |
| `.../neutral/arrangeDrag.ts`, `neutral/arrange.ts` | arrange drag uses the same pointer events on the same element; a press on empty sheet versus on a movable thing has to be decided | change (interaction) | `SliceView.tsx:163-213`, `arrangeDrag.ts` (`DRAG_SLOP`, `scaleOf`) |
| `.../neutral/NeutralApp.tsx`, `state.tsx` | where a finder, search box or view state would be mounted and kept | change | `NeutralApp.tsx` (192 lines) |
| `apps/game-client/src/features/worldmap/viewport.ts` (+ `viewport.test.ts`) | the existing pure pan/zoom geometry (`zoomAt`, `panBy`, `fit`, `centerOn`, clamps); imported by `WorldMapWindow.tsx` and `MapContinentView.tsx` and their tests | reference, or move to a shared package | `viewport.ts` (151 lines, exports listed by grep) |
| `services/shattered-maps-core` (`render.ts`, `marks.ts`) | the renderer shared by the editor, the game client, the phone and the C# site (generated bundle); the picture's size, `data-bounds`, `data-marks`; a theme option | reference; change only if the owner picks a renderer-level feature | `render.ts:524`, `:975`; `marks.ts` |
| DSL repo `Server.Web.Public/wwwroot/js/maps/worldmap2-*.js` | the C# page's logic, read-only reference for behaviour (not opened this session, only its documented role) | reference | `surfaces.md:51-56` |
| `docs/shattered-maps/` (`app.md`, `user-guide.md`, `surfaces.md`, `finding-and-browsing.md`, `legend.md`) | the editor's developer and user documentation; each feature added lands in them | change | `app.md:79-102` (the viewer), `:207-213` (known limits) |
| Tests | `src/neutral` has 30 test files (`SliceView.test.tsx`, `SliceView.arrange.test.tsx`, `ZoomControl.test.tsx`, `NeutralApp.test.tsx`, ...) | change | `ls neutral/*.test.* neutral/components/*.test.tsx | wc -l` = 30 |
| Deploy | the client is a static build served by its own container; no server, nginx or compose change is expected for a viewer feature (a search over the already loaded map needs no route) | none expected | `docs/shattered-maps/map-editor-server.md` (host wiring unchanged) |

## Stakeholders
- **The owner** and the people who review and arrange the maps: builders, trusted editors, managers (they edit); anyone with the link can read (anonymous), so they get the same viewer.
- **Game-client developers**: if the pan/zoom geometry moves out of `apps/game-client` into a shared place, `WorldMapWindow` and `MapContinentView` and their tests change imports.
- **The C# site (DSL repo)**: the renderer in `shattered-maps-core` is published to it as a generated bundle with a hash; a renderer change means regenerating and publishing it (`surfaces.md:17`, `core .ai-context`). A viewer feature built in the editor client alone does not touch it.
- **Documentation**: developer doc `app.md` and the user guide exist; the editor's user-visible additions need both.
- **Other items in flight**: themes in 2D, 2.5D and 3D (`2026-12-24_map-themes-with-2d-2-5d-and-3d-renderers`) and layout items (`2026-12-24_user-refinable-map-layouts-for-areas-and-subzones`, `2026-11-19_realistic-world-and-continent-maps`) touch the same picture and renderer.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The loaded map (DSL: private to the DSL, never committed or photographed; Simulacrum) | internal | Read in the browser; searched, drawn | none new: a search or finder runs over the map already held in the page |
| New view settings (labels, other floors, last view) if kept | internal | Store in `localStorage` | new keys, no personal data; the page already keeps drafts per world under `shatteredmaps.service.draft.<world>` |
| Screenshots and tests | internal | Write | invented golden map only (`src/testing`), never the real DSL map |

No Personal or Restricted data is involved.

## Inputs for sizing
Not sized: that is for a human. Facts counted:
- Packages touched at most 3: `shattered-maps-client` (always), `shattered-maps-core` and `game-client` (only if the geometry is shared or the renderer changes). Repos: 1 (the DSL repo only as reference).
- Candidate feature groups from the table above that the editor lacks: 8 (drag pan, wheel and button zoom with Fit and Reset and keys, floor keys and other floors, picture-based area finder, room search with Back to start, clickable links in the picture, selected-room trace, dark picture theme).
- The existing geometry to reuse is 151 lines with its own test file; the editor's picture component is 386 lines with 2 test files, and 30 test files in `src/neutral` in all.
- Real map sizes (counts read through the server's own readers): DSL: 391 areas in 8 continents, 389 placed, largest area 352 rooms, 391 subzones (one per area), most floors in one subzone 18; Simulacrum: 51 areas in 1 continent, all placed, largest area 257 rooms, most floors 12. So an area picture holds at most 352 rooms, and a continent picture holds its areas as boxes.
- New endpoints 0 expected, new storage keys 0 to 2, schema changes 0, migrations 0, deploy artifacts 0 expected.
- Unknowns: 6 (below).

## Dependencies and order
- Pan and zoom come before anything that needs a transform to be right: Fit, links that scroll the view to a target, ringed search matches, "Back to start" (which restores zoom and scroll, `finding-and-browsing.md:114`).
- The interaction rule between pan and the arrange drag has to be settled with pan, before arrange is touched.
- A shared-geometry move (if chosen) changes `apps/game-client` imports first, with its tests green, before the editor uses it.
- The theme item and the layout items are in `proposed/` and `active/`; none blocks this, but the picture's colours and sizes are shared with them.

## Risks and unknowns
1. **Which features apply** is the owner's call (Decisions 1). The table is built from the docs and the editor's code; the C# page's JavaScript itself was not opened.
2. **Pan against arrange drag**: both use pointer events on the same element (`SliceView.tsx:170-213`). The game client's rule (a press becomes a drag only past 4 px, capture only then, `surfaces.md:162`) is the tested precedent; whether a drag on empty sheet pans while a drag on a movable thing arranges, or a mode or modifier decides, is open.
3. **Two meanings of zoom** in one toolbar (level zoom versus picture zoom): naming and placement are undecided, and the existing `ZoomControl` has a keyboard model (one tab stop, arrows, Home and End) that pan and zoom keys must not collide with.
4. **Renderer scale and size**: the editor draws a fixed-size SVG (`render.ts:524`, `width` and `height` set). Whether pan/zoom scales that SVG with a CSS transform (as the game client does, `surfaces.md:159`) or the page changes the render is open; a renderer change would reach the C# bundle (stakeholders).
5. **Search without a server call**: the map is already in the page, so search can run over it; but a 24,358-room DSL map filtered on every keystroke, and the 500-match grouping rules of the other surfaces, are not yet checked for the editor. Whether the editor should follow the same 2 to 100 character rule is open.
6. **Picture theme**: the light sheet versus the dark renderer theme the other two surfaces use; the editor's colour classifiers (`docs/standards/edge-cases/`) apply to any change; not read in depth.
A wrong assumption on 2 breaks arranging (it is the editor's newest feature, Stream A); on 4 forces a published-bundle regeneration for the C# site.

## Out of scope
- Player position, fog of war, "you are here", route and Walk, quest and tale guidance, gate shortcuts, "Forget what the map learned", cloud backup: these belong to a player's session, not to a shared editor.
- The phone app's map (`dsl-client`), and the C# page itself (no change to the DSL repo).
- New server routes, permissions, storage shape, or Save to server behaviour.
- 2.5D / 3D themes and realistic layouts (own items).
- Editing features (review, flags, arrange, create) except where pan and zoom must coexist with them.

## Decisions for the human
1. **Which features to bring** (several may be chosen):
   a. Pan and zoom: drag pan, wheel zoom around the pointer, +/- buttons, Fit, Reset view, keyboard (the geometry exists in `viewport.ts`).
   b. Floor keys and the other floors shown faintly.
   c. Room search over the loaded map (grouped by area, matches ringed, Back to start).
   d. A picture-based area finder (a List / Map switch) in place of the plain lists.
   e. Clickable links in the picture (stairs, chips, exits that leave the area) and the selected room's tangled exits traced.
   f. The dark picture theme like the other two surfaces.
   Consequence: each added group adds its own tests, documentation and (a, c, e) interactions with arranging and selection; (a) is the base of (c) and (e).
2. **Where the pan/zoom geometry lives**: (i) copy `viewport.ts` into the editor client (two copies to keep in step); (ii) move it to a shared package (`shattered-maps-core` or a new one) and import it from both apps (changes the game client's imports and tests, no behaviour change there); (iii) write the editor's own. Consequence: (ii) leaves one tested copy; (i) is the least change to the game client; (iii) risks divergent behaviour.
3. **Pan against arrange**: a drag on empty sheet pans and a drag on a movable thing arranges (the game client's slop rule); or panning needs a hand tool, space-drag or a modifier; or pan is off while Arrange is on. Consequence: the first keeps one gesture set; the others avoid any mis-drag of a placed box.
4. **Theme** (only if f): move the editor's picture to the dark theme everywhere, or keep the light sheet with a toggle. Consequence: the dark theme matches the C# page and the game client; a toggle needs a stored choice.

### Answers (2026-12-25, through AskUserQuestion)
1. **Features: all six groups** (a pan and zoom; b floor keys and other floors; c room search over the loaded map; d the picture-based area finder; e clickable links and the selected room's exit trace; f the dark picture theme, applied everywhere in the editor, so no toggle and no stored theme choice).
2. **Geometry: move `viewport.ts` to a shared package** (one tested copy used by the game client and the editor; the game client's imports and tests change, its behaviour does not). Which package (`shattered-maps-core` or a new one) is left to the tech plan, which also has to settle what the move does to the generated C# bundle if the core is chosen.
3. **Pan against arrange: an empty sheet pans, things arrange** (changed by the owner on 2026-12-25 right after the first answer, which was a hand tool or space-drag; this one stands). A drag that starts on empty background pans; a drag that starts on a movable box or room arranges, while Arrange is on. The game client's rule is the precedent: a press becomes a drag only past 4 px and the pointer is captured only then, so a plain click still selects (`surfaces.md:162`). The tech plan settles what counts as a movable thing versus empty sheet (the sheet inside a box, a room tile with Arrange off), the cursor, the touch-screen behaviour, and the wheel and keyboard pan that work whatever Arrange is doing.

Effect on the unknowns: 2 is answered (empty sheet pans, things arrange); 1 is answered (all six); 3, 4, 5 and the choice of package stay for the tech plan; 6 is answered in part (dark theme everywhere; the editor's colour classifiers still apply).
