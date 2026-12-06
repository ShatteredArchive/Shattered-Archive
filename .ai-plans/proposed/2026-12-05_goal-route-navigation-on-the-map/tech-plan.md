# Tech plan: Set a destination on the map and be guided there by the fastest route

Item: item.md · Scope: scope.md · Planned against: release/dev @ 36a603ea · Date: 2026-12-05
Standards: docs/standards/typescript.md, docs/standards/scss.md (no C#: the C# site is read through endpoints it already serves)  ·  Data classification: personal
Edge-case catalog: world-map-identity, automation-run-loops, persisted-settings-and-defaults, shared-event-bus, command-templates, api-response-caching, ansi-color-handling, game-data-privacy, pointer-interaction, theming-dark-mode, overlay-layout, react-component-tests, connection-lifecycle, cloud-synced-user-content (not applicable), local-only-features (not applicable)  ·  Classifiers added (user-approved 2026-12-05): MAPID-06, MAPID-07 (world-map-identity.md), RUNLOOP-14 (automation-run-loops.md)

## Goal

A player sets a room or an area (from the map window, the room search, a Royal Taskmaster quest line or a mapped tale step) as a destination and sees the fastest route from the room they are in: the path on the map, the next step and the steps left. The route avoids what the player chose (ocean and water, chosen kingdoms, dangerous areas, tangled mazes) and may start with a gate, portal or nexus shortcut to a gatepost the character has used before. The player can ask the client to walk it, one step at a time, under the emergency stop. Nothing walks by itself: quest and tale auto-enable only set the destination.

Decisions already made (scope.md, owner 2026-12-05) that bind this plan: guide first, walk as an option; game client only; mapped tales are a list the owner maintains; gatepost data comes from the C# service and a gatepost is offered as a shortcut once the character has a recorded success with `cast gate`, `cast portal` or `cast nexus` to it.

## Out of scope

The phone app and the website map (the renderer is not changed, so they are untouched); mapping unmapped areas; any C# change (the site's existing endpoints are used as they are); cloud backup of routes, options or gate records; walking that starts by itself; changes to the quest bot's own hall routes and area walks; the Simulacrum world (the route follows the active world's map, but only the DSL world is verified); commits and deploys.

## Workflows (before and after)

### W1 — Getting somewhere using the map        changed by: Phases 3, 4
Before  (the map shows where the player is, `WorldMapWindow.tsx:228` `here`, and a room search ringed on the picture, `:305` `shownMarks`; nothing computes a path)
```mermaid
flowchart TD
  A["Player opens the map window"] --> B["Locator places the player (position service)"]
  B --> C["Picture shows a red dot"]
  A --> D["Player searches a room name (MapRoomSearch)"]
  D --> E["Area opens with matches ringed"]
  E --> F["Player works out the way by eye and types the moves"]
```
After
```mermaid
flowchart TD
  A["Player opens the map window"] --> B["Locator places the player"]
  B --> C["Picture shows a red dot"]
  A --> D["NEW Player picks a destination: Go here on a search match, a clicked room or an area, a quest line or a tale step"]
  D --> G["NEW routeService reads the position, the route options and the destination"]
  G --> H["NEW findRoute searches the loaded map with the avoid rules and any shortcut"]
  H --> I{"NEW Route found?"}
  I -->|"yes"| J["NEW Route drawn on the picture, next step and steps left in the panel"]
  I -->|"no"| K["NEW Panel says why and which avoid option blocks it"]
  J --> L["Player moves, the locator reports each arrival"]
  L --> M{"NEW On the route?"}
  M -->|"yes"| J
  M -->|"no"| G
  L --> N{"NEW At the destination?"}
  N -->|"yes"| O["NEW Arrived notice, destination cleared"]
```

### W2 — Walking a route        changed by: Phase 5
Before  (nothing walks from the map; the quest bot walks its own command lists, `questbot.plugin.ts:1084` `api.sendCommand(cmd)`)
```mermaid
flowchart TD
  A["Player types each move"] --> B["send-command event"]
  B --> C["Game"]
```
After
```mermaid
sequenceDiagram
  participant P as Player
  participant W as route-guide plugin
  participant G as Game
  participant L as Locator
  P->>W: Walk it for me (button)
  W->>W: check stop not held, position sure, connected, not fighting
  loop each step
    W->>G: one move command
    G->>L: room data
    L->>W: arrival with confidence
    W->>W: on route, send the next step
  end
  P->>W: Emergency stop or Stop
  W->>W: clear timers and waiting state, send nothing
```

### W3 — Quest and tale auto-enable        changed by: Phases 6, 7
Before  (the quest bot reads the Taskmaster's lines itself, `questbot.plugin.ts:1562-1565` the area and room line, and walks its fixed paths; nothing else uses the lines)
```mermaid
flowchart TD
  A["Royal Taskmaster says Look in the general vicinity of AREA for ROOM"] --> B["questbot stores questArea and questRoom"]
  B --> C["questbot walks its hall path and area paths"]
```
After
```mermaid
flowchart TD
  A["Royal Taskmaster says Look in the general vicinity of AREA for ROOM"] --> B["questbot stores questArea and questRoom, unchanged"]
  A --> C["NEW route-guide plugin parses the same line with colours stripped"]
  C --> D{"NEW Setting Guide me for quests on?"}
  D -->|"yes"| E["NEW Area matched by exact name, rooms of that title in it become the destination"]
  E --> F["NEW Guidance shown, nothing walks"]
  D -->|"no"| G["Nothing happens"]
  H["NEW Player picks a mapped tale"] --> I["NEW Step 1 becomes the destination"]
  I --> J["Arrival at a step"] --> K["NEW Next step becomes the destination"]
```

### W4 — Gate shortcuts        changed by: Phase 8
Before  (no record of a gate, portal or nexus; the Directions page lists gateposts as names, `Server.Dsl/AgentApi/AgentWorld.cs:72`)
```mermaid
flowchart TD
  A["Player casts gate at a creature by hand"] --> B["Game moves the player"]
  B --> C["Nothing remembers it"]
```
After
```mermaid
flowchart TD
  A["Any send of cast gate, portal or nexus plus words"] --> B["NEW Detector holds one pending cast"]
  B --> C["Next located arrival"]
  C --> D{"NEW Landed in an area that lists a gatepost the words match?"}
  D -->|"yes"| E["NEW Record spell, gatepost, area, landing rooms for this character"]
  D -->|"no"| F["NEW Nothing recorded"]
  E --> G["NEW routeService adds one shortcut edge from the start room"]
  G --> H{"NEW Level rule and Shortcuts setting allow it?"}
  H -->|"yes"| I["Search may use it as the first step"]
  H -->|"no"| J["Not offered"]
```

## Standards applied

TypeScript (`docs/standards/typescript.md`): new pure modules get their own camelCase file (graph code in `services/shattered-maps-core/src/route/`, client code in `features/worldmap/route/`), the core plugin is `route-guide.plugin.ts`; stored and network payloads are read as `unknown` and narrowed by hand (no new `any`); storage reads and writes fail safe with one fixed `console.warn` and no values; every `fetch` takes an `AbortSignal` and effects abort it, subscriptions return their unsubscribe, clock and random are injected; the agent and map answers are validated field by field (the site is another service); tests are co-located and assert behaviour of every added branch. SCSS (`docs/standards/scss.md`): one CSS module per component with its own palette variables, `color-scheme: dark`, colours that must follow a theme written `var(--sa-ui-<token>, <literal>)`, a fixed panel with a z-index comment.

## Edit map

Line numbers are as of 36a603ea; each has its anchor. `NEW` files have no line.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/route/graph.ts` | NEW | types | `RouteNode`, `RouteEdge`, `RouteGraph` (async `expand(roomId)`), `RouteOptions`, `RouteResult`, limits constants | 1 |
| `services/shattered-maps-core/src/route/findRoute.ts` | NEW | Dijkstra | lazy multi-start, multi-goal search with a binary heap, avoid rules, door costs, caps | 1 |
| `services/shattered-maps-core/src/route/steps.ts` | NEW | steps | path to steps: direction, game command word, door flag, floor change, shortcut | 1 |
| `services/shattered-maps-core/src/route/*.test.ts` | NEW | tests | search, avoid, doors, caps, steps | 1 |
| `services/shattered-maps-core/src/index.ts` | 42 | `export * from './locate/replay.js';` | add `export * from './route/findRoute.js'` and the other route exports | 1 |
| `services/shattered-maps-core/src/.ai-context`, `src/route/.ai-context` | NEW/edit | index | new folder and exports | 9 |
| `apps/game-client/src/features/worldmap/api.ts` | 15-24, 99-110, 264, 342-360 | `WorldMapIndex`, `WorldMapApi`, `createWorldMapApi`, the returned object | add `getAreaLinks` (`GET /area-links`), `getAreaMeta` (`GET /api/agent/areas?limit=`), and their strict readers | 2 |
| `apps/game-client/src/features/worldmap/api.test.ts` | end | tests | the two readers: valid, damaged, offline | 2 |
| `apps/game-client/src/features/worldmap/route/routeGraph.ts` | NEW | provider | `RouteGraph` over `WorldMapApi`: area pages on demand, target area by `getRoomArea`, corridor from `index.areaLinks`, load cap | 2 |
| `apps/game-client/src/features/worldmap/route/areaMeta.ts` | NEW | meta | kingdom and dangerous flags and gateposts per map area (agent areas joined to map areas by `area-links`) | 2 |
| `apps/game-client/src/features/worldmap/route/routeSettings.ts` | NEW | settings | key `shatteredarchive:worldmap:route:v1`, defaults, field-by-field validation (pattern of `settings.ts:25` `SETTINGS_KEY`) | 3 |
| `apps/game-client/src/features/worldmap/route/destination.ts` | NEW | store | destination (rooms, label, source), subscribe, session only | 3 |
| `apps/game-client/src/features/worldmap/route/routeService.ts` | NEW | service | computes and recomputes the route from `PositionService.onPlaced` and `get()` (`positionService.ts:49-58`), abortable, explains no route | 3 |
| `apps/game-client/src/features/worldmap/useWorldMap.ts` | 68-71 | `sharedPositionService` | `sharedRouteService()` beside it; `__resetWorldMapSessionForTests` (`:74`) clears it | 3 |
| `apps/game-client/src/components/MapRoutePanel.tsx` + `styles/MapRoutePanel.module.scss` | NEW | panel | destination line, next step, steps list, avoid chips, walk and clear buttons | 4, 5 |
| `apps/game-client/src/components/MapRouteSettings.tsx` + scss | NEW | settings screen | avoid options, kingdom picker, shortcuts, auto-enable toggles | 4, 6, 7, 8 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 249 | `const [panelOpen, setPanelOpen] = ... 'legend' \| 'areas' \| 'rooms'` | add `'route'` and `'routeSettings'` | 4 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 316-332, 428-475 | `const html = ...renderSvg`, the here-dot and `data-match` effects | draw the route by the same DOM pass (`data-route` on tiles, one polyline), after the SVG is set, never in the renderer | 4 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 951-972 | the `legend`, `areas`, `rooms` panels | mount the route panel and settings screen | 4 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 602 | `async function openNeighbour` | a clicked room offers Set destination | 4 |
| `apps/game-client/src/components/MapRoomSearch.tsx` | 20-32, 120 | `PickedMatches`, `onPick` | a Go here control per match and for the whole area | 4 |
| `apps/game-client/src/components/MapAreaPicker.tsx` | onPick | area chosen | Go to this area control | 4 |
| `apps/game-client/src/components/MapLegend.tsx`, `MapHelp.tsx` | 72, 90 | `MapLegend`, `<h4>Settings (the gear)</h4>` | route line, destination ring, shortcut mark; a help section | 4 |
| `apps/game-client/src/features/plugins/core-plugins/route-guide.plugin.ts` | NEW | plugin | walk job, quest-line parse, gate detector wiring, `onEmergencyStop` | 5, 6, 8 |
| `apps/game-client/src/features/plugins/registry.ts` | 19, 115-118 | `import { createQuestBotPlugin }`, the `questbot` entry | import and register `route-guide` | 5 |
| `apps/game-client/src/features/plugins/core-plugins/senderClasses.test.ts` | 12-25 | `const CLASSES` | `'route-guide': ['job']` | 5 |
| `apps/game-client/src/features/worldmap/route/questLine.ts` | NEW | parser | strip colour codes, read area and room from the Taskmaster line | 6 |
| `apps/game-client/src/features/worldmap/route/mappedTales.ts` | NEW | data | the owner's list: id, title, place, status, steps | 7 |
| `apps/game-client/src/features/worldmap/route/taleGuide.ts` | NEW | guide | current step, advance on arrival | 7 |
| `apps/game-client/src/features/worldmap/route/gateRecords.ts`, `gateDetect.ts` | NEW | records | per-character success records, detection, shortcut edges, level rule | 8 |
| `docs/shattered-maps/route-guide.md` | NEW | doc | developer doc with the After diagrams | 9 |
| `docs/shattered-maps/user-guide.md` | 161 | `## The map in the game client` | end-user section | 9 |
| `docs/shattered-maps/surfaces.md`, `finding-and-browsing.md` | 78, 27 | game-client window sections | route panel and Go here | 9 |
| `docs/game-client.md` | 84 | Game > Map entry | one sentence and link | 9 |
| `docs/game/emergency-stop.md` | 29, 50 | the sender table and the `senderClasses.test.ts` line | add Route Guide as a job | 9 |
| `docs/game/questbot.md`, `docs/scripting/plugins.md` | 3, 678 | intro; `## Quest Bot` | note that the Taskmaster line is also read by Route Guide; a Route Guide section | 9 |
| `.ai-context` of `features/worldmap/`, `features/worldmap/route/` (new), `components/`, `core-plugins/`, `docs/shattered-maps/` | edit/NEW | index | entries that carry context the code cannot | 9 |

Documentation impact: `node scripts/check-doc-impact.mjs --files <the files above>` (run 2026-12-05) listed 64 docs because `settings.ts` and `registry.ts` are common names; the relevant ones are those in the table. Every other hit is recorded in `test-results.md` as `checked, still accurate: names a different settings.ts or registry.ts`. The four folder indexes it flagged (`components/`, `core-plugins/`, `features/worldmap/`, `shattered-maps-core/src/`) are rows above.

## Edge cases

Classifiers from the catalog that apply:

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| C1 | MAPID-02 | the start is inferred by elimination | a route is computed from a `sure` location; with several candidates the panel says so, offers I am here, and any route from the likeliest room is marked tentative and cannot be walked | Phase 3 `routeService.test.ts` (ambiguous), Phase 5 walk refuses |
| C2 | MAPID-04 | a destination or a route preview reveals rooms the fog hides | choosing a destination, computing and drawing a route write nothing to the visit store or its backup; with fog on the step list names only visited rooms and uses directions and counts for the rest | Phase 4 test: pick, compute, draw under fog, assert visit store and backup unchanged and hidden titles absent |
| C3 | MAPID-05 | Go here from room search, which pages | the destination is built from the matches the search already holds and its cap line is shown; no client filter hides a match that a page later holds | Phase 4 test with the only match on page 2 |
| C4 | RUNLOOP-01 | the walk waits for an arrival | the step timeout is longer than the lag the walk itself queued; expiry pauses with a visible reason, never errors | Phase 5 fake-timer tests |
| C5 | RUNLOOP-02 | a wait longer than a few seconds | the step wait is sliced so Stop ends it within a second; pause freezes the remaining time | Phase 5 fake-timer tests |
| C6 | RUNLOOP-03 | a step does not take effect | one move in flight; no blind resend (a missed arrival pauses); one cast attempt per shortcut | Phase 5 and 8 tests |
| C7 | RUNLOOP-05 | a timer or step outlives its connection | `game:remote-server:close` ends the job with one visible line; no timer fires after the drop | Phase 5 test: drop, advance, assert nothing sent |
| C8 | RUNLOOP-06 | a new sender of game commands | `route-guide` is declared `job` in `senderClasses.test.ts`, registers `onEmergencyStop`, and the control stops it | Phase 5 `senderClasses.test.ts` and plugin stop test |
| C9 | RUNLOOP-07 | a stopped walk gets a late arrival or restart line | stop clears timers and the waiting state; a later arrival or line sends nothing | Phase 5 test |
| C10 | RUNLOOP-08 | a control meant for typed input sits in a function automation calls | the Walk and Stop buttons use their own programmatic path; the typed stop is the emergency stop's own and is not reimplemented | Phase 5 test: button path never runs the typed matcher |
| C11 | RUNLOOP-10 | a room has no sector or an unknown subzone kind | unknown is neutral: an avoid rule matches only a known sector or kind | Phase 1 test |
| C12 | RUNLOOP-11 | the move data and the room text arrive in either order | the walk decides on the position service's single placed arrival, never on a raw message; a test delivers both orders | Phase 5 test |
| C13 | EVENTBUS-01 | listening to `shatteredarchive:send-command` and room events | every subscription has the key `route-guide::<purpose>`; a test registers a default-key listener before and after and both receive each event | Phase 5 and 8 tests |
| C14 | EVENTBUS-02 | two consumers of one tracker | only the position service feeds the session; the route service and detector subscribe to its `onPlaced` | Phase 3 test: one arrival makes one session step and one route recompute |
| C15 | CMDTPL-02 | the shortcut command is built from words the player typed | one raw send path keeps the words byte for byte, refuses a line break and a missing connection, is queued with the other sends | Phase 8 test with spacing, case, a `;` |
| C16 | SETTINGS-01, 02, 03, 04, 06, 07 | route options and records are stored and merged with defaults | only differences from the defaults are written; "same as default" is decided field by field; a dropped key resets the live value; every write goes through the one normaliser; an emptied kingdom list is kept apart from never set; a record rebuilt for another version keeps fields added later | Phase 3 and 8 tests |
| C17 | APICACHE-01 | new cross-origin reads of `/api/agent/areas` and `/api/world-map/area-links` | the same URL asked at least twice, with the client's origin after a request without one, with a second origin and with a second query string, gives the same body and the allow-origin header every time | Phase 2 API check |
| C18 | ANSI-01 | the Taskmaster line carries colour codes | the parser strips them before matching and keeps the area name whole (apostrophes, an inner colour switch) | Phase 6 test with the real line shape |
| C19 | PRIVNAME-01 | fixtures and records hold names | fixtures use `<character>` and fake creature names; nothing logs a character name or a record | Phase 8 test: no console output carries the name; scan of the new fixtures |
| C20 | POINTER-01, 04 | the route is drawn inside the panning surface and a click sets a destination | the overlay never captures the pointer; a click on a tile still reaches the tile; drawing the route does not move the view | Phase 4 test and Playwright check |
| C21 | TH-01, 02, 03, 04, 05, 10 | new panel and settings controls | dark scrollbar, themed form controls in every state, placeholder and caret colours, a live theme switch reaches the open panel, text and fill follow the same token | Phase 4 Playwright shots under two themes |
| C22 | OVERLAY-01 | the steps list can outgrow the window | the list scrolls inside its panel and its last row is reachable at the smallest window size | Phase 4 test and shot at the minimum size |
| C23 | RTEST-01, 02 | component tests | open and selected states are asserted by `aria-*` or `data-*` attributes, never CSS-module class names; shared stubs expose their spies | Phase 4 to 8 tests |
| C24 | CONNLIFE-01, 03, 04 | a late event, a changed character, a main-menu connection | the walk and detector ignore events after a close; the character scope is read when the event arrives; Walk is disabled until a character is in the game | Phase 5 and 8 tests |

Plan-specific cases:

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | - | the player is unmapped, unavailable or offline | no route is computed; the panel names the state; a stored destination is kept | Phase 3 test |
| E2 | - | the destination is the start, or one of the rooms the player may be in | panel says You are here; nothing walks | Phase 3 test |
| E3 | - | no path exists | the panel says no route; the search is run again with each avoid option lifted in turn and names the first that gives a route | Phase 3 test |
| E4 | - | the site was redeployed or a new map version is live mid-route | the cached areas are dropped (`checkFresh`), the route is recomputed; a destination whose room no longer exists is cleared with a notice | Phase 3 test with a fake that changes version |
| E5 | - | an area load fails or aborts mid-search | the state is an error with a retry; a partial path is never shown as a route; an aborted search leaves no state | Phase 2 and 3 tests |
| E6 | - | the search hits a cap | the result says limit reached (not no route), with the loaded-area and room counts | Phase 1 and 2 tests |
| E7 | MAPID-06 | links with `unknown-target` or `conflict` state | never traversed; `candidate` and `confirmed` are | Phase 1 test |
| E8 | - | an exit has `door` or `locked` | `locked` is blocked unless the player allows it; `door` costs extra and the step is flagged "open it first"; the walk stops before a door and says so | Phase 1 and 5 tests |
| E9 | - | the route passes a `maze`, `teleport` or `loop` subzone | avoided by default (an option); a destination inside one is allowed and its entry is the only such step | Phase 1 test |
| E10 | - | an exit goes up or down | the command words are `u` and `d`; a floor change is shown as such | Phase 1 test |
| E11 | - | the player leaves the route | the next arrival recomputes from the new room, silently, without an error | Phase 3 test |
| E12 | - | a destination is set while another search runs | the older search is aborted and its late answer is ignored | Phase 3 test |
| E13 | - | the kingdom list of the agent API names a kingdom the map lacks (12 of 13 map today) | only mapped kingdoms are offered; the player's own start and the destination area are never avoided | Phase 2 and 3 tests |
| E14 | - | the agent API or `area-links` is not served (production may lag the local site) | kingdom, dangerous-area and shortcut features say they are unavailable; the route itself still works; nothing is silently skipped | Phase 2 and 3 tests |
| E15 | - | the quest line names an area not on the map, or a room title that several rooms share | no destination for an unknown area, with a notice; all rooms of that title in the area become the goal and the nearest wins | Phase 6 tests |
| E16 | RUNLOOP-14 | the auto-enable setting is on and the quest bot is running | only a destination is set; nothing walks; the walk is never started by a setting | Phase 6 test |
| E17 | - | a tale step is reached, or the player skips back | arrival advances to the next step once; a step list shorter than the position is a clean end | Phase 7 test |
| E18 | - | the detector sees a cast whose words match several gateposts, or none | recorded only when the landing area lists a gatepost whose words match; otherwise nothing, never a guess | Phase 8 test |
| E19 | - | the level rule | Gate is offered only when the gatepost's recommended level is at most the character's level plus 3 (the Gate help); Portal and Nexus have no level text, so only a record is required; a missing recommended level passes | Phase 8 test table |
| E20 | - | a shortcut fails (no mana, the spell fails, a no-recall room) | the walk pauses with the reason; the shortcut is left out for that destination until it works again; the route is recomputed on foot | Phase 8 test |
| E21 | MAPID-07 | a shortcut edge is offered from every room of a long route | shortcut edges leave only the start room of the search | Phase 1 test |
| E22 | - | the stored settings name an area or kingdom the map no longer has | dropped when read, no error, the rest kept | Phase 3 test |
| E23 | - | the world is not the DSL's | the route and its settings are per world id; another world's areas never reach a route | Phase 3 test |

Classifiers not applicable:

- MAPID-01 (baselines): the work records no sightings of room contents.
- MAPID-03 (tracking rule choice): the locator's rules are not changed.
- RUNLOOP-04 (mobile background): game client only by decision 2.
- RUNLOOP-09 (recast of an active effect): no effect is watched or recast.
- RUNLOOP-12 (new run mode in a closed list): the walk is not an `AutoLevelMode`.
- RUNLOOP-13 (a fight the automation did not start): covered by the walk's own fight pause, E-row not needed beyond C4 and the pause test in Phase 5.
- SETTINGS-05 (data-rewriting migration): a new key, no rewrite; SETTINGS-08, 09 (editors over normalised lists): no list editor.
- CMDTPL-01 (stored templates with placeholders): commands are built at send time from fields, never stored with placeholders; CMDTPL-03 (hidden replies): nothing is hidden.
- ANSI-02 (BEL stripped): not in these lines.
- TH-06, 07, 08, 09, 11, 12: no new theme layer, no existing colour replaced, no tuned overlays, a theme-token check is run in Phase 9 on the touched surfaces only, no fixed island, no theme editor window.
- OVERLAY-02: the panels are inside the window, not portaled.
- CONNLIFE-02: nothing learned in a session decides the next one (the gate records are meant to persist).
- LIVESTRM-01: no stream is captured; the detector holds one pending cast.
- CLOUDSYNC-01 to 04, LOCAL-01 to 05: nothing is cloud synced; the feature is production and has no flag.
- UNREAD, PUSH, FILTER, FALLBACK-01 (no snapshot is served), PUBPAGE, SEO, WEBARCH, EXPO, INSET, PORT, STAGED, GOV, PRIVACY, OPTSVC, LOGPIPE, LOGTAIL, AUTOAPPR, ADMIN, TESTENV: the technology is not touched. TESTENV is observed anyway: Playwright runs against the local stack and the DSL dev site.

New classifiers added to the catalog on 2026-12-05 after the owner confirmed them: MAPID-06 (E7), MAPID-07 (E21), RUNLOOP-14 (E16). The other plan-specific rows stay `-` because they are quirks of this feature, not categories of mistake.

## Verification toolbox

Run from the repo root (`C:/Projects/ShatteredArchive`); use `bash -c 'cd <dir> && ...'` or absolute paths, never a bare `cd`.

- Core build and type-check: `pnpm --filter @shatteredarchive/shattered-maps-core build` (this package has no separate typecheck script; `tsc -p tsconfig.json` is the check).
- Core tests: `pnpm --filter @shatteredarchive/shattered-maps-core test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`.
- Game-client type-check: `pnpm typecheck` (`tsc -p apps/game-client/tsconfig.json --noEmit`).
- Game-client tests: `pnpm --filter @shatteredarchive/game-client test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"` (`--runInBand` is in the script). Phase 1 finds out whether a path filter after `--` works with the script's `--testPathPatterns`; if not, the whole package runs. After an interrupted run check for leftover `jest-worker` processes.
- Lint and format: `pnpm lint`; `pnpm --filter <pkg> run format` writes files, so only on changed files and review `git diff`.
- Coverage: `pnpm test:coverage` is too wide; use the package script with `-- --coverage --collectCoverageFrom=<new files>` once the filter is known.
- Guards: `pnpm check:local-only`, `pnpm check:manifests`, `pnpm check:private-names`, `node scripts/check-doc-impact.mjs <item folder>`.
- API checks against the running local site (`http://localhost:5000`): `GET /api/world-map/index`, `/api/world-map/area/az-a383?limit=300`, `/api/world-map/area-links`, `/api/agent/areas?limit=500`, each with and without `Origin: http://localhost:30080` and a second origin (APICACHE-01). Facts read 2026-12-05: index has `areaLinks` (1,364), 392 areas, 3,428,601 bytes of gzip area files; agent areas answer 483 areas, 191 with gateposts (438 entries), 13 kingdoms of which 12 map; area-links 318 rows.
- Screenshots: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` (`withPage`, `saveShowcase`) against the stack the owner already runs, headless, a test character only; scripts live in `<item folder>/playwright/`. Progress shots go to `screenshots/incremental/phase-NN_<name>.png`; Phase 9 adds `screenshots/showcase/showcase_NN_<name>.png`. Never start or stop a dev server or kill a process.

## Phases

### [ ] Phase 1 — Pure route search in the shared map package
Goal:        `findRoute` returns the cheapest path between rooms of any map graph under avoid rules, with steps a client can show or send.
Depends on:  nothing
Workflow:    W1 (the search it will serve)

Work
- [x] 1.0 The owner approved three classifiers on 2026-12-05 and they are written: `MAPID-06`, `MAPID-07` in `docs/standards/edge-cases/world-map-identity.md` and `RUNLOOP-14` in `automation-run-loops.md` (Origin: this item's slug). Phase 1 tests prove MAPID-06 and MAPID-07, Phase 6 proves RUNLOOP-14.
- [ ] 1.1 `services/shattered-maps-core/src/route/graph.ts`: types `RouteNode { id, areaId, subzoneKind, sector?, z?, edges }`, `RouteEdge { to, dir, cost, door?, kind: 'exit' | 'shortcut', shortcut? }`, `RouteGraph { expand(roomId): Promise<RouteNode | RouteFailure> }`, `RouteOptions` (avoid sectors, avoid areas, avoid subzone kinds, `allowLocked`, `doorCost`, `maxExpanded`), `ROUTE_LIMITS`. The edge and node cost of an exit is 1, an exit with a `door` is 1 plus `doorCost`.
- [ ] 1.2 `services/shattered-maps-core/src/route/findRoute.ts`: `findRoute(graph, starts, goals, options, signal?)`, multi-start and multi-goal Dijkstra on a binary heap (no dependency), lazy through `expand`, start and goal rooms exempt from the avoid rules, `unknown-target` and `conflict` links never traversed (the graph builder drops them; the search re-checks), shortcut edges only from a start room, results `{ ok: true, path, cost, expanded }` or `{ ok: false, reason: 'no-route' | 'limit' | 'start-unmapped' | 'error' | 'aborted' }`.
- [ ] 1.3 `services/shattered-maps-core/src/route/steps.ts`: `routeSteps(path)` returning `{ from, to, dir, command, door, floorChange, shortcut }` with the command words of `DIR_TO_COMMAND` (`features/movement/classifyMovement.ts:18` for the client; the core keeps its own table of `n ne e se s sw w nw u d`).
- [ ] 1.4 `services/shattered-maps-core/src/index.ts:42`: export the route modules after `./locate/replay.js`.
- [ ] 1.5 Tests (`src/route/findRoute.test.ts`, `steps.test.ts`): shortest of two paths; multi-start and multi-goal pick the nearest; avoid sector skips a water room and a route exists around; avoid with no way round reports `no-route`; the start in an avoided area still works; a goal in a maze works and a maze on the way is skipped; `locked` blocked, `door` costs more and is flagged; `unknown-target` and `conflict` never used; up and down steps; unknown sector is neutral (C11, RUNLOOP-10); a shortcut only as the first step (E21); a cap gives `limit` not `no-route` (E6); an aborted signal gives `aborted`; steps carry the right command words; a 25,000-room synthetic graph stays inside the expansion cap. Covers C11, E6, E7, E8, E9, E10, E21.
- [ ] 1.6 Docs and indexes: none yet, they land in Phase 9 with the feature that uses them (a developer-only module with no user-visible effect on its own).

Sign-off
- [ ] 1.S Exit gate verified and recorded in test-results.md: core build · core tests green · game-client typecheck and tests green (the export changes nothing there) · lint · coverage of the new files · the After diagram of W1 still describes the plan

State on exit: a pure, tested search exists and nothing calls it. The app behaves as before.

### [ ] Phase 2 — Reading the map for routing
Goal:        the client can load the rooms a search needs, and knows each area's kingdom and danger flags and gateposts, with every failure visible.
Depends on:  Phase 1
Workflow:    W1, W4 (data)

Work
- [ ] 2.1 `features/worldmap/api.ts:99-110, 342-360`: `getAreaLinks(signal)` (`GET {prefix}/area-links`, ids and names only, strict reader in the style of `asRoomArea` at `:235`) and `getAreaMeta(signal)` (`GET /api/agent/areas?limit=5000`: `id`, `name`, `continent`, `flags`, `gateposts` with `name`, `recommendedLevel`, `notes`; a damaged entry is dropped, a damaged answer is `invalid`); both honour `checkFresh`, are cached per site start like the other calls, and answer `offline` and `http` as the others do. The agent route belongs to the DSL site only: the Simulacrum world's prefix answers `unavailable`, not a call.
- [ ] 2.2 `features/worldmap/route/areaMeta.ts`: joins agent areas to map areas through area-links (the DSL area id to `mapAreaId`), exposing `kingdomAreas`, `dangerousAreas`, `gateposts(areaId)`; an agent area with no map area is kept out and counted.
- [ ] 2.3 `features/worldmap/route/routeGraph.ts`: a `RouteGraph` over a `WorldMapApi`: `expand(roomId)` loads the room's area on first use (`getArea`, 300-room pages already joined), turns links into edges (state, door, `offPage`), finds the area of an off-page target through `index.areaLinks` first and `getRoomArea` when that is ambiguous, restricts loading to a corridor (the areas on the area-level shortest paths plus their neighbours, from `index.areaLinks`) and to `maxAreasLoaded`, and reports `limit` past it.
- [ ] 2.4 Tests: `api.test.ts` for both readers (valid, one damaged entry dropped, damaged answer, offline, http 404 for a prefix without them, abort); `areaMeta.test.ts` (join, unmapped kingdom counted, flags decoded); `routeGraph.test.ts` with a fake `WorldMapApi` of three areas (edges, door and state mapping, corridor, cap, a failing load, an aborted call, a version change). Covers E5, E6, E13, E14.
- [ ] 2.5 API check: with the local site running, GET `index`, `area/az-a383?limit=300`, `area-links` and `/api/agent/areas?limit=500`, each asked twice, with the origin the game client runs from and a second origin, and with a second query string (`limit=3`): same status and body, `Access-Control-Allow-Origin` on every answer, 483 areas, 191 with gateposts, 12 mapped kingdoms. Recorded in `test-results.md` (C17).
- [ ] 2.6 Docs and indexes: none until Phase 9; record that the two new calls are named in `docs/shattered-maps/world-map-api.md` there.

Sign-off
- [ ] 2.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage of the new code · API checks done · doc-impact so far recorded

State on exit: the data layer is complete and tested and nothing in the UI uses it. A site without the agent API gives the unavailable answer, not an error.

### [ ] Phase 3 — Destination, options and the route service
Goal:        given a position, a destination and options, one service computes, explains, recomputes and clears a route.
Depends on:  Phases 1, 2
Workflow:    W1

Work
- [ ] 3.1 `features/worldmap/route/routeSettings.ts`: key `shatteredarchive:worldmap:route:v1`, fields `avoidWater`, `avoidOceans`, `avoidDangerous`, `avoidMazes` (default on), `avoidKingdoms: string[]` (map area ids), `allowLocked`, `shortcuts`, with a field-by-field validator, an injected storage, `subscribe`, only differences from the defaults written (C16, E22). The water sector set is read from `docs/shattered-maps/terrain.md` (`ocean`, `swim`, `noswim`, `underwater`; `air` is its own option).
- [ ] 3.2 `features/worldmap/route/destination.ts`: the destination `{ roomIds, areaId?, label, source: 'map' | 'search' | 'area' | 'quest' | 'tale' }` in memory only, `set`, `clear`, `subscribe`; setting writes no visit (C2).
- [ ] 3.3 `features/worldmap/route/routeService.ts`: subscribes to `PositionService` (`onPlaced`, `get`), the destination and the settings; computes with `findRoute` over `routeGraph`; a new destination or position aborts the older search (E12); an arrival off the route recomputes (E11); arrival at a goal clears the destination with an `arrived` state; no route runs the search again with each avoid option lifted and reports the first that helps (E3); reads and exposes `state: idle | searching | route | tentative | arrived | no-route | limit | error | unavailable` with the steps; drops cached areas on a new site start and clears a destination whose room is gone (E4); keeps per-world state (E23).
- [ ] 3.4 `features/worldmap/useWorldMap.ts:68-78`: `sharedRouteService()` and `useRoute()` beside `sharedPositionService`; the reset helper clears it.
- [ ] 3.5 Tests: settings (defaults not frozen, equality by field, a dropped key resets, an emptied kingdom list kept, an unknown area id dropped, a damaged value falls back with one `console.warn` and no values; C16, E22); destination store; route service with a fake position service and fake graph: sure start gives a route, ambiguous start gives a tentative route and the I-am-here hint, unmapped and unavailable give their states, start equals goal, no route names the blocking option, off-route recompute, a newer destination wins, one arrival makes one recompute (C14), a new site start recomputes, a missing destination room is cleared. Covers C1, C14, C16, E1 to E4, E11, E12, E22, E23.
- [ ] 3.6 Docs and indexes: none until Phase 9.

Sign-off
- [ ] 3.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage of the new code · doc-impact so far recorded · the After diagram of W1 matches the service's states

State on exit: a service computes routes and nothing shows them. No visible change.

### [ ] Phase 4 — Guidance in the map window
Goal:        the player sets a destination in the window, sees the route on the picture and the next step, and chooses what to avoid.
Depends on:  Phase 3
Workflow:    W1

Work
- [ ] 4.1 `components/WorldMapWindow.tsx:249`: `panelOpen` gains `'route'` and `'routeSettings'`; `:951-972` mounts `MapRoutePanel` and `MapRouteSettings`; a route button joins the toolbar beside the legend button (`:937-948`).
- [ ] 4.2 `components/WorldMapWindow.tsx:316-332, 428-475`: after the SVG is set, a layout effect marks the route's rooms with `data-route` and draws one polyline through their centres (`roomPoint`, `:362`), on the drawn floor only; the destination is ringed; no pointer events on the overlay (C20); the picture keeps its place (POINTER-04). The renderer in `services/shattered-maps-core/src/render.ts` is not changed.
- [ ] 4.3 `components/MapRoutePanel.tsx` and `styles/MapRoutePanel.module.scss`: destination line with clear, state text for every `routeService` state, next step ("n, 12 left"), steps list (directions only for rooms the fog hides, C2), door and floor flags, the avoid options in force as chips; scrolls inside the panel (C22); `aria-*` for state (C23).
- [ ] 4.4 `components/MapRouteSettings.tsx` and its scss: the avoid options, the kingdom multi-select (only mapped kingdoms, E13), the locked-door switch; says plainly when kingdoms and dangerous areas are unavailable (E14); the gate and tale toggles arrive in their phases.
- [ ] 4.5 Entry points: `MapRoomSearch.tsx:20-32, 120` a Go here per match and for the whole area (the destination is built from the matches already held, C3); `WorldMapWindow.tsx:602` a clicked room offers Set destination; `MapAreaPicker.tsx` offers Go to this area; area destinations use every room of the area as a goal and the nearest wins.
- [ ] 4.6 `MapLegend.tsx:72` (route line, destination ring) and `MapHelp.tsx:90` (a Route section).
- [ ] 4.7 Tests: `MapRoutePanel.test.tsx` (each state, steps, fog hides titles, clear), `MapRouteSettings.test.tsx` (persists, kingdom list, unavailable text), `WorldMapWindow.route.test.tsx` (drawing marks the tiles, a click still reaches a tile, the view does not move, no visit written), `MapRoomSearch` Go here with the only match on page 2 (C3), `MapAreaPicker` Go to area. States by `aria-*` and `data-*` (C23). Covers C2, C3, C20, C22, C23.
- [ ] 4.8 UI check: Playwright script `playwright/route-guide-window.mjs` on the dev stack with a test character (headless): open the map, set a destination from search, assert the route group and the next step text, open settings; shots `phase-04_route-drawn.png`, `phase-04_route-settings.png` in two themes and at the smallest window size (C21, C22). The rooms, areas and the character are named by placeholders in any text saved.
- [ ] 4.9 Docs and indexes: none until Phase 9.

Sign-off
- [ ] 4.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · UI checks done · doc-impact so far recorded · the After diagram of W1 matches what is drawn

State on exit: guidance works end to end in guide mode for a destination set by hand. Auto-enable, walking and shortcuts do not exist.

### [ ] Phase 5 — Walk it for me
Goal:        a Walk button moves the character along the route one step at a time and stops at once for the emergency stop, a fight, a door, a drop or doubt about the position.
Depends on:  Phase 4
Workflow:    W2

Work
- [ ] 5.1 `features/plugins/core-plugins/route-guide.plugin.ts`: `createRouteGuidePlugin()` with manifest and a config schema (pace is fixed, none exposed), `onEnable` subscribes (keys `route-guide::<purpose>`, C13) to `sharedRouteService`, the position service and `game:remote-server:close`, and returns the unsubscribe; `start()` refuses unless `mayStartAutomation()`, a character is in the game (C24), the location is `sure` and not tentative (C1), the player is not fighting (`CharDataAncillary.isFighting`, `hooks/useCharData.ts:22`), and the first step is not a door or a shortcut; one move command per step through `api.sendCommand`, then waits for the position service's placed arrival (C12), checks it is the expected room, continues or recomputes; the wait is sliced and longer than the lag it queued (C4, C5); a timeout pauses with a visible line, never errors; one move in flight and no resend (C6); a door ahead stops it with "door ahead: open it, then Walk again" (E8); a fight, a drop (C7), an unsure position or a new destination stops it with one line saying why.
- [ ] 5.2 `onEmergencyStop` returns `'route guide'` when it was walking and clears timers, the waiting state and the pending arrival (C9); the Walk and Stop buttons call the plugin's own methods and never the typed matcher (C10).
- [ ] 5.3 `features/plugins/registry.ts:19, 115-118`: import and register `route-guide`, enabled by default off (the player opts in by using Walk; the plugin only reacts to the button).
- [ ] 5.4 `core-plugins/senderClasses.test.ts:12-25`: `'route-guide': ['job']`.
- [ ] 5.5 `MapRoutePanel.tsx`: the Walk and Stop buttons, disabled with a reason when the plugin refuses; walking state shown.
- [ ] 5.6 Tests (`route-guide.plugin.test.ts`, `senderClasses.test.ts`, `MapRoutePanel.walk.test.tsx`): the sender test passes only with the declaration and a stopper; a walk sends exactly one command per arrival and in order; an arrival off the route recomputes and continues; both message orders give the same decision (C12); timeouts pause and resume with the remaining time, Stop ends a long wait within a second of fake time (C4, C5); no resend (C6); a close ends it and no timer sends afterwards (C7); a late arrival and each restart line after Stop send nothing (C9); the emergency stop stops it and a hold keeps Walk off (C8); a fight, a door, an unsure position and the main menu refuse (C1, C24); the typed matcher is never run by the buttons (C10); a default-key listener keeps receiving every event (C13). Covers C1, C4 to C10, C12, C13, C24, E8.
- [ ] 5.7 UI check: Playwright against the Simulacrum or the dev stack with a throwaway test character (never the production game): Walk along a two-room route, then Stop; shots `phase-05_walking.png`, `phase-05_stopped.png`; the emergency stop line typed mid-walk ends it (script like `.ai-plans-completed/2026-11-27_automation-emergency-stop/playwright/emergency-stop-clears-game-stack.mjs`). deferred if no test character is available: the unit tests above stand, and the owner is asked to run it (see the Phase 9 deferred box).
- [ ] 5.8 Docs and indexes: none until Phase 9.

Sign-off
- [ ] 5.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages (including `senderClasses.test.ts`) · coverage · UI check done or deferred with its box · doc-impact so far recorded · the After diagram of W2 matches the plugin

State on exit: Walk works for a hand-set destination. Nothing starts it but the button.

### [ ] Phase 6 — Guide me for the Royal Taskmaster's quests
Goal:        a Taskmaster quest line sets the destination automatically when the player has turned that on, and never starts a walk.
Depends on:  Phases 4, 5
Workflow:    W3

Work
- [ ] 6.1 `features/worldmap/route/questLine.ts`: `parseQuestLine(line)` strips ANSI and `{x` colour codes, then reads `Look in the general vicinity of <AREA> for <ROOM>!` from a speaker line (the area keeps its apostrophes and inner colour switches; C18). The real shape (from the 2026-11 game logs, scrubbed): `The Royal Taskmaster of <kingdom> says '<colour>Look in the general vicinity of <area> for <room>!'`.
- [ ] 6.2 `route-guide.plugin.ts`: a line listener (key `route-guide::quest-line`) that, when the setting `guideQuests` is on, resolves the area by exact name through the map index (area names are unique today, 392 of 392) and sets the destination to every room of that title in the area (E15); an unknown area shows one notice and sets nothing. It never calls `start()` (E16, RUNLOOP-14). `questbot.plugin.ts` is not changed.
- [ ] 6.3 `routeSettings.ts` and `MapRouteSettings.tsx`: `guideQuests` (default off) with one line of text saying it only shows the way.
- [ ] 6.4 Tests: parser on the real shape, on an apostrophe name, on a colour switch inside the name, on a non-quest line, and on a room title with several matches; the plugin sets the destination for a known area and not for an unknown one; with the setting off nothing happens; with it on and the quest bot's own lines present nothing is sent (E16); a default-key listener keeps receiving lines (C13). Covers C13, C18, E15, E16.
- [ ] 6.5 API check: `GET /api/world-map/search?q=A Hallway within Algoron` returns the 14 rooms of one title (`az-a383` among them); the parser's result for the sample line resolves to that area (recorded; the sample area and room are game data, no character name).
- [ ] 6.6 UI check: Playwright feeds the sample line through the page's game-text path on the dev stack (a test character), shot `phase-06_quest-destination.png` showing the destination and the route from a start in another area.
- [ ] 6.7 Docs and indexes: none until Phase 9.

Sign-off
- [ ] 6.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · API and UI checks done · doc-impact so far recorded · the After diagram of W3 (quest half) matches

State on exit: quest guidance works behind a setting that is off by default.

### [ ] Phase 7 — Mapped tales
Goal:        the owner's list of mapped tales exists, the player can follow one step by step, and the tale setting advances the destination.
Depends on:  Phases 4, 6
Workflow:    W3

Work
- [ ] 7.1 Ask the owner (AskUserQuestion) for the fields of a tale entry only if the seed below is not enough; otherwise proceed. `features/worldmap/route/mappedTales.ts`: `MAPPED_TALES: readonly Tale[]` with `{ id, title, place, status: 'mapped' | 'partial' | 'not-mapped', steps: { label, areaName, roomTitle? }[] }`, seeded with the 14 pages of the tales guide (`Server.Dsl/Books/WickedOdiesTales.cs`, titles read 2026-12-05; 12 name a place, two do not), every one `not-mapped` with no steps until the owner marks it.
- [ ] 7.2 `features/worldmap/route/taleGuide.ts`: current tale and step, `start(taleId)`, advance on arrival at the step's rooms (once; E17), a clean end, a step whose area is not on the map is reported and skipped never guessed; a shape validator the test uses on the shipped list.
- [ ] 7.3 `MapRouteSettings.tsx` and `MapRoutePanel.tsx`: a Tales list showing the mapped tales (status, steps count), "N tales are not mapped yet" for the rest, a Follow button, and the setting `guideTales` (default off) that makes arrival advance the destination automatically; with it off the player presses Next step.
- [ ] 7.4 Tests: the shipped list passes its shape check (unique ids, known statuses, a mapped tale has steps); advance on arrival, only once; Next step by hand; a tale with an unmapped area stops with a notice; a list with zero mapped tales shows the "not mapped yet" count. Covers E17.
- [ ] 7.5 deferred: which tales are mapped, and their steps, wait for the owner (the list ships all `not-mapped`); recorded in the Phase 9 deferred box. A dev check `node scripts/check-mapped-tales.mjs` is not added: the shape test is the check, and the live area-name check is the Phase 9 verification item.
- [ ] 7.6 UI check: Playwright with a fixture list (a test-only injected tale) showing the Tales list, following step 1 and the advance; shots `phase-07_tales.png`.
- [ ] 7.7 Docs and indexes: none until Phase 9.

Sign-off
- [ ] 7.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · UI check done · doc-impact so far recorded · the After diagram of W3 (tale half) matches

State on exit: the tale machinery works; the shipped list has no mapped tale yet, so the player sees "14 tales are not mapped yet" until the owner marks some.

### [ ] Phase 8 — Gate, portal and nexus shortcuts
Goal:        a character that has successfully gone to a gatepost by gate, portal or nexus is offered that shortcut as the first step of a route, and the player can use or avoid shortcuts.
Depends on:  Phases 3, 5
Workflow:    W4

Work
- [ ] 8.1 `features/worldmap/route/gateRecords.ts`: per world and per character (`currentScope`, `fog/identity.ts:54`, read when the event arrives, C24) records `{ spell: 'gate' | 'portal' | 'nexus', gatepostName, areaId, landingRoomIds, at }` in the local store (`sharedMineKv`, `mine/shared.ts:17`); validated on read, extra fields kept (SETTINGS-07), at most one record per spell and gatepost, `forget(record)`; never logged, never synced (C19).
- [ ] 8.2 `features/worldmap/route/gateDetect.ts`: listens (key `route-guide::gate`) to `shatteredarchive:send-command`, which carries typed and automatic commands alike (`pluginHost.ts:167`, `emergencyStop/typedInputOnly.test.ts:34`); a send matching `cast gate|portal|nexus <words>` (quotes and abbreviations as the game takes them) or `enter portal` / `enter nexus` after a portal was cast holds one pending cast; the next `located` arrival within a window that lands in a different area, or far from the last room, completes it when that area lists a gatepost whose words contain the typed words (E18); otherwise nothing is recorded. Success is read from where the character arrives, not from game text, because no gate success line exists in the owner's logs (the 2026 logs hold no completed cast).
- [ ] 8.3 `routeService.ts`: when `shortcuts` is on, adds shortcut edges from the start rooms only (E21) to each recorded landing room, costed by a constant (`SHORTCUT_COST`), allowed for Gate only when the gatepost's recommended level is at most the character's level plus 3 (`getLevelProgress()`, `charData/levelProgressStore.ts:200`; E19); a failed shortcut is excluded for that destination (E20); the avoid rules do not apply to the shortcut's landing but do to the rest.
- [ ] 8.4 `route-guide.plugin.ts`: Walk sends a shortcut as its own step through one raw send path that keeps the typed words byte for byte, refuses a line break and a missing connection and is queued with the other sends (C15), then waits for the arrival like a move; a failure pauses with the reason (E20).
- [ ] 8.5 `MapRouteSettings.tsx`: the Shortcuts switch (default on, only effective when there is a record), a list "Gateposts I have used" (spell, name, area, level rule) with Forget, and a line saying how a gatepost is learned; `MapRoutePanel.tsx` shows a shortcut step as "cast gate <words> (you have used this)".
- [ ] 8.6 Tests: detector (a gate cast then an arrival in an area that lists the gatepost records one; two matching gateposts or none records nothing; a cast with no arrival expires; an arrival that is a normal move records nothing; typed and automatic sends both count; a default-key listener keeps receiving, C13); records (round trip, damaged row dropped, a later field kept, per character scope, forget); route service (a shortcut used only as the first step, level table for gate and portal and nexus, `shortcuts` off hides it, a failed shortcut leaves the route on foot, E19 to E21); the raw send path (spacing, case, a `;`, a line break refused; C15); no console output carries the name or a record (C19). Covers C13, C15, C19, E18 to E21.
- [ ] 8.7 UI check: Playwright with an injected record and a start in another area: the route's first step is the shortcut, turning Shortcuts off gives the route on foot; shots `phase-08_shortcut.png`, `phase-08_shortcuts-off.png`.
- [ ] 8.8 Docs and indexes: none until Phase 9.

Sign-off
- [ ] 8.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · UI check done · doc-impact so far recorded · the After diagram of W4 matches the detector and service

State on exit: shortcuts work from records; a character with no record sees none. The first live success lines are the owner's to verify (Phase 9 deferred box).

### [ ] Phase 9 — Final checks, documentation and showcase
Goal:        every touched package is green, the documentation and indexes match, and the final screenshots are saved.
Depends on:  Phases 1 to 8
Workflow:    all

Work
- [ ] 9.1 Full checks for `@shatteredarchive/shattered-maps-core` and `@shatteredarchive/game-client` with coverage of the new files; `pnpm lint`; `pnpm typecheck`; `pnpm check:local-only`, `check:manifests`, `check:private-names`; a search that lists every file naming the plugin ids or sender classes, each handled.
- [ ] 9.2 Developer doc `docs/shattered-maps/route-guide.md`: data sources (the three endpoints), the search and its caps, the settings key, destination sources, the walk and its stop rules, the quest line, the tales list and how the owner marks a tale, gate records and the level rule; the four After diagrams copied from this plan; `docs/shattered-maps/world-map-api.md` names the two calls the client now makes.
- [ ] 9.3 End-user docs: `docs/shattered-maps/user-guide.md:161` section (set a destination, the options, Walk, quest and tale guidance, shortcuts), `MapHelp.tsx` already carries the in-app text (Phase 4) and is read for accuracy; `finding-and-browsing.md:27` and `surfaces.md:78` the Go here and panel; `docs/game-client.md:84` one sentence; `docs/game/emergency-stop.md:29, 50` Route Guide as a job; `docs/game/questbot.md` and `docs/scripting/plugins.md:678` the Taskmaster line is also read by Route Guide.
- [ ] 9.4 Indexes: `.ai-context` entries for `features/worldmap/`, the new `features/worldmap/route/`, `components/`, `core-plugins/`, `services/shattered-maps-core/src/` and `src/route/`, `docs/shattered-maps/`, each only with context the code cannot tell (the one-owner rule of the position service, shortcuts only from the start, the walk never auto-starts, why success is read from the arrival).
- [ ] 9.5 `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved; each doc hit is updated or recorded `checked, still accurate: <reason>` in `test-results.md`.
- [ ] 9.6 Theme check on the touched surfaces only (C21): the two new modules under three themes; `scripts/verify-scss-tokens.mjs` on the new scss.
- [ ] 9.7 Showcase screenshots with `saveShowcase`, copied to `screenshots/showcase/`: `showcase_01_route-drawn.png`, `showcase_02_route-settings.png`, `showcase_03_quest-guidance.png`, `showcase_04_shortcut.png`, `showcase_05_walking.png`.
- [ ] 9.8 deferred (owner): live success of Gate, Portal and Nexus in the real game (the detector reads where the character arrives; no completed cast exists in the 2026 logs), a real Walk on a test character, and the owner's marking of which tales are mapped with their steps. Each stays unticked here until the owner has run it or says it is not needed.

Sign-off
- [ ] 9.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of both packages · coverage · API and UI checks done · doc-impact reports 0 unresolved · the After diagrams in the developer doc match the behaviour as built

State on exit: the feature is complete except the items deferred to the owner in 9.8.

## Risks and rollback

- **Published map gaps.** The graph is as connected as the owner's published map; a gap gives no route or a limit, not a wrong path (E3, E6). The fix is mapping, not this code.
- **Loading cost.** All 392 areas are 3.4 MB of gzip; the corridor and `maxAreasLoaded` keep a normal route to a handful. If real routes hit the cap, the alternative is a published whole-world edge list from the C# site (a C# and publisher change, out of scope here); the cap and the `limit` result make that visible.
- **Gate success is outcome-based.** If the game's arrival after a cast looks like a normal room change, the detector may miss a success (no record, no shortcut: safe) but cannot invent one, because it also requires a matching gatepost in the landing area.
- **Agent API on production.** Kingdoms, dangerous areas and gateposts need `/api/agent/areas`; if production does not serve it, those features say unavailable and the route still works (E14).
- **Walking is automation.** It is opt-in per click, under the emergency stop, never started by a setting (C8, E16).
- **Rollback.** Every phase is additive: new folders, one plugin registration, new optional methods on the API client, new panel entries. Reverting removes them; the stored key `shatteredarchive:worldmap:route:v1` and the gate records are inert without the code.

## Plan amendments

(empty at creation)

## Progress log

- 2026-12-05 Plan written against release/dev @ 36a603ea. Facts read from the running local site on 2026-12-05: map index 392 areas and 1,364 area links; agent areas 483 areas, 191 with gateposts, 13 kingdoms (12 on the map); area-links 318 rows; 392 of 392 area names unique; quest area sample resolves to one map area with 14 rooms of the quest room's title.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (docs/shattered-maps/route-guide.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
