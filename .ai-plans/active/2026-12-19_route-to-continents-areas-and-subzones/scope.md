# Scope: The map router can navigate to a continent, an area or a subzone, ending at the closest room that fits

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ b37f9e59 (45 uncommitted entries in the working tree), DSL @ 9c5b01964,
shatteredarchive-mobile @ a34f99b · Date: 2026-12-19
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

The player chooses a continent, an area or a subzone as the route destination, and the route ends at the closest room that belongs to the selection.
Decided by the owner on 2026-12-19:

- **Subzone** means a sub-area such as Gahboom Factory, held as a named **map subzone** inside its parent area.
- The route rules apply **on the way only** (today's rule). The arrival room is not checked against them, so it may be water, a maze or inside an
  avoided kingdom or dangerous area. (Corrected during planning: the route ends at the first room of a continent it reaches and never travels through
  that continent, so avoidance is not switched off across it.)
- **Web and phone** both get it.
- A selection is made from the **area list headings** and from the **search box**.

## What exists today

| Selection | Today |
|---|---|
| Room, search matches | Can be chosen (`apps/game-client/src/features/worldmap/route/destinations.ts:11-25`). |
| Area | Can be chosen: **Go** beside an area in the area list ("Go to the nearest room of this area", `components/MapAreaPicker.tsx:102-112`), or **Route** while an area is being viewed (`components/WorldMapWindow.tsx:845-851`). Every room of the area is a goal and the cheapest one wins (`destinations.ts:27-35`, `services/shattered-maps-core/src/route/findRoute.ts:173-182`). |
| Continent | No way to choose one. |
| Subzone | No way to choose one. In the published map every one of the 391 areas has exactly one subzone, named "Main". |

Sub-areas on the published map (counted from the DSL repo's `wwwroot/data/world-map` files). The site flags three area definitions as sub-areas
(`AreaFlags.IsSubArea`); none of them is a map area of its own:

| Sub-area | Its rooms are in the map area | Seen on the map |
|---|---|---|
| Gahboom Factory | Gahboom Hill (140 rooms in all) | factory entrance, workshop and Fling-fall Cavern room titles |
| Gahboom Philosophy Guild | Gahboom Hill | 5 rooms titled "Philosophy Guild" |
| Dreadwood Glade | Dreadwood Forest (27 rooms in all) | rooms titled "Dreadwood Glade" |

Which rooms make up each sub-area is recorded nowhere that was found: the area definitions hold gateposts, level range and walk directions, not a room
list (`DSL/Server/Server.Dsl/Areas/Arkania/GahboomFactory.cs`).

"Closest" today means the lowest route cost (moves, with doors and gates priced), not distance on the picture (`findRoute.ts:212-213`).

How the route rules treat a destination today, which the owner chose to keep:

- A goal is returned before the avoid check (`findRoute.ts:173-199`; the site's copy does the same, `WorldMapApi.cs:437-438`), so the arrival room may be
  water or maze while that is being avoided.
- The area avoid rule is lifted for every area that holds a goal (`findRoute.ts:96-97,154`, `WorldMapApi.cs:410-415`, `routeService.ts:271-280`).
  For a subzone this lifts it for the whole parent area.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` route feature | Destination shape and builders (continent, subzone), goal areas, the site question, arrival, what the panel says | change / new | `route/destination.ts:7-21`, `route/routeService.ts:271-280,331-332,398,642-655` |
| `apps/game-client` map windows | Go on continent headings; continents and sub-areas as search results | change | `components/MapAreaPicker.tsx:93-115`, `components/MapRoomSearch.tsx`, `features/worldmap/search.ts`, `components/MapRoutePanel.tsx` |
| Published map data and its producers | Gahboom Hill and Dreadwood Forest split into named subzones | change | `services/shattered-maps-core/scripts/` (`add-area.mjs` can split a new area by sector; no script that splits an existing area into chosen subzones was found), DSL repo `wwwroot/data/world-map` |
| DSL repo, C# site | `GET route-areas` takes at most 200 goal room ids or **one** area id; `GET approaches` takes one area id; neither takes a continent. The map index lists no subzone names | change | `Server.Dsl/AgentApi/WorldMapApi.cs:355-356,383-387,485-501`, `Server.Web.Public/Controllers/WorldMapControllerBase.cs:72-83`, `WorldRouteController.cs:38-64`; index shape read by `apps/game-client/src/features/worldmap/api.ts:251-272` |
| `services/shattered-maps-core` route search | Takes goal room ids only. Its avoid rules stay as they are. Shared with the phone as generated copies | change only if the design needs a new goal form | `route/findRoute.ts:81-97`, `scripts/check-locator-parity.mjs` |
| `shatteredarchive-mobile` | The same selections; today it has room and area destinations, its own route service and no area-list headings or search routing to compare with the web's (not checked) | change | `dsl-client/features/world-map/route/destinations.ts`, `route-service.ts:94-237`, `route/shared/` |
| Docs | Developer and player documentation of the route | change | `docs/shattered-maps/route-guide.md`, `world-map-api.md`, `user-guide.md`, `components/MapHelp.tsx:77-118` |

Entry points and consumers of the destination in the web client (files that import `destination` or `destinations`): `MapRoomSearch.tsx`,
`WorldMapWindow.tsx`, `route/candidate.ts`, `route/destinations.ts`, `route/questGuide.ts`, `route/routeService.ts`, `route/routeWalker.ts`,
`route/taleGuide.ts`, `useWorldMap.ts`. `features/questWalk.ts:92` also sets a destination (a copy of the shown one with other rooms).

## Stakeholders

- **Players (web and phone):** get the new selections.
- **Owner:** confirms which places are sub-areas and which rooms each holds; publishes the map and deploys the C# site to production.
- **Other worlds (Simulacrum and the local world):** the route feature and `/api/world-route/{world}` serve them too.
- **Other readers of the map's subzones:** the Shattered Maps app (draws each subzone separately, `docs/shattered-maps/app.md:114`), the MUD Builder
  export of an area or subzone (`builder-export.md`), the locator and search on the site.
- **Quest and tale guidance, quest bot:** set destinations through the same store; a change to the destination shape reaches them.
- **Docs readers:** route guide, API doc, user guide, in-app map help.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Published map: continents, areas, subzones, rooms, sectors | Public | Read; Write (new subzones) | Subzone names added |
| Chosen destination (room ids, label) | Internal | Store (memory only, one per world) | May hold a continent's rooms or name a continent |
| Player's current room, sent with the route question | Personal | Send (existing `route-areas` call) | None intended; whether the web server records the query string was not checked |
| Route options (avoid rules, kingdoms) | Internal | Read, Store (browser), Send (existing call) | None |

No Restricted data.

## Inputs for sizing

Not sized: that is for a human.

- Repositories involved: 3 (ShatteredArchive, DSL, shatteredarchive-mobile).
- Web client non-test files importing the destination: 9 (grep over `apps/game-client/src`).
- Existing web tests nearby: 20 test files in `features/worldmap/route/`, 16 `Map*`, `WorldMapWindow*` and `RouteWindow` component test files.
- Phone: 5 hand-written route files, 4 generated or shared files, 7 route and destination test files.
- Site: 2 endpoints take a destination (`route-areas`, `approaches`); 1 route-areas test file seen (`Server.Dsl.Tests/WorldMapRouteAreasTests.cs`).
- Map data: 2 areas to split for the 3 flagged sub-areas.
- Published map by continent (rooms / areas): Althainia 7030 / 131, Arkane 5290 / 88, Icewall 4235 / 63, Oceans 3449 / 31, Tropica 1518 / 31,
  Shokono 1491 / 24, Limbo 1304 / 21, Unsorted 41 / 2.
- Limits a continent destination meets today:
  - 5000 rooms per destination (`destination.ts:19`): 2 continents hold more.
  - 200 goal rooms per site question, else one area id (`routeService.ts:642-655`): a destination with no single area is cut to its first 200 rooms.
  - Goal areas are read from the first 8 rooms when a destination has no area id (`routeService.ts:138,271-280`), so the exemption the owner chose to keep
    would cover only some of a continent without a change here.
  - The client lists an area's rooms by loading the area, so building a continent's room list as destinations are built today means loading each of its areas.
  - Suggestions of nearby areas when there is no route are asked for one area only (`routeService.ts:398`).
- 17 areas hold more than 200 rooms. Search cap: 60,000 rooms expanded; the published map holds 24,358.
- Storage keys, migrations, Docker, nginx, ports, secrets: none found that this work needs.

## Dependencies and order

- The working tree has uncommitted changes in files this work touches (`routeService.ts`, `MapRoutePanel.tsx`, `route-guide.md`, `user-guide.md`,
  `world-map-api.md`, `add-area.mjs`), likely from the active Tempest / Moonshard item (not verified). That work needs to be committed or settled first.
- The sub-areas and their rooms are confirmed before the map is split; the split map is published before a sub-area can be chosen.
- Site changes are deployed before the clients rely on them (production deploys are the owner's).
- If the shared search changes, the phone's generated copy is regenerated and checked by `scripts/check-locator-parity.mjs`.
- Related items: `active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates`, `active/2026-12-17_mobile-goal-route-navigation-on-the-map`,
  `active/2026-12-18_map-and-router-for-the-tempest-moonshard-region`, `active/2026-11-19_realistic-world-and-continent-maps` (continent picture),
  `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map` (the router itself).

## Risks and unknowns

- **Which places are sub-areas:** the site flags 3; the owner named Gahboom Factory "as an example", so others may be meant.
- **Which rooms each holds** is not recorded anywhere found. Room titles suggest it but do not settle it.
- **Picture after a split:** the game client draws all of an area's subzones together (`services/shattered-maps-core/src/hierarchy.ts:238-241`), so keeping
  rooms' positions should leave its picture as it is (not tried). The Shattered Maps app would draw the new subzones separately.
- Not checked: whether a later re-import or re-publish of the map would undo a split.
- Not checked: whether production serves the same map as the DSL repo's files counted here.
- Not checked: whether a player's own map layer (`features/worldmap/mine/`) copes with several subzones in an area.
- Not checked: how the walk, the line on the picture and the dimming behave with thousands of goal rooms (the picture only rings up to 20,
  `WorldMapWindow.tsx:540-541`).
- A subzone holding more than 200 rooms would be sent to the site as its whole parent area (none of the three is that big).
- "Closest" can be a border room of a continent. A player already on the chosen continent has arrived at once under the proposal as worded.
- Not stated: whether `Limbo`, `Oceans` and `Unsorted` are offered as continents.

## Out of scope

- New route rules or options, and any change to the existing avoid rules.
- Changes to the published map other than naming the sub-area subzones.
- Gate, portal and nexus behaviour, and the quest and tale features.
- A route action on the continent picture, and a typed command (not chosen).
- Automatic walking: Walk stays the player's own press.

## Decisions for the human (answered 2026-12-19)

| Question | Answer | Consequence |
|---|---|---|
| What is a subzone? | Sub-areas, such as Gahboom Factory | They are not map areas, so the router must be told their rooms |
| How does the router know a sub-area's rooms? | Named map subzones | Parent areas are split in the published map, rooms confirmed by the owner |
| Do the avoid rules hold inside the chosen place? | Only on the way | No rule change; the arrival room is not checked against the rules |
| Is the phone in scope? | Web and phone | The mobile repo is part of this item |
| Where is the selection made? | Area list headings, search box | No continent-picture action, no typed command |

Still open: the list of sub-areas, and whether the three non-geographic continents are offered.
