# Tech plan: Put the Tempest / Moonshard region on the map and make the router work there

Item: item.md · Scope: scope.md · Planned against: release/dev @ c31f2df6 · Date: 2026-12-18
Standards: docs/standards/typescript.md, docs/standards/javascript.md ("ShatteredArchive `services/shattered-maps-core/scripts`": logic in `src/` with jest, the `.mjs` only reads arguments and files), docs/standards/csharp.md (one change in the DSL repo)  ·  Data classification: personal (the owner's logs are read; the published map is public)
Edge-case catalog: docs/standards/edge-cases/world-map-identity.md (MAPID), game-data-privacy.md (PRIVNAME), log-extraction-pipelines.md (LOGPIPE)  ·  Classifiers added (user-approved 2026-12-18): MAPID-13, MAPID-14

## Goal

After the owner publishes, the region around the Tempest is on the published map: the approach (Beneath the Tempest, the Devastation rooms, the ruin, the ravine, the Moonshard rooms and the Heart of the Shard) as one area, and Inside the Tempest (the looping air maze, an arena and a goal location) as its own maze area joined to Beneath the Tempest by the typed exit `enter tempest`. Testable: the local site answers `GET /api/world-map/search?q=Beneath the Tempest` and `…q=Inside the Tempest` with rooms of the new areas; the client position service places a player in them; and the route window routes from Southern Foothills to the Heart of the Shard and to a room inside the Tempest, sending `enter tempest` as the step that crosses in.

## Owner decisions that bind this plan (recorded 2026-12-18)

| # | Decision | Source |
|---|---|---|
| D1 | Rooms come from the owner's existing game logs: the existing `replay:world` builds the walked layer, then `add-area` adds the area. Each log pass needs the owner's explicit go. | scope.md, Decisions 1 |
| D2 | The region is published for everyone, as Umbrus Caelum was. Production publish and deploy stay the owner's step. | scope.md, Decisions 2 |
| D3 | The Impact Site is on Arkania and is not part of this region. The roleplay line and story notes concern another area near the Dragon Veil. The Black Moonspring is probably unrelated: it is included only if the logs show it inside the Tempest (it is expected to be left out). | owner, same day |
| D4 | The Tempest interior is an arena and a goal location: it is part of the map, entered from Beneath the Tempest by a typed command. | owner, same day |
| D5 | On the maze: "do what is definitive, and do your best on the maze"; the in-game confirmation is the final phase (Phase 9). | owner, same day |
| D6 | The plan includes a proposed 2D map of how the neighbouring areas connect (below; rebuilt from the real layer in Phase 5). | owner, same day |

Correction to scope.md (found while planning): scope.md said no step builds a walked layer from the Docker logs. That was wrong. `replay:world` does exactly that (`apps/copilot-server/src/world/replayCli.ts:11`, documented in `docs/copilot/world-memory.md:163` and `docs/shattered-maps/verification.md:40`). What does not exist is a record of exits taken by a typed command: `commandDirection` accepts only a bare direction and states that `enter portal` never creates a link (`apps/copilot-server/src/world/direction.ts:27-31`).

## Out of scope

- Production publish into the DSL repo's `wwwroot/data/world-map` and the production deploy (the owner's step).
- The Impact Site, the Dragon Veil area, the Black Moonspring unless D3's condition holds.
- Typed exits other than the ones this region needs (`enter tempest`, and `enter gate` from the Chamber of Repose if the logs and the owner confirm it). The capability is general; only these are added to the data.
- Redrawing continents, the router's explanation and gate logic (other items), changes to the game server.
- Training Copilot, running Copilot against the game.
- The mobile app's route window learning typed exits (it keeps working without them; see E15).

## Proposed 2D map (from the evidence read so far; rebuilt from the real layer in Phase 5)

Compass-true neighbours are drawn on their own sides; the picture is not to scale. A number on an edge is how many times that move was seen in the owner's logs on 2026-12-18's review; a dashed edge has no evidence. Names of the two new areas are provisional: the owner names them.

```mermaid
flowchart LR
  subgraph SOUTHLANDS["Southlands of Arkania (on the map)"]
    SF["Southern Foothills"]
    LMP["Low Mountain Paths"]
  end
  subgraph IRONCLAD["Fort Ironclad (on the map)"]
    WR["A Wide Roadway"]
  end
  subgraph WEST["Far west trail (on the map: not checked)"]
    TNO["A Trail Near the Ocean"]
  end
  subgraph DEV["NEW area: the Devastation and the Moonshard (name for the owner)"]
    SKI["Skirting the Devastation"]
    BEN["Beneath the Tempest (mountain)"]
    APP["Approaching the Devastation"]
    AMI["Amidst the Ruin"]
    RAV["A Ruinous Ravine"]
    SHA["In the Shadow of the Moonshard"]
    BEF["Before the Moonshard"]
    WIT["Within the Moonshard"]
    HEA["The Heart of the Shard"]
  end
  subgraph TEM["NEW area: Inside the Tempest (arena, maze)"]
    INS["Inside the Tempest (air, ten exits)"]
    EYE["Nearing the Eye (air, no way up)"]
    STORM["The Eye of the Storm and the way to the Storm Huntress (unknown)"]
  end
  SF -->|"s 21"| BEN
  BEN -->|"n 14"| SF
  LMP -->|"w 28"| BEN
  BEN -->|"e 11"| LMP
  WR -->|"ne 8"| BEN
  BEN -->|"sw 7"| WR
  BEN -->|"w 41"| SKI
  SKI -->|"e 30"| BEN
  SKI -->|"n 18"| APP
  APP -->|"s 7"| SKI
  APP -->|"n 19"| AMI
  AMI -->|"s 7"| APP
  AMI -->|"w 21"| RAV
  RAV -->|"e 32"| AMI
  RAV -->|"w 33"| TNO
  TNO -->|"e 39"| RAV
  AMI -->|"e 37"| SHA
  SHA -->|"w 24"| AMI
  SHA -->|"e 31"| BEF
  BEF -->|"w 17"| SHA
  BEF -.->|"no evidence"| WIT
  WIT -->|"u 35"| HEA
  HEA -->|"d 22"| WIT
  BEN ==>|"typed: enter tempest"| INS
  INS -->|"e"| BEN
  INS -->|"n"| EYE
  EYE -.->|"loops, no evidence of the way on"| STORM
  INS -.->|"loops back to look-alike rooms"| INS
```

What the map shows and does not:

- The chain Beneath the Tempest, Skirting the Devastation, Approaching the Devastation, Amidst the Ruin is the spine; the ravine and the Moonshard rooms hang off Amidst the Ruin to the west and east.
- How the Moonshard interior (Within the Moonshard, the Heart of the Shard) joins the rest has no evidence in what was read. Phase 5 either finds it in the layer or leaves the two rooms unlinked and says so.
- Inside the Tempest is one air title with ten exits, seen as three or more different places by exit set (one with no way west seen 18 times). The game collapses identical consecutive rooms, so a walk through look-alike air rooms loses its steps (`docs/copilot/world-memory.md:173`). Nearing the Eye is the inner ring, entered going north, with no way up and no logged way on. The way to the Storm Huntress is not in the Archive's room or creature data (searched 2026-12-18: no creature of that name), so it can only come from the owner's logged runs or the owner.
- Other rooms seen next to the region and not connected by evidence: Sanctum of the Adherent (west to Acheron Antechamber, which the map has), The Black Moonspring (D3), the Chamber of Repose (`enter gate` leads to Beneath the Tempest, 3 title matches in the Archive, its area not checked), The Wyrmgate of Secrets (north of Amidst the Ruin, seen once).

## Workflows (before and after)

### W1 — A region the map lacks reaches the published map        changed by: Phases 1, 4, 5, 6
Before  (entry: `services/shattered-maps-core/scripts/add-area.mjs:42` `run`; `src/publish/addArea.ts:66` `addAreaFromWalk`)

```mermaid
flowchart TD
  A["Owner's game-server logs"] --> B["replay:world (apps/copilot-server/src/world/replayCli.ts:121)"]
  B --> C["Walked layer: rooms and compass links only"]
  C --> D["add-area.mjs: --in a whole-map file, --title one start room"]
  D --> E["addAreaFromWalk: every connected room the map lacks, ONE area, ONE subzone Main, kind consistent"]
  E --> F["Printed room list, owner reads it"]
  F --> G["publish-audited.mjs into the local audited folder"]
  G --> H["Owner publishes to DSL wwwroot and deploys"]
```

After

```mermaid
flowchart TD
  A["Owner's game-server logs"] --> B["replay:world (unchanged), owner's go"]
  A --> T["NEW typed-exit count: enter commands and the room reached, counts only"]
  B --> C["Walked layer"]
  C --> D["CHANGED add-area: --published folder, --stop-at titles, --sector-subzone"]
  D --> E["CHANGED two runs: the approach area, and Inside the Tempest as an area whose subzone is kind maze"]
  E --> F["NEW proposed 2D map from the real result, owner names the areas and reads the room lists"]
  T --> U["NEW typed links file, each with its count and last month, owner confirms"]
  F --> G["NEW add-typed-links, mark-kinds, publish-audited into the local audited folder"]
  U --> G
  G --> V["NEW checks: API, locator replay, route, screenshot"]
  V --> H["Owner publishes C# API first, then slices, then deploys"]
  H --> P["NEW Phase 9: owner confirms in a play session"]
```

### W2 — A route crosses into a room by a typed command        changed by: Phases 2, 3, 7
Before  (entry: `apps/game-client/src/features/worldmap/route/routeService.ts:597` options, core `src/route/graph.ts:24` `RouteEdge` kind `exit | shortcut`, `src/route/steps.ts:44` the command of a step)

```mermaid
flowchart TD
  A["Destination room"] --> B["findRoute over exit edges (cost 1, door extra) plus start-room shortcuts"]
  B --> C["Steps: one compass word per exit, or the shortcut's own command"]
  C --> D["routeWalker.ts:151 sends step.command"]
  B --> X["A room only reachable by a typed command: no edge, no route"]
```

After

```mermaid
flowchart TD
  A["Destination room"] --> B["CHANGED findRoute: exit edges, start-room shortcuts, NEW typed edges (cost 1, leave only their own room)"]
  B --> C["CHANGED steps: a typed edge's step carries its command, e.g. enter tempest"]
  C --> D["routeWalker.ts:151 sends step.command (unchanged)"]
  B --> M["Goal inside an avoided maze or air: the goal area is exempt, the way to it is judged by the options (amended: see A2, only the area rule is exempt)"]
  B --> X["Typed link with unknown target or in conflict: never traversed, said in the answer"]
```

## Standards applied

- **TypeScript (core, copilot-server, game-client):** `eslint.config.mjs` and prettier are the rule (`docs/standards/typescript.md`, Formatting). No new `any` (Types). Co-located `*.test.ts` that assert behaviour and cover every added branch (Testing).
- **Scripts (`services/shattered-maps-core/scripts/*.mjs`):** new logic is TypeScript in `src/` with jest tests; the `.mjs` only reads arguments and files, calls the built code, and refuses to write under a `wwwroot` folder as `add-area.mjs:32` (`refuseWebRoot`) does (`docs/standards/javascript.md`).
- **C#:** one change in `Server.Dsl/AgentApi/WorldMapApi.cs` with a test in `Server.Dsl.Tests/WorldMapApiTests.cs` (`docs/standards/csharp.md`, Testing and Types). Run `Server/deploy-local.ps1 -NoVerify` after it (LOCAL only).
- **Data classification:** every doc, report, screenshot and test fixture holds room titles and counts only; no character names, no log lines, no description that carries a person's name (`docs/standards/data-classification.md`, PRIVNAME-01).

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/publish/addArea.ts` | 18 | `export interface AddAreaOptions` | New options `stopAt` (walked titles never added and never crossed) and `sectorSubzones` (a sector goes to its own named subzone of a stated kind) | 1 |
| `services/shattered-maps-core/src/publish/addArea.ts` | 109-118 | `const lacking`, `queue` | The flood skips a stop title and counts what it skipped in the report | 1 |
| `services/shattered-maps-core/src/publish/addArea.ts` | 295 | `subzones: [{ id: … 'Main'` | One subzone per sector rule plus Main; ids stay `<area>-<name>` | 1 |
| `services/shattered-maps-core/src/publish/addArea.test.ts` | new cases | – | Flood stopped at a title; a sector subzone of kind maze; the report lists skipped titles | 1 |
| `services/shattered-maps-core/src/publish/` (new `readPublished.ts` + test; amended: see A1, plus new `scripts/published-folder.mjs`) | new | – | Reads a folder of slices and its manifest into one whole map (the code now inside `scripts/apply-doors.mjs`); `apply-doors.mjs` calls it | 1 |
| `services/shattered-maps-core/scripts/add-area.mjs` | 16-42 | `parseArgs`, `run` | `--published <folder>` as an alternative to `--in`; `--stop-at`, `--sector-subzone "<sector>=<name>=<kind>"` | 1 |
| `services/shattered-maps-core/scripts/apply-doors.mjs` | slice reader | – | Use `readPublished` (no behaviour change) | 1 |
| `services/shattered-maps-core/scripts/add-area.test.mjs` | – | – | New arguments, refusal under `wwwroot` kept | 1 |
| `services/shattered-maps-core/src/schema.ts` | 243 | `export interface MapFile` | New optional `typedLinks?: TypedLink[]` (id, from, to, command, state, confidence, traversals, sources); `TypedLink` type; limits | 2 |
| `services/shattered-maps-core/src/validate.ts` | 127, 393 | `function link(`, `map.links` | Strict check of `typedLinks`: command pattern and cap, both rooms exist, state rules as for links (`unknown-target` has no target) | 2 |
| `services/shattered-maps-core/src/publish/audited.ts` | 130-134 | `const links: Link[]`, `links.push({ ...link, offPage })` | Each area slice carries `typedLinks` whose `from` is in the area, with `offPage` set as for links; omitted when empty (a slice without them is byte-for-byte what it was) | 2 |
| `services/shattered-maps-core/src/route/graph.ts` | 24-35 | `RouteEdge`, `kind: 'exit' \| 'shortcut'` | Third kind `typed` with `command`; built from `typedLinks`; never from an unknown-target or conflict link | 2 |
| `services/shattered-maps-core/src/route/findRoute.ts` | 202-212 | `shortcut` checks, `const base` | A typed edge costs 1, may leave only its own room (so it is simply an edge of that room), is judged by the avoid rules like an exit | 2 |
| `services/shattered-maps-core/src/route/steps.ts` | 44 | `command: edge.shortcut ? …` | A typed edge's step sends its command | 2 |
| `services/shattered-maps-core/src/export.ts`, `src/hierarchy.ts`, `src/render.ts` | – | Checked in Phase 2.1 | A typed link is not an exit slot, so drawing, export and merging ignore it unless Phase 2.1 shows one that copies links wholesale; any such place is amended in | 2 |
| `C:/Projects/DSL/Server/Server.Dsl/AgentApi/WorldMapApi.cs` | 134, 226-242 | `slice["links"] is not JArray`, `var links = new JArray(…)` | The area answer forwards `typedLinks` (filtered to the page's rooms like `links`) | 3 |
| `C:/Projects/DSL/Server/Server.Dsl.Tests/WorldMapApiTests.cs` | – | – | Area answer with and without `typedLinks`; a slice from before this change answers as before | 3 |
| `apps/game-client/src/features/worldmap/api.ts` | 280, 320-338 | `links: Link[]`, `links: v.links as Link[]` | The area reader keeps `typedLinks` (type-checked entry by entry, a bad entry is dropped); an answer without the field gives an empty list | 3 |
| `apps/game-client/src/features/worldmap/route/routeService.ts` (and the place it builds the search graph) | 597-668 | `isOn`, `optionsFor` | Typed edges of the corridor's areas reach the search; goal-area exemption proven for a goal inside a maze area | 3 |
| `apps/game-client/src/features/worldmap/position/` (follow rules) | Checked in Phase 3.1 | – | After a typed command the arrival is placed by title, description and exits; a placement in the room the player stood in does not count as the destination (MAPID-12) | 3 |
| `apps/copilot-server/src/world/typedExits.ts` (new) + `typedExitsCli.ts`, `typedExitsMain.ts`, `package.json` script `audit:typed-exits` | new | after `commandDirection` (`direction.ts:30`) | Counts, per (room title, command, room title reached), commands that start with `enter` and arrive in another room; output is counts, first day and last month only; reads the DSL port's connections only (`replay.ts:6` `DSL_TARGET`) | 4 |
| `services/shattered-maps-core/src/publish/addTypedLinks.ts` (new) + test; `scripts/add-typed-links.mjs` (new) + test | new | – | Adds typed links to a whole map from a reviewed file; refuses a room that is missing or ambiguous (two rooms of that title) | 5 |
| `package.json` (root) `test:guards` | – | script list | Register the two new script tests | 1, 5 |
| `docs/shattered-maps/schema.md`, `world-map-api.md`, `route-guide.md`, `locating.md`, `import-azah.md`, `user-guide.md`, `docs/copilot/world-memory.md` | – | – | See Phase 8 | 8 |
| `services/shattered-maps-core/src/.ai-context`, `src/publish/.ai-context`, `scripts/.ai-context`, `apps/game-client/src/features/worldmap/.ai-context`, `apps/copilot-server/src/world/` (no index file today: add `.ai-context`) | – | – | Index entries for the new files (only context the code cannot tell) | 1, 2, 3, 4, 5 |

Documentation impact (`node scripts/check-doc-impact.mjs --files <the files above>`, run at planning): 76 documents name one of the files, most by the bare names `schema.ts` and `validate.ts` shared with other packages; the ones about this feature are `docs/shattered-maps/schema.md`, `world-map-api.md`, `route-guide.md`, `locating.md`, `import-azah.md`, `app.md`, `surfaces.md`, `discovery.md`, `terrain.md`, `user-guide.md`, `worlds.md` and `docs/copilot/world-memory.md`; five folder indexes are named (`apps/copilot-server/src/world/`, `apps/game-client/src/features/worldmap/`, `services/shattered-maps-core/scripts/`, `src/`, `src/publish/`). Phase 8 reruns the check against the real changed files and resolves every hit.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | MAPID-14 | `add-area` floods from a start title through every connected room the map lacks, including neighbours that belong to other unmapped areas | `--stop-at` titles are neither added nor crossed; the report lists the titles it skipped; with no stop list the old behaviour is unchanged | Phase 1 test; Phase 5 dry run reads the list |
| E2 | MAPID-01 | Look-alike air rooms (the Tempest has at least three places under one title) are merged by title when walks cannot tell them apart; a hidden exit splits one room in two | The report states records per room; rooms the layer cannot separate stay one marked room, never invented rooms; the printed list is the owner's review | Phase 1 test (two look-alike groups, walks that agree and that disagree); Phase 5 owner review |
| E3 | MAPID-02 | The position service places a player in the maze and one candidate left is shown as certain | Inside the maze subzone the position is not sure on a title match alone; a contradicting arrival lowers it | Phase 3 test over a look-alike maze fixture |
| E4 | MAPID-03 | A typed-follow rule is judged only on general play | The rule is replayed on the look-alike area as well, counting wrong "certain" calls | Phase 6 `replay-locator.mjs` run on the region |
| E5 | MAPID-06 | A typed link whose target is unknown or in conflict is on the shortest path | It is never traversed; the answer says the only way would have used it | Phase 2 `findRoute` test (unknown-target, conflict) |
| E6 | MAPID-07 | A typed edge is treated like a shortcut and offered out of every room, or only from the start | It is an edge of its own room only: found when the walk reaches that room, not offered elsewhere | Phase 2 test: route from Southern Foothills reaches `enter tempest` as the step after Beneath the Tempest; a start elsewhere does not see it |
| E7 | MAPID-09 | The look-alike maze makes every arrival re-walk a long trail | No new per-arrival work; the existing caps stand; a burst of arrivals in the maze fixture stays inside the existing budget | Phase 3 burst test (the existing `position/burst.test.ts` shape) |
| E8 | MAPID-11 | Typed exits learned from logs are served as certain with one sighting | Each typed link keeps its count and last month; a link is published only when it was seen at least 3 times on at least 2 separate days; the route answer for a thin link says "has worked", not "is" | Phase 4 test (counts), Phase 5 file check, Phase 7 wording test |
| E9 | MAPID-12 | After `enter tempest` the game prints the current room again before the arrival | The first placement in the room the player stood in does not end the wait; only a different room the locator is sure of counts | Phase 3 test |
| E10 | PRIVNAME-01 | A room description in the layer names a player | Descriptions are scanned before publishing; a hit is removed from that room's description and listed; slices scanned with `node scripts/check-private-names.mjs --names <untracked names file>` | Phase 5 and Phase 6 scan (0 files) |
| E11 | LOGPIPE-01 | A typed command is parsed by the new counter but dropped by an earlier stage (the replay keeps only `game:` records, `replay.ts:69`; `commandDirection` drops non-directions) | A run from a sample jsonl through every stage to the typed-links file shows the `enter` line survives each one | Phase 4 end-to-end test on an invented sample file |
| E12 | – | `typedLinks` reaches a client or the C# API that does not know it | The game client's area reader ignores a field it does not keep (`api.ts:320` is hand-written, not the strict reader); the C# answer from before this change lacks the field and the client treats that as none; the phone is checked in Phase 3.2 | Phase 3 test (answer without the field); Phase 3.2 reading of the phone's reader |
| E13 | – | Slices with `typedLinks` are published before the C# API forwards them | The publish order is recorded in the owner steps: API first, then slices; Phase 6 proves the local site forwards the field | Phase 3 C# test; Phase 6 API call |
| E14 | – | The typed command is abbreviated in the logs (`enter t`, `enter tem`, `enter stor`) | The counter groups abbreviations of one command onto the first word and the arrival room; the published command is the full form the owner confirms (`enter tempest`) | Phase 4 test (six abbreviations, one link) |
| E15 | – | The phone app (separately released) reads a slice with `typedLinks` | It ignores the field and shows the rooms; a route it computes never uses a typed link, so it ends at Beneath the Tempest | Phase 3.2 (read the phone's reader and route code), recorded in test-results.md |
| E16 (amended: see A2) | – | A route's goal lies in a maze subzone or in air while `avoidMazes` (default on) is set | The goal is reachable; the way there is judged by the options; with the maze avoided on the way, the answer names "mazes" | Phase 7 route tests over the published slices |
| E17 | – | The region's area ids or room ids already exist | `add-area` refuses (existing behaviour, `addArea.ts:69`); a re-run on a map that has the area is refused, not duplicated | Phase 1 existing test kept; Phase 5 re-run |
| E18 | – | The layer or the reports end up in the repo or under a web root | Layers and reports live in a private folder outside the repo; every script refuses an output under `wwwroot` | Phase 4 and 5 checks of the output paths; Phase 8 `git status` shows none |
| E19 | – | A rerun of `publish-audited.mjs` with the same input | Same `versionId` for the same `--date` (existing); the region is not duplicated | Phase 6 second run compared |
| E20 | – | The layer holds the Simulacrum's or a test server's rooms | Replay takes only `dsl-mud.org:4000` (`replay.ts:6`); the Phase 4 run prints the connection counts by target before anything is used | Phase 4 |
| E21 | – | The Black Moonspring or the Wyrmgate appears in the flood | It is a stop title unless the owner confirms it lies inside the region | Phase 5 owner review |
| E23 | MAPID-13 | The only way into Inside the Tempest is `enter tempest`, which the replay never records and the schema has no exit slot for | Each stage names what it does: the replay leaves it out (Phase 4 counts it separately), the typed-link file carries it, the schema and publisher keep it, the search crosses it, the step sends it | Phase 4 end-to-end test (E11), Phase 2 route step test, Phase 6 API check, Phase 7 route into the Tempest |
| E22 | – | Inside the Tempest looks like other mapped air rooms (Umbrus Caelum, the Skies Above) because titles repeat | Matching uses title with description or exits (the existing rule); a Tempest room matching a mapped room is reported, not merged silently | Phase 5 report check |

Classifiers not applicable:

- MAPID-04 (looking is recorded as having been there): no view-only reveal is added.
- MAPID-05 (a client filter over paged results): no new filtered search.
- MAPID-08 (a learned fact fades): the client's learned facts are not changed; typed links are published data, not learned in the client.
- MAPID-10 (one cause at a time): the diagnosis code is not changed; E16 only proves the existing diagnosis names the maze.
- PRIVNAME-02 (names after a fixture swap): no code or test comes from another repository.
- LOGPIPE-01 for the replay stages already in use: covered by E11 for the new counter only.

## Classifiers added to the catalog (approved by the owner on 2026-12-18, written to `docs/standards/edge-cases/world-map-identity.md`)

Both are categories of mistake that other work on the world map will meet again. The drafts below are the proposal text; the catalog holds the final entries.

- **MAPID-13 An exit taken by a typed command is dropped by a stage that only knows compass directions.** Applies when: a place is entered by `enter <thing>`, `climb`, a portal word or any non-compass command. Edge case: the walker, the importer, the schema, the publisher or the route search has no slot for it, so the rooms behind it become an island or the link is silently lost (the Azah import counts and discards DirType 10; `commandDirection` states that `enter portal` never creates a link). Required behaviour: every stage between the log and the route names what it does with a typed exit (carry, count or refuse), and the published map never hides a place only a typed command reaches. Verify: a test that follows one `enter` command from the sample log to a route step and asserts the step sends the command. Origin: this item's slug.
- **MAPID-14 An area added by flooding from one start room swallows its neighbours.** Applies when: rooms are added to a map by following every connected room the map lacks. Edge case: the neighbouring places the map also lacks (a quest room, a clan area) come along, and the list the owner reads is hundreds of rooms with the real area buried in it. Required behaviour: a stop list bounds the flood and the report says how many rooms it skipped and why; no flood is accepted without the room count printed beside the owner's expected size. Verify: a test whose second unmapped cluster hangs off the start area and is excluded by the stop list. Origin: this item's slug.

## Verification toolbox

- Core (`services/shattered-maps-core`): `pnpm --filter @shatteredarchive/shattered-maps-core build` (this is also its type-check; the root `pnpm typecheck` covers game-client only), `pnpm --filter @shatteredarchive/shattered-maps-core test`, coverage `pnpm --filter @shatteredarchive/shattered-maps-core test --coverage --collectCoverageFrom=services/shattered-maps-core/src/<file>` (one per file), `pnpm exec eslint <changed files>`, `pnpm test:guards` (script tests).
- Copilot server: `pnpm --filter @shatteredarchive/copilot-server build` and `… test`, coverage the same way.
- Game client: `pnpm --filter game-client test` (about eight to ten minutes: run in the background), `pnpm typecheck`, `pnpm exec eslint <changed files>`, `pnpm --filter game-client build` once at the end. A narrowed run while iterating: `bash -c 'cd C:/Projects/ShatteredArchive/apps/game-client && pnpm exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns <pattern>'`.
- C# (`C:/Projects/DSL/Server`): `dotnet build -c Release Server.Dsl.Tests`, `dotnet test Server.Dsl.Tests -c Release --no-restore`; after a C# change `Server/deploy-local.ps1 -NoVerify` (LOCAL only).
- Region run (Phase 4, the owner's go first): `pnpm --filter @shatteredarchive/copilot-server run replay:world --logs <game-server log folder> --out <private folder>/dsl-walked.json`, then `pnpm --filter @shatteredarchive/copilot-server run audit:typed-exits --logs <folder> --out <private folder>/typed-exits.json`.
- Build and publish into the LOCAL audited folder (Phases 5 and 6): `add-area.mjs` twice, `add-typed-links.mjs`, `mark-kinds.mjs --kinds`, `publish-audited.mjs --in <map.json> --out <local audited folder> --date 2026-12-DD`. Keep a copy of the audited folder first (`docs/shattered-maps/world-map-api.md:130`).
- API: `GET http://localhost:5000/api/world-map/search?q=Inside%20the%20Tempest`, `/index`, `/area/{id}` (expects `typedLinks` on the Tempest slice). Needs the local site rebuilt with Phase 3's C# change.
- Locator replay: `node services/shattered-maps-core/scripts/replay-locator.mjs` over the region's days (the owner's go for the pass).
- UI: Playwright from `C:/Projects/Shattered-AI/tools/browser-test` against `https://game-client.shatteredarchive.dev/` (route window) and `http://localhost:5000/maps/world-v2` (map); shots to `screenshots/incremental/phase-NN_<name>.png`, final `showcase/showcase_NN_<name>.png`.
- Names scan: `node scripts/check-private-names.mjs --names <untracked names file>` over the changed docs and the published slices.
- Documentation: `node scripts/check-doc-impact.mjs <item folder>`.

## Phases

### [x] Phase 1 — `add-area` can be bounded and can split a maze subzone
Goal:        `add-area` takes a stop list and a sector-to-subzone rule and can read the published folder directly, so a region can be added without flooding its neighbours.
Depends on:  nothing
Workflow:    W1

Work
- [x] 1.1 `src/publish/addArea.ts:18,109-118,295`: `stopAt` and `sectorSubzones` options, the skipped count in the report, one subzone per rule plus Main
- [x] 1.2 `src/publish/readPublished.ts` (new): slices and manifest to a whole map, extracted from `scripts/apply-doors.mjs`; `apply-doors.mjs` calls it
- [x] 1.3 `scripts/add-area.mjs`: `--published`, `--stop-at` (repeatable), `--sector-subzone`; the `wwwroot` refusal stays
- [x] 1.4 Tests: `addArea.test.ts` (flood stopped at a title; the skipped titles listed; a sector subzone of kind maze with its own id; no options gives the old result byte for byte; look-alike groups E2; area id exists E17), `readPublished.test.ts` (manifest with two areas, a missing slice is an error), `add-area.test.mjs` (arguments, refusal under `wwwroot`), `apply-doors` test unchanged and green. Edge cases E1, E2, E17
- [x] 1.5 Docs and indexes: `docs/shattered-maps/world-map-api.md` ("Changing the published map without a new audit": the new arguments), `.ai-context` of `src/publish/` and `scripts/`; register the script test in `test:guards`; end-user doc: no user-visible effect (an operator tool)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-18): core build · core tests · lint · guards · coverage of the changed files · doc-impact check 0 unresolved

State on exit: the tool can bound a flood and split a subzone; nothing is published and no log has been read.

### [x] Phase 2 — The map format and the route search carry a typed-command exit
Goal:        A map file may hold typed links (`enter tempest`), the publisher writes them into the slice of the area they leave, and `findRoute` crosses them and says the command in its step.
Depends on:  Phase 1 (only for the shared test helpers)
Workflow:    W2

Work
- [x] 2.1 Read-only check, recorded as an amendment: every place that copies or walks `MapFile.links` (`export.ts`, `hierarchy.ts`, `render.ts`, `locate/`, `import/`, the merge operations), and whether any of them must carry or ignore `typedLinks`; the result is a list in the amendment, not a guess
- [x] 2.2 `src/schema.ts:243` `TypedLink` and `MapFile.typedLinks?`, limits; `src/validate.ts:127,393` strict check (command pattern and length cap, rooms exist, state rules, unknown field still an error elsewhere)
- [x] 2.3 `src/publish/audited.ts:130-134`: slices carry `typedLinks` of the area, omitted when empty (a map without typed links publishes the same bytes and the same `versionId` as before)
- [x] 2.4 `src/route/graph.ts:24-35`, `findRoute.ts:202-212`, `steps.ts:44`: the `typed` edge kind, cost 1, step command (amended: see A2, `findRoute.ts` needed no change)
- [x] 2.5 Tests: `validate` (valid, unknown field, bad command, missing room, unknown-target with a target), `audited.test.ts` (slice with and without typed links, same version id for the old input), `findRoute.test.ts` and `cases.json` (route crosses a typed edge; E5 unknown-target and conflict never traversed; E6 offered only from its own room; a goal in a maze area), `steps.test.ts` (the step command is `enter tempest`). Edge cases E5, E6
- [x] 2.6 Docs and indexes: `docs/shattered-maps/schema.md` (the typed link, with a diagram), `world-map-api.md` (slice shape), `route-guide.md` (the step), `.ai-context` of `src/` and `src/publish/`

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-18): core build · core tests · lint · guards · coverage of every changed file · doc-impact 0 unresolved · W2 After diagram matches the built search

State on exit: the format and the search understand typed links; no published map has one; clients and the C# API are untouched and still work (a map without typed links is unchanged).

### [x] Phase 3 — The site API, the game client and the position service carry typed links
Goal:        The local site forwards `typedLinks`, the game client keeps them and routes over them, and the position service places a player after `enter` correctly.
Depends on:  Phase 2
Workflow:    W2

Work
- [x] 3.1 Read-only check, recorded as an amendment: the position service's follow rules (`apps/game-client/src/features/worldmap/position/`) and where it reads links, to decide whether a typed command narrows the candidate set or only the arrival is matched
- [x] 3.2 Read-only check: the phone's area reader and route code in `shatteredarchive-mobile` (does it ignore unknown fields, does it route over `links` only); the result is recorded for E15, no change there
- [x] 3.3 (amended: see A3, the route-areas search follows typed exits too) `WorldMapApi.cs:134,226-242`: forward `typedLinks`; test in `WorldMapApiTests.cs` (with, without, from-before slice); build, test, `deploy-local.ps1 -NoVerify`
- [x] 3.4 `apps/game-client/src/features/worldmap/api.ts:280,320-338`: keep and check `typedLinks` entry by entry
- [x] 3.5 `routeService.ts:597-668` and its graph builder: typed edges of the corridor's areas reach the search; a goal inside an avoided maze is reachable
- [x] 3.6 (not needed: see A3) The position rule for E9 (a placement in the room the player stood in does not end the wait after `enter`), if 3.1 shows it is needed
- [x] 3.7 Tests: `WorldMapApiTests.cs`; `api.test.ts` (answer with, without and with a malformed entry E12); `routeService.test.ts` (route from the foothills over a typed edge, goal in a maze E16, the corridor includes the Tempest area); position tests (E3 candidate not certain in the maze, E7 burst, E9 first placement). Edge cases E3, E7, E9, E12, E13, E16
- [x] 3.8 Docs and indexes: `docs/shattered-maps/locating.md`, `route-guide.md`, `docs/agent/world-map-api.md` in the DSL repo (the answer shape), `.ai-context` of `features/worldmap/`

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-18): core and game-client build and tests (full suite in the background) · typecheck · lint · C# build and tests · coverage of changed files · doc-impact 0 unresolved

State on exit: the whole chain understands typed links; no real data has one yet, so nothing a player sees changes.

### [x] Phase 4 — Evidence run on the owner's logs (needs the owner's go)
Goal:        A walked layer of the DSL world and a counted list of typed exits exist in a private folder, and the owner has seen which connection targets were used.
Depends on:  Phase 3 (for the typed-link file shape)
Workflow:    W1

Work
- [x] 4.1 `apps/copilot-server/src/world/typedExits.ts`, `typedExitsCli.ts`, `typedExitsMain.ts`, script `audit:typed-exits`: counts `enter <words>` commands that reach another room, grouped by (title, full command, title); abbreviations grouped (E14); counts and first day and last month only; DSL port only
- [x] 4.2 Tests: an invented sample jsonl with a DSL connection and a test-server connection, six abbreviations of one command, a failed `enter`, a plain move; asserts the output has one link with its count and nothing from the other connection; an end-to-end run from the jsonl through every stage to the output file (E11). Edge cases E8, E11, E14, E20
- [x] 4.3 (owner's go given 2026-12-18; both runs done, see A4) ASK THE OWNER for the go (a read of the game-log corpus is never taken without it). With the go: run the two commands of the toolbox into a folder outside the repo; print the connection counts by target (E20); record counts and sizes in test-results.md (no room text)
- [x] 4.4 (the index entry went into the existing `.annotated` of `src/world/`, not a new `.ai-context`) Docs and indexes: `docs/copilot/world-memory.md` (typed exits are counted, never turned into links by the replay), a new `.ai-context` for `apps/copilot-server/src/world/`

Sign-off
- [x] 4.5 amended: see A5. `regionTrace.ts`, `regionTraceCli.ts`, `regionTraceMain.ts`, script `audit:region-trace`: counts the compass moves between the rooms of a region with a room identified by title, exits and description, and writes a walked layer plus a report. Tests `regionTrace.test.ts`, `regionTraceCli.test.ts` (20 cases, 100% coverage; the layer is validated and read by `addAreaFromWalk`); docs `docs/copilot/world-memory.md`, `src/world/.annotated`
- [x] 4.6 (go given 2026-12-18, run done) amended: see A5. ASK THE OWNER for the go (a second read of the game-log corpus). With the go: run `audit:region-trace` over the region's titles into the private folder; print the connections by target; record counts only
- [x] 4.7 (A7) The path tracer: `src/world/pathTrace.ts` with `ApplyContext.steps` from `feed.ts`, `readViewText` in `parseRoom.ts`, `assembleTrace` shared with `regionTrace.ts`, `--method path|views` in the CLI; tests, docs and indexes (2026-12-18)
- [x] 4.8 (A7, go given 2026-12-18, run done) Run `audit:region-trace --method path` over the region titles, The Wyrmgate of Secrets and the neighbour titles; record the counts (moves typed, refused, rooms passed through, pictures, places with two looks) in test-results.md
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-18): copilot-server build and tests · lint · coverage · doc-impact 0 unresolved · the layer and the count file are outside the repo (`git status`)

State on exit: layer and counts exist locally; the map is unchanged.

### [x] Phase 5 — Build the two areas and the proposed 2D map (owner review gate)
Goal:        The two areas exist in a working map file, the owner has read every room, named the areas and confirmed the stop titles and typed links, and the real 2D map replaces the evidence sketch.
Depends on:  Phase 4
Workflow:    W1

Work
- [x] 5.1 Dry run of `add-area.mjs --published <local audited folder> --title "Beneath the Tempest"` with `--stop-at` for the neighbours the report shows (starting list: The Black Moonspring, The Ebony Path, The Wyrmgate of Secrets, Sanctum of the Adherent, A Trail Near the Ocean) and `--stop-at "Inside the Tempest"` and `--stop-at "Nearing the Eye"` (the walked layer links the air rooms back to Beneath the Tempest, so without them the flood takes the Tempest into the approach area); read the printed room list (amended: see A6)
- [x] 5.2 The second run for Inside the Tempest: `--title "Inside the Tempest" --sector-subzone "air=The Tempest=maze"`; Beneath the Tempest is on the map after the first run, so the walks that leave the air rooms into it say where the area belongs (`addArea.ts` `leaving`); the layer has no link INTO the air rooms (the replay never records `enter`), which is why the entry is the typed link of 5.3 and not an exit slot (amended: see A6)
- [x] 5.3 `src/publish/addTypedLinks.ts` and `scripts/add-typed-links.mjs`: a reviewed file of typed links (from, command, to, count, last month) added to the working map; refuses a missing or ambiguous room (E22); links under the E8 threshold are refused. Tests: valid, refused room, ambiguous title, thin link
- [x] 5.4 `proposed-map.md` in the item folder: the 2D map redrawn from the real result (mermaid), the room list per area (titles, record counts, sector), the stop titles, the typed links with counts, and every room that the report merged or could not tell apart. No descriptions, no names
- [x] 5.5 (owner accepted the rebuilt map as built on 2026-12-19, after the A9/A10 rebuild) OWNER REVIEW: area names and boundary, stop titles, whether the Moonshard interior joins, whether the Chamber of Repose link is added, and the Tempest rooms as the best the logs allow (D5). Answers are recorded as amendments
- [x] 5.6 Descriptions of the added rooms are scanned for player names and cleaned (E10); the scan reports 0
- [x] 5.9 (A7, done 2026-12-18: 27 + 7 + 3 rooms, three typed links, working-9.json) Rebuild the areas from the path-trace layer (Wyrmgate of Secrets included, walked paths only), add the neighbours' links by matching the walked chain against the published look-alikes, redo the typed links and `proposed-map.md`; the owner reviews again (5.5)
- [x] 5.7 Tests: `addTypedLinks.test.ts`, `add-typed-links.test.mjs`. Edge cases E1, E2, E8, E10, E17, E21, E22
- [x] 5.8 Docs and indexes: `docs/shattered-maps/world-map-api.md` (the typed-links step), `.ai-context` of `src/publish/` and `scripts/`

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-19): core build and tests · lint · guards · coverage · owner review recorded · doc-impact 0 unresolved

State on exit: a working map file holds both areas and the typed links; nothing is published.

### [x] Phase 6 — Publish locally and check it through the API, the locator and the screen
Goal:        The local site serves the region, a replay places the logged walks in it, and the owner can see it.
Depends on:  Phase 5
Workflow:    W1

Work
- [x] 6.1 Copy the audited folder, run `mark-kinds.mjs --kinds` for the Tempest subzone (`maze`), then `publish-audited.mjs` into the LOCAL audited folder with the review date; a second run with the same input gives the same `versionId` (E19) (done 2026-12-18: the maze kind was already set in the working map, so mark-kinds was not needed; two runs gave the same versionId 7fbdbfc9b5ad8ab8)
- [x] 6.2 API check: `GET /api/world-map/search?q=Beneath%20the%20Tempest` and `…Inside%20the%20Tempest` return rooms of the new areas; `GET /area/<id>` of the Tempest returns `typedLinks` with the command (E13); the index lists 394 areas (392 now plus two) (done: the index lists 395 areas, three added not two, see test-results.md Phase 6)
- [x] 6.3 Locator replay over the region's days (the owner's go): the share of the region's arrivals placed and the count of wrong "certain" calls beside general play (E4) (done 2026-12-18 on the owner's go: see test-results.md Phase 6 addendum)
- [x] 6.4 UI check: Playwright shots of the map around the new areas (the maze octagons, the typed exit chip) `phase-06_region.png`, `phase-06_tempest.png`; look at them (shots taken and looked at: the maze octagons and the gaps show; the web page draws no chip for a typed exit, only the route window sends the command, so that is checked in Phase 7)
- [x] 6.5 Names scan of the published slices and the changed docs: 0 files (E10)
- [x] 6.6 Tests: None - this phase runs and checks real data; the code it uses is covered in Phases 1, 2 and 5; the results are recorded
- [x] 6.7 Docs and indexes: `docs/shattered-maps/user-guide.md` ("Mazes and tangled exits": a typed exit is shown and what it means), `worlds.md` if it lists areas added from logs

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (date): API calls recorded · screenshots looked at · locator figures · names scan 0 · doc-impact 0 unresolved

State on exit: the local site shows the region. Production still has the old map until the owner publishes: C# API change first, then the slices, then the deploy.

### [x] Phase 7 — The router in the game client over the new region
Goal:        The route window routes into, through and out of the region, and says why when it cannot.
Depends on:  Phase 6
Workflow:    W2

Work
- [x] 7.1 Route checks against the real local slices (the client pointed at the local site): Southern Foothills to The Heart of the Shard; the foothills to a room inside the Tempest (the step list shows `enter tempest`); from inside the Tempest back to Southern Foothills; the Heart of the Shard from a start elsewhere on the continent
- [x] 7.2 Options: with Avoid mazes on (default) a route into the Tempest still arrives and the answer names the maze as what the way crosses; with Avoid air on the answer names air (E16); a thin typed link is worded "has worked" (E8) (amended: see A11: with mazes avoided the way to a room behind the maze is blocked and the answer names mazes and offers Allow, as for any area; "still arrives" was the plan's wording before the router item's explained no-route answer)
- [x] 7.3 UI check: route window shots `phase-07_route-region.png`, `phase-07_route-tempest.png`, with the step list and the options visible
- [x] 7.4 Tests: `routeService.test.ts` over a fixture slice built from the real shape (invented titles and counts), `routeWindow.test.ts` wording. Edge cases E8, E16 (amended: see A11: a `typedState` step test in core, a panel wording test, a service test)
- [x] 7.5 Docs and indexes: `docs/shattered-maps/route-guide.md` (the region in the examples, W2 After diagram), `user-guide.md` (routes into the Tempest)

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (date): game-client full suite and typecheck and lint · coverage · screenshots looked at · doc-impact 0 unresolved

State on exit: routing works in the client against the local site.

### [x] Phase 8 — Final checks, documentation sweep, showcase
Goal:        Every touched package is green with coverage, the documents match the code, and the final shots exist.
Depends on:  Phases 1 to 7
Workflow:    W1, W2

Work
- [x] 8.1 Full suites with coverage of every changed file: core, copilot-server, game-client (background), C#; typecheck; lint; `pnpm test:guards`; `pnpm --filter game-client build`
- [x] 8.2 After diagrams of W1 and W2 copied into `docs/shattered-maps/world-map-api.md` and `route-guide.md`, corrected to what was built (the W1 After diagram is in world-map-api.md, the W2 one in route-guide.md, both corrected to what was built: see A11)
- [x] 8.3 `node scripts/check-doc-impact.mjs <item folder>` resolved to 0; the end-user guide (`docs/shattered-maps/user-guide.md`) read against the screen
- [x] 8.4 Showcase shots `showcase_01_map-region.png`, `showcase_02_route-into-tempest.png` (`saveShowcase`, then copied); no `phase-*` in `showcase/`
- [x] 8.5 Owner steps listed in test-results.md: the C# API change published first, then the slices, then the deploy; the DSL repo's copy of the audited slices
- [x] 8.6 Final state block: commands, results, files changed

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (date)

State on exit: ready for the owner's in-game confirmation and for `/pr-review`.

### [ ] Phase 9 — In-game confirmation in a play session (the owner)
Goal:        The owner has walked the region in the game with the map and the route window open, and every difference is recorded.
Depends on:  Phase 8 and the owner's publish of the local map to the dev stack they play on
Workflow:    W1, W2

Work
- [ ] 9.1 Owner checks: the rooms from Southern Foothills to the Heart of the Shard are placed and named as walked; `enter tempest` is the step the route sends and arrives in Inside the Tempest; the Nearing the Eye ring; the way to the Storm Huntress, written down by the owner, is added to the map or listed as unknown; the Moonshard interior's link; the Chamber of Repose link
- [ ] 9.2 Each difference becomes a new phase appended to this plan (same shape and gate) and, when it is a category of mistake, a classifier proposal
- [ ] 9.3 The owner's sign-off is recorded; until then this phase stays unticked with `deferred: waits on the owner's play session`

Sign-off
- [ ] 9.S Owner confirmation recorded in test-results.md (date)

State on exit: the plan is complete, or its follow-up phases are written.

## Risks and rollback

- **The maze may not be recoverable from logs.** Identical air rooms print identical text and the replay collapses them; the plan promises what the logs prove (D5), shows the owner a proposed map and a list of unseparated rooms, and keeps Phase 9 for the play session.
- **A typed link is a contract change across repos.** It is additive: a map without it is byte-identical, the game client's reader ignores fields it does not keep, the phone is checked in 3.2. Roll back by republishing the previous audited folder (the copy made in 6.1) and the C# API ignoring the field.
- **Publish order.** If the slices go before the C# API forwards `typedLinks`, the field is silently dropped and routes into the Tempest do not exist (E13). The owner steps say API first.
- **A flood swallows a neighbour.** Phase 5's dry run is read before anything is added; the stop list is the guard.
- **Data hygiene.** Descriptions are scanned (E10) and the layer stays in a private folder (E18).
- **Switching back.** The audited folder copy from 6.1 restores the map; production is untouched until the owner publishes.

## Plan amendments

### A1 — Phase 1: the published-folder reader takes an injected slice reader (2026-12-18, minor)
Original: 1.2 "`src/publish/readPublished.ts` (new): slices and manifest to a whole map, extracted from `scripts/apply-doors.mjs`".
Change: `shattered-maps-core/src` is shared with browser bundles (`sideEffects: false`), so it may not import `node:fs` or `node:zlib`. The pure part (manifest status check, then `mergeSlices`) goes to `src/publish/readPublished.ts` as `publishedMap(manifest, readSlice)` with the slice reader injected; the file and gunzip part goes to a new `scripts/published-folder.mjs` that `apply-doors.mjs` and `add-area.mjs` both import. `mergeSlices` lives in `src/verify/slices.ts` (the plan did not name it).
Why: a package that browsers import must not pull in Node modules. Wider impact: none on other packages. Phase 2.1 must also check `mergeSlices` (it keeps links by id, so `typedLinks` would be dropped when slices are merged).
Also: the parse of `--sector-subzone` text lives in `addArea.ts` as an exported `parseSectorSubzone` so it is tested with jest, per the scripts standard.

### A2 — Phase 2: what the search needed, and what a goal inside an avoided maze really does (2026-12-18, minor, behaviour unchanged)
Original: 2.4 said `findRoute.ts:202-212` changes; E16 and the W2 After diagram said the goal's area is exempt from the maze and air rules.
Change 1: `findRoute.ts` needed NO change. A typed edge is an ordinary `RouteEdge` (kind `typed`, optional `command`), costs 1, is judged by the avoid rules like an exit, and is skipped (counted as an unreliable skip) when its state is `unknown-target` or `conflict`. `steps.ts` sends `edge.command` for it. Files changed: `schema.ts`, `validate.ts`, `verify/slices.ts`, `publish/audited.ts`, `route/graph.ts`, `route/steps.ts` (and their tests). `verify/slices.ts` (`mergeSlices`) is where typed links would have been dropped when slices are merged, and `audited.ts` is where they are written into slices; neither was named in the Edit map.
Change 2 (the correction): `goalAreas` exempts only the AREA avoid rule, not the sector or subzone-kind rules, and the goal check comes before the avoid rules. So a goal that is the first room entered is reachable, but a goal deeper inside an avoided maze or air volume is blocked and the existing diagnosis answers "Avoid mazes blocked it, Allow?". The test was written to that true behaviour (blocked, then found with the rule lifted). Not decided and not changed: whether a goal inside a maze area should be exempt too. Phase 7 proves the wording on the real published rooms and the owner decides then.
Phase 2.1 result (read-only): the places that rebuild a map from `links` and would drop `typedLinks` are `verify/slices.ts` (fixed), `export.ts:99` (the Builder export, a separate format that ignores them on purpose), `mine/layer.ts:212` (the mined layer, not the audited flow), and the importers (they create fresh maps, none has typed links). `mergeRooms` and `splitRoom` (identity.ts) do not redirect typed links: a known limit, the strict reader flags a dangling room at publish. The manifest's `areaLinks` stays compass-only; Phase 7 must check the route corridor still loads both areas. The phone's route copies (`graph.ts`, `steps.ts`) were regenerated with `scripts/check-locator-parity.mjs --write` (generated files, the script's own purpose) and its 8 route suites pass.
Wider impact: none on game-client (the type is optional and the client reader ignores the unknown field until Phase 3).

### A3 — Phase 3: the site's route-areas search must follow typed exits too; the position service needs no change (2026-12-18, minor, same file and same goal)
Original: 3.3 only forwards `typedLinks` in the area answer (`WorldMapApi.cs:134,226-242`); 3.6 changes the position rule if 3.1 shows it is needed.
Change 1 (found by reading `routeService.ts:430-460`): the client asks the site's `route-areas` first and treats `found: false` as final ("no way on the published map", it names the options to allow and never searches itself). That C# search walks the compass `Ways` of `RoomIndex` only, so a destination reached by a typed exit alone (the Tempest interior) would be reported as having no way even though the client could route it. `RoomIndex` (`WorldMapApi.cs` `Rooms()`) now also adds each typed link as a way of its own room at cost 1, left out when the state is `conflict` or `unknown-target`, exactly as the core search does. Test: new `WorldMapRouteAreasTypedLinksTests.cs`. Not changed on purpose: the manifest's `areaLinks`, `Neighbours` and `Entrances` (the area view's compass neighbours).
Change 2 (3.1 result): the position service does not follow typed links. `enter tempest` is not a compass move, so `classifyMovement` raises the arrival with `move: null`; the session matches the room by title, exits and text, asking the site for the area when the last area has no room of that title. Look-alike rooms stay unsure (MAPID-02), proven by `session.test.ts`; the burst in a look-alike area is the existing `position/burst.test.ts` (350 rooms, E7). E9 (MAPID-12) is already handled by the walker rule `state.route.rooms[state.at] === pending.from` (the same room placed again is "not moved yet"), now proven for a typed step in `routeWalker.test.ts`. So 3.6 is not needed: no position code changes.
Change 3 (3.2 result, E15): the phone's area reader (`dsl-client/features/world-map/api.ts`) is hand-written, reads `area`, `links`, `nextOffset`, `credits`, `beyond` and ignores any other key, and its `route/route-graph.ts` builds edges from `links` only (kind `exit`). It ignores typed links; a route it computes never uses one, so it ends at the compass side of the area. No change there.
Change 4: `routeGraph.ts` (the "graph builder" named in 3.5) is the game-client edit site for typed edges; the corridor (`areaCorridor`) ignores typed links and is null (cap only) when no compass way joins start and goal areas. Phase 7 proves this on the real published rooms.
Wider impact: the C# search change also reaches `Approaches` (it uses the same `Ways`), which is intended: an area reached by a typed exit is an approach.

### A4 — Phase 4: what the log run found (2026-12-18, minor, no change of goal, two things Phase 5 and the owner review must carry)
Original: 4.3 runs the replay and the counter and records counts; Phase 5 builds from the layer and the counter's file.
Finding 1 (the layer is capped): `replay:world` stopped adding rooms at exactly 60,000, the core schema cap `LIMITS.maxRooms` (`schema.ts:66`), on 2026-12-09; the last nine days of the corpus (to 2026-12-18) added no new room (the layer still counted their traversals: 38,241). The region's rooms were all first seen between July and early August (Sanctum of the Adherent 2026-11-13), and their last sightings in the layer are 2026-12-08 or 2026-12-09, so the region itself is present; what is missing is anything first seen after the cap. 56,164 of the 90,675 views were ambiguous (look-alike rooms), so the layer holds many copies of one title (for example 190 rooms titled Amidst the Ruin, 61 In the Shadow of the Moonshard, 47 Inside the Tempest); Phase 5's flood must fold look-alikes by title, exits and description before anything is published. A re-run limited to the days after the cap, or with a larger private cap, needs the owner's go; it is offered at the Phase 5 review gate, not taken now.
Finding 2 (typed-exit evidence): the counter found 73 typed exits and 34 that meet the threshold (3 sightings on 2 days). Before the Moonshard and Within the Moonshard are joined by `enter crack` (7 sightings on 5 days one way, 5 on 3 days back, spellings cra, cr and crack), which meets the threshold and fills the link that had no evidence. The way into Inside the Tempest is thin: `enter temp` twice on 2 days and `enter stor` once, 3 sightings on 3 days in all, abbreviations only, spellings that are not prefixes of one another (so not grouped), no full `enter tempest` typed, and no typed exit out of Inside the Tempest. The published command `enter tempest` rests on decision D4; it is marked for the owner review (Phase 5) and confirmed in the play session (Phase 9). The belief that Chamber of Repose reaches Beneath the Tempest by `enter gate` is not confirmed by the counter.
Change: 4.4 wrote the index entry in the existing `src/world/.annotated`, not a new `.ai-context` (the folder already had an `.annotated`).
Wider impact: Phase 5 builds `addTypedLinks` from `typed-exits.json` and must take the threshold rule from the file's `meetsThreshold`; the thin Tempest entry is added as a flagged link (confidence low) rather than dropped (MAPID-13).

### A5 — Phase 4: the replay layer cannot build this region, so a region tracer is added (2026-12-18, significant, approved by user 2026-12-18)
Original: 4.3 builds the walked layer with `replay:world` and Phase 5 floods it with `add-area` (decision D1: "the existing replay builds the walked layer").
Finding: the layer holds the region's rooms but joined very few of their exits. Per title, distinct rooms (by title, exits, description) against exits joined to a room and exits left with no destination: Beneath the Tempest 2 rooms, 23 joined, 113 unknown · Inside the Tempest 3, 8, 449 · Before the Moonshard 1, 18, 90 · In the Shadow of the Moonshard 2, 52, 121 · Skirting the Devastation 4, 44, 70 · Approaching the Devastation 1, 14, 24 · A Ruinous Ravine 1, 49, 49 · Amidst the Ruin 11, 95, 539. The replay joins a move only when it can tell which copy of a look-alike room the character stands in (56,164 of 90,675 views were ambiguous), so a dry run of `add-area` from Beneath the Tempest reached 11 rooms and never reached In the Shadow of the Moonshard, Before the Moonshard or the Moonshard interior. The earlier layer of 2026-11-27 fragments the same way, so this is the replay's design, not this run.
Decision (asked, the owner chose "Region tracer pass"): add a counter that identifies a room by title, exits and description (a region has few distinct rooms: 1 to 11 per title) and counts every compass move between them, writing a walked layer `add-area.mjs` reads unchanged. It is a `ViewSink` on the same `Replay` path (DSL port only), so it sees exactly the views the replay sees; moves are counted under the replay's rule (one movement command since the previous room, one session). New boxes 4.5 (built, tested) and 4.6 (its run: needs the owner's explicit go, it is another read of the game logs).
Wider impact: Phase 5 builds from the tracer's layer, not from `dsl-walked.json`; `dsl-walked.json` stays as evidence (it also tells which published rooms the region touches). The 60,000-room cap of A4 does not apply to the tracer (it keeps only the region). Limits the tracer cannot lift: two different rooms that look the same are one node, and a move between look-alike rooms shows no new room, so the maze interior is the best the logs allow (D5), confirmed in Phase 9.

### A6 — Phase 5: the areas come from the tracer's layer with two new options, and the typed links are added by id (2026-12-18, significant, within the approval of A5)
Original: 5.1 and 5.2 flood the replay layer with `--stop-at` and `--sector-subzone` in two runs, and 5.3 adds typed links by title with an "ambiguous title" refusal.
Finding: the tracer's layer holds only the region (31 rooms plus 7 neighbours), so no stop titles are needed, but two things it needs were missing from `add-area`: (1) look-alike rooms are distinct nodes in the layer, and the default merge of rooms nothing can tell apart collapsed them into self-loops; (2) the air rooms and the Moonshard interior have no compass link to a published room, so "no walk connects the area to a room of the map" refused them.
Decision: `addAreaFromWalk` and `add-area.mjs` take `exact` (`--exact`: skip the merge-alike loop) and `beside` (`--beside <room id>`: the area sits beside a room of the map, naming continent and placement, and wins over a walk-derived home; an id not on the map is refused). Three runs, each on the last result: the approach (entered from published A Trail Near the Ocean), the interior beside Beneath the Tempest, the Moonshard interior beside Before the Moonshard. `addTypedLinks` takes rooms by id (a title is shared by look-alike rooms, so an ambiguous title cannot arise): the refusals are a room not on the map or merged away, a bad command, counts under the threshold, a bad day, the same room and command twice, and the limit.
Wider impact: `add-area.mjs` has two more flags (documented in world-map-api.md); the typed-links list is written by a person from the counter's output, never by a script. Results: 27 rooms in three areas and three candidate typed links in a private working file (`working-5.json`), nothing published. Beneath the Tempest N and E stay unknown exits until the owner names the room among published look-alikes.

### A7 — Phase 4/5: the area is larger than the view counts show, so the tracer counts rooms from moves typed and text printed (2026-12-18, significant, direction given by the owner at the 5.5 review)
Original: A5's region tracer identifies a room by title, exits and description, so look-alike rooms are one node and a move between two of them is a self-loop.
Finding (owner's review of proposed-map.md): "the areas are a little larger and you may be overly collapsing items". Work through the inputs against how many rooms were moved, the successful against the failed moves; title, description, exits and contents are all hints whether it is the same room; moving between rooms and seeing different creatures or contents is strongly indicative of a different room even when title, description and exits match. The Wyrmgate of Secrets is to be included. Walked paths are what is observed, not gates, portals or other shortcuts, unless the full path from that walking point is established (a gate or portal puts the player beside the path but many rooms closer). The links of Beneath the Tempest N and E to the published look-alikes are to be searched for by widening the trace (if not found, left for later). Sanctum of the Adherent stays out. `enter tempest` puts the player inside: a flier stays inside and can be thrown to random rooms, anyone else falls to the ground.
Code finding: the feed collapses identical room data, so a run of look-alike rooms is ONE view with several movement commands (`feed.ts` kept only the single-command case). Each command's printed text is available, so every room passed through, and every refused move (a sentence with no exits line), can be counted.
Decision: `ApplyContext.steps` (every movement command since the last view with its text, only when all commands were movements), `readViewText` shared with `parseRoomView`, and a new `PathTracer` (the default of `audit:region-trace`, `--method views` keeps the old one): a room per successful move, refused moves ignored, any other command breaks the walk, each unbroken stretch laid on a grid by its moves and stretches joined where at least two different looks lie in the same places (a lone look that is the only room of its look on both sides is enough), things in a room that share nothing with the things already at that place veto a join. Wider impact: `feed.ts` and `memory.ts` only add an optional field (the world memory ignores it); boxes 4.7 (built) and 4.8 (the run, needs the owner's go). The areas, typed links and proposed map built in Phase 5 from the earlier layer are superseded by 5.9. `enter tempest` goes to an interior room as a candidate; the flier and fall rules are written into the map's notes in 5.9 and confirmed in Phase 9. The neighbours' look-alike match is done in 5.9 against the local site's area files.

Decision (owner, 2026-12-18, answered at the 5.5 re-review): Beneath the Tempest is the published room az11777 (Low Mountain Paths) rebuilt, so it is retitled and renewed, not added. Evidence: after the path trace its exits and neighbours match (N Southern Foothills, E Low Mountain Paths, SW A Wide Roadway, plus a new W), same sector, text 6% alike. New `add-area` options for it: `sameRoom` (a walked room by id is a published room), `renew` (a published room takes the walked title, text and sector) and `exact` now keeps every record a room of its own. Built: approach 27 rooms (starts at Skirting the Devastation, the dark room `darkness` is a stop title), interior 7 rooms, Moonshard 3 rooms, typed links crack both ways and `enter tempest` from az11777 to the most-seen interior room.

### A8 — Phase 4/5: the path to the Storm Huntress, searched for in the logs (2026-12-18, minor, owner's instruction "the path to the Storm Huntress is in the logs, expand the search")
Original: A7's layer showed Nearing the Eye (2 rooms) and The Eye of the Storm (1 room) joined to nothing by a walked move, so they were left out.
Finding (read-only probes, counts and titles only, nothing private in this document): the arena fight in The Eye of the Storm was seen on three days (2026-07-31, 2026-08-01, 2026-08-02) with group commands typed, and the Huntress words were printed there thousands of times; the shackle and bracer words appear on the same days and later, mostly at another area's Chamber of Repose. The route is Beneath the Tempest, typed `enter`, Inside the Tempest, Nearing the Eye, The Eye of the Storm. Of 18 arrivals into Nearing the Eye or the Eye, 16 had no movement command typed (the character is carried or thrown, as the owner described); two arrivals followed typed moves out of Inside the Tempest (a batch of six compass moves typed at once, and a single move), with `scan` typed between them.
Decision: `feed.ts` no longer treats looking commands (`look`, `scan`, `inventory`, `score`, `who`, `group` and the like, `LOOKING`) as a break in a walk, and text printed after one is not any room's text. Tests: `feed.test.ts` (steps survive looking commands and their output is left out; a cast between moves still gives no steps), `feed.ts` 100% covered, copilot-server 1318/1318. Re-run of the path tracer into `path-layer2.json`: the same 81 rooms and 337 links as before, so the two typed arrivals still join nothing: the batch of six moves prints its text after the last command (the 16% unreadable steps), so the rooms in between cannot be placed.
Owner's answer on how to find the path: "I was following someone, not entering moves: the path will have to be matched against room names, descriptions, exits and educated guessing". A further read-only probe (room order before each arrival, titles and exit sets only) found 9 arrivals into the Eye rooms on 2026-07-31, 08-01 and 08-02. Every one follows: Beneath the Tempest, `enter`, an Inside the Tempest room with a west exit (the entry), one without a west exit, one with a west exit, Nearing the Eye (6 of 9 exactly; 3 have more rooms between). Typed moves confirm north then east for the first two steps (the layer already joins the room without a west exit east to the second room with one) and one batch `E NE NE NW N N` into Nearing the Eye; the rooms between are look-alikes. Educated guess recorded in proposed-map.md; it is not on the map yet.
Wider impact: none outside `feed.ts` and its test; the map is unchanged by this amendment. What to do with the Eye rooms is an owner decision (asked at the 5.5 re-review).

### A9 — Phase 4/5: the maze has fixed altars, and the way to the Storm Huntress is anchored on them (2026-12-18, minor, owner's direction "anchor on the altars, which are fixed places within the zone, and manually inspect the logs", plus "look at group tells")
Original: A8 left the Eye rooms unlinked and guessed the chain from room looks.
Finding (manual read of the three days that name the altars: 2026-08-01, 08-02, 11-03; titles, directions and counts only, no names recorded here). Inside the Tempest holds fixed altar rooms, each with an altar object in its room text: seasonal altars of Spring, Summer, Fall and Winter, and element altars (Air and Water seen). The player was following a group leader (65 followed moves on 08-01, 61 on 08-02, a different leader each day), so no moves were typed; the leader's direction is read from the lines other members print as they leave ("<member> floats <direction>") and, on 08-02, from the leader's own line. Repeated route, seen on 08-01 and three times on 08-02: Spring altar, north to Summer altar, two rooms east to Fall altar (a group tell on 08-02 says "two east to fall"), then northwest, up, southeast, northwest, up into Nearing the Eye, then northwest into The Eye of the Storm. A group tell on 08-01 from the Winter altar room says the Huntress is southeast (a scan reading) and the Winter altar room was entered by a move down; a group tell asks "do we know the path from winter to autumn" (unanswered in the logs read). The start of the walk from `enter` varies (fliers land in random rooms): the leader's moves to the Summer altar from the entry differ between runs.
Decision: the altar rooms are the anchors of the interior area; Nearing the Eye is joined to the Fall altar room by the five moves above, and The Eye of the Storm to Nearing the Eye by northwest. Needs a follow reader (a followed move is "You follow <leader>." after the leader's leaving line) in the feed and tracer so the links come from the logs, not from this note.

### A10 — Phase 4/5: followed moves are read, rooms with an altar are anchors, and the areas are rebuilt (2026-12-18, significant, owner's direction "teach the log reader about followed moves, as this is a very common use case; the experts should know about followed moves, and the map should be updated")
Original: A9 found the path to the Storm Huntress by hand; the readers only counted moves typed.
Built: (1) `feed.ts` reads a followed move: "You follow <leader>." is a step whose exit is the leader's own leaving line, else the one exit every player seen leaving took (creatures ignored; a portal or players going different ways leave the exit unknown and the walk ends); lines are matched on their plain text and a followed step ends at the next status line; harmless commands (`STILL`: looks, groups, a spell that names no gate or portal, `get`, `eat` and the like) no longer break a walk. (2) `pathTrace.ts`: a room with an altar in its contents has the altar in its look (`#altar-spring`), so walks through the same altar join. (3) The experts' room graph (`Shattered-AI/tools/archive-mcp/src/rooms/graph.mjs`, which feeds the `directions` expert) reads followed moves the same way, and its seed script passes the lines it needs; the seed (`data/room-graph.json`) was regenerated on the owner's go (see test-results.md); that is a pass over every log and waits for the owner's go. (4) The path tracer was re-run (`path-layer4.json`: 96 rooms, 884 moves) and the four areas rebuilt: approach 33 rooms (25 joined plus the 8 of the Wyrmgate fragment, which no walk joins to the rest), interior 21 (19 air rooms, Nearing the Eye, The Eye of the Storm, joined by the chain Summer altar east, east to the Fall altar, then northwest, up, southeast, northwest, up, northwest), Moonshard 3, three typed links.
Decisions and deviations: the Wyrmgate fragment was flooded in with a temporary link that was removed from the map afterwards (`add-area` treats rooms whose description matches a map room as already present, so the fragment could not be added on its own); the first proposal joined it to the main walk through look-alike rooms, which the finer room count no longer does. Wider impact: `feed.ts` feeds the live world memory too, so a followed move now records a link with the exit read as above (tests: `feed.test.ts`); the directions expert's seed was regenerated to learn followed moves (owner's go, done). Phase 6 finding: the reviewed `enter tempest` link first targeted `tempest-interior-r1`, a room with no walked links to the altar chain, so the router found no way to the Eye; it now targets `tempest-interior-r8`, the observed landing room that is walk-connected to the Summer altar room (still a low-confidence candidate).

### A11 — Phase 7: a typed step carries its evidence so the route window can word it (2026-12-19, minor)
Original: 7.2 and E8 ask that a thin typed link is worded "has worked", not "is"; the route step had no field for the link's state, and 7.2 said a route into the Tempest "still arrives" with mazes avoided.
Found: the router over the real local slices (the client's own api, route graph and route service, then the real route window) gives these answers. With the default options the Eye of the Storm is a no-route that names mazes, lists the areas the way crosses (Southlands, Inside the Tempest) and offers Allow mazes; allowing mazes gives 17 steps from the Southern Foothills whose fourth is `enter tempest`; the Heart of the Shard is 16 steps whose fourteenth is `enter crack`; from inside the Tempest no way out is known (a maze with no walked exit): the answer says nothing helps and lists nearby areas.
Change: `RouteStep.typedState` (`services/shattered-maps-core/src/route/steps.ts`, set only for a typed edge that has a state); `MapRoutePanel.tsx` words a step whose typed link is not `confirmed` as "(has worked before, not confirmed)". Tests: `steps.test.ts`, `MapRoutePanel.test.tsx`, `routeService.test.ts`. Wider impact: none for compass or shortcut steps (the key is absent); the walker sends `command` as before.
Decision on E16: the amended E16 already says the way is judged by the options and the answer names mazes; that is what is built. No owner decision needed.

## Progress log

- 2026-12-18 — Plan written. Owner decisions D1 to D6 recorded. Scope correction recorded (the replay exists).
- 2026-12-18 — Implementation started: item moved to active/. Baseline: core build OK, core tests 924/924 (49 suites). Amendment A1 recorded.
- 2026-12-18 — Phase 1 done: stop list, sector subzones, `--published`, `publishedMap`. Deviation: A1 (injected reader, shared `scripts/published-folder.mjs`). Core 937/937, guards 337/337.
- 2026-12-18 — Phase 2 done: typed links in the map format, the slice publisher, the slice merge and the route search (kind `typed`, one step, sends its command). Deviation: A2 (`findRoute.ts` unchanged, the goal-in-a-maze behaviour corrected in the plan, phone route copies regenerated). Core 953/953, guards 337/337, phone route suites 207/207.
- 2026-12-18 — Phase 3 done: C# area answer forwards typedLinks and the route-areas search follows typed exits; the game client keeps them (api.ts), builds typed edges (routeGraph.ts) and the walker/position behaviour is proven for them. Deviation: A3 (route-areas search added, 3.6 not needed, phone checked read-only). C# 1825/1825, game client 6822/6822 (+1 test added after), local site redeployed.
- 2026-12-18 — Phase 4 code done (4.1, 4.2, 4.4): `audit:typed-exits` counter, CLI and tests (copilot-server 1275/1275, new files 100% covered, lint and prettier clean). 4.3 (the log run) waits for the owner's go; no log has been read for this phase.
- 2026-12-18 — Phase 6 done: the rebuilt region is published to the local audited folder (versionId 7fbdbfc9b5ad8ab8, 395 areas), API and route checks pass, the `enter tempest` link now targets the observed landing room (tempest-interior-r8), the locator replay ran on the owner's go (no wrong sure call in the region), names scan clean.
- 2026-12-19 — Phase 7 done: the route over the real local slices (service and the real route window against the owner's stack) checked; typed steps carry their evidence (A11); screenshots phase-07_route-region, phase-07_route-eye-blocked, phase-07_route-tempest looked at; suites green.
- 2026-12-19 — Phase 8 done: every touched package green with coverage of the changed files, documents and indexes resolved (doc-impact 0), After diagrams in the developer docs, showcase shots taken and looked at, owner steps listed. Open: the owner's second review of the rebuilt map (5.5, so Phase 5 stays unticked) and Phase 9.
- 2026-12-19 — Owner review gate 5.5 answered: "Accept the map as built" (three areas, the renewed Beneath the Tempest, enter tempest as a low-confidence candidate, the Wyrmgate fragment and the Spring and Winter altar rooms left unjoined). Phase 5 closed. Phases 1 to 8 are ticked; Phase 9 (the owner's in-game confirmation) and the plan sign-off remain.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (2026-12-19)
- [x] The After diagrams are in the developer doc(s) (docs/shattered-maps/world-map-api.md, route-guide.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
- 2026-12-18 — Phase 4 done: the owner's go was given for the two runs. `audit:typed-exits` (73 typed exits, 34 meet the threshold) and `replay:world` (60,000 rooms, capped on 2026-12-09, see A4) ran into a private folder outside the repo; only the DSL port was used. Region findings recorded in A4: the Moonshard crack link has evidence, the Tempest entry is thin (3 sightings on 3 days). Nothing deployed or published.
- 2026-12-18 — Phase 5 started with a dry run of add-area on the replay layer: 11 rooms, the Moonshard side never reached (A5). The owner chose a region tracer: built and tested (copilot-server 84 suites, 1295/1295, new files 100% covered, lint and prettier clean). Phase 4 is reopened for 4.6, the tracer's run, which needs the owner's go; Phase 5 waits on it.
- 2026-12-18 — Phase 4 done: the owner gave the go and the region tracer ran (exit 0): 677 moves between 38 rooms (31 of the region) from 1,007 region views, DSL port only, into the private folder outside the repo. Layer and report recorded in test-results.md. Next: Phase 5 from the tracer's layer.
- 2026-12-18 — Phase 5 built except the owner review (5.5): three areas (21 + 3 + 3 rooms) and three typed links in a private working file, `addTypedLinks` and the script tested (core 991/991, script tests 57/57, new file 100% covered), docs and indexes updated, descriptions scanned (no player names), `proposed-map.md` written. Amendment A6. Phase 5 stays open on 5.5 and 5.S until the owner has reviewed.
- 2026-12-18 — Owner review of Phase 5 (gate 5.5), answers recorded in A7: the areas are larger than the view counts show, include The Wyrmgate of Secrets (walked paths only), widen the trace to find the neighbours' links, Sanctum of the Adherent stays out, `enter tempest` puts the player inside (flying) or drops them to the ground. Path tracer built and tested (copilot-server 85 suites, 1317/1317); its run (4.8) waits for the owner's go. Phase 4 reopened, 5.9 added; the earlier three areas and `proposed-map.md` are superseded.
- 2026-12-18 — Phase 4.8 done: the owner gave the go and the path tracer ran over all 442 day files (exit 0), DSL port only, into the private folder. Findings in test-results.md. Beneath the Tempest looks like the published Low Mountain Paths room az11777 retitled (same exits plus a west one, same neighbours, different text): an owner decision before the areas are rebuilt (5.9).
- 2026-12-18 — Phase 5 rebuilt from the path layer (5.9): Beneath the Tempest renewed as az11777 (owner's answer), approach 27 rooms, interior 7, Moonshard 3, three typed links, descriptions scanned (no player names), `proposed-map.md` regenerated from the real result. Core 992+ tests and script tests green. Phase 5 stays open on 5.5 (the owner's second review) and 5.S.
