# World-map API (C# site)

The DSL site (`C:\Projects\DSL\Server`, port 5000) serves the world map as JSON. This page is the developer view: the routes, the two layers, the
build gate that keeps the local-only layer out of production, and how to build and check each shape. The map model is in
[schema.md](schema.md); the community-map import that produces the candidate layer is in [import-azah.md](import-azah.md).

Status: **Phase 25** (the gate, `GET /api/health`, the candidate routes) and **Phase 26** (the audited-layer routes, and the publisher that makes
their slices). No client renders the map yet (Phases 27 to 29).

## Routes

| Route | Shape | Where it exists | Cache |
|-------|-------|-----------------|-------|
| `GET /api/health` | `{ "ok": true, "startedAt": "2026-11-08T05:00:00Z", "version": "1.0.0.0" }` | both shapes | `public, max-age=10` |
| `GET /api/world-map/index` | the published manifest (available, versionId, publishedAt, credits, counts, continents, areas; each area also carries `rev`, the first 16 hex characters of the SHA-256 of its slice file, so a client can keep the areas whose `rev` did not change when the version did); a continent may carry `placement` (`{ x, y, w?, h? }`, its box in the world picture) and an area its own, both passed through unchanged (the answer is a `DeepClone` of the manifest); an empty index (available false, versionId "none") when nothing is published | both shapes | `public, max-age=300` + ETag |
| `GET /api/world-map/area/{id}?limit=&offset=` | `{ versionId, area: { id, name, continentId, placement (x, y, w, h: numbers with up to two decimals), subzones: [{ id, name, kind, rooms }] }, links, offset, shown, total, nextOffset, baseline: { roomsWithBaseline, fixtures }, credits }`: limit 1 to 300 (default 100), rooms in subzone order, only the links that start in the page's rooms | both shapes | same |
| `GET /api/world-map/neighbours/{id}` | `{ versionId, areaId, neighbours: [{ areaId, name, exits }] }`: the areas this area's off-page exits reach, most exits first | both shapes | same |
| `GET /api/world-map/room/{id}` | `{ versionId, roomId, areaId, areaName }`: which area a room is in (how a viewer follows an exit that leaves its area); the id is the map's own (letters, digits and `. _ : -`, at most 64); 404 when no room has it | both shapes | same |
| `GET /api/world-map/room/{id}/look` | `{ versionId, roomId, title, rawTitle?, rawDescription?, exitsLine?, source }`: the room's text for a popup. `source: "observed"` is coloured (ANSI) text play has seen under that name and matching this room; `"map"` is the map's own plain description. 400 a malformed id, 404 an unknown room | both shapes (the Simulacrum's map always answers `"map"`) | `public, max-age=300` + `ETag` |
| `GET /api/world-map/area-links` | `{ versionId, links: [{ areaId, continent, continentValue, mapAreaId, mapContinentId, mapAreaName }] }`: which Directions page area is which map area, by name; only a name that points at exactly one map area is listed, and a secret area never is. A Directions `areaId` is unique only with its `continent` | the DSL's map only | `public, max-age=300` + `ETag` |
| `GET /api/world-map/search?q=&limit=&offset=` | `{ versionId, q, offset, shown, total, nextOffset, results: [{ roomId, title, matchedTitle, areaId, areaName, subzoneId }] }`: titles containing q (2 to 100 characters, any case), by title then id. A room is also found by an older title (`altTitles`, `schema.md`): it is answered once, with its current `title` and the older one that matched in `matchedTitle` (the exact older title when one equals q, even when the current title also contains q, as with an older "Tower Gateway" inside "Eclipse Tower Gateway"; `null` when no older title matched or the room's own title is exactly q); a client that keeps only exact titles reads both; limit 1 to 100 (default 25) | both shapes | same, `VaryByQuery` |
| `GET /api/world-map/route-areas?from=&to=\|toArea=\|toContinent=&sectors=&kinds=&avoid=&locked=&via=&blocked=` | `{ versionId, found, cost, areas }`: the areas the cheapest route from room `from` to any of the `to` rooms (comma separated, at most 200), to area `toArea`, or to any room of continent `toContinent` (a continent id of the index) passes through, in order. Exactly one of the three is given. `sectors`, `kinds` and `avoid` (area ids) are what to go round, `locked=true` goes through locked doors. `via` (comma separated, at most 50) are rooms the player's own gates land in: each counts as reachable from `from` for the price of 8 moves. `blocked` (comma separated `roomId:DIR`, at most 64, newest first) are exits the game refused ("Alas, you cannot go that way"): the search does not use them, so the areas it names are the ones of a way the player can walk; a malformed entry or more than 64 answers 400. `found: false` when the published map has no such way; 404 a room or destination it does not have; 400 a bad question | both shapes | `public, max-age=300` + `ETag`, `VaryByQuery` |
| `GET /api/world-map/approaches?toArea=&sectors=&kinds=&avoid=&locked=` (also `GET /api/world-route/{world}/approaches`) | `{ versionId, areaId, total, approaches: [{ areaId, name, continentId, continentName, hops, cost, startRoomId, startSector }] }` (`total` = how many areas qualify before the cap of 5): when the options leave no way into area `toArea`, the nearest areas (at most 5; up to 2 area hops over the off-page links; then cheapest) from which a way DOES exist under the same options. A start inside an avoided sector or kind counts (the router exempts the start's own sector, so "start from the ocean near it" works); the destination is never listed. 400 for a bad id or list, 404 for an unknown area. Its rules are those of `route-areas` | both shapes | `public, max-age=300` + `ETag`, `VaryByQuery` |
| `GET /api/world-map/candidates/index` | the candidate layer's `manifest.json` (credit, counts, continents) | local shape only | `no-cache` + `ETag` |
| `GET /api/world-map/candidates/area/{id}` | one area file, gzip as stored (`Content-Encoding: gzip`) | local shape only | `no-cache` + `ETag` |

- `startedAt` is the **process start** (UTC, to the second), so it is identical on every call and changes exactly when the site restarts or is
  redeployed. A client that cached a map answer compares it to decide whether to refetch (E11). `version` is the assembly's informational version
  without any `+commit` suffix. Nothing else is in the answer: no paths, no configuration, no user data.
- `{id}` must be a plain slug: lower-case letters and digits in groups joined by single hyphens, at most 64 characters (`az-a100`,
  `az-unzoned-0`). Anything else is `400 { "error" }` and never reaches the file system. An unknown area is `404`, a file over 8 MiB is `500`.
- `If-None-Match` with the current `ETag` answers `304`. The `ETag` is the file's length and last-write time, so a re-import changes it.
- Errors are `{ "error": "..." }`, as in the agent API.
- **The audited routes** (Phase 26) carry an ETag of `"<versionId>:<route key>"`, where the version id is written by the publisher: a new publish
  changes every validator at once, and `If-None-Match` answers 304. `/area` and `/search` call `VaryByQuery()` (the site's response cache keys on
  the path only). `max-age=300` is longer than health's 10 s on purpose: the client asks `/api/health` for `startedAt` to learn that the site was
  redeployed, and only then refetches.
- **CORS and the response cache.** The site's response cache runs AFTER CORS in `Program.cs`. The other way round, every copy served from the cache went
  out without `Access-Control-Allow-Origin`, and the game client (another origin) showed "The map is offline" for the rest of the five minutes while a
  single request looked fine (found and fixed 2026-11-27; `PipelineOrderGuardTests`, classifier APICACHE-01). Check by asking for the same URL twice
  with the client's `Origin`: both answers carry the header.
- **Past the edge (`beyond`, 2026-11-27).** An area answer also carries `beyond`: one entry per room that an off-area exit of the page lands in,
  `{ id, title, areaId, areaName, continentName?, next: [{ dir, title }] }`. `continentName` only when it is another continent; `next` is up to two
  rooms further on (the same way when there is an exit that way, else the first compass exit that does not lead back; never up or down). It is the
  shape the renderer's `beyond` option takes.
- **Which sighting `look` shows.** The observed rooms are keyed by name only, so a sighting is used when its description equals the map's (colour
  codes and spacing ignored), or starts with the same 100 characters, or else it has exactly the room's exits; the most seen wins. Nothing that was
  IN the room is answered. The ETag covers the answer, because sightings change without a new publish.
- **Following search pages.** `/search` answers one page; `nextOffset` is the next `offset` to ask for, and `null` on the last page. `total` is the number of
  matches, so a client that stops early can say how many it left out. Every `q`, `limit` and `offset` has its own cached answer and `ETag`.
- **`route-areas` exists so a client never downloads the world to route.** It only chooses areas: the client loads those and searches them itself, so its
  rules (unsure links and locked doors unused, a door costs 3 more, avoided rooms not crossed, the start's own area, sector and kind and the
  destination's areas exempt, a room a shortcut lands in not judged by the avoid rules, a shortcut priced at 8) must stay those of `services/shattered-maps-core/src/route/findRoute.ts`, and change together with it. A client facing a
  site without the route, or holding rooms of the player's own when the answer is `found: false`, searches by itself within its own limits. A
  `toContinent` question is the search's `goalWithin` form: it ends at the first room of the continent reached, so the continent is never crossed. A
  site older than the parameter answers 400, which such a client treats like a site without the route.
- **`approaches` is a suggestion, and only for the options in force.** The client (`api.getApproaches`, asked for the destination's area when a search found no way) sends the same `sectors`, `kinds`, `avoid` and `locked` as the route question and lists what comes back nearest first, minus the player's own area. A site without it (404), an unreadable answer or an abort means no list and no error line. `total` says how many areas qualify, so the panel can say how many are not shown. Nothing about it enters a route. The same goes for `gateRules` on `GET /api/agent/areas` rows (`{ attempts, successes, castSectors, lastSeenMonth? }`, only for areas the owner's log job counted): the client keeps a row only when the counts are whole numbers with `0 <= successes <= attempts`, `attempts >= 1`, so a damaged row means "no claim", and it words them as sightings (`route/gateHints.ts`), never as a rule.
- A missing layer is an empty index, not an error. A **damaged** slice or manifest is `500 { "error" }`, never a partial map; a folder whose
  manifest does not say `"status": "audited"` is refused, so the candidate layer cannot be served through the public routes by pointing
  `WORLD_MAP_DIR` at it. An area missing from the manifest is 404 even if a file of that name exists.
- Each answer reads the manifest file (tens of KB) and re-parses it only when its validator (length and time) changed. `/area` reads its slice per
  request; the room index behind `/neighbours` and `/search` reads every slice once per published version and is cached.

## From a Directions area to the map

The Directions page and the phone app's saved area card use `area-links` to offer the map only for areas that are on it:

```mermaid
flowchart TD
  A["area row"] --> B{"area on the published map"}
  B -->|"yes"| C["map icon opens the world map page at that area"]
  B -->|"no"| D["the older Mapper link, when the area has legacy map data"]
  A2["phone saved area card"] --> E["Map button when the area is listed"]
```

## The two layers

| Layer | What it holds | Where the files are | Public? |
|-------|---------------|---------------------|---------|
| Audited | rooms and links the owner confirmed in the Mapper (Phase 23), published as slices by `publish-audited.mjs` | `wwwroot/data/world-map/` in the DSL repo (or the folder named by `WORLD_MAP_DIR`) | yes, in production |
| Candidates | the community map (Azah) imported as dated, credited, low-confidence candidates, plus what Copilot walked | **not under `wwwroot`**: Copilot's private data folder `GameLogs/ShatteredArchive/Docker/copilot-server/world-map/candidates/` (git-ignored) | **never**: local shape only |

The candidate files are deliberately kept out of `wwwroot` (amendment A26): everything under `wwwroot` ships with the production build. The
local compose file mounts the private folder **read-only** at `/app/copilot-candidates` and sets `COPILOT_CANDIDATES_DIR` to it
(amendment A35); `docker-compose-prod.yml` has neither. So there are three independent reasons a production site cannot serve them: the controller
type is not in the assembly, the variable is unset, and the files are not mounted.

### The proposed audited map, on the local site

The local compose file also mounts a second private folder, `.../copilot-server/world-map/audited/`, read-only at `/app/world-map-audited` and sets
`WORLD_MAP_DIR` to it, so the local site serves the **proposed** audited map of the DSL: Azah's map with what the owner's own play showed written
on it. It is built in three steps, none of which touches the repo or `wwwroot`:

```text
pnpm --filter @shatteredarchive/copilot-server run replay:trace --world dsl --logs <log folder> --azah <candidates folder> --out <trace report>
node services/shattered-maps-core/scripts/build-audited.mjs --world dsl --azah <candidates folder> --trace <trace report> --out <audited-map.json>
node services/shattered-maps-core/scripts/publish-audited.mjs --in <audited-map.json> --out <the audited folder> --date YYYY-MM-DD
```

A link the walk agreed with is a walked exit (`candidate` 0.6), or `confirmed` (0.95) when the way back agreed too; a link the walk contradicted is
a `conflict`; the rest keeps the imported candidate confidence. Nothing is added or removed (the method and the numbers are in
[verification.md](verification.md)). `build-audited.mjs` refuses an output under a `wwwroot` folder, and `docker-compose-prod.yml` may not name
`WORLD_MAP_DIR` or the folder (`verify-prod-output.mjs` fails if it does). **Publishing the map for production** (running `publish-audited.mjs`
into the DSL repo's `Server/Server.Web.Public/wwwroot/data/world-map`, committing and deploying) is the owner's step.

**A second way to publish (2026-12-26): the map editor.** On a dev host that switched it on (the owner's machine has it on by default), a builder presses Publish for The DSL and the editor's server writes the same files into the folder the local site serves and into the repository's `wwwroot/data/world-map` (the two are one publish: either both get the new set or the page says which did not, and it refuses to overwrite a set it has not seen). The files come from `apps/shattered-maps-server/src/publisher.ts`, and a test runs this script and the server's publisher on one map and compares every byte, so `versionId` and the slices are identical for the same map and date. It is not the audited route above: the editor's saved copy becomes the published map, and the owner's private audited file does not learn the edit. Committing the folder and deploying stay the owner's, and production never has the switch (see [map-editor-server.md](map-editor-server.md#post-apiworldsworldpublish)).

#### How production gets the map (2026-11-18)

Production reads the map from one place only: `wwwroot/data/world-map` of its own build output. The production compose file mounts nothing for it and sets no
`WORLD_MAP_DIR`, and the production image is a copy of the prebuilt `net8.0` folder (`Dockerfile-Prod`), so **the published slices must be in the repo's
`wwwroot/data/world-map` when the output is built**. A production deploy made before that folder existed showed no map (the index answers `available: false`).
The same command that fills the local folder fills this one; running it with the same input and `--date` gives the same `versionId`:

```text
node services/shattered-maps-core/scripts/publish-audited.mjs --in <audited-map.json> --out C:/Projects/DSL/Server/Server.Web.Public/wwwroot/data/world-map --date YYYY-MM-DD
```

A republish rewrites the slice files and `manifest.json` (the old files named by the previous manifest are removed). `Server/scripts/verify-prod-output.mjs` now **fails** when the
production-shaped output has no audited `manifest.json` or lacks an area file it names (`scanPublishedMap`), so a deploy without the map is caught before it ships; the check
also still fails on anything of the candidate layer or the Simulacrum's map. The local site is not affected: `WORLD_MAP_DIR` points it at the private folder, which wins over `wwwroot`.

#### Changing the published map without a new audit

Doors and an area the map lacks are added to a copy of the published slices, then published again into the **local** audited folder:

```text
node services/shattered-maps-core/scripts/apply-doors.mjs --published <audited folder> --db <community map .dbm> --out <map.json>
node services/shattered-maps-core/scripts/add-area.mjs --in <map.json> --walked <walked layer> --title "<a room of the area>" \
  --area-id <slug> --area-name "<name>" --is "<renamed room>=<published room id>" --out <map.json>
node services/shattered-maps-core/scripts/publish-audited.mjs --in <map.json> --out <audited folder> --date YYYY-MM-DD
```

Keep a copy of the folder first; switching back is copying it over. `add-area` prints every room it adds and how many walked records each came
from: read that list before publishing. It merges records that nothing can tell apart (`src/publish/addArea.ts` has the rule), so two truly
identical rooms show as one. It adds an exit on a published room only where a walk went **in** through it.

Three more arguments bound and shape what it adds:

- `--published <audited folder>` instead of `--in`: reads the folder's manifest and slices as the whole map (the same reader `apply-doors.mjs` uses), so no whole-map file is needed. Give exactly one of `--in` and `--published`.
- `--stop-at "<walked title>"` (repeatable): a title the search never adds and never crosses. A walked layer links an area back to every neighbour it was walked from, so a start title floods through all connected rooms the map lacks; a stop title keeps another unmapped place out. An exit toward it stays an exit with no known target. The output prints each stop title and how many walked records were not added.
- `--sector-subzone "<sector>=<name>=<kind>"` (repeatable): the added rooms of that sector go to a subzone of their own (id `<area-id>-<name as a slug>`) of kind `maze`, `teleport`, `loop` or `consistent`; the rest stay in `Main`. This is how a maze such as an air volume is marked in the same run (`mark-kinds.mjs` only sets kinds on subzones that already exist). The first rule that names a sector wins, and the output prints each subzone with its room count.

Records with the same title, exits and text are one room before any other merging, so look-alike records that lead to different places print as a `walks disagree` line (the most walked way was kept) rather than as two rooms.

Two more arguments are for a layer that cannot be trusted to merge or to join by a walk (the region tracer's layer, `audit:region-trace` in `apps/copilot-server`):

- `--exact`: every walked record is a room of its own and none is merged, even one with the same title, exits and text as another. The layer already holds one record per room (by place, for the path trace), so two look-alike rooms stay two.
- `--same-room "<walked room id>=<published room id>"` (repeatable): one walked room is a published one, where look-alike rooms share a title (`--is` names every walked room with a title). `--renew <published room id>` (repeatable): that published room was rebuilt in the game and takes the title, description and sector of the walked room named as it (its exits and links stay, a walk in adds a missing exit, and the report prints `renewed`).
- `--separate "<walked title>"` (repeatable): the game now prints this title for a place the map holds under an **older title** (same opening text, same exits), and the older name must keep working. The walked room is added as a room of its own instead of being taken for the published one (without this a room with the same long text is a renamed room and nothing is added; `--renew` is the way to retitle the old room instead). An exit of the new room that no walk followed takes the target, and the door, of the same exit of the published twin, as a `candidate` link that carries only the twin's own walked sources (never an imported credit), and the report prints each one (`exit no walk followed, taken from the published twin`). The twin is the one published room with the same first 120 characters of text and the same exits, or none. A pin (`--is`, `--same-room`) wins over `--separate`. The published rooms' own exits are not touched (a slot holds one link), so a printed `left alone` line names the exits that keep leading to the old rooms.
- A walked room is also taken for a published room when its title is one of that room's **older titles** (`altTitles`), under the same rules as a title (the text or the exits must agree).
- `--beside <published or new room id>`: the area has no walk that joins it to the map. It is placed on the continent of that room, next to it, and it is named in the output. It wins over a home found by walking. An id that is not on the map is refused.

A place the game **renamed** and the map holds as one room is retitled with a reviewed list (`[{ "id": "<room id>", "title": "<the title now>", "description": "<the text now, optional>" }]`), not by the logs (a title repeats across the world, so only a person can say two titles are one place):
`node services/shattered-maps-core/scripts/retitle-rooms.mjs (--in <map.json> | --published <audited folder>) --renames <reviewed list> --out <map.json>`
The room takes the new title and keeps the one it had as an older title (`altTitles`, `schema.md`), so both names place the player on the one room and its exits. Nothing is written when an entry is wrong (an unknown or merged-away room, a title the room already has, the same room twice). The output feeds `add-typed-links.mjs` or `publish-audited.mjs`; the readers (site, game client, mobile) must know the field before the data is published.

An exit that is a typed command (`enter tempest`) is never in a walked layer, which records compass moves only. Those are added after the areas, from a list a person reviewed (rooms by id, the command in full, the counts that back it), with
`node services/shattered-maps-core/scripts/add-typed-links.mjs --in <map.json> --links <reviewed list> --prefix <id prefix> --out <map.json>`
(`src/publish/addTypedLinks.ts`). An entry needs at least 3 sightings on 2 days, a room that is on the map and was not merged away, and a command a player types; nothing is written when any entry is wrong. Each link is a `candidate` with the confidence of one walk, marked `offPage` when the rooms are in different areas.

### Parts of an area with names of their own

A part of an area that a player thinks of as a place (a factory inside a hill) is a **subzone** with its own name; `Main` holds the rest. The publisher
lists these in the manifest, so a client can offer them without loading the area. They are made from a list a person reviewed:

`node services/shattered-maps-core/scripts/split-subzones.mjs (--in <map.json> | --published <audited folder>) --splits <list> --out <map.json>`
(`src/publish/splitSubzones.ts`), then `publish-audited.mjs` as usual. The list is a JSON array of
`{ "areaId", "id", "name", "roomIds": [...] }`. `--list <area id>` in place of `--splits` and `--out` prints each room of one area (subzone, id,
title) and writes nothing.

- Only the subzone that holds a room changes. Ids, positions, exits and links stay, so the area is drawn as before. A `Main` whose rooms all move
  is dropped from the area.
- Nothing is written when any entry is wrong: an unknown area, a room that is not in it or was merged away, a room listed twice or already in another
  named subzone, rooms of different kinds in one entry (the route avoids mazes by kind, so mixing would change what it avoids), an id another subzone
  uses, or a name that is empty, `Main` or already used in that area.
- Applying the same list again changes nothing. **A rebuild of the audited map from its sources drops the split**, so keep the list with the other
  private layout files (`world-map/layout/subzones.json`) and apply it again before publishing a rebuilt map.

```mermaid
flowchart TD
  P["Candidate room lists"] --> O["Owner confirms rooms and names"]
  O --> S["layout/subzones.json"]
  S --> T["split-subzones applies it to a copy of the map"]
  T --> B["publish-audited writes the slices, and a manifest that names the subzones"]
  B --> C["Site serves the manifest as the index, so clients can list the parts"]
```

### From the logs to the published map, for a region of look-alike rooms (the Tempest region)

```mermaid
flowchart TD
  A["Owner's game-server logs (a pass needs the owner's go)"] --> P["audit:region-trace --method path: reads each typed move, a followed move (You follow X) and the altars, as pictures of places"]
  A --> T["audit:typed-exits: enter commands and the room reached, counts only"]
  P --> C["Walked layer: one record per place, with its looks"]
  C --> D["add-area, run once per area: --exact, --same-room, --renew, --beside, --stop-at, --sector-subzone"]
  D --> E["Areas: the approach, and the maze as an area whose subzone is kind maze"]
  E --> F["Proposed 2D map from the real result, the owner reads the room lists and names the areas"]
  A --> R["replay-locator --titles: the arrivals off the map per title, and the stretch each one ends (MAPID-22)"]
  R --> N["Every title on a connecting path is on the map or named as a gap, before the proposal is written"]
  N --> F
  N --> RT["A place the game renamed: retitle-rooms keeps one room, the old titles in altTitles"]
  RT --> G
  T --> U["Typed links file: each with its count and first day, reviewed by the owner"]
  F --> G["add-typed-links, then publish-audited into the local audited folder (twice, same versionId)"]
  U --> G
  G --> V["Checks: API search, area and route-areas, locator replay, the map page, the route window"]
  V --> H["Owner publishes: the C# API first, then the slices, then the deploy"]
  H --> Q["Owner confirms in a play session"]
```

The title check (`replay-locator.mjs --titles "<words>"`) is how a missing place is found: a title with every arrival off the map, and a run of arrivals off the map that
always ends at the same published room, means the map lacks the rooms between (the Eclipse Tower base was found this way: the game had renamed two rooms the map knew by
their old titles). A rename is published as the same room under its new title with the old title kept in `altTitles` (`retitle-rooms.mjs`); the site's `/search` then
answers either title, and the older one in `matchedTitle`, so the clients place the player on both. The site is deployed before the data is published.

## The publisher: audited file to slices

The Mapper downloads one audited map file. `services/shattered-maps-core/scripts/publish-audited.mjs` (`pnpm --filter @shatteredarchive/shattered-maps-core publish:audited -- --in <file> [--out <folder>] [--date YYYY-MM-DD] [--dry-run]`) turns it into what the site serves, using
`publishAudited` in `src/publish/audited.ts` (pure; the script gzips, hashes and writes):

```mermaid
sequenceDiagram
  actor Owner
  participant Map as Mapper (audited file)
  participant Pub as publish-audited.mjs
  participant Dir as wwwroot/data/world-map
  participant Site as C# site
  participant Cl as Map surface
  Owner->>Map: accept candidates, download audited-map-DATE.json
  Owner->>Pub: --in audited-map-DATE.json
  Pub->>Pub: strict reader on the input, slice per area, off-page links, strip history and player records, strict reader on every slice
  Pub->>Dir: area files and manifest.json with versionId, credits, counts
  Owner->>Site: commit the folder, deploy (deploy-local.ps1 locally)
  Cl->>Site: GET /api/health (startedAt)
  Cl->>Site: GET /api/world-map/index (ETag)
  Site-->>Cl: 200 or 304 by versionId
  Cl->>Site: GET /api/world-map/area/id?limit=100
  Site-->>Cl: page, nextOffset, credits
```

- **One file per area, valid on its own**: each slice holds its continent, its area, its subzones and rooms, and the links that start in them. A
  link whose target is in another area (or in none) is marked `offPage`; the strict reader checks every slice before anything is written, so a bad
  one stops the publish and nothing reaches the site (for example a merged room whose surviving room is in another area).
- **Typed links in a slice.** A slice carries `typedLinks` (see [the schema](schema.md)) for the typed links that start in its area, with `offPage`
  recomputed the same way; the field is left out when the area has none. They are not in the manifest's `areaLinks`, which is made of compass links
  only. The site's area answer (`WorldMapApi.cs`) builds its reply from named keys and does not yet forward `typedLinks`, so a published slice with them
  is invisible to clients until that change is deployed (publish order: the site first, then the slices).
- **Left out on purpose**: room history (the merge before-images) and every `player` record in a room's baseline and `was` list. The report says how many.
- **File names are slugs.** An area id with a dot, colon or underscore is valid in the map but cannot be a file name, so the publish refuses it and
  names the area.
- **`manifest.json`**: `status: "audited"`, `publishedAt`, `versionId` (sha256-16 of the manifest and every slice), the distinct `credits` of the
  published records (the Azah credit travels here), counts, continents, areas (with `file`, `bytes`, `placement`). The same input and day give the
  same `versionId`. An area with named parts also carries `subzones: [{ id, name, rooms }]` (every subzone not named `Main` that has a live room);
  the field is left out otherwise. The site passes the manifest through as the index, so it needs no change to serve it.
- **Safety**: the script refuses an `--out` with a `candidates` segment and a folder whose manifest is not an audited one; it removes only the files
  the previous manifest listed.

## The build gate

`Server.Web.Public.csproj` has an MSBuild property `CopilotLocal`, **false unless given `-p:CopilotLocal=true`**. When it is not `true`:

- `Compile Remove="Controllers\Copilot\**"` drops the local-only controllers from the assembly;
- `Content`/`None` `Remove` and a `CopyItems Remove` for `wwwroot\data\world-map\candidates\**` keep any candidate file that someone drops under
  `wwwroot` out of the output (a guard: the layer is not meant to be there at all).

Only `Server/deploy-local.ps1` passes the property, and `Server.Web.Public/Dockerfile` only copies `bin/Release/net8.0`, so a production image built
from a plain `dotnet build -c Release` is the production shape. The `CopyWwwroot` target writes to `$(OutDir)wwwroot`, which equals
`bin\Release\net8.0\wwwroot` by default and lets the verify script build into a scratch folder.

```mermaid
flowchart TD
  SRC["C# source: Controllers/Copilot and the candidate data folder"] --> P{"CopilotLocal?"}
  P -->|"true, deploy-local.ps1 only"| LOC["Local shape: the candidate controller is compiled in and the data folder is mounted by the local compose file"]
  P -->|"false, the default"| PRD["Production shape: Compile Remove, no candidate controller, no mount, no variable"]
  PRD --> V["verify-prod-output.mjs scans the Server dlls and the output folder"]
  V -->|"Copilot, CandidatesController or COPILOT_CANDIDATES_DIR found, or a candidates path in the output"| X["Fail"]
  V -->|"clean"| SHIP["Production image copies bin/Release"]
  LOC --> DEV["Dockerfile for the local docker stack"]
  RND["maps-core build (Phase 27)"] --> PUB["publish-map-renderer script"]
  PUB --> BUN["worldmap2.js and a hash file in the DSL repo"]
  BUN --> TST["RendererBundleTests compares the hash"]
```

The renderer half (the bottom three lines) belongs to Phase 27 and is described in `surfaces.md` then.

The same property is one of the three local-only gates of the Copilot program:

```mermaid
flowchart LR
  ENV["COPILOT_LOCAL in the process environment or a build ARG"] --> G1["Gate 1: vite define removes the client code"]
  EXP["Experimental compose and edge-copilot.conf only"] --> G2["Gate 2: service, nginx template and alias exist only in dev"]
  CS["CopilotLocal MSBuild property, passed only by deploy-local.ps1"] --> G3["Gate 3: C# types and candidate data"]
  G1 --> CHK["check-local-only, check-workspace-manifests, verify-prod-output"]
  G2 --> CHK
  G3 --> CHK
  CHK -->|"a marker or identifier is found in a production artifact"| FAIL["Phase fails"]
  CHK -->|"none found"| OK["Phase may close"]
  FILES[".env files in the build context"] -.->|"never read for the flag"| ENV
```

## Code map (ShatteredArchive, publisher)

| File | Role |
|------|------|
| `services/shattered-maps-core/src/publish/audited.ts` (+ `.test.ts`) | `publishAudited`: slices, `offPage`, credits, what is left out, the refusals |
| `services/shattered-maps-core/scripts/publish-audited.mjs` | the CLI: gzip, `versionId`, safe write, stale-file removal |
| `services/shattered-maps-core/src/publish/splitSubzones.ts` (+ `.test.ts`), `scripts/split-subzones.mjs` | named parts of an area, from a reviewed list |

## Code map (DSL repo)

| File | Role |
|------|------|
| `Server.Web.Public/Controllers/HealthController.cs` | `GET /api/health` |
| `Server.Dsl/AgentApi/HealthInfo.cs` | the payload: process start, version (unit-tested in `Server.Dsl.Tests/HealthInfoTests.cs`) |
| `Server.Web.Public/Controllers/Copilot/CandidatesController.cs` | the two candidate routes; reads `COPILOT_CANDIDATES_DIR`; **excluded from the production build** |
| `Server.Web.Public/Controllers/WorldMapController.cs` | the audited routes (the shared ones in `WorldMapControllerBase.cs`); headers, 304, `VaryByQuery`; the folder is `WORLD_MAP_DIR` or `wwwroot/data/world-map` |
| `Server.Dsl/AgentApi/WorldMapApi.cs` | the logic: index, paged area, neighbours, search, route areas, the failure rules (unit-tested in `WorldMapApiTests.cs` and `WorldMapRouteAreasTests.cs`) |
| `Server.Dsl/AgentApi/MapLayerFiles.cs` | the reader every map route uses: slug rule, folder boundary, 8 MiB cap, `ETag` (unit-tested in `MapLayerFilesTests.cs`). It carries no Copilot marker, so it ships in production and Phase 26 reuses it for the audited layer |
| `Server/scripts/verify-prod-output.mjs` (+ `.test.mjs`) | builds both shapes into scratch folders and fails on a leak |
| `Server/deploy-local.ps1`, `Server/docker-compose.yml` | the only places that turn the local shape on |

## Build and check each shape

```powershell
# Local shape, deployed to the local docker stack (the site on http://localhost:5000):
.\Server\deploy-local.ps1

# Production shape, plain build:
dotnet build C:\Projects\DSL\Server\Server.Web.Public -c Release

# Prove the production shape is clean and the local shape has the controller (builds both into scratch folders, about two minutes):
node C:\Projects\DSL\Server\scripts\verify-prod-output.mjs
node --test C:\Projects\DSL\Server\scripts\verify-prod-output.test.mjs     # the script's own tests
dotnet test C:\Projects\DSL\Server\Server.Dsl.Tests
```

`verify-prod-output.mjs` looks only at this repo's assemblies (`Server.*.dll`): they must not contain `Copilot`, `CandidatesController` or
`COPILOT_CANDIDATES_DIR` (UTF-8 and UTF-16 are both searched), no path in the output may have a `candidates` segment, and
`docker-compose-prod.yml` must not mention the folder or the mount. The local shape must contain the controller, and both shapes must contain
`HealthController`, so the scan cannot pass on the wrong build.

## Gotchas

- Publishing is a file step: after `publish-audited.mjs` writes into the DSL repo's `wwwroot/data/world-map`, the site shows it at the next deploy
  (`Server/deploy-local.ps1` locally). Do not leave test slices there; use `--out` with a temp folder for trials.
- Do not put candidate files under `wwwroot` to "make it work": the `Exclude` is a guard, not the design, and any other publishing path that copies
  `wwwroot` (a publish profile, a Docker `COPY`) would not honour it.
- `HealthController` is the only new route in the production shape. Its short cache is on purpose; do not raise it, or a redeploy takes longer to show.
- A new local-only C# type goes under `Controllers/Copilot/` (or another folder the csproj removes), and a new local-only string must be added to
  `FORBIDDEN_IN_PROD` in `verify-prod-output.mjs` if it is not already covered by the word `Copilot`.

## The Simulacrum's routes (local shape only)

`GET /api/world-map/sandbox/index|area/{id}|room/{id}|neighbours/{id}|search|route-areas` answer exactly like the DSL's routes, from the folder named by
`SANDBOX_WORLD_MAP_DIR` (mounted by the local compose file only). They are served by `SandboxWorldMapController` in `Controllers/Copilot`, so a
production build has no such route: they answer 404 there, even when the variable is set (`playwright/prod-no-sandbox.mjs`, run through the
scratch-site harness, checks this on a real production build). The DSL's `/api/world-map/area/walked`, `/search` and the rest never see a
Simulacrum room. Details: [worlds.md](worlds.md).

## Route planning for either world (production shape too)

`GET /api/world-route/{world}/route-areas` (`WorldRouteController`, not under `Controllers/Copilot`, so **a production build has it**) takes the same query as
`/api/world-map/route-areas` (`from`, one of `to`, `toArea` and `toContinent`, `sectors`, `kinds`, `avoid`, `locked`, `via`, `blocked`) and answers for the world in the path: `dsl` or
`sandbox` (the Simulacrum). The rules are `WorldMapApi.RouteAreas`, one code path; `WorldRouteService` only picks which map it reads from a table of
worlds, so no branch in the route logic names a world. The header `X-Map-World` repeats the world. `GET /api/world-route/{world}/approaches` (`toArea`, `sectors`, `kinds`, `avoid`, `locked`) is the same shape for the approaches answer; an unavailable map answers `available: false` with an empty list.

| Request | Answer |
|---------|--------|
| a world that is not in the table (`merc`, empty, `dsl/../sandbox`) | 404 `{ "error": "No such world." }`, no map read |
| `sandbox` where the server has no Simulacrum map (the production compose sets no `SANDBOX_WORLD_MAP_DIR`) | 200 `{ "world": "sandbox", "available": false, "found": false, "cost": 0, "areas": [] }`: never an error, never the DSL's map |
| a room that is not on THAT world's map | 404 `No such room in the world map.`, even when the other world has the id |
| a malformed query | 400, the same text for every world |

The Simulacrum's data stays where it was: `SimulacrumMapSource` reads `SANDBOX_WORLD_MAP_DIR` once and both this route and the local-only
`SandboxWorldMapController` use that one map. `verify-prod-output.mjs` no longer forbids the variable's NAME in a production dll (the route reads it) but
requires `WorldRouteController` in the web dll and `SimulacrumMapSource`, `WorldRouteService` and the variable in `Server.Dsl.dll` in both shapes; the map
controller, the `world-map/sandbox` route text and a production compose file that names the variable or folder are still failures.
