# Scope: The map router avoids affiliation-locked paths, and players can mark a path they cannot follow

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ b37f9e59 (DSL @ 9c5b01964, shatteredarchive-mobile @ a34f99b; all
three have uncommitted changes in the router files) · Date: 2026-12-20
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

The router sends players through the Conclave common room from one tower to another, which needs robe memberships no single character has. For now,
those crossings between the black, red and white towers are to be blocked by default. Players are also to be able to mark "this is not a path I can
follow", whether the game has changed or the way is locked to a group, because the game shows no message that says so.

## What the map holds (local published map of 2026-12-19, `abcb8abc9b3b30de`)

- The area **Conclave Common Rooms** (`az-a281`, 13 rooms) has one room, **Conclave Common Room** (`az18052`), that links straight to the third
  floor of the White Tower (N, `az18051`), Red Tower (SE, `az24064`) and Black Tower (SW, `az24049`), and each of those links back.
- The three towers are on three different continents, so the common room is a two-step cross-continent shortcut. That is why it wins searches.
- The only other exit from the area to the outside is from "Inside the Face of the Cliff" (to the ocean); no mapped exit joins that room to the
  rest of the area. So on this map every through route across the area is a tower-to-tower crossing. The "Central Hall of Advanced Studies" has six
  exits with unknown targets.
- All these links are unconfirmed (`candidate`, confidence 0.4, imported 2019).
- The map has no way to say that an exit is restricted to a group: `Link` carries a state and an optional door only
  (`services/shattered-maps-core/src/schema.ts:222`).

Measured on the local site (`GET /api/world-map/route-areas`, third floor to third floor), once as is and once with the existing `avoid=az-a281`:

| Pair | Cost through the Conclave | Cost without it | Without it and avoiding oceans |
|---|---|---|---|
| Black to Red | 2 | 44 | no way |
| Black to White | 2 | 81 | no way |
| Red to White | 2 | 57 | no way |

Whether the longer ways can be walked in the game was not checked.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Shared search (`services/shattered-maps-core/src/route/`) | Decides which rooms and exits a route may use. Has `avoidAreas` (start and goal areas exempt); has no rule about one room, one exit, or where the path came from | change | `graph.ts:72`, `graph.ts:76`, `findRoute.ts:169` |
| Web route service and options | Builds the search options, names what blocks a route (`blockedBy`), offers Allow | change | `apps/game-client/src/features/worldmap/route/routeService.ts:44`, `:139`, `:677`; `routeSettings.ts:11` |
| Web route window | Where a player would see the block and mark a path | change | `apps/game-client/src/components/MapRoutePanel.tsx`, `MapRouteSettings.tsx`, `RouteWindow.tsx` |
| Walker and quest bot | Walk the route the service gives; a move that is not confirmed stops the walk (`routeWalker.ts:28`) | follows the route service | `routeWalker.ts`, `features/questWalk.ts` |
| Site route endpoints (repo `DSL`) | Its own copy of the search picks the areas the client loads, and `/approaches` suggests start areas. If it disagrees with the client, the client can report no route although one exists | change | `Server/Server.Dsl/AgentApi/WorldMapApi.cs:371`, `:491`; `WorldRouteService.cs` (`dsl` and `sandbox` worlds) |
| Phone app (repo `shatteredarchive-mobile`) | Searches on the phone with defaults only and no options, so it has the same fault | change (block and marks) | `dsl-client/features/world-map/route/route-service.ts:100`; `route/shared/findRoute.ts` (generated copy, `scripts/check-locator-parity.mjs`) |
| Personal map layer (`features/worldmap/mine/`) | Adds the player's own rooms over the published map; found no way to remove or bar an exit | unaffected unless marks are kept there | `mine/layeredApi.ts` |
| Map cloud backup | Not touched: marks stay on the device (decision 3) | unaffected | `docs/shattered-maps/map-backup.md` |
| Docs | Developer: route guide and world map API. End users (players): "Get me there" in the user guide, plus the in-app map help | change | `docs/shattered-maps/route-guide.md`, `world-map-api.md`, `user-guide.md`; `components/MapHelp.tsx` |

`apps/copilot-server` reads map data but no use of the shared route search was found there (`logPath.ts:92` is its own breadth-first walk over
log-derived rooms).

## Stakeholders

- **Players using the route guide** (web and phone): routes get longer or stop existing where the Conclave was used.
- **Players who do belong to a robe order:** a blanket block takes away a way they may be able to use.
- **Quest tool / quest bot users:** Elite quests walk the route by themselves, so a blocked or marked path changes where the character is sent.
- **Owner:** defines which crossings are locked; deploys the site if the endpoints change.
- **Other repos:** `DSL` (site), `shatteredarchive-mobile` (phone).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Published map (areas, rooms, exits) | Public | Read | None |
| The character's clan from `login_data` | Personal | Read (already received) | Newly used by the router; not sent or logged |
| Built-in list of blocked crossings (room ids) | Public | Read | New |
| A player's marks (room or exit ids) | Internal | Write, Store (browser) | New; see Decisions |
| Marks kept per character (character name in the storage key, as gate records are) | Personal | Store (browser, phone), ids also sent | New; room ids (no character name) are sent to the site with the route question and can appear in its request logs (decision 7) |

## Inputs for sizing

Not sized: that is for a human.

- Repositories: 3 (`ShatteredArchive`, `DSL`, `shatteredarchive-mobile`).
- Search implementations that must agree: 3 (shared `findRoute.ts`, copied to the phone; site `RouteAreas`; site `Approaches`).
- Test files in the area: 20 `*.test.ts` in `worldmap/route/`, the shared search's `findRoute.test.ts` and `cases.json`, 4 site test files
  (`World*Route*`, `WorldMapApproachesTests`), 5 phone `route-*-test.ts`.
- Avoid options today: 7 (`routeService.ts:44`).
- New storage: 1 per-character record of marks, on web and on the phone. No migration.
- Screens: the web route window and the phone route panel each need a way to mark a room and to undo it.
- Deploy artifacts: web client; site, if the endpoints change; phone build.
- Unknowns listed below: 7.

## Dependencies and order

- The router files in all three repos have uncommitted work (among it `.ai-plans/active/2026-12-19_route-to-continents-areas-and-subzones`, which
  awaits sign-off). This item edits the same files.
- The site's new parameters are optional, so the site can ship before the clients (see tech-plan.md).
- "For now" separates the built-in block from the marking mechanism: the block does not depend on the marks.

## Risks and unknowns

1. Whether other robe, clan or kingdom locked passages exist elsewhere on the map. Nothing in the data marks them.
2. Whether the longer ways found without the Conclave are walkable.
3. Whether routes that avoid oceans lose all ways between the towers for other room pairs as well (three pairs were tested).
4. Whether the Simulacrum (`sandbox`) map has these rooms; not checked.
5. The unknown-target exits in the Central Hall may lead somewhere that makes a second way across the area.
6. What the game does when a character without the robes tries the exit (the walker's behaviour there is untested).
7. The clan value `login_data` sends for the three robe orders.

A wrong rule in either direction costs the player: too wide hides real ways for robe members, too narrow keeps sending players to a shut way.

## Out of scope

- Reading alignment, god or class from `score` for locks, while no passage that needs them is identified (confirm in the plan).
- Removing the tower links from the published map (they are real for members).
- Finding and listing other locked places in the world.
- The router's "explore the unknown" modes and the neighbouring-zone and gate work, which have their own items.

## Decisions for the human

Answered by the owner on 2026-12-20:

1. **Tower crossings:** "White, black, and red robe should be able to go through their own tower and the conclave commons, but never cross-tower."
   Tower to common rooms and back stays allowed; tower to another tower through the common rooms is blocked. No switch turns this off.
2. **What a mark blocks:** the whole room. Consequence: marking the Conclave Common Room itself would also close the player's own tower to
   everything behind it; the built-in rule, not a mark, is what handles the crossing.
3. **Who a mark applies to:** the character, kept on the device. Not synced, not shared.
4. **Phone app:** in scope, with both the block and the marking ("Both, everything"). Web first, then the phone.

5. **Which robes the character wears** (owner): "robe color is based on clan, which is defined as part of the login data gmcp for clan - users
   may be clanned or in a  kingdom, a user rarely changes this, it is an affiliation setting on login. Similarly, other organization marks are
   alignment (good, neutral, evil), god, and class. Those come from score".
   So the router uses the character's clan to decide which tower's link to the common rooms is open to them. Reading it is in scope.

### What that adds

| Affiliation | Source named by the owner | Where the client has it today |
|---|---|---|
| Clan (robe colour), kingdom | GMCP `login_data` | Typed in `types/types-global/src/gmcp-types/login-data.ts:3` (`is_clan`, `clan`, `is_kingdom`, `kingdom`); web emits `game:character-login`; the phone reads it in `features/chat/chat-membership.ts:66` |
| Alignment, god, class | `score` | No reading of these from `score` for affiliation was found; Autopilot takes alignment as a setting the player enters |

- The robe clans are named `Black Robes`, `Red Robes` and `White Robes` in the who-list reader (`core-plugins/people.plugin.ts:33`). The exact
  spelling `login_data` sends for them was not checked.
- No locked passage that depends on kingdom, alignment, god or class is identified yet; only the robe towers are.
- Decision 6 answers what a route does with no robe or an unknown clan.
6. **No robe, or clan not known** (owner, asked while planning): all three tower stairs are closed to them.
7. **Sending marks** (owner, asked while planning): the client may send marked room ids, without a character name, with the route question.
8. **Gate on the clan** (owner, reviewing the plan): "This should just be gated to the clan, not translated into a robe".
