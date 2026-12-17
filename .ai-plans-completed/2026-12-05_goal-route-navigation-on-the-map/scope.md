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

## Added scope (owner, 2026-12-06): pinpoint position accuracy

The owner asked, while this work is planned, for the position locator to pinpoint the room as often as it can be determined, using the rooms moved through and their descriptions (Gahboom Hill and Verminasia as test areas), possibly a longer trail (15 to 20 rooms) and hashes of rooms as a "sameness" indicator, measured per area (more for mazes and areas of repeated rooms, fewer for unique ones), with the room storage able to track new data, and with changes to rooms (seasonal events, permanent cataclysms) handled by weights and self-healing. The dot on the map must not lag during quick movement.

### What was measured (counts only; read-only, 2026-12-06, release/dev @ 36a603ea)

Inputs: 418 game-server log files, 79,625 arrivals on the map; the map published by the local site (392 areas, 24,358 live rooms). Scratch scripts only; nothing was changed in the repo.

| Fact | Count |
|---|---|
| Sure positions today, all play | 51,119 of 79,625 (64.2%); one candidate 67,260 (84.5%); contradicted moves 2,218 |
| Earlier "sure" claims a later view could check, and how many it disproved | 121 of 28,153 (0.43%) |
| Arrivals where the room text carried a description | 97% to 100% in the five areas looked at |
| Printed description found whole among the map rooms of the title | 100% in Gahboom Hill and Algoron Threadworks, 97% in Verminasia |
| Gahboom Hill: arrivals · sure | 7,873 · 28.4% |
| Gahboom Hill: arrivals where title, exits and description leave one room | 4,645 of 5,172 that carried a description and share a title (90%) |
| Gahboom Hill: arrivals where one room is found but trust is held at 0.6 because its exits differ from what the game showed | about 3,500 (45%), over 20 distinct rooms |
| Verminasia: arrivals · sure | 6,783 · 64.8%; 94% are one room by title and description, 2,088 held at 0.6 over 15 distinct rooms for exits the map lists and the game did not show |
| Algoron Threadworks: arrivals · sure | 12,241 · 77.2% |
| Cause of the exit differences | stable per room, not random: the map lists exits the game did not show (no door, `confirmed` or `candidate` links) and the game shows exits the map lacks |
| "Sure" needs exactly one candidate | a room carrying 98% of the weight is not sure while a 2% candidate is left |
| A different description after a move is not counted as a changed view | the "view unchanged" cap (UNSETTLED_TRUST_CAP) applies; 354 more arrivals on the map count as changed when it is |
| Static check on the map alone, share of random walks whose last room is the only one matching the trail of length 0, 4, 8, 16 | Gahboom Hill 81 · 97 · 99 · 100%; Verminasia 85 · 98 · 99 · 100%; Verminasia Housing District 49 · 95 · 98 · 100%; Algoron Threadworks 46 · 91 · 98 · 100%; The Spirit World 26 · 72 · 87 · 94% |
| Upper bound of three cheap changes together (exit list differences no longer lower trust, "sure" means the top room at 95% or more, a changed description counts as a changed view), tried in a scratch copy | sure 76.0% of arrivals (from 64.2%); checkable wrong claims 128 of 31,902 (0.40%); Verminasia 64.8 to 95.5%; Gahboom Hill 28.4 to 58.9%; Algoron Threadworks 77.2 to 90.0%; Verminasia Palace 63.9 to 79.1%; The Spirit World 57.7 to 55.8% |

The "wrong" count is the same proxy the earlier review used (a later one-title room that the map's links say the claim cannot have led to); neither the logs nor the map hold room numbers, so it is not ground truth. The upper bound treats every exit difference as harmless, which learned variants only approach.

### Affected areas added

| Area | Role | Kind | Evidence |
|---|---|---|---|
| `services/shattered-maps-core/src/locate/locator.ts` (268 lines), `replay.ts` (383), `roomText.ts`, `cases.json` | The rules that place the player; the replay that measures them; shared cases | change | read 2026-12-06 |
| `apps/game-client/src/features/worldmap/session.ts` (`observe`, `learn`), `position/positionService.ts`, `position/learnedLinks.ts` | Supplies rooms and links to the locator, keeps learned links, the one owner of arrivals | change; new store beside `learnedLinks.ts` | `session.ts:134-350`, `learnedLinks.ts:21-64` |
| `shatteredarchive-mobile/dsl-client/features/world-map/locate/` and `position/` | Generated copies of the core locator and ports of the session and position service; parity script `scripts/check-locator-parity.mjs` and the shared `cases.json` | change (generated copy; the phone app itself is not otherwise touched) | `docs/shattered-maps/locating.md` "On the phone" |
| `docs/shattered-maps/locating.md`, `services/shattered-maps-core/src/.ai-context` | The rules are documented and annotated with a "change a rule only with a replay" warning | change | read |

### Data touched added

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Per room: exit lists and description hashes the player has seen, with counts and last-seen days | Personal (gameplay state, per world, no character name) | Store (browser storage, beside the learned links) | New; local only, per world, never synced or logged (owner, 2026-12-06) |
| Recent trail of arrivals (view hashes, moves, candidate room ids) | Personal (gameplay state) | Memory only | New; dropped on disconnect or world change |
| Replay report per area | Internal | Counts only | New option; no title, description or name is kept in the report |

### Risks and unknowns added

13. **A rule that raises "sure" overall can be confidently wrong in a look-alike area** (MAPID-02, MAPID-03). Every change is judged on the test areas and on all play, by wrong "sure" calls, with the odd and even log days compared.
14. **Why the game shows fewer or more exits than the map lists** is not established (a hidden exit seen only with a power, a door, a mapped exit the game does not print). Learned variants make the difference harmless without knowing the cause; the cause stays unknown.
15. **A seasonal or permanent room change** is not in any data this work has; the weights and decay are chosen, not measured, until the owner has played through a change.
16. **Quick movement.** The extra work must stay off the quick path; the budget and the burst test are in the plan (MAPID-09). The real feel on a real connection is the owner's to confirm.
17. **The phone copy** of the locator is generated; a core change needs the parity script run and the phone repo's copy updated, which is a change in a second repository that the owner commits.
18. **Maze, teleport and loop subzones** shuffle exits, so following links through them is not valid; only views can be compared there.

### Decisions made (owner, 2026-12-06)

| # | Decision |
|---|---|
| 5 | **Learned room data stays local, per world**, like the learned links. Sharing variants into the published map as proposals, and cloud backup of them, are out of scope. |
| 6 | **New classifiers** MAPID-08 (learned facts need evidence and decay) and MAPID-09 (locator work per arrival is bounded) were approved for the catalog. |
