# Shattered-Maps client (the Mapper)

`apps/shattered-maps-client` is the map editor and renderer that began as the **DslMapper** (`C:\Projects\DslMapper\game-mapping`, MIT, same
author; copied from its commit `ee8ce9e`). Phase 22 of the Copilot plan moved it here **without changing what it does** (that editor is now the
*classic editor*, `#/legacy`, retired 2026-12-25, [below](#the-classic-editor-is-retired-2026-12-25)); Phase 23 added the viewer and curation tool on the neutral map model as the home page (`#/`, [below](#the-neutral-viewer-phase-23-the-home-page)).
The DslMapper repository is untouched.

## Run it

It is a service of the dev stack like the other clients: a container that serves the built single-page app with nginx, behind the edge.

```
docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build shattered-maps-client
```

- **Through the edge:** https://maps.shatteredarchive.dev/ . The edge vhost is `deploy/nginx/edge-maps.conf`, mounted as its own nginx template by the
  experimental compose (the shared `edge-subdomains.conf`, which the production compose also mounts, does not mention it), limited to loopback and
  private networks. It needs the hosts entry (`deploy/scripts/add-hosts.ps1`, run as administrator, now lists `maps.shatteredarchive.dev`). The
  nginx container mounts the template from the compose file, so it only has to be recreated once when the vhost is first added
  (`docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --no-deps nginx`; done on 2026-11-07).
- **Directly, on this machine only:** http://127.0.0.1:22081/ (the container's port, published on loopback only; see [docs/ports.md](../ports.md)).
- **For development, with hot reload:** `pnpm --filter @shatteredarchive/shattered-maps-client dev` serves the same app on http://localhost:22080 (strict port).

Other scripts: `build` (to `dist/`, git-ignored), `typecheck`, `lint` (root ESLint config, no warnings allowed), `test`.

On `maps.shatteredarchive.dev` there is no server and no data volume: the Mapper keeps its work in the browser, and `maps.` stays the read-only display of the dev stack. The editor host
`map-editor.shatteredarchive.dev` serves the same image with a server behind it ([map-editor-server.md](map-editor-server.md); both compose files carry the client and the server). The seed
document, `seed_data/mapdoc.json` (176 rooms in 8 continents and 469 areas), is a DslMapper document: "Open candidates…" reads it through the adapter.

The app imports `@shatteredarchive/shattered-maps-core`, whose package main is its built `dist/`: for `dev` and `typecheck` run
`pnpm --filter @shatteredarchive/shattered-maps-core build` once (the image build and `pnpm --filter @shatteredarchive/shattered-maps-client... build` do it in order; jest reads the core's sources).

## What changed in the move

Only the build around the code and a few type-level fixes. The behaviour, the components and the styles are as they were.

| Area | Was (DslMapper) | Is now |
|---|---|---|
| Package | `@dslmapper/game-mapping`, npm workspace | `@shatteredarchive/shattered-maps-client`, pnpm workspace project |
| Toolchain | Vite 7, `@vitejs/plugin-react`, TypeScript 5.8, `sass` | the monorepo's: Vite 8, `@vitejs/plugin-react-swc`, TypeScript 5.9, `sass-embedded` |
| New dependency | | `react-router-dom` ^7.8.2 (the Mapper's router; the only package the repo did not have) |
| Where it runs | `vite` on port 8085 | a container of the dev stack (Dockerfile, nginx, edge vhost `maps.shatteredarchive.dev`, loopback port 22081); `vite` on 22080 for development |
| Build | `tsc -b && vite build` to `../dist/game-mapping` | `vite build` to `dist/` (the type-check is its own script) |
| Lint | the app's own flat config | the monorepo's config, 0 errors and (since the classic editor was retired) 0 warnings |
| Tests | none | jest + jsdom, local `jest.config.cjs` (the repo-wide run lists this app's folder in its local-config lists) |

## The classic editor is retired (2026-12-25)

The editor that came over from the DslMapper (`#/legacy`, the hexagon and octagon pages, the room form, its own store and styles, and the autosave in
`localStorage['dslmapper.autosave']`) was removed: the Mapper is the neutral app only, and every address, `#/legacy` included, opens it. The reason is that the map
editor became a service ([map-editor-server.md](map-editor-server.md)) with one cohesive editor, and the classic one shared nothing with it. What went: the
classic files under `components/`, `pages/`, `render/`, `state/`, `ClassicApp.tsx` and the stylesheets only they used, with their 7 test files (the Mapper's own
renderer, `render/svgExport.ts` and its siblings, goes too; `services/shattered-maps-core/src/render.ts` is the renderer that remains). `types.ts` stays (the adapter reads a
DslMapper document with it), as do `testing/fixtures.ts` and `seed_data/mapdoc.json`, which `neutral/adapter.test.ts` reads. History is in git and in the DslMapper repository, which is untouched.

**Work that was only in the classic editor's browser storage is not deleted.** If `dslmapper.autosave` exists, the page shows a one-time notice (`neutral/components/LegacyNotice.tsx`,
rules in `neutral/legacyNotice.ts`) with **Download my old classic document**: a file of the stored text, which **Open candidates…** reads (a DslMapper document goes through the adapter). Dismissing
the notice sets `shatteredmaps.legacy.dismissed`; the app never removes the old key (edge case RETIRE-01). The lint script now allows no warnings (the five advisory ones were in
retired files).

## The editor host: the service layer (2026-12-25)

`App.tsx` renders `neutral/service/ServiceGate.tsx`, which decides which Mapper to show from the origin it was loaded from (decision D6, edge cases E21 and E31):

1. it asks `GET /api/whoami` (`serviceClient.ts`: same origin, 4 s, a non-JSON or non-OK answer or one without the capability list is "no server");
2. **no server** (the `maps.` host, a static copy, vite): the Mapper exactly as before, browser-only, with no account bar and no sign-in anywhere;
3. **a server**: it lists the worlds (`GET /api/worlds`, the server's two worlds `dsl` and `sandbox`), picks one (`service/worldChoice.ts`: the last world used if it still has a map, else the first that has one), loads its map (`GET /api/worlds/:world/map`, `readSharedMap`: the core validator, `parseLog`, `parseArranged`), then renders `NeutralApp` with `service={{world, worlds, onSwitchWorld, onOpenHome, who, onWho, client}}`, mounted with `key={world}` so nothing of one world's state reaches another. A load that fails shows the reason with **Try again**. When no world has a map, or the person asks for it (**Open a map…**), `components/WorldHome.tsx` shows a card per world with what it holds and what this account can do: **Open**, **Load from source** (builder or higher, only while that world is empty and the server has a source for it; a disabled button always has its reason written next to it), **Start with an empty map instead**. Load from source runs inline in the gate (`POST /api/worlds/:world/load`, waits up to 120 s); a `not-empty` answer (somebody loaded it first) opens that copy instead, and a 401 turns the page into the viewer's. A stale answer from an earlier choice (a slower probe, list or load) is dropped (the gate's `latestRun` counter).

In service mode `NeutralProvider` gets `who`: it does not read or write the browser-only copy (`persist.ts` keys), and its `dispatch` is guarded: an action the account may not do (`service/permissions.ts`, `neededFor`) becomes an error notice instead of running (the server still decides every save). `ServiceBridge` (`service/serviceState.tsx`) sits inside the provider and owns what is service-specific: the revision the state came from (`serviceRevision`), "unsaved" (the audited file, log or seed record is no longer the object that came from the server or was last saved), **Save to server** and **Reload from server**, and the draft (`service/draft.ts`, one key per world `shatteredmaps.service.draft.<world>` with a `world` field that must match, written after a 600 ms pause and on `pagehide`, offered back by `DraftBanner`). A draft holds only what changed (version 2: `service/mapPatch.ts` `diffMap` against the copy the server holds, `applyPatch` to put it back on that same revision), because the browser's storage holds a few megabytes and the DSL map is about 30 MB, so a draft of the whole map was refused on the first move. A change a patch cannot say (something removed or under another parent, which the editor never does) keeps the whole map (version 1, which is still read). A draft made on an older revision has no map to be put on, so downloading it gives the changes themselves, not a map file. The one-world editor's key `shatteredmaps.service.draft` is never read as a world's draft and never deleted: the banner offers it for download only, and "Hide this message" stores a marker (`...draft.legacy-hidden`) instead of deleting it. Switching world (`WorldSwitcher.tsx`, the labelled select in the account bar, shown with two or more worlds and disabled while a save or load runs) or going back to **Open a map…** first keeps the unsaved work as that world's draft, and asks before leaving if the browser could not keep it. The editor carries **no copy of the permission table**: controls follow `whoami.can`, and a refusal is shown in the server's words.

Save outcomes: 401 turns the page into the viewer's (sign-in link, draft kept); 409 keeps the work as a draft and says someone saved first; 403, 422, 413, 503 and network failures show the message and keep the state. `AccountBar` shows the world switcher, the revision, **Replace from source…** (only when `whoami.can.replace`, a manager or higher; off while a save or load runs), the account and tier (or **View only** and **Sign in**), and the server's notes when the hub or the role file is unavailable. The panels beside the map are switched off as one (a `<fieldset disabled>`) with the reason said once above them.

**Flags and creating** (Phase 8). `serviceClient.ts` adds `flags(world, status)`, `createFlag(world, ...)`, `resolveFlag(world, ...)` (the server's `/api/worlds/:world/flags` routes; a trusted account asks for `all` of its own, a builder for the `open` queue) and `readFlag`, which refuses anything that is not a flag; `ServiceBridge` holds the list (`flags`, `refreshFlags`, `raiseFlag`, `closeFlag`; a 401 turns the page into the viewer's). `components/FlagPanel.tsx` flags the selected room or exit of the audited map (note at most 500 characters, as the server takes), `FlagQueue.tsx` is the builder's queue or a trusted account's own list, `CreatePanel.tsx` is the builder's create form (it also shows on an empty shared map, so the first continent can be made). `neutral/create.ts` is the pure half: `createContinent`, `createArea`, `createSubzone`, `createRoom`, `createLink` return a new map or a refusal in words. Ids: a continent, area or subzone gets `c-`, `a-`, `s-` and its name as a slug (made unique with `-2`...), a room or link a minted `r`/`l` id; every entry carries a source (`manual`, ref `editor`) and a room a history line; a new link sits in its room's exit slot. The reducer action is `create-entry` (needs `create`); nothing is stored until **Save to server**, and the server decides again from the saved map which tier the save needs.

**Replace** (`components/ReplaceDialog.tsx`, `styles/ReplaceDialog.module.scss`). The dialog asks `POST .../replace/preview` when it opens and shows the server's numbers: the source and current counts, what is added, set back to the source (edited here) and lost (made here, not in the source) with the first 20 of each, the hand-placed positions that reset, the review decisions that stay, and the open flags that stay and the ones that close (named). The confirm sends `POST .../replace` with the revision the preview was made at; a `stale-revision` answer says nothing was replaced and offers **Review again** (a fresh preview) instead of retrying. `ServiceBridge.replaceFromSource` keeps the unsaved work as a draft first (it is then stale against the new revision, so only downloadable), loads the new copy into the page, re-reads the flags and says how many closed; a replace that worked but whose reload failed says so and points to **Reload from server**. The modal is hand-built (`role="dialog"`, `aria-modal`, Escape closes it except while replacing, Tab stays inside, the focus goes back to the button that opened it); the long lists scroll inside it and, like the rest of the page, follow `color-scheme: dark`.

Tests: `neutral/service/*.test.ts(x)` (the client against fake responses and the server's own `working-copy.golden.json`, the draft, the permission wording, the bridge, `ServiceGate.test.tsx` and `ServiceGate.worlds.test.tsx` for each kind of visitor and each world state end to end, `WorldHome`, `WorldSwitcher` and `ReplaceDialog` tests beside their components), fakes in `src/testing/serviceFakes.ts`. The browser checks that look at the real built page with scripted server answers are `tools/browser-test/map-editor-worlds-check.mjs` and `map-editor-replace-check.mjs` in the Shattered-AI repository.

## The neutral viewer (Phase 23, the home page)

`#/` is a viewer and curation tool on the neutral map file ([schema.md](schema.md)). The classic editor was kept beside it at first (approved by the owner on 2026-11-08, amendment A29) and was retired on 2026-12-25 (above).
Everything of the new viewer is in `src/neutral/` (index: `src/neutral/.annotated`).

### What it shows

| Level | Picture | Notes |
|---|---|---|
| World | the continents as boxes by their `placement` (only for a map with more than one continent; the **World** button in the zoom row) | same drawer as the continent picture; a click opens a continent |
| Continent | the areas as boxes by their written `placement`, areas with rooms listed as buttons, empty ones behind a fold | with no placed area nothing is drawn (an empty sheet helps nobody) |
| Area | its subzone, or a chooser when it has several | each subzone has its own grid, so they are never drawn on top of each other |
| Subzone | one floor at a time (the busiest first), the floors as buttons | |
| Room | the room and the rooms its exits reach, the room outlined | neighbour positions are derived from the exits, and the core says so |

The picture is `renderSvg` from `shattered-maps-core`, injected as markup (every text in it is escaped; no script, style sheet or external reference),
so the exporter and the viewer draw the same thing: confirmed links solid, candidates dashed, conflicts red and dotted, an exit with an unknown target a
stub ending in `?` (a gap), a link that leaves the page a stub ending in an arrow. Under it: the legend (only the marks the picture holds, read from its `data-marks`: [legend.md](legend.md)), the counts of gaps, conflicts and
off-page links, the rooms of the floor as buttons (the drawing itself cannot be tabbed through), and a list of the gaps and conflicts.
The zoom control is a toolbar: one tab stop, the arrow keys, Home and End between the levels that exist.

### Moving around the picture (2026-12-25)

The picture itself pans and zooms, as the game client's map window does. `SliceView.tsx` puts the svg in a **stage** inside a fixed-height **viewport** (a focusable `role="group"` whose name tells the keys). The stage is moved
and scaled by a CSS transform (`transform-origin: 0 0`), so a pan or a zoom never draws the svg again. The geometry (`zoomAt`, `panBy`, `fit`, the limits 0.02 to 6) is `services/shattered-maps-core/src/viewport.ts`, the same copy the
game client uses; `neutral/panZoom.ts` is the pure rest (the wheel factor, the key table, `contentRect`, the anchors) and `neutral/usePanZoom.ts` is the hook that owns the pose and the gestures.

- **Who gets a press.** The press decides at once: with **Arrange** on, a press on a movable thing arranges and never pans (`SliceView`'s `press` returns `true` and the hook is told it was `claimed`); a press on the empty sheet pans and never arranges;
  with Arrange off every press pans past 4 px and a plain click selects or opens. One gesture never does both. A press is only a click until it travels 4 px; the pointer is captured only then (capturing on the press would send the click
  that ends it to the viewport, so a room could not be clicked); the one click that ends a drag, a pan or a moved arrange, is swallowed, and a new press clears the guard.
- **The wheel** zooms about the pointer. It is a non-passive listener added to the viewport (React's `onWheel` is passive and cannot stop the page scrolling) and removed when the picture goes. Lines and pages are turned into pixels first and one event is capped, so a
  mouse wheel in Firefox behaves like the others; a Ctrl wheel (a trackpad pinch) zooms the picture too.
- **Keys** (the viewport has the focus): arrows pan 48 px, **+** or **=** zoom in, **-** zoom out, **Home** fits, PageUp and PageDown are the floor keys (see "Floors" below). A key typed in a field, a select or editable text, or with Ctrl, Alt or Meta held, is left to the
  browser (`keyAction` returns `null`, and `preventDefault` is called only for a key that did something).
- **A new picture fits; the same one keeps the view.** The hook is given a view key (level and id). A new key fits the drawn rooms (the renderer's `data-bounds`, else the svg's size); the same key drawn again (an arrange move shifts the frame, a refresh) shifts the view by
  how far the tiles that are in both drawings moved (the shift MOST of them share, `anchorOffset` in `panZoom.ts`; measuring on the first tile followed a room you had just dragged away and left the rest outside the window, found at the owner's second test), so what you were looking at stays at the same screen point. A box with no size (jsdom, a hidden panel) gives the identity view, never `NaN`.
- **Arranging under a zoom.** `scaleOf(svg)` reads the svg's transformed bounding rectangle, so a drag in pixels is still the same number of cells at any zoom or pan.
- **Gotcha: hand React one `{ __html }` object per drawing.** React sets the markup again whenever it is handed a new object, even for the same string, and every pan move renders the component; `SliceView` therefore memoises the object on the svg string
  (`markup`). The tests prove it by the svg element being the same one after a pan, a zoom and the buttons.
- **Gotcha: no `will-change: transform` on the stage.** Chrome then keeps the layer at the scale it first drew it, so a picture zoomed in is that first bitmap enlarged and its text is soft. Without it the browser draws the svg again at the new scale and the text stays sharp; the 352-room check (20 wheel turns and 40 drag steps) took about the same time either way (1.5 s with it, 1.3 s without). Found by looking at the first Phase 8 showcase shot.
- The two zoom meanings are named apart: the row above the picture is the zoom between **levels**; the `+`, `−` and **Fit** buttons beside the picture are "Zoom the picture in", "Zoom the picture out" and "Fit the picture" (`components/PanZoomButtons.tsx`).
  The viewport takes touch gestures itself (`touch-action: none`: one finger pans, no pinch) and selects no text (`user-select: none`); the page still scrolls outside it.

### Floors (2026-12-25)

An area or a subzone with more than one floor shows a floor row (a button per floor, the drawn one `aria-pressed` and given the accent border) and an **Other floors** select beside it. The room, continent and world pictures have no floors and no select.

- **Faint floors.** The select maps to the renderer's `ghosts` option through `GHOSTS_BY_MODE` in `neutral/viewSettings.ts`: *This floor only* 0, *Nearby floors (2 up and down)* 2 (the default, as in the game client's window), *All floors* 8. The picture is always drawn with `align: 'slice'`
  (the frame of the whole slice, not of the drawn floor), so a room is at the same place on every floor and a floor change moves nothing under the view (the pose is the hook's, the stage is not refitted: the same view key). When the other floors together hold more rooms than the renderer draws
  (`MAX_GHOST_ROOMS`) it leaves them out and writes `data-ghosts="skipped"`; `SliceView` then shows a note (`role="status"`) saying so, in words.
- **Keys.** PageUp and PageDown are given to the hook only when the picture has floors and more than one of them (`onFloor`): the next floor **that has rooms** above or below the drawn one (floors 0, 1 and 5 step 1 to 5), nothing at the ends. With one floor, or on a level with none, the key is not taken and the browser keeps it.
- **A click on a faint room** (`[data-ghost-room]`, carrying `data-ghost-floor`) chooses that floor; the faint rooms have a pointer cursor. The floor buttons are the keyboard way to the same thing.
- **The stored choice.** `neutral/viewSettings.ts` keeps it under the key `shatteredmaps.view` in this browser: `{"floors":"this"|"all"}` only when it differs from the default (nothing is stored for *near*, and choosing the default again removes the key), a bad record, an unknown value or a failing read gives the default, a refused write
  still runs the page with the choice for this visit. `saveView` returns the settings the page runs with, which are what a reload reads (SETTINGS-01 to -03).
- **Gotcha: the floor button rule must beat the controls mixin.** The `controls` mixin styles every `.view button`, so the drawn floor's style is `.floors button.active`; a bare `.active` loses to it and the floor in use looks like the others (a stylesheet test and the browser check read the computed border).

### Links and the trace (2026-12-25)

- **An exit that leaves the picture, and a stairs arrow, go to the room they name.** The renderer writes `data-offpage-to` on the chip of an exit whose room is outside the drawn slice and `data-stairs-to` on a staircase mark. `SliceView`'s click reads them in the game client's order: the exit, a faint floor, the stairs, a room, an area or continent box. It calls the new prop `onGoTo(roomId)`
  (not given: those clicks do nothing). `NeutralApp` dispatches the store action `go-to`, which uses `neutral/goto.ts` (`placeOf`: the room's subzone and its floor, `null` floor for a room with no position, nothing for an unknown id or an alias) and sets **focus, floor and the room selected in one reducer step**
  (the plain `focus` action clears the floor, so two actions would flash the wrong floor). A room that is not in the map being shown (the candidates or the audited file, whichever is shown) changes nothing but the notice: "That room is not in this map."
- **The keyboard way.** The drawing cannot be tabbed through, so an exit that leaves the picture is also a button in a **Leaving this page (n)** list under the picture, named "The Well E → The Quay" (the whole map is indexed once, only when there is such an exit; an unknown target says "a room that is not in this map" and still gives the notice when pressed).
- **The trace.** The selected room is passed to the renderer as `trace` when it is on the drawn floor (or is on the room picture), has coordinates, and the level draws rooms; the renderer then draws a curve with an arrowhead from the chip of each tangled exit to the room it lands in, ringed in the line's colour. Selecting another room redraws without it. A picture of boxes and a room on another floor ask for no trace.
  The legend row for it is shown only while the picture holds `data-layer="trace"` (a trace that was drawn), not while `data-trace` is merely present: the renderer writes that attribute for any selected room, tangled or not, and a key for nothing on the screen would break LEGEND-02. The view does not move when a trace appears (the tiles keep their places; the hook shifts by moved tiles only).

### Finding a place (2026-12-25)

A **Find** box sits in a bar under the breadcrumb (`components/FindPanel.tsx`, `role="search"`) whenever a map with rooms is shown. Rules and wording are in [finding-and-browsing.md](finding-and-browsing.md#the-mapper-the-map-editors-page).

- **The index** (`neutral/find.ts`: `buildFindIndex`, `search`) is built by `NeutralApp` only while text is typed or rings are active (`EMPTY_INDEX` otherwise), from the map being shown, live rooms only. `search` returns the groups, the true counts, the `open` spot of each area and `matchIds`. The text goes through `useDeferredValue`, so the box stays responsive; the rings are recomputed from the query they were made with against whichever map is shown, so an edit or a view switch cannot leave a stale ring.
- **Choosing** goes through the store: a room is `go-to` (focus, floor and selection in one step), an area is `go-to` with `select: false`, a place is `focus`. `begin()` in `NeutralApp` first records the **origin** (focus, floor, selection) once, only when none is held, and bumps `focusRequest`; `SliceView` then puts the keyboard on the picture so Escape works. **Back to start** dispatches `go-back` with the origin (a missing focus or one that no longer exists falls back to `defaultFocus` with an ok-notice), then drops the origin and the rings. An exit that leaves the picture (the chip, the "Leaving this page" list, or a linked room in the room panel) is a first step too: `goTo` in `NeutralApp` records the origin when the destination's subzone is not on the breadcrumb of the focus being worked on (found at the owner's third test: there was no way back from another area). A stairs arrow, or a link to a room of the same picture, is not a step.
- **The rings** are `data-match="true"` set on the drawn floor's rooms by `SliceView` from its `matches` prop after the markup is injected (the markup is memoised, MARKUP-01, so a ring never forces a redraw). The stroke is `$stroke-match: #fff176`, at least 3:1 against the sheet and against a tile; review-state strokes later in the stylesheet win over it, as they do over the selected stroke.
- **Escape.** A window listener, present only while rings exist, clears them; it ignores an event that is `defaultPrevented`, and `SliceView` prevents the default only when its Escape cancelled an arrange drag, so one press never does both.
- **Gotchas.** The status hint is rendered only when it has words (an empty `role="status"` is announced and also made two status regions for the tests). The results region has its own `max-height` and `overflow: auto` and the dark `color-scheme` (OVERLAY-01, THEME-01). Tests: `find.test.ts`, `FindPanel.test.tsx`, `SliceView.find.test.tsx`, the "finding a place" block of `NeutralApp.test.tsx`, the "go-back" block of `store.test.ts`; browser: `Shattered-AI/tools/browser-test/map-editor-view-check.mjs`.

### The area finder (2026-12-25)

An **Areas** button in the find bar (`FindPanel`'s optional `onAreas` and `areasOpen` props; `aria-expanded`, `aria-controls="area-finder"`) opens `components/AreaFinder.tsx` under it. `NeutralApp` owns only `areasOpen`; the rules and wording are in [finding-and-browsing.md](finding-and-browsing.md#the-mappers-area-finder).

- **The setting.** `ViewSettings` gained `finder: 'list' | 'map'` (default `'list'`, E29). `saveView(change, storage)` now takes a partial change and lays it over `loadView(storage)`, because `SliceView` (floors) and `AreaFinder` (finder) each hold their own copy of the settings: a copy that saved from stale state would undo the other's choice. Only values that differ from the default are written; none left removes the key.
- **The picture.** `AreaFinder` renders `renderSvg(slice, { layout: 'grid', theme: 'dark' })` of `sliceMap(map, 'continent', id)` or `worldSlice(map)`, with its own `usePanZoom` (view key `finder:<id>`) and `PanZoomButtons`, and the markup memoised as one object per drawing (MARKUP-01). The current area gets `data-current="true"` from an effect (so the memoised markup is untouched), styled `$stroke-current` in `AreaFinder.module.scss`; the hover and current outlines are each at least 3:1 against the sheet, and the sheet is the same fixed `$sheet` as the map's (a test compares the two files).
- **What is drawn when nothing is placed** is a `role="status"` sentence and the list (E28); the unplaced test is the same as `SliceView`'s (`slice.areas.some(placement !== null)`).
- **Choosing.** `pickFinderArea` in `NeutralApp` calls `remember()` (the origin, once, and `focusRequest`), closes the panel and dispatches the plain `focus` action for the area, the same as a box click in `SliceView`; it does not use `go-to`, which needs a room, and an area may have none. The picker's choice falls back to the world (several continents) or the first continent when the continent it was showing has gone from the map.
- **Gotchas.** The list region has its own `max-height` and `overflow: auto` and the dark `color-scheme` from the mixin (E30). A heading is uppercased by the stylesheet, so a browser test reads `textContent`, not `innerText`. `getByRole('button', { name: 'Map' })` also matches "Unmapped …" area buttons: use the exact name. Tests: `AreaFinder.test.tsx`, `viewSettings.test.ts`, the "finding an area" block of `NeutralApp.test.tsx`, the Areas button block of `FindPanel.test.tsx`.

### The picture is dark (2026-12-25)

`SliceView` draws with `renderSvg(slice, { theme: 'dark' })`, the same palette the game client's map window and the C# page use, so a picture looks the same on every surface. The editor's own page is dark too (`color-scheme: dark`
from the `controls` mixin), but the picture is a fixed **island**: its sheet colour is `$sheet: #17191d` in `SliceView.module.scss`, which is the renderer's dark label halo, not a theme variable, so a label's outline and the sheet are one colour (the stylesheet test
`SliceView.theme.test.tsx` fails if the two drift). The strokes the editor adds over the drawing (hover, selected, review accepted, edited and rejected, the Arrange ghost outline) are the dark-sheet values `$stroke-hover`, `$stroke-accepted`, `$stroke-edited`,
`$stroke-rejected` and `GHOST_STROKE` in `SliceView.tsx`; each is at least 3:1 against the sheet and against a tile (the faded tile of a rejected room included, which is why a rejected room is drawn at opacity 0.85 and not lower). The same test asserts the numbers.

The room panel shows the title, number, terrain, position, description, the exits with state, confidence, walks and where each leads, the **baseline**
(what is always there, what was only seen, what used to be there, with the visit counts), and where every part of the record came from
(source, author credit, date, and the review history).

### Workflows (as built)

**A pointer or key on the picture.** Everything below happens in `SliceView` and `usePanZoom`; the pose is the hook's, so a pan or a zoom never draws the svg again.

```mermaid
flowchart TD
  A["Pointer down on the viewport"] --> B{"Arrange on and a movable thing under the pointer?"}
  B -->|"yes"| C["Arrange drag: a ghost outline, cells counted at the zoomed scale"]
  B -->|"no"| D["A pending pan"]
  D -->|"moves past 4 px"| E["Capture the pointer and pan the stage"]
  D -->|"released under 4 px"| F["A click, read in this order"]
  E -->|"released"| G["The click that ends the drag is swallowed once"]
  F --> H["An exit that leaves the picture, then a faint floor, then a stairs arrow, then a room, then an area or continent box"]
  H --> I["Exit and stairs go to their room, a faint floor chooses that floor"]
  W["Wheel over the viewport"] --> X["Zoom around the pointer, the page does not scroll"]
  K["A key on the focused viewport"] --> L["Arrows pan, plus and minus zoom, Home fits, PageUp and PageDown change floor when there are 2 or more"]
  K --> M["Keys typed in a field, or with Ctrl, Alt or Meta, are left alone"]
```

**Finding a place to look at.** The two finders share one memory of where the viewer was before the first choice.

```mermaid
flowchart TD
  A["Open a map"] --> B["The first continent's picture"]
  B --> C["Pick an area from the buttons under the picture, or press a level in the zoom row"]
  B --> D["Type part of a room, area or continent name in Find"]
  D --> E["Results grouped by continent and area with true counts, rooms cut at 500, places cut at 20"]
  E -->|"choose an area"| F["go-to: that area opens on the floor and subzone holding most matches, matches ringed, nothing selected"]
  E -->|"choose a room"| G["go-to: its subzone and floor open, the room is selected and ringed"]
  E -->|"choose a place"| P["focus: that continent or area opens, matches ringed"]
  B --> I["Areas button opens the area finder"]
  I -->|"Map"| J["The continent or the world as a picture with its own pan and zoom, a box opens its area, the current area is outlined"]
  I -->|"List"| K["Continent headings with area buttons and counts"]
  J -->|"choose an area"| Q["focus: the area opens as a click on its box does, the panel closes"]
  K -->|"choose an area"| Q
  F --> H["Back to start appears, it returns to where the FIRST choice was made from"]
  G --> H
  P --> H
  Q --> H
  F --> R["Esc takes the rings off once the picture has the keyboard"]
  B --> S["A stairs arrow opens its room on its floor, this is not a step for Back to start"]
  B --> T["An exit that leaves the picture (chip, list, or a linked room in the room panel) opens its room"]
  T --> H
```

### Files it opens and writes

| File | Opened with | Notes |
|---|---|---|
| Candidates | "Open candidates…" | a neutral map file (plain or gzip, which is how the Azah area files are stored) or a DslMapper document; validated strictly, the reasons shown when refused |
| Audited | "Open audited…" | a neutral map file; replaces the audited file after a yes |
| Audited, written | "Download audited file" | a plain neutral map file (`audited-map-<date>.json`), the layer the rest of the pipeline reads |
| Review log, written | "Download review log" | every decision with its note and date (`review-log-<date>.json`) |

The audited file and the log are kept in the browser (`localStorage` keys `shatteredmaps.audited`, `shatteredmaps.review`); the candidates are not, they
are opened again from their file. If the browser refuses the write, an alert says to download the file now.

A DslMapper document is read by `neutral/adapter.ts`: continent > area > one subzone "Main" > rooms, exits to links (`confirmed` keeps 0.95, every other
status is a `candidate` at 0.6, an exit with no or a missing target is an `unknown-target`), the catalog kept. Nothing is dropped silently: a report is shown
with what has no field (world, doors, one-way flags, room flags, objects, interactions, area primary room), the rooms whose area the catalog does not list
(kept under their continent in a placeholder area), and the grid change: the seed steps 4 across and 2 down, so the adapter divides it to one unit per
step and moves a room to the nearest free cell where rounding would stack two (9 of 176 in the seed). 176 rooms in, 176 out; the result passes the strict validator.

### Candidate review

```mermaid
flowchart LR
  C["Candidates file<br/>(Copilot walked layer, Azah import,<br/>DslMapper document)"] --> V["Viewer: zoom to a place,<br/>pick a room or an exit"]
  V -->|accept, with a note| A["Audited layer file<br/>(plain neutral map file)"]
  V -->|accept with changes| A
  V -->|reject, with a note| L["Review log"]
  A --> L
  A --> D["Download: audited-map-DATE.json"]
  L --> D2["Download: review-log-DATE.json"]
```

```mermaid
stateDiagram-v2
  [*] --> candidate
  candidate --> accepted: accept
  candidate --> edited: accept with changes
  candidate --> rejected: reject
  rejected --> candidate: put back in the queue
  accepted --> edited: change it in the audited file
  edited --> edited: change it again
```

The rules are in `neutral/review.ts`, pure functions that never change their inputs:

- **Accepting a room** copies it with its continent, area and subzone (names, placement, kind), its baseline and sources. It brings only the exits whose links
  are already accepted. A room number (`vnum`) that another accepted room has is refused.
- **Accepting a link** accepts its starting room first when needed and sets the room's exit slot. A link to a room that has not been accepted is marked
  `offPage`, which the strict validator allows, so the audited file is valid after every single step.
- **Every record keeps its own sources** and gains one (`manual`, ref `review`, the date); a room also gets a history line with the curator's note, a link
  gets the source only. The decisions with notes are the review log, a second file, because the audited file is a plain map file other tools read.
- **Accept all in this view** uses one working copy for all of them (a copy per item would be quadratic on a thousand rooms); items that cannot go are skipped with their reason.
- **Changes** to an accepted room (title, terrain, description) or link (where it goes, candidate or confirmed) are recorded as `edited` with the names of the fields.

## Export to the Builder (Phase 24)

With the audited map shown and an area or subzone in focus, `components/ExportPanel.tsx` makes a Merc `.are` file with the core's `exportMerc` and shows
its report; `builderExport.ts` holds the pure parts (file name default, the number range, the request body, the remembered range in
`shatteredmaps.export`). The page only produces the file and a `{ file, text }` request body: the Builder's preview is a bearer-guarded `POST`, the Mapper's
page rules allow no other origin, and the commit must stay the owner's act in the Builder, so the Mapper never calls it. Mapping, room number rule and the report:
[builder-export.md](builder-export.md). Tests: `neutral/builderExport.test.ts`, `neutral/components/ExportPanel.test.tsx`; the container check is `mapper-export.mjs` of the plan folder.

## Layout files (2026-12-24)

`components/LayoutPanel.tsx` loads a MUD Builder layout file (`shattered-room-layout`) onto the audited map and exports the focused area as one. `layoutApply.ts` calls the core's `applyBuilderLayout` (rooms matched on room number, `z` kept, nothing added) and writes one `edited` review-log line per room that moved; the reducer action is `apply-layout`. The format, the matching rule and the owner's script are in [builder-layout.md](builder-layout.md). Tests: `neutral/layoutApply.test.ts`, `neutral/store.test.ts`, `neutral/components/LayoutPanel.test.tsx`.

## Arranging by hand (2026-12-24)

The **Arrange** bar above the picture (`components/ArrangeBar.tsx`) turns the picture into something to drag on. Which mode a drag is in is shown three ways (2026-12-25, found at the owner's own test, plan Phase 9): a pill beside the buttons (`data-mode="pan"` or `"arrange"`, a mark and words: ✋ Pan mode, ✥ Arrange mode, ✋ Pan only when `unavailable` is set), the picture's edge in the accent colour while `data-arranging` is on the viewport, and the `move` cursor over a box or room that a drag would move (the empty sheet keeps the grab hand because a drag there still pans). The pill is "arrange" only when Arrange is on, something at this level can move and the seed is not shown. It works on the **audited** map only, at the world, continent, area and subzone views
(not the room view, whose neighbours are derived). What a press and drag moves depends on the level:

| View | A drag moves | Lands on |
|---|---|---|
| World | a continent's box | the cell, as the box's corner (size kept) |
| Continent | an area's box | the cell, as the box's corner (size kept) |
| Area | by default **one room** (the one pressed); with the bar's **Whole subzone** choice, the subzone of the room that was pressed, as one block | the cell, on the room's own floor; or the block's top-left corner (every floor and every room of it moves together) |
| Subzone | one room | the cell, on its own floor |

At an area the bar shows a **Drag moves: One room / Whole subzone** switch (`grain` in `NeutralApp.tsx`, `'room'` or `'zone'`, default `'room'`, not stored; `targetOf(map, focus, element, grain)` in `arrangeDrag.ts` decides, and the other levels ignore it). It was added after the owner's test found that a drag at an area moved the whole subzone when tiles were expected (2026-12-26). **Snap or free** (plan `2026-12-26_map-editor-free-placement-mode`): the way a drop lands is chosen by the bar's **A drop lands: Snap to cells / Free** switch, shown only while arranging and only when the host sets `FREE_PLACEMENT=true` (`whoami.freePlacement`, read into `NeutralApp.tsx` as `freeAllowed`). The chip beside it says **Snaps to whole cells** or **Lands between cells**. The choice is remembered in the browser under its own key `shatteredmaps.placement` (`placementMode.ts`: only `free` is stored, `snap` removes the key, one choice for every world), and a stored `free` is ignored when the host does not allow it. Holding **Alt** while letting go lands that one drop free when the chosen way is snap (it never forces a snap while Free is chosen; `landModeOf` in `SliceView.tsx` reads it from the pointer event of that drop). Free lands on hundredths of a cell (`land` in `arrange.ts`: `roundPosition`); snap lands on the nearest whole cell. With the flag off the bar has no switch and every drop snaps, Alt included, and the server refuses a save that carries a decimal.

**The overlap rule** (`tooClose` in core `positions.ts`): two live rooms on the same floor of an area must stay at least half a cell apart on at least one axis (`MIN_APART` 0.5); a drop closer than that is refused with the reason in the notice, and nothing is staged (`That cell is taken.` for the very same position, `That is within half a cell of another room.` otherwise; a block says `Part of it would land ...`). A room that stays where it is is never refused, and the continent and area boxes keep landing without an overlap refusal (the seed has overlapping boxes). `cellsMoved` in `arrangeDrag.ts` rounds where the thing would stand, not the movement, so a thing that already sits between cells snapped to a cell lands on the cell the dashed outline shows.

```mermaid
flowchart TD
  A["Drag ends at a point"] --> M{"Mode Free, or Alt held?"}
  M -->|"no"| B["snap: nearest whole cell"]
  M -->|"yes, and the host allows it"| F["round to two decimals"]
  B --> C{"Another room within half a cell on this floor?"}
  F --> C
  C -->|"yes"| D["Refuse: too close to another"]
  C -->|"no"| E["Store x and y"]
```

While arranging, an area shows the rooms of all its subzones together (the chooser, which keeps each subzone's own grid apart, is for reading). Things that have no place yet are listed
with a **Place** button that puts them beside the placed ones; a continent's first box is as large as the box its placed areas span.

How it works: `SliceView.tsx` reads `data-step` from the picture's root (the core writes the size of one grid step in picture units: 16 for a box picture, the tile pitch for rooms) and measures how the
picture is scaled on screen (`arrangeDrag.ts`), so pixels become cells (whole, or hundredths in free mode) without the page knowing a renderer constant. A press that stays within 4 px is a click (select, open); past that the picture takes
the pointer, dims the thing, and draws a dashed outline on the cell it would land on; letting go reports the cell once. **Esc**, or the browser cancelling the pointer, lets go with nothing moved. The reducer
(`store.ts`, actions `arrange-move`, `arrange-reset`, `arrange-undo`) calls `arrange.ts`: a move is refused, with the reason in the notice and nothing staged, when it leaves the grid
(`LIMITS.maxCoord`) or lands a room closer than half a cell to another live room of the area on that floor (a room that stays where it is is never refused: the seed has overlaps of its own).

- **The seed is never lost.** The store keeps `arranged`: the seed's value, by id, of everything moved by hand (`null` = it had none), persisted under `shatteredmaps.arrange`. **Show seed** draws the audited map with those put back (read-only);
  **Put this level back** puts back everything shown at this level (a subzone brings its rooms); both survive a reload.
- **Undo** takes back the last 50 steps of this session. Any other change to the audited file or the log empties the list (an old step would no longer fit); a Builder layout import is a step too.
- **Review log.** One `edited` line (`position`) per room a step moved; continent, area and subzone moves write none (the log's kinds are room and link).
- **Map layout panel** (`components/MapLayoutPanel.tsx`, below the layout files): **Export map layout** writes everything moved since the audited file was opened as a `shattered-map-layout` file, and **Load a map layout file** previews and applies one (store action `apply-map-layout`, one Undo step, a log line per room). The format, the world choice and the owner's script are in [map-layout.md](map-layout.md).

Tests: `neutral/arrange.test.ts`, `arrangeDrag.test.ts`, `panZoom.test.ts`, `usePanZoom.test.tsx`, `store.test.ts`, `persist.test.ts`, `state.test.tsx`, `components/SliceView.arrange.test.tsx` (it also holds the pan-versus-arrange matrix), `components/PanZoomButtons.test.tsx`, `components/ArrangeBar.test.tsx`, `components/MapLayoutPanel.test.tsx`, `components/ZoomControl.test.tsx`, `NeutralApp.test.tsx`; the container checks are `maps-arrange-check.mjs` and `map-editor-view-check.mjs` (pan, zoom, keys, touch, 352 rooms) in `Shattered-AI/tools/browser-test`.

## The tests (Phase 23)

`neutral/adapter.test.ts` (the seed in and out, ids, vnum rules, the grid pitch and cell nudging, the report), `zoom.test.ts`, `review.test.ts` (every rule above,
every refusal, the valid-after-each-step property), `store.test.ts`, `fileio.test.ts` (including a real gzip), `persist.test.ts`, and the components:
`ZoomControl.test.tsx` (keyboard), `SliceView.test.tsx` (a gap, a conflict and an off-page arrow as their own elements, the levels, the cap on listed
rooms, escaping), `RoomPanel.test.tsx` (the baseline sections, MAPID-01), `NeutralApp.test.tsx` (the whole flow). Fixtures: `src/testing/neutralFixtures.ts`.
`mapper-neutral.mjs` of the plan folder drives the container end to end (31 checks, including the 1,000-room slice, the downloaded file against the
strict validator and the dark-theme classifiers).

## Publishing from the editor (2026-12-26)

The DSL world has a **Publish…** button in the account bar (`components/AccountBar.tsx`, dialog `components/PublishDialog.tsx`). It exists only when all of these hold: `whoami.can.publish` (builder or higher), the world's entry in `GET /api/worlds` carries a `publish` block, and that block says `enabled`. `serviceClient.ts` reads `publish` on the capabilities as OPTIONAL (an older server without the key is still the server), and `publishWorld(world, baseRevision)` posts `/api/worlds/:world/publish` ([map-editor-server.md](map-editor-server.md#post-apiworldsworldpublish)). `serviceState.tsx` holds the marker (the revision last published, from the worlds list and from each answer) and `publishBlocked`, the one reason the button is closed, in this order: no block, host off, not allowed for the account, saving or loading, the published folder (`publishFolderWarning`: `newer`, `unknown` or `unreadable`, from the world's `publish.folder`; the account bar shows the same sentence beside the button, and a manager's wording names **Replace from source…** where another account's says a manager has to), unsaved changes (the server publishes its saved copy, so the page must have none), revision 0, revision already published. The confirm names the revision, the area and room counts, that the files are the ones the web game client and the mobile client read, and, where the host also writes the DSL repository's release folder (`publish.release`), that both are written and that production shows them once that repository is committed and deployed (otherwise: after the owner's next deploy). A publish that finds the folder changed (409 `folder-changed`) marks it `newer` and closes the button; Replace from source marks it `current` again.

**Save to server asks first** (`components/SaveDialog.tsx`, opened from `FileBar.tsx`): it names the world and the revision the save would make, counts what changed since the shared map was loaded (`saveSummary()` in `serviceState.tsx`, compared on demand, never during render; "could not be itemised" when the comparison cannot say), says that saving does not publish, and sends nothing until **Save revision N** is pressed. Cancel and Escape store nothing, a click outside does nothing, and the focus goes to the dialog, not to the confirm button. Tests: `SaveDialog.test.tsx`, `SaveDialog.summary.test.tsx`. A refusal from the server is shown as it is worded; a 401 signs the page out as for a save. Tests: `PublishDialog.test.tsx`, `AccountBar.test.tsx`, the publishing tests in `serviceState.test.tsx` and `serviceClient.test.ts`, and `ServiceGate.worlds.test.tsx`; the browser check is `map-editor-view-check.mjs` in Shattered-AI.

## Known limits

- On the plain Mapper (no server) the review panel accepts and rejects but does not write to a server: the audited file leaves the browser by download. On the editor host the shared map is saved with **Save to server** (above). The owner turns it into the
  slices the C# site serves with `publish-audited.mjs` (see [world-map-api.md](world-map-api.md)), or, on a dev host that switched it on, a builder presses **Publish…** for The DSL (next section); either way the owner then commits the folder. The Azah candidates stay
  out of `wwwroot`: the local site reads them from Copilot's private folder (a read-only mount).
- An area with several subzones is chosen from a list; the continent-level picture needs `placement` values, which the Azah import writes and **Arrange** can now write by hand.
- A DslMapper document is opened as candidates, not edited in place; the classic editor that made such documents is retired.
