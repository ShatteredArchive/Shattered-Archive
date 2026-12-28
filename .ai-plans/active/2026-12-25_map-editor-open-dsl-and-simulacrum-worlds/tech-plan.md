# Tech plan: Map editor: open the DSL and Simulacrum worlds from the page

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-25
Standards: docs/standards/typescript.md ("Shattered-Maps" section; Types, Errors, Async and state, Security-sensitive code, Testing), docs/standards/scss.md, docs/standards/javascript.md (the deploy guard test and the browser scripts)  ·  Data classification: personal
Edge-case catalog: service-permission-gates.md, local-only-features.md, optional-services.md, api-response-caching.md, persisted-settings-and-defaults.md, retiring-features.md, world-map-identity.md, theming-dark-mode.md, react-component-tests.md, test-environments.md, game-data-privacy.md, shared-workspace-packages.md, source-imports.md (new)  ·  Classifiers added (user-approved 2026-12-25): GATE-04, SRCIMP-01 (new file `source-imports.md`, prefix SRCIMP, index row added), SETTINGS-11

## Goal

A signed-in or anonymous visitor of the map editor page sees the two worlds (the DSL and the Simulacrum), and can open either one. When a world's shared copy is empty, a builder or higher fills it with one button from its real source: the DSL's published slice folder, or the MUD Builder's area files read through its HTTP routes and the existing core converter. A manager or higher can replace a filled copy from the source after seeing what would be lost. Each world keeps its own copy, flags and browser draft; permissions stay service-wide.

## Out of scope

- Saving back to the Builder or to the DSL (layout files, the Stream A bridge, publishing).
- World-scoped permissions (the `world?` hook in `permissions.ts` stays accepted and ignored).
- Reading the DSL's private `audited-map.json`, the C# HTTP routes, or any DSL repo file other than the published slice folder (mounted, never copied).
- Opening `services/merc-area/**`, the body of `shattered-maps-core/src/import/merc.ts`, `export/merc.ts`, `merc-mud`, the MUD Builder plans or the dirty-files lists (clean-session rule; only the exported signature lines of `import/merc.ts` were allowed).
- Changing the core converter, the map schema, the phone app, or the DSL repo.
- Production deploy steps (they stay the owner's, written into `docs/shattered-maps/map-editor-server.md`).

## Workflows (before and after)

### W1 — Opening a world on the page        changed by: Phases 2, 7, 8
Before  (`apps/shattered-maps-client/src/neutral/service/ServiceGate.tsx:21-63`, `serviceClient.ts:267` `/api/map`)
```mermaid
flowchart TD
  A["Page loads"] --> B["ServiceGate probes GET /api/whoami"]
  B -->|"no server"| S["Standalone Mapper"]
  B -->|"server answers"| C["GET /api/map (the ONE shared copy)"]
  C -->|"revision 0, empty"| D["Editor shows the empty map and CreatePanel, nothing says how to open a map"]
  C -->|"revision above 0"| E["Editor with the shared map"]
```
After
```mermaid
flowchart TD
  A["Page loads"] --> B["ServiceGate probes GET /api/whoami"]
  B -->|"no server"| S["Standalone Mapper"]
  B -->|"server answers"| W["NEW GET /api/worlds lists dsl and sandbox with revision, empty flag, source status"]
  W --> P["NEW pick the last used world, else the first filled one, else none"]
  P -->|"a world is picked"| C["CHANGED GET /api/worlds/:world/map"]
  P -->|"every world is empty"| H["NEW WorldHome, an Open a map screen with a card per world"]
  C --> E["Editor for that world, NEW header switcher beside AccountBar"]
  C -->|"the picked world is empty"| H
  H -->|"Load from source (builder or higher)"| L["W2 load from source"]
  H -->|"Start with an empty map (builder or higher)"| E
  E -->|"switch world"| F["NEW flush this world's draft then load the other"]
  F --> C
```

### W2 — Load a world from its source        changed by: Phases 3, 4, 8
Before  (`apps/shattered-maps-server/src/cli/import-map.ts:26`, host command only)
```mermaid
flowchart TD
  A["Owner runs import-map on the host with a map.json"] --> B["readMap strict check"]
  B -->|"copy already filled and no --replace"| X["Refused"]
  B -->|"ok"| C["MapStore.commit as host-cli, audit action import"]
```
After
```mermaid
sequenceDiagram
  participant U as Builder in browser
  participant S as Maps server
  participant R as Source reader
  participant F as DSL folder or Builder
  U->>S: POST /api/worlds/dsl/load (same origin, X-Requested-With)
  S->>S: NEW check origin, session, tier builder, world id known, source configured
  S->>S: NEW under the world lock, revision must be 0, else 409 not-empty
  S->>R: NEW read(signal, deadline)
  R->>F: dsl reads manifest and slices, sandbox lists areas then fetches each file
  F-->>R: slices or areas
  R->>R: NEW publishedMap or (withhold then mapFromMerc), then strict readMap and size cap
  R-->>S: map or a named failure
  S->>S: NEW commit revision 1 as the account, audit action load with world and counts
  S-->>U: 200 with the new revision, or 409, 502, 503, 504 with a short reason
```

### W3 — Replace a filled copy from its source        changed by: Phases 5, 9
Before  (`import-map.ts:56` refuses a filled copy unless `--replace`, host command, flags and layout are not looked at)
```mermaid
flowchart TD
  A["Owner runs import-map --replace"] --> B["New map overwrites the shared copy"]
  B --> C["Open flags keep pointing at ids that may be gone, arranged layout stays"]
```
After
```mermaid
flowchart TD
  A["Manager opens Replace from source in the header"] --> B["NEW POST replace/preview reads the source and compares with the shared copy"]
  B --> C["NEW dialog lists modified and added entities, moved things that would be lost, flags kept and flags to close"]
  C -->|"Cancel"| X["Nothing changed"]
  C -->|"Replace"| D["NEW POST replace with baseRevision, the source is read AGAIN, the preview is not trusted"]
  D -->|"baseRevision is stale"| E["409, the dialog asks to review again"]
  D -->|"ok"| F["NEW commit, previous copy kept as working-copy.prev.json, log kept, arranged reset, flags whose target survives stay open, the rest closed as dismissed with the note replaced from source"]
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`, "Shattered-Maps" section): server modules are kebab-case files, no classes beyond the existing store pattern; Mapper helpers camelCase, components PascalCase with one SCSS module each under `src/styles/`. Types: no `any`, hand-written strict validators for every body and every source answer, ids checked against a closed list before they touch a path. Errors: a named reason string per failure (`not-empty`, `no-such-world`, `source-not-configured`, `source-unreadable`, `source-invalid`, `source-timeout`), never an `Error` message from a library or a host path in a response. Async and state: every `fetch` takes an `AbortSignal` (the client's `request()` already does, the source reader adds a deadline). Security-sensitive: body caps, gunzip output cap, strict file-name check, same-origin check on every POST. Testing: behaviour tests against the real Express app (`testing/app-fixture.ts`) and the real stores in a temp dir; the Builder and the DSL folder are faked at their edge (a local HTTP server and a temp folder), never mocked inside the unit.
- **SCSS** (`docs/standards/scss.md`): formatting, naming, themed colours from the Mapper's tokens, no hard-coded colours; every new control is themed in all its states (TH rows).
- **JavaScript** (`docs/standards/javascript.md`): the deploy guard test and the Playwright scripts in `C:/Projects/Shattered-AI/tools/browser-test`.
- Markdown, JSON, YAML, compose and nginx follow `CLAUDE.md` (digest pins are untouched: no image changes), the repo-wide rules and `docs/standards/data-classification.md` (invented fixtures only).

## Edit map

Lines are as of `522b0ef2`, each with its anchor. "new" is a file that does not exist yet.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/shattered-maps-server/src/worlds.ts` | new | `WORLD_IDS` | The closed list `dsl`, `sandbox` with display names and source kinds; `isWorldId()` (exact match on the list, never a path join of raw input); `worldDir(dataDir, id)` | 1 |
| `apps/shattered-maps-server/src/config.ts` | 4 (interface), 54-68 (`loadConfig`) | `MapsServerConfig`, `readIntInRange` | New optional fields: `dslWorldMapDir`, `builderUrl`, `sandboxWithhold` (list of file names), `sourceTimeoutMs`; all optional, the server starts with none (E-OPT); `readUrl` reused for the Builder URL | 1 |
| `apps/shattered-maps-server/src/permissions.ts` | 10 (`Action`), 17 (`REQUIRED`), 49 (`capabilities`) | `type Action`, `const REQUIRED` | New actions `load` (builder) and `replace` (manager); `capabilities()` gains the two keys; scope stays accepted and ignored | 1 |
| `apps/shattered-maps-server/src/map-store.ts` | 30, 31, 51, 59, 61 | `WORKING_COPY_FILE`, `class MapStore` | Constructor already takes a directory and creates it (`fs.mkdirSync(..., {recursive:true})` at line 62): it is given `worlds/<id>`; no change to the file names | 1 |
| `apps/shattered-maps-server/src/flag-store.ts` | 16, 68, 78 | `FLAGS_FILE`, `class FlagStore` | Same: constructed per world; new method `closeWhere(predicate, note, by, now)` that closes many open flags inside one locked step (used by Replace) | 5 (amended: see A1) |
| `apps/shattered-maps-server/src/world-registry.ts` | new | `createWorldRegistry` | Holds one `MapStore` and one `FlagStore` per world id plus the source of that world; `get(id)` returns `undefined` for an id not on the list; startup warning (no names) when a legacy root `working-copy.json` or `flags.json` exists (E11) | 1 |
| `apps/shattered-maps-server/src/audit-log.ts` | 16-18 | `AuditEntry`, `action:` | `AuditEntry` gains `world`; `action` gains `'load'` and `'replace'`; counts fields for them | 2, 3, 5 |
| `apps/shattered-maps-server/src/app.ts` | 34 (`createApp`), 57 (`/api/whoami`) | `export function createApp`, `app.get('/api/whoami'` | `AppDeps` takes the registry in place of `store` and `flags`; routes registered once per world prefix; `/api/whoami` unchanged in shape except the two new capability keys | 2 |
| `apps/shattered-maps-server/src/map-routes.ts` | 30, 33, 46 | `registerMapRoutes`, `app.get('/api/map'`, `app.put('/api/map'` | Routes move to `/api/worlds/:world/map`; the handler resolves the world first (404 `no-such-world`) then runs the unchanged PUT order; `/api/map` is removed | 2 |
| `apps/shattered-maps-server/src/flag-routes.ts` | 67, 76, 91, 117 | `registerFlagRoutes`, `/api/flags`, `/resolve` | Same move to `/api/worlds/:world/flags` and `.../flags/:id/resolve`; caps stay per world | 2 |
| `apps/shattered-maps-server/src/world-routes.ts` | new | `registerWorldRoutes` | `GET /api/worlds` (anonymous OK, no paths or URLs), `POST /api/worlds/:world/load`, `POST .../replace/preview`, `POST .../replace` | 2, 3, 5 |
| `apps/shattered-maps-server/src/sources/source.ts` | new | `WorldSource` | The interface `{kind, configured, read(signal): Promise<SourceMap>}` and the failure type with the reason names | 3 |
| `apps/shattered-maps-server/src/sources/dsl-folder.ts` | new | `readDslFolder` | Manifest read (cap 1 MiB, at most 2000 areas), slice names must be plain names, gunzip with an output cap, then core `publishedMap()`; all-or-nothing | 3 |
| `apps/shattered-maps-server/src/sources/gunzip-capped.ts` | new | `gunzipCapped` | Streams `zlib.gunzip` with a hard output cap so a hostile slice cannot fill memory | 3 |
| `apps/shattered-maps-server/src/sources/builder-areas.ts` | new | `readBuilderAreas` | `GET {builder}/api/areas` then each `GET .../api/areas/:file` with concurrency 4, per-request timeout, overall deadline, response size cap, at most 500 areas, withhold filter, then core `mapFromMerc` | 4 |
| `apps/shattered-maps-server/src/replace.ts` | new | `planReplace` | Pure: current copy + source map + open flags in, counts and the flag verdicts out (kept or to close) | 5 |
| `apps/shattered-maps-server/src/cli/import-map.ts` | 20 (`USAGE`), 26 (`runImportMap`), 56 | `const USAGE`, `current.revision > 0 && !replace` | New `--world <dsl\|sandbox>` option (required); the store is the world's store | 2 |
| `apps/shattered-maps-server/src/index.ts` | 30-34 | `new MapStore(config.dataDir)` | Builds the registry and the sources from the config in place of the single `MapStore`/`FlagStore` | 2 |
| `apps/shattered-maps-server/src/fixtures/working-copy.golden.json` | file | golden fixture | Stays the invented golden copy; used as the source fixture in the folder-reader round-trip test; read by client tests directly, so it is not changed | 3 |
| `apps/shattered-maps-server/src/testing/app-fixture.ts` | file | `createFixture` | Builds the registry over a temp dir, takes optional fake sources; the helpers the other tests use gain the world argument | 2 |
| `apps/shattered-maps-server/src/*.test.ts` (flag-routes, flag-store, map-routes, map-store, app, config, permissions, audit-log, cli/import-map) | files | tests | Updated for world-bound routes and stores; new test files `worlds.test.ts`, `world-registry.test.ts`, `world-routes.test.ts`, `sources/dsl-folder.test.ts`, `sources/gunzip-capped.test.ts`, `sources/builder-areas.test.ts`, `replace.test.ts` | 1-5 |
| `apps/shattered-maps-client/src/neutral/service/serviceClient.ts` | 89 (`ServiceClient`), 92 (`load`), 112 (`readCapabilities`), 233 (`createServiceClient`), 267-310 | `interface ServiceClient`, `/api/map`, `/api/flags` | Calls become world-bound (`load(world)`, `save(world, ...)`, `flags(world, ...)`); new `worlds()`, `loadFromSource(world)`, `previewReplace(world)`, `replaceFromSource(world, baseRevision)`; the capability reader requires `load` and `replace` too; a long timeout (120 s) for the two POSTs | 7 |
| `apps/shattered-maps-client/src/neutral/service/draft.ts` | 15 (`DRAFT_KEY`), 18, 29, 44, 53, 64 | `DRAFT_KEY`, `readDraft`, `writeDraft`, `clearDraft`, `offerDraft` | Per-world key `shatteredmaps.service.draft.<world>` and a `world` field; `readDraft` carries the new field (SETTINGS-07); a separate `readLegacyDraft` for the old key, which is never deleted and is offered download or discard only | 7 |
| `apps/shattered-maps-client/src/neutral/service/serviceState.tsx` | 19 (`ServiceProps`), 39 (`ServiceCtx`), 75 (`ServiceBridge`), 95 (`flushDraft`), 158 (`reload`) | `ServiceProps`, `flushDraft`, `reload` | Props carry the world; `reload` and the flag calls are world-bound; new `switchWorld(id)` that flushes the draft first | 7, 8 |
| `apps/shattered-maps-client/src/neutral/service/ServiceGate.tsx` | 21 (`ServiceGate`), 36 (`live.load()`), 50, 63 | `live.load()`, `<NeutralApp initial=` | Probes whoami then `/api/worlds`, picks the world, loads it; renders `WorldHome` for an empty world; the editor is keyed by world so a switch remounts it | 8 |
| `apps/shattered-maps-client/src/neutral/service/worldChoice.ts` | new | `pickWorld` | Pure: last-used world (localStorage) else first filled else none | 8 |
| `apps/shattered-maps-client/src/neutral/components/WorldHome.tsx` | new | `WorldHome` | The Open a map screen: a card per world with source status, "Load from source" (builder or higher, with the reason otherwise), "Start with an empty map instead" | 8 |
| `apps/shattered-maps-client/src/neutral/components/WorldSwitcher.tsx` | new | `WorldSwitcher` | A native select in the header listing worlds with their revision or "empty" | 8 |
| `apps/shattered-maps-client/src/neutral/components/ReplaceDialog.tsx` | new | `ReplaceDialog` | Manager-only dialog: preview numbers, lists, confirm | 9 |
| `apps/shattered-maps-client/src/neutral/components/AccountBar.tsx` | 13, 17-18 | `Shared map r{revision}` | Shows the world name with the revision; hosts the switcher and the manager-only Replace entry | 8, 9 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.tsx` | 73-77 (header), 102-107 (`styles.empty`) | `<FileBar />`, `<AccountBar />`, `<main className={styles.empty}>` | The in-editor empty state points to the world home when a service is present | 8 |
| `apps/shattered-maps-client/src/styles/WorldHome.module.scss`, `WorldSwitcher.module.scss`, `ReplaceDialog.module.scss` | new | module files | Themed styles, all states, themed scrollbar for the dialog lists | 8, 9 |
| `apps/shattered-maps-client/src/testing/serviceFakes.ts` | file | `scriptedClient` | The scripted client takes worlds and the new calls; the 10 test files that use it are updated | 7 |
| `apps/shattered-maps-client/src/testing/renderEditor.tsx` | file | `renderEditor` | Takes the world; unchanged call shape for callers that do not care (defaults to `dsl`) | 7 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | 835-868 (`shattered-maps-server:`) | `DATA_DIR: "/data"` | Env `DSL_WORLD_MAP_DIR` with a read-only mount of the dev audited folder (a variable with a git-ignored in-repo default), `BUILDER_URL` to the Builder's network alias, `SANDBOX_WITHHOLD` | 6 |
| `deploy/docker-compose.yml` | 501-530 (`shattered-maps-server:`) | `DATA_DIR`, `shattered-maps-data:/data` | The same env; the mount is the PUBLISHED folder only (the audited folder never appears here) | 6 |
| `deploy/nginx/edge-subdomains.conf` | 92-103 (zones), 732 (`location = /api/map`, already 48m and 120 s), 753 (`location /api/`, 64k and the default 60 s read timeout) | `maps_read`, `maps_write` | A regex location for `/api/worlds/(dsl\|sandbox)/map` with the same 48m body limit and 120 s timeouts replaces the exact `/api/map`; a second regex location for the load and replace POSTs (`.../load`, `.../replace`, `.../replace/preview`) with 64k and 120 s timeouts, because the generic `/api/` location would cut a long load at 60 s | 6 |
| `deploy/nginx/includes/tls-dev.conf` | 528, 549 | `location = /api/map`, `location /api/` | The same change in the HTTPS mirror | 6 |
| `scripts/check-map-editor-deploy.test.mjs` | 121-131 (the body-cap test) | `location = /api/map`, `indexOf` | The ordering assertion follows the regex location; new asserts: production compose has no audited mount (LOCAL-02), no machine path in either compose (LOCAL-05), long timeout present | 6 |
| `.gitignore` | 68-69 | `apps/shattered-maps-server/data/*` | A matching pair of lines for the in-repo default folder of the source mounts (`apps/shattered-maps-server/world-map/*` with a `.gitkeep` exception) | 6 |
| `C:/Projects/DSL/nginx/shattered_archive.site` | the `map-editor` block | `proxy_read_timeout 120s;` | Checked: already 120 s; no change expected (only if the load needs longer, then an amendment) | 6 |
| `docs/shattered-maps/map-editor-server.md` | sections "Real host (production)", "Workflows (as built)" | headings | New "Worlds and sources" section, new host steps (mount the published folder, set `BUILDER_URL`, the withhold list), the three After diagrams, routes table | 10 |
| `docs/shattered-maps/app.md` | service client section | `ServiceGate` | World picker, home screen, replace, draft keys | 10 |
| `docs/shattered-maps/user-guide.md` | the shared-map section (to be located in Phase 10) | end-user guide | Opening and switching worlds, Load from source, Replace | 10 |
| `docs/shattered-maps/world-map-api.md`, `docs/shattered-maps/schema.md`, `docs/shattered-maps/worlds.md` | files | names `config.ts` only | Checked, still accurate (the doc-impact hits are generic `config.ts` basenames); `worlds.md` gets one pointer to the editor's two worlds | 10 |
| `docs/deploy.md`, `docs/deploy/docker-setup.md`, `docs/deploy/repo-setup.md`, `deploy/docker notes.md`, `docs/agent/services-map.md`, `docs/agent/auth-service.md`, `docs/auth-server.md` | files | name `edge-subdomains.conf` or `config.ts` | Checked at the end with `check-doc-impact`; each is updated or recorded "checked, still accurate" | 10 |
| `apps/shattered-maps-server/src/.ai-context` and `.annotated` (the `cli/` folder has no index), `apps/shattered-maps-client/src/neutral/.annotated`, `.../components/.annotated`, `deploy/nginx/.ai-context` and `.annotated`, `deploy/nginx/includes/.ai-context` and `.annotated`, `deploy/.ai-context` and `.annotated` | folders | INDEX hits | Entries only for context the code cannot tell (per-world layout, the legacy root files left alone, why POST routes have long timeouts) | 1-9 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | GATE-04 | A world id in a URL is not `dsl` or `sandbox` (traversal, case, empty, encoded slash) | 404 `no-such-world` before any path is built or any source called | Phase 2 `world-routes.test.ts`, `worlds.test.ts` (table of hostile ids) |
| E2 | - | A world has no file yet | Reads as revision 0 with the empty map and empty flags (not 404) | Phase 1 `world-registry.test.ts`, Phase 2 route test |
| E3 | SRCIMP-01 | The DSL folder is missing, has no manifest, a manifest that is not `audited`, a slice named `../x`, an absolute name, a missing slice, a corrupt gzip, or a slice that inflates past the cap | The load fails whole with `source-unreadable` or `source-invalid`, nothing is stored, no host path in the answer | Phase 3 `sources/dsl-folder.test.ts`, `sources/gunzip-capped.test.ts` |
| E4 | SRCIMP-01 | The Builder is down, slow, answers 5xx, one file errors in the list, a response is oversized, more than 500 areas | All-or-nothing: `source-unreadable` / `source-invalid` / `source-timeout`, up to 10 file names listed, nothing stored | Phase 4 `sources/builder-areas.test.ts` with a local fake Builder |
| E5 | - | Withhold list: a listed file is skipped and reported, a name matching no listed file | Skipped files are named in the answer; a name that matches nothing refuses the load (typo guard) | Phase 4 test |
| E6 | SETTINGS-04 | A converted or reassembled map is not valid or exceeds `maxMapBytes` | The same strict `readMap` and the size cap that a save goes through run on source maps; a failure is `source-invalid` | Phase 3 and 4 tests |
| E7 | GATE-02, SRCIMP-01 | Two builders press Load on an empty world at once | One 200 and one 409 `not-empty`, decided under the world lock | Phase 3 `world-routes.test.ts` (two parallel requests) |
| E8 | MAPID-16 | Replace over a filled copy | Preview numbers equal the committed outcome (flags kept and closed); the commit re-reads the source; `.prev` holds the old copy; the log stays; `arranged` is reset | Phase 5 `replace.test.ts`, `world-routes.test.ts` |
| E9 | - | A flag targets a room or link that the new source no longer has | Closed as dismissed with the note `replaced from source`, listed in the answer; a flag whose target survives stays open | Phase 5 `replace.test.ts` |
| E10 | SETTINGS-11 | Both worlds hold data; one is edited | Files, flags, revision and the browser draft of the other are untouched; switching with unsaved work keeps the draft per world | Phase 2 isolation test, Phase 7 `draft.test.ts`, Phase 8 switch test |
| E11 | SETTINGS-05 | An old root `working-copy.json` or `flags.json` exists from the single-world server | Never moved or deleted by the server; one startup warning without names; the host doc says how to import it with `--world` | Phase 1 `world-registry.test.ts` (files still present and byte-equal after start) |
| E12 | RETIRE-01, SETTINGS-11 | The browser holds the old draft under `shatteredmaps.service.draft` | Never deleted; offered download or discard only, never silently applied to a world | Phase 7 `draft.test.ts` |
| E13 | - | UI states: loading, anonymous, below builder, source not configured, load failed, load in progress, success | Each has its own text; Load is disabled with the reason when not allowed or not configured; a failed load keeps the screen and shows the reason | Phase 8 `WorldHome.test.tsx`, `ServiceGate.test.tsx` |
| E14 | - | Audit and logging | Each load and replace appends one `audit.jsonl` line with world, action and counts; stdout carries no area or account names | Phase 3, 5 `audit-log.test.ts` |
| E15 | - | Anonymous visitor asks `/api/worlds` | Sees ids, names, source kind, configured yes or no, revision, empty, savedAt, counts; never a path, a URL or a withhold list | Phase 2 `world-routes.test.ts` |
| E16 | SRCIMP-01 | A load takes a long time | The client's POST timeout is 120 s, the button shows a busy state and cannot be pressed twice; the server deadline is shorter than the proxy's | Phase 3, 4 tests, Phase 8 UI test, Phase 6 deploy guard |
| E17 | LOCAL-02, LOCAL-05 | The dev audited folder mount | Present only in the experimental compose, read-only, from a variable with an in-repo default; production compose mounts only the published folder; no machine path in either file | Phase 6 `check-map-editor-deploy.test.mjs` |
| E18 | - | Publishing the invented golden map with core `publishAudited` and reading it back through the server's folder reader | Lossless for what the editor shows; if not, an amendment or a question to the owner before Phase 3 closes | Phase 3 round-trip test |
| E19 | - | Partial deploy: a new client against a server that lacks the `load` and `replace` capability keys | The capability reader rejects the answer and the page falls back to standalone, as it does for any unknown server; recorded in the risks | Phase 7 `serviceClient.test.ts` |
| E20 | GATE-01 | Load, preview and replace are called by someone below the tier, or anonymous | Server answers 401 or 403 before any source call; the buttons are only a hint | Phase 3, 5 `world-routes.test.ts` (a counting fake source records zero calls) |
| E21 | GATE-02 | Replace with a stale `baseRevision` or a missing one | 409 or 400; nothing changes | Phase 5 test |
| E22 | GATE-03 | POST load or replace from another origin or without `X-Requested-With` | Refused before the source is touched | Phase 3, 5 tests |
| E23 | OPTSVC-01 | No source configured | The server starts, serves reads and the worlds list (`configured: false`); Load answers 503 `source-not-configured`; the card says "No source configured" | Phase 1 `config.test.ts`, Phase 3 route test, Phase 8 UI test |
| E24 | APICACHE-01 | Responses differ per world and per caller | World answers carry `Cache-Control: no-store` (as the single-world routes do today); no shared cache key without the world | Phase 2 route test (header asserted per world) |
| E25 | TH-01, TH-02, TH-03, TH-04 | The new select, buttons and dialog lists | Themed scrollbar, native control scheme, hover/focus/disabled/active states, placeholder and focus colours | Phase 8, 9 UI checks with open select and a long list |
| E26 | RTEST-01 | Tests of open or selected states | Asserted through roles, `aria-*` and text, never CSS-module class names | Phase 8, 9 component tests |
| E27 | TESTENV-01 | Browser checks | Run against the local dev origins only, the origin printed first; never `shatteredarchive.com` | Phase 8, 10 scripts print and assert the origin |
| E28 | PRIVNAME-01, PRIVNAME-02 | Fixtures and screenshots | Invented area names and rooms; accounts `test-trusted`, `test-builder`; no DSL data | Phase 3, 4 fixtures, Phase 10 grep for real names |
| E29 | WSPKG-01 | The server starts using core `publishedMap` and `mapFromMerc` | The server build order (merc-area, core, server) and the jest `moduleNameMapper` resolve them; the Dockerfile needs no new COPY line | Phase 3 first step: build and test import |
| E30 | - | Keys with `__proto__`, `constructor` in a source slice or area file | The strict readers reject or ignore them; no prototype pollution | Phase 3, 4 tests |

Classifiers not applicable:
- LOCAL-01 (no build flag read from a file in the build context), LOCAL-03 (no new workspace project: the packages already exist), LOCAL-04 (one local-only feature: the dev mount, covered by LOCAL-02).
- OPTSVC-02 (no build-time address variable: the Builder URL and folder are server runtime env).
- APICACHE-02 (no browser-cached HTML fragment).
- SETTINGS-01, 02, 03, 06, 08, 09, 10 (no defaults-merged settings object; the only stored browser values are the draft and the last-used world). SETTINGS-07 is covered in E12 and the `readDraft` row (the `world` field is carried).
- MAPID-01 to MAPID-15, 17 to 22: these describe the live game map and routing; this work moves editor copies and never touches them. MAPID-16 applies (E8).
- TH-05 to TH-12: no theme switching, token reuse or editor of themes in this change; the new controls use existing tokens.
- RTEST-02 (no shared stub with spies in a mock factory is added).
- TESTENV-02 to TESTENV-05 (no certificates or captures in fixtures, no game connection, no device, no interception of popups).

## Verification toolbox

- Server: `pnpm --filter @shatteredarchive/shattered-maps-server build` · `... typecheck` · `pnpm exec eslint apps/shattered-maps-server/src --max-warnings=0` · `pnpm --filter @shatteredarchive/shattered-maps-server test` · coverage `pnpm --filter @shatteredarchive/shattered-maps-server test --coverage --collectCoverageFrom=<changed files>`.
- Core (consumed, not edited): `pnpm --filter @shatteredarchive/shattered-maps-core build` before the server build.
- Client: `pnpm --filter @shatteredarchive/shattered-maps-client typecheck` · `lint` · `build` · `test`, coverage as above.
- Deploy: `node --test scripts/check-map-editor-deploy.test.mjs` · `docker compose -f deploy/docker-compose.yml config -q` · `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml config -q`.
- Whole repo guards at the end: `pnpm check:manifests` · `pnpm test:guards`.
- Docs: `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-25_map-editor-open-dsl-and-simulacrum-worlds`.
- UI: a Playwright script in `C:/Projects/Shattered-AI/tools/browser-test` against the user's dev stack, signed in with the reusable local test account of the registry (never a new account), origin printed first; shots to `screenshots/incremental/phase-NN_<name>.png`, final to `screenshots/showcase/showcase_NN_<name>.png`.
- API checks run against the running dev server only when the user has rebuilt it; otherwise the real Express app on an ephemeral port in the test (the Phase 10 of the previous item did the same) and the live check stays an owner step.
- No process is started, stopped or killed by the plan; after an interrupted test run, a PowerShell check for leftover `jest-worker` processes.

## Phases

### [x] Phase 1 — Worlds, per-world storage, config and permissions
Goal:        the server knows two worlds, each with its own store directory, and the config and permission table know about sources and the two new actions
Depends on:  nothing
Workflow:    none (groundwork for W1)

Work
- [x] 1.1 `apps/shattered-maps-server/src/worlds.ts` (new): the closed list, `isWorldId`, `worldDir`; hostile ids never reach `path.join` (GATE-04); the same phase adds the table of hostile ids to the tests, which also records the data folder listing before and after
- [x] 1.2 `apps/shattered-maps-server/src/config.ts:54-68` (`loadConfig`): optional `DSL_WORLD_MAP_DIR`, `BUILDER_URL`, `SANDBOX_WITHHOLD`, `SOURCE_TIMEOUT_MS`; a bad value is a startup refusal with the name of the variable, an absent one is fine (E23)
- [x] 1.3 `apps/shattered-maps-server/src/permissions.ts:10-49`: actions `load` and `replace`, capabilities with eight keys
- [x] 1.4 amended: see A1 (`closeWhere` moves to Phase 5) `apps/shattered-maps-server/src/world-registry.ts` (new) and `flag-store.ts` `closeWhere` (new method, used from Phase 5): the registry builds both worlds' stores at start (each constructor creates its own directory, `map-store.ts:62` and `flag-store.ts:80`) and warns once about legacy root files (E11)
- [x] 1.5 Tests: `worlds.test.ts` (ids, hostile table), `world-registry.test.ts` (empty world reads revision 0, per-world isolation, legacy files byte-equal after start and a warning without names), `config.test.ts` (each new variable valid, invalid, absent), `permissions.test.ts` (eight capability keys per tier); covers E1, E2, E10, E11, E23
- [x] 1.6 Docs and indexes: `apps/shattered-maps-server/src/.annotated` entries for `worlds.ts` and `world-registry.ts` (the legacy-file rule), no end-user effect yet

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md: server build · typecheck · lint · all server tests · coverage of new code · the doc-impact check reports 0 unresolved for this phase's files

State on exit: the registry and config exist and are tested, nothing calls them; the single-world routes still work.

### [x] Phase 2 — Per-world routes and the worlds list
Goal:        `GET/PUT /api/worlds/:world/map`, the flag routes and `GET /api/worlds` work, and the single-world routes are gone
Depends on:  Phase 1
Workflow:    W1 (server part)

Work
- [x] 2.1 `map-routes.ts:30-46` and `flag-routes.ts:67-117`: move to the world prefix, resolve the world first (E1), unchanged PUT and flag order after it, `no-store` header (E24)
- [x] 2.2 `world-routes.ts` (new) `GET /api/worlds`: anonymous allowed, public fields only (E15)
- [x] 2.3 `app.ts:34-57`, `index.ts:30-34`: deps carry the registry; `audit-log.ts:16-18` gains `world`
- [x] 2.4 `cli/import-map.ts:20-56`: required `--world`; usage text and tests
- [x] 2.5 Tests: every route test of `map-routes`, `flag-routes`, `app`, `import-map` moves to a world; new isolation test (a save in `dsl` leaves `sandbox` at revision 0, flags apart); hostile ids; headers; the worlds list shape; covers E1, E10, E15, E24
- [x] 2.6 API check: the real Express app on an ephemeral port, `GET /api/worlds` anonymous and `GET /api/worlds/nope/map`, status and scrubbed body shape recorded
- [x] 2.7 Docs and indexes: `src/.annotated` (it covers `cli/`, which has no index of its own); `docs/shattered-maps/map-editor-server.md` routes table updated in Phase 10

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md: server build · typecheck · lint · all server tests · coverage · API check done · doc-impact 0 unresolved for this phase

State on exit: the server is world-aware. The previous client calls `/api/map`, which no longer exists, so the dev-stack page does not load a map until Phase 7; nothing is deployed and the owner is not testing in this window.

### [x] Phase 3 — DSL source reader and the load endpoint
Goal:        `POST /api/worlds/dsl/load` fills an empty `dsl` copy from the published slice folder
Depends on:  Phase 2
Workflow:    W2

Work
- [x] 3.1 Confirm the server resolves core `publishedMap` and `mapFromMerc` in build and in jest (E29); fix `moduleNameMapper` only if needed, as an amendment
- [x] 3.2 `sources/gunzip-capped.ts` (new) and `sources/dsl-folder.ts` (new): manifest, slice names, cap, `publishedMap()`, strict `readMap`, size cap (E3, E6, E30)
- [x] 3.3 `sources/source.ts` (new) and `world-routes.ts` `POST /api/worlds/:world/load`: order is origin, session, tier, world, configured, lock, revision 0, read, commit; audit `load` with counts (E7, E14, E20, E22, E23)
- [x] 3.4 Tests: invented slice folders built with core `publishAudited` into a temp dir; hostile folders (E3); round trip of the golden map (E18); parallel loads give one 200 and one 409 (E7); refused requests make zero source calls (E20, E22); no source configured gives 503 (E23); fixtures use invented names only (E28); a slice with `__proto__` or `constructor` keys (E30); `audit-log.test.ts` asserts one `load` line with world and counts and nothing on stdout (E14)
- [x] 3.5 API check: the real app against a temp slice folder, `POST` with and without the origin header, statuses and body shapes recorded
- [x] 3.6 Docs and indexes: `sources/` entry in `src/.annotated` (why all-or-nothing, why the folder and not the C# routes)

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md: server build · typecheck · lint · all server tests · coverage · API check done · doc-impact 0 unresolved for this phase

State on exit: the DSL world can be loaded from a folder through the API; the Simulacrum load answers 503 `source-not-configured` until Phase 4.

### [x] Phase 4 — Simulacrum source reader (Builder routes) and the withhold list
Goal:        `POST /api/worlds/sandbox/load` fills an empty `sandbox` copy from the Builder's area files through `mapFromMerc`
Depends on:  Phase 3
Workflow:    W2

Work
- [x] 4.1 `sources/builder-areas.ts` (new): list, fetch with concurrency 4, per-request timeout, overall deadline, size cap, at most 500 areas, refuse on any list `error`, withhold filter applied before `mapFromMerc`, a withhold name matching no file refuses (E4, E5, E6, E16)
- [x] 4.2 `world-routes.ts`: the sandbox source is wired into the same load path; the answer reports withheld file names
- [x] 4.3 Tests: a local HTTP server stands in for the Builder with invented area JSON (never merc-area or merc-mud files); each failure of E4 and E5; the converted map passes `readMap`; deadline shorter than 120 s
- [x] 4.4 API check: the same ephemeral-app check for sandbox; if the user's dev Builder is up, one read-only `GET /api/areas` (names only, nothing stored) to learn whether Arkane files are listed; the result decides the default withhold list in Phase 6 (recorded, and `deferred:` with the reason if the dev Builder is not running)
- [x] 4.5 Docs and indexes: `src/.annotated` (the withhold rule and why it refuses a name that matches nothing)

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md: server build · typecheck · lint · all server tests · coverage · API check done · doc-impact 0 unresolved for this phase

State on exit: both worlds load through the API; Replace does not exist yet.

### [x] Phase 5 — Replace: preview and commit
Goal:        a manager can see what a replace would lose and then replace a filled copy, with flags handled by policy
Depends on:  Phase 4
Workflow:    W3

Work
- [x] 5.1 `replace.ts` (new): `planReplace` returns counts of modified, added and removed entities, moved things lost, flags kept and to close
- [x] 5.2 `world-routes.ts` `POST .../replace/preview` and `POST .../replace`: tier manager, `baseRevision` 400/409, source re-read at commit, one locked step for map commit plus `closeWhere`, `.prev` kept, log kept, `arranged` reset (E8, E9, E20, E21, E22)
- [x] 5.3 `audit-log.ts`: action `replace` with counts
- [x] 5.4 Tests: `replace.test.ts` (flag verdicts, counts), route tests (preview equals commit outcome, stale base, below manager refused with zero source calls, `.prev` holds the old copy, log kept, arranged empty)
- [x] 5.5 API check: ephemeral app, preview then replace, statuses and body shapes
- [x] 5.6 Docs and indexes: `src/.annotated` entry for `replace.ts` (why the commit re-reads the source)

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md: server build · typecheck · lint · all server tests · coverage · API check done · doc-impact 0 unresolved for this phase

State on exit: the server side is complete.

### [x] Phase 6 — Deploy: compose, edge, guard test
Goal:        the maps server container can reach its sources and the edge lets the new routes through, in both nginx trees
Depends on:  Phase 5
Workflow:    W2 (reachability)

Work
- [x] 6.1 `deploy/docker-compose.shattered-archive-experimental.yml:835-868`: read-only dev audited-folder mount from a variable with an in-repo default, `DSL_WORLD_MAP_DIR`, `BUILDER_URL`, `SANDBOX_WITHHOLD` (default decided from 4.4 or left empty with a comment that the owner sets it)
- [x] 6.2 `deploy/docker-compose.yml:501-530`: published-folder mount only and the same env
- [x] 6.3 `deploy/nginx/edge-subdomains.conf:732-755` and `deploy/nginx/includes/tls-dev.conf:528-551`: regex location for the map route and a second one for the load and replace POSTs with 120 s timeouts
- [x] 6.4 `scripts/check-map-editor-deploy.test.mjs:123-130` plus new asserts for E17 and E16
- [x] 6.5 `.gitignore`: the in-repo default folders; `C:/Projects/DSL/nginx/shattered_archive.site` re-checked (read timeout already 120 s)
- [x] 6.6 Tests: `node --test scripts/check-map-editor-deploy.test.mjs`, both compose files `config -q`
- [x] 6.7 Docs and indexes: `deploy/nginx/.annotated` and `.ai-context`, `deploy/nginx/includes/.annotated` and `.ai-context`, `deploy/.annotated`

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md: deploy test · both compose `config -q` · pnpm check:manifests · doc-impact 0 unresolved for this phase

State on exit: the stack can be rebuilt to serve worlds; `nginx -t` is not run here (no local nginx) and stays an owner step, said in the docs.

### [x] Phase 7 — Client: world-bound service client and per-world drafts
Goal:        the Mapper's service layer speaks the world API and keeps one draft per world
Depends on:  Phase 5
Workflow:    W1 (client part)

Work
- [x] 7.1 `serviceClient.ts:89-310`: world-bound calls and the four new calls, capability reader with the two new keys (E19), 120 s timeout for the POSTs
- [x] 7.2 `draft.ts:15-64`: per-world key, `world` field, `readLegacyDraft`, legacy never deleted (E12)
- [x] 7.3 `serviceState.tsx:19-175`: world in props, `reload` and flags world-bound
- [x] 7.4 `testing/serviceFakes.ts`, `testing/renderEditor.tsx` and the 10 test files that use them
- [x] 7.5 Tests: `serviceClient.test.ts` (each call's URL and body, capability reader rejects an answer without the new keys), `draft.test.ts` (per-world keys, legacy offered download or discard only, key never removed), `serviceState.test.tsx`
- [x] 7.6 Docs and indexes: `neutral/.annotated` (per-world draft key, legacy key)

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md: client typecheck · lint · build · all client tests · coverage · doc-impact 0 unresolved for this phase

State on exit: the client builds against the world API but still renders the same single editor (`ServiceGate` loads the first world, `dsl`).

### [x] Phase 8 — Client: gate, world home, switcher, load button
Goal:        a visitor can see the worlds, switch between them, and a builder can load an empty world from its source
Depends on:  Phase 7
Workflow:    W1, W2 (client part)

Work
- [x] 8.1 `worldChoice.ts` (new) and `ServiceGate.tsx:21-63`: probe, pick, load, render `WorldHome` or the editor keyed by world
- [x] 8.2 `WorldHome.tsx`, `WorldSwitcher.tsx` (new) with SCSS modules; `AccountBar.tsx:13-18` and `NeutralApp.tsx:73-107` wiring; `switchWorld` flushes the draft first (E10)
- [x] 8.3 Tests: `worldChoice.test.ts`, `WorldHome.test.tsx` (every state of E13, Load disabled with the reason below builder or when not configured, busy state, failure text), `ServiceGate.test.tsx` (picks, empty world shows home, switch flushes the draft), roles and text only (E26)
- [x] 8.4 UI check: signed in with the reusable local test account on the dev stack origin (printed first, E27) or, where the server is not rebuilt yet, with the page's answers scripted as in the previous item (said so in the record); shots of the home with two cards, a long list with the select open and the disabled Load with its reason (E25), `phase-08_world-home.png`, `phase-08_switcher-open.png`
- [x] 8.5 Docs and indexes: `neutral/components/.annotated`, `neutral/.annotated`; `docs/shattered-maps/app.md` in Phase 10

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md: client typecheck · lint · build · all client tests · coverage · UI check looked at · doc-impact 0 unresolved for this phase

State on exit: Load from source works end to end in the page. Replace is not in the UI yet.

### [x] Phase 9 — Client: Replace dialog
Goal:        a manager can preview and confirm Replace from the header
Depends on:  Phase 8
Workflow:    W3

Work
- [x] 9.1 `ReplaceDialog.tsx` (new) and its SCSS module: preview counts, lists with a themed scrollbar, confirm and cancel, the stale-base message (E21), busy state; entry in `AccountBar.tsx` for managers only
- [x] 9.2 Tests: `ReplaceDialog.test.tsx` (numbers shown equal the preview answer, confirm sends `baseRevision`, a 409 shows the review-again text, cancel makes no call, hidden below manager)
- [x] 9.3 UI check: the dialog with long lists, `phase-09_replace-dialog.png`, themed states checked (E25)
- [x] 9.4 Docs and indexes: `neutral/components/.annotated`

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md: client typecheck · lint · build · all client tests · coverage · UI check looked at · doc-impact 0 unresolved for this phase

State on exit: the whole feature works against the world API.

### [x] Phase 10 — Final checks, documentation, showcase
Goal:        everything green with coverage, documentation true to the code, final shots taken
Depends on:  Phases 1-9
Workflow:    W1, W2, W3

Work
- [x] 10.1 Full checks with coverage for server and client, `pnpm check:manifests`, `pnpm test:guards`, deploy test, both compose files
- [x] 10.2 `docs/shattered-maps/map-editor-server.md`: worlds and sources section, routes table, owner host steps (mount the published folder, `BUILDER_URL`, the withhold list, importing an old root copy with `--world`), the three After diagrams as built; `docs/shattered-maps/app.md`; `docs/shattered-maps/worlds.md` pointer
- [x] 10.3 End-user documentation: `docs/shattered-maps/user-guide.md` (the Mapper's user guide): opening a world, switching, Load from source, Replace and what it keeps, in user terms with no implementation detail; the page's own help text is checked and updated if it lists what the header does
- [x] 10.4 (amended: see A3) Showcase shots with `saveShowcase`: world home, switcher open, a loaded world with the header, the replace dialog; copied to `screenshots/showcase/showcase_NN_<name>.png` and looked at; no `phase-*` in showcase
- [x] 10.5 `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved, summary line recorded; every `path:line` of this plan re-verified and amendments written for drift; a search of the changed docs, fixtures and shots for real area or account names finds none (E28)
- [x] 10.6 deferred (owner): `nginx -t`, recreate `shattered-maps-server` on the dev stack, set `SHATTERED_MAPS_DSL_WORLD_MAP`, first real Loads (dev DSL folder, dev Builder), manager account and service key, production mount and first production Loads, real signed-in screenshots, the real World menu popup. The written note is the box; the steps are the owner's (listed in test-results.md Phase 10 and in `map-editor-server.md`). Owner steps stay open with `deferred:` notes: the production mount, `nginx -t`, signed-in checks on the real stack, the owner's default withhold list

Sign-off
- [x] 10.S Final state recorded in test-results.md with the full results and the list of changed files

State on exit: complete, awaiting the owner's testing and sign-off.

### [x] Phase 11 — The server fills an empty world from its source by itself (A4)
Goal:        a configured world that has no map is filled from its source when the server starts (and again, with a growing pause, until it works), so a visitor opens the page and finds both maps, with no sign-in and no button
Depends on:  Phases 1-10
Workflow:    W2 (the first fill moves from a builder's button to the server)

Work
- [x] 11.1 `apps/shattered-maps-server/src/seed.ts` (new): `seedWorld` (under the world's lock: still revision 0, read the source under the deadline, commit as the system account, audit line `load` with `accountId: 'system'`), `seedEmptyWorlds` (one pass over the worlds, counts what is still empty), `startSeeding` (first pass at once, then pauses 5 s doubling to 10 min while any configured world is still empty; the returned function stops it)
- [x] 11.2 `src/index.ts`: start seeding after `listen`, stop it on SIGTERM/SIGINT; the log line carries a reason code, never a path or a URL
- [x] 11.3 Tests `src/seed.test.ts`: fills an empty world and audits it; leaves a filled world alone (no source read); a world with no source is skipped; a source failure leaves the world empty and is retried; the retry pauses double and stop; a builder's Load at the same moment gets `not-empty`; an unreadable stored copy is reported and not overwritten (E-S1..E-S6)
- [x] 11.4 API check: recreate `shattered-maps-server` on the dev stack, `GET /api/worlds` shows both worlds filled (counts only recorded, no names)
- [x] 11.5 Docs and indexes: `docs/shattered-maps/map-editor-server.md` (W2 After diagram, Load section, config and deploy notes), `docs/shattered-maps/user-guide.md` (the maps are there on their own; the button remains for a world whose source was down), `apps/shattered-maps-server/.annotated`

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (2026-12-25): server build, typecheck, eslint, all tests, coverage of `seed.ts` and `index.ts` changes, API check, the doc-impact check reports 0 unresolved, the W2 After diagram matches the code

State on exit: a deployed server holds a map for every world whose source it can read. Nothing is ever overwritten: only an empty world (revision 0) is filled.

## Risks and rollback

- **Single-world routes are removed** (`/api/map`, `/api/flags*`). Nothing is deployed and no other caller was found in this repo; the phone app and the DSL repo were not searched. Rollback: restore the routes from version control; no data moved.
- **Window between Phases 2 and 7**: the dev-stack page cannot load a map. The owner is not testing in this window; phases are not released separately.
- **Legacy data**: an old root `working-copy.json` is never touched; importing it is a host step with `--world` (documented). The old browser draft key is kept.
- **Partial deploy**: a new client against an old server falls back to standalone (E19); an old client against a new server fails its capability check the same way.
- **Slice lossiness (scope risk 2)**: the published slices may not carry everything the editor shows. Phase 3 tests the round trip on the invented golden map; a loss becomes an amendment or a question to the owner, never a silent gap.
- **Builder reachability and Arkane listing**: unknown until Phase 4.4 and the owner's production check. Withhold-list typos refuse the load rather than ship Arkane data.
- **Long POSTs**: the load can run for tens of seconds; the edge map route has 120 s timeouts today and the new POST location gets them (the generic `/api/` location would cut at 60 s), and the DSL front proxy block has 120 s; `nginx -t` has not been run locally.
- **Data classification**: the editor stores area and room data (internal) and account ids in the audit file (personal): the audit file gains the world and counts only, no new personal fields.
- **Rollback of a Replace**: the previous copy is kept as `working-copy.prev.json` per world; only one step back is kept.

## Plan amendments

### A1 (2026-12-25, Phase 1) — `FlagStore.closeWhere` moves to Phase 5
Original: Edit map row `flag-store.ts` phases `1, 5` and box 1.4 add `closeWhere` in Phase 1. Change: the method is added in Phase 5 where Replace uses it, so it is never in the tree without a caller and tests (box 1.4 and the Edit-map row are marked `amended: see A1`). Wider impact: none (nothing else calls it). Minor, no decision needed.

### A2 (2026-12-25, Phase 4) — The withhold list takes prefixes, and the converter is tested with an invented fixture
Original: scope decision 5 and E5 say the withhold list is exact area file names, each of which must match a listed file; box 4.3 says tests use invented area JSON. Findings: (1) the dev Builder lists 144 area files, 88 of them `arkane_*` plus `lesserimpact.are` (counts and the two name patterns only were read, with a read-only GET inside the dev Builder container), so exact names would mean 89 entries and the Arkane file names committed to this repo. (2) Tests need an area the real converter accepts, which this session cannot build without opening the merc-area types. Change (both approved by the user 2026-12-25 through AskUserQuestion): (1) an entry is an exact name OR a prefix ending in one `*` (`arkane_*`); every entry must still match at least one listed file or the whole load is refused; the answer lists the files actually held back; the compose default (Phase 6) is `arkane_*,lesserimpact.are`. (2) The user allowed opening the invented fixtures of core's `import/merc.test.ts`; `testing/builder-areas.fixture.json` was generated once by running the parser over invented area text (no game data), and the tests run the REAL `mapFromMerc`. Wider impact: `config.ts` validation (`isWithholdEntry`), new `file-names.ts`, the E5 row, the Phase 6 compose default; no contract change for anything else. Edit-map rows `config.ts` and `builder-areas.ts`: amended: see A2.

### A3 (2026-12-25, Phase 10) — Edit-map drift and two shots that could not be taken as planned
Original: the Edit map lines are as of `522b0ef2`; box 8.4 names `phase-08_switcher-open.png` (the select open) and box 10.4 a "switcher open" showcase shot. Findings: (1) a mechanical check of all 47 Edit-map rows (file exists, first anchor still in the file) found every kept anchor present; the ones not found are anchors of code this plan REPLACED (`new MapStore(config.dataDir)` in `index.ts`, `live.load()` in `ServiceGate.tsx`, `location = /api/map` in `tls-dev.conf`), `createFixture` which the helper actually exports as `startFixture`, docs rows whose anchor was only a name the doc happens to mention (`config.ts`, `edge-subdomains.conf`), and shorthand cells (`cli/`, `.../components/.annotated`, a glob, the DSL repository's absolute path); line numbers moved with the edits and are not kept. (2) A native select popup is drawn by the browser outside the page, so headless Chromium cannot photograph it: the shots show the select focused in the header (`phase-08_switcher.png`, `showcase_02_world-loaded.png`) and the scripts assert its computed `color-scheme: dark`, which is what themes the popup (TH-02). Change: none to behaviour or contracts. Wider impact: none. Minor, no decision needed; Edit-map rows are not rewritten, this entry is the record.

### A4 (2026-12-25, new Phase 11) — The server fills an empty world itself
Original: scope decision "Loading: builders load when empty" (the first copy is a Load from source button for a builder or higher). Finding: on the dev stack the owner opened the page signed out and saw two empty worlds ("Nothing here yet"), though both sources read fine (DSL folder: 391 areas; Builder: 51 areas with 89 Arkane files held back; counts only). The owner wants the maps to be there by default. Change (approved by the user 2026-12-25 through AskUserQuestion: "Fill automatically, but this should be built as part of the deployment"): the server itself fills a world that is empty (revision 0) and has a source, at start and with growing pauses until it works; the sources are the ones deployed with the stack (the DSL site's published folder mount, the Builder over the stack network). The Load button stays for a world whose source was down; Replace is unchanged (manager). Wider impact: a new `seed.ts` and `index.ts`; the audit file gets `load` lines with the account id `system`; the W2 diagram; `map-editor-server.md` and the user guide. Not changed: permissions, routes, the client, the stored shape. Risk noted: the DSL map is 29.3 MiB inflated against the 32 MiB cap (`MAX_MAP_BYTES`), so a bigger published map fails to fill until the cap is raised (the failure is logged as a code and retried).

### A5 (2026-12-25, after Phase 11) — Map size cap raised for headroom
Original: `MAX_MAP_BYTES` default 32 MiB, the edge body limit 48 MiB (Phase 6). Finding: the DSL map is 29.3 MiB unpacked, so under 10% headroom. Change (requested by the user 2026-12-25): the default is 64 MiB (about 2.2 times the DSL map), the edge body limit for the map route is 96 MiB in both nginx trees (above the cap, so the server answers an over-size map with its own 413); the 256 MiB ceiling of the setting is unchanged. Wider impact: `config.ts`, `edge-subdomains.conf`, `includes/tls-dev.conf` (the deploy guard test reads the default from `config.ts` and requires nginx above it), `map-editor-server.md`, the server `.annotated`; the sources tests use their own 32 MiB test cap and do not depend on the default. Minor, no decision needed. Owner step: `nginx -t` and reload the edge for the 96m limit.

## Progress log

- 2026-12-25 plan written against `522b0ef2`; item still in `proposed/`.
- 2026-12-25 item moved to active/ by /implement-plan; classifiers GATE-04, SRCIMP-01, SETTINGS-11 added to the catalog (user-approved).

- 2026-12-25 Phase 1 done: worlds.ts, world-registry.ts, config sources, load and replace actions; server 304/304, coverage 100% of the new code, lint clean. A1: closeWhere moves to Phase 5.

- 2026-12-25 Phase 2 done: per-world map and flag routes, GET /api/worlds, old routes removed, import-map --world; server 332/332, coverage 100% of changed files, lint clean. The dev-stack page cannot load a map until Phase 7 (expected window).

- 2026-12-25 Phase 3 done: sources/ (gunzip cap, DSL folder reader, deadline runner), POST /api/worlds/:world/load; server 393/393, coverage 100% of new code, lint clean; E18 round trip lossless.

- 2026-12-25 Phase 4 done: sources/builder-areas.ts, withhold list with prefix entries (A2, user-approved), invented Builder fixture; server 449/449, coverage 100%, lint clean. The dev Builder lists 88 arkane_* files plus lesserimpact.are.

- 2026-12-25 Phase 5 done: replace.ts planReplace, preview and replace routes, closeWhere, audit replace line; server 474/474 plus body-shape cases, 100% coverage of the four files, lint clean, API check on an ephemeral app.

- 2026-12-25 Phase 6 done: both compose files (DSL folder read-only, Builder URL, withhold list dev only), both nginx trees (regex locations, 120 s), guard test 20/20, check:manifests OK. nginx -t not run (owner step).

- 2026-12-25 Phase 7 done: world-bound ServiceClient (worlds, load/save/flags per world, source calls), per-world drafts with a never-deleted legacy key, bridge and fakes updated; client 195 service tests, 100% coverage of the changed files, lint and build clean.

- Phase 8 done: open-a-map screen with Load from source, world switcher, per-world drafts, legacy-draft message; client 743/743, 100% coverage of the changed files, four screenshots checked.

- Phase 9 done: Replace dialog (manager only) with preview, stale-base review, per-world flow through the bridge; client 770/770, 100% coverage of the changed files, two screenshots checked.

- Phase 10 done: full checks green with coverage, documentation (server doc with the three After diagrams, app, worlds, user guide) written and checked against the code, doc-impact 0 unresolved, three showcase shots; owner steps listed as deferred.

- 2026-12-25 Phase 11 done (A4, user-approved): seed.ts fills an empty world from its source at start with doubling retries; server 488/488, seed.ts 100% coverage, lint clean; dev stack recreated, both worlds filled (DSL 391 areas / 24358 rooms, Simulacrum 51 areas / 3149 rooms), anonymous reads 200; docs and index updated, doc-impact 0 unresolved.
- 2026-12-25 A5: map cap default 64 MiB, edge body limit 96 MiB; server 488/488, deploy guard 20/20, dev server recreated, both worlds still served.

## Plan sign-off

- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (2026-12-25)
- [x] The After diagrams are in the developer doc(s) (docs/{service}/...) and match the built behaviour (`docs/shattered-maps/map-editor-server.md`, section Workflows)
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
