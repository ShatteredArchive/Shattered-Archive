# Tech plan: the map router navigates to a continent, an area or a sub-area

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ b37f9e59 (with uncommitted changes), DSL @ 9c5b01964,
shatteredarchive-mobile @ a34f99b · Date: 2026-12-19
Standards: docs/standards/typescript.md, csharp.md, javascript.md (the `shattered-maps-core/scripts` section), scss.md · Data classification: personal
Edge-case catalog: world-map-identity, web-to-app-port, api-response-caching, theming-dark-mode, react-component-tests, overlay-layout,
mobile-screen-insets, test-environments, game-data-privacy, automation-run-loops · Classifiers added (user-approved): MAPID-15, MAPID-16

Line numbers are as of the working tree on 2026-12-19. Paths starting `DSL:` are in `C:/Projects/DSL/Server`, `mobile:` in
`C:/Projects/shatteredarchive-mobile/dsl-client`. Every anchor is an identifier to search for if a line has moved.

## Goal

The player can choose a continent, an area or a sub-area (such as Gahboom Factory) on web or phone, and the route leads to the room of that selection
that costs least to reach. The route rules apply on the way; the arrival room is not checked against them (the owner's decision).

## Out of scope

New or changed avoid rules; a route action on the continent picture; a typed command; automatic walking; changes to the published map other than the
sub-area subzones; publishing to production and deploying (the owner's steps).

## Design decisions

- **A continent is a rule, not a room list.** A destination gets `continentId` and an empty `roomIds`. Two of the eight continents hold more rooms than
  the 5000-room cap, so listing them would cut them silently.
- **The shared search gets `goalWithin`:** every room of the named areas is a goal. It is checked after a room is loaded and before the avoid check, so
  it behaves like a listed goal. Because the search stops at the first such room, it never travels through the destination continent.
- **A sub-area is a map subzone** whose name is not `Main`. The publisher lists these in the manifest, which the site already serves as the index, so
  listing them needs no C# change. Choosing one loads its parent area and lists its rooms, as an area does today. `The Tempest` (already a named subzone
  in the local map) shows up the same way.
- **The split is a reviewed file applied by a script**, kept beside the other layout files in the private `world-map/layout/` folder, as the kinds file is.
- `DestinationSource` is unchanged: all three selections are `area`.
- Every continent the area list shows can be chosen, including `Oceans`, `Limbo` and `Unsorted`.

## Workflows (before and after)

### W1: choosing where to go and getting a route (web and phone)        changed by: Phases 1, 3, 4, 6, 7, 8

Before (`components/MapAreaPicker.tsx:102-112`, `route/destinations.ts:28`, `route/routeService.ts:322`)

```mermaid
flowchart TD
  A["Player presses Go on an area or a match, or Route on a room"] --> B["Destination: a list of room ids"]
  B --> C{"Player already in one of the rooms?"}
  C -->|"yes"| D["Arrived"]
  C -->|"no"| E["Web asks route-areas with room ids or one area id"]
  E --> F["findRoute stops at the first listed room it reaches"]
  F --> G["Route drawn and listed"]
```

After

```mermaid
flowchart TD
  A["Player presses Go on a continent, area or sub-area, from the area list or the search (NEW: continent, sub-area)"] --> B{"Continent? (NEW)"}
  B -->|"yes"| C["Destination: continent id and no rooms (NEW)"]
  B -->|"no"| D["Destination: the rooms of the area or sub-area"]
  C --> E{"Player already there? (CHANGED: by continent too)"}
  D --> E
  E -->|"yes"| F["Arrived"]
  E -->|"no"| G["Web asks route-areas, with toContinent for a continent (CHANGED)"]
  G --> H["findRoute stops at the first listed room, or the first room of a goal area (CHANGED)"]
  H --> I["Route drawn and listed"]
```

### W2: making a sub-area exist on the map        changed by: Phases 2, 5

Before (`scripts/publish-audited.mjs`, `docs/shattered-maps/world-map-api.md:119-130`)

```mermaid
flowchart TD
  A["Audited map, every area one Main subzone"] --> B["publish-audited writes slices and the manifest"]
  B --> C["Site serves the manifest as the index, with no subzone names"]
```

After

```mermaid
flowchart TD
  P["Candidate room lists (NEW)"] --> O["Owner confirms rooms and names (NEW)"]
  O --> S["layout/subzones.json (NEW)"]
  S --> T["split-subzones applies it to a copy of the map (NEW)"]
  T --> B["publish-audited writes slices, and a manifest that names the subzones (CHANGED)"]
  B --> C["Site serves the manifest as the index, so clients can list sub-areas"]
```

## Standards applied

- TypeScript: pure helpers in their own modules with co-located tests, no new `any`, every `fetch` takes an `AbortSignal`; mobile uses kebab-case
  modules and `__tests__/` (`docs/standards/typescript.md`).
- C#: thin controller, logic in `Server.Dsl/AgentApi`, xunit, `VaryByQuery` on query endpoints (`docs/standards/csharp.md`).
- Scripts: logic in `src/` with jest tests, the `.mjs` only reads arguments and files (`docs/standards/javascript.md`).
- SCSS: the component's own module, existing colour tokens (`docs/standards/scss.md`).

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/route/graph.ts` | 72-89 | `interface RouteOptions` | add `goalWithin?: readonly string[]` | 1 |
| `services/shattered-maps-core/src/route/findRoute.ts` | 81-200 | `export async function findRoute` | honour `goalWithin` at the starts (136-148) and after a load (185-190), before the avoid check (193) | 1 |
| `services/shattered-maps-core/src/route/cases.json`, `findRoute.test.ts` | — | shared cases | goal-area cases | 1 |
| mobile: `features/world-map/route/shared/{graph,findRoute}.ts`, `cases.json` | — | generated copies | written by `scripts/check-locator-parity.mjs --write` | 1 |
| `services/shattered-maps-core/src/publish/audited.ts` | 44-53, 164-173 | `PublishManifest`, `areaSummary.push` | list named subzones per area | 2 |
| `services/shattered-maps-core/src/publish/splitSubzones.ts` + test (new) | — | — | move reviewed rooms into named subzones | 2 |
| `services/shattered-maps-core/src/index.ts` | 27-32 | `export * from './publish/` | export the new module | 2 |
| `services/shattered-maps-core/scripts/split-subzones.mjs` (new) | — | — | arguments and files only | 2 |
| DSL: `Server.Dsl/AgentApi/WorldMapApi.cs` | 370-387, 405-408, 461 | `RouteAreas`, `RouteAreasCore`, `var asked` | `toContinent` | 3 |
| DSL: `Server.Dsl/AgentApi/WorldRouteService.cs` | 38-46 | `RouteAreas` | pass `toContinent` | 3 |
| DSL: `Server.Web.Public/Controllers/WorldMapControllerBase.cs` | 71-76 | `[HttpGet("route-areas")]` | query parameter | 3 |
| DSL: `Server.Web.Public/Controllers/WorldRouteController.cs` | 37-45 | `{world}/route-areas` | query parameter | 3 |
| DSL: `Server.Dsl.Tests/WorldMapRouteAreasTests.cs` | 23-44 | `Layer(` | a second continent and the new cases | 3 |
| `apps/game-client/src/features/worldmap/api.ts` | 156-158, 251-272, 606-616 | `RouteAreasQuery`, `asIndex`, `getRouteAreas` | `{ continent }` question, `subzones` in the index | 4 |
| `.../route/destination.ts` | 9-17, 31-52 | `interface Destination`, `normalize`, `same` | `continentId` | 4 |
| `.../route/destinations.ts` | after 35 | `areaDestination` | `continentDestination`, `subzoneDestination` | 4 |
| `.../route/routeService.ts` | 265-280, 330-332, 383-388, 426, 515-516, 642-655 | `goalAreasOf`, `arrive(`, `search(`, `gateRulesFor(`, `onArrival`, `routeQuery` | continent support | 4 |
| `DSL/GameLogs/ShatteredArchive/Docker/copilot-server/world-map/layout/subzones.json` (new) and `.../audited/` | — | local map | reviewed split, republished locally | 5 |
| `apps/game-client/src/features/worldmap/areaGroups.ts` | 7-29 | `groupAreas` | sub-areas listed and filtered | 6 |
| `.../search.ts` | after 111 | `groupMatches` | `matchPlaces` | 6 |
| `apps/game-client/src/components/MapAreaPicker.tsx` | 15-28, 93-117 | `interface MapAreaPickerProps`, `groups.map` | Go on continent headings, sub-area rows | 6 |
| `.../components/MapRoomSearch.tsx` | 106-108, 129-196 | `groupMatches(`, `panelList` | a Places section with Go | 6 |
| `.../components/WorldMapWindow.tsx` | 1170-1196 | `<MapAreaPicker`, `<MapRoomSearch` | pass the new handlers to `goTo` (857) | 6 |
| `.../styles/WorldMapWindow.module.scss` | near `.panel` (674) | `.panelList` | a heading row with its button | 6 |
| `.../components/MapHelp.tsx` | 77-95 | `Going somewhere (Route)` | the new choices | 6 |
| mobile: `features/world-map/route/destination.ts` | 10-53 | `interface Destination`, `normalize`, `same` | `continentId` | 7 |
| mobile: `features/world-map/route/destinations.ts` | 37-51 | `areaDestination`, `pageRouteOf` | builders, ring the route's goal when there are no goal rooms | 7 |
| mobile: `features/world-map/route/route-service.ts` | 94-100, 141-150, 200-202, 237, 280-281 | `optionsFor`, `goalAreasOf`, `arrive(`, `run`, `onArrival` | continent support | 7 |
| mobile: `features/world-map/api.ts` | 34-43, 120-138 | `WorldMapIndex`, `parseIndex` | `subzones` in the index | 7 |
| mobile: `features/world-map/areaGroups.ts`, `search.ts` | whole, 51-88 | `groupAreas`, `matchRows` | sub-areas, place rows | 8 |
| mobile: `components/world-map/WorldMapScreen.tsx` | 532-540, 838-879 | `routeToArea`, `<SectionList` | Go on continent headers and sub-area rows | 8 |
| mobile: `components/world-map/RoomSearch.tsx` | 22-28, 103-121 | `RoomSearchProps`, `<FlatList` | place rows with Go | 8 |
| `docs/shattered-maps/route-guide.md` | 28-33, 59-62, 264-272 | `Data sources`, `Destination sources`, `The phone app` | developer doc | 1, 4, 6, 7, 8 |
| `docs/shattered-maps/world-map-api.md` | 119-150 and the route-areas row | `Changing the published map` | manifest field, `toContinent`, the split tool | 2, 3, 5 |
| `docs/shattered-maps/finding-and-browsing.md` | 27-92 | `Game client`, `Phone app` | places in the list and search | 6, 8 |
| `docs/shattered-maps/user-guide.md` | 227 | `Choose a destination` | player text | 6 |
| mobile: `docs/features/world-map.md` (in the mobile repo root) | 32-53 | `Finding a room`, `Getting somewhere` | developer and player text | 7, 8 |
| Indexes: `features/worldmap/.ai-context`, `components/.annotated`, `styles/`, `apps/game-client/src/`, core `src/`, `src/publish/.annotated`, `scripts/.ai-context` | — | — | entries for what a reader cannot see in the code | with each phase |

`node scripts/check-doc-impact.mjs --files <the files above>` also lists docs that match only by a common file name (`destination.ts`,
`audited.ts`); each is recorded in `test-results.md` as checked in Phase 9.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by (phase, test) |
|---|---|---|---|---|
| E1 | MAPID-04 | choosing a continent, area or sub-area | nothing is written to the visit store | 4, 7: store unchanged after set and route |
| E2 | MAPID-06 | a goal area reachable only past an unknown or conflicting link | not used | 1: case "unsure link into a goal area" |
| E3 | MAPID-07 | a gate lands inside the goal continent | offered from the start room only | 1: case "shortcut into a goal area" |
| E4 | MAPID-10 | no way to a continent under the options | each lift is tried against the same goal areas, and the smallest set is named | 4: routeService test |
| E5 | MAPID-13 | a typed exit leads into the goal area | followed and the step sends the command | 1: case |
| E6 | MAPID-15 | a continent destination | arrival, ring and site question work with an empty room list; a continent with more than 5000 rooms is not cut | 4, 7: arrival, `routeQuery`, `pageRouteOf` tests |
| E7 | MAPID-16 | the split is applied again, or to a map missing a room | second run changes nothing; a missing room refuses and writes nothing | 2: splitSubzones tests |
| E8 | PORT-04 | the shared search changes | same cases run on both copies, parity check green | 1 |
| E9 | PORT-06 | the phone page rings goal rooms, and a continent has none | the route's goal room is ringed | 7: `pageRouteOf` test, 8: screenshot |
| E10 | APICACHE-01 | `toContinent` differs between two questions | cache and ETag differ | 3: unit test and two `curl` calls |
| E11 | TH-03, TH-09, TH-10 | new Go buttons and rows | they reuse the existing Go button styles; hover and focus themed; text and fill both from theme tokens; phone buttons read the theme | 6, 8: screenshots in a light and the default theme |
| E12 | RTEST-01, RTEST-02 | new component tests | assert by role and name, stubs' spies reachable | 6, 8 |
| E13 | OVERLAY-01 | a longer list and search panel in a small window | the last row is reachable | 6: Playwright at the smallest window |
| E14 | INSET-03 | phone search in landscape | place rows stay visible while typing | 8: emulator, landscape |
| E15 | TESTENV-01, TESTENV-03, TESTENV-04 | browser and emulator checks | dev stack only, origins printed first, no production address | 6, 8 |
| E16 | PRIVNAME-01 | room lists written for the owner | only titles from the published map | 5 |
| E17 | RUNLOOP-14 | a destination is chosen from search or list | nothing walks until Walk is pressed | 4, 7: walker sends nothing |
| E18 | - | the player is already on the chosen continent | arrived at once; an unsure position says so and keeps the destination | 1, 4, 7 |
| E19 | - | a destination with both rooms and a continent, or neither | refused by the store | 4, 7 |
| E20 | - | a site older than the client gets `toContinent` | it answers 400 and the client searches its own corridor | 4: api and routeService test |
| E21 | - | the chosen continent is gone after a republish | destination cleared with the existing message | 4, 7 |
| E22 | - | gate sightings for a continent destination | not listed for every area of the continent | 4 |
| E23 | - | an index without `subzones` (older publish, or the phone's saved copy), or a malformed entry | no sub-areas, no error; a bad entry is dropped | 4, 7: index parse tests |
| E24 | - | the split moves rooms | every room keeps its id, position and links, so the area picture is unchanged | 2 test, 5 check |
| E25 | - | an area and a sub-area with similar names | a sub-area is always labelled with its parent | 6, 8 |
| E26 | - | fog of war is on | places are still listed, as area names are today | 6, 8 |
| E27 | - | the area of a chosen place fails to load | a message, and no destination set | 6, 8 |
| E28 | - | a long way loads more than the area cap (the phone does not ask route-areas) | the existing "too long to search" answer, never a partial route | 7: service test with a low cap |

Classifiers not applicable:

- MAPID-01, 02, 03, 08, 09, 12: no observations, inference, tracking rule or command-and-wait changes. MAPID-05: places come from the whole index held by
  the client, not a paged result. MAPID-11: no rule from logs is added or reworded. MAPID-14: no area is flooded in.
- PORT-01: the phone listens to no new event and imports no new web module. PORT-02, PORT-03: no storage and no identity. PORT-05: hand-written, not patched.
- APICACHE-02: no cached fragments.
- TH-01: no new scroll container. TH-02, TH-04: no new form controls or inputs. TH-05 to TH-08, TH-11, TH-12: no theme tokens, overlays or surfaces change.
- OVERLAY-02: nothing portaled. INSET-01, INSET-02: nothing drawn at a screen edge. TESTENV-02: no fixture copied from the machine.
- PRIVNAME-02: nothing moves from a private repository into this one.
- RUNLOOP-01 to RUNLOOP-13: the walker and every sender of commands are unchanged.

## Verification toolbox

```text
# shared core
pnpm --filter @shatteredarchive/shattered-maps-core build
pnpm --filter @shatteredarchive/shattered-maps-core test
node scripts/check-locator-parity.mjs            (--write to update the phone copies)
# web client
pnpm typecheck
pnpm lint
pnpm --filter @shatteredarchive/game-client test
pnpm --filter @shatteredarchive/game-client build
pnpm run test:coverage                           (final phase)
# site
dotnet build -c Release C:/Projects/DSL/Server/Server.Web.Public
dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests
powershell -File C:/Projects/DSL/Server/deploy-local.ps1
# phone (in mobile:)
pnpm test
pnpm lint
pnpm exec tsc --noEmit
# docs
node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-19_route-to-continents-areas-and-subzones
# screens
web: Playwright through C:/Projects/Shattered-AI/tools/browser-test against the stack already running; scripts in this item's playwright/
phone: docs/claude/emulator-testing.md, node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase | signin | down --reset
```

## Phases

### [x] Phase 0 — The phone copy of the route steps is current (amended: see A1)

Goal: the baseline is green.
Depends on: nothing
Workflow: none

Work
- [x] 0.1 `node scripts/check-locator-parity.mjs --write`: copy `route/steps.ts` to the phone, then the phone tests, tsc and lint.

Sign-off
- [x] 0.S Exit gate verified and recorded in test-results.md (2026-12-19): parity OK · phone tests 4600/4600 · tsc · lint

State on exit: web and phone share the same route files.

### [x] Phase 1 — The shared search accepts "any room of these areas"

Goal: `findRoute` ends at the cheapest room of the named areas, on web and in the phone's copy.
Depends on: the uncommitted Tempest / Moonshard changes being committed or confirmed as safe to build on (ask the owner before the first edit).
Workflow: W1

Work
- [x] 1.1 `route/graph.ts:72-89` (`RouteOptions`): add `goalWithin?: readonly string[]` with a comment saying it is for destinations too big to list.
- [x] 1.2 `route/findRoute.ts`: one local function builds the found result (now at 173-182); return it for a start whose area is in `goalWithin` (136-148)
      and for a loaded room whose area is, before the avoid check (between 190 and 193). Update the file comment.
- [x] 1.3 Tests, `cases.json`: nearest of two goal areas wins by cost; the arrival room in an avoided sector and avoided area is accepted; a start inside
      a goal area costs 0; a typed exit into a goal area; a shortcut from the start into one; an unsure link into one is refused; no way gives `no-route`
      with skips; an unknown area id behaves as today (E2, E3, E5, E18).
- [x] 1.4 `node scripts/check-locator-parity.mjs --write`, then the phone's tests (E8).
- [x] 1.5 Docs and indexes: core `src/.ai-context`; `route-guide.md` (the search's goal forms). No user-visible effect yet.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-19): core build and tests · phone tests, lint, tsc · parity check clean · coverage of the new
      branches · doc-impact 0 unresolved for this phase's files · W1 After still matches

State on exit: the option exists on both; nothing passes it.

### [x] Phase 2 — The publisher names subzones, and a tool splits them

Goal: a reviewed list of rooms can become a named subzone, and a publish lists it in the manifest.
Depends on: nothing
Workflow: W2

Work
- [x] 2.1 `publish/audited.ts:44-53,164-173`: `subzones?: { id: string; name: string; rooms: number }[]` on a manifest area, holding subzones that have
      rooms and are not named `Main`; the field is absent when there are none.
- [x] 2.2 New `publish/splitSubzones.ts`: `splitSubzones(map, entries)` with entries `{ areaId, id, name, roomIds }`. Moves the rooms into a subzone of
      that id and name, creating it with the kind of the subzone they come from; removes a subzone left empty. Refuses the whole run, naming the entry, for:
      unknown area; room not in that area or merged away; room listed twice; room already in another named subzone; rooms of different kinds in one entry;
      an id that fails `ID_PATTERN` or is used elsewhere; name empty or `Main`. Rooms keep ids, coordinates and exits. Export it (`index.ts`).
- [x] 2.3 New `scripts/split-subzones.mjs`: `--in <map.json>` or `--published <folder>` (via `published-folder.mjs`), `--splits <file>`, `--out <map.json>`;
      `--list <area id>` prints room ids and titles and writes nothing; refuses an output under `wwwroot`.
- [x] 2.4 Tests: `splitSubzones.test.ts` (move, idempotent second run, each refusal with no output, coordinates and links unchanged, the area slice equal
      before and after: E7, E24); `audited.test.ts` (field present for a named subzone, absent for `Main`, and the version id changes).
- [x] 2.5 Docs and indexes: `world-map-api.md` (manifest field, the tool), `src/publish/.annotated`, `scripts/.ai-context`.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-19): core build, tests, coverage of new code · script run once on a temporary copy of the local
      folder · doc-impact 0 unresolved

State on exit: the tool works; the map is unchanged.

### [x] Phase 3 — The site answers a question about a continent

Goal: `route-areas` accepts `toContinent` on the DSL route and on `/api/world-route/{world}`.
Depends on: nothing
Workflow: W1

Work
- [x] 3.1 DSL `WorldMapApi.cs:370-387`: add `string? toContinent = null` as the last parameter; exactly one of `to`, `toArea`, `toContinent`, else 400;
      the id is checked with `MapLayerFiles.IsValidId`.
- [x] 3.2 `WorldMapApi.cs:405-408`: goals are the rooms of every area whose manifest `continentId` matches; none gives the existing 404. Add
      `toContinent` to the digest string at 461.
- [x] 3.3 `WorldRouteService.cs:38-46`, `WorldMapControllerBase.cs:71-76`, `WorldRouteController.cs:37-45`: pass the parameter through.
- [x] 3.4 Tests, `WorldMapRouteAreasTests.cs`: a second continent; the cheapest area of the continent ends the list; an avoided area as the arrival is still
      found; each 400; unknown continent 404; two continents give two ETags (E10).
- [x] 3.5 API check after `deploy-local.ps1`: `GET http://localhost:5000/api/world-map/route-areas?from=<a room id>&toContinent=<id>` gives 200,
      `found: true`, and `areas` ending in an area of that continent; the same URL with a second continent gives a different body; an unknown id gives 404.
- [x] 3.6 Docs: `world-map-api.md` (the parameter).

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-19): `dotnet build -c Release` with no new warnings in touched files · all
      `Server.Dsl.Tests` · API check · doc-impact 0 unresolved

State on exit: the local site answers; no client asks yet. Production deploy stays the owner's.

### [x] Phase 4 — The web route service routes to a continent or a subzone

Goal: given such a destination, the web client computes the route and notices arrival.
Depends on: Phases 1, 3
Workflow: W1

Work
- [x] 4.1 `api.ts:156-158,606-616`: `to` may be `{ continent: string }`, checked against `ID` and sent as `toContinent`. `api.ts:251-272` (`asIndex`):
      keep well-formed `subzones` entries, drop others; add the field to `WorldMapIndex` areas.
- [x] 4.2 `route/destination.ts`: `continentId?: string`. `normalize` accepts either a non-empty `roomIds` or a `continentId` with empty `roomIds`, never
      both; `same` compares `continentId` (E19).
- [x] 4.3 `route/destinations.ts`: `continentDestination({ id, name })` and `subzoneDestination(area, subzoneId)`, label `<sub-area> (<area>)`,
      null for an unknown or empty subzone, source `area`, `areaId` the parent.
- [x] 4.4 `route/routeService.ts`: `goalAreasOf` (265) returns the continent's area ids from the index, null when there are none; arrival at 330-332 and
      515-516 compares `location.area.continentId` for a continent; the search call (383) passes `goalWithin: goalAreas` for a continent; `gateRulesFor`
      (426) gets only the approach areas for a continent; `routeQuery` (642) asks `{ continent }`.
- [x] 4.5 Tests: `api.test.ts` (query string, bad id, index entries), `destination.test.ts`, `destinations.test.ts`, `routeService.test.ts` (route ends
      at the cheapest room of the continent; arrival sure and unsure; 400 from an old site falls back; continent gone; no-route diagnosis; no gate list;
      a continent over 5000 rooms; visit store unchanged), `routeWalker.test.ts` (nothing sent until `start`). Covers E1, E4, E6, E17 to E23.
- [x] 4.6 Docs and indexes: `route-guide.md` (destination forms, data sources), `features/worldmap/.ai-context`.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-19): typecheck · lint · game-client tests · build · coverage of new branches · doc-impact 0
      unresolved

State on exit: works from code and tests; no button offers it yet.

### [x] Phase 5 — The sub-areas are on the local map (needs the owner's confirmation)

Goal: the local site's index lists the confirmed sub-areas.
Depends on: Phase 2
Workflow: W2

Work
- [x] 5.1 Write `sub-areas.md` in this item folder: for each candidate (Gahboom Factory, Gahboom Philosophy Guild, Dreadwood Glade) the proposed rooms by
      id and title, found by replaying the area definition's walk directions over the local map and by title, with the source of each line marked (E16).
- [x] 5.2 Ask the owner (AskUserQuestion) to confirm or correct the rooms and names, and to name any other sub-area. Nothing is split without it.
- [x] 5.3 Write `world-map/layout/subzones.json` from the confirmed list.
- [x] 5.4 Copy the local `audited/` folder aside; run `split-subzones --published`, then `publish-audited --out <local audited folder> --date <today>`.
      Compare before and after: same room and link counts per area, only the named subzones new (E24). Do not write to `wwwroot`.
- [x] 5.5 API check: `GET /api/world-map/index` shows `subzones` on Gahboom Hill, Dreadwood Forest and Inside the Tempest;
      `GET /api/world-map/area/az-a228` returns the new subzones.
- [x] 5.6 Docs: `world-map-api.md` (when to re-apply the split after a rebuild).

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-19): owner's confirmation · counts unchanged · API check · applying the file again changes nothing

State on exit: the local map names the sub-areas. Production has them when the owner publishes.

### [x] Phase 6 — Web: choose a continent or sub-area

Goal: the area list and the search offer Go for a continent, an area and a sub-area.
Depends on: Phase 4 (Phase 5 for the Gahboom screenshots; `The Tempest` serves until then, after one local republish)
Workflow: W1

Work
- [x] 6.1 `areaGroups.ts`: each area carries its sub-areas; the filter also keeps an area whose sub-area name matches.
- [x] 6.2 `search.ts`: `matchPlaces(index, q)` returns matching continents, areas and sub-areas, by part of a name ignoring case, at most 20 with a count
      of the rest.
- [x] 6.3 `MapAreaPicker.tsx`: a `Go` button on each continent heading (`title="Go to the nearest room of this continent"`); sub-areas as indented rows
      under their area, each with `Go`. New props `onGoContinent`, `onGoSubArea`.
- [x] 6.4 `MapRoomSearch.tsx`: a **Places** section above the room matches, each with `Go`; an area or sub-area is loaded first, and a failure shows the
      existing "could not be loaded" line. Input label and placeholder become "Find a room, area or continent" (update the tests that query the
      old label).
- [x] 6.5 `WorldMapWindow.tsx:1170-1196`: wire both to `goTo`. SCSS heading row.
- [x] 6.6 Tests: `MapAreaPicker.test.tsx`, `MapRoomSearch.test.tsx`, `search.test.ts`, `WorldMapWindow.route.test.tsx` (each Go sets the right
      destination; fog on; load failure; sub-area labelled with its parent; no ring before a route, the goal ringed after). Covers E12, E25 to E27.
- [x] 6.7 UI check: `playwright/places-web.mjs`, the area list and a search at the default and smallest window size, default and one light theme; a route to
      a continent and to a sub-area; shots `phase-06_*.png` (E11, E13, E15).
- [x] 6.8 Docs and indexes: `MapHelp.tsx`, `user-guide.md`, `finding-and-browsing.md`, `route-guide.md`, `components/.annotated`, `styles` index.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-19): typecheck · lint · tests · build · coverage · screenshots viewed and described · doc-impact 0
      unresolved · W1 After matches on web

State on exit: the web feature is complete.

### [x] Phase 7 — Phone: route to a continent or sub-area

Goal: the phone's route service handles both destinations.
Depends on: Phases 1, 4
Workflow: W1

Work
- [x] 7.1 mobile `route/destination.ts`, `api.ts`: as 4.2 and the index part of 4.1.
- [x] 7.2 mobile `route/destinations.ts`: `continentDestination`, `subzoneDestination`; `pageRouteOf` rings the route's goal room when the destination has
      no rooms (E9).
- [x] 7.3 mobile `route/route-service.ts`: `goalAreasOf`, arrival (200-202 and 280-281), `goalWithin` in `optionsFor` and the `run` call.
- [x] 7.4 Tests: `destination-test.ts`, `destinations-test.ts`, `route-service-test.ts`, `api-test.ts`, `route-walker-test.ts`, mirroring 4.5 plus the low
      load cap (E28).
- [x] 7.5 Docs: mobile `docs/features/world-map.md`; `route-guide.md` (the phone app).

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-19): phone tests · lint · tsc · coverage of new branches · doc-impact 0 unresolved

State on exit: works from tests; no button offers it yet.

### [x] Phase 8 — Phone: choose a continent or sub-area

Goal: the phone's area list and search offer Go for a continent, an area and a sub-area.
Depends on: Phases 5, 7
Workflow: W1

Work
- [x] 8.1 mobile `areaGroups.ts`, `search.ts`: sub-areas, and place rows matching the query.
- [x] 8.2 mobile `WorldMapScreen.tsx:838-879`: `Go` on each continent header beside `Map`; sub-area rows with `Go` under their area; areas get `Go` too.
- [x] 8.3 mobile `RoomSearch.tsx`: place rows with `Go`, through a new `onRoute` prop; the screen loads the area where needed and sets the destination.
- [x] 8.4 Tests: `areaGroups-test.ts`, `search-test.ts`, `components/__tests__/WorldMapScreen-test.tsx`, a new `RoomSearch-test.tsx` (E12, E25 to E27).
- [x] 8.5 UI check per `docs/claude/emulator-testing.md` on `emulator-5554`, dev stack only: list and search in portrait and landscape with the keyboard
      open, default and a light theme, a route to a continent and to Gahboom Factory; shots `phase-08_*.png` (E9, E11, E14, E15).
- [x] 8.6 Docs: mobile `docs/features/world-map.md`, `finding-and-browsing.md` (phone).

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-12-19): phone tests · lint · tsc · coverage · emulator screenshots viewed and described ·
      doc-impact 0 unresolved · W1 After matches on the phone

State on exit: the feature is complete on both.

### [x] Phase 9 — Final checks and showcase

Goal: everything is green together and documented.
Depends on: Phases 1 to 8
Workflow: none

Work
- [x] 9.1 Every command of the verification toolbox, with web coverage.
- [x] 9.2 `check-doc-impact` on the item folder; record the name-only matches.
- [x] 9.3 Both After diagrams checked against the code and moved into `route-guide.md` and `world-map-api.md`.
- [x] 9.4 Showcase shots: `showcase_01_places_list.png`, `showcase_02_search_places.png`, `showcase_03_route_to_sub_area.png`,
      `showcase_04_phone_places.png`.
- [x] 9.5 Tell the owner the publish and deploy order: site first, then the map slices (with the split re-applied), then the clients.

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-12-19): every build, typecheck, lint and test of ShatteredArchive, DSL and mobile · coverage ·
      showcase taken · doc-impact 0 unresolved

State on exit: ready for review.

## Risks and rollback

- **Uncommitted work** in `routeService.ts`, `index.ts` and several docs belongs to the active Tempest item; building on it unasked could mix the two.
- **Sub-area rooms** are recorded nowhere, so Phase 5 waits on the owner. Phases 6 and 7 do not depend on it.
- **Phone without route-areas:** a long way to a far continent can end in "too long to search" (E28), as a long way to an area does today.
- **A rebuild of the map** drops the split until the file is re-applied (MAPID-16).
- Rollback: code by reverting; the local map by copying back the folder saved in 5.4; `goalWithin`, `toContinent` and the manifest field are additive.

## Plan amendments

- A1 (2026-12-19, approved by user 2026-12-19). Original plan: start at Phase 1. Finding: the parity check failed at baseline on `route/steps.ts`, which holds an uncommitted Tempest change never copied to the phone. Change: Phase 0 added to copy it. Wider impact: the phone step type gains an optional field nothing on the phone reads. The user also approved building on the uncommitted Tempest changes (Phase 1 dependency).
- A2 (2026-12-19, minor). Original plan: the new buttons reuse the existing Go button styles (E11). Finding: the code names `goButton` and `foundRow` classes that no stylesheet defines, so each Go was a full-width row under its name. Change: both classes written in `WorldMapWindow.module.scss`, which also turns the existing Go buttons into small buttons beside their names. Also the magnifier's tooltip and the "type at least 2 letters" line now speak of a name, not only a room's name.

## Progress log

- 2026-12-19: plan written. MAPID-15 and MAPID-16 added to the edge-case catalog.
- 2026-12-19: item moved to active; baseline recorded in test-results.md (green except the parity check on route/steps.ts).
- 2026-12-19: Phase 0 and Phase 1 done: the search takes goalWithin, copied to the phone. No deviation from the plan in Phase 1.
- 2026-12-19: Phase 2 done: manifest subzones and split-subzones. Deviations: an extra script test; the tool also refuses a second subzone of the same name in one area.
- 2026-12-19: Phase 3 done: toContinent on both route-areas routes, deployed to the local stack. No deviation.
- 2026-12-19: Phase 4 done: the web client routes to a continent or a part of an area from code; no button yet. E1 is asserted in Phase 6.
- 2026-12-19: Phase 5 done: the owner confirmed three sub-areas (factory 69 rooms, guild 10, glade 27); split into the local map only. No deviation.
- 2026-12-19: Phase 6 done: Go on continents, areas and parts in the list and the search. Deviation: A2 (the Go button styles did not exist).
- 2026-12-19: Phase 7 done: the phone route service takes a continent or a part of an area. No deviation.
- 2026-12-19: Phase 8 done: phone list and search offer Go for continents, areas and parts; 4640/4640 tests, tsc and lint clean, checked on emulator-5554 in portrait, landscape and a light theme.
- 2026-12-19: Phase 9 done: all builds, typecheck, lint and tests green in the three repositories, showcase taken, doc impact 0 unresolved.

## Plan sign-off

- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/shattered-maps/...) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
