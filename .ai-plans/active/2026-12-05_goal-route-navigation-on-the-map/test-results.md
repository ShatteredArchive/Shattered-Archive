# Test results: Set a destination on the map and be guided there by the fastest route

Item: item.md · Plan: tech-plan.md · Started: 2026-12-06 on branch feature/Autopilot-and-more

## Baseline (2026-12-06, before Phase 1)

Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build` · `pnpm --filter @shatteredarchive/shattered-maps-core test` · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client test`

Results: core build OK · core tests 718/718 (39 suites) · game-client typecheck OK · game-client tests 5382/5382 (335 suites). Green.

Tree at the start: the owner already had uncommitted edits in `questbot.plugin.ts`, three plugin-config tests, `routeOverrides.test.ts`, `classes.json` and one new `questbot.plugin.areaDoors.test.ts`; none of them are this work's (`git status --short` kept in the session scratch).

## Phase 1 — Pure route search in the shared map package (2026-12-06)

Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build` · `pnpm --filter @shatteredarchive/shattered-maps-core test` · `pnpm --filter @shatteredarchive/shattered-maps-core test --coverage --collectCoverageFrom="src/route/*.ts" --testPathPatterns=route` (a path filter works after the script name, without a `--`) · `pnpm typecheck` · `pnpm exec eslint services/shattered-maps-core/src/route services/shattered-maps-core/src/index.ts` · `pnpm exec prettier --check services/shattered-maps-core/src/route`

Results: build OK · typecheck OK (game-client) · lint OK · core tests 750/750 (41 suites; 32 new in `route/`) · coverage of `route/*.ts`: 100% statements, 100% branches, 100% functions, 100% lines.

Tests added: `route/findRoute.test.ts` (cheapest of two paths; start is a goal; nearest of several starts and goals; deterministic on equal costs; water avoided and counted; no route when avoiding leaves none; a start standing in an avoided area, sector or maze still works; the goal's area is not avoided and another room of an avoided area is; a goal inside a maze with a maze on the way skipped; unknown sector, kind and area are neutral; a door costs extra and is flagged, a heavier door cost sends the route round; a locked door blocked unless allowed; an `unknown-target` and a `conflict` link never used and counted, a `candidate` link used; up and down; a shortcut only as the first step, a stray shortcut on a middle room ignored, offered again when the start moves, not taken when dearer; `limit` past the cap and a 25,000-room synthetic grid inside it; `start-unmapped`; an unmapped middle room just not crossed; `error` when the graph throws or reports an error; `aborted` before, during and when a throw follows an abort; a stale dearer heap entry; no room or goal asked twice), `route/steps.test.ts` (command words for the ten slots, door, floor change, shortcut command, empty path, an edge with neither).
A mutation check proved the tests bite: with the shortcut guard and the unsure-link guard removed, 3 tests fail.

Edge cases covered: C11 and RUNLOOP-10 (unknown sector and kind neutral), E6 (limit, not no-route, with the expanded count), E7 and MAPID-06 (unsure links never traversed, counted in `skips.unreliable`), E8 (locked blocked unless allowed, door costs and is flagged), E9 (maze skipped on the way, a goal inside allowed), E10 (`u` and `d`, floor change), E21 and MAPID-07 (shortcut only from a start room, from the new start after a move).
Classifiers proposed / approved and added / declined: none new in this phase (MAPID-06 and MAPID-07 were written before it, step 1.0).
API: none in this phase. Incremental screenshots: none (no UI).
Docs: none yet, they land in Phase 14 (a developer-only module with no user-visible effect on its own).
Skipped verification: none.

Notes on the build: the core has no DOM or Node types, so the signal is the structural `RouteSignal { aborted }` (a real `AbortSignal` fits); see amendment A1.

## Phase 2 — Reading the map for routing (2026-12-06)

Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build` · `pnpm --filter @shatteredarchive/shattered-maps-core test --coverage --collectCoverageFrom="src/route/*.ts"` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm exec prettier --write <changed files>` · `pnpm --filter @shatteredarchive/game-client test --testPathPatterns="features/worldmap" --coverage --collectCoverageFrom="apps/game-client/src/features/worldmap/route/*.ts"` · the whole game-client suite · API check script against `http://localhost:5000`.

Results: core build OK · game-client typecheck OK · lint OK (api.ts, api.test.ts, route/, layeredApi.ts and its test, core route/ and index.ts) · core tests 752/752 (41 suites) · game-client tests 5436/5436 (337 suites) · coverage: core `route/*.ts` 100/100/100/100; game-client `route/areaMeta.ts` and `route/routeGraph.ts` 100/100/100/100, `worldmap/api.ts` 100/100/100/100.

Note: midway the owner's own in-progress `PluginConfigModal.test.tsx` (edited at 10:27, expecting a `customAreas` setting) had 3 failing tests that are not part of this work; the owner finished that change and the full suite was green on the final run. They were not touched here.

Tests added: `api.test.ts` (`getAreaLinks`: valid rows kept and damaged ones dropped, cached, answers with no list rejected, http refusal, offline and abort passed on, asked again after a site restart; `getAreaMeta`: flags and gateposts decoded, a flag list holding a non-string not trusted, notes cut to 300, a damaged entry dropped, paging by `nextOffset`, an empty page ends the loop, 20 pages at most, a failing page passed on, an answer with no areas list `invalid`, a non-default world refused with http 404 and no request, asked again after a restart), `route/areaMeta.test.ts` (join, kingdom names and order, unmapped kingdom counted, unknown flags ignored, gateposts de-duplicated by name with the first copy kept, first area-link row wins, a shared map area listed once; `loadAreaMeta` ready, unavailable for a client without the calls and for http 404 of either call, error for any other failure, links not asked when the agent areas failed), `route/routeGraph.test.ts` (edges with direction, state and door, a no-target exit left out, sector, kind and floor, a room with no exit, an area loaded once also under concurrent asks, `getRoomArea` asked once per unknown room, a room past an exit resolved from the area's beyond list with no question, 404 giving `unmapped`, any other failure giving `error` with `lastError`, an aborted call giving `error`, a failing load giving the load back to the cap, corridor refusal not loading the area, the cap giving `limit` while loaded areas still answer, a real `findRoute` through three areas with the door cost, `limit` not `no-route` when the cap cuts the way, an avoided area, `areaCorridor` for margin 0, 1 and default, several starts and goals, one-way exits, a count of nothing, null cases), `mine/layeredApi.test.ts` (the two calls forwarded to the base client with its own `this`, absent when the base has none), core `route/findRoute.test.ts` (the two `limit` and `error` cases added after Phase 1).

Edge cases covered: E5 (a failing or aborted load is `error` with the failure kept, never a partial path; findRoute test shows `limit` instead of a route), E6 (cap gives `limit`), E13 (an unmapped kingdom counted and not offered), E14 (`unavailable` for a site or world without the calls, and the route search itself runs without them), C17/APICACHE-01 (below).
Classifiers proposed / approved and added / declined: none new in this phase.

API (C17, APICACHE-01), against the local site, each URL asked with the client origin `http://localhost:30080` and with a second origin, and with a second query string:
- `GET /api/world-map/area-links` and `?x=1` -> 200 both times, identical body for both origins, 318 rows, row keys `areaId, continent, continentValue, mapAreaId, mapContinentId, mapAreaName`; `Access-Control-Allow-Origin: http://localhost:30080` for the client origin and none for the other origin (an allowlist, as intended); `Vary: Origin` present; `Cache-Control: public, max-age=300`.
- `GET /api/agent/areas?limit=500` and `?limit=500&offset=0` -> 200 both times, identical body for both origins; 483 areas (`total` 483, no `nextOffset`), 191 with gateposts, 13 kingdoms, 2 dangerous; same CORS and `Vary: Origin` behaviour; `Cache-Control: public, max-age=600`.
- Joined as `areaMeta` does: 13 kingdoms, 12 with a map area, 165 areas with none, 2 dangerous areas mapped. Matches the plan's 483 / 191 / 12.
- Not done: the plan also named `GET index` and `area/az-a383?limit=300` (unchanged routes, already covered by the existing client tests) and `limit=3` as the second query string (`?x=1` and `offset=0` were used for area-links and agent areas respectively). Wording: the plan said "allow-origin on every answer"; the foreign origin gets none by design, the client origin gets it on every answer.

Incremental screenshots: none (no UI).
Docs: indexes updated: `apps/game-client/src/features/worldmap/.ai-context` (route/ module note), `.../worldmap/mine/.ai-context` (the two forwarded calls). `docs/shattered-maps/world-map-api.md` will name the two new calls in Phase 14. Doc impact check: `docs/shattered-maps/finding-and-browsing.md` checked, still accurate: it describes search merging and `layeredApi` still does exactly that; `docs/shattered-maps/room-popup.md` checked, still accurate: `layeredApi` still answers own rooms without a call, the two new calls only forward; `.ai-code-review/20261017-1350-pr160-crafting-helper/findings.md` unrelated change: the owner's `questbot.plugin.ts` edit, not this item.
Skipped verification: none.

## Phase 3 — Destination, options and the route service (2026-12-06)

Commands: `pnpm exec prettier --write <changed files>` · `pnpm typecheck` · `pnpm exec eslint apps/game-client/src/features/worldmap/route apps/game-client/src/features/worldmap/useWorldMap.ts apps/game-client/src/features/worldmap/useRoute.test.tsx apps/game-client/src/features/worldmap/mine/layeredApi.test.ts` · `pnpm --filter @shatteredarchive/game-client test --testPathPatterns="worldmap/(route|useRoute)" --coverage --coverageReporters=text --collectCoverageFrom="apps/game-client/src/features/worldmap/route/*.ts"` (the package script runs the whole game-client suite in band) · `node scripts/check-doc-impact.mjs <item folder>`

Results: game-client typecheck OK · lint OK · prettier OK · game-client tests 5518/5518 (341 suites) · coverage of `route/*.ts`: areaMeta, destination, routeGraph, routeService, routeSettings all 100% statements, branches, functions and lines. The core was not touched in this phase (752/752 from Phase 2).

Tests added: `route/routeSettings.test.ts` (defaults, defaults never handed out as one shared list, one world's record never read by another, only differences written and a field back at its default removed, an emptied kingdom list read as none, keys of a later build kept on write and on reset, listeners told and let go, field-by-field fallback, bad kingdom ids / repeats / more than 64 dropped, non-object records, damaged JSON gives the defaults with one warning that holds no stored text, a non-object JSON record, storage that refuses reading or writing or is absent, the browser's own storage and one shared store per world, the terrain words of each option), `route/destination.test.ts` (set, clear and notify only on a change, refusal of no room / an empty id / a non-string / a bad source keeping the old one, rooms de-duplicated and capped, label trimmed, capped and named when empty or not text, an area id that is not text ignored, listeners leave, one store per world), `route/routeService.test.ts` (a route from a sure start with steps, rooms, areas and marker; a tentative route from a guess with the candidate count; an area destination; a destination chosen before the position is read; no flicker while a route is shown; unavailable states for no position, offline, not published, unmapped and ambiguous with the destination kept; You are here sure and unsure; no route naming water, a maze, a kingdom, a locked door, air and oceans, and null when nothing helps; a dangerous goal's own area exempt and the dangerous areas sent to the search; the skip counts; the marker moving along the route with no new search and arrival at the goal clearing the destination; one search per off-route arrival; a guess searching again; arrivals ignored with no destination or another world shown; computing when the world becomes the one shown; the destination taken away; options changing; the newest destination winning; the last user leaving dropping the work; counted binding; computing on the first bind; kingdoms the map lacks dropped; options the site cannot apply reported; facts read again only when old and a destination that left the map cleared with a notice; an area destination the map lacks cleared; errors of the room lookup, the index, the facts and an area read; limit, start-unmapped, error, aborted and a throwing search; five tests that replace a search while it waits at each await), `useRoute.test.tsx` (idle, no-position, clear, refused destination, one service per world until reset, one world's destination not reaching another's route and following the world shown).

Edge cases covered: C1 and MAPID-02 (tentative from a guess, nothing from an ambiguous area), C14 and EVENTBUS-02 (one arrival, one search, only `onPlaced` listened to), C16 (only differences written, field-by-field, dropped key resets the live value, one normaliser, emptied kingdom list, keys of a later build kept), E1 (every unavailable state, destination kept), E2 (You are here), E3 (blocking option named), E4 (facts and index read again when old, a gone room clears the destination with a notice), E11 (off-route arrival searches again quietly), E12 (newer search wins, five wait points), E22 (kingdoms the map lacks dropped), E23 (stores, services and settings keys per world; inactive world computes nothing).
Classifiers proposed / approved and added / declined: none new in this phase.
API: none in this phase. Incremental screenshots: none (no UI).
Docs: `.ai-context` of `worldmap/` (route service, destination, options) and of `worldmap/mine/` (forwarded calls) written; `docs/shattered-maps/surfaces.md` row of `useWorldMap.ts` updated; the developer doc `route-guide.md` lands in Phase 14. Doc impact: the other findings name `destination.ts` by coincidence of file name (`docs/auth-server.md`, `docs/claude/emulator-testing.md`, `docs/game/simulacrum-admin.md`, `docs/mud-builder/README.md`, `docs/scripting/script-samples/legacy-tell-sound.md`, `docs/shattered-maps/import-azah.md`, `docs/shattered-maps/locating.md`, `docs/standards/edge-cases/automation-run-loops.md`, `docs/standards/edge-cases/expo-native-upgrade.md`, `docs/superpowers/specs/2026-09-17-crafting-orders-design.md`): checked, still accurate: they describe other files or the English word, not `features/worldmap/route/destination.ts`. `docs/shattered-maps/worlds.md` and `docs/game-client.md` (`useWorldMap.ts`): checked, still accurate: they say the client and session are per world, which stays true; Phase 14 adds the route service to them.
Skipped verification: none.

## Phase 4 — Guidance in the map window (2026-12-06)

Commands: `pnpm exec prettier --write <changed files>` · `pnpm typecheck` · `pnpm exec eslint apps/game-client/src/features/worldmap <the route components and their tests> apps/game-client/src/components/WorldMapWindow.tsx` · `pnpm --filter @shatteredarchive/game-client test --coverage --coverageReporters=text --collectCoverageFrom=<the changed components, route/*.ts, useWorldMap.ts>` (the package script runs the whole game-client suite in band) · `node scripts/check-doc-impact.mjs <item folder>` · `node .ai-plans/active/<item>/playwright/route-guide-window.mjs`

Results: game-client typecheck OK · lint OK (no warning left) · prettier OK on the new files · game-client tests 5597/5597 (347 suites) · coverage 100% statements, branches, functions and lines of MapRoutePanel, MapRouteSettings, MapAreaPicker, MapRoomSearch, MapLegend, useWorldMap.ts and every `route/*.ts`; WorldMapWindow.tsx 100% statements, functions and lines, 98.8% branches: the branches left (lines 409, 736, 754, 767, 775 and 871 of the file) are older code that this phase did not touch, the one new unreachable branch (a tile with no points) was removed in favour of the file's own convention. The core was not touched in this phase.

Tests added: `components/MapRoutePanel.test.tsx` (next step with steps left and the door and floor flags, the steps already walked dropped and one step in the singular, the end of the route, a shortcut named by its command, a room fog hides named by its direction only and never its title, the goal never given a title of its own, a guess saying how many rooms, searching and idle with a notice, arrived sure and unsure, no route naming the option or none, limit, error, each of the seven unavailable reasons with the destination kept, an option the site cannot apply said out loud and its chip struck, every option as a chip, the areas crossed shown only when more than one is named, Clear, Options and Close, one body that scrolls with the state in a polite status), `components/MapRouteSettings.test.tsx` (the options as they are, each switch writes its patch, only kingdoms on the map listed by the map's names with the count of those that are not, a kingdom added and taken off keeping the others, the reading state with the kingdom and dangerous options off, a site without the agent routes or the area links or a client without either call each saying so plainly with both options disabled and the others working, a site failure, an answer after the screen has gone ignored, Use the defaults, Back, Close), `components/WorldMapWindow.route.test.tsx` (rooms ahead marked, goal ringed and one line through the centres, the line takes no pointer events and a click on a tile under it still selects it, the marker moving along the route, a guess dotted, a route that leaves the floor drawn in pieces, a destination ringed before it has a route and a whole area not ringed, the route taken off and the picture's transform unchanged throughout, the route button and its state mark, Clear, the options and Back, kingdoms unavailable text, one panel at a time with the legend and Escape closing it first, fog hiding a room's name in the steps, a clicked room's Go here with the destination, the panel opened and no visit recorded, Go here only with a room selected, Go from the search for the held matches, Go to an area from the list, Go to this area from the status line, an area with no room saying so), `components/MapRoomSearch.test.tsx` (no Go without the callback, Go for one match and for every match held without another request, a match that sat on the second page of the answer), `components/MapAreaPicker.test.tsx` (new: Go loads the area and hands it over whole, the name still opens it for looking, no Go without the callback, a failed load), `components/MapHelp.test.tsx` (the route section), `route/destinations.test.ts` (a room, a match, every match, an area, an area with no room, the cap), `route/routeGraph.test.ts` and `route/routeService.test.ts` (titles and area names in the route), `useRoute.test.tsx` (the options of the world shown, changed and put back) and `useRoute.search.test.tsx` (the shared service reaches the page's own map client and shows its failure).

Edge cases covered: C2 (a room fog hides is named by direction only; panel test and window test), C3 (a Go on a match of the second result page, built from the held matches without another request; MapRoomSearch test), C20 (the line takes no pointer events and a tile under it still takes the click; window test; hit testing in a real browser is the Playwright check), C22 (headline and steps in the panel's one scrolling body; the real scrolling and the fit inside the smallest window are the Playwright check), C23 (state by `data-state`, `aria-live`, `aria-current`, `aria-expanded`, `data-applied`), E13 (only kingdoms on the map listed, the others counted), E14 (kingdom and dangerous options disabled with the reason when the site has no facts), POINTER-04 (the stage transform does not change when a route shows, changes or goes), MAPID-04 (choosing a destination records no visit).
Classifiers proposed / approved and added / declined: none new in this phase.
API: none in this phase.
Incremental screenshots: `phase-04_route-drawn.png`, `phase-04_route-line.png` (panel closed, the orange line and the pink ring on the picture), `phase-04_route-settings.png`, the same three in the `slate-amber` theme (`-slate-amber`), and `phase-04_route-drawn-small.png` (the smallest window, 300x240). Taken by `node playwright/route-guide-window.mjs` against the client rebuilt from the current source with `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml build game-client` and `up -d --no-deps game-client` (the owner asked for the build and deploy). 36/36 checks pass: the Route button, an area opened from a search, a way found between two rooms (placed with the window event the game's own room tracker sends, no game connection), the panel naming the next step with its state group, one `data-route-line` with `pointer-events` none (C20), the rooms ahead marked and the goal ringed, the picture's transform unchanged, the panel inside the window and scrolling inside itself at both sizes (C22), the line still drawn with the panel closed, an option written at once and kept as a difference from the defaults. All shots were opened and looked at. Rooms and areas are named by placeholders in this file; no character or account is involved.
Docs: `.annotated` of `components/` (MapRoutePanel, MapRouteSettings, WorldMapWindow route) and of `styles/` (MapRoutePanel.module.scss), `.ai-context` of `worldmap/` (destinations.ts, titles in the summary); the help (MapHelp) and the legend carry the user-facing words; the developer doc `route-guide.md` and the end-user pages land in Phase 14. Doc impact: `docs/copilot/client.md` (names MapHelp.tsx): checked, still accurate: it says the map window carries the same help indicator as Copilot, which this phase does not change (it only adds a section to the help text).
Skipped verification: none. Found by the UI check and fixed in this phase (A5): at the smallest window a selected room's status line (the sentence, Description, I am here, Go here, the credit) did not fit and squeezed the sentence to one letter a line over the picture; `.status` in `styles/WorldMapWindow.module.scss` now wraps (the buttons drop to a second line) and the sentence has a basis of 9rem. Only that stylesheet changed after the full-suite run above (jest maps scss to an empty object, so the 5597 tests and the coverage figures stand).


## Phase 4a — Route window: detached, compact, one click to route (2026-12-06)

Commands: `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client test` (the whole suite, in band) · `pnpm --filter @shatteredarchive/game-client test --coverage --coverageReporters=text --collectCoverageFrom=apps/game-client/src/<RouteWindow, MapRoutePanel, MapRouteSettings, MapHelp, WorldMapWindow, route/candidate, route/routeWindow, route/routeBeyond>` (paths from the repo root: the package script runs from there) · `node scripts/check-doc-impact.mjs <item folder>` · `node .ai-plans/active/<item>/playwright/route-guide-window.mjs` (from `Shattered-AI/tools/browser-test`)

Results: build OK (the client image was rebuilt and deployed for the UI check) · typecheck OK · lint OK · game-client tests 5636/5637 on the last full run, the one failure being a test written minutes earlier and fixed at once (a status role found twice), then `RouteWindow.test.tsx` 17/17 · coverage: MapHelp, MapRoutePanel, MapRouteSettings, route/candidate, route/routeWindow, route/routeBeyond 100% everywhere; RouteWindow.tsx 100% statements, functions and lines, 97.4% branches: the branch left is line 78, `if (candidate === null) return` in the Route handler, a guard that cannot be reached from the page because the Route button is disabled while there is no candidate (a disabled button takes no click); WorldMapWindow.tsx 100% lines, 98.8% branches on branches of code older than this work (lines 431, 765, 783, 796, 804, 921). The core and the C# server are tested under 4b.

Tests added or rewritten: `route/routeWindow.test.ts`, `route/candidate.test.ts`, `components/RouteWindow.test.tsx` (shut until the store opens it, with or without a map; closes from its button and from Escape, other keys ignored; the shared stores used when none are handed in; one Route button disabled with nothing offered, naming what the map selected, setting the destination only when pressed, the notice for an area with no room cleared by the next try; Clear only with a destination; the destination and next step with the steps folded; fog of war naming a step only for a visited room; options opened, written, put back and left; Escape closing the options first; start place kept inside the page, moved by its header and remembered, resized from its corner never below its smallest size and remembered, brought to the front), `components/MapRoutePanel.test.tsx` and `MapRouteSettings.test.tsx` (rewritten for the body without chrome), `components/WorldMapWindow.route.test.tsx` (the candidate follows the selection, the toolbar button opens and closes the route window, the status line without Go here, a search Go and an area Go open the window), `components/MainMenuBar.map.test.tsx` and `pages/MainContainer.map.test.tsx` (the Route… entry, the window mounted and staying when the map is closed), `components/MapHelp.test.tsx` (the route window, the destination words), `styles/tokenizedStyles.test.ts` (the route window is a dark island, TH-02).

Edge cases covered: C2 (steps named only for visited rooms; RouteWindow test), C20 (the line takes no pointer events; Playwright hit check), C21 (the route window's controls and footer themed in two themes; the shots), C22 (the footer inside the window and the body scrolling at 220x100; Playwright), C23 (state by aria and data attributes), E13 and E14 (the options screen unchanged in behaviour; MapRouteSettings test), MAPID-04 (selecting a room sets nothing and records no visit; only Route does), POINTER-04 (the view never moves when the route window or the route appears).
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: `phase-04a_route-window.png`, `phase-04a_route-window-slate-amber.png`, `phase-04a_route-window-small.png` (220x100), `phase-04a_route-options.png`, `phase-04a_route-options-slate-amber.png`. `route-guide-window.mjs` 58/58 checks pass in three runs (default, `slate-amber`, smallest window): the Route button on the map opens a window beside the map, one click on a room and one on Route set the route, the route window moves by its header (640,80 to 520,170) and resizes from its corner (320x200 to 400x290), stays inside the page, folds its steps out and scrolls with the footer inside, stays open after the map is closed, is remembered, writes an option and closes. The shots were opened and looked at; the client in Docker was built before the help and legend text changed, and `pnpm dev` (:30080) was not running, so the shots came from the Docker client.
Docs: indexes updated: `components/.annotated` (RouteWindow new; MapRoutePanel, WorldMapWindow route entries rewritten for the route window, the dimming and the deeper edge), `styles/.annotated` (RouteWindow.module.scss new, MapRoutePanel.module.scss), `pages/.annotated` (the route window mounted in MainContainer), `testing/.annotated` (the harness stub of the route window), `features/worldmap/.ai-context` (routeWindow.ts, candidate.ts, routeBeyond.ts, the C# BeyondFurther bound), `services/shattered-maps-core/src/.annotated` (render.ts: beyondDepth, the route colour, data-name-of). The help (MapHelp: the route window, the dimming, the route kept past an edge) and the legend (a dimmed room) carry the user-facing words, tested in MapHelp.test.tsx; the developer doc `route-guide.md` and the end-user pages land in Phase 14.
Doc impact (`node scripts/check-doc-impact.mjs <item folder>`, 18 findings recorded in Phase 4, the rest below): every DOC finding is a file name that collides with a file of the same name in another module, or names the core's `render.ts` whose new options are additive (`beyondDepth` defaults to 2 and a view without a route flag draws the picture it always drew), so nothing it says changed. checked, still accurate: docs/shattered-maps/app.md, docs/shattered-maps/builder-export.md, docs/shattered-maps/continent-layout.md, docs/shattered-maps/map-backup.md, docs/shattered-maps/schema.md, docs/shattered-maps/terrain.md, docs/shattered-maps/user-guide.md, docs/shattered-maps/verification.md, .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md, .ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md, .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-after-fix.md, .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-before-fix.md, .claude/skills/tech-plan/SKILL.md, ai-template/plugin-authoring.md, apps/dsl-color-preview/README.md, apps/dsl-log-preview/README.md, docs/auth-client.md, docs/context.md, docs/copilot/README.md, docs/copilot/server-api.md, docs/copilot/world-memory.md, docs/game/autopilot.md, docs/game/chat-panes.md, docs/game/contribute.md, docs/game/plugin-config.md, docs/game/theme-creator.md, docs/game/user-account.md, docs/game/user-library.md, docs/scripting/plugins.md, docs/scrum-poker.md, docs/standards/edge-cases/api-response-caching.md, docs/standards/edge-cases/live-stream-views.md, docs/standards/edge-cases/mobile-screen-insets.md, docs/standards/edge-cases/persisted-settings-and-defaults.md, docs/standards/edge-cases/pointer-interaction.md, docs/standards/edge-cases/public-page-seo.md, docs/standards/edge-cases/react-component-tests.md, docs/standards/edge-cases/README.md, docs/standards/edge-cases/theming-dark-mode.md, docs/standards/edge-cases/unread-indicators.md, docs/standards/edge-cases/web-archive-crawl.md, docs/standards/typescript.md, docs/superpowers/plans/2026-09-14-custom-hud-layout.md, docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md, docs/themes/creating-a-theme.md, docs/themes/gotchas.md, docs/themes/README.md, docs/themes/tokens-and-palettes.md. The published renderer bundle (`scripts/publish-map-renderer.mjs`, named in `docs/shattered-maps/continent-layout.md`) is not regenerated: the site and the phone keep the picture they have until the owner publishes it. The two INDEX findings (`pages/`, `testing/`) were updated, see above.
Skipped verification: none.


## Phase 4b — Map continuity: the route stands out, the edges reach further (2026-12-06)

Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build` · `pnpm --filter @shatteredarchive/shattered-maps-core test` · `pnpm --filter @shatteredarchive/game-client test` · `dotnet test Server.Dsl.Tests --filter "FullyQualifiedName~WorldMap"` (in `C:/Projects/DSL/Server`) · `C:\Projects\DSL\Server\deploy-local.ps1` (local deploy) · `GET /api/world-map/area/<id>?limit=&offset=` · `node .ai-plans/active/<item>/playwright/route-guide-window.mjs`

Results: core build OK · core tests 755/755 · game-client typecheck OK, lint OK, tests 5637/5637 · C# map tests 114/114 · coverage: routeBeyond.ts 100% everywhere, WorldMapWindow.tsx as above; the core's new branches (depth, route colour, names for further rooms, the name hook) are exercised by `render.options.test.ts`.

Tests added or updated: `route/routeBeyond.test.ts` (the route's own chain with the names known, the site's rooms untouched with no route / no rooms past the edge / a route that never leaves, nothing drawn once the player is past the edge or for an unlisted landing room, stopping where the route comes back and at a shortcut, fog never naming a room but keeping its direction, no more rooms than the renderer draws), `components/WorldMapWindow.route.test.tsx` (the route coloured and the rest dimmed while a room of it is drawn, nothing dimmed when none is, the marks redone when the route changes and gone with it, the route's path kept past the edge in the route colour and named instead of the site's chain, the site's own deeper chain with no route, fog not naming a room past the edge but still drawing the path), `services/shattered-maps-core/src/render.options.test.ts` (names for further rooms, the route colour, depth capped, the name hook) and `render.tags.test.ts` (the attribute allow-list takes `data-name-of`), C# `WorldMapBeyondAndLookTests.cs` (the chain four rooms long and no more).

Edge cases covered: C21 (the names past the edge are not covered by tiles: the renderer's cell check and the picture of an edge with many off-area links, `phase-04b_route-dimmed*.png`), C2 (fog and names past the edge; the window and routeBeyond tests), POINTER-04 (the view never moves when the dimming starts or stops; Playwright), TH-02 and the dimming under two themes (shots).
Classifiers proposed / approved and added / declined: none.
API: `GET /api/world-map/area/<id>?limit=..&offset=..` against the local site after `deploy-local.ps1` -> 200, `beyond` entries with `next` chains of at most four rooms (was two); scrubbed shape `{ id, title, areaName, next: [{ dir, title }] }`.
Incremental screenshots: `phase-04b_route-dimmed.png`, `phase-04b_route-dimmed-slate-amber.png`; a close-up of the area edge (route-coloured tile and dashed connector past the exit, other rooms dimmed, names readable) was taken with a scratch probe and looked at. The route's colour, the dimming (opacity 0.35 tiles, 0.55 names, 1 on the route) and the faded edge rooms were checked by `route-guide-window.mjs` (58/58, see Phase 4a).
Docs: see Phase 4a (the same indexes, help and legend entries cover both phases).
Skipped verification: none. Production deploy of the C# change is the owner's.

## Phase 5 — Walk it for me (2026-12-06)

Commands: `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client test` · `pnpm --filter @shatteredarchive/game-client test --coverage --coverageReporters=text --collectCoverageFrom=apps/game-client/src/<routeWalker, RouteWindow, useWorldMap, MapHelp>` · `pnpm --filter @shatteredarchive/shattered-maps-core build` · `pnpm --filter @shatteredarchive/game-client build` · from `Shattered-AI/tools/browser-test`: `node .ai-plans/active/<item>/playwright/route-guide-walk.mjs` and `node .../route-guide-window.mjs --dist` · `node scripts/check-doc-impact.mjs <item folder>`

Results: build OK · typecheck OK · lint OK · game-client 5681/5681 (352 suites), then one test added for the shared walker and run with its file (41/41 in the four files it was run with) · coverage: routeWalker.ts and MapHelp.tsx 100% everywhere; useWorldMap.ts 100% lines and branches; RouteWindow.tsx 100% lines, the one branch left is the guard behind the disabled Route button recorded in Phase 4a.

Tests added or updated: `route/routeWalker.test.ts` (one move per arrival in order after the settling pause; same room and searching wait; a new route is followed; Walk refused for a guessed room, no route, no character in the game, a fight, a shortcut, a script during a hold; stops before a door and goes through on the next press; Stop and the emergency stop with a late arrival, failure line and timers sending nothing; a move never placed pauses without a resend; the game's failure line; the player's own move; a fight in either message order; a drop; a changed destination, cleared route and every other route state; closing the last window; its keys leave other listeners in place; the real send event, terminal line and session gate), `components/RouteWindow.test.tsx` (Walk only with a destination, greyed with the reason, Stop while walking, the walk line, the short window, the options screen, the walker held only while open), `useRoute.test.tsx` (one walker per world), `components/MapHelp.test.tsx` (what Walk does and when it stops).

Edge cases covered: C1 (guessed room refused), C4 (a late arrival inside the allowance carries on; none pauses with a line), C5 (Stop clears the wait at once; there is no Pause control, A9), C6 (no resend), C7 (drop: nothing fires after), C8 (the stop ends it and names it; walker tests, the plugin sender test is unaffected), C9 (late arrival, failure line and session events after Stop send nothing), C10 (moves go on `shatteredarchive:send-command`, the programmatic path `emergencyStop/typedInputOnly.test.ts` covers; the buttons call the walker), C12 (fight data before and after the arrival give the same decision), C13 (own keys), C22 (Stop inside the smallest window; script), C24 (not in the game refused), E8 (door).
Classifiers proposed / approved and added / declined: none.
API: none in this phase (the walk reads the same map endpoints as before).
Incremental screenshots: `phase-05_walk-blocked.png`, `phase-05_walking.png`, `phase-05_walking-slate-amber.png`, `phase-05_walking-small.png`, `phase-05_arrived-small.png`, `phase-05_stopped.png`, and for the 4b record `phase-04b_route-edge.png`. Looked at: walk-blocked, walking (default, slate-amber, smallest), route-edge.
UI check: `route-guide-walk.mjs` 33/33 (default, slate-amber, smallest): blocked with the reason while not connected; 12 moves for 12 steps, one per arrival, and arrival; Stop, the typed emergency stop, a failed move and closing the window each end it. The game was a stand-in inside the browser (A10), never a real one; requests to the production site are blocked by the script and none was made. `route-guide-window.mjs --dist` 60/60, including: a route leaving its area keeps 5 rooms past the edge in the route colour, and none of 136 names past the edge has a tile over its middle.
Defect found and fixed: at 220x100 the walk line pushed Stop out of the window and the next step was not visible (A8 point 6, A10).
Docs: `MapHelp` (Walk) · indexes `components/.annotated`, `styles/.annotated`, `features/worldmap/.ai-context` · developer and end-user pages in Phase 14. Doc impact: 0 unresolved.
Skipped verification: a walk in a real game (owner, 14.8).

## Phase 6 — Guide me for the Royal Taskmaster's quests (2026-12-06)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `build` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · targeted jest with coverage · `node playwright/route-guide-quest.mjs`   Results: build OK · typecheck OK · lint 0 errors (2 older `exhaustive-deps` warnings in `MainContainer.tsx`, lines not touched) · tests 5717/5717 (354 suites) · coverage `questLine.ts`, `questGuide.ts`, `MapRouteSettings.tsx` 100% statements, branches, lines · UI 8/8
Tests added/updated: `route/questLine.test.ts` (new), `route/questGuide.test.ts` (new), `useRoute.test.tsx` (shared listener), `MapRouteSettings.test.tsx`, `MapHelp.test.tsx`, `route/routeSettings.test.ts` (its "key of a later build" example renamed, `guideQuests` now being a real key)
Edge cases covered: C13 (own listener key), C18 (colour codes and apostrophes), E15 (all rooms of a title; area when the title is missing), E16 and RUNLOOP-14 (nothing sent, no walk started: unit test and UI check)
Classifiers proposed / approved and added / declined: none
API: `GET /api/world-map/search?q=A Hallway within Algoron` -> 200, 14 results of one title, all area `az-a383`
Log check: every distinct "general vicinity" line of the local game-server logs through the real parser and the local map: 56 lines, 55 read, 1 rejected (a player asking); every read place resolved to an area and room except 2 areas the map does not have (The Lesser Impact, The Western Trail)
Incremental screenshots: phase-06_setting.png, phase-06_quest-destination.png, phase-06_unknown-area.png
Docs: end user: the map help (`MapHelp.tsx`); indexes `features/worldmap/.ai-context`, `pages/.annotated`; developer doc in Phase 14 as planned
Skipped verification: no live game (stand-in, A10); the owner's live check is 14.8

## Phase 6b — The site says which areas a route crosses (2026-12-06)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `build` · `pnpm typecheck` · `pnpm exec eslint apps/game-client/src/features/worldmap` · targeted jest with coverage · `dotnet test Server.Dsl.Tests --filter "FullyQualifiedName~WorldMap"` · `C:\Projects\DSL\Server\deploy-local.ps1` · `playwright/route-guide-quest.mjs`, `route-guide-walk.mjs`, `route-guide-window.mjs --dist`   Results: build OK · typecheck OK · lint OK · tests 5732/5732 (354 suites) · C# 134/134 · coverage `api.ts`, `layeredApi.ts` 100%; `routeService.ts` 100% lines, the two branches not run by the targeted command are older ones that `useRoute` tests run · deploy 0 failing · UI 11/11, walk 33/33, window 60/60
Tests added/updated: `api.test.ts` (the question's URL, area form, no caching, invalid answers, a site without the route), `mine/layeredApi.test.ts` (forwarded; "no way" withheld when the player has own rooms), `route/routeService.test.ts` (only named areas loaded; fallback when they do not hold the way or the site cannot say; "no way" with the blocking option and no area loaded; very large destinations; a replaced search), C# `WorldMapRouteAreasTests.cs` (every rule, both destination forms, no way, bad input, unknown rooms, nothing published, damaged data)
Edge cases covered: E3 (blocking option named), E5, E6 (limit now only on the fallback path), APICACHE-01 (varied by query, origin header on every answer)
Classifiers proposed / approved and added / declined: none
API: `GET /api/world-map/route-areas?from=az11171&toArea=az-a383&kinds=maze` -> 200, `{ versionId, found: true, cost: 72, areas: [12 ids] }`, own ETag per query, allow-origin for the client; a room list with `locked=true` -> 200; `from=to` -> cost 0, one area; unknown room -> 404; no destination -> 400; the sandbox prefix answers the same route
Measurement (real route service, quest master's room, the 47 logged quest places): before 11 routes / 26 limit / 10 no route; after 26 routes / 21 no route, step counts equal to a whole-world search; areas read per found route median 8, most 12; no area read for "no way"
Incremental screenshots: phase-06b_long-route.png
Docs: developer `docs/shattered-maps/world-map-api.md`, DSL `docs/agent/world-map-api.md`; index `features/worldmap/.ai-context`; no end-user text changes (the route window behaves the same, with fewer "too long" answers)
Production shape: `node Server/scripts/verify-prod-output.mjs` -> OK (no Copilot code, published map carried)
Skipped verification: no live game (stand-in, A10); the owner's live check is 14.8

## Phase 7 — Mapped tales (2026-12-07)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `build` · `pnpm typecheck` · `pnpm exec eslint` on the changed files · targeted jest with coverage · `playwright/route-guide-tales.mjs`   Results: build OK · typecheck OK · lint 0 errors (2 older warnings in MainContainer) · tests 5777/5777 (356 suites) · coverage `mappedTales.ts`, `destinations.ts`, `questGuide.ts`, `routeSettings.ts`, `MapRoutePanel.tsx`, `MapRouteSettings.tsx` 100%; `taleGuide.ts` 100% lines (97.97% branches), `RouteWindow.tsx` 100% lines (96.92% branches) · UI 10/10
Tests added/updated: `route/mappedTales.test.ts`, `route/taleGuide.test.ts`, `MapRoutePanel.test.tsx`, `MapRouteSettings.test.tsx`, `RouteWindow.test.tsx`, `useRoute.test.tsx`
Edge cases covered: E17 (an arrival advances once, a second room of the same step does not; the end is clean), E16 (following sends nothing; arrival ends the walk and no walk starts by itself, also in the UI check)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: phase-07_tales.png, phase-07_step-1.png, phase-07_advanced.png, phase-07_ended.png
Docs: index `features/worldmap/.ai-context`; user documentation in Phase 14
Skipped verification: no real tale was followed (none is mapped yet; 7.5 waits for the owner)

## Phase 8 — Gate, portal and nexus shortcuts (2026-12-07)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `build` · `pnpm typecheck` · `pnpm exec eslint` on the changed files · `pnpm --filter @shatteredarchive/shattered-maps-core build` and `test` · `dotnet test Server.Dsl.Tests --filter "FullyQualifiedName~WorldMap"` · `deploy-local.ps1` · `verify-prod-output.mjs` · `playwright/route-guide-shortcut.mjs`, then walk, quest, tales and window again
Results: builds OK · typecheck OK · lint 0 errors (2 older warnings in MainContainer) · game-client 5848/5848 (359 suites) · core 757/757 · C# 140/140 · production shape OK · coverage `gateRecords.ts`, `shortcuts.ts`, `routeWalker.ts`, `MapRouteSettings.tsx`, `findRoute.ts` 100%; `gateDetect.ts`, `routeService.ts`, `MapRoutePanel.tsx`, `RouteWindow.tsx` 100% lines (95 to 99% branches) · UI 5/5, walk 33/33, quest 11/11, tales 10/10, window 60/60
Tests added/updated: `route/gateRecords.test.ts`, `route/gateDetect.test.ts`, `route/shortcuts.test.ts`, `routeService.test.ts`, `routeWalker.test.ts`, `api.test.ts`, `MapRoutePanel.test.tsx`, `MapRouteSettings.test.tsx`, `RouteWindow.test.tsx`, `useRoute.test.tsx`, core `findRoute.test.ts`, C# `WorldMapRouteAreasTests.cs`
Edge cases covered: C13, C15 (spacing, case, `;`, line break refused), C19 (no console output carries a name; fixtures use `<character>` and made-up creatures), E18, E19 (level table), E20, E21 (core test of Phase 1, unchanged)
Classifiers proposed / approved and added / declined: none
API: `GET /api/world-map/route-areas?from=az11171&toArea=az-a383&via=az11130` -> 200, same shape; `...&to=az11130&via=az11130` -> 200, cost 5 (walking is cheaper than a cast); `via=BAD%20ID` -> 400
Incremental screenshots: phase-08_gateposts.png, phase-08_shortcut.png, phase-08_shortcuts-off.png, phase-08_failed.png
Docs: developer `docs/shattered-maps/world-map-api.md`, DSL `docs/agent/world-map-api.md`; index `features/worldmap/.ai-context`; user documentation in Phase 14
Skipped verification: no gate, portal or nexus was cast in the real game; what the game takes as the spell name and `enter` line is from the help texts (14.8, the owner's)

## Phase 9 — Measure the locator by area (2026-12-07)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build|test` · `node --test` of replay-locator, measure-sameness and check-locator-parity tests · `pnpm typecheck` · `eslint` on the changed files · `pnpm --filter @shatteredarchive/game-client test` · `node scripts/check-locator-parity.mjs --write`
Results: build OK · typecheck OK · lint OK · core tests 766/766 · script tests 10/10 · game-client 5848/5848 · coverage locator.ts 100/100/100, replay.ts 99.6 statements / 97.8 branches (the one line not run is the `onView` description spread that was there before)
No behaviour change, proven: the replay of all 420 log files with the new code is byte for byte the output of the HEAD code (93,420 arrivals, 81,284 on the map, 52,080 sure, 122 of 28,619 checkable sure calls wrong). Up to 2026-12-05 it gives 64.2% sure, as the 2026-12-06 reference.
Tests added/updated: replay.test.ts (areas, halves, an off-map arrival counted nowhere, descriptionChanges off and on, rules), locator.test.ts (default rules equal none, a changed number changes the answer), replay-locator.test.mjs (the new flags, a bad rules file), measure-sameness.test.mjs
Edge cases covered: C26 (harness: every later rule change is measured with these two commands), E24 (a view with no description changes nothing in the replay rule)
Phone copy written (uncommitted, for the owner): `dsl-client/features/world-map/locate/locator.ts`
Docs: `services/shattered-maps-core/src/.ai-context`; developer doc in Phase 14 · no end-user effect
Skipped verification: none

### Locator baseline (counts only; all 420 log files; map published by the local site)
| Area | Days | Arrivals | Described | One candidate | Sure | Contradicted | Wrong / checked sure |
|---|---|---|---|---|---|---|---|
| all play | all | 81284 | 89.1% | 84.4% | 64.1% | 2273 | 122 / 28619 (0.4%) |
| all play | odd | 41103 | 89.9% | 85.8% | 65.0% | 1122 | 66 / 14457 (0.5%) |
| all play | even | 40181 | 88.2% | 83.0% | 63.1% | 1151 | 56 / 14162 (0.4%) |
| Algoron Threadworks (az-a383) | all | 14686 | 96.3% | 74.5% | 64.6% | 69 | 15 / 6952 (0.2%) |
| Algoron Threadworks (az-a383) | odd | 6868 | 95.8% | 74.5% | 64.1% | 49 | 12 / 3183 (0.4%) |
| Algoron Threadworks (az-a383) | even | 7818 | 96.7% | 74.5% | 64.9% | 20 | 3 / 3769 (0.1%) |
| Gahboom Hill (az-a228) | all | 9339 | 84.6% | 78.5% | 25.0% | 926 | 9 / 712 (1.3%) |
| Gahboom Hill (az-a228) | odd | 4783 | 84.5% | 76.8% | 23.6% | 446 | 2 / 323 (0.6%) |
| Gahboom Hill (az-a228) | even | 4556 | 84.6% | 80.2% | 26.4% | 480 | 7 / 389 (1.8%) |
| Verminasia (az-a185) | all | 7632 | 91.5% | 99.3% | 65.6% | 166 | 9 / 2677 (0.3%) |
| Verminasia (az-a185) | odd | 3494 | 91.3% | 99.2% | 62.4% | 70 | 5 / 1167 (0.4%) |
| Verminasia (az-a185) | even | 4138 | 91.6% | 99.4% | 68.2% | 96 | 4 / 1510 (0.3%) |
| Spirit World, The (az-a401) | all | 262 | 93.9% | 28.2% | 23.3% | 0 | 5 / 15 (33.3%) |
| Spirit World, The (az-a401) | odd | 141 | 92.9% | 22.7% | 19.1% | 0 | 0 / 4 (0.0%) |
| Spirit World, The (az-a401) | even | 121 | 95.0% | 34.7% | 28.1% | 0 | 5 / 11 (45.5%) |
| Lutsa Rusul (az-a268) | all | 88 | 100.0% | 100.0% | 100.0% | 0 | 0 / 64 (0.0%) |
| Lutsa Rusul (az-a268) | odd | 48 | 100.0% | 100.0% | 100.0% | 0 | 0 / 37 (0.0%) |
| Lutsa Rusul (az-a268) | even | 40 | 100.0% | 100.0% | 100.0% | 0 | 0 / 27 (0.0%) |
| Beleg'luin Aelin (az-a270) | all | 32 | 53.1% | 25.0% | 6.3% | 0 | 0 / 0 (-) |
| Beleg'luin Aelin (az-a270) | odd | 31 | 51.6% | 22.6% | 3.2% | 0 | 0 / 0 (-) |
| Beleg'luin Aelin (az-a270) | even | 1 | 100.0% | 100.0% | 100.0% | 0 | 0 / 0 (-) |
| Arsataw Yaa (az-a269) | all | 23 | 73.9% | 43.5% | 0.0% | 0 | 0 / 0 (-) |
| Arsataw Yaa (az-a269) | odd | 11 | 72.7% | 63.6% | 0.0% | 0 | 0 / 0 (-) |
| Arsataw Yaa (az-a269) | even | 12 | 75.0% | 25.0% | 0.0% | 0 | 0 / 0 (-) |
| Hedgemaze (az-a4) | all | 21 | 100.0% | 23.8% | 19.0% | 0 | 0 / 0 (-) |
| Hedgemaze (az-a4) | odd | 1 | 100.0% | 100.0% | 100.0% | 0 | 0 / 0 (-) |
| Hedgemaze (az-a4) | even | 20 | 100.0% | 20.0% | 15.0% | 0 | 0 / 0 (-) |
| Puxnu'kiza ip Kupux (az-a267) | all | 17 | 64.7% | 35.3% | 11.8% | 1 | 0 / 1 (0.0%) |
| Puxnu'kiza ip Kupux (az-a267) | odd | 13 | 61.5% | 23.1% | 15.4% | 1 | 0 / 1 (0.0%) |
| Puxnu'kiza ip Kupux (az-a267) | even | 4 | 75.0% | 75.0% | 0.0% | 0 | 0 / 0 (-) |
| Sh'lanira Belian (az-a265) | all | 9 | 66.7% | 11.1% | 11.1% | 1 | 0 / 0 (-) |
| Sh'lanira Belian (az-a265) | odd | 9 | 66.7% | 11.1% | 11.1% | 1 | 0 / 0 (-) |
| Sh'lanira Belian (az-a265) | even | 0 | - | - | - | 0 | 0 / 0 (-) |
| Roully Bab Binb (az-a43) | all | 2 | 100.0% | 100.0% | 100.0% | 0 | 0 / 0 (-) |
| Roully Bab Binb (az-a43) | odd | 2 | 100.0% | 100.0% | 100.0% | 0 | 0 / 0 (-) |
| Roully Bab Binb (az-a43) | even | 0 | - | - | - | 0 | 0 / 0 (-) |
| Venerable Forest, The (az-a343) | all | 1 | 100.0% | 0.0% | 0.0% | 0 | 0 / 0 (-) |
| Venerable Forest, The (az-a343) | odd | 0 | - | - | - | 0 | 0 / 0 (-) |
| Venerable Forest, The (az-a343) | even | 1 | 100.0% | 0.0% | 0.0% | 0 | 0 / 0 (-) |

### Static sameness (map only)
Seed 1, 200 walks per area. "Pinned n": the share of walks whose end is the only room after n moves.

| Area | Rooms | No description | Share title and exits | Also the description start | Also the surroundings | Pinned 0 | Pinned 1 | Pinned 2 | Pinned 4 | Pinned 8 | Pinned 12 | Pinned 16 | Pinned 20 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| all measured | 24358 | 325 (1.3%) | 9899 (40.6%) | 7903 (32.4%) | 2732 (11.2%) | 75.0% | 86.7% | 90.0% | 93.1% | 95.6% | 96.6% | 97.2% | 97.6% |
| Sh'lanira Belian (az-a265) | 352 | 0 (0.0%) | 351 (99.7%) | 351 (99.7%) | 291 (82.7%) | 0.0% | 1.5% | 4.0% | 7.5% | 17.5% | 25.5% | 34.0% | 43.0% |
| Lutsa Rusul (az-a268) | 281 | 0 (0.0%) | 278 (98.9%) | 278 (98.9%) | 214 (76.2%) | 1.0% | 5.5% | 10.5% | 15.0% | 26.5% | 33.5% | 40.0% | 46.5% |
| Puxnu'kiza ip Kupux (az-a267) | 229 | 0 (0.0%) | 226 (98.7%) | 226 (98.7%) | 146 (63.8%) | 1.0% | 10.0% | 13.5% | 24.0% | 41.5% | 50.5% | 58.0% | 63.5% |
| Roully Bab Binb (az-a43) | 219 | 0 (0.0%) | 216 (98.6%) | 216 (98.6%) | 142 (64.8%) | 1.0% | 10.0% | 18.5% | 27.0% | 41.5% | 49.0% | 54.0% | 60.0% |
| Beleg'luin Aelin (az-a270) | 263 | 0 (0.0%) | 259 (98.5%) | 259 (98.5%) | 183 (69.6%) | 1.5% | 8.0% | 13.5% | 21.5% | 31.5% | 38.0% | 44.5% | 51.5% |
| Tirixin Belian (az-a266) | 352 | 0 (0.0%) | 346 (98.3%) | 345 (98.0%) | 292 (83.0%) | 1.5% | 3.5% | 5.0% | 10.0% | 19.0% | 26.5% | 31.5% | 36.5% |
| Unzoned rooms (zone 1) (az-unzoned-1) | 37 | 37 (100.0%) | 36 (97.3%) | 36 (97.3%) | 36 (97.3%) | 3.0% | 3.0% | 3.0% | 3.0% | 3.0% | 3.0% | 3.0% | 3.0% |
| Arsataw Yaa (az-a269) | 92 | 0 (0.0%) | 86 (93.5%) | 86 (93.5%) | 33 (35.9%) | 6.0% | 20.0% | 30.0% | 47.0% | 64.0% | 73.0% | 82.0% | 89.5% |
| Venerable Forest, The (az-a343) | 99 | 0 (0.0%) | 89 (89.9%) | 89 (89.9%) | 24 (24.2%) | 10.5% | 25.0% | 37.5% | 57.5% | 79.5% | 89.0% | 96.0% | 98.0% |
| Hedgemaze (az-a4) | 95 | 0 (0.0%) | 85 (89.5%) | 85 (89.5%) | 29 (30.5%) | 10.5% | 41.0% | 57.5% | 70.5% | 90.5% | 96.0% | 98.0% | 99.5% |
| Spirit World, The (az-a401) | 90 | 1 (1.1%) | 72 (80.0%) | 67 (74.4%) | 13 (14.4%) | 24.5% | 40.0% | 53.5% | 71.0% | 85.5% | 94.0% | 96.0% | 97.5% |
| Algoron Threadworks (az-a383) | 50 | 0 (0.0%) | 26 (52.0%) | 26 (52.0%) | 4 (8.0%) | 48.0% | 77.5% | 84.0% | 92.0% | 98.5% | 99.5% | 99.5% | 100.0% |
| Gahboom Hill (az-a228) | 140 | 0 (0.0%) | 26 (18.6%) | 26 (18.6%) | 2 (1.4%) | 81.0% | 94.5% | 96.5% | 97.5% | 99.0% | 100.0% | 100.0% | 100.0% |
| Verminasia (az-a185) | 221 | 2 (0.9%) | 50 (22.6%) | 29 (13.1%) | 2 (0.9%) | 84.5% | 88.5% | 93.0% | 97.5% | 99.5% | 100.0% | 100.0% | 100.0% |

### Trail depth by area for Phase 12 (starting values, the owner may change them)
| Rooms alike (title, exits and description start) | Trail steps |
|---|---|
| under 5% | 4 |
| under 25% | 8 |
| otherwise | 16 |
| ceiling | never more than 20 |

## Phase 10 — Fingerprints, learned exit variants, a different description is a changed view (2026-12-07)
Commands: core build and tests · `pnpm typecheck` · `eslint` (core locate and scripts, client worldmap, parity script) · `pnpm --filter @shatteredarchive/game-client test` · `node --test` of the parity, replay and sameness scripts · `node scripts/check-locator-parity.mjs --write` · the phone's `locate-cases-test`
Results: build OK · typecheck OK · lint OK · core 784/784 · game-client 5857/5857 · scripts 11/11 · phone shared walks 8/8 · coverage: fingerprint.ts, variants.ts, locator.ts, roomVariants.ts, session.ts, positionService.ts 100% statements and branches
Tests added/updated: fingerprint.test.ts, variants.test.ts, roomVariants.test.ts (new); locator.test.ts, replay.test.ts, session.test.ts, positionService.test.ts, cases.json (three walks), check-locator-parity.test.mjs
Edge cases covered: C25 (one sighting is not trusted), C27 (counted by days, faded, capped, only from a certain identity), E24 (a missing description changes nothing), E30 (rows are per world and room), E31 (store that fails, one fixed warning), E32 (a list unlike the map's never counts), E33 (two trusted lists), E35 (phone copy runs the walks), E36 (prefix fingerprint)
Phone files written (uncommitted, for the owner): `dsl-client/features/world-map/locate/locator.ts`, `fingerprint.ts` (new), `cases.json`
Docs: `features/worldmap/position/.ai-context` (new), `features/worldmap/.ai-context`, `shattered-maps-core/src/.ai-context`; developer doc in Phase 14 · end-user effect: the position is sure more often (covered by the user guide update in Phase 14)
Skipped verification: none

### Replay of the rule candidates (C26; all 420 log files, odd and even days apart)
| Candidate | All play sure | All play wrong / checked | Gahboom Hill sure | Verminasia sure | Algoron Threadworks sure | Spirit World sure |
|---|---|---|---|---|---|---|
| baseline | 64.1% (65.0 odd, 63.1 even) | 122 / 28619 | 25.0% | 65.6% | 64.6% | 23.3% |
| (a) variants, trusted at weight 2 | 72.9% (74.0, 71.8) | 124 / 31407 | 40.5% | 94.0% | 68.6% | 23.3% |
| (b) (a) plus a word-for-word description trusted at 0.9 | 73.0% (74.0, 71.8) | 125 / 31417 | 40.6% | 94.0% | 68.6% | 23.3% |
| **(c) (a) plus the changed-description rule (chosen)** | **73.1% (74.2, 72.0)** | **114 / 31428** | **40.7%** | **94.1%** | **68.6%** | **23.3%** |
| (b) and (c) together | 73.2% (74.2, 72.1) | 115 / 31444 | 40.8% | 94.1% | 68.6% | 23.3% |

Accepted on the plan's terms: Gahboom Hill and Verminasia clearly up, wrong share on all play 0.36% (not above 0.43%), Spirit World and Algoron Threadworks not worse. Cost on general play: none measured (arrivals counted rise by 290 because the description rule makes more views changed ones).
The replay starts with no variants and learns them as it goes through the days in order, as a fresh client would.

## Phase 11 — "Sure" from the weights (2026-12-07)
Commands: core build and tests · `pnpm typecheck` · `eslint` · `pnpm --filter @shatteredarchive/game-client test` · `check-locator-parity.mjs --write` · the phone's `features/world-map` tests
Results: build OK · typecheck OK · lint OK · core 788/788 · game-client 5859/5859 · phone world-map 215/215 · locator.ts 100% statements and branches
Tests added/updated: locator.test.ts (0.97/0.03 sure with both listed; 0.9/0.1 and equal weights not sure; a 0.01 tail dropped; the likeliest never dropped), cases.json (one walk), session.test.ts (sure with a tail in another area is placed in the sure room's area), WorldMapWindow.test.tsx (says "You are here" with the tail still marked)
Edge cases covered: C25 (contradiction case unchanged and green), C26 (tables below), E26 (equal weights never sure), E35
Phone files written (uncommitted, for the owner): `locator.ts`, `cases.json`
Docs: `shattered-maps-core/src/.ai-context`; developer doc in Phase 14
Skipped verification: none

### Replay (all 420 log files; variants and the description rule on)
| | All play sure | All play wrong / checked | Gahboom Hill sure · wrong | Verminasia | Algoron Threadworks sure · wrong | Spirit World |
|---|---|---|---|---|---|---|
| baseline | 64.1% | 122 / 28619 (0.43%) | 25.0% · 9 / 712 (1.26%) | 65.6% | 64.6% · 15 / 6952 | 23.3% |
| Phase 10 | 73.1% | 114 / 31428 (0.36%) | 40.7% · 9 / 1073 (0.84%) | 94.1% | 68.6% · 15 / 7411 | 23.3% |
| **Phase 11 (taken)** | **74.6%** (75.6 odd, 73.6 even) | **121 / 32231 (0.38%)** | **41.7% · 14 / 1104 (1.27%)** | **94.1%** | **75.3% · 17 / 8153** | **23.3%** |
| sure at 0.98 instead of 0.95 | 73.3% | 115 / 31492 (0.37%) | 41.0% · 10 / 1083 (0.92%) | 94.1% | 68.9% · 15 / 7444 | - |

Accepted on the plan's terms against the baseline. **Cost, for the owner to weigh:** against Phase 10, Gahboom Hill has 5 more disproved calls for 1 point more sure (its share is back to what it was before this work). The rule's gain is Algoron Threadworks (+6.7 points). Pruning at 0, 0.005 or 0.02 makes no difference, and no extra condition on the tail rooms separates the gain from the cost. `sureConfidence: 0.98` in `DEFAULT_RULES` gives up the rule's gain and its cost together.

## Phase 12 — The trail (2026-12-07)
Commands: core build and tests · `pnpm typecheck` · `eslint` · `pnpm --filter @shatteredarchive/game-client test` · `node --test` of the three scripts · `check-locator-parity.mjs --write` · the phone's `features/world-map` tests and its type check of those files
Results: build OK · typecheck OK · lint OK · core 816/816 · game-client 5862/5862 · scripts 11/11 · phone world-map 215/215 · coverage trail.ts and locator.ts 100%, session.ts 99.6/97.9 (lines that were there before)
Tests added/updated: trail.test.ts (new: run of look-alikes, one miss allowed and not two, symmetric ring, unchanged view, bounds, pinBack, depth, and locate with a trail: sure arrival follows nothing, hurried, cuts, shuffling parts, bounds), replay.test.ts (--trail), session.test.ts (sure after the walk, links and variants learned from it, hurried), positionService.test.ts (only the last of a burst is followed)
Edge cases covered: C25, C28 (bounds; a sure arrival follows nothing), E26, E27, E28, E29, E34, E35 (the phone supplies no depth, so keeps no trail)
Phone files written (uncommitted, for the owner): `locator.ts`, `trail.ts` (new)
Docs: `.ai-context` of core and client position; developer doc in Phase 14
Skipped verification: none

### Replay (all 420 log files; variants, description rule and trail)
| | All play sure | All play wrong / checked | Gahboom Hill sure · wrong | Verminasia sure | Algoron Threadworks sure · wrong | Spirit World sure |
|---|---|---|---|---|---|---|
| baseline | 64.1% | 122 / 28619 (0.43%) | 25.0% · 1.26% | 65.6% | 64.6% · 0.22% | 23.3% |
| Phase 11 | 74.6% | 121 / 32231 (0.38%) | 41.7% · 1.27% | 94.1% | 75.3% · 0.21% | 23.3% |
| trail believed after 3 moves, as first built | 80.1% | 186 / 33840 (0.55%) | 57.0% · 1.8% | 95.3% | 81.5% · 0.64% | 27.5% |
| **chosen: the same, but never over an unchanged view** | **76.9%** (78.0 odd, 75.8 even) | **131 / 33034 (0.40%)** | **50.3% · 1.17%** | **94.8%** | **75.9% · 0.22%** | **24.0%** |
| chosen, believed after 2 moves | 77.3% | 136 / 33140 (0.41%) | 51.7% · 1.2% | 94.8% | 76.1% | 26.0% (8 / 18 wrong) |
| chosen, believed after 6 moves | 76.1% | 127 / 32821 (0.39%) | 47.4% · 1.2% | 94.7% | 75.6% | 24.0% |

Trail answered 7.0% of arrivals (20.3% in Gahboom Hill); capped 0.0% everywhere.
The first build failed the plan's terms (0.55% wrong) and was not taken. Other conditions tried and not taken: only one room possible (0.53%), agreeing with the quick candidates (0.55%), not after a contradiction (0.55%), starting from a single room (0.53%).
