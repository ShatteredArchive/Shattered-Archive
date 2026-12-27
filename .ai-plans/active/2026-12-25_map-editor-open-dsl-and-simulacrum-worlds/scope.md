# Scope: Map editor: open the DSL and Simulacrum worlds from the page

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 (uncommitted work of other items is in the tree) · Date: 2026-12-25
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT: the file still says "owner to confirm"). The map content is Public or Internal; the Personal class comes from the account ids and usernames the server already keeps in `roles.json`, `flags.json`, `audit.jsonl` and the saved copy's `savedBy`, which this work moves into one folder per world but does not widen.

## What the work is

The shared map editor starts with an empty working copy and the only way to fill it is a host command, so the page shows an empty map with nothing to open. The owner wants the DSL map and the Simulacrum map editable from the page: one working copy per world, a world picker, and a "Load from source" action. The DSL loads from the published slice folder the C# site serves, the Simulacrum from the MUD Builder's open read routes through the existing core converter. Decisions are recorded in `item.md`.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/shattered-maps-server` (store and routes) | One `MapStore`, one `FlagStore`, one `working-copy.json` / `flags.json` in `DATA_DIR`, routes `GET/PUT /api/map` and `/api/flags*` with no world segment: all become per world | change | `src/map-store.ts:30` (`WORKING_COPY_FILE`), `src/flag-store.ts:16` (`FLAGS_FILE`), `src/map-routes.ts:33,46`, `src/flag-routes.ts:76,91,117`; 11 non-test files use the stores or the data folder |
| `apps/shattered-maps-server` (sources, new) | A DSL reader for the published folder (manifest plus gzipped slices, merged by the core `publishedMap`) and a Simulacrum reader (Builder `GET /api/areas` then `GET /api/areas/:file`, then `mapFromMerc`); a "load from source" and a "replace" action; a world list answer saying which worlds exist and which are empty | new | `services/shattered-maps-core/src/publish/readPublished.ts:19` (`publishedMap(manifest, readSlice)`, pure, no file access); `services/shattered-maps-core/scripts/published-folder.mjs` (the existing reader of the folder: gunzip + `publishedMap`, a script, not in the package); `services/shattered-maps-core/src/import/merc.ts:60,181` (`MercAreaInput {file, area}`, `mapFromMerc(files, options)`) |
| `apps/shattered-maps-server` (permissions) | A new capability or two (load, replace) and the per-world scope the table was kept ready for | change | `src/permissions.ts:7-13` (`world?: string` "where per-world rules will go later") |
| `apps/shattered-maps-server` (host commands) | `import-map` and `grant-role` take a world, or `import-map` stays as the host path into a named world | change | `src/cli/import-map.ts:26` (`runImportMap`) |
| `apps/shattered-maps-client` (editor page) | A world picker and the empty-world state (today: "The audited file is empty"), a "Load from source" button, world in every call and in the browser draft key; the standalone `maps.` page unchanged | change | `src/neutral/NeutralApp.tsx:104` (empty-state heading), `src/neutral/service/serviceClient.ts` (`load`, `save`, flag calls; `DRAFT_KEY` in `draft.ts`); 4 non-test files call the service client, 10 test files use `scriptedClient`/`serviceFakes` |
| MUD Builder server (read only) | The source of the Simulacrum: `GET /api/areas` (list) and `GET /api/areas/:file` (`{file, area, baseHash}`); reads need no token, writes do | none (consumed) | `apps/mud-builder-client/src/api/client.ts:496,529-530`; `docs/mud-builder/commands.md:63-64`; `docs/mud-builder/README.md:432-435` (only mutating requests need a bearer token) |
| `services/shattered-maps-core` | `publishedMap`, `mapFromMerc` and the world ids are used as they are; a gunzip reader that today lives in a script would be needed inside the server | none or new helper | `scripts/published-folder.mjs:1-25` |
| Deploy: both compose files, `deploy/shattered-maps-server.Dockerfile` | The maps server needs the DSL published folder mounted read-only and a Builder URL; the dev stack and production differ; the data volume layout changes | config | `deploy/docker-compose.shattered-archive-experimental.yml:835-868` (server service, one named volume, network alias `shattered-maps-server.shatteredarchive.dev`), `deploy/docker-compose.yml:501`; Builder service `deploy/docker-compose.shattered-archive-experimental.yml:303` and `deploy/docker-compose.yml:631` (port 61000) |
| DSL repository | The folder to mount: dev serves `/app/world-map-audited` as `WORLD_MAP_DIR`; production serves `wwwroot/data/world-map` of its own build. No code change in the DSL repository is implied | none (read) | `C:\Projects\DSL\Server\docker-compose.yml:32,35,147`; `C:\Projects\DSL\Server\Server.Web.Public\wwwroot\data\world-map` (392 entries, 4.5 MB: `manifest.json` and `*.json.gz` slices) |
| Docs | The developer doc of the server, the user guide's shared-editor section, the app doc, the worlds doc | change | `docs/shattered-maps/map-editor-server.md` (278 lines), `user-guide.md:82` ("The shared map editor"), `app.md`, `worlds.md` |
| Tests | Server: 17 test files; the stored shape is pinned by a golden fixture the client also reads | change | `apps/shattered-maps-server/src/fixtures/working-copy.golden.json`; 7 server test files name the stores or the two route groups |

## Stakeholders

- The owner: decides what the "Load from source" and "Replace" actions may do, and runs the host steps (mounts, service key) as for the earlier item.
- Builders and trusted editors: the people who use the picker, load a world and edit it.
- Anonymous viewers: the shared map is readable without signing in, so a world's loaded copy becomes readable on the public editor host; see the risk on the DSL data below.
- The DSL site and its owner-run publishing: the folder it serves is the source; the maps server only reads it.
- The MUD Builder: gets one more read client (the maps server); its write side is not touched.
- Ops/deploy: new mounts and a Builder URL in both compose files, and any edge or network rule between the maps server and the Builder.
- The earlier map-editor item, still awaiting the owner's testing (steps 5.8, 7.6, 8.5a, 10.4a): its single-world contract is what this changes.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The DSL published map (slices) | Public in production (the C# site already serves it); the local audited folder is Internal (an unpublished proposal) | Read from the folder, Store as the `dsl` working copy, Send to anonymous readers | Stored a second time (in the maps server's volume) and served by a second host |
| The Simulacrum map (Builder areas converted) | Internal (the Simulacrum is live in production, the Arkane mirror inside it is private DSL data) | Read from the Builder, Store as the `sandbox` working copy, Send to readers | New copy; whether the Arkane areas are in the Builder's list is an unknown |
| Working copy, flags, audit, roles (account ids, usernames) | Personal | Store, Log (audit file only; nothing on stdout) | Same data, one set per world instead of one in total; roles stay service-wide |
| Builder URL, folder paths | Internal | Config | New environment variables and mounts |
| Service key | Restricted | unchanged | no change |

## Inputs for sizing

Not sized: that is for a human. Countable facts:

- Packages and repos touched: 2 apps (`shattered-maps-server`, `shattered-maps-client`), 2 compose files, 1 Dockerfile, docs; 0 code changes in `shattered-maps-core`, the Builder or the DSL repository are implied by the decisions (the DSL folder and the Builder are read).
- Single-world surfaces found: 5 routes (`GET/PUT /api/map`, `GET/POST /api/flags`, `POST /api/flags/:id/resolve`), 4 files in the data folder (`working-copy.json`, `working-copy.prev.json`, `flags.json`, `audit.jsonl`; `roles.json` stays service-wide), 1 browser draft key, 2 host commands (`import-map`, `grant-role`). Commands used: `grep -n "app\.\(get\|put\|post\)"` over `map-routes.ts` and `flag-routes.ts`, and the exported constants of `map-store.ts` and `flag-store.ts`.
- New surfaces implied: a world list answer, a load-from-source action, a replace action, a world picker and an empty-world state in the page.
- Files using the stores or the data folder: 11 non-test server files; 4 non-test client files call the service client; 7 server and 10 client test files name the contract.
- Existing saved data to migrate: none known on the dev stack (its working copy was never loaded, per the owner); production has nothing deployed yet.
- Builder read routes needed: 2 (`GET /api/areas`, `GET /api/areas/:file`, one request per area file). The count of area files comes from the Builder's `area.lst`; not counted here.
- Published DSL folder: 392 entries, 4.5 MB (counted with `ls | wc -l` and `du -sh`).
- Cross-repo coordination: none in code; the DSL folder path in dev and in production is a deploy fact.
- Unknowns: 8 (below).

## Dependencies and order

- The earlier item's server and editor page are built and green; this work changes their contract (a world in the routes, the data folder, the golden fixture), so it is cleanest before the owner's real-host steps for that item run, or it needs a migration of whatever those steps created.
- The Simulacrum source needs the Builder reachable from the maps server (same Docker network on the dev stack; the alias and port to confirm).
- The DSL source needs the published folder mounted read-only into the maps server (a host path on the dev machine; the production path is the owner's deploy fact).
- Owner steps already open (service key, role rows, first map) stay the owner's.

## Risks and unknowns

1. **Public read of unpublished DSL data.** The shared map is anonymous-readable. In production the folder is the already-public published map; in dev it would be the owner's local audited proposal. If the editor host (reachable beyond the dev machine through the front proxy) is given the audited proposal folder, an unpublished DSL layer becomes publicly readable. The scope assumes production mounts only the published folder and dev mounts what the dev site serves; this is for the owner to confirm.
2. **The full map is not what the site serves.** The C# routes serve paged display answers; the slice files hold the stored shape. A slice-based copy is a whole `MapFile`, but whether every field the editor edits (history, confidence, layout `arranged`/seed) survives `publishedMap`/`mergeSlices` was not checked this session (the merge is in `verify/slices.ts`, not read).
3. **Builder model versus the converter input.** `GET /api/areas/:file` returns `{file, area, baseHash}` and `MercAreaInput` is `{file, area}` (same names); whether the two `AreaFile` types are the same shape was not compared. The converter's body and `merc-area` stay unopened (clean-session rule), so the check will be by running it, not by reading it.
4. **Arkane areas.** The Simulacrum holds a copy of the DSL's Arkane continent (`docs/shattered-maps/worlds.md`, "The Arkane mirror"), which is private DSL data. If the Builder's `area.lst` lists those files, loading the `sandbox` world copies them onto the editor host. The existing pipeline has `--withhold <names>` for this; whether the page needs the same is open.
5. **Replace and what it loses.** Open flags, the browser drafts of other people, the layout (`arranged` seed) and the review log are held in the working copy or beside it; what a replace keeps, drops or flags is undecided.
6. **Per-area requests.** One Builder request per area file on load; the count and the time to load were not measured. A failure half-way must leave the copy empty rather than partial.
7. **Production Builder reachability.** The Builder's reads are open in the code docs, but whether the deployed Builder or its edge requires a token for reads from another container was not tested.
8. **World ids and routes.** `dsl` and `sandbox` are taken from `copilot-core`; the route shape (`/api/worlds/:id/map` or a query) and how the old single-world routes are kept or removed are not decided. The anonymous `GET` of the old route may have outside callers (none found in this repo besides the editor client: `grep -rn "/api/map" apps/shattered-maps-client/src` lists only the service client and its test files); the phone app and the DSL repository were not searched.

## Out of scope

- Saving the edited map back to the Builder (layout files, area files) or to the C# site's folder; publishing stays the owner's step with the existing scripts.
- Per-world permissions (they stay service-wide, as decided; the scope hook is kept).
- Changing the C# routes, the DSL repository, the Builder, or `merc-area`/`import/merc.ts`.
- Live sync or scheduled refresh from a source.
- The standalone `maps.` page and the read-only display.
- A third world, or choosing a world by connection as the game client does.

## Decisions for the human

1. **What "Replace" does to flags.** Options: (a) keep open flags whose target still exists and drop the rest, listing what was dropped; (b) close every open flag as dismissed with a note "replaced from source"; (c) refuse Replace while any flag is open. Consequence: (a) needs target matching by id after a reload, (b) loses reviewers' work, (c) blocks Replace until a builder clears the queue.
2. **Arkane areas in the Simulacrum.** Options: (a) load everything the Builder lists; (b) skip files named in a configured withhold list (the existing pipeline's idea); (c) ask whether the Builder lists them at all before deciding. Consequence: (a) may put private DSL data on a public host.
3. **Dev source for the DSL.** Options: (a) mount the folder the local site serves (the audited proposal); (b) mount the repository's `wwwroot/data/world-map` in dev as well. Consequence: (a) matches what the local site shows but is unpublished; (b) is what production will have.

### Answers recorded (owner, 2026-12-25)

1. **Replace and open flags:** keep the open flags whose room or link id still exists after the reload; close the others as dismissed with a note and list them in the result.
2. **Arkane in the Simulacrum:** a withhold list in configuration: the named area files are left out of the sandbox load and the result says which were left out. The owner sets the default list; whether the Builder's `area.lst` holds Arkane files at all is checked while planning.
3. **Dev DSL folder:** mount what the local DSL site serves (its audited folder, `WORLD_MAP_DIR`), read-only. It is an unpublished proposal, so it is mounted only on the dev machine and never on a host reachable from outside; production mounts only the published folder.
