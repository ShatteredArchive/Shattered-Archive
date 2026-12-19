# Scope: Put the Tempest / Moonshard region on the map and make the router work there

Item: item.md · Type: proposal · Scoped against: release/dev @ c31f2df6 · Date: 2026-12-18
Data classification of this work: personal (the owner's game logs are the evidence; the published map itself is public). Rules: docs/standards/data-classification.md (still marked DRAFT, owner to confirm; followed as written).

## What the work is

The published world map has no area or room for a region the owner's game logs show clearly: the Tempest (a mountain room and an air volume), the Moonshard desert approach, the Heart of the Shard, the Black Moonspring and a few neighbours. Without them the position service cannot place the player there and the router cannot route to or through them. The item asks to add the region's rooms and links to the map and make the router handle it (including the Tempest's air volume).

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `services/shattered-maps-core` (publisher scripts and `src/publish`) | The existing way an area the map lacks is added: `add-area.mjs` reads a map file and a walked layer, lists every room it adds, then `publish-audited.mjs` writes the slices. Built for one earlier area (Umbrus Caelum) | change / config (a run, possibly a rule change) | `services/shattered-maps-core/scripts/add-area.mjs:1-12`, `src/publish/addArea.ts:1-17`, `docs/shattered-maps/world-map-api.md:119-131` |
| A walked layer for the DSL world | The input `add-area` needs. Where one for these rooms would come from is not established (see Risks) | new data | `scripts/add-area.mjs` (`--walked`); `docs/shattered-maps/schema.md:3` |
| `apps/copilot-server` (`world/auditMain.ts`, log source) | Reads the game-server log folder to audit room descriptions; follows the production game's logs by default | read / possibly config | `apps/copilot-server/package.json:15`, `src/logSource.ts:1-12` |
| DSL repo, `Server/Server.Web.Public/wwwroot/data/world-map` | Where the published slices live; production reads only this folder. Publishing and deploying it is the owner's step | data (owner) | `docs/shattered-maps/world-map-api.md:100-117`; `C:/Projects/DSL/docs/agent/world-map-api.md` |
| DSL repo C# map API (`WorldMapApi.cs`, `MapLayerFiles.cs`, `AreaWorldMapLinks.cs`) | Serves the slices; the Directions page links its area rows to map areas by name (one override table) | none expected / config (an override line if a name is spelled differently) | `Server/Server.Dsl/AgentApi/WorldMapApi.cs:1-20`; `docs/agent/world-map-api.md` ("Directions links") |
| Route feature in the game client (`apps/game-client/src/features/worldmap/route`, `services/shattered-maps-core/src/route`) | Searches over map rooms; sector words become options (`avoidAir` and others); a room outside the map cannot be a start or a goal | change, only if the air volume needs a rule | `apps/game-client/src/features/worldmap/route/routeSettings.ts:49-52` (`AIR_SECTORS`); `docs/shattered-maps/terrain.md` |
| Position service (`position/`) and the quest guide | Place the player by title, description and exits; the quest guide and the quest bot route to rooms that quests name | consumers | `docs/shattered-maps/locating.md`; `route/questGuide.ts` |
| The phone app (`shatteredarchive-mobile`) | Reads the same map API; no code change expected | consumer | `docs/shattered-maps/route-guide.md` (The phone app) |
| Docs: `docs/shattered-maps/*` | The developer docs for publish, locate and route exist; no end-user guide change is needed unless the router gets a new rule | maybe change | `docs/shattered-maps/world-map-api.md`, `user-guide.md` |

## Stakeholders

- **Owner:** decides the area boundary, whether to publish for everyone, the production publish and deploy (their step), and what "Impact Site" means.
- **Players using the route tool and the map (web and phone):** gain placement and routes in the region once published.
- **The quest bot and route guide:** quests and the Elite steps can name rooms of this region.
- **Directions page (C# site):** needs a link row only if the area has a Directions entry that spells its name differently.
- **Other work items:** the router item (2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates) and the quest-tool item depend on rooms being on the map.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The owner's Docker game-server logs (rooms, exits, descriptions, the text around moves) | Personal (character names appear in some lines) | Read | Read-only, with the owner's go for each pass; nothing from them is copied into the item folder |
| Room titles, exits and descriptions of the region | Public (game world data; the publisher drops players and history) | Write (into a map file, then slices) | A description that carries a player name must be removed before publishing |
| The published map slices and manifest | Public | Write | One more area; a new `versionId` |
| The walked layer (Copilot's local layer) | Internal | Read | Local only; never under `wwwroot` |

No change moves data up a class. The publisher already strips room history and `player` records (`docs/agent/world-map-api.md`, "No players").

## Inputs for sizing

Counts, with the search that produced them. Not sized: that is for a human.

- Room titles seen in the logs and absent from the map: 11 (from a pass over the Docker game-server logs of 2026, 440 `.jsonl` files, and 25 title lookups against `GET /api/world-map/search` on the local site). Amidst the Ruin has two partial matches and no exact one.
- Title-to-title moves among those rooms seen at least twice: 28 of 34 (edge extraction over the same files).
- "Inside the Tempest": 2,135 sightings on 5 log dates; "Beneath the Tempest": 1,236 on 15 log dates.
- Map areas: 392 published, 491 on the site's list (`GET /api/world-map/index`, `archive_areas`).
- Neighbours the logs connect to the region and whose map area was not checked: 3 (Low Mountain Paths, Southern Foothills, A Wide Roadway; the map search was run only for the 25 titles above).
- Repos touched: 2 (ShatteredArchive for the tooling and docs; DSL for the published slices and, only if needed, one name override). Packages: `shattered-maps-core`, possibly `copilot-server`, possibly the game client's route feature.
- Existing tests in the area: `src/publish/addArea.test.ts` (280 lines), `audited.test.ts`, `build-audited.test.mjs`, `add-area.test.mjs`; C# `WorldMapApiTests.cs`, `AreaWorldMapLinksTests.cs`.
- Developer docs exist for the publisher, locating and the route guide; end-user guides exist for the map and the route.
- Unknowns listed below: 8.

## Dependencies and order

1. The area boundary and the evidence source are decided first (Decisions below).
2. A walked layer (or an equivalent map file) holding the region's rooms must exist before `add-area` can run.
3. The read-through of `add-area`'s printed room list comes before `publish-audited`.
4. The owner publishes into the DSL repo's `wwwroot/data/world-map` and deploys; the router and the quest tools need nothing until then.
5. A router rule for the air volume, if one is wanted, comes after the rooms are on the map so it can be tested against them.

## Risks and unknowns

- **Source of the rooms is not established.** `add-area` takes a walked layer from Copilot, and its notes say records are merged only when nothing tells them apart, so truly identical rooms show as one. I did not find a step that builds a walked layer from the Docker logs of the production game; the Umbrus Caelum item used a walked layer that already existed. Not checked: whether Copilot's bootstrap from the logs produces one for the DSL world.
- **Shared titles.** The desert rooms and the Tempest air volume repeat titles, and the room data of the game gives only title, sector and exits (no area name, no coordinates). The map needs descriptions and exit sets to tell rooms apart; a wrong merge would place players in the wrong room.
- **Area boundary.** Which rooms belong to one area, and whether the Tempest and the Moonshard are one area or two, is for the owner. The logs give no area name.
- **"Impact Site"**: the owner says it is on Arkania and is not part of this region (resolved 2026-12-18). Out of scope here.
- **The Black Moonspring** (and The Ebony Path leading to it): the owner says it is probably unrelated unless it is literally inside the Tempest. Include only if the logs and the map show it inside the region; otherwise leave it out.
- **The Tempest air volume.** One title, ten exits, sector `air`. Whether it is a grid, how far it extends and whether movement needs a flight spell is not known from what was read; the router's treatment (an `avoidAir` option exists) is untested for it.
- **Links to the rest of the map.** The three neighbouring titles were not looked up; if they are not mapped, the region is cut off even once added.
- **Secret or restricted places.** A clan or secret area may not be wanted on the public map; the Umbrus Caelum item recorded the owner's choice to publish for everyone. Not yet asked here.
- **Data hygiene.** Room descriptions in the logs can name players; they must be checked before publishing (the earlier item recorded the same risk).

## Out of scope

- Redrawing the world or continent maps (a separate active item).
- The router's explanations and gate logic (the 2026-12-17 router item).
- Any change to the game's own data or the DSL game server.
- Production publish and deploy, which are the owner's steps.
- Training Copilot or running it against the game.

## Decisions for the human

Owner corrections on 2026-12-18 (given with the plan question): the Impact Site is on Arkania and unrelated; the roleplay line and story notes are about an area near the Dragon Veil, also unrelated; the Black Moonspring is probably unrelated. The owner also wants the tech plan to include a proposed 2D map of how neighbouring areas connect (Inside the Tempest is a looping maze, with one path that ends at the Storm Huntress).

Answered by the owner on 2026-12-18.

1. **Where the rooms come from:** options were (a) build a walked layer from the owner's existing game logs, (b) the owner walks the region with Copilot following, then `add-area` runs on that layer, (c) use whatever walked layer already exists, after checking it.
   **Chosen: (a).** A new read-only extraction turns log moves and room data into a walked layer for this region. Shared titles are told apart by description and exits. Each log pass needs the owner's explicit go (the item's constraint stands). The extraction is a new step: no existing script builds a layer from the Docker game logs.
2. **Publication:** options were (a) publish for everyone, as the earlier item did for Umbrus Caelum, (b) keep it local until the owner has looked at it.
   **Chosen: (a).** The region goes into the audited map for everyone. The owner still reviews every printed room first, and the production publish and deploy remain the owner's step.
