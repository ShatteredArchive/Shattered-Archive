# Tech plan: Explore modes for the map router

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ b37f9e59 (DSL: main @ 9c5b01964) · Date: 2026-12-19
Standards: docs/standards/typescript.md, scss.md, csharp.md (all categories needed are already decided)  ·  Data classification: personal
Edge-case catalog: world-map-identity, automation-run-loops, connection-lifecycle, shared-event-bus, api-response-caching,
theming-dark-mode, overlay-layout, react-component-tests, test-environments  ·  Classifiers added (user-approved): MAPID-17, MAPID-18, RUNLOOP-15

Line numbers are from the working tree, which holds uncommitted router changes on top of b37f9e59. Paths: `gc/` =
`apps/game-client/src/`, `wm/` = `gc/features/worldmap/`, `dsl/` = `C:/Projects/DSL/Server/`.

## Goal

From the route window the player picks an explore mode and a range, is routed to the next place that fits, and on arriving is offered the
following one. Modes: "Explore where my character has not been", "Explore where I have not been", and "Explore the unknown" (split into
"Not well defined" and "Far reaches"). Nothing is walked or sent without the player's press, and the visit history does not leave the browser.

## Decisions binding this plan

From the owner (2026-12-19):

| Subject | Decision |
|---|---|
| Range | The player picks: this area, this continent, the world |
| Far-away lookup | The site serves a survey of room ids and uncertainty flags only. History is compared in the browser |
| "Not well defined" signals | Conflicting exits, unknown-target exits, lookalike rooms (same title in the area), never-walked rooms |
| Choosing among signals | Ranked: conflicts, then gaps, then lookalikes, then never walked. A far conflict beats a near lookalike |
| Unknown-target exits | Split by surroundings: a gap inside walked surroundings is "Not well defined", otherwise "Far reaches" |
| Unsure visits | Count as been there |
| "Far reaches" | Mapped edge rooms, plus places with no mapped rooms: listed, with a Route to where their walking directions start |
| After arriving | The next target is routed. The player walks or presses Walk |

Taken by this plan (change them at review if wrong):

1. **The split rule:** an unknown-target exit is a gap when its room, or a room one known exit away, has been walked (map source `walked`);
   otherwise it is far. On the current map that is 84 rooms gap, 350 far.
2. **Unknown modes prefer rooms you have not been to**, within a signal; visited ones are offered only when no unvisited one is left in range.
3. **"Nearest" means fewest areas away** over the map's area links, then the router takes the closest fitting room inside that area.
4. **Avoided areas are never picked** (dangerous, chosen kingdoms, inaccessible), except the area you stand in.
5. **No automatic skipping.** No route, or an unsure arrival, waits for "Skip this area".
6. **Mode and range are not saved.** A reload starts with exploring off.

## Out of scope

The mobile app. Changing map data. Submitting discoveries. Any auto-walking between targets. Level filtering of targets (level ranges are
shown for unmapped places only). `/api/world-route/{world}`.

## Workflows (before and after)

### W1 — Choosing where to go        changed by: Phases 4, 5

Before (`wm/route/routeService.ts:247` `arrive`, `components/RouteWindow.tsx` `press`)

```mermaid
flowchart TD
  P["Player selects a room or area and presses Route"] --> D["Destination set"]
  D --> R["Route service searches and shows the way"]
  R --> A{"Arrived?"}
  A -->|"no"| R
  A -->|"yes, sure"| C["Destination cleared, panel says arrived"]
```

After

```mermaid
flowchart TD
  P["Player selects a room or area and presses Route"] --> D["Destination set"]
  E["NEW: Player picks an explore mode and range"] --> K["NEW: Compare the site survey with this browser's visit history"]
  K --> T{"NEW: Anything left in range?"}
  T -->|"no"| N["NEW: Panel says nothing is left"]
  T -->|"yes"| X["NEW: Destination set, source explore"]
  X --> R["Route service searches and shows the way"]
  D --> R
  R --> A{"Arrived?"}
  A -->|"no"| R
  A -->|"yes, sure"| C["CHANGED: Destination cleared, panel says arrived"]
  C --> F{"NEW: Exploring?"}
  F -->|"yes"| K
  F -->|"no"| END["Stays arrived"]
  A -->|"unsure, exploring"| W["NEW: Wait for Skip this area"]
  W --> K
```

### W2 — What the client asks the site        changed by: Phases 1, 2, 4

Before (`wm/route/routeService.ts:659` `routeQuery`)

```mermaid
sequenceDiagram
  participant C as Game client
  participant S as Site
  C->>S: GET route-areas (from, destination rooms or area or continent)
  S-->>C: areas the way crosses
  C->>S: GET area (for each named area)
  S-->>C: rooms and links
```

After

```mermaid
sequenceDiagram
  participant C as Game client
  participant S as Site
  C->>S: NEW GET survey (no parameters)
  S-->>C: NEW room ids and uncertainty flags per area
  C->>C: NEW compare with the visit history on this device
  C->>S: CHANGED GET route-areas (from, the chosen area only)
  S-->>C: areas the way crosses
  C->>S: GET area (for each named area)
  S-->>C: rooms and links
```

## Standards applied

- **TypeScript:** pure logic in its own camelCase module; no new `any`; storage and fetch fail safe; every effect returns its unsubscribe and
  every fetch takes an `AbortSignal`; co-located tests asserting every added branch.
- **SCSS:** CSS module per component with the palette variables on top; `color-scheme: dark` comes from the window root.
- **C#:** thin controller, logic in a static class under `Server.Dsl/AgentApi/`; xunit `<Feature>Tests.cs`; no new warnings in touched files;
  deploy with `Server/deploy-local.ps1` and check live.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `dsl/Server.Dsl/AgentApi/MapSurvey.cs` | new | — | Builds the survey from area slices | 1 |
| `dsl/Server.Dsl/AgentApi/WorldMapApi.cs` | 42, 162, 283 | `_rooms`, `Tag`, `Rooms(` | `Survey()` with a per-version cache | 1 |
| `dsl/Server.Web.Public/Controllers/WorldMapControllerBase.cs` | ~79 | `[HttpGet("approaches")]` | Add `[HttpGet("survey")]` | 1 |
| `dsl/Server.Dsl.Tests/WorldMapSurveyTests.cs` | new | — | Rule tests | 1 |
| `docs/shattered-maps/world-map-api.md` | 10-30, 292 | `## Routes`, `## Code map (DSL repo)` | The survey route | 1 |
| `wm/api.ts` | 94, 121, 215, 441, 485, 584 | `AreaMapLink`, `AgentArea`, `WorldMapApi`, `asAreaMapLinks`, `asAgentPage`, `areas.clear()` | `getSurvey`, validator, cache; new optional fields | 2 |
| `wm/mine/layeredApi.ts` | 97 | `getApproaches: base` | Forward `getSurvey` | 2 |
| `wm/route/areaMeta.ts` | 17-90 | `AreaMeta`, `joinAreaMeta` | Unmapped places, inaccessible areas, continent mapping | 2 |
| `wm/route/explore.ts` | new | — | Pure target picker | 3 |
| `wm/route/destination.ts` | 7, 23 | `DestinationSource`, `SOURCES` | Add `'explore'` | 4 |
| `wm/route/routeService.ts` | 80, 247, 341-342, 533, 659 | `phase: 'arrived'`, `arrive`, `routeQuery` | Arrived room id; explore asks by area only | 4 |
| `wm/route/exploreGuide.ts` | new | — | The explore follower | 4 |
| `wm/useWorldMap.ts` | 196, 257 | `sharedTaleGuide`, `__resetWorldMapSessionForTests` | `sharedExploreGuide` and its reset | 4 |
| `gc/pages/MainContainer.tsx` | 206 | `sharedTaleGuide().bind()` | Bind the explore guide | 4 |
| `gc/components/MapExplorePanel.tsx` | new | — | Mode and range picker, unmapped places | 5 |
| `gc/components/RouteWindow.tsx` | 145-190 | `aria-label="Route options"`, `styles.body` | Explore header button and view | 5 |
| `gc/components/MapRoutePanel.tsx` | `TaleLine` | `const TaleLine` | Explore status line with Skip and Stop | 5 |
| `gc/styles/MapRoutePanel.module.scss` | 183-248 | `.tale`, `.tales` | Explore view styles | 5 |
| `gc/components/MapHelp.tsx` | 79 | `Going somewhere (Route)` | Player help for exploring | 5 |
| `docs/shattered-maps/route-guide.md` | 63, 402 | `## Destination sources`, `## Tests` | Developer doc | 5 |
| `docs/shattered-maps/user-guide.md` | 162 | `## The map in the game client` | Player doc | 5 |
| `docs/shattered-maps/surfaces.md` | 211, 219 | `Fog of war`, `NONE["nothing recorded"]` | Fix: an unsure position IS recorded as unsure | 5 |

Indexes: `wm/.ai-context` (phases 2-4), `wm/mine/.ai-context` (2), `gc/components/.annotated` (5), `gc/pages/` (4), the DSL `AgentApi/` and
`Controllers/` indexes if present (1). Other doc-impact hits are name matches on `destination.ts` or `explore.ts`; record each as
"checked, still accurate: name match only".

## Contract: GET /api/world-map/survey

```
{ "versionId": "...",
  "areas": [ { "id": "<area id>", "rooms": [ ["<room id>", <flags>], ["<room id>", <flags>, "N,E"] ] } ],
  "aliases": { "<merged room id>": "<surviving room id>" } }
```

Flags: 1 conflict, 2 gap, 4 far, 8 lookalike, 16 never walked. Directions are present only for conflict, gap and far (compass exits only).
`walked` = a source of kind `walked`. Neighbours are rooms joined by a link or typed link whose state is `confirmed` or `candidate`, either way.
Merged-away rooms (`aliasOf`) are not listed as rooms. No layer: `{ "versionId": "none", "areas": [], "aliases": {} }`.
`ETag` from the version, `Cache-Control: public, max-age=300`, `Vary: Origin` (all from the base controller's `Respond`). No titles, no exits.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | MAPID-04 | An explore target is chosen or skipped | The visit store and backup are unchanged | P4 `exploreGuide.test` |
| E2 | MAPID-17 | The target is built from the history | `route-areas` carries the area id and no room id | P4 `routeService.test` |
| E3 | MAPID-18 | The nearer target is in a dangerous, chosen-kingdom or inaccessible area | The farther one is picked; with the option off, the nearer; the current area is never excluded | P3 `explore.test` |
| E4 | MAPID-02 | Arrival is unsure | No auto-advance; "Skip this area" offered | P4 |
| E5 | MAPID-05 | A start-place title search has a next page | Following pages are read, capped at 5 | P3 |
| E6 | MAPID-06 | The only way into the target uses an unsure link | The panel shows no route and offers Skip | P4 |
| E7 | MAPID-11 | A walking-directions start place is shown | Worded "walking directions start at", no promise | P5 component test |
| E8 | MAPID-13 | A typed exit is unknown-target or conflicting, or is the only link to a walked neighbour | The survey counts it | P1 xunit |
| E9 | MAPID-15 | An area holds more eligible rooms than a destination may | Capped at 5,000, and arrival still works; largest area today is 352 | P3 |
| E10 | RUNLOOP-15 | The walker is walking to the target that is reached | Walker ends with "Arrived", next route shown, no command sent | P4 `exploreGuide.test` with the walker |
| E11 | RUNLOOP-14 | Explore starts, advances, or a quest line arrives | `walker.start` is never called by explore | P4 |
| E12 | RUNLOOP-07 | Stop is pressed while a survey or index request is in flight, or with an advance queued | The late answer changes nothing | P4 |
| E13 | CONNLIFE-02 | Another character or account is current at an arrival or Skip | Exploring stops with a notice; the reached and skipped sets are dropped | P4 |
| E14 | CONNLIFE-03 | The identity changes | The scope is read at the time of picking, never cached from start | P4 |
| E15 | EVENTBUS-01 | The guide listens for identity updates | Its own listener key; the fog listener still fires | P4 |
| E16 | EVENTBUS-02 | The guide needs arrivals | It reads the route state and position service, never room events | P4 (test drives only those) |
| E17 | APICACHE-01 | The survey is read cross-origin and cached | Base `Respond` headers; `ETag` and 304 work; no query parameter changes the body | P1 API check |
| E18 | TH-01, TH-02 | The explore view scrolls and holds a select and radios | Dark scrollbar and native controls from the window's `color-scheme: dark` | P5 screenshot |
| E19 | TH-03 | New buttons, radios, select | Hover, focus-visible and disabled states | P5 screenshot |
| E20 | TH-08, TH-09, TH-10, TH-11 | The route window is a fixed dark surface with no theme tokens | New parts use the same fixed palette; checked in the default and one light theme | P6 screenshots |
| E21 | OVERLAY-01 | The window is at its smallest (220 x 100) | Every control is reachable by scrolling the body | P5 screenshot and test |
| E22 | RTEST-01 | The chosen mode or open view is asserted | By `aria-pressed` / `checked`, not class names | P5 |
| E23 | TESTENV-01 | A browser check runs | Dev stack origins only, `.com` blocked, origins printed | P5, P6 |
| E24 | - | The visit store is not loaded yet | `load(scope)` is awaited before picking | P4 |
| E25 | - | No character name yet, in the character mode | A notice; nothing is picked | P4 |
| E26 | - | An unsure visit, or a visit under a merged-away id | Counts as been | P3 |
| E27 | - | The position is unknown | A notice; nothing is picked | P4 |
| E28 | - | The site has no survey (404), or answers junk, or is offline | A notice; the route feature works as before | P2, P4 |
| E29 | - | Survey version differs from the index version | Refresh once, then use what there is | P4 |
| E30 | - | The player picks another destination, presses Clear, changes world, or a tale or quest sets one | Exploring stops and leaves that destination alone | P4 |
| E31 | - | The next target is the room just reached, before the visit is written | It is excluded by the reached set | P4 |
| E32 | - | Standing in a room that already matches | It is not offered | P3, P4 |

Classifiers not applicable:

- MAPID-01, MAPID-03, MAPID-08, MAPID-09: nothing is learned from observations and the locator is unchanged.
- MAPID-07: shortcut search is unchanged. MAPID-10: the no-route diagnosis is unchanged. MAPID-12: no action's destination is inferred.
- MAPID-14, MAPID-16: no map file is generated or edited.
- RUNLOOP-01 to -06, -08 to -13: explore has no timers, retries, sends, run modes or fight handling.
- CONNLIFE-01, CONNLIFE-04: no socket is owned and nothing is sent.
- APICACHE-02: no server-rendered fragment. OVERLAY-02: nothing is portaled. RTEST-02: no new shared mock factory.
- TH-04: no text input. TH-05, TH-06, TH-07, TH-12: no theme switch handling, token layer, recolouring or theme editor.
- TESTENV-02 to -04: no captured fixtures, game connection or device state.

## Verification toolbox

From `C:/Projects/ShatteredArchive` unless stated.

```
pnpm typecheck
pnpm exec eslint <changed files>
pnpm --filter @shatteredarchive/game-client test                      (shards 1/3, 2/3, 3/3 if long)
pnpm --filter @shatteredarchive/game-client test --coverage --collectCoverageFrom=<changed module>
pnpm --filter @shatteredarchive/game-client build
node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-19_router-explore-the-unknown-modes
(DSL)  dotnet test Server/Server.Dsl.Tests      dotnet build -c Release      Server/deploy-local.ps1
API    curl -sD - -o NUL -H "Accept-Encoding: gzip" http://localhost:5000/api/world-map/survey
UI     node playwright/explore.mjs screenshots/incremental      (pattern: the continents-and-sub-areas item's playwright/places-web.mjs)
```

## Phases

### [ ] Phase 1 — The site serves the survey
Goal:        `GET /api/world-map/survey` answers ids and flags for the published map.
Depends on:  nothing
Workflow:    W2

Work
- [ ] 1.1 `dsl/Server.Dsl/AgentApi/MapSurvey.cs` (new): pure `Build` over `(areaId, slice)` pairs producing the contract's body.
- [ ] 1.2 `WorldMapApi.cs:283` area: `Survey()` through `Guard` and `Load`, slices read as `Rooms` reads them, cached by version id, `Tag(version, "survey")`.
- [ ] 1.3 `WorldMapControllerBase.cs` (~79): `[HttpGet("survey")]`, so the DSL and the local Simulacrum map both answer.
- [ ] 1.4 Tests `WorldMapSurveyTests.cs`: each flag alone and combined; gap against far (walked self, walked neighbour in another area, neighbour only by an unsure link, none); typed links (E8); lookalike within an area only; alias rows; direction order; no layer; unchanged version served from cache; bad slice gives the same failure as `Area`.
- [ ] 1.5 API check after `deploy-local.ps1`: 200, `ETag`, `Cache-Control`, `Content-Encoding: gzip`, 304 on `If-None-Match` (E17); counts per flag against scope.md; **record the compressed size** (the owner was told about 60 KB; say so if it is above 100 KB).
- [ ] 1.6 Docs: `world-map-api.md` route row and code map.

Sign-off
- [ ] 1.S `dotnet test`, `dotnet build -c Release` with no new warnings, API check recorded in test-results.md, doc-impact 0 unresolved.

State on exit: the route exists; no client reads it.

### [ ] Phase 2 — The client can read the survey and the unmapped places
Goal:        the client API returns the survey and `AreaMeta` names places with no mapped rooms.
Depends on:  Phase 1
Workflow:    W2

Work
- [ ] 2.1 `wm/api.ts`: types and flag constants, `getSurvey?` on `WorldMapApi` (215), `asSurvey` (damaged row dropped, damaged shape invalid), memory cache cleared with `areas.clear()` (584).
- [ ] 2.2 `wm/api.ts`: `continent`, `mapContinentId` on `AreaMapLink` (94, 441); `continent`, `startingLocation`, `minLevel`, `maxLevel` on `AgentArea` (121, 485), all optional.
- [ ] 2.3 `wm/mine/layeredApi.ts:97`: forward `getSurvey`.
- [ ] 2.4 `wm/route/areaMeta.ts`: `unmappedPlaces` (no area link, `IsImmOnlyOrInaccessible` left out), `inaccessible` (map area ids), `mapContinentsOf(gameContinent)` from the linked rows.
- [ ] 2.5 Tests: `api.test.ts` (parse, 404, junk, cache, dropped on restart), `mine/layeredApi.test.ts` (forwarded, absent when the base has none), `route/areaMeta.test.ts` (unmapped, inaccessible, continent mapping, fields absent).
- [ ] 2.6 Indexes: `wm/.ai-context`, `wm/mine/.ai-context`.

Sign-off
- [ ] 2.S typecheck · lint · game-client tests · coverage of the added branches · build · doc-impact recorded.

State on exit: data is readable; nothing on screen changes.

### [ ] Phase 3 — Picking the target
Goal:        a pure function answers the next explore target for a mode and range.
Depends on:  Phase 2
Workflow:    none

Work
- [ ] 3.1 `wm/route/explore.ts` (new): `ExploreMode` `character | account | unclear | far`; `ExploreRange` `area | continent | world`; `areaOrder` (hops over `areaLinks`, unreached areas last by same continent then name); `avoidedAreas`; `pickTarget` returning `{ areaId, signal, rooms, remaining }` or null; `exploreDestination`; `placesInRange`; `startRooms` (rooms whose title equals a start place, over `api.search`).
- [ ] 3.2 Ranking: unclear tries conflict, gap, lookalike, never walked; within a signal, rooms the account has not visited come first; then nearest area. Character and account modes take any room not in that level's visits (any confidence; aliases followed).
- [ ] 3.3 Tests `route/explore.test.ts`: E3, E5, E9, E26, E32; each range; each tier and the fall-through; unvisited-first; unreachable area ordering; nothing left.

Sign-off
- [ ] 3.S typecheck · lint · game-client tests · every statement and branch of `explore.ts` · build.

State on exit: tested logic, unreachable from the app.

### [ ] Phase 4 — Following: arrive, then offer the next
Goal:        an explore guide sets one destination after another and stops when something else takes over.
Depends on:  Phase 3
Workflow:    W1, W2

Work
- [ ] 4.1 `wm/route/destination.ts:7,23`: source `'explore'`.
- [ ] 4.2 `wm/route/routeService.ts`: `room` on the `arrived` state (80, 247, 341-342, 533); `routeQuery` (659) sends `{ area }` for an explore destination (E2).
- [ ] 4.3 `wm/route/exploreGuide.ts` (new), shaped like `taleGuide.ts`: states `idle | looking | heading | reached | done | failed`; `start(mode, range)`, `next()` (skip this area), `stop()`, `bind()`, `whenSettled()`. Holds `route.bind()` while exploring. Advances in a microtask after a sure `arrived` (E10). Keeps reached rooms and skipped areas in memory. The exits to take from the reached room (`wayOn`) come from the survey directions.
- [ ] 4.4 Stop rules: a destination from another source; destination cleared and the route state is not an explore arrival (checked in a microtask); world change; scope change (E13).
- [ ] 4.5 `wm/useWorldMap.ts`: `sharedExploreGuide()` and its test reset; `gc/pages/MainContainer.tsx:206`: bind it.
- [ ] 4.6 Tests `route/exploreGuide.test.ts` (E1, E4, E6, E10-E16, E24, E25, E27-E31), `routeService.test.ts` (E2, arrived room), `destination.test.ts` (source accepted).
- [ ] 4.7 Indexes: `wm/.ai-context`, `gc/pages/`.

Sign-off
- [ ] 4.S typecheck · lint · game-client tests · coverage of the added branches · build.

State on exit: the follower is bound; no control starts it yet.

### [ ] Phase 5 — The route window
Goal:        a player can start, follow, skip and stop exploring, and reach the start of an unmapped place.
Depends on:  Phase 4
Workflow:    W1

Work
- [ ] 5.1 `gc/components/MapExplorePanel.tsx` (new): the three choices in the owner's wording, with "Not well defined" and "Far reaches" under "Explore the unknown"; range (default: this continent); Start. Under Far reaches, the unmapped places in range with continent, level range, "walking directions start at …" and Route (only when `startRooms` finds the place; destination source `search`, which ends exploring).
- [ ] 5.2 `gc/components/RouteWindow.tsx`: an Explore header button and view, beside the options view; Escape returns from it.
- [ ] 5.3 `gc/components/MapRoutePanel.tsx`: the explore line next to the tale line: what is being explored, the signal, rooms left in range, the way on after arriving, Skip this area, Stop exploring.
- [ ] 5.4 `gc/styles/MapRoutePanel.module.scss`: styles in the panel's palette (E18-E21).
- [ ] 5.5 Tests: `MapExplorePanel.test.tsx` (new), `RouteWindow.test.tsx`, `MapRoutePanel.test.tsx` (E7, E21, E22), `MapHelp.test.tsx`.
- [ ] 5.6 UI check `playwright/explore.mjs`: default and smallest window, each mode view, a started exploration with fog on; shots `phase-05_*.png` (E23).
- [ ] 5.7 Docs: `MapHelp.tsx`, `user-guide.md`, `route-guide.md` (with the W1 and W2 After diagrams), `surfaces.md` fog fix, `components/.annotated`.

Sign-off
- [ ] 5.S typecheck · lint · game-client tests · coverage of new components · build · screenshots · doc-impact 0 unresolved · After diagrams match.

State on exit: the feature works against the dev stack.

### [ ] Phase 6 — Full check and showcase
Goal:        the feature is verified end to end on real map data and documented.
Depends on:  Phase 5
Workflow:    W1, W2

Work
- [ ] 6.1 Full runs: DSL tests and build; game-client tests with coverage, typecheck, lint, build.
- [ ] 6.2 Live pass: for each mode and each range, the first target is checked against the survey (it carries the flag, it is not visited); "place" the player by the room event as `places-web.mjs` does, arrive, and see the next one offered; no command is sent.
- [ ] 6.3 `showcase_01_explore-modes.png`, `showcase_02_explore-following.png`, `showcase_03_explore-far-reaches.png`; a light-theme check (E20).
- [ ] 6.4 Docs and indexes sweep with the doc-impact check.

Sign-off
- [ ] 6.S every command in the toolbox green and recorded · showcases saved · doc-impact 0 unresolved.

State on exit: ready for the owner's play test. Production needs the site deployed before the client, by the owner.

## Risks and rollback

- **Production order.** A client deployed before the site shows "this site cannot list unexplored rooms yet" and nothing else changes.
- **Lists that cover most of the map.** Lookalikes and never-walked rooms are most rooms, so "Not well defined" rarely reaches "nothing left".
- **Unsure counts as been,** so a lookalike never entered can be skipped for good in the first two modes.
- **Sector avoid rules do not apply inside the target area** (the router exempts it), so a route may cross water there with "avoid water" on.
- **Start places** are found by room title; a place whose start is not found on the map is listed without Route (19 of 157 say "Unknown" or nothing).
- **Past the edge** nothing is recorded until the room is added, so the same far room returns after the unvisited ones run out, or after a reload.
- **Rollback:** the site route is additive; in the client, removing the header button leaves the guide idle.

## Plan amendments

## Progress log

- 2026-12-19: planned.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc (docs/shattered-maps/route-guide.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
