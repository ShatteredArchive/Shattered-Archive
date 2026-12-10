# Route guide: a destination on the map and the way there

The developer view of the route feature of the game client's map window: set a room or an area as the destination, see the fastest route drawn from
the room the player is in, and (only when the player presses Walk) walk it under the emergency stop. Nothing here changes the published map, the
phone app or the website, and nothing here is a plugin: it is part of the map feature (`apps/game-client/src/features/worldmap/route/`), so the owner's
rule "a full feature is not a plugin" holds. For how the player is placed on the map see [locating.md](locating.md); for what the player does see
[user-guide.md](user-guide.md#get-me-there-the-route-guide).

Work item: `2026-12-05_goal-route-navigation-on-the-map` (the plan, the amendments A1 to A19 and the measured results).

## Files

| File (under `apps/game-client/src/features/worldmap/route/` unless noted) | Role |
|---|---|
| `services/shattered-maps-core/src/route/findRoute.ts`, `graph.ts`, `steps.ts` | The pure search (Dijkstra over rooms, doors cost 3, at most `ROUTE_LIMITS.maxExpanded` = 60,000 rooms expanded), the graph contract and the step list. No I/O. |
| `routeGraph.ts` | The graph the search reads: the map one area at a time, only the areas of a corridor between start and goal (read from `route-areas`), at most `DEFAULT_MAX_AREAS_LOADED` = 60 areas. Past a cap the search ends with `limit`, never with a partial path. |
| `routeService.ts` | Computes, never draws or sends. Reads the position service's `onPlaced`, the destination and the settings; keeps the route current; says why when there is none. |
| `routeSettings.ts` | The options (below), one record per world in localStorage, only differences from the defaults written. |
| `destination.ts`, `destinations.ts`, `candidate.ts`, `routeWindow.ts` | The one destination per world (memory only), how a room, a search match or an area becomes one, the selection the Route button would use, and whether the route window is open. |
| `routeWalker.ts` | Walk: one move, wait until the position service places the player in another room, then the next. |
| `questLine.ts`, `questGuide.ts` | The quest master's "Look in the general vicinity of AREA for ROOM!" line (and the speakerless one `pq info` prints) becomes a destination. |
| `mappedTales.ts`, `taleGuide.ts` | The list of tales the owner has mapped and the following of one. |
| `gateDetect.ts`, `gateRecords.ts`, `shortcuts.ts` | Gate, portal and nexus: a cast that worked is recorded, and a record may be the first step of a route. |
| `areaMeta.ts` | What the site says about an area (kingdom, dangerous, gate targets) joined to map area ids. |
| `routeBeyond.ts` | Puts the route onto the rooms the picture shows past the edge of the area. |
| `components/MapRoutePanel.tsx`, `MapRouteSettings.tsx`, `RouteWindow.tsx`, `WorldMapWindow.tsx` | The route window (its own window, independent of the map), the options, and the map's Route button, line, colours and dimming. |

## Data sources

The client reads three things the C# site already serves (no C# change was made); all through `features/worldmap/api.ts`:

| Call | Used for |
|---|---|
| `GET /api/world-map/route-areas?from=&to=\|toArea=&sectors=&kinds=&avoid=&locked=&via=` | Which areas the route may cross, so the client loads those and not the world. Never cached (the question carries the position and the options). |
| `GET /api/world-map/area-links` | Joins the DSL's own area ids to map area ids. |
| `GET /api/agent/areas` (paged, `limit` + `offset`) | Kingdom and danger flags, and the creatures a gate, portal or nexus can be cast at. A site without it answers `unavailable`: routing still works and the screens that need the facts say so. |

The rooms themselves come from the area pages the map window already loads (`GET /api/world-map/area/{id}`), kept for the search.

## The search and its limits

- The route options: `avoidWater` (swim, noswim, underwater sectors), `avoidOceans`, `avoidAir`, `avoidDangerous`, `avoidMazes` (default on),
  `avoidKingdoms` (map area ids), `allowLocked` (plan through a locked door), `shortcuts` (default on), `guideQuests`, `guideTales`. The terrain words
  are in [terrain.md](terrain.md).
- The settings key is `shatteredarchive:worldmap:route:v1` for the DSL world and `shatteredarchive:worldmap:route:v1:<world id>` for another.
- With no route the search is run again with each avoid option lifted in turn; the first that helps is named, so the player sees what blocks it.
- A route is never shown from a guess: with more than one room the player may be in, it starts from the likeliest and is `tentative` (the panel offers
  "I am here" and Walk is refused). An arrival on the route only moves the marker; an arrival off it searches again quietly and the older route stays on
  screen until the new one is ready. A newer search aborts the older, and a late answer is ignored.

## Destination sources

A clicked room (Route in the route window), a room search match or every match of an area (Go on a row), a whole area from the list, a quest line, and
a tale step. Setting a destination writes nothing to the visit store or its backup: a route may name rooms the player has not seen (MAPID-04).

## Walk

Only the player's own press of Walk starts it (RUNLOOP-14): a sure position, a character in the game, no fight, a route that is not tentative, a next
step that is not a shortcut. Each step sends one move and waits for the position service's placed arrival (`SETTLE_MS` 350, `STEP_TIMEOUT_MS` 8000, a
shortcut 15000). It ends with one line, `Walk stopped: <why>`, on: no live connection, no route, the move not confirmed, a shortcut that cannot be sent
as one line, a position that is not sure, the route cleared, no route from here, a destination too far to search, a map that could not be read, another
move typed, the destination changed, a fight, a lost connection, another map world, and the route window closing. A move is never resent, with one
exception: the walker does not stop at a door, because the map keeps recording a door after it is opened and does not list every gate. It moves, and a
move the game refuses with "The <thing> is closed." is answered once by `open <direction>` and the same move; a way that is still shut (locked) ends the
walk with a line. The walker registers its own emergency stopper while it runs: the typed emergency stop and the
Stop button end it ([../game/emergency-stop.md](../game/emergency-stop.md), job `route walk`).

## The quest line and the tales

- `questLine.ts` takes the Taskmaster line only from a speaker starting "The " (quest masters are named so; a player's name is one word) or from the
  speakerless `pq info` form that starts with the words and ends with "!". The quest bot plugin is not touched and reads the same line on its own
  ([../game/questbot.md](../game/questbot.md)).
- With "Guide me for quests" on, the area is matched by name (case and article aside); every room of that title in it is a goal and the route takes the
  nearest; a title the map does not have leads to the area; an area the map does not have sets nothing and says so.
- A quest destination ends by itself: `questGuide.ts` clears it (and only a destination whose source is `quest`) when `You get <item>.` shows the item is in
  hand (the five known items, or the one named in the quest master's "Vile thieves have stolen <item> from the royal treasury!"), when `You hand <item> to
  <master>.` shows it was handed in, or on "Congratulations on completing the quest!". That works with "Guide me for quests" off too. It does not yet route
  to the quest master afterwards; that belongs to the Quest tool proposal (`.ai-plans/proposed/2026-12-06_quest-tool-built-on-map-routing-and-autopilot`).
- `mappedTales.ts` has one entry per page of the tales guide. All 14 ship as `not-mapped` with no steps. To map a tale the owner gives it its steps in order
  (`areaName`, optionally `roomTitle`) and sets `status` to `'mapped'` (or `'partial'` when only the first steps are known); `mappedTales.test.ts` checks the shape. Following a tale makes
  step 1 the destination; a step is reached once, when the character is surely in one of its rooms; "go on by itself" is `guideTales`; a step whose area
  is not on the map is reported and skipped.

## Gate records and the level rule

`gateDetect.ts` holds one pending cast after any line sent of `cast gate|portal|nexus <words>` (portal and nexus then `enter ...`) and reads success
from where the character arrives, never from the game's words: an arrival that is not an ordinary move, in an area listing exactly one creature the
words name, is recorded (spell, creature, area, landing rooms) for that character, in this browser only (`gate-records:v1:<world>:<character>`), never
logged or synced. `shortcuts.ts` offers a record as the route's first step when `shortcuts` is on and the spell's own rules allow it: a Gate cannot
reach a creature more than three levels above the character (`GATE_LEVELS_ABOVE`, the character's level from `getLevelProgress`; an unknown level
offers none) and cannot cross an ocean to another continent; Portal and Nexus say neither. A shortcut that moved nothing is dropped for that
destination.

## After diagrams (as built)

### W1: getting somewhere using the map

```mermaid
flowchart TD
  A["Player opens the map window"] --> B["Locator places the player"]
  B --> C["Picture shows a red dot"]
  A --> D["Player picks a destination: selects a room and presses Route in the route window, presses Go on a search match or an area row, or a quest line or tale step sets it"]
  D --> G["routeService reads the position, the route options and the destination"]
  G --> H["findRoute searches the loaded map with the avoid rules and any shortcut"]
  H --> I{"Route found?"}
  I -->|"yes"| J["Route drawn and coloured on the picture, the rest dimmed, next step and steps left in the route window"]
  I -->|"no"| K["Route window says why and which avoid option blocks it"]
  J --> L["Player moves, the locator reports each arrival"]
  L --> M{"On the route?"}
  M -->|"yes"| J
  M -->|"no"| G
  L --> N{"At the destination?"}
  N -->|"yes"| O["Arrived notice, destination cleared"]
```

### W2: walking a route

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
    W->>W: settle, then send the next step (a refusal "is closed" is opened and tried once)
    W->>W: stop with a line on a fight, a failed move, another move, doubt about the room or a lost connection
  end
  P->>W: Stop, emergency stop or closing the route window
  W->>W: clear timers and listeners, send nothing
```

### W3: quest and tale auto-enable

```mermaid
flowchart TD
  A["Royal Taskmaster says Look in the general vicinity of AREA for ROOM"] --> B["questbot stores questArea and questRoom, unchanged"]
  A --> C["Quest guide in the route feature reads that line, or the one pq info prints"]
  C --> D{"Setting Guide me for quests on?"}
  D -->|"yes"| E["Area matched by name with the article aside, rooms of that title become the destination, else the area"]
  E --> F["Route window opens, nothing walks"]
  D -->|"no"| G["Nothing happens"]
  H["Player picks a mapped tale"] --> I["Step 1 becomes the destination"]
  I --> J["Arrival at a step"] --> L{"Go on by itself?"}
  L -->|"yes"| K["Next step becomes the destination"]
  L -->|"no"| M["Player presses Next step"] --> K
```

### W4: gate shortcuts

```mermaid
flowchart TD
  A["Any line sent of cast gate, portal or nexus plus words"] --> B["Detector holds one pending cast"]
  B --> C["Next located arrival"]
  C --> D{"Not an ordinary move, and the area lists one gatepost the words match?"}
  D -->|"yes"| E["Record spell, gatepost, area, landing rooms for this character"]
  D -->|"no"| F["Nothing recorded"]
  E --> G["routeService adds one shortcut edge from the start room"]
  G --> H{"Setting, level and continent rules allow it?"}
  H -->|"yes"| I["Search may use it as the first step"]
  H -->|"no"| J["Not offered"]
```

W5 (placing the player) is in [locating.md](locating.md#workflow).

## Gotchas

- Success of a shortcut is read from the arrival. No completed cast exists in the 2026 logs, so the spell and `enter` syntax come from the game's own
  help texts and the live success is the owner's to confirm.
- The destination and the route window's open state are memory only, on purpose: a stale goal after a reload would send the player somewhere they no
  longer mean.
- The position service is the one owner of "where is the player" (EVENTBUS-02): the route service, the walker and the guides listen to its placed
  arrival and never to the room events, so one arrival is one step everywhere.
- The route-areas answer chooses areas only; its cost rules (doors, a destination's areas exempt, a shortcut priced at 8) must stay those of
  `services/shattered-maps-core/src/route/`, which the C# endpoint mirrors.

## Tests

Co-located with each file (`*.test.ts`); the Playwright checks of the work item are in its `playwright/` folder (`route-guide-window.mjs`,
`route-guide-walk.mjs`, `route-guide-quest.mjs`, `route-guide-tales.mjs`, `route-guide-shortcut.mjs`).
