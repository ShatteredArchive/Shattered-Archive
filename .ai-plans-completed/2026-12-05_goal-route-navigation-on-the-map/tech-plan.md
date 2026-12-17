# Tech plan: Set a destination on the map and be guided there by the fastest route

Item: item.md · Scope: scope.md · Planned against: release/dev @ 36a603ea · Date: 2026-12-05
Standards: docs/standards/typescript.md, docs/standards/scss.md (no C#: the C# site is read through endpoints it already serves)  ·  Data classification: personal
Edge-case catalog: world-map-identity, web-to-app-port (PORT-04 only), automation-run-loops, persisted-settings-and-defaults, shared-event-bus, command-templates, api-response-caching, ansi-color-handling, game-data-privacy, pointer-interaction, theming-dark-mode, overlay-layout, react-component-tests, connection-lifecycle, cloud-synced-user-content (not applicable), local-only-features (not applicable)  ·  Classifiers added (user-approved 2026-12-05): MAPID-06, MAPID-07 (world-map-identity.md), RUNLOOP-14 (automation-run-loops.md)  ·  Added 2026-12-06 for the position-accuracy phases (user-approved): MAPID-08, MAPID-09 (world-map-identity.md)

## Goal

A player sets a room or an area (from the map window, the room search, a Royal Taskmaster quest line or a mapped tale step) as a destination and sees the fastest route from the room they are in: the path on the map, the next step and the steps left. The route avoids what the player chose (ocean and water, chosen kingdoms, dangerous areas, tangled mazes) and may start with a gate, portal or nexus shortcut to a gatepost the character has used before. The player can ask the client to walk it, one step at a time, under the emergency stop. Nothing walks by itself: quest and tale auto-enable only set the destination.

A second goal, added by the owner on 2026-12-06 and independent of the routes (Phases 9 to 13): the position locator pins the room down as often as it can be determined, using what the player printed (title, exits, description) and the rooms moved through, without the dot lagging during quick movement. Measured today on the owner's 418 game logs: 64.2% of arrivals on the map are sure (Gahboom Hill 28%, Verminasia 65%), against about 90% of Gahboom Hill arrivals that the printed view alone narrows to one room. The target is stated per test area and judged by wrong "sure" calls as well as by the share of sure (MAPID-03): Gahboom Hill and Verminasia sure share clearly up, the checkable wrong share on all play not above today's 0.43% (121 of 28,153) beyond the noise between odd and even log days, and no extra work on a sure arrival.

Decisions already made (scope.md, owner 2026-12-05) that bind this plan: guide first, walk as an option; game client only; mapped tales are a list the owner maintains; gatepost data comes from the C# service and a gatepost is offered as a shortcut once the character has a recorded success with `cast gate`, `cast portal` or `cast nexus` to it.

## Out of scope

The phone app and the website map (the renderer is not changed, so they are untouched); mapping unmapped areas; any C# change (the site's existing endpoints are used as they are); cloud backup of routes, options or gate records; walking that starts by itself; changes to the quest bot's own hall routes and area walks; the Simulacrum world (the route follows the active world's map, but only the DSL world is verified); commits and deploys. For the accuracy phases: sharing what the map learns (variants) into the published map or the cloud backup (decision 5); porting the phone's own session and position service (it receives the improved locator through the parity copy and keeps working without the new optional lookups); changing the published map data (the exit lists the map and the game disagree on are handled by learned variants, not corrected here); room numbers (the game sends none).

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
  A --> D["NEW Player picks a destination: selects a room and presses Route in the route window, presses Go on a search match or an area row, or a quest line or tale step sets it"]
  D --> G["NEW routeService reads the position, the route options and the destination"]
  G --> H["NEW findRoute searches the loaded map with the avoid rules and any shortcut"]
  H --> I{"NEW Route found?"}
  I -->|"yes"| J["NEW Route drawn and coloured on the picture, the rest dimmed, next step and steps left in the route window"]
  I -->|"no"| K["NEW Route window says why and which avoid option blocks it"]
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
  participant W as route walker
  participant G as Game
  participant R as Route service
  P->>W: Walk (button in the route window)
  W->>W: check route not tentative, character in game, not fighting, next step not a shortcut
  loop each step
    W->>G: one move command
    G->>R: room data, placed by the position service
    R->>W: marker moved, or a new route from where the player is
    W->>W: settle, stop before a door, else send the next step
    W->>W: stop with a line on a fight, a failed move, another move, doubt about the room or a lost connection
  end
  P->>W: Stop, emergency stop or closing the route window
  W->>W: clear timers and listeners, send nothing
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
  A --> C["NEW Quest guide in the route feature reads that line, or the one pq info prints"]
  C --> D{"NEW Setting Guide me for quests on?"}
  D -->|"yes"| E["NEW Area matched by name with the article aside, rooms of that title become the destination, else the area"]
  E --> F["NEW Route window opens, nothing walks"]
  D -->|"no"| G["Nothing happens"]
  H["NEW Player picks a mapped tale"] --> I["NEW Step 1 becomes the destination"]
  I --> J["Arrival at a step"] --> L{"NEW Go on by itself?"}
  L -->|"yes"| K["NEW Next step becomes the destination"]
  L -->|"no"| M["NEW Player presses Next step"] --> K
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
  A["Any line sent of cast gate, portal or nexus plus words"] --> B["NEW Detector holds one pending cast"]
  B --> C["Next located arrival"]
  C --> D{"NEW Not an ordinary move, and the area lists one gatepost the words match?"}
  D -->|"yes"| E["NEW Record spell, gatepost, area, landing rooms for this character"]
  D -->|"no"| F["NEW Nothing recorded"]
  E --> G["NEW routeService adds one shortcut edge from the start room"]
  G --> H{"NEW Setting, level and continent rules allow it?"}
  H -->|"yes"| I["Search may use it as the first step"]
  H -->|"no"| J["Not offered"]
```

### W5 — Placing the player (which room am I in)        changed by: Phases 9 to 13
Before  (`locator.ts:221` `locate`, called once per arrival from `session.ts:304` `observe`, which `positionService.ts:147` calls in arrival order)
```mermaid
flowchart TD
  A["Arrival: title, exits, move, changed, printed description"] --> B["Rooms with that title in the area"]
  B --> C["Keep rooms with the printed description, else all of them"]
  C --> D{"One room left?"}
  D -->|"yes"| E["Unique: trust 1, or 0.6 when its exits differ from what the game showed"]
  D -->|"no"| F["Follow the learned or map link of each previous candidate"]
  F --> G{"Any candidate followed to a matching room?"}
  G -->|"yes"| H["Weights x exit fit, trust capped at 0.8 when the view did not change or 6+ look alike"]
  G -->|"no"| I["Best-fitting rooms, equally likely, history lost"]
  E --> J["Sure only when exactly one candidate has confidence 0.95 or more"]
  H --> J
  I --> J
  J --> K["Learned link written only between two sure positions"]
```
After
```mermaid
flowchart TD
  A["Arrival: title, exits, move, printed description"] --> A2["CHANGED a different description counts as a changed view"]
  A2 --> B["Rooms with that title, each with a fingerprint and its learned exit and description variants"]
  B --> C["CHANGED Keep rooms whose description or a trusted variant of it matches, else all of them"]
  C --> D{"One room left?"}
  D -->|"yes"| E["CHANGED Unique: sure when the exits equal the map or a trusted variant, a new variant is counted"]
  D -->|"no"| F["Follow links from the previous candidates"]
  F --> G["CHANGED Weights x exit fit with variants, tail below the prune weight dropped"]
  G --> H{"CHANGED Top room at 0.95 or more?"}
  H -->|"yes"| S["Sure, quick answer published"]
  H -->|"no"| T["NEW Re-anchor over the trail of the last arrivals, capped steps, candidates and work"]
  T --> U["NEW Refined answer replaces the quick one"]
  S --> V["NEW Trail step pushed, ring of at most 20, cut after a move with no direction"]
  U --> V
  V --> W["CHANGED Links and variants learned from every trail-confirmed room, with counts and last-seen days that fade"]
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
| `services/shattered-maps-core/src/.ai-context`, `src/route/.ai-context` | NEW/edit | index | new folder and exports | 14 |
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
| `docs/shattered-maps/route-guide.md` | NEW | doc | developer doc with the After diagrams | 14 |
| `docs/shattered-maps/user-guide.md` | 161 | `## The map in the game client` | end-user section | 14 |
| `docs/shattered-maps/surfaces.md`, `finding-and-browsing.md` | 78, 27 | game-client window sections | route panel and Go here | 14 |
| `docs/game-client.md` | 84 | Game > Map entry | one sentence and link | 14 |
| `docs/game/emergency-stop.md` | 29, 50 | the sender table and the `senderClasses.test.ts` line | add Route Guide as a job | 14 |
| `docs/game/questbot.md`, `docs/scripting/plugins.md` | 3, 678 | intro; `## Quest Bot` | note that the Taskmaster line is also read by Route Guide; a Route Guide section | 14 |
| `.ai-context` of `features/worldmap/`, `features/worldmap/route/` (new), `components/`, `core-plugins/`, `docs/shattered-maps/` | edit/NEW | index | entries that carry context the code cannot | 14 |
| `services/shattered-maps-core/src/locate/locator.ts` | 19-109, 111-118, 193-210, 221-268 | rule constants; `exitFit`; `result`; `locate` | rules become an injected `LocatorRules` with today's values as the default (no behaviour change); then exit fit that knows the room's trusted variants, trust of a unique room, weight-based sure with a pruned tail, the trail state and the re-anchor call, description variants | 9, 10, 11, 12, 13 |
| `services/shattered-maps-core/src/locate/fingerprint.ts` (+ test) | NEW | hashes | one 32-bit text hash, an exit bitmask, a view fingerprint (title, exit mask, whole description, description prefix) | 10 |
| `services/shattered-maps-core/src/locate/trail.ts` (+ test) | NEW | trail | ring of the last arrivals, the capped forward re-anchor with a mismatch allowance, the backward pin | 12 |
| `services/shattered-maps-core/src/locate/replay.ts` | 25-56, 135-176, 260-330 | `ReplayReport`, `createLocatorReplay`, `room()` | per-area and odd/even-day counters (counts only), injected rules, the trail and variants simulated as the client does, the client's rule for a changed view | 9, 10-13 |
| `services/shattered-maps-core/scripts/replay-locator.mjs` | 21-39, 78-85 | `parseArgs`, `main` | `--areas`, `--rules` and a table output | 9 |
| `services/shattered-maps-core/scripts/measure-sameness.mjs` (+ test) | NEW | static check | per area: rooms, look-alike share by tier, and the share of walks pinned at each trail length; the table the depth rule reads | 9 |
| `services/shattered-maps-core/src/locate/cases.json`, `cases.test.ts`, `locator.test.ts`, `replay.test.ts` | edit | shared cases | additive cases for each rule; existing cases stay green | 10-13 |
| `scripts/check-locator-parity.mjs`, `scripts/check-locator-parity.test.mjs` | 18 | `export const FILES = ['locator.ts', 'roomText.ts', 'cases.json']` | add `fingerprint.ts` and `trail.ts` and the import rewrite for them; the phone's copy is written in the sibling repo, which the owner commits | 10, 12 |
| `apps/game-client/src/features/worldmap/session.ts` | 89-110, 243-250, 303-326 | `indexOf`, `learn`, the `locate` call | per-area memo of fingerprints and look-alike share, the variants lookup, the trail depth for the area, learning from trail-confirmed rooms | 10, 12, 13 |
| `apps/game-client/src/features/worldmap/position/positionService.ts` | 130-157 | `arrive` | the printed description of this arrival is compared with the last one; a different one counts as a changed view; with arrivals still queued the refinement is skipped | 10, 12 |
| `apps/game-client/src/features/worldmap/position/roomVariants.ts` (+ test) | NEW | store | per world and room: exit and description variants with counts, last days, decay and a cap; versioned record (SETTINGS-07); beside `learnedLinks.ts` and the same `sharedMineKv` | 10, 13 |
| `apps/game-client/src/features/worldmap/position/learnedLinks.ts` | 21-64 | `createLearnedLinks`, `remove` | evidence record `{to, n, last}` read from the old string form too; a contradiction lowers the weight instead of removing | 13 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | 1022-1025 | `Add a room by hand…` button, `<MapBackupSection …>` | a "Forget what the map learned" action beside them, with its confirm and a line saying what it clears | 13 |
| `apps/game-client/src/features/worldmap/position/.ai-context`, `features/worldmap/.ai-context`, `services/shattered-maps-core/src/.ai-context` | edit | index | the rules now measured per area, optional lookups for the phone copy, why variants and the trail are bounded | 10-13 |
| `docs/shattered-maps/surfaces.md`, `log-audit.md`, `verification.md`, `docs/copilot/world-memory.md` | read | names the locator, `replay.ts` or the learned links | checked in Phase 14: each is updated or recorded `checked, still accurate` | 14 |
| `scripts/.ai-context`, `services/shattered-maps-core/scripts/.ai-context` | edit | index | the measuring scripts and the parity script, how each is run | 9, 10 |
| `docs/shattered-maps/locating.md` | 6-20, 34-62 | the workflow diagram, `## The rules` | the new rules, the trail, variants, the measuring commands and the After diagram of W5 | 14 |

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
| C25 | MAPID-02 | a trail or a variant leaves one candidate | confidence is tracked apart from the candidate count; a position confirmed by one weak step or by an unconfirmed variant is not sure and nothing is stored or learned from it; a contradiction lowers confidence and widens the candidates, now from the trail rather than from nothing | Phase 11 and 12 `locator.test.ts` and `trail.test.ts` (deliberately wrong link, a variant seen once) |
| C26 | MAPID-03 | every rule or constant that decides where the player is | each rule change is its own phase step with a replay table: the test areas (Gahboom Hill, Verminasia, Algoron Threadworks, The Spirit World) and all play, odd and even log days apart, with sure share, wrong "sure" calls and what it costs on general play; a rule that raises sure but raises wrong calls in a look-alike area is not taken | Phases 9 to 13 `test-results.md` tables, harness from Phase 9 |
| C27 | MAPID-08 | exit and description variants and learned links are stored from play | counts and last-seen days on every fact, learning only from a certain identity (a unique match or a trail-confirmed room), weight fades with days, a contradiction lowers and never deletes, a cap per room, the base map data never rewritten | Phase 10 and 13 `roomVariants.test.ts`, `learnedLinks.test.ts` (seasonal, permanent, contradiction, cap) |
| C28 | MAPID-09 | a trail and a re-anchor run per arrival | caps on steps, candidates and counted work units; they run only when the quick answer is not sure; the quick answer is published first; over the cap the quick answer stands; a sure arrival does none of it | Phase 12 `trail.test.ts` (caps, spy on a sure arrival), Phase 13 burst test |
| C29 | PORT-04 | the phone carries a generated copy of the locator | the new core files are in the parity script's file list, the shared `cases.json` runs in both repositories, the check fails when a copy differs, and the files it wrote are listed for the owner to commit in the phone repository | Phase 10 and 12 parity test, Phase 14 check |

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
| E24 | - | the printed description was not read (the text buffer missed it, about 2% of arrivals) or the map room has none (325 of 24,358 rooms) | the rule uses title, exits and the trail; a missing description is never a mismatch; no description variant is learned from that arrival | Phase 10 test |
| E25 | - | the printed description matches no map room of the title (a seasonal text, a rebuilt room) | the description filter does not empty the pool; the trail and exit fit decide; the printed text is counted as a description variant only after the room is confirmed by the trail | Phase 13 test |
| E26 | - | two rooms print the same title, exits and description and have the same surroundings for the whole trail (true symmetry; The Spirit World still has 6% unpinned at 16 steps) | the answer stays "one of N" with equal weights, never a guess, never sure | Phase 12 test with a symmetric fixture |
| E27 | - | the trail crosses an area border, a portal or a no-direction move (follow, flee, recall, darkness) | a no-direction move starts a new trail; a step whose title's rooms are not loaded ends the trail there; links across areas are followed when both areas are loaded | Phase 12 tests |
| E28 | - | a move whose view did not change (a failed move, or an identical neighbour) | the step is kept as "stay or follow", as `KEEP_WEIGHT` does today, and the trail step count does not grow for a failed move | Phase 12 test |
| E29 | - | the room is in a `maze`, `teleport` or `loop` subzone | links are not followed through it (they shuffle); only views are compared there; the trail is cut at the step that enters it | Phase 12 test |
| E30 | - | the published map changes version, or a room is merged or removed | the trail and the in-memory fingerprints are dropped on `reset`; stored variants for a room id the map no longer has are ignored when read and dropped when written | Phase 10 and 13 tests |
| E31 | - | the variants store cannot be read, written or is full | the map keeps working on the base rules; one fixed `console.warn`, no values; the same fail-safe as the learned links | Phase 10 test |
| E32 | - | the player is in an unmapped room that shares a mapped title (a wrong "unique") | a variant is learned only when the seen exits are a subset or superset of the map's (never a disjoint set), counts only after the same variant is seen on at least two separate days or five times, and fades; one visit changes nothing | Phase 10 and 13 tests |
| E33 | - | two characters see different exit lists for one room (a power reveals a hidden exit) | variants are per world, not per character, so both lists become trusted variants and both are harmless | Phase 10 test with two masks |
| E34 | - | quick movement: many arrivals wait (`MAX_QUEUED` is 20) | refinement is skipped while arrivals are queued and runs on the last one; the quick answer of each is published in order; the queue rule `positionService.ts:21` is unchanged | Phase 12 test with fake timers and a queue |
| E35 | - | the phone's copy of the locator receives the new core without the new lookups | every new lookup and field is optional; the shared `cases.json` pass on both; the parity check passes; the phone keeps today's behaviour for what it does not supply | Phase 10 and 12 parity and cases tests |
| E36 | - | the description is long and differs only after the prefix length | the whole-text fingerprint decides first, the prefix fingerprint is the fallback, as `byDescription` does today | Phase 10 test |

Classifiers not applicable:

- MAPID-01 (baselines): the work records no sightings of room contents; the variants are exit lists and description text of the room itself, kept apart from the map's room data and its baselines.
- MAPID-03 now applies: C26 (the first draft said the locator's rules were not changed).
- RUNLOOP-04 (mobile background): game client only by decision 2.
- PORT-01, 02, 03, 05: the phone's own session, position service and storage are not changed; only the generated locator copy is (PORT-04, C29).
- RUNLOOP-09 (recast of an active effect): no effect is watched or recast.
- RUNLOOP-12 (new run mode in a closed list): the walk is not an `AutoLevelMode`.
- RUNLOOP-13 (a fight the automation did not start): covered by the walk's own fight pause, E-row not needed beyond C4 and the pause test in Phase 5.
- SETTINGS-05 (data-rewriting migration): a new key, no rewrite; SETTINGS-08, 09 (editors over normalised lists): no list editor.
- CMDTPL-01 (stored templates with placeholders): commands are built at send time from fields, never stored with placeholders; CMDTPL-03 (hidden replies): nothing is hidden.
- ANSI-02 (BEL stripped): not in these lines.
- TH-06, 07, 08, 09, 11, 12: no new theme layer, no existing colour replaced, no tuned overlays, a theme-token check is run in Phase 14 on the touched surfaces only, no fixed island, no theme editor window.
- OVERLAY-02: the panels are inside the window, not portaled.
- CONNLIFE-02: nothing learned in a session decides the next one (the gate records are meant to persist).
- LIVESTRM-01: no stream is captured; the detector holds one pending cast.
- CLOUDSYNC-01 to 04, LOCAL-01 to 05: nothing is cloud synced; the feature is production and has no flag.
- UNREAD, PUSH, FILTER, FALLBACK-01 (no snapshot is served), PUBPAGE, SEO, WEBARCH, EXPO, INSET, PORT, STAGED, GOV, PRIVACY, OPTSVC, LOGPIPE, LOGTAIL, AUTOAPPR, ADMIN, TESTENV: the technology is not touched. TESTENV is observed anyway: Playwright runs against the local stack and the DSL dev site.

New classifiers added to the catalog on 2026-12-05 after the owner confirmed them: MAPID-06 (E7), MAPID-07 (E21), RUNLOOP-14 (E16). The other plan-specific rows stay `-` because they are quirks of this feature, not categories of mistake. Added on 2026-12-06 after the owner confirmed them: MAPID-08 (C27, E32) and MAPID-09 (C28, E34). PORT-04 (C29) was already in the catalog.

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
- Locator measuring (Phases 9 to 13): `pnpm --filter @shatteredarchive/shattered-maps-core build`, then `node services/shattered-maps-core/scripts/replay-locator.mjs --logs <game-server log folder> --map <published map folder> --per-area [--areas az-a228,az-a185] [--rules <json>]` and `node services/shattered-maps-core/scripts/measure-sameness.mjs --map <published map folder>`; both print counts only. On the owner's machine the logs are under `C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/game-server` (418 files read 2026-12-06) and the map under `C:/Projects/DSL/Server/Server.Web.Public/wwwroot/data/world-map`. Phone copy: `node scripts/check-locator-parity.mjs [--write]`.
- Screenshots: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` (`withPage`, `saveShowcase`) against the stack the owner already runs, headless, a test character only; scripts live in `<item folder>/playwright/`. Progress shots go to `screenshots/incremental/phase-NN_<name>.png`; Phase 14 adds `screenshots/showcase/showcase_NN_<name>.png`. Never start or stop a dev server or kill a process.

## Phases

### [x] Phase 1 — Pure route search in the shared map package
Goal:        `findRoute` returns the cheapest path between rooms of any map graph under avoid rules, with steps a client can show or send.
Depends on:  nothing
Workflow:    W1 (the search it will serve)

Work
- [x] 1.0 The owner approved three classifiers on 2026-12-05 and they are written: `MAPID-06`, `MAPID-07` in `docs/standards/edge-cases/world-map-identity.md` and `RUNLOOP-14` in `automation-run-loops.md` (Origin: this item's slug). Phase 1 tests prove MAPID-06 and MAPID-07, Phase 6 proves RUNLOOP-14.
- [x] 1.1 `services/shattered-maps-core/src/route/graph.ts`: types `RouteNode { id, areaId, subzoneKind, sector?, z?, edges }`, `RouteEdge { to, dir, cost, door?, kind: 'exit' | 'shortcut', shortcut? }`, `RouteGraph { expand(roomId): Promise<RouteNode | RouteFailure> }`, `RouteOptions` (avoid sectors, avoid areas, avoid subzone kinds, `allowLocked`, `doorCost`, `maxExpanded`), `ROUTE_LIMITS`. The edge and node cost of an exit is 1, an exit with a `door` is 1 plus `doorCost`.
- [x] 1.2 `services/shattered-maps-core/src/route/findRoute.ts`: `findRoute(graph, starts, goals, options, signal?)`, multi-start and multi-goal Dijkstra on a binary heap (no dependency), lazy through `expand`, start and goal rooms exempt from the avoid rules, `unknown-target` and `conflict` links never traversed (the graph builder drops them; the search re-checks), shortcut edges only from a start room, results `{ ok: true, path, cost, expanded }` or `{ ok: false, reason: 'no-route' | 'limit' | 'start-unmapped' | 'error' | 'aborted' }`.
- [x] 1.3 `services/shattered-maps-core/src/route/steps.ts`: `routeSteps(path)` returning `{ from, to, dir, command, door, floorChange, shortcut }` with the command words of `DIR_TO_COMMAND` (`features/movement/classifyMovement.ts:18` for the client; the core keeps its own table of `n ne e se s sw w nw u d`).
- [x] 1.4 `services/shattered-maps-core/src/index.ts:42`: export the route modules after `./locate/replay.js`.
- [x] 1.5 Tests (`src/route/findRoute.test.ts`, `steps.test.ts`): shortest of two paths; multi-start and multi-goal pick the nearest; avoid sector skips a water room and a route exists around; avoid with no way round reports `no-route`; the start in an avoided area still works; a goal in a maze works and a maze on the way is skipped; `locked` blocked, `door` costs more and is flagged; `unknown-target` and `conflict` never used; up and down steps; unknown sector is neutral (C11, RUNLOOP-10); a shortcut only as the first step (E21); a cap gives `limit` not `no-route` (E6); an aborted signal gives `aborted`; steps carry the right command words; a 25,000-room synthetic graph stays inside the expansion cap. Covers C11, E6, E7, E8, E9, E10, E21.
- [x] 1.6 Docs and indexes: none yet, they land in Phase 14 with the feature that uses them (a developer-only module with no user-visible effect on its own).

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md: core build · core tests green · game-client typecheck and tests green (the export changes nothing there) · lint · coverage of the new files · the After diagram of W1 still describes the plan

State on exit: a pure, tested search exists and nothing calls it. The app behaves as before.

### [x] Phase 2 — Reading the map for routing
Goal:        the client can load the rooms a search needs, and knows each area's kingdom and danger flags and gateposts, with every failure visible.
Depends on:  Phase 1
Workflow:    W1, W4 (data)

Work
- [x] 2.1 `features/worldmap/api.ts:99-110, 342-360`: `getAreaLinks(signal)` (`GET {prefix}/area-links`, ids and names only, strict reader in the style of `asRoomArea` at `:235`) and `getAreaMeta(signal)` (`GET /api/agent/areas?limit=5000`: `id`, `name`, `continent`, `flags`, `gateposts` with `name`, `recommendedLevel`, `notes`; a damaged entry is dropped, a damaged answer is `invalid`); both honour `checkFresh`, are cached per site start like the other calls, and answer `offline` and `http` as the others do. The agent route belongs to the DSL site only: the Simulacrum world's prefix answers `unavailable`, not a call.
- [x] 2.2 `features/worldmap/route/areaMeta.ts`: joins agent areas to map areas through area-links (the DSL area id to `mapAreaId`), exposing `kingdomAreas`, `dangerousAreas`, `gateposts(areaId)`; an agent area with no map area is kept out and counted.
- [x] 2.3 `features/worldmap/route/routeGraph.ts`: a `RouteGraph` over a `WorldMapApi`: `expand(roomId)` loads the room's area on first use (`getArea`, 300-room pages already joined), turns links into edges (state, door, `offPage`), finds the area of an off-page target through `index.areaLinks` first and `getRoomArea` when that is ambiguous, restricts loading to a corridor (the areas on the area-level shortest paths plus their neighbours, from `index.areaLinks`) and to `maxAreasLoaded`, and reports `limit` past it.
- [x] 2.4 Tests: `api.test.ts` for both readers (valid, one damaged entry dropped, damaged answer, offline, http 404 for a prefix without them, abort); `areaMeta.test.ts` (join, unmapped kingdom counted, flags decoded); `routeGraph.test.ts` with a fake `WorldMapApi` of three areas (edges, door and state mapping, corridor, cap, a failing load, an aborted call, a version change). Covers E5, E6, E13, E14.
- [x] 2.5 API check: with the local site running, GET `index`, `area/az-a383?limit=300`, `area-links` and `/api/agent/areas?limit=500`, each asked twice, with the origin the game client runs from and a second origin, and with a second query string (`limit=3`): same status and body, `Access-Control-Allow-Origin` on every answer, 483 areas, 191 with gateposts, 12 mapped kingdoms. Recorded in `test-results.md` (C17).
- [x] 2.6 Docs and indexes: none until Phase 14; record that the two new calls are named in `docs/shattered-maps/world-map-api.md` there.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage of the new code · API checks done · doc-impact so far recorded

State on exit: the data layer is complete and tested and nothing in the UI uses it. A site without the agent API gives the unavailable answer, not an error.

### [x] Phase 3 — Destination, options and the route service
Goal:        given a position, a destination and options, one service computes, explains, recomputes and clears a route.
Depends on:  Phases 1, 2
Workflow:    W1

Work
- [x] 3.1 `features/worldmap/route/routeSettings.ts`: key `shatteredarchive:worldmap:route:v1`, fields `avoidWater`, `avoidOceans`, `avoidDangerous`, `avoidMazes` (default on), `avoidKingdoms: string[]` (map area ids), `allowLocked`, `shortcuts`, with a field-by-field validator, an injected storage, `subscribe`, only differences from the defaults written (C16, E22). The water sector set is read from `docs/shattered-maps/terrain.md` (`ocean`, `swim`, `noswim`, `underwater`; `air` is its own option).
- [x] 3.2 `features/worldmap/route/destination.ts`: the destination `{ roomIds, areaId?, label, source: 'map' | 'search' | 'area' | 'quest' | 'tale' }` in memory only, `set`, `clear`, `subscribe`; setting writes no visit (C2).
- [x] 3.3 `features/worldmap/route/routeService.ts`: subscribes to `PositionService` (`onPlaced`, `get`), the destination and the settings; computes with `findRoute` over `routeGraph`; a new destination or position aborts the older search (E12); an arrival off the route recomputes (E11); arrival at a goal clears the destination with an `arrived` state; no route runs the search again with each avoid option lifted and reports the first that helps (E3); reads and exposes `state: idle | searching | route | tentative | arrived | no-route | limit | error | unavailable` with the steps; drops cached areas on a new site start and clears a destination whose room is gone (E4); keeps per-world state (E23).
- [x] 3.4 `features/worldmap/useWorldMap.ts:68-78`: `sharedRouteService()` and `useRoute()` beside `sharedPositionService`; the reset helper clears it.
- [x] 3.5 Tests: settings (defaults not frozen, equality by field, a dropped key resets, an emptied kingdom list kept, an unknown area id dropped, a damaged value falls back with one `console.warn` and no values; C16, E22); destination store; route service with a fake position service and fake graph: sure start gives a route, ambiguous start gives a tentative route and the I-am-here hint, unmapped and unavailable give their states, start equals goal, no route names the blocking option, off-route recompute, a newer destination wins, one arrival makes one recompute (C14), a new site start recomputes, a missing destination room is cleared. Covers C1, C14, C16, E1 to E4, E11, E12, E22, E23.
- [x] 3.6 Docs and indexes: none until Phase 14.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage of the new code · doc-impact so far recorded · the After diagram of W1 matches the service's states

State on exit: a service computes routes and nothing shows them. No visible change.

### [x] Phase 4 — Guidance in the map window
Goal:        the player sets a destination in the window, sees the route on the picture and the next step, and chooses what to avoid.
Depends on:  Phase 3
Workflow:    W1

Work
- [x] 4.1 `components/WorldMapWindow.tsx:249`: `panelOpen` gains `'route'` and `'routeSettings'`; `:951-972` mounts `MapRoutePanel` and `MapRouteSettings`; a route button joins the toolbar beside the legend button (`:937-948`).
- [x] 4.2 `components/WorldMapWindow.tsx:316-332, 428-475`: after the SVG is set, a layout effect marks the route's rooms with `data-route` and draws one polyline through their centres (`roomPoint`, `:362`), on the drawn floor only; the destination is ringed; no pointer events on the overlay (C20); the picture keeps its place (POINTER-04). The renderer in `services/shattered-maps-core/src/render.ts` is not changed.
- [x] 4.3 `components/MapRoutePanel.tsx` and `styles/MapRoutePanel.module.scss`: destination line with clear, state text for every `routeService` state, next step ("n, 12 left"), steps list (directions only for rooms the fog hides, C2), door and floor flags, the avoid options in force as chips; scrolls inside the panel (C22); `aria-*` for state (C23).
- [x] 4.4 `components/MapRouteSettings.tsx` and its scss: the avoid options, the kingdom multi-select (only mapped kingdoms, E13), the locked-door switch; says plainly when kingdoms and dangerous areas are unavailable (E14); the gate and tale toggles arrive in their phases.
- [x] 4.5 Entry points: `MapRoomSearch.tsx:20-32, 120` a Go here per match and for the whole area (the destination is built from the matches already held, C3); `WorldMapWindow.tsx:602` a clicked room offers Set destination; `MapAreaPicker.tsx` offers Go to this area; area destinations use every room of the area as a goal and the nearest wins.
- [x] 4.6 `MapLegend.tsx:72` (route line, destination ring) and `MapHelp.tsx:90` (a Route section).
- [x] 4.7 Tests: `MapRoutePanel.test.tsx` (each state, steps, fog hides titles, clear), `MapRouteSettings.test.tsx` (persists, kingdom list, unavailable text), `WorldMapWindow.route.test.tsx` (drawing marks the tiles, a click still reaches a tile, the view does not move, no visit written), `MapRoomSearch` Go here with the only match on page 2 (C3), `MapAreaPicker` Go to area. States by `aria-*` and `data-*` (C23). Covers C2, C3, C20, C22, C23.
- [x] 4.8 UI check: Playwright script `playwright/route-guide-window.mjs` on the dev stack with a test character (headless): open the map, set a destination from search, assert the route group and the next step text, open settings; shots `phase-04_route-drawn.png`, `phase-04_route-settings.png` in two themes and at the smallest window size (C21, C22). The rooms, areas and the character are named by placeholders in any text saved. Done 2026-12-06 against the rebuilt client (see A5): 36/36 checks, shots looked at; also `phase-04_route-line*.png` (panel closed).
- [x] 4.9 Docs and indexes: none until Phase 14.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · UI checks done · doc-impact so far recorded · the After diagram of W1 matches what is drawn

State on exit: guidance works end to end in guide mode for a destination set by hand. Auto-enable, walking and shortcuts do not exist.

### [x] Phase 4a — Route window: detached, compact, one click to route (A6)
Goal:        the steps live in their own window that moves and resizes anywhere in the client and is independent of the map window, shows the next step big with the rest folded, and a destination is set with one Route button at its bottom for the room selected on the map.
Depends on:  Phase 4
Workflow:    W1 (the way a destination is chosen and shown)

Work
- [x] 4a.1 `features/worldmap/route/routeWindow.ts` (new): the open state of the route window as a small shared store (`get`, `subscribe`, `open`, `close`, `toggle`) and a `useRouteWindowOpen()` hook; `features/worldmap/route/candidate.ts` (new): the room or area the map window has selected as a possible destination for the world shown (`{label, kind, build}`, `set`, `clear`, `get`, `subscribe`, `useRouteCandidate()`); the map publishes it, the route window reads it.
- [x] 4a.2 `components/RouteWindow.tsx` (new): a floating window like the other client windows (`useFloatingPanel`: header drag, corner resize, kept inside the viewport and remembered under `shatteredarchive:routewindow:v1`; `useWindowLayer`: front on press, Escape closes the options first, then the window). Header: title, route options, close. Body: the compact route (4a.3) or the options screen. Footer at the bottom: the selected room or area by name and one **Route** button (Phase 5 adds **Walk** beside it), and Clear while a destination is set. Fog: the rooms it may name are the account's visited rooms (`useVisited`) plus the rooms the player has already passed on the route; with fog off, all.
- [x] 4a.3 `components/MapRoutePanel.tsx`: becomes the compact body without its own chrome: the destination and the next step big ("south to X · 12 steps left"), one note per ignored option, and one fold-out "Steps (N)" (`aria-expanded`) holding the step list (one short line each, the next one marked), the areas crossed and the option chips. Closed by default; a one-line-tall window still shows the next step.
- [x] 4a.4 `components/WorldMapWindow.tsx`: the route panel and route options panel are no longer panels of the map (`'route'` and `'routeOptions'` removed); the toolbar Route button toggles the route window and shows it open (`data-active`); `goTo` (search Go, area-list Go) sets the destination and opens the route window; the status line loses **Go here** and **Go to this area** (it keeps Description and I am here); the selected room (or, viewing an area with no room selected, that area) is published as the candidate and cleared when the map closes or nothing is selected. The line and ring on the picture stay.
- [x] 4a.5 `pages/MainContainer.tsx`: mounts the route window (lazy, with its boundary) while its store says open, so it stays when the map is closed; `components/MainMenuBar.tsx`: a **Route…** entry beside **Map…**.
- [x] 4a.6 Tests: `routeWindow.test.ts`, `candidate.test.ts`, `RouteWindow.test.tsx` (the compact body in every state, the fold-out, Route with and without a candidate, Clear, options and back, Escape order, close, drag and resize geometry kept inside the viewport and remembered, fog names), `MapRoutePanel.test.tsx` (rewritten for the compact body), `WorldMapWindow.route.test.tsx` (the candidate follows the selection, the toolbar button opens and closes the route window, no Go here in the status line, search Go opens the window), `MainContainer` and menu tests for the new entry; the Phase 4 edge cases C2, C20, C22, C23, E13 and E14 keep their tests, moved where the code moved.
- [x] 4a.7 UI check: `playwright/route-guide-window.mjs` updated: select a room on the map, press Route in the route window, move the route window by its header and resize it, fold out the steps, close the map and see the route window stay; shots `phase-04a_route-window*.png` in two themes and at its smallest size; the map's own status line has no Go here (C21, C22).
- [x] 4a.8 Docs and indexes: `.annotated` of `components/` and `styles/`, `.ai-context` of `worldmap/`; the help text (`MapHelp`) describes the route window; developer and end-user pages stay in Phase 14.

Sign-off
- [x] 4a.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage of new code · UI check done · doc-impact 0 unresolved · the After diagram of W1 matches what is built

State on exit: a destination is chosen with one click on a room and one on Route (or one on a search or list Go); the route is read in a window the player places where they like. Walking, auto-enable and shortcuts do not exist yet.

### [x] Phase 4b — Map continuity: the route stands out, the edges reach further (A7)
Goal:        while a route is active its rooms are coloured and the rest of the picture is dimmed, and the rooms past an area's edge reach further (named, dimmed), with the route's own path kept through the next zones.
Depends on:  Phase 4a
Workflow:    W1

Work
- [x] 4b.1 `components/WorldMapWindow.tsx` (the route effect) and `styles/WorldMapWindow.module.scss`: while the picture has rooms on the route, the stage carries `data-route-active`; the route's rooms get a colour fill, every other tile, the links between them and their names are dimmed (tiles and links more than names, so names stay readable); nothing is dimmed when no drawn room is on the route, and the dimming goes with the route (the marks are redone on every route change, so a player who wanders off sees the corrected route). Never changes the view (POINTER-04).
- [x] 4b.2 `services/shattered-maps-core/src/render.ts`: a view option `beyondDepth` (rooms drawn past the first one beyond the edge; default 2 = today's picture, at most 6); every further room is named under its tile like the first one, and the cell check keeps names clear of tiles (the further rooms take a free cell or the chain stops, as now). Tests in `render.options.test.ts` or a new `render.beyond.test.ts`: depth honoured and capped, names present, a taken cell stops the chain, default unchanged.
- [x] 4b.3 `features/worldmap/route/` (a pure helper, `routeBeyond.ts`) and the window: while a route is active, an exit that leaves the drawn area and is on the route gets a `next` chain made from the route's own steps (direction and title, up to 6 rooms, stopping where the route comes back into the drawn area); the rest of the picture keeps the site's chain. A room fog of war hides is not named (C2); the chain keeps its direction and leaves the title empty-safe. Tests: the chain follows the route, stops on return, respects fog, falls back to the site's chain with no route, and a route that leaves by an exit with no landing room draws nothing extra.
- [x] 4b.4 `C:/Projects/DSL/Server/Server.Dsl/AgentApi/WorldMapApi.cs:302`: `BeyondFurther` from 2 to 4 (the answer grows by up to two entries per off-area exit; the client already ignores entries it cannot read); the C# tests that assert the count change with it; deploy with `Server/deploy-local.ps1` and check the real answer. The window asks for `beyondDepth` 4 by default.
- [x] 4b.5 Tests: `WorldMapWindow.route.test.tsx` (route active marks the stage and dims the others, nothing dimmed with no route room on the floor, un-dimmed when the route goes, route chain handed to the renderer); the Phase 4 edge cases keep their tests.
- [x] 4b.6 UI check: `playwright/route-guide-window.mjs`: a route that crosses an area edge shows the dimmed path with names past the edge, and the dimmed off-route rooms; shots `phase-04b_route-dimmed*.png` (two themes) looked at, with a picture of an edge with many off-area links (the names not covered, C21).
- [x] 4b.7 Docs and indexes: `.annotated` of `components/` and the core folder, `.ai-context` of `worldmap/`; `MapHelp` and `MapLegend` say what the dimming and the faded rooms past the edge mean; the developer doc entries land in Phase 14.

Sign-off
- [x] 4b.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of game-client, shattered-maps-core and the C# map API tests · coverage of new code · API check of the real `beyond` answer · UI check done · doc-impact 0 unresolved · the After diagram of W1 matches what is built

State on exit: the route is easy to see, and an area's edges show more of what lies beyond.

### [x] Phase 5 — Walk it for me
Goal:        a Walk button moves the character along the route one step at a time and stops at once for the emergency stop, a fight, a door, a drop or doubt about the position.
Depends on:  Phase 4
Workflow:    W2

Work
- [x] 5.1 amended: see A9. `features/plugins/core-plugins/route-guide.plugin.ts`: `createRouteGuidePlugin()` with manifest and a config schema (pace is fixed, none exposed), `onEnable` subscribes (keys `route-guide::<purpose>`, C13) to `sharedRouteService`, the position service and `game:remote-server:close`, and returns the unsubscribe; `start()` refuses unless `mayStartAutomation()`, a character is in the game (C24), the location is `sure` and not tentative (C1), the player is not fighting (`CharDataAncillary.isFighting`, `hooks/useCharData.ts:22`), and the first step is not a door or a shortcut; one move command per step through `api.sendCommand`, then waits for the position service's placed arrival (C12), checks it is the expected room, continues or recomputes; the wait is sliced and longer than the lag it queued (C4, C5); a timeout pauses with a visible line, never errors; one move in flight and no resend (C6); a door ahead stops it with "door ahead: open it, then Walk again" (E8); a fight, a drop (C7), an unsure position or a new destination stops it with one line saying why.
- [x] 5.2 amended: see A9. `onEmergencyStop` returns `'route guide'` when it was walking and clears timers, the waiting state and the pending arrival (C9); the Walk and Stop buttons call the plugin's own methods and never the typed matcher (C10).
- [x] 5.3 amended: see A9. `features/plugins/registry.ts:19, 115-118`: import and register `route-guide`, enabled by default off (the player opts in by using Walk; the plugin only reacts to the button).
- [x] 5.4 amended: see A9. `core-plugins/senderClasses.test.ts:12-25`: `'route-guide': ['job']`.
- [x] 5.5 amended: see A9. `MapRoutePanel.tsx`: the Walk and Stop buttons, disabled with a reason when the plugin refuses; walking state shown.
- [x] 5.6 amended: see A9. Tests (`route-guide.plugin.test.ts`, `senderClasses.test.ts`, `MapRoutePanel.walk.test.tsx`): the sender test passes only with the declaration and a stopper; a walk sends exactly one command per arrival and in order; an arrival off the route recomputes and continues; both message orders give the same decision (C12); timeouts pause and resume with the remaining time, Stop ends a long wait within a second of fake time (C4, C5); no resend (C6); a close ends it and no timer sends afterwards (C7); a late arrival and each restart line after Stop send nothing (C9); the emergency stop stops it and a hold keeps Walk off (C8); a fight, a door, an unsure position and the main menu refuse (C1, C24); the typed matcher is never run by the buttons (C10); a default-key listener keeps receiving every event (C13). Covers C1, C4 to C10, C12, C13, C24, E8.
- [x] 5.7 UI check: Playwright against the Simulacrum or the dev stack with a throwaway test character (never the production game): Walk along a two-room route, then Stop; shots `phase-05_walking.png`, `phase-05_stopped.png`; the emergency stop line typed mid-walk ends it (script like `.ai-plans-completed/2026-11-27_automation-emergency-stop/playwright/emergency-stop-clears-game-stack.mjs`). deferred if no test character is available: the unit tests above stand, and the owner is asked to run it (see the Phase 14 deferred box).
- [x] 5.8 Docs and indexes: none until Phase 14.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages (including `senderClasses.test.ts`) · coverage · UI check done or deferred with its box · doc-impact so far recorded · the After diagram of W2 matches the plugin

State on exit: Walk works for a hand-set destination. Nothing starts it but the button.

### [x] Phase 6 — Guide me for the Royal Taskmaster's quests
Goal:        a Taskmaster quest line sets the destination automatically when the player has turned that on, and never starts a walk.
Depends on:  Phases 4, 5
Workflow:    W3

Work
- [x] 6.1 `features/worldmap/route/questLine.ts`: `parseQuestLine(line)` strips ANSI and `{x` colour codes, then reads `Look in the general vicinity of <AREA> for <ROOM>!` from a speaker line (the area keeps its apostrophes and inner colour switches; C18). The real shape (from the 2026-11 game logs, scrubbed): `The Royal Taskmaster of <kingdom> says '<colour>Look in the general vicinity of <area> for <room>!'`.
- [x] 6.2 amended: see A9 and A11. `route-guide.plugin.ts`: a line listener (key `route-guide::quest-line`) that, when the setting `guideQuests` is on, resolves the area by exact name through the map index (area names are unique today, 392 of 392) and sets the destination to every room of that title in the area (E15); an unknown area shows one notice and sets nothing. It never calls `start()` (E16, RUNLOOP-14). `questbot.plugin.ts` is not changed.
- [x] 6.3 `routeSettings.ts` and `MapRouteSettings.tsx`: `guideQuests` (default off) with one line of text saying it only shows the way.
- [x] 6.4 Tests: parser on the real shape, on an apostrophe name, on a colour switch inside the name, on a non-quest line, and on a room title with several matches; the plugin sets the destination for a known area and not for an unknown one; with the setting off nothing happens; with it on and the quest bot's own lines present nothing is sent (E16); a default-key listener keeps receiving lines (C13). Covers C13, C18, E15, E16.
- [x] 6.5 API check: `GET /api/world-map/search?q=A Hallway within Algoron` returns the 14 rooms of one title (`az-a383` among them); the parser's result for the sample line resolves to that area (recorded; the sample area and room are game data, no character name).
- [x] 6.6 UI check: Playwright feeds the sample line through the page's game-text path on the dev stack (a test character), shot `phase-06_quest-destination.png` showing the destination and the route from a start in another area.
- [x] 6.7 Docs and indexes: none until Phase 14.

Sign-off
- [x] 6.S (2026-12-06) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · API and UI checks done · doc-impact so far recorded · the After diagram of W3 (quest half) matches

State on exit: quest guidance works behind a setting that is off by default.

### [x] Phase 6b — The site says which areas a route crosses (A12)
Goal:        a route to any place the published map connects is found and is the shortest, downloading only the areas it crosses.
Depends on:  Phases 2, 3
Workflow:    W1 (the search step)

Work
- [x] 6b.1 `C:/Projects/DSL/Server/Server.Dsl/AgentApi/WorldMapApi.cs`: `RouteAreas(from, to | toArea, avoid sectors, subzone kinds and areas, locked)` over the room index it already builds, with the rules of core `route/findRoute.ts` (unsure links and locked doors not used, a door costs 3 more, avoided rooms not crossed, the start's own area, sector and kind and the goal's areas exempt). Answers `{ versionId, found, cost, areas }`.
- [x] 6b.2 `Server.Web.Public/Controllers/WorldMapControllerBase.cs`: `GET {prefix}/route-areas`, varying the response cache by the query.
- [x] 6b.3 C# tests (`Server.Dsl.Tests/WorldMapRouteAreasTests.cs`): each rule, both destination forms, no way, unknown rooms, bad input, no published map.
- [x] 6b.4 Client: `api.ts` `getRouteAreas` (optional method, strict reader), forwarded by `withLayer`; the site's "no way" is not trusted when the player has rooms of their own.
- [x] 6b.5 `route/routeService.ts`: search the areas the site names; a site without the call (or a disagreement) searches as before; "no way" names the blocking option by asking the site, loading no area.
- [x] 6b.6 Tests of 6b.4 and 6b.5, every branch.
- [x] 6b.7 API check against the local site after `deploy-local.ps1`, and the quest-place measurement of A12 repeated with the real route service.
- [x] 6b.8 UI check: a long route from the quest master's room that failed before, shot `phase-06b_long-route.png`.
- [x] 6b.9 Docs and indexes: the folder indexes; the developer doc in Phase 14.

Sign-off
- [x] 6b.S (2026-12-06) Exit gate verified and recorded in test-results.md: client build · typecheck · lint · all tests · coverage · C# world-map tests · API and UI checks · doc-impact 0 unresolved

State on exit: long routes work against a site that has the call; against one that does not, the client behaves as before.

### [x] Phase 7 — Mapped tales
Goal:        the owner's list of mapped tales exists, the player can follow one step by step, and the tale setting advances the destination.
Depends on:  Phases 4, 6
Workflow:    W3

Work
- [x] 7.1 Ask the owner (AskUserQuestion) for the fields of a tale entry only if the seed below is not enough; otherwise proceed. `features/worldmap/route/mappedTales.ts`: `MAPPED_TALES: readonly Tale[]` with `{ id, title, place, status: 'mapped' | 'partial' | 'not-mapped', steps: { label, areaName, roomTitle? }[] }`, seeded with the 14 pages of the tales guide (`Server.Dsl/Books/WickedOdiesTales.cs`, titles read 2026-12-05; 12 name a place, two do not), every one `not-mapped` with no steps until the owner marks it.
- [x] 7.2 amended: see A13. `features/worldmap/route/taleGuide.ts`: current tale and step, `start(taleId)`, advance on arrival at the step's rooms (once; E17), a clean end, a step whose area is not on the map is reported and skipped never guessed; a shape validator the test uses on the shipped list.
- [x] 7.3 amended: see A13. `MapRouteSettings.tsx` and `MapRoutePanel.tsx`: a Tales list showing the mapped tales (status, steps count), "N tales are not mapped yet" for the rest, a Follow button, and the setting `guideTales` (default off) that makes arrival advance the destination automatically; with it off the player presses Next step.
- [x] 7.4 Tests: the shipped list passes its shape check (unique ids, known statuses, a mapped tale has steps); advance on arrival, only once; Next step by hand; a tale with an unmapped area stops with a notice; a list with zero mapped tales shows the "not mapped yet" count. Covers E17.
- [ ] 7.5 deferred (owner): which tales are mapped, and their steps, wait for the owner (the list ships all `not-mapped`); recorded in the Phase 14 deferred box. A dev check `node scripts/check-mapped-tales.mjs` is not added: the shape test is the check, and the live area-name check is the Phase 14 verification item.
- [x] 7.6 UI check: Playwright with a fixture list (a test-only injected tale) showing the Tales list, following step 1 and the advance; shots `phase-07_tales.png`.
- [x] 7.7 Docs and indexes: none until Phase 14.

Sign-off
- [x] 7.S (2026-12-07) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · UI check done · doc-impact so far recorded · the After diagram of W3 (tale half) matches

State on exit: the tale machinery works; the shipped list has no mapped tale yet, so the player sees "14 tales are not mapped yet" until the owner marks some.

### [x] Phase 8 — Gate, portal and nexus shortcuts
Goal:        a character that has successfully gone to a gatepost by gate, portal or nexus is offered that shortcut as the first step of a route, and the player can use or avoid shortcuts.
Depends on:  Phases 3, 5
Workflow:    W4

Work
- [x] 8.1 amended: see A14. `features/worldmap/route/gateRecords.ts`: per world and per character (`currentScope`, `fog/identity.ts:54`, read when the event arrives, C24) records `{ spell: 'gate' | 'portal' | 'nexus', gatepostName, areaId, landingRoomIds, at }` in the local store (`sharedMineKv`, `mine/shared.ts:17`); validated on read, extra fields kept (SETTINGS-07), at most one record per spell and gatepost, `forget(record)`; never logged, never synced (C19).
- [x] 8.2 amended: see A9 and A14. `features/worldmap/route/gateDetect.ts`: listens (key `route-guide::gate`) to `shatteredarchive:send-command`, which carries typed and automatic commands alike (`pluginHost.ts:167`, `emergencyStop/typedInputOnly.test.ts:34`); a send matching `cast gate|portal|nexus <words>` (quotes and abbreviations as the game takes them) or `enter portal` / `enter nexus` after a portal was cast holds one pending cast; the next `located` arrival within a window that lands in a different area, or far from the last room, completes it when that area lists a gatepost whose words contain the typed words (E18); otherwise nothing is recorded. Success is read from where the character arrives, not from game text, because no gate success line exists in the owner's logs (the 2026 logs hold no completed cast).
- [x] 8.3 amended: see A14. `routeService.ts`: when `shortcuts` is on, adds shortcut edges from the start rooms only (E21) to each recorded landing room, costed by a constant (`SHORTCUT_COST`), allowed for Gate only when the gatepost's recommended level is at most the character's level plus 3 (`getLevelProgress()`, `charData/levelProgressStore.ts:200`; E19); a failed shortcut is excluded for that destination (E20); the avoid rules do not apply to the shortcut's landing but do to the rest.
- [x] 8.4 amended: see A9 and A14. `route-guide.plugin.ts`: Walk sends a shortcut as its own step through one raw send path that keeps the typed words byte for byte, refuses a line break and a missing connection and is queued with the other sends (C15), then waits for the arrival like a move; a failure pauses with the reason (E20).
- [x] 8.5 amended: see A14. `MapRouteSettings.tsx`: the Shortcuts switch (default on, only effective when there is a record), a list "Gateposts I have used" (spell, name, area, level rule) with Forget, and a line saying how a gatepost is learned; `MapRoutePanel.tsx` shows a shortcut step as "cast gate <words> (you have used this)".
- [x] 8.6 amended: see A14. Tests: detector (a gate cast then an arrival in an area that lists the gatepost records one; two matching gateposts or none records nothing; a cast with no arrival expires; an arrival that is a normal move records nothing; typed and automatic sends both count; a default-key listener keeps receiving, C13); records (round trip, damaged row dropped, a later field kept, per character scope, forget); route service (a shortcut used only as the first step, level table for gate and portal and nexus, `shortcuts` off hides it, a failed shortcut leaves the route on foot, E19 to E21); the raw send path (spacing, case, a `;`, a line break refused; C15); no console output carries the name or a record (C19). Covers C13, C15, C19, E18 to E21.
- [x] 8.7 amended: see A14. UI check: Playwright with an injected record and a start in another area: the route's first step is the shortcut, turning Shortcuts off gives the route on foot; shots `phase-08_shortcut.png`, `phase-08_shortcuts-off.png`.
- [x] 8.8 amended: see A14. Docs and indexes: none until Phase 14.

Sign-off
- [x] 8.S (2026-12-07) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · UI check done · doc-impact so far recorded · the After diagram of W4 matches the detector and service

State on exit: shortcuts work from records; a character with no record sees none. The first live success lines are the owner's to verify (Phase 14 deferred box).

### [x] Phase 9 — Measure the locator by area (no behaviour change)
Goal:        the replay and a static check report how the locator does in each area, on odd and even log days apart, so every later rule is chosen by numbers and the trail length by area is read from a table.
Depends on:  nothing (Phases 9 to 13 are independent of Phases 1 to 8 and may be built first)
Workflow:    W5 (the measuring harness)

Work
- [x] 9.1 `services/shattered-maps-core/src/locate/locator.ts:84-109`: the rule constants become one `LocatorRules` object with `DEFAULT_RULES` holding today's values; `locate(state, view, matches, lookups, rules = DEFAULT_RULES)` reads it; the old exported constants stay as aliases so no importer breaks. No behaviour change.
- [x] 9.2 `locate/replay.ts:25-56, 135-176, 260-330`: `createLocatorReplay(map, { targets, onView, rules })` and a report that adds `areas` (keyed by area id, counts only: arrivals, described, one candidate, sure, contradicted, checkable and wrong sure calls) each with an `odd` and an `even` day half; an arrival belongs to the area of its sure room, else to the only area among its matches. The replay mirrors the position service on one rule (a printed description that differs from the previous one is a changed view) behind a `descriptionChanges` option that is off by default, so today's report is reproduced exactly.
- [x] 9.3 `scripts/replay-locator.mjs:21-39, 78-85`: `--areas <id,id>`, `--per-area` (a table of counts and percentages, names from the manifest) and `--rules <json file>` (a partial `LocatorRules`); the default output stays the same JSON.
- [x] 9.4 `scripts/measure-sameness.mjs`: static, on a published map folder, per area: live rooms, rooms without a description, rooms that share their title and exits, rooms that also share the first 100 characters of the description, rooms that also share the surroundings; and the share of seeded random walks over the map's own links whose trail of length 0, 1, 2, 4, 8, 12, 16, 20 is matched by exactly one room. Prints counts and percentages only, with the seed and walk count it used.
- [x] 9.5 Tests: `locator.test.ts` (the default rules give today's answers on every existing case; a rules object with `UNSETTLED_TRUST_CAP` 1 changes the answer of the case that depends on it), `replay.test.ts` (per-area counts on a hand-made map and log, odd and even days split, an off-map area counted nowhere, `descriptionChanges` off reproduces the old report byte for byte and on counts the extra changed view), `replay-locator.test.mjs` (the three flags and a bad `--rules` file), `measure-sameness.test.mjs` (a map of two identical rooms, one unique room and a symmetric ring gives the known shares and a pin curve that rises). Covers C26 (harness), E24.
- [x] 9.6 Baseline recorded in `test-results.md` (counts only): all play, the four test areas (Gahboom Hill, Verminasia, Algoron Threadworks, The Spirit World) and the ten areas with the highest look-alike share, odd and even days apart, from the map and logs on the owner's machine; with the static table. The figures read on 2026-12-06 are the reference: 79,625 arrivals on the map, 51,119 sure, 121 of 28,153 checkable sure calls wrong; Gahboom Hill 28.4% sure; Verminasia 64.8%; Algoron Threadworks 77.2%; The Spirit World 57.7%. The depth rule for Phase 12 is written here as a table from the static curve (share of look-alikes to trail length), as the starting values below and the owner may change them: under 5% of rooms alike: 4 steps; under 25%: 8; otherwise 16; never more than 20.
- [x] 9.7 Docs and indexes: `services/shattered-maps-core/src/.ai-context` (rules are injected, why the replay mirrors the position service, the measuring commands); the developer doc lands in Phase 14.

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md: core build · core tests green with the existing locator cases unchanged · game-client typecheck and tests green · lint · coverage of the new code · the baseline table recorded · the After diagram of W5 is unchanged by this phase (2026-12-07; amended: see A15)

State on exit: the locator behaves exactly as before; the measuring tools and the baseline exist.

### [x] Phase 10 — Fingerprints, learned exit variants, a different description is a changed view
Goal:        a room that the title and description pin to one map room stays "sure" when the game shows an exit list the map does not list, once that list has been seen before; and a different description after a move counts as a changed view.
Depends on:  Phase 9
Workflow:    W5

Work
- [x] 10.1 `locate/fingerprint.ts` (new): `hashText` (32-bit FNV-1a over the normalized text, `normalizeDescription` as in `locator.ts:120`), `exitMask` (ten bits, `DIRECTIONS` order), `viewFingerprint({ title, mask, description })` returning the whole-text and the first-100-characters hashes (E36); pure, allocation free on the per-arrival path.
- [x] 10.2 `locator.ts:111-118, 221-268`: `LocatorMatch` gains optional `variants?: readonly { mask: number; weight: number }[]` and `LocatorLookups` stays as it is; `exitFit` returns `FIT_EQUAL` when the seen exits equal the room's map exits or one of its variants whose weight is at least `rules.variantTrust`; the unique and inexact paths use it, so a unique room with a trusted variant is sure. A variant counts only when the seen set is a subset or superset of the map's exits, never a disjoint set (E32). The result says when the answer came from a unique match (`kind: 'unique'`, already there) so the caller may learn.
- [x] 10.3 `position/roomVariants.ts` (new): per world, key `variant|<world>|<room>` in `sharedMineKv` (`mine/shared.ts:17`), record `{ v: 1, exits: [{ mask, n, days: string[], last }] }`, `load()` once like `learnedLinks.ts:32`, `get(room)`, `see(room, mask, day)`, `forget()`; counts only on `see`; `weightOf(variant, today)` is the smaller of the sightings and the distinct days, faded by the days since `last` (starting values: half-life 45 days, trusted at weight 2, five variants per room kept); damaged rows dropped on read, extra fields kept (SETTINGS-07); unreadable or full store never stops the map and warns once with no values (E31); the clock is injected.
- [x] 10.4 `session.ts:303-326, 243-250`: the matches handed to `locate` carry `variants` from the store; after a `unique` answer with a printed or unique title, `roomVariants.see(room, mask, today)` records the seen exit set when it differs from the map's (E32, E33); `reset()` and a world change clear the in-memory copies (E30).
- [x] 10.5 `position/positionService.ts:130-157`: the printed description of an arrival is fingerprinted and compared with the last arrival's; a different one makes the arrival `changed` (the movement tracker's own flag is not touched); a repeat with no text still changes nothing (`repeat` at `:137`).
- [x] 10.6 `scripts/check-locator-parity.mjs:18` and its test: `FILES` gains `fingerprint.ts`; `copyOf` rewrites its import like the schema's; run `node scripts/check-locator-parity.mjs --write` and list the phone files it wrote for the owner (E35). `cases.json` gains cases for a unique room with a trusted variant, an untrusted one and a disjoint one; the existing cases are untouched and the phone's runs of `cases.json` stay green with the new optional field absent.
- [x] 10.7 Tests: `fingerprint.test.ts` (same text different spacing and case equal, one word different not equal, the prefix fallback, a description longer than 100 characters that differs only after it, a missing description); `locator.test.ts` (trusted variant gives sure, an untrusted one does not, a disjoint set never counts, a variant on a non-unique pool does not lift trust, default rules unchanged); `roomVariants.test.ts` (round trip, count only on separate days, fades after the half-life, cap drops the lightest, damaged row dropped, a later field kept, an unreadable store never throws, an unknown room id ignored); `session.test.ts` (an arrival whose exits differ is recorded after a unique match and the next one is sure; a non-unique arrival records nothing; two masks both trusted, E33); `positionService.test.ts` (a new description on the same title and exits makes the arrival changed; a prompt repeat with no text does not); parity test. Covers C25, C27, E24, E30, E31, E32, E33, E35, E36.
- [x] 10.8 Replay (C26): the rule candidates (a) variants trusted at weight 2, (b) the same with a unique whole-description match trusted at 0.9 when its exits differ, (c) (a) with the description rule on, are each run with `--per-area` on all logs, odd and even days apart; the table beside the baseline names the chosen one. Accepted when Gahboom Hill and Verminasia sure shares are clearly up, the checkable wrong share on all play is not above 0.43% beyond the odd/even noise, and The Spirit World and Algoron Threadworks do not get worse. What it costs on general play is stated beside what it gains. Reference from the scratch upper bound (every exit difference harmless, description rule on, weight-based sure): Verminasia 64.8 to 95.5%, Gahboom Hill 28.4 to 58.9%; learned variants approach it from below.
- [x] 10.9 Docs and indexes: `features/worldmap/position/` gets a `.ai-context` (the store, the one-owner rule, why variants count only from a certain identity); `features/worldmap/.ai-context`; `services/shattered-maps-core/src/.ai-context`.

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md: core and game-client build · typecheck · lint · all tests of both packages · coverage of the new files · parity check passes and the phone files written are listed · the replay table recorded · the After diagram of W5 matches the behaviour so far

State on exit: the locator knows about trusted exit variants and the changed-description rule; nothing else of W5 After exists yet. The phone's copy is written in the sibling repo, uncommitted.

### [x] Phase 11 — "Sure" from the weights
Goal:        a position is sure when the best room carries nearly all the weight, instead of only when exactly one candidate is left, and the stray tail is dropped.
Depends on:  Phase 10
Workflow:    W5

Work
- [x] 11.1 `locator.ts:193-210` `result()`: `sure` is true when the best room's confidence is at least `SURE_CONFIDENCE` whatever else is listed; candidates whose weight is under `rules.pruneWeight` (starting value 0.02 of the total) are dropped before the weights are normalized in the followed and matched paths; the rooms still listed keep their confidences, so the dots of the likely rest are drawn as today.
- [x] 11.2 `session.ts:243-250, 328-331`: nothing changes in how a sure id is used (`learn`, `sureRoom`); a test pins that a link is learned only for the room that is sure.
- [x] 11.3 `cases.json` (additive), `locator.test.ts`: a 0.98 and a 0.02 split is sure; a 0.9 and a 0.1 split is not; the pruned tail is gone from `rooms`; a contradiction still lowers trust and widens the candidates (C25); equal weights are never sure. Parity `--write` again.
- [x] 11.4 Replay (C26): the rule against the Phase 10 result and the baseline, tables as in 10.8; accepted on the same terms. The scratch figures for this rule with the description rule on (not alone, and without variants) were Algoron Threadworks 77.2 to 85.1%, all play sure 64.2 to 65.8%, checkable wrong 121 to 117; Gahboom Hill barely moved (28.4 to 29.6%), which is why the variants (Phase 10) and the trail (Phase 12) matter more there, and why this rule is judged on its own table.
- [x] 11.5 Docs and indexes: `.ai-context` of `services/shattered-maps-core/src/`.

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md: builds · typecheck · lint · all tests of both packages · coverage · parity check · replay table recorded · W5 After matches so far

State on exit: sure follows the weights. Dots, fog visits and learned links use the same sure id as before.

### [x] Phase 12 — The trail: re-anchor from the rooms moved through
Goal:        when the quick answer is not sure, the last arrivals (what each looked like and how the player moved between them) are matched through the map's links, so the position becomes sure when only one room can be reached that way, and a wrong link or a lost position no longer throws the history away.
Depends on:  Phases 10, 11
Workflow:    W5

Work
- [x] 12.1 `locate/trail.ts` (new, pure): `Trail` is a ring of at most `TRAIL_MAX` (20) steps `{ fingerprint, mask, move, ids }` where `ids` are the rooms of that arrival's title that fit (at most 64); `pushStep`, `cut`; `reanchor(trail, lookups, rules, depth)` runs forward from the earliest step within `depth`: each room that follows its learned or map link for the step's move to a room whose fingerprint fits carries its weight on; one mismatching step per `rules.missEvery` (6) steps is allowed at a cost (the self-healing for a changed room, C27, E25); a step with an unchanged view allows stay or follow (E28); work is counted in link lookups and stops at `rules.maxWork` (starting value 4,000) and the candidates at `rules.maxBeam` (64) so the bound is deterministic (C28); returns the weights at the last step and whether it hit a cap; `pinBack(trail, endRoom, lookups)` walks back through unique predecessors and returns the rooms the earlier steps must have been in.
- [x] 12.2 `locator.ts:221-268`: `LocatorState` gains `trail`; `locate` pushes the step of every arrival that has a move or a changed view, cuts the trail on a no-direction move (E27) and on entering a `maze`, `teleport` or `loop` subzone through `lookups.kindOf?` (E29), and calls `reanchor` only when the quick answer is not sure or was contradicted and the trail holds at least two steps; the refined weights replace the quick ones and, after a contradiction, replace the equal weights of today's `matched` path with the trail's; `LocatorResult` gains optional `refined: boolean` and `capped: boolean`. A sure arrival runs none of this (C28).
- [x] 12.3 `lookups` (all optional, E35): `fingerprint(roomId)`, `kindOf(roomId)`, `depthFor(roomIds)`; `session.ts:89-110` memoizes per loaded area, on first use, each room's fingerprint and mask and the area's look-alike share (rooms sharing title, exits and the first 100 description characters over rooms), O(rooms) once; `depthFor` reads the Phase 9 table (4, 8 or 16, never more than 20).
- [x] 12.4 `positionService.ts:130-157`: with arrivals queued (`queue.length > 0`) the refinement is skipped for the current arrival and runs on the last one of the burst (E34); the quick answer of each is published in order as today.
- [x] 12.5 `session.ts:243-250` `learn`: besides the sure-to-sure link, links between rooms the trail pinned (`pinBack` from a sure end room) are learned and exit variants of pinned rooms are counted, so runs of look-alikes teach the map what a single sure arrival could not (the gotcha in `locating.md`); a pinned room counts as a certain identity for C27 only through `pinBack`, never from a refined weight alone.
- [x] 12.6 `scripts/check-locator-parity.mjs`: `FILES` gains `trail.ts`; `--write`; the shared cases cover the trail with the optional lookups absent (the phone keeps today's behaviour) and present.
- [x] 12.7 Tests: `trail.test.ts` (a corridor of look-alikes pinned by the fourth step; the same trail with one changed room still pinned by the mismatch allowance and not pinned with two; a wrong link makes the result not sure rather than wrong, C25; a symmetric ring stays "one of N" with equal weights, E26; the caps are hit and the answer says `capped` while the quick answer stands, C28; an unchanged-view step allows stay or follow, E28; a no-direction move cuts, E27; a maze subzone cuts, E29; `pinBack` returns the unique predecessors only; determinism for the same input); `locator.test.ts` (a sure arrival calls no re-anchor: a spy on the lookups sees none; a contradiction recovers from the trail instead of equal weights); `session.test.ts` (the memo is built once per area; look-alike share and depth for a fixture; links learned from a pinned run); `positionService.test.ts` (a queue of arrivals refines once, on the last; order of published answers kept). Covers C25, C28, E26 to E29, E34, E35.
- [x] 12.8 Replay (C26): `replay.ts` simulates the trail exactly as the client does (same module); tables as in 10.8 for the test areas and all play, plus `refined` and `capped` counts; accepted on the same terms, and with no area where the capped count is more than a few percent of its arrivals. Reference: on the map's own links, a trail of 4 steps pins 91% of walks in Algoron Threadworks, 97% in Gahboom Hill and 72% in The Spirit World, 8 steps 98%, 99% and 87%; what the logs add is the owner's play.
- [x] 12.9 Docs and indexes: `.ai-context` of `features/worldmap/position/`, `features/worldmap/` and `services/shattered-maps-core/src/` (the trail is bounded and why, optional lookups for the phone copy, what is learned from a pinned run).

Sign-off
- [x] 12.S Exit gate verified and recorded in test-results.md: builds · typecheck · lint · all tests of both packages · coverage of the new files · parity check · replay table recorded · the W5 After matches except description variants and the decay of learned links (Phase 13)

State on exit: ambiguous positions are resolved from the trail inside fixed caps; learning from look-alike runs works; descriptions are still compared as stored.

### [x] Phase 13 — Self-healing: seasonal and permanent changes, evidence on learned links, speed under quick movement
Goal:        a room whose description or exits changed for a season or for good is still found by the trail and then relearned, a learned link is weakened rather than erased by one contradiction, the player can wipe what was learned, and a burst of arrivals in a look-alike area stays quick.
Depends on:  Phases 10, 12
Workflow:    W5

Work
- [x] 13.1 `roomVariants.ts`: description variants beside exit variants, `{ hash, n, days, last }`, the same weight and fade, five per room; `locator.ts` `byDescription` (`:125-133`) counts a room whose trusted description variant equals the printed text as a whole match; when the printed text matches no room of the title (E25) the pool is not emptied and the trail and exit fit decide; the printed text is `see`n as a variant only for a room confirmed by `pinBack` or a unique match (C27, E32).
- [x] 13.2 `learnedLinks.ts:21-64`: evidence rows `{ to, n, last }` are written under a new prefix `learned2|<world>|`; old `learned|` rows are still read, each as one sighting, and are never rewritten (so a revert keeps working, SETTINGS-07); `get` returns a link whose weight is at least trusted; `contradict(from, dir)` lowers the weight and removes the link only when it has faded to nothing; `session.ts:243-250` calls `contradict` where it called `remove`; a link seen many times needs several contradictions on separate days to lose trust, a permanent change replaces it when the new target is seen on separate days (C27).
- [x] 13.3 `WorldMapWindow.tsx:1022-1025`: "Forget what the map learned" beside "Add a room by hand…", asking to confirm and naming what it clears (this world's learned links and room variants; not visits, not your own rooms); `roomVariants.forget()` and `learnedLinks` clear; in-memory copies reset.
- [x] 13.4 Tests: `roomVariants.test.ts` (a seasonal description seen on five days then not for 60 days no longer counts and the base text matches again; a permanent change seen on three separate days wins over the base; one sighting never counts; a one-day burst of five sightings counts as one day for trust; the cap drops the lightest; the base map data is never written), `learnedLinks.test.ts` (old string rows read; a link seen fifty times survives one contradiction at lower weight; a replaced target wins after separate days; fully faded removes), `locator.test.ts` (a changed description pinned by the trail is found and counted; a disjoint exit set still never counts), `session.test.ts` (forget clears both and the next arrival uses the base rules), `WorldMapWindow` test (the action asks to confirm, names what it clears and calls both stores; Escape cancels). Covers C25, C27, E25, E30.
- [x] 13.5 Speed (C28): a Jest burst test through the real `createPositionService` and `createWorldMapSession` with a stub API serving a synthetic area of 350 rooms in which most rooms print the same title and exits (a maze-like grid): 300 arrivals along a seeded walk; asserts the quick answer is published for every arrival in order, the refinement ran on the last of each queued burst only, no arrival used more than `rules.maxWork` work units, and the total CPU time per arrival stays under a generous stated budget (starting value 5 ms on the test machine, written in the test and in `test-results.md`); a second test with the caps lowered to 1 shows the quick answer still stands.
- [x] 13.6 UI check (C20 not affected): Playwright against the owner's running stack with the fake game server (`.ai-plans/active/2026-11-18_world-map-extensions-round-2/playwright/fake-game-server.mjs`) serving a look-alike corridor: walk forty rooms with arrivals 30 ms apart; record the time from each arrival to the dot's position change (p95 and max); the dot never skips a step and ends sure after the trail disambiguates; shots `phase-13_dot-in-look-alike-area.png`, `phase-13_forget-confirm.png`.
- [x] 13.7 Replay (C26): final tables for all play and every test area on the combined rules, odd and even days apart, beside the baseline and each earlier phase; the wrong "sure" share and the capped count stated.
- [x] 13.8 Docs and indexes: `features/worldmap/position/.ai-context`, `components/.ai-context` (the new action).

Sign-off
- [x] 13.S Exit gate verified and recorded in test-results.md: builds · typecheck · lint · all tests of both packages · coverage · parity check · UI check done and the dot timing recorded · burst test green · the After diagram of W5 matches the behaviour as built

State on exit: all of W5 After exists. What is not proved is how it feels on the owner's connection and how it behaves through a real seasonal change; both are owner checks in 14.8.

### [x] Phase 14 — Final checks, documentation and showcase
Goal:        every touched package is green, the documentation and indexes match, and the final screenshots are saved.
Depends on:  Phases 1 to 13
Workflow:    all

Work
- [x] 14.1 Full checks for `@shatteredarchive/shattered-maps-core` and `@shatteredarchive/game-client` with coverage of the new files; `pnpm lint`; `pnpm typecheck`; `pnpm check:local-only`, `check:manifests`, `check:private-names`; a search that lists every file naming the plugin ids or sender classes, each handled; `node scripts/check-locator-parity.mjs` passes and the list of phone files written is in `test-results.md`; the replay tables of Phases 9 to 13 are side by side in one summary.
- [x] 14.2 Developer doc `docs/shattered-maps/route-guide.md`: data sources (the three endpoints), the search and its caps, the settings key, destination sources, the walk and its stop rules, the quest line, the tales list and how the owner marks a tale, gate records and the level rule; the four After diagrams copied from this plan; `docs/shattered-maps/world-map-api.md` names the two calls the client now makes. `docs/shattered-maps/locating.md` gets the new rules (fingerprints, variants, weight-based sure, the trail with its caps, what is learned and how it fades, the measuring commands) and the After diagram of W5 in place of its workflow diagram.
- [x] 14.3 End-user docs: `docs/shattered-maps/user-guide.md:161` section (set a destination, the options, Walk, quest and tale guidance, shortcuts), `MapHelp.tsx` already carries the in-app text (Phase 4) and is read for accuracy; `finding-and-browsing.md:27` and `surfaces.md:78` the Go here and panel; `docs/game-client.md:84` one sentence; `docs/game/emergency-stop.md:29, 50` Route Guide as a job; `docs/game/questbot.md` and `docs/scripting/plugins.md:678` the Taskmaster line is also read by Route Guide.
- [x] 14.4 Indexes: `.ai-context` entries for `features/worldmap/`, the new `features/worldmap/route/`, `components/`, `core-plugins/`, `services/shattered-maps-core/src/` and `src/route/`, `docs/shattered-maps/`, each only with context the code cannot tell (the one-owner rule of the position service, shortcuts only from the start, the walk never auto-starts, why success is read from the arrival, why the trail and variants are bounded and optional for the phone copy).
- [x] 14.5 `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved; each doc hit is updated or recorded `checked, still accurate: <reason>` in `test-results.md`.
- [x] 14.6 Theme check on the touched surfaces only (C21): the two new modules under three themes; `scripts/verify-scss-tokens.mjs` on the new scss.
- [x] 14.7 Showcase screenshots with `saveShowcase`, copied to `screenshots/showcase/`: `showcase_01_route-drawn.png`, `showcase_02_route-settings.png`, `showcase_03_quest-guidance.png`, `showcase_04_shortcut.png`, `showcase_05_walking.png`.
- [ ] 14.8 deferred (owner): live success of Gate, Portal and Nexus in the real game (the detector reads where the character arrives; no completed cast exists in the 2026 logs), a real Walk on a test character, and the owner's marking of which tales are mapped with their steps; and for the position accuracy: playing Gahboom Hill and Verminasia on the real connection to see that the dot is sure more often and never lags, and watching one seasonal room change when it happens (the weights and decay are chosen, not measured, until then). Each stays unticked here until the owner has run it or says it is not needed.

Sign-off
- [x] 14.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of both packages · coverage · API and UI checks done · doc-impact reports 0 unresolved · the After diagrams in the developer doc match the behaviour as built (2026-12-09)

State on exit: the feature and the position accuracy work are complete except the items deferred to the owner in 14.8.

## Risks and rollback

- **Published map gaps.** The graph is as connected as the owner's published map; a gap gives no route or a limit, not a wrong path (E3, E6). The fix is mapping, not this code.
- **Loading cost.** All 392 areas are 3.4 MB of gzip; the corridor and `maxAreasLoaded` keep a normal route to a handful. If real routes hit the cap, the alternative is a published whole-world edge list from the C# site (a C# and publisher change, out of scope here); the cap and the `limit` result make that visible.
- **Gate success is outcome-based.** If the game's arrival after a cast looks like a normal room change, the detector may miss a success (no record, no shortcut: safe) but cannot invent one, because it also requires a matching gatepost in the landing area.
- **Agent API on production.** Kingdoms, dangerous areas and gateposts need `/api/agent/areas`; if production does not serve it, those features say unavailable and the route still works (E14).
- **Walking is automation.** It is opt-in per click, under the emergency stop, never started by a setting (C8, E16).
- **A rule that raises "sure" is wrong in a look-alike area (Phases 10 to 13).** Mitigation: one rule change per step with its own replay table on the test areas and on all play, odd and even log days apart, wrong "sure" calls counted as well as sure (C26); a rule is not taken when wrong calls rise. The wrong-call count is a proxy (a later one-title room the links say the claim cannot have led to), not ground truth: neither the game nor the map has room numbers.
- **The weights and decay are chosen, not measured.** The half-life, the trust threshold and the mismatch allowance are starting values; the owner has not played through a seasonal change or a cataclysm since they were written. A bad value costs accuracy, not safety: variants never rewrite the map and "Forget what the map learned" (13.3) clears them.
- **The phone copy.** The core locator is copied into `shatteredarchive-mobile`; the parity script writes the files and the owner commits them in that repo. All new inputs are optional, so the phone keeps today's behaviour for what it does not supply.
- **Rollback.** Every phase is additive: new folders, one plugin registration, new optional methods on the API client, new panel entries. Reverting removes them; the stored key `shatteredarchive:worldmap:route:v1` and the gate records are inert without the code. The accuracy phases roll back one phase at a time: Phase 9 changes no behaviour; the stored variants (`variant|...`) and the evidence form of learned links (`learned2|...`, 13.2) are separate key prefixes the old code never reads, and the old `learned|` rows are never rewritten, so a revert leaves the old data intact.

## Plan amendments

**A1 (2026-12-06, Phase 1, minor).** Original: `RouteGraph.expand` and `findRoute` take an `AbortSignal`; `expand` answers `RouteNode | RouteFailure`; a failed result carries a message; the avoid rules exempt the start rooms. Built: the core package has no DOM or Node types (its build failed with `Cannot find name 'AbortSignal'`), so both take the structural `RouteSignal { readonly aborted: boolean }` (a real `AbortSignal` fits); `expand` answers `{ ok: true, node } | { ok: false, reason: 'unmapped' | 'error' }`; the failed result has no message (nothing used it); the result also carries `skips` counts (sector, area, subzone, locked, unreliable) so the service can explain a missing route (E3); and the avoid rules exempt the start rooms' own sector, subzone kind and area as well as the start rooms (a player in the water or in a maze must be able to leave it), plus the areas of the goals named in `goalAreas`. Wider impact: Phase 2 builds its graph to this shape; Phase 3 reads `skips`. No behaviour or contract outside the package changes.

**A2 (2026-12-06, Phase 2, minor).** Original: `getAreaMeta` reads `/api/agent/areas?limit=5000`; the graph finds the area of an off-page target through `index.areaLinks` first and `getRoomArea` when ambiguous; the core's `RouteExpansion` has the reasons `unmapped` and `error`. Built: (1) the agent route is paged at 500 (`limit=500` plus `nextOffset`, at most 20 pages) because the site lists 483 areas and caps a page; (2) `getAreaLinks` and `getAreaMeta` are optional methods on `WorldMapApi` (and forwarded by `withLayer`), so every existing fake still typechecks and a client built without them answers `unavailable`; (3) the graph knows a room's area from the loaded area's own list of rooms beyond its exits (by area name) and otherwise asks `getRoomArea`; `index.areaLinks` is used only for the corridor, not to place a room; (4) `RouteExpansion` gained the reason `limit` (graph cap), which `findRoute` turns into its own `limit` result instead of a missing route (E6). Wider impact: Phase 3 reads `graph.stats()`, `lastError()` and `areaOf()`; no contract outside the game client and the core's route types changes.

**A3 (2026-12-06, Phase 3, minor).** Original: `routeSettings.ts` has one key `shatteredarchive:worldmap:route:v1` and the fields `avoidWater`, `avoidOceans`, `avoidDangerous`, `avoidMazes`, `avoidKingdoms`, `allowLocked`, `shortcuts`; the service is built from a position service, a destination and settings; `useRoute()` sits beside `sharedPositionService` at `useWorldMap.ts:68-78`. Built: (1) a field `avoidAir` (default off) because the terrain doc makes air its own option; (2) the DSL keeps the plain key and every other world has `shatteredarchive:worldmap:route:v1:<world>` (E23), and the store keeps keys it does not know when it writes (later phases add `guideQuests` and `guideTales`; SETTINGS-07); (3) the destination store is one per world (`sharedDestination`) and in memory only; (4) the service takes `world`, `position` (only `get` and `onPlaced`), `destination`, `settings`, `api`, `active`, `watchWorld`, `now` and `search` as dependencies, computes only while its world is shown, reads the index and the site's area facts again only after five minutes, and computes at once when it is first bound with a destination already chosen; (5) the state `arrived` carries `sure` (a guess does not clear the destination), `idle` can carry a `notice` (a destination that left the map), and a route carries its own marker `at`; (6) `useRoute()` answers `{ state, setDestination, clearDestination }` and `sharedRouteService(world)` is the one entry point. Wider impact: Phase 4 reads `state`, `setDestination` and `clearDestination`; Phase 6 and 7 add their fields to the settings record without a version change; Phase 8 reads `avoidAreas`, `shortcuts` and the corridor through the same service.

**A4 (2026-12-06, Phase 4, minor).** Original: the panel and the options screen read `useRoute()` and a destination is built in the window; the route summary has steps, rooms and areas; two scss files ("its scss"). Built: (1) `useRoute()` also answers `settings`, `setSettings` and `resetSettings` (the options are the same shared store the service reads), and the window takes the whole value as an optional `route` prop so a test can give a fake; (2) `RouteSummary` carries `titles` (rooms the search loaded; the goal is never one of them) and `areaNames`, and `ClientRouteGraph` has `titleOf`, so the panel can name steps; the panel shows a title only for a room fog lets the player see (C2); (3) `route/destinations.ts` builds a Destination for a clicked room, a search match (or every match held) and a whole area, so the window, the search and the list agree; (4) one stylesheet, `styles/MapRoutePanel.module.scss`, serves the panel and the options (the chrome comes from the window's own); (5) the two new panel kinds are `'route'` and `'routeOptions'`; MapAreaPicker and MapRoomSearch take an optional `onGo`, and a status-line button "Go to this area" covers the continent picture, which has no row to put one on. Wider impact: Phase 5 adds Walk and Stop to `MapRoutePanel`; Phase 6 and 7 add their toggles to `MapRouteSettings`; Phase 8 adds shortcut text to the step text. Two files outside the Edit map changed: `route/routeGraph.ts` and `route/routeService.ts` (Phase 3 files, for the titles).

**A5 (2026-12-06, Phase 4, minor).** Original: 4.8 places the player "with a test character". Built: the script needs no game connection or character: it announces the chosen room with the window event the game's own room tracker sends (`shatteredarchive:room-arrival`), after which "I am here" matches it by name and places the player; "I am here" alone cannot place anyone with no room name known (`positionService.setHere` refuses). The script also saves `phase-04_route-line*.png` with the panel closed, because at the window's default size the panel covers most of the picture and hides the line. The UI check found a layout defect: at the smallest window (300x240, the window's own minimum) a selected room's status line squeezed its sentence to one letter a line; fixed in `styles/WorldMapWindow.module.scss` (`.status` wraps, `.statusText` basis 9rem). The client was rebuilt and deployed to the local Docker stack (experimental compose file, `game-client` service only) at the owner's request; the dev server on :30080 was not used. Wider impact: none on later phases; Phase 5's Walk and Stop buttons join the same panel and must be checked at the smallest window too.

**A6 (2026-12-06, after Phase 4, significant: approved by the user 2026-12-06).** Original: the route and its options are panels inside the map window; a destination is set with Go here in the map's status line, or Go on a search or list row. After using it the owner found it noisy and click-heavy, and the steps panel cannot be moved or resized and takes a lot of room. Decisions (AskUserQuestion): (1) a single click on a room only selects it; **one Route button at the bottom of the route window** sets the destination (the owner's words: "one 'route' or 'walk' option at the bottom of the routing window; walk can be added in the next phase"), so Go here and Go to this area leave the status line; the Go on a search match and on an area row stay, as one click that also opens the route window; (2) the route window is **its own window, independent of the map** (it stays open when the map closes, moves and resizes anywhere in the main client window); (3) **compact**: the next step big, the rest folded. Built as new Phase 4a; Phases 5 to 14 keep their numbers. Wider impact: Phase 5 puts **Walk** beside **Route** in the route window's footer (not in the map); Phases 6 and 7 add their toggles to the route options screen as before (it now opens inside the route window); Phase 8's shortcut text goes into the step text of the compact body; the Phase 4 files `MapRoutePanel.tsx`, `MapRouteSettings.tsx`, `WorldMapWindow.tsx` and `styles/MapRoutePanel.module.scss` change again; two new stores (`routeWindow.ts`, `candidate.ts`) are in-memory only, no storage key except the window's geometry (`shatteredarchive:routewindow:v1`); `pages/MainContainer.tsx` and `components/MainMenuBar.tsx` are outside the original Edit map and now change.

**A7 (2026-12-06, after Phase 4a, significant: approved by the user 2026-12-06).** Original: the picture shows the route as a line and rings and otherwise unchanged; rooms past an area's edge are the site's first room plus at most two on. The owner asked, while watching the map: (1) show a few more rooms into the next zones around the edges, with names not covered, and keep most of the route's path through them, dimmed if need be, for a feel of continuity around areas with many off-area links; (2) while a route is active, emphasise the route's rooms in colour and dim the off-path rooms, the route correcting itself and the colours with it when the player wanders off. Decision (AskUserQuestion): both a client path and a deeper site look-ahead. Built as Phase 4b; Phases 5 to 14 keep their numbers. Scope note: the earlier decision "Game client only" is widened by one constant in the C# map API (`BeyondFurther` 2 to 4, `C:/Projects/DSL/Server/Server.Dsl/AgentApi/WorldMapApi.cs:302`), at the owner's choice; production deploy of it is the owner's. Wider impact: `services/shattered-maps-core/src/render.ts` changes (a new optional view option; the default picture is unchanged, so every consumer of the renderer keeps its output); the site's answer for an area page grows by up to two entries per off-area exit (checked against the paging and size limits in the real answer, 4b.S); Phase 5's Walk follows the same route, which is dimmed-and-coloured by this phase, no change to its steps.

**A8 (2026-12-06, record of Phases 4a and 4b, minor).** Found after those phases were reported. (1) Both sign-offs claim the W1 After diagram matches what is built, but it had not been compared: it still said Go here and "the panel"; corrected now. Original labels: D "NEW Player picks a destination: Go here on a search match, a clicked room or an area, a quest line or a tale step", J "NEW Route drawn on the picture, next step and steps left in the panel", K "NEW Panel says why and which avoid option blocks it". (2) 4a.1 names the hook `useRouteCandidate()`; built as `useCandidate()`. (3) 4a.2 says the route window names visited rooms "plus the rooms the player has already passed on the route"; built as visited rooms only, because a room passed on the route is placed by the map and so recorded as visited. (4) 4b.4 says the window asks `beyondDepth` 4; built as 6 (`ROUTE_BEYOND_DEPTH`), so the route's own path can run further than the site's four rooms. (5) 4b.6 was ticked although the UI script had no route that leaves its area; that was seen once with a throwaway probe (19 rooms past the edge, one of them on the route). The script now has that check and its picture (see the Phase 5 results). (6) 4a.3 says a one-line-tall window still shows the next step, and the smallest-window shot was scrolled and hid that it did not: at 220x100 the "To …" line took the only visible row. Fixed in Phase 5 (a short window drops that line; container query on the window), with a check in the walking script. Wider impact: none beyond the fix in (6).

**A9 (2026-12-06, Phase 5, significant: decided by the user 2026-12-06).** Original: walking is a core plugin `route-guide` (5.1 to 5.4), off by default, and Phases 6 and 8 add the quest line listener, the gate detector and the shortcut send to it. A plugin only runs after the player installs and enables it, and the emergency stop reaches only running plugins, so an off-by-default plugin behind a Walk button could not work. Asked; the user's answer: "This should not be a plugin at all, if it is being built out as a full fledged feature". Built: `features/worldmap/route/routeWalker.ts`, part of the route feature, with its own emergency stopper registered while a walk runs; Walk and Stop in the route window's footer (A6), not in `MapRoutePanel.tsx` (5.5); no registry entry and no `senderClasses.test.ts` line (5.3 and 5.4 do not apply: that test reads plugins only; the walker's own tests engage the stop). Also changed from 5.1: the walk stops *before* a door and the next press of Walk goes through it (the map keeps recording an opened door, so "refuse when the first step is a door" could never be passed); it stops on a failed move reported by the movement tracker and on a move it did not send (the player taking over); it stops when the route window closes, so the character never moves with no Stop button on screen; a pause and a stop are one state (not walking, with a line saying why) and Walk carries on from where the player is, so RUNLOOP-02's "pause freezes the remaining time" has nothing to freeze. Wider impact: Phase 6's quest line listener and Phase 8's gate detector are modules of the route feature, bound by the app, not plugin parts; the shortcut send (8.4) goes into the walker; the keys named `route-guide::<purpose>` are `route-walk::<world>::<purpose>` for the walker.

**A10 (2026-12-06, Phase 5, minor).** (1) 5.7 asks for the Simulacrum or a test character; checked instead with `playwright/route-guide-walk.mjs`, which serves the built client to the browser and answers the game websocket itself with the rooms the published map says each exit leads to. It is the real client walking, but not a real game: a live walk is the owner's (14.8). (2) The emergency stop names the job `route walk` (5.2 says `route guide`). (3) 5.6 says "a hold keeps Walk off"; built as the client's rule for every job (`mayStartAutomation`): a script cannot start it while held, the player's own press can. (4) A short route window shows no walking line (Stop says it) and a stop reason on one line, found by the UI check: the line pushed Stop out of the 220x100 window. Wider impact: none on later phases.
**A11 (2026-12-06, Phase 6).** (1) Per A9, no plugin: `route/questLine.ts` and `route/questGuide.ts`, bound by `MainContainer` for the page; its listener key is `route-quest::raw-data` (6.2 said `route-guide::quest-line`). Setting the destination also opens the route window. (2) Only a speaker beginning "The " is taken, so a player repeating the words sets nothing; every " for " split is tried and the map decides. (3) 6.2 said "resolves the area by exact name". The logs showed that wrong: the map writes 77 of 392 area names with the article moved ("Coven, The") where the game says "The Coven"; names are now compared with the article aside (no two areas collide). A known area with no room of that title leads to the area. (4) **Approved by the user 2026-12-06:** also read the speakerless line that `pq info` prints. (5) 6.5: "A Hallway within Algoron" is a search text; the 14 rooms it returns are titled "A Hallway within Algoron Threadworks" (`az-a383`). 6.6 used the stand-in game (as A10), started in the quest master's room and named Gahboom Hill, because the plan's sample area was past the search limit (A12). W3 After diagram corrected; original wording: "NEW route-guide plugin parses the same line with colours stripped", "NEW Area matched by exact name, rooms of that title in it become the destination", "NEW Guidance shown, nothing walks". Wider impact: Phase 7 must match tale area names the same way.

**A12 (2026-12-06, found in Phase 6, significant).** The route search of Phases 2 and 3 fails far more often than its risk note expected. Measured with the real route service from the quest master's room to the 47 quest places in the local game logs: 11 routes, 26 `limit` (the 60-area cap), 10 `no-route`. With the cap and the corridor lifted: 26 routes and 21 `no-route` (no walkable way on the published map, or a locked door). The corridor also gives longer routes than needed (80 steps where 44 exist) and one false `no-route`. Lifting both reads a median of 261 area files for a found route. **The user's decision (2026-12-06):** "Download the area and nearby areas only, or established routes through areas required. No full world downloads." Built as the new Phase 6b, before Phase 7: the site, which already holds the whole map, answers which areas the shortest route crosses, and the client downloads only those and searches them itself. A prototype of that choice matched a whole-world search on all 26 reachable places, reading a median of 8 areas and at most 12. (A table of ways through every area gives the same but is 275 KB compressed, so it was not taken.) The request carries the start and destination room ids, which the site can already infer from the area and room calls; no character or account. Wider impact: a new read-only route on the C# site (production deploy is the owner's; until then production behaves as before). Phase 8 must add a shortcut's landing room to what the site is asked.

**A13 (2026-12-07, Phase 7).** (1) 7.2 says a step whose area is not on the map is "reported and skipped"; 7.4 says such a tale "stops with a notice". Built as: reported and skipped, and when no later step is on the map the tale ends with that notice. (2) Not in the plan, decided here: a step whose room title the map lacks leads to the area and is never counted as reached by itself; choosing any other destination (map, search, quest) ends the following, Clear does not; following the same tale again shows the way to its current step; a world switch ends it. (3) The Follow list is in the route options and the step line (Next step, Stop following) is in the route view; `areaByName`/`roomsTitled` moved to `route/destinations.ts` for both guides. (4) 7.6 injects its tale by rewriting the served bundle in the browser test, so no test hook is in the product. (5) W3 After corrected for the option being off; original line: `I --> J["Arrival at a step"] --> K["NEW Next step becomes the destination"]`. 7.5 stays open: which tales are mapped waits for the owner.

**A14 (2026-12-07, Phase 8).** What differs from the written steps, and why. (1) 8.2: the detector listens to `shatteredarchive:command-sent`, not `send-command`: that is the one point every line leaves by (typed input with no script runtime never passes `send-command`); `enter ...` is recorded and replayed for portal and nexus. (2) 8.1: a record keeps the line byte for byte (`command`, `enter`) and not separate words. (3) 8.3: added from the Gate help read in scoping, and missing from the plan: a Gate is offered only on its own continent. The core search needed one change for "the avoid rules do not apply to the shortcut's landing" (`findRoute.ts`). (4) A12: the site is asked with a new `via` parameter (landing rooms, priced 8, at most 50) in the DSL repo's `route-areas`; a site without it answers the way on foot. (5) 8.4: for portal and nexus Walk sends the cast and the entering line together (the game holds the second until the cast is done); 15 s without moving ends the walk and drops that cast for this destination. "Queued with the other sends" is the programmatic send event every automatic command uses. (6) Found while running the core tests and fixed: a Phase 4b test of the picture past an area's edge was failing (a further room was marked on the route when the room before it was not). W4 labels corrected; originals: "Any send of cast gate, portal or nexus plus words", "Landed in an area that lists a gatepost the words match?", "Level rule and Shortcuts setting allow it?".
- **A15 (2026-12-07, Phase 9, minor).** Additions the measuring needs, no behaviour change: the replay report also carries `halves` (all play, odd and even days of the month apart; 9.6 asks for it and the per-area rows leave out arrivals that belong to no area); `replay-locator.mjs` gained `--description-changes` (10.8 compares the rule on and off); `locatorRules()` in `replay.ts` checks a `--rules` file; `check-locator-parity.mjs --write` ran now, not first in Phase 10, because `locator.ts` changed here (phone file written: `dsl-client/features/world-map/locate/locator.ts`). The reference shares of 2026-12-06 are not comparable per area: the same sure counts over larger denominators, because the plan attributes unsure arrivals to the only area of their title.
- **A16 (2026-12-07, Phase 10, minor).** (a) The counting and weighing of variants is pure code in the core (`locate/variants.ts`), not in `position/roomVariants.ts`, so the replay (`--variants`) measures exactly what the client does; the client file only stores. (b) The fade is in whole half-lives (45 days): a continuous fade would drop a variant seen on two days below the trust line the next morning. (c) 10.3 and E32 disagree: 10.3 counts distinct days, E32 also says "or five times"; the stricter 10.3 is built, so five sightings on one day do not trust a list. (d) Variants count only where one room is left (the only place 10.7 allows). (e) The session holds no copy of the variants, so there is nothing for `reset()` to clear; rows are per world. (f) Candidate (b) was measured, not taken, and its code removed.
- **A17 (2026-12-07, Phase 11, minor).** Two consumers had to change with the rule, both outside the listed lines: the session places a sure answer in the area of the sure room even when a small chance is left in another area (it would have been reported as ambiguous), and the map window says "You are here" before it counts the listed rooms. The pruning never drops the heaviest candidate, so equal weights are never emptied. 11.2: `learn` is unchanged. The phone's `position/session.ts` has the same ambiguous-first order and was not changed (its own repository; listed for the owner).
- **A18 (2026-12-07, Phase 12).** Built as planned with these differences, the first one found by the replay: (a) a trail that passes an unchanged view narrows the rooms but never makes one sure (as first built the disproved share was 0.55%, over the 0.43% term); (b) the refined answer replaces the quick one only when it is more certain; (c) the trail is switched on by the optional `depthFor` lookup, and `lookups.fingerprint` was not needed: a step keeps the ids of the rooms that fit; (d) a step with more than 64 such rooms keeps none rather than the first 64, and over a bound there is no answer rather than a cut list; (e) exit and description of each step are kept in the trail (needed for what is learned from a pinned walk and for Phase 13); (f) the walk is pinned and learned at the moment a position becomes sure, and only links the map does not call confirmed are written.
- **A19 (2026-12-09, Phase 13).** Built as planned with these differences: (a) learned links: a weight = distinct days seen (cap 60) halved for each day something disproved it (counted once a day) and for each 180 days unseen; trusted from 1, dropped under 0.1, three targets kept; the 180-day half-life is chosen, not measured; an empty `learned2|` row is written when every target has gone, so the never-rewritten older row of that exit cannot come back; `set` of another target counts against the others once a day; the `remove` method is replaced by `contradict` and `forget`; (b) descriptions are learned only for a room with a description of its own to differ from (`learnText`), from a unique answer or a step the trail pinned, stored beside the exit lists in the same `variant|` row (hash in the mask slot); the pool is never emptied by a printed text no room has (E25 as planned); (c) the forget action is its own component `components/MapForgetSection.tsx` (inline question like the cloud backup's Erase) rather than markup in `WorldMapWindow.tsx`; Escape closes the gear and with it the question; `session.forget()` also drops the position; (d) the burst test reaches the caps through a mock of core `locate` (the session has no rules seam, none was added); the refinement-on-last-of-burst check reads the `hurried` flag the position service gives; (e) the UI check uses the real local map (a real area of 50 look-alike rooms) and events, not the fake game server: the position finder never reads the game connection, only the arrival event; (f) the replay learns descriptions only from title-unique rooms, so its gain over Phase 12 is 0.3 points: seasonal repair is proven in unit tests, not in the log replay.

## Progress log

- 2026-12-05 Plan written against release/dev @ 36a603ea. Facts read from the running local site on 2026-12-05: map index 392 areas and 1,364 area links; agent areas 483 areas, 191 with gateposts, 13 kingdoms (12 on the map); area-links 318 rows; 392 of 392 area names unique; quest area sample resolves to one map area with 14 rooms of the quest room's title.

- 2026-12-06 Position accuracy added at the owner's request (item 5, scope "Added scope"): Phases 9 to 13, the final phase renumbered from 9 to 14, W5 and edge rows C25 to C28 and E24 to E36 added, MAPID-08 and MAPID-09 added to the catalog on the owner's approval, learned room data kept local per world (decision 5). Measured read-only on 418 game-server log files and the published map (counts in scope.md): sure 64.2% today, Gahboom Hill 28.4%, Verminasia 64.8%; a scratch upper bound of the cheap rules gave 76.0% sure with the checkable wrong share level; the static trail curve gives the starting depths. The HEAD at this time is 61757c44; `git diff 36a603ea HEAD --stat` over the world-map, core, registry and sender-class paths is empty, so the line anchors of the route phases still hold.
- 2026-12-06 Phase 1 done: pure route search (`route/graph.ts`, `findRoute.ts`, `steps.ts`) with 32 tests at 100% coverage; core 750/750, game-client typecheck and lint clean; amendment A1 (structural signal type, skips counts, start context exempt).
- 2026-12-06: Phase 2 done. Readers, areaMeta and routeGraph built and tested (core 752, game-client 5436, 100% coverage of the new files); API check on the local site matches 483 areas / 191 with gateposts / 12 mapped kingdoms of 13; amendment A2; docs deferred to Phase 14 as planned.
- 2026-12-06: Phase 3 done. Settings, destination and route service built with the hook (game-client 5518 tests, 100% coverage of route/), amendment A3; docs deferred to Phase 14 except the surfaces.md row and the two indexes.
- 2026-12-06: Phase 4 code, tests and indexes done (game-client 5597 tests, 100% coverage of the new components and route/), amendment A4. 4.8 (the UI check) and so 4.S and the heading are open: no client built from the current source is running; the Playwright script is written.
- 2026-12-06: Phase 4 closed. Client rebuilt and deployed to Docker, UI check 4.8 run (36/36, shots looked at), a smallest-window status-line defect found and fixed (A5), doc-impact 0 unresolved.
- 2026-12-06: the owner asked for fewer clicks and a detached, movable, resizable, compact route window; decisions recorded as A6 and Phase 4a added before Phase 5.
- 2026-12-06: the owner asked for route emphasis with dimming of off-path rooms and a deeper look past the edges with the route path kept; decisions recorded as A7 and Phase 4b added after Phase 4a.
- 2026-12-06: Phase 4a done: the route window (own, movable, resizable, compact, one Route button), the shared candidate and open-state stores, the Route… menu entry, help text; `route-guide-window.mjs` 58/58 in default, `slate-amber` and smallest-window runs, shots looked at; game-client 5637/5637, coverage in test-results.md (the one branch left is a guard behind a disabled button), doc-impact 0 unresolved.
- 2026-12-06: Phase 4b done: the route coloured and the rest dimmed, rooms past an edge named and up to six deep, the route's own path kept past the edge (`routeBeyond.ts`), core `beyondDepth`, C# `BeyondFurther` 4 (deployed locally, real answer checked: chains of at most four); core 755/755, C# map tests 114/114; edge close-up looked at. Production deploy of the C# change is the owner's. Walk now goes beside Route in the route window's footer (Phase 5).
- 2026-12-06: Phase 5 done: Walk and Stop in the route window, `routeWalker.ts` built into the route feature, not a plugin (A9, the owner’s decision); game-client 5681 tests plus one added after, walker 100% coverage; the walking script 33/33 against a scripted stand-in game, the window script 60/60 including the cross-area edge check the 4b record lacked (A8); a smallest-window defect found and fixed (A10). A live walk in the real game is the owner’s (14.8).
- 2026-12-06: Phase 6 done: quest lines (and `pq info`) set the destination with the option on, nothing walks (A11); game-client 5717 tests; 55 of 56 distinct logged quest lines read, the other is a player's question. Found the route search limit problem (A12), taken up next as Phase 6b.
- 2026-12-06: Phase 6b done (A12): `GET /route-areas` on the C# site (deployed locally, production is the owner's), the client loads only the areas it names; the 47 logged quest places now give the same answers as a whole-world search, reading a median of 8 areas per route; game-client 5732 tests, C# world-map 134.
- 2026-12-07: Phase 7 done (A13): the tale list, following and the go-on-by-itself option; all 14 tales ship not mapped (owner's to fill in, 7.5); game-client 5777 tests, UI 10/10.
- 2026-12-07: Phase 8 done (A14): gate, portal and nexus shortcuts learned from a cast that worked, used in the search and by Walk; `route-areas` gained `via` (deployed locally); game-client 5848, core 757, C# world-map 140; UI 5/5 plus walk, window, quest and tales again. No cast was made in the real game (14.8, the owner's).
- 2026-12-07: Phase 9 done: injectable `LocatorRules`, per-area replay, `measure-sameness.mjs`, baseline recorded; replay output identical to HEAD (A15).
- 2026-12-07: Phase 10 done: learned exit variants and the changed-description rule; replay: sure 64.1% to 73.1% with fewer disproved calls (A16). Phone copy written.
- 2026-12-07: Phase 11 done: sure follows the weights (A17). Replay: sure 74.6%, wrong 0.38% on all play; Gahboom Hill pays 5 more disproved calls than Phase 10 (recorded for the owner).
- 2026-12-07: Phase 12 done: the trail (A18). Replay: sure 76.9%, wrong 0.40% on all play, Gahboom Hill 50.3%. Phone copy written.
- 2026-12-09: Phase 13 done: self-healing (A19). Replay: sure 77.2%, wrong 0.39% on all play; burst 0.26 ms per arrival; dot p95 3 ms in a 50-room look-alike area.
- 2026-12-10: Signed off by the user on 2026-12-10 ("testing has been completed and is now signed off; I may iterate more on this later"). Boxes 7.5 and 14.8 stay with the owner (live-game checks, marking mapped tales). Doc-impact gate re-run: 0 unresolved. Item moved to .ai-plans-completed/.
- 2026-12-09: Phase 14 done except 14.8 (deferred to the owner, live-game checks): docs, indexes, theme check, showcase shots, full checks (core 820, client 5934, phone 215).

## Plan sign-off

- [x] Every phase above is ticked (work, sign-off and heading boxes; the two owner-deferred boxes 7.5 and 14.8 stay open)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (2026-12-09)
- [x] The After diagrams are in the developer doc(s) (docs/shattered-maps/route-guide.md) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-10
