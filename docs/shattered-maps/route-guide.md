# Route guide: a destination on the map and the way there

The developer view of the route feature of the game client's map window: set a room or an area as the destination, see the fastest route drawn from
the room the player is in, and (only when the player presses Walk) walk it under the emergency stop. Nothing here changes the published map or the website
(the phone app has its own port of the first version: see [The phone app](#the-phone-app)), and nothing here is a plugin: it is part of the map feature (`apps/game-client/src/features/worldmap/route/`), so the owner's
rule "a full feature is not a plugin" holds. For how the player is placed on the map see [locating.md](locating.md); for what the player does see
[user-guide.md](user-guide.md#get-me-there-the-route-guide).

Work item: `2026-12-05_goal-route-navigation-on-the-map` (the plan, the amendments A1 to A19 and the measured results).

## Files

| File (under `apps/game-client/src/features/worldmap/route/` unless noted) | Role |
|---|---|
| `services/shattered-maps-core/src/route/findRoute.ts`, `graph.ts`, `steps.ts` | The pure search (Dijkstra over rooms, doors cost 3, a typed exit one step like any exit and sending its own command, at most `ROUTE_LIMITS.maxExpanded` = 60,000 rooms expanded), the graph contract and the step list. No I/O. |
| `routeGraph.ts` | The graph the search reads: the map one area at a time, only the areas of a corridor between start and goal (read from `route-areas`), at most `DEFAULT_MAX_AREAS_LOADED` = 60 areas. Past a cap the search ends with `limit`, never with a partial path. |
| `routeService.ts` | Computes, never draws or sends. Reads the position service's `onPlaced`, the destination and the settings; keeps the route current; says why when there is none. |
| `routeSettings.ts` | The options (below), one record per world in localStorage, only differences from the defaults written. |
| `destination.ts`, `destinations.ts`, `candidate.ts`, `routeWindow.ts` | The one destination per world (memory only), how a room, a search match or an area becomes one, the selection the Route button would use, and whether the route window is open. |
| `routeWalker.ts` | Walk: one move, wait until the position service places the player in another room, then the next. |
| `../../questWalk.ts` | The bridge the quest bot reads to start, stop and watch a walk to the destination shown (registered by `bindQuestWalk()` in `useWorldMap.ts`, bound in `MainContainer.tsx`). The quest bot's Elite mode is its caller ([../game/questbot.md](../game/questbot.md)). |
| `questLine.ts`, `questGuide.ts` | The quest master's "Look in the general vicinity of AREA for ROOM!" line (and the speakerless one `pq info` prints) becomes a destination. |
| `questMaster.ts`, `questGivers.ts` | Finding the task master: the quest bot's walk followed from the recall room, the recall room learned from the player's own `recall` or from the game's answer to a `bind`, and the list of rooms where quests were given. |
| `mappedTales.ts`, `taleGuide.ts` | The list of tales the owner has mapped and the following of one. |
| `gateDetect.ts`, `gateRecords.ts`, `shortcuts.ts` | Gate, portal and nexus: a cast that worked is recorded, and a record may be the first step of a route. |
| `areaMeta.ts` | What the site says about an area (kingdom, dangerous, gate targets) joined to map area ids. |
| `routeBeyond.ts` | Puts the route onto the rooms the picture shows past the edge of the area. |
| `components/MapRoutePanel.tsx`, `MapRouteSettings.tsx`, `RouteWindow.tsx`, `WorldMapWindow.tsx` | The route window (its own window, independent of the map), the options, and the map's Route button, line, colours and dimming. |

## Data sources

The client reads three things the C# site already serves (no C# change was made); all through `features/worldmap/api.ts`:

| Call | Used for |
|---|---|
| `GET /api/world-map/route-areas?from=&to=\|toArea=\|toContinent=&sectors=&kinds=&avoid=&locked=&via=&blocked=` | Which areas the route may cross, so the client loads those and not the world. Never cached (the question carries the position and the options). |
| `GET /api/world-map/area-links` | Joins the DSL's own area ids to map area ids. |
| `GET /api/agent/areas` (paged, `limit` + `offset`) | Kingdom and danger flags, and the creatures a gate, portal or nexus can be cast at, and where the site holds them `gateRules` (what was seen of gates to the area: counts only). A site without it answers `unavailable`: routing still works and the screens that need the facts say so. |

The rooms themselves come from the area pages the map window already loads (`GET /api/world-map/area/{id}`), kept for the search.

## The search and its limits

- The search takes its goal in two forms: a list of room ids, and `goalWithin`, area ids of which **any room** is a goal (for a destination too big to
  list, such as a continent). It ends in whichever goal costs least to reach, so it never crosses a `goalWithin` area. The room arrived in is judged by no
  avoid rule in either form; every room on the way is. A `goalWithin` room must be loaded before it is known to be a goal, so at the expansion cap the
  answer is `limit` where a listed goal would still be found.
- A **typed exit** (`typedLinks`, [schema](schema.md)) is an edge of kind `typed` that costs one step and is judged by the same avoid rules as an exit; its step
  sends the link's `command` (`enter tempest`) where an exit sends the direction word. A typed link whose state is `unknown-target` or `conflict` is never
  crossed and counts as an unreliable skip. A destination deeper in an avoided maze or air area is still blocked by the avoid rule (only the area
  rule is lifted for the destination's own areas), so the answer names the option to allow.
  A step of a typed exit whose link is not yet confirmed (state `candidate`) carries `typedState` (`steps.ts`), and the route panel words it `enter tempest to <room> (has worked before, not confirmed)`; a confirmed one has no flag. Example over the Tempest region (the published map of 2026-12-18): from the Southern Foothills the Heart of the Shard is a way of 16 steps whose step 14 is `enter crack`; the Eye of the Storm is blocked by mazes with the default options (the answer names mazes and the areas the way crosses, and **Allow mazes** lifts it), and with mazes allowed it is 17 steps whose fourth is `enter tempest`. From inside the Tempest no way out is known (the maze has no walked exit), so the answer says nothing helps and lists nearby areas.

- The route options: `avoidWater` (swim, noswim, underwater sectors), `avoidOceans`, `avoidAir`, `avoidDangerous`, `avoidMazes` (default on),
  `avoidKingdoms` (map area ids), `allowLocked` (plan through a locked door), `shortcuts` (default on), `useGate`, `usePortal`, `useNexus` (each default on; one switched off is never offered as a step), `stoneContainer` (the container that holds the glittering stone, default empty), `guideQuests`, `guideTales`. The terrain words
  are in [terrain.md](terrain.md).
- The settings key is `shatteredarchive:worldmap:route:v1` for the DSL world and `shatteredarchive:worldmap:route:v1:<world id>` for another.
- With no route the search is run again with each avoid option lifted in turn; the first that helps is named (`blockedBy`), so the player sees what blocks it. When no single option helps and two or more are on, all are lifted together and each is put back if the way stays open without it: the smallest set left is named (`blockedByMany`, in the order the options are tried). When even that opens nothing, `nothingHelps` is true. The site-assisted search (`route-areas`) runs the same sequence. The state also carries `via`, the names of the areas the way crosses once those options are lifted. `MapRoutePanel` words it ("Allowing it gives a way through A › B › C and N more") and draws an **Allow** button when the window passes `onAllow`; `RouteWindow` answers it with `routeSettings.allowPatch(options)` (one patch naming only the settings that lift those options), after which the route is searched again. The state also carries `approaches` and `moreApproaches`: the nearby areas a way DOES exist from under the options in force (the site's `GET /approaches`, asked for the destination's area: the one the player chose, or the one area the destination's rooms are in; none when they are in several). The player's own area is dropped, a site without the question, an error or an abort leaves the list empty and says nothing, and the list is a suggestion only (no route, no step, no shortcut comes from it). `MapRoutePanel` lists them nearest first ("Area (Continent), N zones away, starting in SECTOR") and says how many more are not shown.
- A route is never shown from a guess: with more than one room the player may be in, it starts from the likeliest and is `tentative` (the panel offers
  "I am here" and Walk is refused). An arrival on the route only moves the marker; an arrival off it searches again quietly and the older route stays on
  screen until the new one is ready. A newer search aborts the older, and a late answer is ignored. When a step was sent and the game prints the
  room the route stands in again (the arrival carries the move but `changed: false`, and the unsure view still holds that room), the step has not
  happened yet (it is queued behind a slow command such as a typed `imp`, or held by lag): the route is neither searched again nor moved, the walker
  waits (its own 8 s timeout ends the walk if the move never comes), and the late move is followed when it arrives. A neighbour that prints the same
  is still taken as reached (the look-alike rule), so this applies only when the view does not hold the route's next room. The movement tracker
  reports the repeat as `succeeded` (`movementTracker.ts` `onRoomData`), so the late move arrives with no move attached; the locator handles that
  as a move without a direction.

## Destination sources

A destination is either a list of rooms or a **continent** (`continentId`, with an empty room list): a continent can hold more rooms than a destination
may list, so it is a rule, "any room of this continent". `destinations.ts` builds every form; `continentDestination` and `subzoneDestination` (a named
part of an area, labelled `<part> (<area>)`) are the two newest. For a continent the service passes its area ids to the search as `goalWithin`, asks the
site with `toContinent`, counts arrival by the continent of the area the player stands in, and lists no gate sightings for its areas.
The named parts come from the index (`areas[].subzones`, absent on an older publish).

A clicked room (Route in the route window), a room search match or every match of an area (Go on a row), a continent, area or part of one (the area
list, or **Places** in the search), a quest line, and a tale step. Setting a destination writes nothing to the visit store or its backup: a route may name rooms the player has not seen (MAPID-04).

## Walk

Only the player's own press of Walk starts it (RUNLOOP-14): a sure position, a character in the game, no fight, a route that is not tentative, a next
step that is not a shortcut. Each step sends one move and waits for the position service's placed arrival (`SETTLE_MS` 350, `STEP_TIMEOUT_MS` 8000, a
shortcut 15000, each plus the lag the game still has queued: the game works through commands in order and a cast holds its queue about 3 s, so a move sent behind casts is placed late. The page's walker reads that lag from the shared command log (`lagMs`, `sharedCommandLog().allowanceMs()` in `autoleveling-queue.ts`, at most 20 s) when the timer is set; a refusal from the game still ends or replans at once, whatever the lag, and a walk with an empty queue keeps the plain times). It ends with one line, `Walk stopped: <why>`, on: no live connection, no route, the move not confirmed, a shortcut that cannot be sent
as one line, a position that is not sure, the route cleared, no route from here, a destination too far to search, a map that could not be read, another
move typed, the destination changed (other rooms, area, continent or kind; the quest guide's hint added to the label of the destination being walked to is the same destination, since it can print before the arrival is placed, 2026-12-25), a fight, a lost connection, another map world, and the route window closing. A move is never resent, with one
exception: the walker does not stop at a door, because the map keeps recording a door after it is opened and does not list every gate. It moves, and a
move the game refuses with "The <thing> is closed." is answered once by `open <direction>` and the same move; a way that is still shut (locked) ends the
walk with a line.

**An exit the map has and the game does not.** The walker does not judge a step by the game's exit list beforehand: that list (GMCP `room_data`) leaves out a shut door or gate, and the map does not flag every one, so only the game's answer tells a shut way (`The gate is closed.`, answered by `open`) from a missing exit. The text `[Exits: ...]` line can even list an exit the GMCP list and the game's own answer deny (the log of 2026-12-25: `east` listed, GMCP without it, `e` answered `Alas, you cannot go that way.`). A refusal `Alas, you cannot go that way.` is a map error: the walker tells the route service `blockExit(roomId, dir)`, echoes `The map is wrong here (<why>). Looking for another way.`, and continues on the new route (the same room's other exits, or another way round). The blocked exits live in the route service (`createRouteGraph` option `blocked`) until another map world is shown; a blocked exit is never offered again, so the search goes around it. After three re-plans (`MAX_REPLANS`) or with no other way in `STEP_TIMEOUT_MS` the walk ends (`the move failed. ...`), and a quest walk then clears the quest. A service without `blockExit` keeps the older behaviour (the walk ends on the refusal). Tests: `routeWalker.test.ts` ("an exit the map has and the game does not"), `routeGraph.test.ts`, `routeService.test.ts` (`blockExit`).

A way round a refused exit can cross far more areas than the usual margin of two, and a goal that cannot be reached at all would load every area the search can reach. The page-based search cannot bound either (measured: 182 area pages for one 45-move way round, 356 to 359 for a goal with no way), so after a refused exit it still gives up on its corridor and its cap of 60 pages unless the map is held by the route skeleton below. The walks of the game-server logs are replayed against all of this: [walk-replay.md](walk-replay.md).

**The route skeleton** (`apps/game-client/src/features/worldmap/route/routeSkeleton.ts`). A page of an area is large (titles, descriptions, link records); the search reads only each room's exits, sector, subzone kind and height. The skeleton keeps just that for every area it has met (`routeNodes.ts` builds the node, one builder for a freshly loaded page and a kept one), and the route graph asks it first: a room of a held area is searched with no page load, outside the corridor and past the cap, so the same `findRoute` (same avoid rules, same costs) runs over the whole held map. It fills three ways: every page a search loads is absorbed; the route service warms the rest of the map in the background after a search (`deps.skeleton.warm`, only while the service is bound and the player's room is placed), loading each page with `getArea(id, signal, { keep: false })` so the api does not also keep it, nearest area first (`warmOrder`: the player's area, then the areas its exits lead to, then the rest of the continent, then the other continents); and the areas are written to IndexedDB (`shatteredarchive-route` / `skeleton`, one key per area, `route-skeleton|<world>|<area>`) under the map version they came from, so the next session starts held. A new map version keeps the areas whose content did not change: the site gives each area of the index a `rev` (the first 16 hex digits of the SHA-256 of its slice file), a held area stays when its `rev` equals the new index's, and everything else is dropped and read again (a site that lists no `rev` drops the whole version, as before). A refused exit stays a filter on the node's exits (`blocked`), never a change to the held data. The skeleton keeps no titles: `graph.loadTitles(rooms)` loads the pages of the areas a found route crosses (the api keeps those) for the panel. Cost, measured on the map of 2026-12 (24,441 rooms, 76,865 exits, 395 areas): all pages are 29.8 MB of JSON to load once (about 3 MB compressed as the site publishes them), the held nodes are about 6.6 MB as stored JSON and a few times that as objects in memory, and a search over the whole map is a fraction of a second (the 45-move way round expands about 7,300 rooms, a goal with no way about 21,000, far under `ROUTE_LIMITS.maxExpanded`). **Warm-up settings.** The background warm-up is the route settings `warmMap` (default on) and `warmMapMetered` (default off): the map is not warmed on a metered connection (`connection.ts` `isMeteredConnection`: the browser's data-saver flag, a cellular connection, or a connection of 2g speed; false where the browser says nothing) unless the player allows it, and a warm-up already running stops when the setting changes. Both are checkboxes in the route settings. **Refused exits.** The route service sends the exits the game refused to `route-areas` as `blocked=roomId:DIR,...` (newest first, at most 64) so the site's corridor goes round them; a site that does not know the parameter ignores it. The refused exits are also kept between sessions (`learnedExits.ts`: `blocked|<world>` in the player's own store, 30 days, at most 200) and merged in when a search starts. Tests: `routeSkeleton.test.ts`, `routeGraph.skeleton.test.ts`, `routeService.test.ts` ("long way round", "the exits the game refused, kept and reported"), `connection.test.ts`, `learnedExits.test.ts`, `walkScenarios.test.ts`.

**Reporting what the map gets wrong (local builds only, off by default).** `apps/game-client/src/features/worldmap/report/`. Two route settings, `shareMapExits` and `shareUnknownRooms` (both default off; the checkboxes under "Help correct the map" exist only in a build with `__COPILOT_LOCAL__`), let the client tell the site, once each, about: an exit the game refused from a room the map placed surely (`kind: missing`; the route service's `blockExit`), a shut way on an exit the map shows no door on (`kind: shut`; the walker's `reportShut`), and the one step off the map from a sure room into a room that is on no map (`unknownRooms.ts`, a map discovery with `source: player`; the arrival's title and exits come with the position service's `onPlaced`). `mapFindings.ts` keeps each report's key in IndexedDB (`shatteredarchive-findings` / `sent`): a 200, a 409 (already there), a 400 or a 413 is written and never sent again; a busy or unreachable site is not written and is not retried by that page. Nothing but world data is sent (room id, direction, title, day; no character name, no connection id, no description). The production bundle holds none of it: `index.ts` is the only entry and loads the rest behind `__COPILOT_LOCAL__`, and `scripts/check-local-only.mjs` fails a production dist that carries the marker or the `contribute/mapexit` route. The site side and the approval are in [contribute.md](../game/contribute.md#map-exit-findings-clients). Tests: `report/*.test.ts`, `routeWalker.test.ts` ("a shut way the map shows no door on"), `positionService.test.ts`.

The walker registers its own emergency stopper while it runs: the typed emergency stop and the
Stop button end it. The one other starter is the quest bot through `features/questWalk.ts`: it may call `start()` only after the player typed `pq start`, the walker still asks `mayStartAutomation()` and ends on every reason above, and the bridge holds the walker's listeners (fight, connection, world) for as long as that walk runs. The route never starts a walk by itself ([../game/emergency-stop.md](../game/emergency-stop.md), job `route walk`).

## The quest line and the tales

- `questLine.ts` takes the Taskmaster line only from a speaker starting "The " (quest masters are named so; a player's name is one word) or from the
  speakerless `pq info` form that starts with the words and ends with "!". The quest tool is not touched and reads the same line on its own
  ([../game/quest-tool.md](../game/quest-tool.md), [../game/questbot.md](../game/questbot.md)). `questLine.ts` also holds the `pq info` readers the quest tool's start uses (`isNotOnQuest`, `isMayRequestQuest`, `isQuestAgain`, `parseQuestCooldown`, `isActiveQuestInfo`, `parseRecoverItem`); the route guide does not call them.
- With "Guide me for quests" on, the area is matched by name (case and article aside); every room of that title in it is a goal and the route takes the
  nearest; a title the map does not have leads to the area; an area the map does not have sets nothing and says so.
- A quest destination ends by itself: `questGuide.ts` clears it (a destination whose source is `quest` or `quest-master`) when `You get <item>.` shows the item is in
  hand (the five known items, or the one named in the quest master's "Vile thieves have stolen <item> from the royal treasury!"), when `You hand <item> to
  <master>.` shows it was handed in, or on "Congratulations on completing the quest!". That works with "Guide me for quests" off too.
- The way back (with "Guide me for quests" on): when the player has typed `pq info` or `pq time` in the quest, the game's own "Return to The <title> in <room> (<area>)." line names the task master who gave the job; `questLine.ts` `parseReturnLine` reads it, `questGuide.ts` finds the area by name and the room by title on the map (every reading of a title that holds "in" is tried) and keeps the rooms for the quest, and at the pickup the destination is those rooms alone. The room is also added once per quest to the list of rooms where quests were given (`rememberTaskMaster`). The line is forgotten at a new quest, `Quest cleared.`, the hand-in and a closed connection, and is looked up only with the option on. Without it (no `pq info` typed, or the map does not have the area or room): at the pickup the destination becomes "Quest master" (source `quest-master`), holding every room a task master is known to be in, and the route takes the nearest. `questMaster.ts` `findTaskMasters` builds the list: the rooms where quests were given (usable ones, see below) first, then the room found by following the quest bot's path from the recall room over the route graph (`followDirections`; the path comes from `features/questMasterPath.ts`, the recall room from the recall tracker, which learns it from the next sure arrival after a sent `recall`, and at once from the game's own line "You will now recall to this room." after a `bind`, taking the room the player stands in when the locator is sure of it). The path's room is added to the learned ones and is never learned itself, because it is a guess. A destination the player has chosen since the quest began is left alone. With no room at all one terminal line says what is missing: type `recall` once so the route can find the room (with the path from recall in words), that the path leads nowhere on the map, or that a room is learned when a quest master gives a quest. Nothing is sent to the game and nothing walks until the player presses Walk. The way back ends at the hand-in or the congratulation, and a new quest line replaces it (also with the option off). Any quest route, of the item or of the way back, also ends when the quest master names a stolen item (a new quest, and an Elite one has no place line to replace it) and at `Quest cleared.` (the player gave the quest up with `pq clear`), with the option on or off; a destination the player chose is never touched.
- The steps of an Elite quest (game grammar read from two evenings of play: 11 of 11 completed Elite Finds were two question steps then one action; other quest types and difficulties are not seen yet): the game prints "Question the <npc> at <room> in <area>." (the last step "Look for the cache at <room> in <area>.") at the request, at `pq info` and after each `pq question`. `parseQuestLine` reads them like the place line (room first, then area, every reading of a title that holds "in"), so each step's rooms become the quest destination in turn (several rooms may share a title: the route takes the nearest). At the spot the room text carries the quest's hint, the command in bright yellow at the end of a flavour sentence ("… PQ lift plank", also question, move, search, dig, open, free); `parseQuestHint` reads only that yellow span, so the help text and a player quoting the words do not match. With the option on the route tells the command once per step ("You are at the quest spot. Type: pq lift plank") and adds it to the destination's label. Nothing is sent: typing it is the player's, or the quest bot's when it is in full automation (Phase 10 of the quest-tool item). Since 2026-12-24 the question hint is printed as two yellow spans, "PQ QUESTION x or PQ ASK x"; the bot sends the question form and never the ask.
- Where quests are given (`questGivers.ts`): every time the quest master gives a quest (the "The ... says 'Look in the general vicinity of ...'" form, or the "The ... says 'Vile thieves have stolen ... from the royal treasury!'" speech, which Elite quests have in place of a place line; never the speakerless `pq info` line) arrives while the locator is SURE of the player's room, that room is added to a list kept per world in this browser (key `quest-givers:v1:<world>`, entries `{ roomId, count, lastSeen }`; never logged or synced). It learns with "Guide me for quests" off too. The two lines of one Normal quest count once (5 seconds, same room). A room seen again raises its count and date; the list holds 20 rooms (the fewest quests, then the longest ago, leaves first, never the room just learned); a room not seen for 180 days is kept but not used. A damaged stored value reads as an empty list and a bad entry is left out. It exists because there are several task masters and the nearest is the way back.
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
offers none) and cannot cross an ocean to another continent; Portal and Nexus say neither and may cross continents, but each needs a glittering stone held in the hand. When `stoneContainer` names a container the walker sends `get glittering <container>` and `hold glittering` before the portal or nexus cast, so the stone is taken out first; empty, it assumes the stone is already held. A shortcut that moved nothing is dropped for that
destination.

## Gate sightings in the no-route answer

When no way is found, the panel may add what the site has *seen* of gates to the destination's area and to each listed approach area (`gateRules` of `/api/agent/areas`, joined to map areas by `areaMeta.gateRulesOf`, carried on the no-route state as `gateRules`). `gateHints.ts` words it and nothing else: one or two casts that worked read as things that happened ("a gate has worked here once, cast from the ocean"), and only from `GATE_PLAIN_AT` (3) successes on does it say how it goes ("a gate works here from the ocean (4 of 5 casts worked)"). No success, or nothing known, says nothing. It is a hint, never a route step: the router does not read it and nothing is sent to the game. The counts come from the owner's one-off log job (`DSL/Server/Docs/GateFacts.md`); a site without the file serves no `gateRules` and the panel is unchanged.

## After diagrams (as built)

### W1: getting somewhere using the map

```mermaid
flowchart TD
  A["Player opens the map window"] --> B["Locator places the player"]
  B --> C["Picture shows a red dot"]
  A --> D["Player picks a destination: selects a room and presses Route in the route window, presses Go on a search match, a place or an area list row, or a quest line or tale step sets it"]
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

### W1: choosing a place by name (web and phone)

```mermaid
flowchart TD
  A["Player presses Go on a continent, area or part of an area, from the area list or the search"] --> B{"A continent?"}
  B -->|"yes"| C["Destination: the continent id and no rooms"]
  B -->|"no"| D["Destination: the rooms of the area or part"]
  C --> E{"Player already there, by room, area or continent?"}
  D --> E
  E -->|"yes"| F["Arrived"]
  E -->|"no"| G["Web asks route-areas, with toContinent for a continent. The phone works out the areas itself"]
  G --> H["findRoute stops at the first listed room, or the first room of a goal area"]
  H --> I["Route drawn and listed"]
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
    W->>G: one move command, given 8 s plus the lag the game still has queued to be placed (15 s for a shortcut)
    G->>R: room data, placed by the position service
    R->>W: marker moved, or a new route from where the player is
    W->>W: settle, then send the next step (a refusal "is closed" is opened and tried once, and any refusal ends or replans at once, whatever the lag)
    W->>W: stop with a line on a fight, a failed move, another move, doubt about the room or a lost connection
  end
  P->>W: Stop, emergency stop or closing the route window
  W->>W: clear timers and listeners, send nothing
```

### A route crosses into a room by a typed command

```mermaid
flowchart TD
  A["Destination room"] --> B["findRoute: exit edges, start-room shortcuts and typed edges (cost 1, they leave only their own room)"]
  B --> C["routeSteps: a typed edge's step has no direction and carries its command (enter tempest) and typedState"]
  C --> D["Route panel: the command, and has worked before, not confirmed while the link is a candidate"]
  D --> E["routeWalker sends step.command (unchanged)"]
  B --> M["Goal behind an avoided maze or air: only the area rule is lifted for the goal's own areas, so the answer names the option and offers Allow"]
  B --> X["Typed link with unknown target or in conflict: never crossed, counted as an unreliable skip"]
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

### W6: the way back to the quest master

```mermaid
flowchart TD
  S["Step line: Question the npc at a room in an area, or Look for the cache"] --> S2["Destination: the rooms of that title in the area, replacing the last step"]
  S2 --> S3["Yellow hint at the spot: told once per step, shown in the destination name, nothing sent"]
  S3 --> A
  A["Line: You get the quest item"] --> B["endQuestRoute: abort a lookup, clear a quest or quest-master destination"]
  B --> C{"Guide me for quests on?"}
  C -->|"no"| Z["Nothing set"]
  C -->|"yes"| R{"Did pq info name the task master, and does the map have that room?"}
  R -->|"yes"| G
  R -->|"no"| D["findTaskMasters: usable quest-giving rooms, plus the room followed from the recall room along the bot path"]
  D --> E{"Any room?"}
  E -->|"yes"| G{"Did the player choose another destination meanwhile?"}
  G -->|"no"| F["Destination Quest master, route window shown, the route takes the nearest"]
  G -->|"yes"| Y["Left alone"]
  E -->|"no"| H["One terminal line: type recall once with the path in words, or the path leads nowhere, or a room is learned from a quest"]
  F --> I["Hand-in, congratulation, Quest cleared, a stolen-item speech or a new quest line ends or replaces it"]
```

### W7: where the task master rooms come from

```mermaid
flowchart TD
  A["Quest engine sees its first event"] --> B["Registers a provider of the quest master directions (home, pq route set edits applied)"]
  C["recall sent"] --> D["Recall tracker remembers the next arrival the locator is sure of as the recall room, not the room the player left"]
  X["bind sent"] --> Y["Recall tracker forgets the recall room, kept or not"]
  K["Recall room learned"] --> M["Kept in this browser for the world and the character in the game (route/recallStore.ts), so a reload or a new login still knows it"]
  Z["Game line: You will now recall to this room."] --> W["Recall tracker takes the room the player stands in, if the locator is sure of it, else nothing"]
  T["pq info line: Return to the task master in a room of an area"] --> U["Map lookup by area name and room title, kept for this quest"]
  U --> F
  U --> R
  Q["Quest master speaks a quest while the position is sure"] --> R["Quest giver store keeps the room with a count and the last day seen"]
  P["Pickup, guide me on"] --> F["findTaskMasters: usable givers, plus the provider directions followed from the recall room"]
  B --> F
  D --> F
  R --> F
  F --> G["The found room is a goal only. It is never written to the list"]
```

### W8: the quest bot walks to a quest spot and acts there

```mermaid
flowchart TD
  S["pq start typed (Quest difficulty Elite, Guide me for quests on)"] --> Q["send pq request find elite"]
  Q --> K{"Which quest line?"}
  K -->|Normal Find| A["the unchanged Normal flow"]
  K -->|Elite Find| E["the guide sets the step as the destination"]
  K -->|other type or difficulty| X["stop with one line, send nothing more"]
  E --> W["start the route walk through features/questWalk.ts"]
  W --> H{"Arrived: look once, hint within 6 s?"}
  H -->|no, other rooms of the step left| W2["narrow the destination to the unvisited rooms and walk again"]
  W2 --> W
  H -->|no, none left| X
  H -->|yes| C["send the hinted command once"]
  C --> L{"Next step line, uncover line or 20 s"}
  L -->|step line| E
  L -->|uncover line| G["get all.keyword, pickup read with isQuestItemPickup"]
  L -->|20 s| X
  G --> R{"Task master destination shown and the walk can start?"}
  R -->|yes| B["walk back, pq complete and worth on arrival"]
  R -->|no| O["the old way: recall, the home path, pq complete"]
  B --> N{"Hand-in within 20 s?"}
  N -->|yes| D["rest and the next quest"]
  N -->|no| O
  O --> D
```

### The Quest tool's use of the map (Normal quests and the route check)

- **A Normal quest by the map.** With "Guide me for quests" on and the quest tool's `normalByMap` setting (default on), the guide's destination for a Normal quest (the area and room lines of the quest master) is walked by the route and the engine then combs the destination's rooms one at a time (`mapComb` in `questEngine.ts`): `get all.<item>` once per room, the game's "I see no <item> here." marks a room empty and `QuestWalk.narrow()` keeps only the rooms not visited, a pickup line ends the comb. An area the map cannot walk, or the setting off, falls back to the old path tables.
- **The route check.** The Quest window's Routes tab follows a home's walks over the same graph from the recall room the position tracker remembers (`sharedRecallTracker().recallRoomId()`), with the player's route overrides applied, through `checkPath()` (`features/questing/pathCheck.ts`) and `openRouteGraph()` (`features/worldmap/useWorldMap.ts`, the graph of the shared quest guide). It reads the map only and sends nothing; it names the first step with no exit, only an unsure link, an unmapped room or unreadable text. A hall or tower the community map lacks (Shadow's) is reported as unmapped, not as a wrong path.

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

## The phone app

Work item `2026-12-17_mobile-goal-route-navigation-on-the-map`. The phone's world-map tab (repository `shatteredarchive-mobile`, `dsl-client/features/world-map/route/`) has the first version: **show and walk**. The player chooses a room (or a whole area), sees the route drawn and the steps listed, and walks it with Stop and the emergency-stop key. It has no route options, quest or tale guidance, or gate shortcuts yet.

- **What is shared**: the search itself. `findRoute.ts`, `graph.ts`, `steps.ts` and their cases (`services/shattered-maps-core/src/route/cases.json`, run by `cases.test.ts` here and `route-cases-test.ts` on the phone) are **generated copies**: `scripts/check-locator-parity.mjs` has two groups (`locate` and `route`), writes the phone's `features/world-map/route/shared/` and fails on any drift, and refuses an import it cannot resolve. Everything else (destination, graph reading, service, walker, panel) is a hand-written port: change a pair together.
- **Two owner decisions** (2026-12-17): the walk continues in the background only with the app's *Stay connected in the background* on (it joins the run-hold registry), and `run-hold.ts` is what ends it otherwise; the walker is bound for the life of the app, so closing the map screen never stops a walk.
- **Differences from the web**: the phone searches with the defaults only (mazes avoided, locked doors refused), reads the map through `fetchArea` and `fetchRoomArea` and works the area corridor out itself instead of calling `route-areas`, and its destination sources are a tapped room, an area, a named part of one and a continent (a search match is routed by opening it). A continent is searched with its areas as `goalWithin`; without `route-areas`, a way that crosses more areas than a search loads (60) answers that it is too long to search.
- **Walk's guards** are the web's: a sure position, in the game, not fighting, automation not held; a shut door is opened once; every end writes one terminal line.

### When the options leave no way: what the window says and offers

Work item `2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates`. `routeService.ts` `diagnose` (the reason) and `suggest` (the areas), `MapRoutePanel.tsx` (the words), `routeSettings.allowPatch` (the Allow button).

```mermaid
flowchart TD
  A["No route under the options"] --> B["Lift each option that is on, one at a time"]
  B --> C{"A single lift gives a way?"}
  C -->|"yes"| D["blockedBy = that option, via = the areas the way crosses"]
  C -->|"no"| H{"Two or more options on?"}
  H -->|"yes"| I["Lift all, then put each back and keep it back if a way remains"]
  I --> J{"A way with all lifted?"}
  J -->|"yes"| K["blockedByMany = the smallest set, via = the areas crossed"]
  J -->|"no"| L["nothingHelps = true"]
  H -->|"no"| L
  D --> M["Panel names the option and the areas it would use, with an Allow button"]
  K --> M
  L --> N["Panel says no route option opens a way"]
  M --> O["Allow sets the settings and the route is searched again"]
  M --> P{"The site answers /approaches?"}
  N --> P
  P -->|"404, unreadable or offline"| Q["Panel text only"]
  P -->|"found"| R["List: areas within two zones with a way under the options, the player's own area dropped, N more not shown"]
  R --> S["Each area and the destination add the gate sighting the site holds (hedged), see below"]
```

### Where the gate sightings in the no-route answer come from

Work item `2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates`. The owner runs a one-off log job; the site only serves the file it makes.

```mermaid
flowchart TD
  A["Docker game-server jsonl logs (the owner's machine only)"] --> B["DockerGateFactsProcessor reads settled logs (IncrementalScan)"]
  B --> C["GateFactsMiner counts casts, arrivals and the sector cast from, per gatepost area"]
  C --> D["Server/Data/gate-facts.json: counts only, reviewed and committed by the owner"]
  D --> E["GateFactsStore loads it (missing or damaged means no facts)"]
  E --> F["AgentWorld.Area adds gateRules to the rows it names"]
  F --> G["GET /api/agent/areas"]
  G --> H["areaMeta.gateRulesOf, carried on the no-route state"]
  H --> I["gateHints.ts words it as a sighting in MapRoutePanel"]
```

### W1 on the phone: getting somewhere using the map

```mermaid
flowchart TD
  A["Open the map tab"] --> B["Position service places the player"]
  B --> C["Screen draws the area with the red dot"]
  C --> D["Player taps a room (also after a search opened it), or presses Route in an open area's header"]
  D --> E["Destination store holds one destination (memory only)"]
  E --> F["Route service searches from the placed room over the loaded areas"]
  F --> G{"Placed room sure?"}
  G -- "yes" --> H["Route state route, steps listed in the panel"]
  G -- "no" --> I["Route state tentative: say which room (I am here)"]
  H --> J["Page marks the route rooms, rings the goal, draws the line"]
  I --> J
  F --> K["No route, limit, error or unavailable: the panel says why"]
  H --> L["Arrival in the goal room: the panel says so and Clear removes the destination"]
```

### W2 on the phone: walking a route

```mermaid
sequenceDiagram
  participant P as Player
  participant S as Map screen panel
  participant W as Walker (app lifetime)
  participant C as connectionManager
  participant G as Game
  participant X as Position service
  P->>S: presses Walk
  S->>W: start (player press only)
  W->>W: checks sure position, in game, no fight, no emergency hold
  W->>C: sendProgrammatic next move
  C->>G: the move
  G-->>X: room data
  X-->>W: placed arrival in another room
  W->>W: pause 350 ms then next step
  P->>W: Stop or the stop key at any time
  W-->>P: terminal line Walk stopped with the reason
```

## Typed exits in the game client

- `api.ts` `asTypedLinks` keeps the `typedLinks` of each area page entry by entry (a bad id, command, state or target is dropped, never an error; a number out of range
  becomes 0) and puts them on the area's map file only when there is one. `route/routeGraph.ts` reads them into a table by start room and gives
  each as an edge `{ kind: 'typed', dir: null, command, state }` of its own room; a typed link with no target gives none. The search, the step list and the walker
  need nothing more: the walker sends `step.command` as it is, waits while the room placed is still the one it left, and answers a "closed" refusal of a typed
  step by ending the walk (only a compass move is opened with `open <dir>`).
- The corridor (`areaCorridor`) is read from the index's compass `areaLinks` and does not see typed links. When no compass way joins the start and goal areas it is
  null and only the load cap bounds the search, so an area reached by a typed exit alone still loads.
- Tests: `routeGraph.test.ts` ("exits by a typed command"), `routeService.test.ts` ("an exit by a typed command"), `routeWalker.test.ts` ("a typed exit"), `api.test.ts`.

## Your own portals

A fixed portal the player recorded ("in this room, `enter <keyword>` leads to that room") is routed through like any exit, on or off continent. The record is
`mine/portalStore.ts` (IndexedDB, per world, never sent to the site). The player adds them with **Add fixture…** (`surfaces.md`).

- **Laid on when read.** `mine/portalOverlay.ts` adds the exits to each room as `routeGraph.expand` hands it out, for skeleton and page rooms alike, so nothing
  cached holds or misses them. A portal replaces a published typed exit with the same command, including one switched off (`conflict`). A portal whose
  destination area is not on the index is left out.
- **Which areas load.** The site does not know the player's portals. Area corridors count one extra link per portal, and those areas are added to the ones
  `route-areas` names; a "no way" from the site is treated as "cannot say" (`layeredApi.ts`).
- **Changes.** The route service searches again when a portal or an own room changes. Areas holding own rooms are excluded from the route skeleton, because
  they change without the map version changing.

- **A portal that does not work.** A typed step that moves nobody (the walk times out, or the game refuses it) ends the walk with a line naming the command; one
  that lands off the route is searched again and the walk says so. Either way that exit, the player's own or a published one, is left out until the destination
  changes. Nothing is stored.

```mermaid
flowchart LR
  A["Destination set"] --> B["Ask site which areas the way crosses"]
  B --> B2["Add areas reached through own portals"]
  B2 --> C["Route graph lays own portals over each room when read"]
  C --> D["Route skeleton skips areas holding own rooms"]
  C --> E["Walker sends each step"]
  E --> F["A portal that did not land is left out and named"]
```

## Your own named routes

`route/namedRoutes.ts` keeps them per world in this browser (`routes|<world>`), in the core's `NamedRoute` shape (`submission.ts`: rooms, marked rooms, the areas
they lie in). A route is saved from the route on screen or recorded by `route/namedRouteRecorder.ts`, which hears `positionService.onPlaced` only and ends the
recording, keeping what it has, when the position is unsure or lost or the connection closes.

Following sets a destination with `via` (`route/namedRouteFollow.ts`): every room of the route (setting `namedRouteMode: 'exact'`, the default) or the start, the
marked rooms and the end (`'waypoints'`). The service searches leg by leg, loading the route's own areas and the way to its start; the site's `route-areas`
is not asked. With exact steps, once the player is on the route each next room must be one way away, else the state is `unavailable` with reason
`broken-route` naming the step. Arrival is reaching the last of the rooms in turn, so a route may pass its own end. Picking one sends nothing until **Walk**.

```mermaid
flowchart LR
  S["Save the route shown, or record a walk"] --> L["My routes"]
  L -->|"Follow"| V["destination with via rooms"]
  V --> A["search: here to the start"] --> B["then leg by leg"]
  B -->|"a saved step is gone"| X["broken-route, names the step"]
  B --> W["Walk"]
```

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
