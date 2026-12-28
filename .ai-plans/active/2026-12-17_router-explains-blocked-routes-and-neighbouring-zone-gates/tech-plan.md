# Tech plan: The router says when a selection blocks a route, and learns neighbouring-zone and gate logic from the game logs

Item: item.md · Scope: scope.md · Planned against: release/dev @ c31f2df6 · Date: 2026-12-17
Standards: docs/standards/typescript.md, docs/standards/csharp.md (both sufficient for the categories this plan needs; nothing created)  ·  Data classification: personal (the logs the one-time job reads; nothing Personal is written, served or committed)
Edge-case catalog: world-map-identity.md (MAPID), log-extraction-pipelines.md (LOGPIPE), game-data-privacy.md (PRIVNAME), api-response-caching.md (APICACHE), react-component-tests.md (RTEST), persisted-settings-and-defaults.md (SETTINGS), local-only-features.md (LOCAL), served-fallback-data.md (FALLBACK)  ·  Classifiers added (user-approved): MAPID-10, MAPID-11 (both written to world-map-identity.md on 2026-12-17)

Line numbers are as of c31f2df6 in `C:/Projects/ShatteredArchive` (client paths) and `C:/Projects/DSL/Server` (site paths), each with an anchor.

## Goal

When a route fails, the route panel says which route options (one or several) block it and what allowing them would use, with a one-tap Allow; and it lists areas within two zones of the destination from which a way exists under the player's own options, with the confirmed gate evidence for the destination where the logs have some. The facts shipped to production are a compact aggregate file built once, and rebuilt on demand, by a C# ad-hoc job over the owner's game logs.

## Out of scope

- Planning or walking a two-leg route (owner chose "suggestion only"); the route walker, shortcuts and the cost model do not change.
- The phone (`shatteredarchive-mobile`): it has no route options yet; web first. `docs/standards/edge-cases/web-to-app-port.md` applies when it is ported.
- The Quest tool and new quest types (separate item).
- Changing `shortcuts.ts` (`GATE_LEVELS_ABOVE`, continent rule): the new gate rules are shown as hints, not used to drop or add shortcuts.
- An agent reading the owner's 4.7 GB log corpus: the real run is the owner's (Phase 5 / 7).
- Release of the DSL site and production deploy: the owner's.

## Workflows (before and after)

### W1 — A route fails under the player's options      changed by: Phases 1, 2
Before  (`routeService.ts:353-363` site-assisted, `:387-397` client search; `MapRoutePanel.tsx:151-154`)
```mermaid
flowchart TD
  A["No route under the options (routeService.ts:339 or :373)"] --> B["Lift each option that is on, one at a time, in LIFT_ORDER"]
  B --> C{"Does a single lift give a way?"}
  C -->|"yes"| D["blockedBy = that option"]
  C -->|"no"| E["blockedBy = null"]
  D --> F["Panel: No way was found while avoiding X. Allow it in the route options to get one."]
  E --> G["Panel: No way was found on the map from here."]
```
After
```mermaid
flowchart TD
  A["No route under the options"] --> B["Lift each option that is on, one at a time"]
  B --> C{"A single lift gives a way?"}
  C -->|"yes"| D["blockedBy = that option, via = areas the way crosses (NEW)"]
  C -->|"no"| H{"NEW: two or more options on?"}
  H -->|"yes"| I["NEW: lift all, then put each back, keep it back if a way remains"]
  I --> J{"NEW: a way with all lifted?"}
  J -->|"yes"| K["NEW: blockedByMany = the smallest set, via = areas crossed"]
  J -->|"no"| L["NEW: nothingHelps = true"]
  H -->|"no"| L
  D --> M["CHANGED panel: names the option, the areas it would use, and an Allow button"]
  K --> M
  L --> N["CHANGED panel: says no route option opens a way (NEW wording)"]
  M --> O["NEW: Allow sets the settings and the route is searched again"]
```

### W2 — Suggesting a start when no route exists      changed by: Phases 3, 4, 6
Before  (the panel ends at "No way was found")
```mermaid
flowchart TD
  A["no-route state published (routeService.ts:362 and :397)"] --> B["Panel text only"]
```
After
```mermaid
flowchart TD
  A["no-route state published"] --> B{"NEW: the site answers /approaches?"}
  B -->|"404 or error"| C["Panel text only, as today"]
  B -->|"found"| D["NEW: areas within two zones of the destination with a way under the options, nearest first"]
  D --> E["NEW: client drops the player's own area, adds gate evidence for the destination (Phase 6)"]
  E --> F["NEW: panel lists Reachable from AREA (CONTINENT), N zone(s) away, starting in SECTOR"]
```

### W3 — Where the gate and neighbour facts come from      changed by: Phases 5, 6
Before  (gateposts only come from the game source through `AgentWorld.cs:72`; casts are learned per browser by `gateDetect.ts`)
```mermaid
flowchart TD
  A["Game source: area gateposts"] --> B["GET /api/agent/areas"]
  C["Player casts a gate"] --> D["gateRecords.ts: this browser only"]
```
After
```mermaid
flowchart TD
  A["Docker game-server jsonl logs (owner's machine only)"] --> B["NEW: DockerGateFactsProcessor reads settled logs (IncrementalScan)"]
  B --> C["NEW: GateFactsMiner counts casts, arrivals and cast sector per gatepost area"]
  C --> D["NEW: Server/Data/gate-facts.json, aggregate only, committed"]
  D --> E["NEW: GateFactsStore loads it"]
  E --> F["CHANGED: AgentWorld.Areas adds gateRules per area"]
  F --> G["GET /api/agent/areas"]
  G --> H["CHANGED: client areaMeta.gateRulesOf feeds the suggestion text"]
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): modules camelCase under `features/worldmap/route/`; storage and API reads fail safe (`api.ts` validators return `{kind: 'invalid'}`, never throw); every `fetch` takes an `AbortSignal` (Async and state); tests co-located, asserting concrete behaviour on every added branch and error path; no new `any`; `console.warn` carries no data. Enforced by `eslint.config.mjs`, prettier, review.
- **C#** (`docs/standards/csharp.md`): thin controller, logic in a static class under `Server.Dsl/` (`Processors/` for the miner as `ObservedRoomBuilder` does, `AgentApi/` for the endpoint); bad request is `BadRequest(new { error })`, query endpoints call `VaryByQueryKeys`; nullable `int?` left out when unknown (Types and nullability); tests are xunit `<Feature>Tests.cs`, `async Task`, hand-written fakes, no mocking library; no game text or names in logs or committed fixtures.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/game-client/src/features/worldmap/route/routeService.ts` | 79-85 | `phase: 'no-route'` | `RouteState` no-route gains `blockedByMany: AvoidOption[]`, `nothingHelps: boolean`, `via: string[]` (area names the lifted way crosses), later `approaches` | 1, 2, 4 |
| same | 124 | `const LIFT_ORDER` | kept; the order is also the order options are put back in | 1 |
| same | 330-363 | `const ask = async (lift` / `blockedBy` (site-assisted) | `ask` takes a set of lifts; after the single lifts fail, try the combination and minimise; record `via` from the answer's areas | 1, 2 |
| same | 321, 371, 387-397 | `searchIn(graph, lift, gates)` / `run = (lift` (client search) | same, for the client search | 1, 2 |
| same | 499-516, 556-580 | `function isOn` / `function optionsFor` | `optionsFor` takes `lift: ReadonlySet<AvoidOption>`; `isOn` unchanged | 1 |
| same | 355-362, 388-397 | the two `publish({ phase: 'no-route'` calls | call the approaches ask (Phase 4) before publishing, tolerate failure | 4 |
| `apps/game-client/src/features/worldmap/route/routeSettings.ts` | near 113 (`RouteSettingsStore`) | `export interface RouteSettingsStore` | new pure `allowPatch(options: readonly AvoidOption[]): Partial<RouteSettings>` mapping each option to the setting that lifts it (`kingdoms` to `avoidKingdoms: []`, `dangerous` to `avoidDangerous: false`, `locked` to `allowLocked: true`, the rest to their `avoid*: false`) | 2 |
| `apps/game-client/src/components/MapRoutePanel.tsx` | 21-28, 43, 126-160 | `MapRoutePanelProps` / `OPTION_WORDS` / no-route case | new prop `onAllow?: (options) => void`; wording for one option, several options, nothing helps; the areas the way would use; the Allow button; the approaches list | 2, 4, 6 |
| `apps/game-client/src/components/RouteWindow.tsx` | 198-205 | `<MapRoutePanel` | pass `onAllow` built from `guide.setSettings(allowPatch(...))` | 2 |
| `apps/game-client/src/features/worldmap/api.ts` | 139-172, 503-520 | `RouteAreasQuery` / `getRouteAreas` | new `ApproachesQuery`, `Approach`, optional `getApproaches?` on `WorldMapApi`, validator, never cached | 4 |
| same | 85-100, 352-373 | `AgentGatepost` / `AgentArea` / `asGatepost` | `AgentArea` gains optional `gateRules`; validator `asGateRules` | 6 |
| `apps/game-client/src/features/worldmap/route/areaMeta.ts` | 13-26, 42-79 | `AreaMeta` / `joinAreaMeta` | `gateRulesOf(mapAreaId)`; join by the same map-area id | 6 |
| `apps/game-client/src/features/worldmap/.ai-context`, `apps/game-client/src/components/.annotated`, `apps/game-client/src/features/worldmap/route/` index | n/a | indexes | entries for new files and changed contracts | 7 |
| `C:/Projects/DSL/Server/Server.Dsl/AgentApi/WorldMapApi.cs` | 333-427, 574-589 | `RouteAreas` / `NeighboursCore` | new `Approaches(toArea, sectors, kinds, avoid, locked)` and its core, beside `RouteAreasCore`, reusing `Rooms(loaded)`, `index.Ways`, `index.Neighbours`, `Barred` rules (extracted into a shared local helper only if it can be done without changing `RouteAreasCore` behaviour; otherwise duplicated with a test pinning both) | 3 |
| `C:/Projects/DSL/Server/Server.Web.Public/Controllers/WorldMapControllerBase.cs` | 68-76 | `[HttpGet("route-areas")]` | `[HttpGet("approaches")]` with `VaryByQueryKeys = *` | 3 |
| `C:/Projects/DSL/Server/Server.Web.Public/Controllers/WorldRouteController.cs` and `Server.Dsl/AgentApi/WorldRouteService.cs` | 37-52, 38-45 | `[HttpGet("{world}/route-areas")]` / `RouteAreas(string? world` | same route and method keyed by world | 3 |
| `C:/Projects/DSL/Server/Server.Dsl.Tests/WorldMapApproachesTests.cs` | new | pattern of `WorldMapRouteAreasTests.cs` | tests (Phase 3) | 3 |
| `C:/Projects/DSL/Server/Server.Dsl/Processors/GateFactsMiner.cs` | new | pattern of `ObservedRoomBuilder.cs` | the rules: which lines are a cast, what counts as an arrival, what is tallied; pure | 5 |
| `C:/Projects/DSL/Server/Server.Jobs/Adhoc/DockerGateFactsProcessor.cs` | new | pattern of `DockerRoomProcessor.cs` | reads logs through `IncrementalScan`, writes `Server/Data/gate-facts.json`; `JobVersion` | 5 |
| `C:/Projects/DSL/Server/Server.Jobs/Program.cs` | n/a | where the Docker processors are launched (not found by `DockerRoomProcessor` search, so found first in 5.1) | register the job | 5 |
| `C:/Projects/DSL/Server/Server.Dsl.Tests/GateFactsMinerTests.cs`, `Server.Jobs.Tests/` end-to-end test | new | patterns of `IncrementalProcessorTests.cs:362-430` | tests | 5 |
| `C:/Projects/DSL/Server/Server.Dsl/Cache/GateFactsStore.cs` | new | pattern of `RoomHintStore.cs:39` (env path, default next to `rooms.json`) | loads `gate-facts.json`, empty when missing | 6 |
| `C:/Projects/DSL/Server/Server.Dsl/AgentApi/AgentWorld.cs` | 70-75 | `gateposts = (a.Gateposts` | each area gains `gateRules` (null left out) from the store | 6 |
| `C:/Projects/DSL/Server/Server.Web.Public/Controllers/AgentApiController.cs` | 169-173 | `[HttpGet("areas")]` | pass the store to `AgentWorld.Areas` | 6 |
| `C:/Projects/DSL/Server/Data/gate-facts.json`, `Data/.ai-context`, `Data/.annotated` | new / entries | generated file | the aggregate output (committed) and its index entries | 5, 7 |
| `docs/shattered-maps/route-guide.md` | 42-46, 84-91, 107 | route options / gate records / flow | blocked-by wording, the approaches list, the After diagrams | 2, 4, 6, 7 |
| `docs/shattered-maps/world-map-api.md` | 17, 50, 227, 272 | endpoint table / route-areas / controller table | `/approaches`, `gateRules` | 3, 6, 7 |
| `docs/shattered-maps/user-guide.md`, `docs/shattered-maps/surfaces.md` | not read | end-user and surface docs | read in Phase 2; update what describes the no-route message | 2 |
| `docs/command-shortcuts.md`, `docs/copilot/teacher-loop.md`, `docs/copilot/training-scenarios.md`, `docs/game-client.md`, `docs/game/emergency-stop.md`, `docs/scripting/plugins.md` | n/a | flagged by `check-doc-impact.mjs` for `shortcuts.ts` | `shortcuts.ts` is not changed: each recorded `checked, still accurate: shortcuts.ts is untouched` in test-results.md | 7 |
| `C:/Projects/DSL/Server/Docs/IncrementalLogJobs.md` | n/a | list of processors | add the gate-facts processor | 7 |

Documentation impact (from `node scripts/check-doc-impact.mjs --files <the client files>`): 9 docs and 2 indexes listed; each is either an Edit-map row above or a "checked" entry in Phase 7. Developer doc: `docs/shattered-maps/route-guide.md` (exists, current as of the read), `world-map-api.md` (exists). End-user doc: `docs/shattered-maps/user-guide.md` (exists, not read yet: Phase 2 reads it and updates or records "no mention"). No new feature doc is needed: the work extends the route guide.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | MAPID-10 | Two options together block, neither alone opens a way | `blockedByMany` names the smallest set; `blockedBy` stays null | Phase 1 test: two necessary options (site and client paths) |
| E2 | MAPID-10 | Every option lifted and still no way | `nothingHelps` true; panel says no option opens a way | Phase 1 test, Phase 2 panel test |
| E3 | MAPID-10 | One option suffices | Unchanged: `blockedBy` is that option, `blockedByMany` empty | Phase 1 test (existing cases at `routeService.test.ts:426-478` keep passing) |
| E4 | MAPID-06 | Reverse search for approaches meets an unknown-target or conflict link | Never traversed (it uses `index.Ways`, which leaves them out, `WorldMapApi.cs:295`) | Phase 3 test with a conflict link on the only way |
| E5 | MAPID-07 | A suggested start is treated as a route edge | It is a suggestion only: no edge, no cost, no walker change | Phase 4 test: the route state has no steps from a suggestion; no `shortcuts` change |
| E6 | APICACHE-01 | `/approaches` answer depends on the query | `VaryByQueryKeys = *`; ETag digest of the query | Phase 3 API check: two different query strings return different bodies |
| E7 | MAPID-11 | A rule from one sighting, many sightings, or no field | One sighting is worded "has worked"; plain wording only past a stated number of confirmations; a missing field makes no claim and leaves the list unchanged | Phase 6 tests (three wordings) |
| E8 | PRIVNAME-01 | Free text in the logs carries character names | The miner keeps no free text: only the cast words matched to a gatepost, the arrival area and the sector are read, and only counts are written | Phase 5 test: invented log with names in tells, room lines and input; output scanned for them (0) |
| E9 | LOGPIPE-01 | A stage drops the line type the miner needs | Stages: (1) the jsonl file, (2) `game:client:input` and `game:remote-server:gmcp` lines, (3) the miner's cast and arrival pairing, (4) the tallies, (5) the JSON file. A run from a source jsonl file to `gate-facts.json` is tested | Phase 5 end-to-end test in `Server.Jobs.Tests` |
| E10 | LOGPIPE-01 | A stage keeps old output when the filter changes | `JobVersion` bumped when the rules change; a test that a changed version rescans | Phase 5 test (pattern `IncrementalProcessorTests.cs:407-417`) |
| E11 | PRIVNAME-01 | The shipped file carries a name or a timestamp | The file holds area ids, counts, sector names and a month only | Phase 5 test: schema asserts exactly those fields; scan of the committed file |
| E12 | LOCAL-02 | The new site code ships to production | Intended: `/approaches`, `gateRules` and the data file are production features; no `CopilotLocal`-style guard. The job itself never runs on the site | Phase 6: the Release build test asserts the controller route exists (no local-only guard to inspect) |
| E13 | FALLBACK-01 | The site predates `/approaches` or `gateRules` | 404 or a missing field is "no suggestion" and no claim; routing and the no-route text are as today | Phase 4 and 6 tests (404 and missing field) |
| E14 | SETTINGS-04 | The Allow button writes settings | It writes only the keys that lift the named options through `store.set(patch)`; other keys and the saved values of unrelated options are untouched | Phase 2 test on `allowPatch` and a store round trip |
| E15 | RTEST-02 | A panel test cannot reach the `onAllow` spy | The test builds the spy in the test body and passes it as a prop (no `jest.mock` factory); unwiring the handler fails the test | Phase 2 test |
| E16 | RTEST-01 | An asserted state hides behind a CSS-module class | Assertions use rendered text, role and `data-testid`, not class names | Phases 2, 4, 6 panel tests |
| E17 | - | The destination is a room list too large for one query (more than `MAX_ROUTE_TARGETS`) or an area | `/approaches` is asked by `toArea` (the destination's area id); a destination with no area id gets no suggestions and no error | Phase 4 test |
| E18 | - | The player's own area is among the approaches | Dropped client-side (a route from there is the one that failed) | Phase 4 test |
| E19 | - | More areas qualify than a panel can show | Capped (a stated number, 5) on the site and the panel; the panel says when some are not shown | Phase 3 and 4 tests |
| E20 | - | A cast pairs with an arrival that was an ordinary step, not a gate | An arrival counts only when the arrival room's title is in exactly one area, that area is the gatepost's area, and the room is not an exit of the room cast from; else it is ambiguous and tallied as neither | Phase 5 tests (ordinary move, ambiguous title) |
| E21 | - | Two casts overlap or the next command arrives before the window ends | One pending cast at a time (a new cast replaces it, as `gateDetect.ts` does at `:93-111`); a test for the replacement | Phase 5 test |
| E22 | - | `gate-facts.json` missing, empty or damaged on the site | `GateFactsStore` returns no rules; `/api/agent/areas` answers as today | Phase 6 test |

Classifiers not applicable: MAPID-01 (no observed rooms become map facts), MAPID-02 (no location is inferred), MAPID-03 (no locator rule changes), MAPID-04 (no view writes visits), MAPID-05 (the approaches list is capped on the site and says so; no client filter over pages), MAPID-08 (nothing is learned from the player's own walking), MAPID-09 (no locator work); SETTINGS-01/02/03/05/06/07/08/09 (no settings object persisted, merged or migrated; only E14 applies); LOCAL-01/03/04/05 (no build flag, workspace project or local-only guard, no developer address in the plan); FALLBACK (no bundled snapshot of upstream data: handled as E13); PRIVNAME-02 (no project or folder moves in); APICACHE-02 (no browser-cached fragments); RTEST covered above.

## Verification toolbox

- Client: `pnpm --filter game-client test` (runs `jest --runInBand` over `apps/game-client`; the whole suite, so keep output small: `... 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`), narrowed by passing a path pattern after `--`; `pnpm typecheck` (root, `tsc -p apps/game-client/tsconfig.json --noEmit`); `pnpm lint` (root, `eslint . --max-warnings=300`); `pnpm --filter game-client run format` writes files, so review with `git diff`. Build: `pnpm --filter game-client build` (vite). Coverage: `pnpm test:coverage` is the root script; for the touched files run it with the path pattern. Also verify in the user's PowerShell, where they run pnpm.
- Site: `dotnet build -c Release C:/Projects/DSL/Server/Server.sln` with no new warnings in touched files; `dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests`; `dotnet test C:/Projects/DSL/Server/Server.Jobs.Tests`. Coverage: `dotnet test --collect:"XPlat Code Coverage"` on the two projects.
- API: `GET /api/world-map/approaches?toArea=<area>&sectors=<list>&kinds=<list>&avoid=<list>&locked=<bool>` and `GET /api/agent/areas?limit=500` against the owner's running local site (the user's stack; never start or stop it).
- UI: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against the stack the user runs; `saveShowcase` for final shots.
- Docs: `node scripts/check-doc-impact.mjs <item folder>` must report 0 unresolved.

## Phases

### [x] Phase 1 — Name a combination of options that blocks the route
Goal:        the search names the smallest set of route options that together block a route, or says that no option helps
Depends on:  nothing
Workflow:    W1

Work
- [x] 1.1 `routeService.ts:79-85` (`phase: 'no-route'`): add `blockedByMany: AvoidOption[]` and `nothingHelps: boolean` to the state; `blockedBy` keeps its meaning (one option that alone helps)
- [x] 1.2 `routeService.ts:556-580` (`optionsFor`): `lift` becomes `ReadonlySet<AvoidOption>`; every caller (`:321`, `:332`, `:371`) passes a set; the existing single-lift behaviour is a one-element set
- [x] 1.3 `routeService.ts:353-363` and `:387-397`: after the single lifts fail and two or more options are on, lift all; if a way exists, put each option back in `LIFT_ORDER` order and keep it back when a way remains; publish `blockedByMany`; if none, `nothingHelps: true`. A stale search (`live`) is dropped as the existing code does (`:632` test)
- [x] 1.4 (amended: see A1) Tests (`routeService.test.ts`, edge cases E1, E2, E3): two options each necessary on the client path and on the site-assisted path; all options lifted with no way; one sufficient option unchanged; the stale-search drop with the longer sequence; each asserts the exact published state
- [x] 1.5 Docs and indexes: `.ai-context` of `features/worldmap/route` if one exists (else `features/worldmap/.ai-context`) records the contract; no user-visible text yet (Phase 2): "no user-visible effect in this phase: the state field is not shown until Phase 2"

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-17): build · typecheck · lint · all game-client tests (a failing test is fixed now, even if this phase did not write it) · coverage of new code · the doc-impact check reports 0 unresolved for this phase's files · the After diagram of W1 matches the state as built

State on exit: the state carries the new fields; the panel still shows today's text (a `blockedByMany` or `nothingHelps` falls through to the generic line until Phase 2).

### [x] Phase 2 — Say what blocks the route, what allowing it uses, and offer Allow
Goal:        the panel names every blocking option, the areas the way would cross, and an Allow button that lifts them
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `routeService.ts` (the same publish sites as Phase 1): add `via: string[]`, the names of the areas the lifted way crosses, from the lifted route's `areaIds`/`areaNames` (client path, `summarize` at `:240`) or from the site's `areas` answer mapped through `index.areas` (site path)
- [x] 2.2 `routeSettings.ts` (near `:113`): add `allowPatch(options)` and export it
- [x] 2.3 `MapRoutePanel.tsx:21-28, 43, 151-154`: `onAllow` prop; one option: "No way was found while avoiding X. Allowing it gives a way through A, B and N more."; several: "No way was found while avoiding X and Y together..."; nothing helps: "No route option opens a way from here."; an Allow button shown only when an option or set is named
- [x] 2.4 `RouteWindow.tsx:198-205`: pass `onAllow` that calls `guide.setSettings(allowPatch(options))`
- [x] 2.5 Tests: `routeSettings.test.ts` (each option's patch, the store round trip leaves other keys, E14); `MapRoutePanel.test.tsx` (the three wordings, the Allow button calls a spy built in the test, absent when nothing is named, E2, E15, E16); `RouteWindow.test.tsx` (pressing Allow changes the settings and the route is searched again)
- [x] 2.6 UI check: Playwright script `playwright/no-route-allow.mjs` in the item folder: a destination across an ocean with "Avoid oceans" on; shot `screenshots/incremental/phase-02_no-route-allow.png`; press Allow and shoot the route `phase-02_after-allow.png`
- [x] 2.7 Docs and indexes: read `docs/shattered-maps/user-guide.md` and `surfaces.md`; update what describes the no-route message, or record "no mention" in test-results.md; `route-guide.md:42-46, 107` updated with the new states and the W1 After diagram; indexes of `components/` and `worldmap/`

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-17): build · typecheck · lint · all game-client tests · coverage of new code · API and UI checks done · doc-impact 0 unresolved · the After diagram of W1 matches the behaviour as built

State on exit: the owner's first request is delivered on the web (blocked-by in single and combined cases, with Allow). No approaches yet.

### [x] Phase 3 — The site answers where a way exists from, near the destination
Goal:        `GET /api/world-map/approaches` returns up to 5 areas within two zones of the destination from which a way exists under the options, nearest first
Depends on:  nothing (independent of Phases 1 and 2)
Workflow:    W2

Work
- [x] 3.1 `WorldMapApi.cs` beside `RouteAreasCore` (`:341-427`): `Approaches(...)`/`ApproachesCore`: validate the query like `RouteAreasCore` (`:343-360`), search backwards from the destination area's rooms over the reverse of `index.Ways`, with the same bars (`:376-382`: sector, kind, avoided areas, the destination's area exempt), a barred room can be a start but is not crossed (the forward rule at `:401`); keep the areas whose hop count from the destination in `index.Neighbours` is 1 or 2; order by hops then cost; return `{ versionId, areaId, approaches: [{ areaId, name, continentId, continentName, hops, cost, startRoomId, startSector }] }` capped at 5
- [x] 3.2 `WorldMapControllerBase.cs:68-76`: `[HttpGet("approaches")]`, `VaryByQueryKeys = *`, `Respond(Api().Approaches(...))`
- [x] 3.3 `WorldRouteController.cs:37-52` and `WorldRouteService.cs:38-45`: the same, keyed by world
- [x] 3.4 Tests (`WorldMapApproachesTests.cs`, pattern of `WorldMapRouteAreasTests.cs`; E4, E6, E19): a neighbour and a neighbour of a neighbour found; a third-hop area not returned; a conflict link and an unknown-target link on the only way (not used); an ocean-barred way found only from an ocean start (the `startSector` says so); the cap of 5; a bad query is a 400 naming what to fix; an unknown destination is a 404
- [x] 3.5 API check: against the user's running local site, `GET /api/world-map/approaches?toArea=<a continent-bound area>&sectors=<ocean sector names>`: expected 200, body shape above, `ETag` and `Cache-Control: public, max-age=300` present; a second request with a different `sectors` returns a different body (E6); `/api/world-route/dsl/approaches` answers the same
- [x] 3.6 Docs and indexes: `world-map-api.md:17` table row and `:227`, `:272` controller notes; `Server.Dsl/AgentApi` index entry if the folder has one

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-17): `dotnet build -c Release` with no new warnings in touched files · `dotnet test Server.Dsl.Tests` all green (a failing test is fixed now) · coverage of new code · API check done · doc-impact 0 unresolved · W2's After diagram matches the endpoint as built

State on exit: the endpoint exists and nothing calls it; an older client is unaffected. The site release that carries it is the owner's.

### [x] Phase 4 — The route panel lists where a way exists from
Goal:        after a no-route result the panel lists "Reachable from" areas within two zones of the destination
Depends on:  Phases 2 and 3
Workflow:    W2

Work
- [x] 4.1 `api.ts:139-172`: `ApproachesQuery`, `Approach`, optional `getApproaches?`; `:503-520`: the implementation beside `getRouteAreas` (same `prefix`, never cached, validator returns `{kind: 'invalid'}` for a malformed body, ids matched against `ID`)
- [x] 4.2 `routeService.ts:355-362, 388-397`: before each no-route publish, ask `getApproaches` for the destination's area (`toArea`, E17) with the options in force (not lifted); a 404, an error or an abort leaves `approaches` empty (E13); drop the player's own area (E18); publish `approaches` in the state
- [x] 4.3 `MapRoutePanel.tsx` no-route case: a list "A way exists from: AREA (CONTINENT), N zone(s) away, starting in SECTOR" with at most 5 and "more not shown" when the site capped it (E19); wording says it is a suggestion
- [x] 4.4 Tests (E5, E13, E17, E18, E19): a site that 404s (no list, no error line); a malformed answer; the player's own area removed; a destination given as rooms only (no area id) asks nothing; the route state has no steps or shortcuts from a suggestion; the list text and the "more not shown" line; the request carries the options in force (asserted on the query)
- [x] 4.5 UI check: Playwright `playwright/approaches.mjs`: a destination across the ocean from the player with "Avoid oceans" on; shot `phase-04_approaches.png` (test character, the stack the user already runs)
- [x] 4.6 Docs and indexes: `route-guide.md` (the approaches list, W2 After), `world-map-api.md` (client contract); indexes

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-17): build · typecheck · lint · all game-client tests · coverage of new code · API and UI checks done · doc-impact 0 unresolved · W2's After diagram matches the behaviour as built

State on exit: the owner's second request is delivered for walking neighbours. Where the site lacks `/approaches`, nothing changes. Gate evidence is not yet shown.

### [x] Phase 5 — Mine the owner's logs into an aggregate file
Goal:        a one-time, rerunnable C# ad-hoc job reads settled game-server logs and writes `Server/Data/gate-facts.json` with counts per gatepost area, and no names or text
Depends on:  nothing (independent of Phases 1 to 4)
Workflow:    W3

Work
- [x] 5.1 Find how `DockerRoomProcessor` is launched (a `DockerRoomProcessor` search finds only docs and tests, not `Program.cs`) and follow the same way for the new job; record it in test-results.md
- [x] 5.2 `Server.Dsl/Processors/GateFactsMiner.cs`: pure rules over the lines of a log in wire order: a `game:client:input` of `cast gate|portal|nexus <words>` (spell abbreviations as `gateDetect.ts:37` allows; the words matched to the one gatepost they name, as `matchGatepost` at `gateDetect.ts:50-58`), the sector of the last `room_data` before it, and what follows: within the same window as `gateDetect.ts` (30 seconds for gate; its portal window for portal and nexus, read from `gateDetect.ts:19` and below when implementing) the first `room_data` whose title is in exactly one area, that area being the gatepost's, and is not an exit of the room cast from (E20); one pending cast at a time (E21). Tallies per gatepost area id: attempts, successes, successes by cast sector, attempts by cast sector, last month seen. No text, names or timestamps are kept (E8, E11)
- [x] 5.3 `Server.Jobs/Adhoc/DockerGateFactsProcessor.cs`: the shape of `DockerRoomProcessor.cs:23-70`: env var overrides for the log folder and the output, `JobVersion` (E10), `IncrementalScan` plan and commit (state in `Server/Data/job-state/`, git-ignored), writes `gate-facts.json` with fields exactly: `areaId`, `attempts`, `successes`, `castSectors` (sector to successes), `failSectors`, `lastSeenMonth` (`yyyy-MM`), and a file-level `generated` month
- [x] 5.4 Tests: `GateFactsMinerTests.cs` (an invented log with: a worked gate cast from land, a worked cast from an ocean sector, a cast that moved nothing, an ordinary move after a cast, an ambiguous arrival title, two overlapping casts, names in tells and room lines: E8, E20, E21) and `Server.Jobs.Tests` end to end from a source jsonl file to the output JSON (E9), a changed `JobVersion` rescan (E10), and a schema test that the output has exactly the fields above and none of the invented names (E11)
- [x] 5.5 Docs and indexes: `Server/Docs/IncrementalLogJobs.md` (the new processor, in the list and the table of outputs), `Server/Data/.ai-context` and `.annotated` (the new file), a short section in `docs/shattered-maps/route-guide.md` or the DSL `Server/Docs` for how to run and rerun the job (the owner's runbook)
- [x] 5.6 The real run over the owner's logs: the owner runs the job (or gives an explicit go for an agent to run it); the output is reviewed for names and plausibility before it is committed. Run 2026-12-17 on the owner's go: 12 areas, 251 casts counted; see test-results.md "Step 5.6 / box 7.5"

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-17): `dotnet build -c Release` no new warnings · `dotnet test Server.Dsl.Tests` and `Server.Jobs.Tests` green · coverage of the miner · doc-impact 0 unresolved · W3's After diagram matches the pipeline as built (the real-run step 5.6 may remain deferred, and then the file shipped by Phase 6 is the empty skeleton)

State on exit: the job and its tests exist; `gate-facts.json` is either the owner's reviewed output or an empty skeleton; nothing serves it yet.

### [x] Phase 6 — Serve the gate rules and show them as hints
Goal:        `/api/agent/areas` carries `gateRules` per area and the panel words them by how much evidence there is
Depends on:  Phases 4 and 5
Workflow:    W3

Work
- [x] 6.1 `Server.Dsl/Cache/GateFactsStore.cs`: loads `gate-facts.json` from an env var path defaulting next to `rooms.json` (as `RoomHintStore.cs:39`); missing, empty or damaged gives no rules (E22)
- [x] 6.2 `AgentWorld.cs:70-75` and `AgentApiController.cs:169-173`: each area gains `gateRules: { attempts, successes, castSectors, lastSeenMonth }`, left out when the area has none (the `int?` convention of `csharp.md`)
- [x] 6.3 `api.ts:85-100, 352-373`: `AgentArea.gateRules?`, validator; `areaMeta.ts:13-26, 42-79`: `gateRulesOf(mapAreaId)`
- [x] 6.4 `MapRoutePanel.tsx` / the approaches list: for the destination area (and an approach area) with rules: one success is worded "A gate has worked here once, cast from the ocean", several "A gate works here from the ocean (N casts)", no rules says nothing (E7, E13); the number that makes the wording plain is a named constant
- [x] 6.5 Tests: `AgentWorld` tests (rules present, absent, damaged file: E22); client validator and `joinAreaMeta` tests; panel wording tests for one sighting, many, and missing (E7); an old site (no field) leaves the list unchanged (E13)
- [x] 6.6 API check: `GET /api/agent/areas?limit=500` against the owner's local site: expected 200, existing fields unchanged, `gateRules` present on the areas the file names; a build WITHOUT the file answers as today
- [x] 6.7 UI check: Playwright `playwright/gate-hint.mjs`, shot `phase-06_gate-hint.png`
- [x] 6.8 Docs and indexes: `world-map-api.md` (the `gateRules` field), `route-guide.md:84-91` (gate evidence; W3 After diagram moved in), indexes

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-17): build, typecheck, lint, all game-client tests · `dotnet build -c Release` and both .NET test projects green · coverage of new code · API and UI checks done · doc-impact 0 unresolved · W2 and W3 After diagrams match the behaviour as built

State on exit: the owner's third request is delivered: facts are served from the shipped file and shown as hints. The release of the site is the owner's.

### [x] Phase 7 — Final checks, documentation and showcase
Goal:        everything touched passes its full checks, every doc and index is current, and the final screenshots exist
Depends on:  Phases 1 to 6
Workflow:    W1, W2, W3

Work
- [x] 7.1 Full checks of every touched package with coverage: `pnpm typecheck`, `pnpm lint`, `pnpm --filter game-client test`, `pnpm test:coverage` for the touched files, `dotnet build -c Release`, `dotnet test` for `Server.Dsl.Tests` and `Server.Jobs.Tests` with coverage; results in test-results.md
- [x] 7.2 `node scripts/check-doc-impact.mjs <item folder>`: each of the 9 flagged docs and 2 indexes is updated or recorded `checked, still accurate: <reason>` (the `shortcuts.ts` ones: "`shortcuts.ts` is untouched")
- [x] 7.3 The After diagrams of W1, W2 and W3 are in `docs/shattered-maps/route-guide.md`
- [x] 7.4 Final showcase screenshots with `saveShowcase`: `showcase_01_blocked-by-allow.png`, `showcase_02_approaches.png`, `showcase_03_gate-hint.png`, copied to `screenshots/showcase/`
- [x] 7.5 The owner's real log run (step 5.6) and the site release, recorded as done or deferred with who it waits on The job was run 2026-12-17 on the owner's go (12 areas); committing the file and the site release stay the owner's

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-17): all checks above green · doc-impact 0 unresolved · After diagrams in the developer doc · showcase shots tracked

State on exit: the feature is complete on the web; the phone and the Quest tool are separate items.

## Risks and rollback

- **The arrival rule is weaker than a gmcp room id.** Room titles repeat, so the miner counts only unambiguous titles (E20); some real casts will be uncounted, which lowers confidence, never raises it. Rollback: ship the empty skeleton.
- **Cast words and windows are ported by reading `gateDetect.ts`, not shared.** A later change there leaves the miner stale; Phase 5 records it in the runbook and the miner's tests quote the same cases.
- **`/approaches` duplicates the bar rules of `RouteAreasCore`.** Phase 3 pins both with tests; a shared helper is used only if `RouteAreasCore` behaviour is provably unchanged by its existing tests.
- **Extra searches on a no-route.** Combination lifting and the approaches ask add requests to a path that already runs up to seven; each is bounded (all-lifted, then at most one put-back per option) and each aborts with the search. Measured in Phase 1 and 4 tests by counting calls.
- **A new field breaks a consumer of `blockedBy`.** `blockedBy` keeps its meaning; the five consumer files are re-run in Phase 1.
- **The data file reaches production only through a DSL release.** The client tolerates its absence (E13).
- **Rollback:** each phase is separable. Client phases revert by file; the site endpoint and field are additive; deleting `gate-facts.json` returns the site to today's answers.

## Plan amendments

- **A1 (2026-12-17, Phase 1, minor).** Original: Phase 1 changes `routeService.ts` and `routeService.test.ts`, and "existing cases at `routeService.test.ts:426-478` keep passing" (E3). Built: the new required fields on the `no-route` state also made three fixtures in test files outside the Edit map fail the type-check (`components/MapRoutePanel.test.tsx` two states, `features/worldmap/route/routeWalker.test.ts` one state); each gained `blockedByMany: []` and `nothingHelps`. One existing assertion changed by design: the site-assisted test "names no option when none would" now sees a fourth question (both options lifted together), so its list of asked queries gained `[0, true]`, and it asserts `nothingHelps: true`. Also touched: `apps/game-client/src/features/worldmap/.ai-context` (index entry). Wider impact: callers of `optionsFor`/`ask`/`searchIn` are all inside `routeService.ts` (found by Grep), the only other readers of `blockedBy` are `MapRoutePanel.tsx` (unchanged until Phase 2) and the tests above. Approved: not needed (minor).
- **A2 (2026-12-17, Phase 4, minor).** Original: E17 says a destination with no area id gets no suggestions, and the site answers only `{ versionId, areaId, approaches }` (Phase 3). Built: (a) a destination of rooms only is asked about when those rooms are all in ONE area (`goalAreas` has one entry), because a quest master names rooms, not areas, so the original would have given the Quest destination no suggestions at all; with rooms in several areas, or none known, nothing is asked (the E17 case, tested). (b) The site body gained `total` (how many areas qualify before the cap of 5), so the panel can say how many are not shown without guessing (E19); tested in `WorldMapApproachesTests` and deployed locally. (c) `layeredApi.ts` passes `getApproaches` through (a fourth edit site outside the Edit map; the player's own rooms neither add to nor change a suggestion), and three test fixtures (`MapRoutePanel.test.tsx`, `RouteWindow.test.tsx`, `routeWalker.test.ts`) gained the two new required state fields, as in A1. Wider impact: none on routing; the suggestion never enters a route.
- **A3 (2026-12-17, Phase 5, minor).** Original: the miner counts an arrival only when "the room is not an exit of the room cast from" (E20), the rows hold exactly `areaId`, `attempts`, `successes`, `castSectors`, `failSectors`, `lastSeenMonth`, and the job is launched like `DockerRoomProcessor` (step 5.1). Built: (a) the log holds a room's exit DIRECTIONS, not where they lead, so an ordinary step is told the way `gateDetect.ts` tells it: a plain direction word typed between the cast and the arrival drops the cast (`GateFactsMiner.IsMove`), and the room cast from seen again is a look, not an arrival; no map join of exits is needed. Tested (E20). (b) Each row also carries `continent`, because a Directions area id is unique only together with its continent (`AreaWorldMapLinks`); `/api/agent/areas` (Phase 6) matches on both. (c) 5.1: `DockerRoomProcessor` is called from `Server.Jobs/Program.cs` in the full run; the gate-facts job is instead an on-demand branch `--gate-facts` (the first run reads every log; the owner asked for an ad-hoc run), recorded in `Server/Docs/GateFacts.md`. (d) New public helpers outside the Edit map: `WorldMapApi.UniqueAreaByTitle` (the title to one area join the miner needs) and `DockerGateFactsProcessor.PublicAreas/RealLookups` (the gateposts from the area classes with no cache or database). (e) A replaced cast and a portal never entered count as nothing, an entered portal or a gate whose window passes counts as a failure. `Server/Data/gate-facts.json` ships now as the empty skeleton. Wider impact: none on the site until Phase 6 serves the file.

- **A4 (2026-12-17, Phase 6, minor).** Original: the Edit map has the panel text in `MapRoutePanel.tsx` and the rules in `areaMeta.ts`. Built: the wording lives in a new pure module `route/gateHints.ts` (with `GATE_PLAIN_AT = 3`) so it is tested without rendering; the no-route state gained a required `gateRules` map (map area id to the site's rules, for the destination's areas and the listed approaches) built in `routeService.ts`, which put one fixture line into `RouteWindow.test.tsx` and `routeWalker.test.ts` (as A1, A2); `failSectors` stays in the file for the owner's review and is not served; the as-built diagram of W3 went into `route-guide.md` as its own section (that file's W-numbers are older ones); DSL `Server/Server.Dsl/Cache/.annotated` gained a GateFactsStore entry. Wider impact: none on callers (the field is required only on the no-route state, and every construction site was a service line or a test fixture).

## Progress log

- 2026-12-17: plan written against release/dev @ c31f2df6.
- 2026-12-17: implementation started; item moved to active/. Baseline run next.
- 2026-12-17: Phase 1 done: `diagnose` in routeService.ts (single lifts, then all lifted and trimmed), 4 tests added, 6527/6527 green, routeService.ts coverage 100% lines. Deviation: A1 (three test fixtures outside the Edit map, one existing assertion extended).
- 2026-12-17: Phase 2 done: `via` and the new panel wording, `allowPatch`, Allow in RouteWindow; 6534/6534 green; the UI script passed 7 of 7 and both shots were looked at. No deviation from the plan.
- 2026-12-17: Phase 3 done: `Approaches` in WorldMapApi.cs (reverse search from the destination area, one variant per avoided sector or kind, two area hops, cap 5), the `approaches` routes on the shared controller base and the world-keyed controller and service; Server.Dsl.Tests 1744 green (13 new in WorldMapApproachesTests, 4 new in WorldRouteServiceTests); deployed locally with deploy-local.ps1 and called for real (200, ETag per query, 400/404 errors, the world-keyed route answers the same). Known limit (documented): a start inside an avoided AREA counts only when the way leaves it at once.
- 2026-12-17: Phase 4 done: `getApproaches` in api.ts (+ layeredApi passthrough), `approaches`/`moreApproaches` in the no-route state (both publish sites), the suggestion list in MapRoutePanel; 6556/6556 green, new code fully covered; UI script 10/10 and the shot looked at. Deviation: A2 (rooms-only destination in one area is asked about; site body gained `total`; layeredApi and three fixtures).
- 2026-12-17: Phase 5 done except 5.6 (the owner's real run, deferred): `GateFactsMiner` (40 tests), `DockerGateFactsProcessor` and the `--gate-facts` branch (9 tests end to end), `WorldMapApi.UniqueAreaByTitle` (2 tests), docs `Server/Docs/GateFacts.md` and `IncrementalLogJobs.md`, indexes, the empty `gate-facts.json`. Server.Dsl.Tests 1787 and Server.Jobs.Tests 152 green; `verify-prod-output.mjs` OK. Deviation: A3. The heading box stays open until 5.6 is done; Phase 7 box 7.5 carries the owner's real run.
- 2026-12-17: Phase 6 done: `GateFactsStore` + `gateRules` on `/api/agent/areas` (store tests, live API check with a real file, a damaged file and the skeleton), `gateRules` validator, `gateRulesOf`, state field, `gateHints.ts` and the panel hint; game-client 6566/6566, Server.Dsl.Tests 1803/1803, UI script 13/13 and the shot looked at. Deviation: A4 (wording in its own module, fixtures, one index).
- 2026-12-17: Phase 7 done except 7.5 (the owner's real log run and the site release, deferred): full checks green (game-client 6566, Server.Dsl.Tests 1803, Server.Jobs.Tests 152), doc impact 0 unresolved, the diagrams are in route-guide.md, showcase_01 to 03 taken and looked at (the first take of 01 clipped the list, the window was made taller and it was re-taken). Showcase names differ from the plan: see test-results.md.
- 2026-12-17: the real gate-facts run was made on the owner's go (step 5.6 and box 7.5 ticked): 12 areas, 251 casts counted; a thin dataset dominated by one area, none for the three areas the owner named. Phases 5 and 7 headings ticked. The plan sign-off waits for the owner.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/{service}/...) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
