# Scope: Set a destination on the map and be guided there by the fastest route

Item: item.md · Type: proposal · Scoped against: release/dev @ 36a603ea · Date: 2026-12-05
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT — owner to confirm)

## What the work is

A player picks a room or an area as a destination and is guided there by the fastest route over the published world map. A settings screen lets
the player route around things such as ocean and chosen kingdoms. Guidance can switch on by itself while questing for the task master and while
following a tale (with a list of the tales that are mapped). The owner added after capture: gate posts can be part of a route as shortcuts, checked
against the player's level and whether the player has ever succeeded with them, and the player chooses to use or avoid shortcuts.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/features/worldmap/` | The map client: API client, session, search, settings, position, fog, the player's own rooms. Holds the room graph the route would read. No path-finding exists in it today | change (new module beside it) | `features/worldmap/.ai-context`; grep `shortest\|dijkstra\|pathfind\|findPath\|bfs\|breadth.first\|astar` over `features/worldmap` and `services/shattered-maps-core/src` (non-test files) found only a label comment (`viewport.ts:143`) and `lastArea` variables in `locate/replay.ts` |
| `apps/game-client/src/components/WorldMapWindow.tsx` (1,099 lines) and the `Map*.tsx` components | The window where a destination would be set and the route drawn; already has a room search (`MapRoomSearch.tsx`), area picker, legend, help, settings panels | change | `components/` listing: `WorldMapWindow.tsx`, `MapRoomSearch.tsx`, `MapAreaPicker.tsx`, `MapLegend.tsx`, `MapHelp.tsx`, `MapTutorialCard.tsx` |
| `features/worldmap/position/` (`positionService.ts`, `learnedLinks.ts`, `roomTextBuffer.ts`) | Says where the player is and how sure it is (candidates, each with a confidence); the start of every route | read | `docs/shattered-maps/locating.md`; `positionService.ts:23-65` |
| `features/worldmap/settings.ts` | Existing map settings (floors, labels, fog, here dot, tutorial, browse) kept in one localStorage key with per-field validation; the route options screen would sit beside or inside it | change | `settings.ts:20-23` (`SETTINGS_KEY`, `DEFAULT_SETTINGS`) |
| `services/shattered-maps-core/` | Pure shared map model: `MapFile` types, links (state, `offPage`, `door`), sectors, hierarchy, locator. The natural home for graph code that must run in Node and the browser | change or new file | `docs/shattered-maps/schema.md`; `src/schema.ts:45,221-235` |
| C# site `/api/world-map/*` (sibling repo `C:/Projects/DSL/Server`) | Serves the published map: 8 continents, 392 areas, 24,384 rooms, 77,342 links, 3,694 off-page links. Serves area pages (300 rooms at a time), neighbours, room-to-area, search. No whole-world graph route; areas must be fetched to be walked | change if a graph route is wanted, otherwise read only | `curl /api/world-map/index` on the local site; `docs/shattered-maps/world-map-api.md` |
| `features/plugins/core-plugins/questbot.plugin.ts` (1,943 lines), `questbot-routes.ts`, `docs/game/questbot.md` | The quest bot walks fixed command lists from five hall homes to the quest master and quest areas; the owner says "task master". The code names a "taskmaster" as the quest item handoff (`:1562-1570`). Auto-enable would hook here | change | `questbot-routes.ts:1-12` (route labels), `questbot.plugin.ts:219,520,1562` |
| Tales: the guide book `Server.Dsl/Books/WickedOdiesTales.cs` and the sync job `Server.Jobs/Adhoc/FetchWickedOdiesTalesFromGoogleDocAdhoc.cs` (sibling repo) | The only tales material found: 14 story pages, 12 titled with a place (Hell, Arkane, Althainia, Nordmaar, New Thalos, Darkonin, Thaxanos, Shalonesti, Ganth, Abaddon, Verminasia, Fort Ironclad). It is prose, written from a Google Doc, with no steps, rooms or map ids | read; a mapped-tales list would be new data | grep `PageTitle` in `WickedOdiesTales.cs`; the job's summary comment |
| Gateposts: `Server.Dsl/Models/MapModels/IGatepost.cs`, `IArea.cs:22`, `AgentApi/AgentWorld.cs:72` (sibling repo) | Each area lists gateposts as `{ name, recommendedLevel, notes }`: a creature name to cast Gate at, not a room id. 438 entries in the area files. Surfaced in the agent API and the Directions page | read; a link from gatepost to a map room would be new data | `grep -c "new Gatepost()"` over `Server.Dsl/Areas`: 438 |
| The three transport spells (game rules) | **Gate**: opens a portal to another person or creature and moves the caster; targets more than 3 levels above the caster cannot be gated to; no-recall and private rooms cannot be gated to; cannot cross the oceans to another continent; 48 classes get it, at levels 17 to 44. **Portal**: a lasting one-way portal to the target creature, entered with `enter portal`; needs a special power source whose secret "has been lost"; crosses continents; classes get it at levels 22 to 45. **Nexus**: like portal but two-sided and longer lasting; same power source; crosses continents; levels 35 to 50 | read | `archive_ask` (Gate) and `archive_abilities` (Portal, Nexus) help texts, Abilities expert, 2026-12-06 |
| `features/emergencyStop/`, `docs/game/emergency-stop.md` | Existing stop for automation; any walking the route triggers would have to answer to it | read | `features/` listing; `docs/game/` listing; `questbot.plugin.emergencyStop.test.ts` exists |
| `docs/shattered-maps/` (18 pages incl. `user-guide.md`, `surfaces.md`) and `docs/game/` | Developer and end-user documentation that this feature must be added to | change | `ls docs/shattered-maps`, `ls docs/game` |

## Stakeholders

- **Players of the game client** (the audience of the map window and the quest bot): set destinations, choose avoid options, see guidance.
- **The owner:** decides what "mapped tale" means, owns the published map (`publish-audited.mjs`) and every deploy of the C# site.
- **The quest bot users:** a change to how the quest bot reaches the quest master or quest areas touches a flow that is already automated and tested.
- **The C# site and its consumers** (Directions page, phone app area card) if an endpoint or a published-data field is added.
- **The mobile app** (`shatteredarchive-mobile/dsl-client`, which has a `world-map` tab): the map is shared with the phone through the renderer; whether the phone gets routing is undecided (see Decisions).
- **Documentation:** developer docs (`docs/shattered-maps/`, `docs/game/questbot.md`), end-user map guide (`docs/shattered-maps/user-guide.md`), the in-app map help (`MapHelp.tsx`).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Published map (areas, rooms, links, sectors, doors) | Public | Read | Read more of it: whole continents, not one area at a time, to search a route |
| Player's own added rooms and learned links | Personal (tied to a character) | Read | Used as extra edges when routing; stays local |
| Player's current room and confidence | Personal (gameplay state) | Read | Becomes the route start |
| Destination, route options (avoid ocean, kingdoms, shortcuts) | Internal as settings; Personal if backed up to the account | Store (browser storage) | New persisted settings; storing them in the cloud backup would be a change in who can read them |
| Character level | Personal (in-game identifier) | Read | New use: compared with a gatepost's recommended level and the Gate rule |
| "Has this character ever succeeded with this gatepost" | Personal (gameplay history per character) | Store, possibly Log | New record; where it comes from and where it is kept are open (see Unknowns) |
| Kingdom membership of an area | Public (game data) | Read | Not found in the published map data; source open |
| Mapped-tales list | Public | Store (new data file or table) | New |

No Restricted data is touched. Gameplay history per character is the new Personal data to be stored, and it must not enter logs, screenshots or this item's folder as values.

## Inputs for sizing

Not sized: that is for a human. Facts counted:

- Repos touched: 2 certain (ShatteredArchive, the DSL C# site for gateposts, kingdoms and the tales list), 1 possible (`shatteredarchive-mobile`).
- Published map: 8 continents, 392 areas, 24,384 rooms, 77,342 links, 3,694 off-page links (`/api/world-map/index`, local site).
- Area pages are served 300 rooms at a time (`world-map-api.md`); the map client keeps whole areas in memory per area.
- Terrain words the game sends: 15 sectors, including `ocean`, `swim`, `noswim`, `underwater`, `air` (`docs/shattered-maps/terrain.md`). Sector is mined from logs and not every room has one (audit not done here).
- Oceans: 1 continent ("Oceans", 31 areas, 3,449 rooms) in the published index.
- Doors: links carry `door` or `locked`; open/closed state is not recorded (`schema.ts:234`, `schema.md`).
- Existing path-finding in the map client: none found. Elsewhere in the repo `questbot-routes.ts` holds hand-written command lists; `services/shattered-maps-core/src/locate/` follows links to place the player.
- Quest bot homes: 5 (Wargar, Thaxanos, Shadow, Darkonin, Verminasia; `docs/game/questbot.md:3`); 11 labelled hall routes (`questbot-routes.ts:7-18`).
- Tales: 14 pages in the guide, 12 with a place in the title; 0 with steps or room ids.
- Gateposts: 438 entries in the area files; 0 linked to a map room today.
- Gate-spell classes: 48, learned at levels 17 to 44 (Abilities expert).
- Test files at the top of `features/worldmap/`: 9 (`api`, `localWorld`, `roomText`, `search`, `session`, `settings`, `useWorldMap`, `viewport`, `world`), plus the subfolders and 3 `WorldMapWindow.*.test.tsx`. Quest bot: `questbot-routes.test.ts` and 2 `questbot.plugin.*.test.ts` seen.
- Edge-case classifiers that look relevant to the planner: `world-map-identity.md`, `automation-run-loops.md`, `persisted-settings-and-defaults.md`, `cloud-synced-user-content.md`, `game-data-privacy.md`, `pointer-interaction.md`, `api-response-caching.md`, `local-only-features.md`, `command-templates.md`.
- Unknowns listed below: 9.

## Dependencies and order

- The player's room must be known to start a route. The locator can give several candidate rooms with confidences (`locating.md`); a route needs a rule for that.
- A route needs a graph over rooms across areas. Off-page links lead to named rooms in other areas (`beyond` in the area answer, `GET /room/{id}`), so crossing areas needs more than one area page in memory.
- Moving the player means sending commands one at a time through the plugin API (`api.sendCommand`), as the quest bot does. Any automatic walking depends on the emergency stop and on the automation run-loop rules.
- Gateposts as shortcuts depend on a mapping from a creature name to somewhere on the map, which does not exist.
- Tales as routes depend on the owner (or a data pass) saying which tale steps are mapped.
- Auto-enable for the task master depends on how the quest bot's own hall routes and the map route relate.

## Risks and unknowns

1. **Map completeness and connectedness.** Whether the published graph connects every pair of areas a player would want (one-way exits, mazes and teleport/loop subzones, closed doors, unknown-target stubs) is not known; a route over a gap would send a player into a wall.
2. **Maze, teleport and loop subzones** change exits between visits (`schema.md`); a route through one cannot be trusted.
3. **Ambiguous start.** Many rooms print the same text; the locator may have several candidates. A wrong start sends the wrong first command.
4. **What "ocean" and "kingdom" mean as map data.** Oceans exist as a continent and as sector words, but whether every water room is tagged is not checked. No kingdom field was found in the published map's index or the map client; the C# area model has an `Affiliation` field (`IArea.cs:42`) whose values were not read, so it is unknown if it is the kingdom.
5. **Gateposts have names, not rooms.** Where the creature stands, whether it moves, and whether it can be found at the time are not recorded. The Gate rule (3 levels above, no-recall, private rooms, no crossing oceans) limits when it works; the data holds a recommended level per gatepost and free-text notes.
6. **"Has ever succeeded" has no data source.** Nothing in the client was found that records a Gate result per character. Possible sources (not looked at) are game lines, the visit recorder pattern in `features/worldmap/fog/`, or asking the player. A wrong guess here leads a player to a failed spell mid-route.
7. **Class and spell requirement.** A route over a gate needs the character to know the spell: 48 of the classes get it, at 17 to 44; whether the client knows the character's class and learned abilities was not checked.
8. **Tales.** No machine-readable tale steps exist; the guide is prose (14 pages). A claim that a tale is "mapped" needs a definition and a data owner. The documentation the owner mentions was found only as that book.
9. **Word "task master".** The code and doc speak of a "quest master" and a "taskmaster" (the quest item handoff). It is assumed these are the same NPC the owner means; this was not confirmed.
10. **Automation safety.** Auto-walking is automation; it must stop for the emergency stop, fights and being lost (run-loop rules). The edge-case catalog has `automation-run-loops.md` for the planner.
11. **Mobile.** The phone app has a world-map screen (`shatteredarchive-mobile/dsl-client/app/(tabs)/world-map.tsx`) and a directions screen; it shares the renderer. Whether it knows the player's room (it does not drive the game connection the same way) and what routing there would need was not read.
12. A wrong assumption about the data source (published layer versus the player's own layer) would break either production safety (the local layer must not reach production, per `localWorld.ts` and `world.ts`) or route quality.

## Out of scope

Nothing here is asked for beyond the item: no new map areas or mapping of unmapped zones (the tales list only reports which are mapped), no changes to the map layout or renderer look, no new quests, no cloud sync of routes, no commits or deploys.

## Decisions for the human

1. **Guide or walk.** Does "guiding" mean showing the route (highlight, next step) with the player moving by hand, or sending the movement commands automatically? Showing only is a map change; walking brings in the emergency stop and run-loop rules and the risks in 1 to 3 and 10.
2. **Where the first version appears.** Game client only, or also the phone.
3. **How "mapped tales" is defined.** A list the owner maintains by hand (tale, place, whether a route exists), or derived from tale pages that name a mapped area.
4. **Where "ever succeeded" comes from.** Learned from game lines the client already sees, kept per character; or a switch the player sets by hand per gatepost.

## Decisions made (owner, 2026-12-05)

| # | Decision |
|---|---|
| 1 | **Guide first, walk as an option.** The route and next step are shown; walking for the player is an optional mode (bound to the emergency stop, fights and an unsure position). |
| 2 | **Game client only** for the first version; the phone's `world-map` tab follows later. |
| 3 | **Mapped tales are a list the owner maintains** (tale, place, map area, whether a route exists). |
| 4 | **Gatepost data comes from the C# service** (its continents and areas, which carry the gateposts), **plus the gateposts the user has successfully reached with `cast gate`, `cast portal` or `cast nexus`.** A gatepost is offered as a shortcut once the player has such a success recorded. Taken as the owner's wording: the success record is learned from the game, per character. |

What decision 4 adds to the unknowns: Portal and Nexus are different from Gate (a lasting portal that is entered, a "lost" power source, crossing continents), so a success with each is a different line in the game text and a different state (a portal exists until it fades). Whether a success with one spell makes a gatepost usable with the other, whether the power source is something the client can see the player has, how the success is recognised in the game's lines, and which of the three spells the route should cast, are not decided. A route through an ocean-crossing gate is only possible with Portal or Nexus (the Gate text says it cannot cross oceans).
