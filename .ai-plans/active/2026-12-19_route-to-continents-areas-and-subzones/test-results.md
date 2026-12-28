# Test results: the map router navigates to a continent, an area or a sub-area

## Baseline (2026-12-19, before any code edit)

ShatteredArchive @ b37f9e59 with uncommitted changes (Tempest / Moonshard item, userScripts work) · DSL @ 9c5b01964 with uncommitted changes ·
shatteredarchive-mobile @ a34f99b.

| Check | Result |
|---|---|
| `pnpm --filter @shatteredarchive/shattered-maps-core build` | OK |
| `pnpm --filter @shatteredarchive/shattered-maps-core test` | 998/998, 53 suites |
| `pnpm typecheck` | OK |
| `pnpm lint` | 0 errors, 297 warnings (limit 300) |
| `pnpm --filter @shatteredarchive/game-client test` (two shards) | 6969/6969, 408 suites |
| `pnpm test --runInBand` in the phone repo (two shards) | 4600/4600, 273 suites |
| `pnpm lint`, `pnpm exec tsc --noEmit` in the phone repo | 0 errors, 394 warnings · OK |
| `dotnet build -c Release Server.Web.Public` | 0 errors, 14 warnings |
| `dotnet test Server.Dsl.Tests` | 1828/1828 |
| `node scripts/check-locator-parity.mjs` | **FAILS**: `route/steps.ts` differs between web and phone |

The parity failure comes from an uncommitted change to `route/steps.ts` (a typed exit's evidence on a route step, `typedState`) that has not been
copied to the phone. It is not part of this item.

## Phase 0 — the baseline parity failure (2026-12-19)

Command: `node scripts/check-locator-parity.mjs --write` (wrote `route/steps.ts` to the phone).
Results: parity OK · phone tests 4600/4600 · phone `tsc --noEmit` OK · eslint of the written file OK.
Tests added/updated: none (a generated copy; the field is covered by the web core `steps.test.ts`, which the phone does not copy).
API: none. Screenshots: none. Docs: no user-visible effect (the phone builds no typed exits).

## Phase 1 — the shared search accepts "any room of these areas" (2026-12-19)

Commands: core `build`, `test --coverage --collectCoverageFrom=src/route/findRoute.ts`; `pnpm exec eslint` (graph.ts, findRoute.ts, findRoute.test.ts);
`check-locator-parity.mjs --write`; `pnpm typecheck`; game-client tests; phone tests (three shards), `tsc --noEmit`, eslint of `route/shared`.
Results: build OK · typecheck OK · lint OK · core 1008/1008 · game-client 6969/6969 · phone 4608/4608 · parity OK ·
coverage `findRoute.ts` 100 / 100 / 100 (statements / branches / lines).
Tests added: `route/cases.json` 8 cases (cheapest of two goal areas, arrival judged by no avoid rule, start inside, typed exit, shortcut, unsure
link, avoided area in the way, unknown area id); `findRoute.test.ts` 2 (nothing read past the arrival, `limit` at the cap). Before the change the
five cases that need the option failed and the unit file did not compile.
Edge cases covered: E2, MAPID-06 (unsure link case) · E3, MAPID-07 (shortcut case) · E5, MAPID-13 (typed exit case) · E18 (start inside) ·
E8, PORT-04 (same cases run on the phone copy, parity OK).
Classifiers proposed: none.      API: none in this phase.      Incremental screenshots: none.
Docs: `docs/shattered-maps/route-guide.md` (goal forms) · core `src/.ai-context` · no user-visible effect (nothing passes the option yet).
Doc impact: `docs/copilot/training-scenarios.md` checked, still accurate: the search it names is used by the route service as before.
`docs/shattered-maps/locating.md` checked, still accurate: the list of copied files is unchanged.
`docs/shattered-maps/world-map-api.md` checked, still accurate: the rules it lists are unchanged; the continent question is added in Phase 3.

## Phase 2 — the publisher names subzones, and a tool splits them (2026-12-19)

Commands: core `build`; core tests in three shards; `test publish/ --coverage` for `splitSubzones.ts` and `audited.ts`; `node --test scripts/split-subzones.test.mjs`;
`pnpm exec eslint` on the seven touched files; a trial run over the local published folder (read-only, output in the scratch folder).
Results: build OK · lint OK · core 1034/1034 · script tests 3/3 · coverage `splitSubzones.ts` and `audited.ts` 100 / 100 / 100.
Tests added: `splitSubzones.test.ts` (moves, unchanged picture, second run, add to an earlier subzone, emptied subzone, maze kind, every refusal
with no map returned), `audited.test.ts` 1 case (the manifest field), `split-subzones.test.mjs` 3 (also `--published`, `--list`, argument refusals).
The script test is one file more than the plan listed.
Edge cases covered: E7, MAPID-16 (second run changes nothing; a missing room refuses) · E24 (the area slice holds the same rooms and links).
Classifiers proposed: none.      API: none in this phase.      Incremental screenshots: none.
Trial run: the local folder merged and re-published in memory gives the same continent, area, subzone, room and link counts as what is served.
Docs: `docs/shattered-maps/world-map-api.md` (parts of an area, manifest field, code map) · `scripts/.ai-context` · `src/publish/.annotated` ·
no user-visible effect yet (no client reads the field).
Doc impact: the hits outside world-map-api.md match only the file name `audited.ts` or `index.ts` (other packages and other folders); checked,
unrelated. `docs/shattered-maps/continent-layout.md` checked, still accurate: the publisher it names behaves as before for layouts.
`src/.ai-context` checked: `index.ts` gained one export line; what a reader needs is in `src/publish/.annotated`.

## Phase 3 — the site answers a question about a continent (2026-12-19)

Commands: `dotnet test Server/Server.Dsl.Tests`; `dotnet build -c Release Server/Server.Web.Public`; `Server/deploy-local.ps1`; `curl` against the local site.
Results: tests 1838/1838 · build 0 errors (the warning count is the whole library being rebuilt; none names a WorldMap or WorldRoute file) · deploy OK,
discovery check 0 failing.
Tests added: `WorldMapRouteAreasTests.cs` 9 (cheapest room of the continent and not crossed, arrival judged by no avoid rule, already there, its own
validator, four 400s, unknown continent), `WorldRouteServiceTests.cs` 1 (passed through to the asked world).
Edge cases covered: E10, APICACHE-01 (two continents give two ETags, in the test and live).
Classifiers proposed: none.      Incremental screenshots: none.
API (`GET /api/world-map/route-areas`, from a room in Althainia): `toContinent=az-c409` (its own) -> 200 `found`, cost 0, one area ·
`az-c411` -> 200, cost 17, six areas · `az-c410` -> 200, cost 20, six areas · `nowhere` -> 404 · with `toArea` as well -> 400 · `Bad Id` -> 400 ·
`/api/world-route/dsl/route-areas?toContinent=az-c411` -> the same answer. Each 200 carried its own ETag.
Docs: `docs/shattered-maps/world-map-api.md`, DSL `docs/agent/world-map-api.md` · no user-visible effect (no client asks yet).
Indexes: the DSL `.annotated` entries for the world-route files do not list parameters; nothing to add.
The local deploy included the other uncommitted DSL changes in the checkout. Production was not touched.

## Phase 4 — the web route service routes to a continent or a subzone (2026-12-19)

Commands: `pnpm typecheck`; `pnpm exec eslint` on the nine touched files; game-client route and api tests with coverage (`--ignoreProjects server --testMatch`);
full game-client suite in three shards.
Results: typecheck OK · lint OK · game-client 6987/6987 (408 suites) · coverage `api.ts`, `destination.ts`, `destinations.ts` 100 / 100 / 100;
`routeService.ts` 100% of lines, every added branch executed (the four partly covered lines are older code).
Tests added: `api.test.ts` 2 (continent query, index parts), `destination.test.ts` 4, `destinations.test.ts` 3, `routeService.test.ts` 8,
`routeWalker.test.ts` 1. Before the change seven of the eight service cases failed.
Edge cases covered: E4, MAPID-10 (names the option) · E6, MAPID-15 (empty room list: arrival, search, site question) · E17, RUNLOOP-14 (nothing sent
until Walk) · E18 (already there, sure and unsure) · E19 (store refuses) · E20 (400 from an older site) · E21 (continent gone) · E22 (no sightings for
a continent) · E23 (damaged or absent parts).
E1, MAPID-04: the route service and destination store are given no visit store, so no new path can write one; the window test of Phase 6 asserts it
where the two meet.
Classifiers proposed: none.      API: the site call was proven in Phase 3.      Incremental screenshots: none.
Docs: `docs/shattered-maps/route-guide.md` (destination forms, data source) · `features/worldmap/.ai-context` · no user-visible effect yet (no button).

## Phase 5 — the sub-areas are on the local map (2026-12-19)
Commands: `split-subzones.mjs --published <audited folder> --splits world-map/layout/subzones.json --out <scratch map>`, `publish-audited.mjs --in <scratch map> --out <audited folder> --date 2026-12-19` (dry run first), then both again as a dry run.
Results: no source file changed in this phase (private data and one doc), so no build or test run; the last full runs are Phase 4's.
Owner's confirmation (2026-12-19): Gahboom Factory = the 23 walked rooms, the factory entrance (2), the laboratories (6) and the upper floors (38), 69 rooms · Gahboom Philosophy Guild = the 10 walked rooms · Dreadwood Glade = all 27 rooms of Dreadwood Forest · no other sub-area. Candidate lists and their sources: `sub-areas.md`.
Tests added/updated: none      Edge cases covered: E16 (ids and titles taken from the published map); E24 (manifest compared with the copy made before: 395 areas, the same continent, room and link counts and area links, no other area field changed; subzones 395 -> 397); MAPID-16 (the list applied a second time moves 0 rooms and gives the same versionId)
Classifiers proposed / approved and added / declined: none
API: `GET /api/world-map/index` -> 200, `subzones` on az-a228 (Gahboom Factory 69, Gahboom Philosophy Guild 10), az-a461 (Dreadwood Glade 27) and tempest-interior (The Tempest 21). `GET /api/world-map/area/az-a228` and `?offset=100` -> 200, pages of 100 and 40 rooms: Main 61, Factory 39+30, Guild 10. The web client joins a subzone split across pages by its id (api.ts, loadArea).
Incremental screenshots: none
Docs: `docs/shattered-maps/world-map-api.md` (list file name; an emptied Main is dropped) · no end-user effect yet: nothing offers the sub-areas until Phase 6
Skipped verification: tests: data and doc only
Notes: Dreadwood Forest no longer has a `Main` subzone. The two den rooms in it have no exits on the map, so no route reaches them. The map before the split is kept in `world-map/audited-before-subzones/`. Production was not touched.

## Phase 6 — web: choose a continent or a part of an area (2026-12-19)
Commands: `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client test --shard=1/3 | 2/3 | 3/3` (coverage on the four changed modules, merged) · `pnpm --filter @shatteredarchive/game-client build` · `node playwright/places-web.mjs screenshots/incremental`
Results: typecheck OK · lint OK, no new warnings · tests 7006/7006 (408 suites: 2240 + 2428 + 2338) · build OK · coverage `MapAreaPicker.tsx`, `MapRoomSearch.tsx`, `areaGroups.ts`, `search.ts`: every statement and branch · browser check 11/11
Tests added/updated: `search.test.ts` (+2), `MapPanels.test.tsx` (+1), `MapAreaPicker.test.tsx` (+5), `MapRoomSearch.test.tsx` (+7), `WorldMapWindow.route.test.tsx` (+4), `MapHelp.test.tsx` (wording); the search box label in three test files
Edge cases covered: E1/MAPID-04 (visit store empty after a continent and a part are chosen) · E12 (by role and name) · E25 (a part is labelled with its area in the search, on its Go and on the destination) · E26 (fog on: places listed, rooms not) · E27 (area fails to load, or lacks the part: message, nothing set; a continent chosen after a pending area wins) · E11 (Powder Punch: the map stays its dark island, focus ring visible) · E13 (300 x 240 window: the last Go of each panel reachable) · E15 (origins: the dev client and http://localhost:5000, none other)
Classifiers proposed / approved and added / declined: none
API: in the browser check, a route to Gahboom Factory (11 steps) and to Icewall (26 steps) from the town of Gahboom Hill against the local site
Incremental screenshots: phase-06_area-list-parts.png, phase-06_search-places.png, phase-06_route-sub-area.png (ring on "Before a Huge Factory", floor +2), phase-06_route-continent.png, phase-06_small-list.png, phase-06_small-search.png, phase-06_light-theme-list.png, phase-06_light-theme-focus.png (all viewed)
Docs: `MapHelp.tsx` · `user-guide.md` · `finding-and-browsing.md` · `route-guide.md` · `components/.annotated` · `styles/.annotated`. Doc impact of the seven changed files: `room-popup.md`, `surfaces.md`, `worlds.md`: checked, still accurate: they name the window and its stylesheet for other behaviour; the other hits match the file name `search.ts` only.
Skipped verification: none
Notes: W1 After matches the web client. The Tempest item's `route-region.mjs` still looks for the old search box label "Find a room by name" and would need the new one if run again.

## Phase 7 — phone: route to a continent or a part of an area (2026-12-19)
Commands: in `shatteredarchive-mobile/dsl-client`: `pnpm test --runInBand --shard=1/3 | 2/3 | 3/3` (coverage on the four changed modules, merged) · `pnpm exec tsc --noEmit` · `pnpm exec eslint <changed files>` · `node scripts/check-locator-parity.mjs`
Results: tests 4626/4626 (273 suites: 1522 + 1631 + 1473) · tsc OK · eslint 0 errors (3 older warnings in api-test.ts) · parity OK · coverage `api.ts`, `destination.ts`, `destinations.ts`, `route-service.ts`: every statement and branch
Tests added/updated: `destination-test.ts` (+2), `destinations-test.ts` (+4), `api-test.ts` (+5), `route-service-test.ts` (+6), `route-walker-test.ts` (+1); `route-fixtures.ts` takes an area's continent
Edge cases covered: E4 (a locked door into the continent is named) · E9 (pageRouteOf rings the room the way ends in) · E28 (a chain of 62 areas: `limit`, 60 loaded, no partial route) · RUNLOOP-14 (choosing sends nothing until Walk)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none (no screen change)
Docs: mobile `docs/features/world-map.md` · `route-guide.md` (the phone app) · indexes: nothing the code does not say
Skipped verification: none

## Phase 8 — phone: choose a continent or a part of an area (2026-12-19)
Commands: in `shatteredarchive-mobile/dsl-client`: `pnpm test --runInBand --shard=1/3 | 2/3 | 3/3` · `pnpm test --runInBand components/__tests__/WorldMapScreen-test` · `pnpm exec tsc --noEmit -p tsconfig.json` · `pnpm exec eslint <changed files>` · emulator: `mobile-test/session.mjs up --planned-phase`, then `down --reset`
Results: tests 4640/4640 (274 suites: 1622 + 1545 + 1473); the screen's file 99/99 after one later test-only change (two parts listed, so their ordering runs) · tsc OK · eslint 0 errors (`require()` warnings in existing test code) · coverage `areaGroups.ts`, `search.ts` 100%; uncovered lines left in `RoomSearch.tsx` and `WorldMapScreen.tsx` are older code
Tests added/updated: `RoomSearch-test.tsx` (new, 4) · `WorldMapScreen-test.tsx` (+7) · `areaGroups-test.ts` (+1) · `search-test.ts` (+2)
Edge cases covered: E9 (goal room ringed after a route to a continent: screenshot) · E11 (Go buttons and Places rows in the default and Powder Punch themes: screenshots) · E12 (tests find controls by testID) · E14 (Places row and Go stay above the keyboard in landscape: screenshot) · E15 (origins printed before launch: site, autopilot, world map `localhost:5000`; walkable areas, reference `10.0.2.2:5000`; hub `auth.shatteredarchive.dev`; no sign-in, no game connection) · E25 (a part is shown with its area) · E26 (fog on: places still listed: `RoomSearch-test`) · E27 (area will not load or holds no room: message, no destination: `WorldMapScreen-test`)
How the player was placed on the emulator: no game was connected, so one in-app room-arrival event was emitted through Metro's debugger (local only), as the web check does with its window event.
Route results: from a room in Gahboom town, Gahboom Factory 11 steps, Icewall (continent) 26 steps.
Classifiers proposed / approved and added / declined: none
API: none changed
Incremental screenshots: phase-08_list-parts-keyboard, list-parts-landscape, search-places-keyboard, search-places-landscape, route-sub-area, route-continent, route-continent-goal-ringed, light-list-parts, light-search-places, light-route (.png)
Docs: mobile `docs/features/world-map.md` · `finding-and-browsing.md` · `user-guide.md` · mobile `components/.annotated`. Doc impact (phone files): `docs/features/autopilot.md`, `docs/reference/mobile.md` checked, still accurate: their `search.ts` is another module; `docs/features/themes.md` checked, still accurate: it names the screen's theme test cases; `dsl-client/features/world-map/`: nothing the code does not say.
Seen, not changed by this work: the area list is hidden behind the keyboard in landscape until the keyboard is closed; an area opened fresh from the list (Gahboom Hill) starts on a mostly empty part of its picture; the selected List/Map toggle has low contrast in Powder Punch; the stored emulator test account is rejected by the hub (401), so `down --reset` reported its account step as failed (nothing had been saved).
Skipped verification: none

## Phase 9 — final checks, documents and showcase (2026-12-19)
Commands: core `build`, `test` · `node scripts/check-locator-parity.mjs` · `node --test services/shattered-maps-core/scripts/split-subzones.test.mjs` · `pnpm typecheck` · `pnpm lint` · game-client `test --shard=1/3 | 2/3 | 3/3` (with coverage, merged) and `build` · `dotnet test Server/Server.Dsl.Tests` · `dotnet build -c Release Server/Server.Web.Public` · phone `test --runInBand --shard=1/3 | 2/3 | 3/3`, `exec tsc --noEmit`, `lint` · `node playwright/places-web.mjs <folder> --showcase`
Not run: the root `pnpm test:coverage` (repository rule: one package at a time); coverage was taken per package.

## Final state
| Package | Build / types | Lint | Tests |
|---|---|---|---|
| shattered-maps-core | OK | (in web lint) | 1034/1034, script 3/3 |
| game-client | typecheck OK, build OK | 0 errors, 297 warnings (limit 300, unchanged) | 7006/7006 (408 suites) |
| DSL site | release build 0 errors | - | 1838/1838 |
| phone (dsl-client) | tsc OK | 0 errors, 394 warnings (unchanged) | 4640/4640 (274 suites) |

Coverage of the changed web files: every statement and branch in `MapAreaPicker.tsx`, `MapRoomSearch.tsx`, `MapHelp.tsx`, `api.ts`, `areaGroups.ts`, `search.ts`, `destination.ts`, `destinations.ts`; the uncovered lines left in `WorldMapWindow.tsx` and `routeService.ts` are none of them lines this work changed. Parity: OK.

Files changed by this work:
- ShatteredArchive: `services/shattered-maps-core` (route `graph.ts`, `findRoute.ts`, cases and tests; publish `audited.ts`, `splitSubzones.ts` and test; `scripts/split-subzones.mjs` and test; indexes) · `apps/game-client/src` (`features/worldmap/`: `api.ts`, `areaGroups.ts`, `search.ts`, `route/destination.ts`, `route/destinations.ts`, `route/routeService.ts`; `components/`: `MapAreaPicker`, `MapRoomSearch`, `WorldMapWindow`, `MapHelp`; `styles/WorldMapWindow.module.scss`; tests and indexes) · `docs/shattered-maps/` (`user-guide.md`, `finding-and-browsing.md`, `route-guide.md`, `world-map-api.md`)
- DSL: `Server.Dsl/AgentApi/WorldMapApi.cs`, `WorldRouteService.cs` · `Server.Web.Public/Controllers/WorldMapControllerBase.cs`, `WorldRouteController.cs` · two test files · `docs/agent/world-map-api.md`
- Phone: `features/world-map/` (`api`, `areaGroups`, `search`, `route/`), `components/world-map/` (`RoomSearch`, `WorldMapScreen`), tests, `components/.annotated`, `docs/features/world-map.md`
- Private map data (not in git): `layout/subzones.json`, the republished audited slices

Incremental screenshots (progress, git-ignored): `phase-06_*.png` (web), `phase-08_*.png` (phone)
Final showcase screenshots (shipped with the PR): `showcase_01_places_list.png`, `showcase_02_search_places.png`, `showcase_03_route_to_sub_area.png`, `showcase_04_phone_places.png`

Doc impact (`check-doc-impact.mjs`, over everything uncommitted, other work included):
- checked, still accurate (they name `WorldMapWindow.tsx` for other behaviour): `docs/shattered-maps/surfaces.md`, `docs/shattered-maps/worlds.md`, `docs/shattered-maps/room-popup.md`, `docs/shattered-maps/legend.md`
- checked, still accurate (they match only an ordinary word or a same-named file elsewhere: `search`, `memory`, `audited`, `destination`, or the unrelated files of other uncommitted work): `docs/scrum-poker.md`, `docs/shattered-maps/app.md`, `docs/shattered-maps/builder-export.md`, `docs/shattered-maps/discovery.md`, `docs/shattered-maps/import-azah.md`, `docs/shattered-maps/log-audit.md`, `docs/shattered-maps/placement-tool-how-to.md`, `docs/shattered-maps/placement-tool.md`, `docs/shattered-maps/schema.md`, `docs/shattered-maps/terrain.md`, `docs/shattered-maps/verification.md`, `docs/standards/csharp.md`, `docs/standards/edge-cases/admin-tooling.md`, `docs/standards/edge-cases/automation-run-loops.md`, `docs/standards/edge-cases/dependency-remediation.md`, `docs/standards/edge-cases/expo-native-upgrade.md`, `docs/standards/edge-cases/game-data-privacy.md`, `docs/standards/edge-cases/live-stream-views.md`, `docs/standards/edge-cases/local-stored-assets.md`, `docs/standards/edge-cases/mobile-screen-insets.md`, `docs/standards/edge-cases/moved-projects.md`, `docs/standards/edge-cases/public-page-content.md`, `docs/standards/edge-cases/public-page-seo.md`, `docs/standards/edge-cases/README.md`, `docs/standards/edge-cases/search-filters.md`, `docs/standards/edge-cases/theming-dark-mode.md`, `docs/standards/edge-cases/web-archive-crawl.md`, `docs/standards/edge-cases/work-item-folders.md`, `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`, `docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md`, `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md`, `docs/superpowers/specs/2026-09-17-crafting-orders-design.md`, `docs/web-server.md`, `PRIVACY.md`, `README.md`
- checked, still accurate: `docs/copilot/client.md` (the map window still carries the help indicator of `MapHelp.tsx`), `docs/game-client.md` (what it says of the map window still holds)
- checked, still accurate (ordinary-word matches only, or files of other uncommitted work such as `memory.ts`, `userScriptRuntime.ts`, `tls-dev.conf`): `.ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/findings.md`, `.claude/skills/copilot-train/SKILL.md`, `.claude/skills/implement-plan/SKILL.md`, `.claude/skills/pr-package/SKILL.md`, `.claude/skills/pr-review/SKILL.md`, `.claude/skills/propose-work/SKILL.md`, `.claude/skills/report-bug/SKILL.md`, `.claude/skills/scope-work/SKILL.md`, `.claude/skills/shattered-plugin/SKILL.md`, `.claude/skills/tech-debt/SKILL.md`, `.claude/skills/tech-plan/SKILL.md`, `.github/copilot-instructions.md`, `ai-template/plugin-authoring.md`, `apps/auth-server/README.md`, `apps/dsl-log-preview/README.md`, `apps/psd-viewer-server/README.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `DISCLAIMER.md`, `docs/agent/auth-service.md`, `docs/agent/services-map.md`, `docs/auth-client.md`, `docs/auth-server.md`, `docs/claude/emulator-testing.md`, `docs/claude/tool-lookup.md`, `docs/claude/work-item-workflow.md`, `docs/claude/working-posture.md`, `docs/copilot/characters.md`, `docs/copilot/claude-training.md`, `docs/copilot/connection-labels.md`, `docs/copilot/hints.md`, `docs/copilot/log-pipeline.md`, `docs/copilot/models.md`, `docs/copilot/persona-feedback.md`, `docs/copilot/README.md`, `docs/copilot/server-api.md`, `docs/copilot/teacher-loop.md`, `docs/docker.md`, `docs/game/autopilot.md`, `docs/game/chat-panes.md`, `docs/game/emergency-stop.md`, `docs/game/plugin-config.md`, `docs/game/questbot.md`, `docs/game/session-logs.md`, `docs/game/simulacrum-admin.md`, `docs/mud-builder/README.md`, `docs/scripting/plugins.md`, `docs/scripting/script-samples/legacy-tell-sound.md`

Publish order for production (the owner's): 1. the site (DSL API) · 2. the map slices, with `split-subzones.mjs` applied to the audited map first · 3. the clients (game client, then phone).
