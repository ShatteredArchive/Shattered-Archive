# Tech plan: Map editor on its own host, with its own server and permission-gated writes

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-25
Standards: docs/standards/typescript.md (incl. the "Shattered-Maps" section added 2026-12-25), docs/standards/scss.md; JS/MJS scripts, Dockerfiles, nginx and compose follow CLAUDE.md  ·  Data classification: personal
Edge-case catalog: service-permission-gates.md (GATE), retiring-features.md (RETIRE), local-only-features.md (LOCAL), layout-hand-off-files.md (HANDOFF), shared-workspace-packages.md (WSPKG), test-environments.md (TESTENV), api-response-caching.md (APICACHE), optional-services.md (OPTSVC), theming-dark-mode.md (TH), react-component-tests.md (RTEST), persisted-settings-and-defaults.md (SETTINGS), cloud-synced-user-content.md (CLOUDSYNC), world-map-identity.md (MAPID)  ·  Classifiers added (user-approved 2026-12-25): GATE-01, GATE-02, GATE-03 (service-permission-gates.md), RETIRE-01 (retiring-features.md)

## Goal

`https://map-editor.shatteredarchive.dev` serves the Mapper with its own server (`apps/shattered-maps-server`, port 22000) behind it. Anyone can open and read the shared working map without signing in. After a hub sign-in, a **trusted** account can arrange, edit and flag for review, and a **builder** (or higher) can also review flags, accept candidates and create entries; every write is decided by the server from its own role file and by what the write changes, never by the editor's buttons. The same host is reachable through the dev edge (HTTP and HTTPS trees), the production compose and the front proxy file, and `maps.shatteredarchive.dev` stays the unchanged read-only display. The classic editor (`#/legacy`) is gone.

## Out of scope

- Per-world permissions (the permission function takes a scope argument and ignores it, so a later change is one table).
- Merging concurrent edits per entry (a stale save is refused with the current revision; the editor reloads).
- Deleting a continent, area, subzone, room or link (refused for everyone; the editor has no delete).
- Publishing the working copy to the site's map, the overlay apply scripts, and the published renderer (the owner's existing scripts and steps).
- A server-held candidates file or review queue of candidates (candidates stay a local file, as today); only flags are server-held.
- The shared Builder/Simulacrum `roles.json` (not touched; this service has its own file).
- The owner's real-host steps: the Windows hosts entry, DNS, re-issuing the front proxy's multi-name certificate, the hub key registration on a real host. Written down, not done.
- Anything in the sibling repos beyond the one DSL-repo front-proxy block (Phase 9, asks first), the C# site, and the phone app.

## Plan decisions (made here, recorded so the owner can veto at review)

- **D1 Concurrency:** one document, `PUT` carries `baseRevision`; a stale or missing base is refused (409/400); no merge.
- **D2 Gate by what changed, not by which button:** the server compares the stored map with the submitted one by id. Only-modified entities need `trusted`; any added entity (continent, area, subzone, room, link, typed link) needs `builder`; any removed entity is refused (422) for everyone. The review log is append-only: an appended `accepted` or `rejected` line needs `builder`, an `edited` line `trusted`.
- **D3 Roles:** `roles.json` in the server's data folder (the shape of `apps/simulacrum-server/src/role-store.ts`); no row means tier `user` (signed in, read only). Tier order is `SERVICE_TIERS` from `services/services-server/src/auth-tiers.ts`; "builder or higher" is `tierRank` comparison.
- **D4 The overlay:** the server stores the working copy (`map`, `log`, `arranged` seed record); the `shattered-map-layout` overlay is produced by the Mapper's existing export panel from the loaded copy, then applied by the owner with the existing script. No overlay route in the server.
- **D5 Sign-in paths:** all under `/api/` (`/api/sso/start`, `/api/sso/callback`, `/api/sso/logout`) so the edge routes one prefix to the server.
- **D6 Standalone fallback:** the same client image serves `maps.` and `map-editor.`; it probes `GET /api/whoami` on its own origin. A JSON answer starts service mode; anything else (404, the SPA's HTML) leaves the Mapper exactly as it is today.
- **D7 Flags:** a flag is `{id, target:{kind:'room'|'link', id}, note ≤ 500 chars, by:{accountId, username}, at, status:'open'|'resolved'|'dismissed', resolution?:{by, at, note}}`. Trusted accounts list their own; builder or higher list all and resolve or dismiss. Anonymous gets 401. At most 100 open flags per account.
- **D8 Unsaved work:** while dirty, the editor keeps a draft (`shatteredmaps.service.draft`: map, log, arranged, baseRevision) in the browser so a session that expires, a reload or the sign-in redirect does not lose it.
- **D9 Retired classic:** `#/legacy` and its 39 non-test files are removed; the old browser autosave key (`dslmapper.autosave`) is never deleted, and the editor offers a one-time "download my old classic document" when it finds one.

## Workflows (before and after)

### W1 — Editing the shared map          changed by: Phases 3, 7, 8
Before  (`apps/shattered-maps-client/src/neutral/state.tsx:19` reads and writes only the browser; the owner publishes by script)
```mermaid
flowchart TD
  A["Open maps host (neutral/state.tsx:19 loadAudited)"] --> B["Audited map from this browser's localStorage"]
  B --> C["Arrange or edit (store.ts reducer)"]
  C --> D["localStorage saveAudited (persist.ts:99)"]
  D --> E["Download audited file or overlay"]
  E --> F["Owner applies with the existing scripts"]
```
After
```mermaid
flowchart TD
  A["Open map-editor host"] --> P["NEW probe GET /api/whoami"]
  P -->|"not JSON or 404"| S["Standalone, as today (browser only)"]
  P -->|"JSON"| L["NEW GET /api/map (anonymous OK, ETag)"]
  L --> V["Anonymous: view only"]
  L --> T["Signed in: server says what you can do"]
  T --> C["Arrange or edit (trusted), create (builder)"]
  C --> Dr["NEW draft kept in the browser while dirty"]
  C --> Sv["NEW PUT /api/map with baseRevision"]
  Sv --> G{"NEW server compares with stored copy by id"}
  G -->|"only modified, trusted+"| W["Write working copy, revision + 1, audit line"]
  G -->|"added entity, builder+"| W
  G -->|"too low a tier"| X["403 nothing stored"]
  G -->|"entity removed"| R["422 nothing stored"]
  G -->|"stale base"| K["409 with current revision, editor reloads, draft kept"]
  W --> F["Owner downloads the overlay and applies it with the existing scripts"]
```

### W2 — Signing in to the editor          changed by: Phases 2, 5, 7
Before  (no sign-in on the Mapper)
```mermaid
flowchart LR
  A["Browser"] --> B["Static Mapper, no account"]
```
After
```mermaid
sequenceDiagram
  participant B as Browser
  participant E as Edge
  participant S as Maps server
  participant H as Auth hub
  B->>E: GET /api/sso/start
  E->>S: forward
  S-->>B: 302 to hub authorize with redirect_uri for map-editor host
  B->>H: sign in
  H-->>B: 302 to /api/sso/callback with code
  B->>E: GET /api/sso/callback
  E->>S: forward
  S->>H: exchange code with the service private key
  H-->>S: access token
  S-->>B: set HttpOnly SameSite Lax Secure cookie and redirect to the editor
  B->>S: PUT /api/map with cookie and X-Requested-With
  S->>H: introspect token
  H-->>S: account id and username
  S->>S: tier from roles.json then decide
```

### W3 — Flag for review, builder resolves          changed by: Phases 4, 8
Before  (no flags; edits to existing entries are only made by whoever holds the file)
```mermaid
flowchart LR
  A["A viewer sees a wrong room"] --> B["Tells the owner out of band"]
```
After
```mermaid
flowchart TD
  A["Trusted selects a room or link"] --> B["NEW Flag for review with a note"]
  B --> C["NEW POST /api/flags, open flag stored with the account"]
  C --> D["NEW Builder queue lists open flags"]
  D --> E["Builder jumps to the target, edits or creates, saves"]
  E --> F["NEW POST /api/flags/id/resolve with resolved or dismissed and a note"]
```

### W4 — Reaching the host          changed by: Phases 5, 9
Before  (`deploy/nginx/edge-maps.conf` serves `maps.` on the experimental stack only, private networks, GET/HEAD)
```mermaid
flowchart LR
  A["Browser on this machine"] --> B["maps host in edge-maps.conf (private only)"] --> C["shattered-maps-client"]
```
After
```mermaid
flowchart TD
  U["Public browser"] --> FP["NEW front proxy block in the DSL repo nginx/shattered_archive.site"]
  FP --> EDGE["Docker edge (HTTP tree)"]
  L["Browser on the dev machine"] --> EH["Docker edge (HTTPS tree, wildcard dev cert)"]
  EDGE --> V{"NEW map-editor vhost"}
  EH --> V
  V -->|"/api/ and = /health"| SRV["NEW shattered-maps-server 22000"]
  V -->|"/"| CLI["shattered-maps-client static"]
  SRV --> D["host-mounted data folder"]
```

## Standards applied

- TypeScript (`docs/standards/typescript.md`): the server's modules are kebab-case (`role-store.ts`, `map-store.ts`); the Mapper's `neutral/` helpers are camelCase, components PascalCase, one SCSS module per component; strict types, no `any`; hand-written strict validators with caps (the repo's `validateMapFile` for the map); typed errors mapped to status codes in one place; tests next to the file as `<name>.test.ts`.
- SCSS (`docs/standards/scss.md`): one module per new component under `src/styles/`, tokens from `_variables.scss`, the shared controls partial `_neutral-controls.scss` for inputs and selects.
- Dockerfile, nginx, compose (CLAUDE.md): digest-pinned base images, `corepack@<version>`, `COREPACK_ENABLE_STRICT=1`, `apk --no-cache upgrade` first, the 16 manifest COPY lines, `--frozen-lockfile`; both nginx trees hand-mirrored.
- Data classification: usernames and account ids are Personal; they live only in the host-mounted data folder, never in a log line to stdout, a plan, a test result or a screenshot (test accounts and placeholders only).

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/shattered-maps-server/` (new) | - | `package.json`, `tsconfig.json`, `jest.config.cjs`, `src/index.ts`, `config.ts`, `app.ts`, `permissions.ts`, `role-store.ts`, `sso.ts`, `session-account.ts`, `map-store.ts`, `change-classifier.ts`, `validators.ts`, `flag-store.ts`, `audit-log.ts`, `errors.ts`, `cli/grant-role.ts`, `cli/import-map.ts` | The server, copying the shape of `apps/scrum-poker-server` (package, `createExpressService`, `/health`) and `apps/simulacrum-server` (`sso.ts`, `app.ts` resolveAccount, `role-store.ts`, `config.ts`) | 1-4 |
| `jest.config.cjs` | 24, 44 | `'<rootDir>/apps/shattered-maps-client'`, `'/apps/shattered-maps-client/'` | add the server to both project lists | 1 |
| `package.json` | 52-56 | `"dev:scrum-poker-server"` | add `dev:shattered-maps-server`, `start:shattered-maps-server` | 1 |
| `docs/ports.md` | 25-27, 91 | `apps/scrum-poker-server: 63000`, `22` reserved | register `apps/shattered-maps-server: 22000`, loopback publish | 1, 5 |
| `pnpm-lock.yaml` | importers | `apps/scrum-poker-server` | add the importer (`pnpm install --lockfile-only`) | 1 |
| `deploy/*.Dockerfile` (16 files that carry manifest COPY lines) | each `COPY apps/<x>/package.json` list | `COPY apps/scrum-poker-server/package.json` | add `COPY apps/shattered-maps-server/package.json ./apps/shattered-maps-server/package.json` | 1 |
| `deploy/shattered-maps-server.Dockerfile` (new) | - | copy of `deploy/scrum-poker-server.Dockerfile` | server image, builds core first (WSPKG-01) | 5 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | 604-625, 796-820, volumes ~914 | `SERVICE_REGISTRY`, `shattered-maps-client:`, `scrum-poker-data:` | registry entry `shattered-maps-server`; new `shattered-maps-server` service + `shattered-maps-data` volume; the client gains alias `map-editor`-side routing through the edge only | 5 |
| `deploy/docker-compose.yml` | 332-350, scrum-poker blocks ~401-445 | `SERVICE_REGISTRY`, `scrum-poker-server:` | registry entry; new `shattered-maps-server` and `shattered-maps-client` services and data volume (production has neither today) | 5 |
| `deploy/nginx/edge-subdomains.conf` | top zones 58-89; after the build block 440 | `limit_req_zone ... builder_api`, `server_name build.shatteredarchive.dev` | two zones `maps_read`, `maps_write`; HTTP `map-editor` vhost (brotli guard, `/api/`, `= /api/map` with the large body cap, `= /health`, `/`) | 5 |
| `deploy/nginx/includes/tls-dev.conf` | 259-310 | `server_name build.shatteredarchive.dev` | the HTTPS mirror of the vhost | 5 |
| `deploy/scripts/add-hosts.ps1`, `.sh`, `remove-hosts.ps1`, `.sh` | add-hosts.ps1:16 | `"127.0.0.1 scrum-poker.shatteredarchive.dev"` | list `map-editor.shatteredarchive.dev` | 5 |
| `C:\Projects\DSL\nginx\shattered_archive.site` (other repo) | near the scrum-poker block ~783 | `server_name scrum-poker.shatteredarchive.dev` | the front-proxy block for `map-editor` | 9 |
| `C:\Projects\DSL\nginx\ssl-cert.md` (other repo, owner asked 2026-12-25) | 316, 317-319, 339-345, ~388 | `### shatteredarchive-dev-apps`, `FULL 6-name`, `-d simulacrum.shatteredarchive.dev`, the DNS pre-flight `for h in` loop | the member list gains `map-editor`; "6-name" becomes "7-name"; the `certbot` command gains `-d map-editor.shatteredarchive.dev`; a dated note (like the 2026-08-16 one) says the front-proxy block serves a cert without the name until the re-issue runs; the DNS pre-flight loop lists the host | 9 |
| `apps/shattered-maps-client/src/App.tsx` | 6, 12-17 | `lazy(() => import("./ClassicApp"))`, `<Route path="*"` | remove the `#/legacy` route and the lazy import | 6 |
| `apps/shattered-maps-client/src/` classic files | - | `ClassicApp.tsx`, `components/`, `pages/`, `render/`, `state/`, `types.ts`, `App.css`, their tests | delete the 39 non-test classic files and their tests, and `seed_data/mapdoc.json` if nothing in `neutral/` reads it; keep `testing/` and anything `neutral/` imports (amend if so) | 6 |
| `apps/shattered-maps-client/src/neutral/legacyNotice.ts` + `components/LegacyNotice.tsx` (new) | - | key `dslmapper.autosave` | one-time "download my old classic document" notice | 6 |
| `apps/shattered-maps-client/src/neutral/service/` (new) | - | `serviceClient.ts`, `serviceState.tsx`, `draft.ts`, `permissions.ts` (reads `can` from whoami) | probe, load, save with `X-Requested-With`, draft, mode | 7 |
| `apps/shattered-maps-client/src/neutral/state.tsx` | 19-40 | `export function NeutralProvider` | in service mode load from the server instead of `loadAudited`, no `saveAudited` write, dirty tracking | 7 |
| `apps/shattered-maps-client/src/neutral/store.ts` | 78-97 | `export type NeutralAction` | actions `service-loaded`, `service-saved`; a `serviceRevision` field and `dirty` flag | 7 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.tsx` | 29-60, 92-138 | `function Screen()`, `<FileBar />`, `<aside className={styles.side}>` | `AccountBar` in the header, controls disabled with a reason by `can`, `FlagQueue` and `CreatePanel` in the side column | 7, 8 |
| `apps/shattered-maps-client/src/neutral/components/FileBar.tsx` | 21-60 | `export default function FileBar` | in service mode: Save to server, Reload, and hide "Open audited" replace-in-browser paths | 7 |
| `apps/shattered-maps-client/src/neutral/components/ReviewPanel.tsx` | 86, 165, 201 | `accept-room` dispatch, `accept-many` | accept controls need `can.accept`; "Flag for review" on a selected room or link | 8 |
| `apps/shattered-maps-client/src/neutral/components/` (new) | - | `AccountBar`, `FlagPanel`, `FlagQueue`, `CreatePanel`, `DraftBanner` + modules in `src/styles/` | the new UI | 7, 8 |
| `apps/shattered-maps-client/src/neutral/create.ts` (new) | - | pure `createContinent/Area/Subzone/Room/Link` | builds valid entries (ids, exits, `sources`) | 8 |
| `apps/shattered-maps-client/src/neutral/.ai-context`, `.annotated`; `apps/shattered-maps-server/src/.ai-context`, `.annotated`; `deploy/nginx/` index if present | - | - | context the code cannot tell | 10 |
| Docs | - | `docs/shattered-maps/app.md`, `map-editor-server.md` (new), `user-guide.md`, `placement-tool*.md`, `continent-layout.md`, `docs/deploy.md`, `docs/auth-server.md`, `docs/agent/services-map.md`, `docs/agent/auth-service.md`, `docs/ports.md` | per the doc-impact run; the end-user guide is `docs/shattered-maps/user-guide.md` | 10 (the doc a phase's behaviour needs lands in that phase) |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | GATE-01 | Write with no cookie, a garbage cookie, an expired token | 401, stored copy and revision unchanged; the editor drops to anonymous view | Ph3 `app.test.ts` (each write route), Ph5 API check |
| E2 | GATE-01 | `trusted` submits a map with a new room, link, area, subzone, continent or typed link | 403 naming `builder`, nothing stored | Ph3 `change-classifier.test.ts`, `app.test.ts`; Ph5 API check |
| E3 | - | Any tier submits a map missing an existing entity | 422 `removal not allowed`, nothing stored (a builder too) | Ph3 same |
| E4 | GATE-02 | `baseRevision` older than stored | 409 with the current revision; editor keeps the draft and offers reload | Ph3 test; Ph7 `serviceState.test.tsx` |
| E5 | GATE-02, CLOUDSYNC-02 (adapted) | `baseRevision` missing or non-integer, or a client that never loaded | 400; the Save button is disabled until a load succeeded | Ph3, Ph7 |
| E6 | APICACHE-style body cap | map body over the app cap (`MAX_MAP_BYTES`) and the nginx cap | the app answers 413 JSON first (nginx cap above the app's, only on `= /api/map`; other `/api/` 64k) | Ph3 test, Ph5 API check with an oversize body |
| E7 | GATE-03 | Cookie-authenticated POST/PUT from another origin or without `X-Requested-With` | 403, nothing stored; no CORS headers are ever sent | Ph3 test (bad Origin, missing header), Ph5 API check |
| E8 | - | Hub unreachable when introspecting | writes 503 with `Retry-After`; reads and whoami (anonymous) still 200 | Ph3 test |
| E9 | - | `roles.json` missing / corrupt / unknown tier name | missing: nobody has a tier. Corrupt: every write 503 (locked), reads still served. Unknown tier: row ignored with a warning | Ph1 `role-store.test.ts` |
| E10 | - | Role changed in the file while the server runs | picked up on the next request (mtime reload); a removed role loses write access at once | Ph1 test |
| E11 | - | Crash between write and rename / leftover temp file | atomic temp-then-rename; start-up ignores and removes temp files; one rotating `.prev` backup | Ph3 `map-store.test.ts` |
| E12 | GATE-02 | Two PUTs in flight | serialised; the second sees the new revision and gets 409 if its base is old | Ph3 test (two awaited calls) |
| E13 | - | First GET before anything was saved | 200 revision 0 with an empty map; `import-map` CLI loads a map file (host step); a builder can also PUT a whole map (all entities are "added") | Ph3 test, Ph5 API check |
| E14 | - | Log is not an extension of the stored log; an appended `accepted`/`rejected` line from a `trusted` | 422 (not a prefix); 403 (builder needed) | Ph3 test |
| E15 | HANDOFF-01 | Server and Mapper both read `log` and `arranged` with hand-written readers | one golden fixture (`apps/shattered-maps-server/src/fixtures/working-copy.golden.json`, copied byte-for-byte into the Mapper's tests) parses in both; the same malformed variants are rejected in both (wrong version, a fraction where an integer is required, a count over the cap) | Ph3 `validators.test.ts`, Ph7 `draft.test.ts` / `serviceClient.test.ts` |
| E16 | - | Flag note over 500 chars, a flag whose target id is not in the working copy, the 101st open flag of one account | 422 each; nothing stored | Ph4 test |
| E17 | - | Flags list asked by anonymous, by `trusted`, by `builder` | 401 / only own flags / all flags; resolve by `trusted` is 403 | Ph4 test, Ph5 API check |
| E18 | - | The signed-in account has no role row (tier `user`) | whoami shows signed in, `can` all false; every write 403 | Ph2 test, Ph7 UI test |
| E19 | - | Higher tiers (manager, admin, owner) | pass every builder check via `tierRank`; test each of the six names | Ph1 `permissions.test.ts` |
| E20 | - | The scope argument of `requiredTier` is given | accepted and ignored today; the test pins it so adding per-world rules is a table change | Ph1 test |
| E21 | - | The probe is answered by the SPA fallback HTML or a 404 or a network error (the `maps.` host, an old deploy) | Mapper stays standalone (no sign-in UI, nothing changes); a timeout is treated the same, with a console-free silent fallback | Ph7 `serviceClient.test.ts`, Ph7 UI check on the dev `maps.` host |
| E22 | - | Session expires or the page reloads or the sign-in redirect happens while dirty | the draft survives; on return a banner offers restore (same base revision) or, if the server moved on, keep-or-discard with a download of the draft | Ph7 `draft.test.ts`, UI check |
| E23 | RETIRE-01 | `dslmapper.autosave` exists in the browser after the classic editor is gone | one-time notice with a download of that document; the key is never deleted by the app | Ph6 `legacyNotice.test.ts` |
| E24 | APICACHE-01 | `GET /api/map` revalidation | `ETag` = revision, `Cache-Control: no-cache`; `If-None-Match` current → 304; after a save a stale ETag gets 200 with the new body; asserted with two requests | Ph3 test, Ph5 API check |
| E25 | - | Behind the front proxy the app sees HTTP | `trust proxy` set; the cookie is `Secure` when `PUBLIC_URL` is https; `X-Forwarded-Proto` honoured | Ph2 test, Ph5 check |
| E26 | - | Audit and flag files hold usernames | only in the data folder; no stdout line carries them; the audit file rotates at 5 MiB; documented as Personal | Ph3/4 tests (log capture contains no username), Ph10 doc |
| E27 | - | Data folder not writable or full | start-up fails with a message naming the folder; a write that fails after start returns 500 and leaves the old copy | Ph3 test |
| E28 | LOCAL-02 / LOCAL-04 | The production compose and the shared edge file gain a host that the dev-only `maps.` host does not have | the `maps.` template (`edge-maps.conf`) and its dev-only mount are untouched; a test greps the production compose for the new service and for no `edge-maps` mount | Ph5 compose check script |
| E29 | LOCAL-03 | New workspace project | every `deploy/*.Dockerfile` COPY list equals the lockfile importers | Ph1 `node scripts/check-workspace-manifests.mjs` |
| E30 | WSPKG-01 | The server is the first Node consumer of `shattered-maps-core` besides scripts | core built before the server (Dockerfile order), server imports `validateMapFile` from the package, a test imports it with no prior build via the jest mapping | Ph1/5 build in the image |
| E31 | TESTENV-01 | Browser checks of sign-in and Save | origins resolved from the dev stack only (`*.shatteredarchive.dev` or loopback), printed before the first sign-in; a refusal on an empty environment; no token or cookie printed | Ph5, 7, 8 scripts |
| E32 | TH-01, TH-02, TH-03, TH-04 | New forms, a select, a textarea and a list in the side column | the Mapper is dark only (`color-scheme: dark` in `neutral-base.scss:9` and `_neutral-controls.scss:4`); new controls use the shared partial; the shot shows the native scrollbar, the open select and a focused input dark | Ph8 UI check |
| E33 | RTEST-01, RTEST-02 | New component tests | state asserted through attributes (`aria-pressed`, `disabled`, `data-`), not CSS-module class names; no shared stub with in-factory spies | Ph7, 8 tests |
| E34 | - | `maps.` display and the standalone path | no behaviour change; the existing 27 Mapper suites still pass minus the classic ones, the standalone `NeutralApp.test.tsx` cases unchanged | Ph6, 7 |
| E35 | OPTSVC-01 | The server starts with no key file or no hub reachable | start succeeds, `/health` ok, reads work, sign-in answers 503 naming what is off; no call to any third party | Ph2 test, Ph5 check |

Classifiers not applicable:
- SETTINGS-01..10: no layered or defaults-merged user setting is added (the draft key is a plain document; E22 covers it).
- LOCAL-01, LOCAL-05: no build flag; no developer-machine address is committed (hosts entries are names).
- TESTENV-02..05: no certificate fixture, no real game connection, no device state, no `context.route` window.
- OPTSVC-02: no build-time service address; the client reads same-origin paths.
- TH-05..TH-12: the Mapper has no theme switch or second theme.
- CLOUDSYNC-01, 03, 04: not the cloud user-content API; its own document (CLOUDSYNC-02's idea is E5).
- APICACHE-02: no fragment cache.
- MAPID-01..22: no map identity or locator logic is changed; the server only stores whole maps; the editor's create helpers (Phase 8) follow `core/identity.ts` ids already used by `review.ts` (checked in 8.1).

## Verification toolbox

- Server: `pnpm --filter @shatteredarchive/shattered-maps-server build`, `... typecheck` (script added in 1.1), `... test`, coverage `pnpm --filter @shatteredarchive/shattered-maps-server test --coverage --collectCoverageFrom=<changed files>`; `pnpm exec eslint <changed files>`.
- Mapper: `pnpm --filter @shatteredarchive/shattered-maps-client typecheck`, `lint` (cap 5 warnings), `test`, `build`; coverage as above.
- Workspace: `pnpm install --lockfile-only` once in 1.5 then `pnpm install --frozen-lockfile`; `node scripts/check-workspace-manifests.mjs`.
- Compose and nginx: `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml config -q`, same for `docker-compose.yml`; `docker exec <edge> nginx -t` after the owner-authorised rebuild of the edge and the new services on the local dev stack (`up -d --build --no-deps <service>`); no process is stopped.
- API (dev stack, loopback `http://127.0.0.1:22000` and, once the owner's hosts entry exists, `https://map-editor.shatteredarchive.dev`): `curl` GET `/api/whoami`, GET `/api/map` twice with `If-None-Match`, PUT without a cookie, PUT with a `trusted` test cookie (modify), PUT with an added room (403), PUT as `builder`; flags POST/list/resolve.
- UI: Playwright scripts `C:/Projects/Shattered-AI/tools/browser-test/maps-editor-*.mjs` against the dev host only, test accounts from the local registry (one `trusted`, one `builder`, one with no role), shots to `screenshots/incremental/phase-NN_*.png`.
- Doc impact: `node scripts/check-doc-impact.mjs C:/Projects/ShatteredArchive/.ai-plans/active/2026-12-25_map-editor-host-with-server-and-permission-gated-writes` (after activation).

## Phases

### [x] Phase 1 — The server package and the permission table
Goal:        `apps/shattered-maps-server` builds, tests and starts with `/health`; the permission table and the role store exist and are tested; the workspace knows the project.
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 `apps/shattered-maps-server/package.json`, `tsconfig.json`, `jest.config.cjs` (shape of `apps/scrum-poker-server`; deps `shattered-maps-core`, `services-server`, `types-server`, `express`, `dotenv`; scripts `build`, `typecheck`, `test`, `dev`, `start`, `grant-role`, `import-map`)
- [x] 1.2 `src/config.ts` (env: `PORT` 22000, `DATA_DIR`, `AUTH_SERVER_URL`, `AUTH_SERVER_PUBLIC_URL`, `SERVICE_PRIVATE_KEY_PATH`, `PUBLIC_URL`, `COOKIE_SECURE`, `MAX_MAP_BYTES`), `src/permissions.ts` (`Action`, `requiredTier(action, scope?)`, `can(tier, action, scope?)` over `SERVICE_TIERS`/`tierRank`), `src/role-store.ts` (shape of simulacrum's: `RoleGrant`, `roles.json`, mtime reload, corrupt locks), `src/errors.ts`, `src/app.ts` and `src/index.ts` with `/health` through `createExpressService`
- [x] 1.3 Tests: `permissions.test.ts` (each action × each of the six tiers plus an unknown name and `null`; scope ignored: E19, E20), `role-store.test.ts` (E9, E10: missing, valid, corrupt locks, unknown tier ignored, reload after change, remove loses access), `config.test.ts` (defaults, https `PUBLIC_URL` makes the cookie Secure, bad `MAX_MAP_BYTES` refused), `app.test.ts` (`/health` 200)
- [x] 1.4 Root wiring: `jest.config.cjs:24` and `:44`, `package.json:52-56`, `docs/ports.md` (22000, loopback)
- [x] 1.5 `pnpm install --lockfile-only`; the manifest COPY line in the 16 Dockerfiles; `node scripts/check-workspace-manifests.mjs` passes (E29)
- [x] 1.6 Docs and indexes: `apps/shattered-maps-server/src/.ai-context` and `.annotated` started; developer doc `docs/shattered-maps/map-editor-server.md` created with the permission table and the roles file; end-user: no user-visible effect yet

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · server tests · coverage of new files · `check-workspace-manifests` · doc-impact 0 unresolved

State on exit: a server that answers `/health`; no route is exposed; not in any compose.

### [x] Phase 2 — Sign-in: hub SSO, session and whoami
Goal:        A browser can sign in through the hub and `GET /api/whoami` says who it is and what it may do.
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 `src/sso.ts` (copy the shape of `apps/simulacrum-server/src/sso.ts`: `/api/sso/start`, `/api/sso/callback`, `/api/sso/logout`; code exchange with the service's own key; HttpOnly SameSite=Lax cookie, Secure from config; `AUTH_SERVER_PUBLIC_URL` for the redirect and `AUTH_SERVER_URL` for the exchange; E25), `src/session-account.ts` (introspect-only `resolveAccount`, as `apps/simulacrum-server/src/app.ts`), `GET /api/whoami` (`{signedIn, username?, tier, can:{arrange,edit,flag,reviewFlags,accept,create}}`; anonymous is 200 with all false), a same-origin guard for state-changing requests (`X-Requested-With` plus Origin when present: E7)
- [x] 2.2 `src/cli/grant-role.ts` (`pnpm --filter ... grant-role <accountId> <username> <tier>` and `revoke`; writes `roles.json` atomically; refuses an unknown tier)
- [x] 2.3 Tests: `sso.test.ts` (start redirect target and `redirect_uri`, callback exchange success/failure, cookie flags, logout clears; E25, E35: no key file → sign-in 503 naming it, `/health` still ok), `session-account.test.ts` (valid, expired, garbage, hub down), `app.test.ts` whoami for anonymous, signed in with no role (E18), `trusted`, `builder`; `grant-role.test.ts`
- [x] 2.4 Docs: `map-editor-server.md` sign-in section

Sign-off
- [x] 2.S Exit gate verified and recorded: build · typecheck · lint · tests · coverage of new files · After diagram of W2 matches the code

State on exit: sign-in and whoami work in tests; no map route yet.

### [x] Phase 3 — The working copy: anonymous read, gated write
Goal:        `GET /api/map` serves the copy to anyone and `PUT /api/map` stores a change only when the caller's tier covers what changed.
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `src/validators.ts` (map through `validateMapFile` of core with a byte cap; strict readers for `log` and `arranged` mirroring `apps/shattered-maps-client/src/neutral/persist.ts:79` `parseArranged` and `review.ts` `ReviewLog`; caps on counts and lengths), `src/change-classifier.ts` (walk continents, areas, subzones, rooms, links, typed links by id → `{added, modified, removed}` with ids; log-prefix check and appended-line statuses)
- [x] 3.2 `src/map-store.ts` (`working-copy.json` = `{revision, savedAt, savedBy, map, log, arranged}`, atomic temp-then-rename, one `.prev` backup, an async mutex, leftover temp cleanup; E11, E12, E13, E27), `src/audit-log.ts` (`audit.jsonl`, rotation at 5 MiB; E26)
- [x] 3.3 Routes in `src/app.ts`: `GET /api/map` (ETag = revision, `Cache-Control: no-cache`, 304; E24), `PUT /api/map` (order: body cap → resolve account → baseRevision → validate → classify → `requiredTier` → store; statuses 400/401/403/409/413/422/503/500 from `errors.ts`), `src/cli/import-map.ts` (host step: load a map file as revision 1)
- [x] 3.4 Tests: `validators.test.ts` + the golden fixture `src/fixtures/working-copy.golden.json` (E15), `change-classifier.test.ts` (modify only, add each of the six kinds, remove each, rename keeping id, reorder, no change → no-op; E2, E3, E14), `map-store.test.ts` (E11 crash simulated by a leftover temp file, E12 two writes, E13 empty first read, E27 unwritable folder), `app.test.ts` (E1 each write with no/garbage/expired cookie; E2 trusted adds a room → 403 and the stored copy byte-identical; E3 builder removes a room → 422; E4 stale base 409 with the current revision; E5 missing base 400; E6 oversize 413 JSON; E7 foreign Origin and missing header 403; E8 hub down 503 and GET still 200; log-capture shows no username in stdout: E26)
- [x] 3.5 Docs: `map-editor-server.md` (routes, statuses, the three files, the audit file as Personal, recovery from `.prev`)

Sign-off
- [x] 3.S Exit gate verified and recorded (2026-12-25): build · typecheck · lint · all server tests · coverage of new files · After diagram of W1 (server side) matches

State on exit: the server's map routes work in tests; flags not yet; not deployed.

### [x] Phase 4 — Flags for review
Goal:        A trusted account can flag a room or link; a builder or higher lists and resolves flags; storage is bounded.
Depends on:  Phase 3
Workflow:    W3

Work
- [x] 4.1 `src/flag-store.ts` (`flags.json`, atomic, the same mutex; D7 shape; cap 100 open per account), routes `GET /api/flags`, `POST /api/flags`, `POST /api/flags/:id/resolve` in `src/app.ts`; target must exist in the current working copy
- [x] 4.2 Tests: `flag-store.test.ts` (create, list own vs all, resolve, dismiss, cap, atomic), `app.test.ts` (E16 note 501 chars / unknown target / 101st flag; E17 anonymous 401, trusted sees own only, trusted resolve 403, builder resolves; E7 guard on the POSTs; no username in stdout: E26)
- [x] 4.3 Docs: `map-editor-server.md` flag section

Sign-off
- [x] 4.S Exit gate verified and recorded (2026-12-25): build · typecheck · lint · server tests · coverage · W3 server half matches

State on exit: the whole server API exists in tests; still not deployed.

### [ ] Phase 5 — Deploy: image, composes, hub registration, edge, hosts
Goal:        The server runs on the local dev stack behind `map-editor.shatteredarchive.dev` and its real API answers; production compose and both nginx trees carry the same host.
Depends on:  Phase 4
Workflow:    W2, W4

Work
- [x] 5.1 `deploy/shattered-maps-server.Dockerfile` (copy of `deploy/scrum-poker-server.Dockerfile`: pinned digests, `corepack@0.36.0`, `COREPACK_ENABLE_STRICT=1`, `apk --no-cache upgrade` first, core built before the server: E30, all 16-style manifest COPY lines, non-root user, data dir owned)
- [x] 5.2 Experimental compose: `shattered-maps-server` service (loopback `127.0.0.1:22000:22000`, volume `shattered-maps-data` at the data dir, key file mounted read-only from a git-ignored `secrets/`, env of `config.ts`, alias `shattered-maps-server.shatteredarchive.dev`), `SERVICE_REGISTRY` entry `shattered-maps-server` with redirect URI `https://map-editor.shatteredarchive.dev/api/sso/callback`, the volume in the volumes list
- [x] 5.3 Production compose: `shattered-maps-server` and `shattered-maps-client` services, volume, `SERVICE_REGISTRY` entry (same URI); `edge-maps.conf` and its experimental mount are untouched (E28)
- [x] 5.4 `deploy/nginx/edge-subdomains.conf`: zones `maps_read`, `maps_write`; HTTP `map-editor` vhost (brotli guard first, `security-headers.conf`, `robots-disallow-all.conf`, resolver+variable pattern, `/api/` with `client_max_body_size 64k` and `maps_write`, nested `= /api/map` with the large body cap above `MAX_MAP_BYTES` and `maps_read` for GET, `= /health`, `/` to the client, gzip for JSON); `deploy/nginx/includes/tls-dev.conf`: the same in the HTTPS tree (E6)
- [x] 5.5 `deploy/scripts/add-hosts.ps1/.sh`, `remove-hosts.ps1/.sh`: `map-editor.shatteredarchive.dev`; `docs/ports.md` publish line
- [x] 5.6 Tests: `deploy/scripts/check-map-editor-deploy.test.mjs` (a node test that asserts: both composes have the service and registry entry with the byte-equal redirect URI; the two nginx trees have matching `map-editor` vhosts with the brotli guard; the production compose has no `edge-maps` mount; every Dockerfile manifest list equals the importers: E28, E29)
- [x] 5.7 API check on the local dev stack after the owner-authorised `up -d --build --no-deps` of the new service and the edge: `GET /api/whoami` (anonymous JSON), `GET /api/map` twice with `If-None-Match` (200 then 304: E24), `PUT /api/map` with no cookie (401: E1), an oversize body (413 JSON from the app: E6), a foreign Origin (403: E7); recorded scrubbed. deferred if the owner has not added the hosts entry: loopback `127.0.0.1:22000` is used for the app, and the edge host check waits on the owner
- [ ] 5.8 Key registration on the dev hub (the documented host command, `DATA_ENCRYPTION_KEY_FILE` form) and two role rows via `grant-role` for the dev test accounts (one `trusted`, one `builder`); then the signed-in API checks: trusted modify 200 revision+1, trusted add-room 403, builder add-room 200, stale base 409, flags create/list/resolve (E2, E4, E17). deferred: the key registration is a host step that needs the owner's go, signed-in checks wait on it (owner steps listed in map-editor-server.md, Deploying)
- [x] 5.9 Docs: `docs/deploy.md`, `docs/auth-server.md`, `docs/agent/services-map.md`, `docs/agent/auth-service.md` (new service, URI, owner steps for DNS, cert and hosts), `map-editor-server.md` deploy section

Sign-off
- [x] 5.S Exit gate verified and recorded (2026-12-25; 5.8 is deferred to the owner): both compose `config -q` · `nginx -t` · deploy-check test · server build and tests · API checks done or listed as deferred with their owner · W4 After diagram matches (edge part)

State on exit: the server is live on the dev stack, anonymous read and the 401/413/403 paths proven; the editor client is unchanged and still standalone.

### [x] Phase 6 — Retire the classic editor
Goal:        The Mapper is the neutral app only; no behaviour of `maps.` changes except that `#/legacy` is gone and old classic work is rescuable.
Depends on:  Phase 1 (independent of 2-5)
Workflow:    none

Work
- [x] 6.1 Find what `neutral/`, `testing/` and the build import from outside themselves (a script over the import graph, not the earlier loose grep, which matched `neutral/state.tsx`); list the result in `test-results.md`; anything `neutral/` needs stays and is amended in
- [x] 6.2 `apps/shattered-maps-client/src/App.tsx:6,12-17`: remove the `ClassicApp` import and the `*` route (an unknown hash goes to the neutral app); delete `ClassicApp.tsx`, `components/`, `pages/`, `render/`, `state/`, `types.ts`, `App.css` and their tests; `seed_data/mapdoc.json` if nothing reads it; the unused `styles/` files
- [x] 6.3 `neutral/legacyNotice.ts` + `components/LegacyNotice.tsx` + `src/styles/LegacyNotice.module.scss`: if `localStorage['dslmapper.autosave']` exists, a dismissible notice with "Download my old classic document" (a file of the stored text); never deletes the key (D9, E23)
- [x] 6.4 Tests: `legacyNotice.test.ts` (no key: nothing; a key: notice and a download of the exact stored text; dismiss; the key is still there after: E23), `App.test.tsx` (an unknown hash renders the neutral app; no lazy classic chunk), the existing standalone cases pass (E34)
- [x] 6.5 UI check: the notice with a seeded `dslmapper.autosave` in a throwaway browser profile, shot `phase-06_legacy-notice.png`
- [x] 6.6 Docs: `docs/shattered-maps/app.md` (classic gone), `placement-tool*.md` and `continent-layout.md` (describe the classic editor: marked retired with the reason, or trimmed), `user-guide.md` (the notice), `neutral/.ai-context`

Sign-off
- [x] 6.S Exit gate verified and recorded (2026-12-25): Mapper typecheck · lint · all tests · `build` (no classic chunk in the output) · coverage of the new files · doc-impact 0 unresolved

State on exit: one cohesive Mapper, still standalone; nothing service-related yet.

### [ ] Phase 7 — The editor learns the service: probe, load, save, sign-in, roles
Goal:        On the editor host the Mapper loads the shared copy, shows who you are, enables only what the server says you may do, and saves with a revision; on any other host nothing changes.
Depends on:  Phases 5 and 6
Workflow:    W1, W2

Work
- [x] 7.1 amended: see A6 `neutral/service/serviceClient.ts` (`probe`, `loadMap`, `saveMap`, `whoami`, `logout`; same-origin `fetch`, header `X-Requested-With: shattered-maps`, a timeout; a non-JSON or non-OK probe answer is `standalone`: E21), `neutral/service/draft.ts` (the `shatteredmaps.service.draft` key; parse/write/clear; the golden fixture copied from the server: E15), `neutral/service/serviceState.tsx` (mode `probing|standalone|service`, account, `can`, revision, dirty)
- [x] 7.2 amended: see A6 `neutral/store.ts:78-97`: actions `service-loaded`, `service-saved`; state `serviceRevision`, `dirty`; `neutral/state.tsx:19-40`: in service mode seed from the server load, skip `saveAudited`, write the draft while dirty, restore per D8 (E22)
- [x] 7.3 amended: see A6 Components: `AccountBar` (sign in link to `/api/sso/start`, username and tier, sign out), `DraftBanner` (restore / keep / discard / download: E22); `FileBar.tsx:21-60`: Save to server (disabled until a load succeeded: E5, and with the reason when `can` is false), Reload (asks before discarding a dirty copy), standalone-only file paths hidden in service mode; `NeutralApp.tsx` header and controls disabled with a reason from `can`; anonymous is view only (the Arrange toggle disabled with "Sign in as a trusted account to arrange")
- [x] 7.4 Save error handling: 401 → back to anonymous, draft kept; 403 → the server's reason shown, nothing lost; 409 → reload offered with the draft kept (E4); 413/422/503 → message, state kept
- [x] 7.5 amended: see A6 Tests (attribute-based assertions: E33): `serviceClient.test.ts` (JSON probe, SPA HTML, 404, network error, timeout: E21; every status mapping), `draft.test.ts` (round trip; golden fixture; a malformed draft ignored: E15, E22), `serviceState.test.tsx` and `NeutralApp.service.test.tsx` (anonymous: arrange disabled; signed in with no role: all disabled, E18; trusted: arrange and edit enabled, accept and create disabled; builder: all; save sends the base revision; 409 keeps the draft; a restored draft after reload)
- [ ] 7.6 deferred (signed-in shots wait on 5.8, the owner; the anonymous and `maps.` shots are taken and looked at, 2026-12-25): UI check on the dev stack with the three test accounts, shots `phase-07_anonymous.png`, `phase-07_trusted-arranged-saved.png`, `phase-07_stale-save.png`; the `maps.` dev host shot `phase-07_maps-standalone.png` shows no sign-in UI (E21, E31). deferred if 5.8 is still waiting on the owner: the anonymous and standalone shots are taken, signed-in ones wait on 5.8
- [x] 7.7 Docs: `user-guide.md` (signing in, what each tier can do, saving, the draft), `app.md`, `map-editor-server.md` client section, `neutral/.ai-context`

Sign-off
- [x] 7.S (2026-12-25) Exit gate verified and recorded: Mapper typecheck · lint · all tests · build · coverage of new files · After diagrams of W1 and W2 match

State on exit: the editor edits and saves the shared copy under the server's rules; flags and create are not in the UI yet.

### [ ] Phase 8 — Flag for review, the builder queue, and creating entries
Goal:        A trusted account flags what looks wrong; a builder sees the queue, creates entries directly and resolves flags.
Depends on:  Phase 7
Workflow:    W1, W3

Work
- [x] 8.1 `neutral/create.ts`: pure `createContinent`, `createArea`, `createSubzone`, `createRoom`, `createLink` returning a new `MapFile` or a refusal; ids and `sources`, exits and the `from`/`to` consistency follow what `neutral/review.ts` writes when it accepts a candidate (read in this step: the id scheme and the exit slot rules); no numbering collisions with `vnum`
- [x] 8.2 amended: see A7 Components + modules: `FlagPanel` (note ≤ 500, for the selected room or link), `FlagQueue` (builder: open flags, jump to target, resolve or dismiss with a note; trusted: own flags and their state), `CreatePanel` (builder only: one small form per kind); the `ReviewPanel.tsx:165,201` accept controls and `NeutralApp.tsx` side column gated by `can`
- [x] 8.3 `serviceClient.ts`: flags calls; `serviceState`: the flag list refreshed after create and resolve
- [x] 8.4 amended: see A7 Tests: `create.test.ts` (each kind: valid result passes `validateMapFile`; duplicate or missing parent refused; a link between unknown rooms refused; the result is classified `added` by the server's classifier using a shared fixture), `FlagPanel.test.tsx`, `FlagQueue.test.tsx`, `CreatePanel.test.tsx` (hidden below builder, E16 client-side caps), `serviceClient.test.ts` flag cases
- [x] 8.5 amended: see A7 (shots taken with the server's answers scripted in the page; the real signed-in shots are 8.5a) UI check, shots `phase-08_flag.png`, `phase-08_builder-queue.png`, `phase-08_create-room.png`: a native scrollbar, an open select and a focused field visible and dark (E32)
- [ ] 8.5a deferred (waits on 5.8, the owner's service key and role rows): the same three shots with the real test accounts signed in on the dev stack, `phase-08_flag-real.png`, `phase-08_builder-queue-real.png`, `phase-08_create-room-real.png`
- [x] 8.6 Docs: `user-guide.md` (flagging, the builder queue, creating), `map-editor-server.md`, `neutral/.ai-context`, `.annotated`

Sign-off
- [x] 8.S (2026-12-25) Exit gate verified and recorded: Mapper typecheck · lint · all tests · build · coverage of new files · W3 After diagram matches; signed-in UI shots done or deferred with 5.8 as the owner

State on exit: the whole feature works end to end on the dev stack.

### [x] Phase 9 — Front proxy (the DSL repo) and the owner's real-host steps
Goal:        The front proxy file carries the host and the owner has a written, checked list of the real-host steps.
Depends on:  Phase 5
Workflow:    W4

Work
- [x] 9.1 amended: see A8 `C:\Projects\DSL\nginx\shattered_archive.site`: add the `map-editor.shatteredarchive.dev` server block next to the scrum-poker block (~783), proxying to the docker edge with the shared `shatteredarchive-dev-apps` certificate and an inline comment pointing at `ssl-cert.md` (as the simulacrum block has). The owner named this file twice (2026-12-25), so there is no further ask; the DSL repo's other uncommitted edits are left alone and only this block is changed
- [x] 9.1a amended: see A8 `C:\Projects\DSL\nginx\ssl-cert.md` (the owner asked for it explicitly): in the section `### shatteredarchive-dev-apps` add `map-editor` to the member list and change "FULL 6-name" to 7; add `-d map-editor.shatteredarchive.dev` to the `certbot` command; add a dated paragraph (2026-12-25) saying the new front-proxy block serves a certificate without its name until the re-issue runs (the same failure mode as the 2026-07-29 incident), and that the block carries a comment pointing here; add `map-editor.shatteredarchive.dev` to the DNS pre-flight `for h in` loop. Check afterwards that every `-d` name in the document's command matches the names the `shattered_archive.site` blocks use
- [x] 9.2 Written steps in `docs/shattered-maps/map-editor-server.md` "Real host": DNS record, the re-issued certificate with the full `-d` list, the production key registration, `grant-role` for the first accounts, `import-map` for the first copy, `docker compose up -d --build` for the two new production services
- [x] 9.3 Check (also proves 9.1a): a script-free read that the `-d` list in `ssl-cert.md` holds exactly the `.dev` app hosts that have a block in `shattered_archive.site`; `nginx -t` on the edited front-proxy file where nginx is available locally, otherwise a recorded read-through against the neighbouring block; E28 test still green

Sign-off
- [x] 9.S (2026-12-25) Exit gate verified and recorded: the deploy-check test · both compose `config -q` · the DSL repo diff listed · doc-impact 0 unresolved

State on exit: nothing in the production host changes until the owner runs the listed steps.

### [ ] Phase 10 — Final: full checks, docs, indexes, showcase
Goal:        Every touched package is green with coverage, documentation is complete, and the finished feature is photographed.
Depends on:  Phases 1-9
Workflow:    W1-W4

Work
- [x] 10.1 Full runs, one package at a time through the package scripts: server and Mapper build, typecheck, lint, test, coverage of every new file; `node --test deploy/scripts/check-map-editor-deploy.test.mjs`; `check-workspace-manifests`
- [x] 10.2 Indexes: `apps/shattered-maps-client/src/neutral/.ai-context` and `.annotated`, `apps/shattered-maps-server/src/.ai-context` and `.annotated`, and the `deploy` folders `check-doc-impact` names
- [x] 10.3 Docs: the After diagram of each W-id into `docs/shattered-maps/map-editor-server.md`; every doc `check-doc-impact` lists updated or marked `checked, still accurate`; backticked names verified against the code
- [x] 10.4 amended: see A9 Showcase shots with `saveShowcase(page, "map-editor-host-with-server-and-permission-gated-writes", ...)`: `showcase_01_anonymous-view`, `showcase_02_trusted-arrange-save`, `showcase_03_flag-and-queue`, `showcase_04_builder-create`; copied to `screenshots/showcase/`; looked at. deferred with 5.8 if signed-in shots could not be taken
- [ ] 10.4a (A9) deferred: retake the four showcase shots with a real signed-in trusted account and a real builder account on the dev stack once step 5.8 is done (the owner's service key and role rows); replace the four files in `screenshots/showcase/` and in the Shattered-AI showcase folder. Waits on the owner.
- [x] 10.5 `test-results.md` final block: incremental and showcase lists, final state, files changed; disclosures for the sign-off message

Sign-off
- [x] 10.S (2026-12-25) Exit gate verified and recorded: all packages green · doc-impact 0 unresolved · no `phase-*` in `showcase/` and no `showcase_*` in `incremental/`

State on exit: ready for the owner's own testing; the real-host steps are the owner's.

## Risks and rollback

- **Public write surface.** Mitigations: server-side tier checks on every write, no CORS, same-origin header, SameSite cookie, per-IP rate limits behind the real-IP setting, body caps, strict validators. Rollback: remove the `map-editor` vhost (one block per tree) and the service; the working copy stays on its volume.
- **Retiring the classic editor** cannot be undone from a deployed build. Mitigation: E23's rescue download; the old code is in git history.
- **Hub registry prune:** a service missing from `SERVICE_REGISTRY` loses its key on every hub restart; both composes declare it (5.2, 5.3) and the deploy-check test pins the URI.
- **Map payload size:** the cap and the nginx cap are configuration, tested at the boundary (E6). A real map over the default cap is a config change.
- **A last-write loss is impossible by design (D1) but a stale editor is annoying;** the draft (D8) keeps its work.
- **Front proxy and certificate** are the owner's to deploy; the plan edits the front-proxy file and `ssl-cert.md` in the DSL repo (files only, nothing live) and lists the real-host steps.
- **Rollback of the working copy:** restore `working-copy.prev.json`; the audit file shows who saved what.

## Plan amendments

### A1 — 2026-12-25 — Phase 1, 1.2: the app is not built with createExpressService
Original: "`src/app.ts` and `src/index.ts` with `/health` through `createExpressService`" (and the Edit-map note "copying the shape of scrum-poker-server").
What changed: `src/app.ts` builds a plain Express app by hand; `src/index.ts` listens with `http.createServer`. Why: `createExpressService` parses every JSON body at 1 MiB before any route runs (a map PUT is far larger: E6) and answers CORS for a localhost origin with credentials (GATE-03 needs no CORS headers at all). Wider impact: the security headers the helper adds through helmet are replaced by the three this app sets (`nosniff`, `no-referrer`, `no-store`) plus nginx's `security-headers.conf` on the edge; the server package needs no `helmet` or `cors` dependency. Minor: same goal, same files.
Also in Phase 1: `GET /health` reports `degraded` / `roles: locked` (still 200) when the roles file is unreadable, so an operator sees the lock that makes writes answer 503.
Also: `.gitignore` gains the server's data folder (`apps/shattered-maps-server/data/*`, `.gitkeep` kept), a file the Edit map did not list.

### A2 — 2026-12-25 — Phase 3: files and a command the Edit map did not list
Original: Phase 3 names `validators.ts`, `change-classifier.ts`, `map-store.ts`, `audit-log.ts`, routes "in `src/app.ts`", `cli/import-map.ts`, and tests in `app.test.ts`.
What changed (minor, same intent):
- The routes live in `src/map-routes.ts` (`registerMapRoutes`, called from `app.ts`) and the size handling in `src/body.ts`, to keep `app.ts` small; the route tests are `map-routes.test.ts`, not `app.test.ts`.
- `cli/import-map.ts` has a process entry `cli/import-map-bin.ts` (package script `import-map`), the same split as `grant-role`.
- Test support: `src/fixtures/working-copy.golden.json` and `src/testing/map-fixture.ts` (excluded from the build with the rest of `src/testing/`); `startFixture` gained `realClock`.
- Order of the PUT checks: the declared-`Content-Length` 413 comes BEFORE the account check (the plan listed body cap first, then account; this keeps the Phase 5.7 anonymous-oversize check meaningful), and the error handler sends `Connection: close` with a 413.
- The jest config maps `@shatteredarchive/merc-area` to its source: the core barrel re-exports the Merc exporter, whose built output is ESM (same mapping as `apps/shattered-maps-client/jest.config.cjs`).
Wider impact: none outside `apps/shattered-maps-server`; `.annotated` lists the new files.

### A3 — 2026-12-25 — Phase 4: flag routes in their own module, with their own lock
Original: routes "in `src/app.ts`", flag storage using "the same mutex" as the map; tests in `app.test.ts`.
What changed (minor): the routes are `src/flag-routes.ts` (registered from `app.ts`), tests `flag-routes.test.ts` and `flag-store.test.ts`. `FlagStore` has its own lock: a flag only READS the working copy to check its target exists, so the map and flag files never need one atomic step. Added a global bound (2000 open, `queue-full`), closed flags kept to the newest 1000, a `?status=` filter on the list, and `notFound` in `errors.ts`. The default clock moved into `createApp` (route modules take `now` as required). The flag response never carries an account id (`by` is a username, `mine` marks the caller's own).
Wider impact: none outside `apps/shattered-maps-server`; the editor (Phase 7) reads `canReview` from the list answer.

### A4 — 2026-12-25 — Phase 5: where the deploy guard lives, and what the image and edge contain
Original: the deploy check as `deploy/scripts/check-map-editor-deploy.test.mjs`; Dockerfile "copy of scrum-poker-server.Dockerfile".
What changed (minor): the guard is `scripts/check-map-editor-deploy.test.mjs` and is listed in the root `test:guards` script (every other guard test lives in `scripts/` and runs from there; `deploy/scripts/` holds host scripts only). The Dockerfile differs from the scrum-poker one in four ways: it builds `merc-area` then the core before the server (E30), its build stage names the scrum-poker-server manifest (it copies its own whole), the runtime sets `DATA_DIR=/data` and runs as `node`. Extras: `apps/shattered-maps-server/secrets/.gitkeep` (the key folder exists, the key is git-ignored), `TRUST_PROXY=2` in the production compose (front proxy plus edge), a compose healthcheck against `/health`, a loopback publish of 22000 in the dev compose only, gzip for JSON on the editor host, `.ai-context` lines in `deploy/nginx/` and `deploy/nginx/includes/`, and doc lines in `docs/deploy.md`, `docs/agent/services-map.md`, `docs/agent/auth-service.md` (`docs/auth-server.md` names no per-service list, so it is unchanged).
Wider impact: the edge nginx container was recreated once on the dev stack (the template is rendered at start); nothing else.

### A5 — 2026-12-25 — Phase 6: what stayed, what else went
Original: delete `ClassicApp.tsx`, `components/`, `pages/`, `render/`, `state/`, `types.ts`, `App.css` and tests; `seed_data/mapdoc.json` "if nothing reads it"; the unused `styles/` files.
What changed (minor, from the import-graph script of 6.1): `types.ts` STAYS (`neutral/adapter.ts` imports its DslMapper document type), as do `testing/fixtures.ts` and `seed_data/mapdoc.json` (`neutral/adapter.test.ts` reads it); `styles/_neutral-controls.scss` stays (a partial the neutral modules `@use`, which the script cannot see). Also removed: `index.css`, `assets/react.svg`, `styles/_variables.scss`, `layout.scss`, `renderer.scss`; the `@state` and `@components` aliases in `tsconfig.json`, `jest.config.cjs` and `vite.config.ts` (nothing under `neutral/` used them); the "Classic editor" link of `FileBar` and its style; the lint script's `--max-warnings=5` became `0` (the five warnings and the eleven `eslint-disable` files were all in retired code). The notice also stores a dismissal flag (`shatteredmaps.legacy.dismissed`), so it is shown once; the Edit map did not list `legacyNotice.test.ts` and `LegacyNotice.test.tsx` separately.
Wider impact: `docs/shattered-maps/app.md` lost its classic-only sections (type fixes, warnings, quirks, hexagon pages, classic tests) for one "retired" section; `schema.md` notes that the Mapper's copies of the renderer maths are gone; `user-guide.md` and `src/.ai-context` updated. No other package imported anything from the deleted files (searched the repo).

### A6 — 2026-12-25 — Phase 7: names, files and one pulled-forward gate
Original plan: actions `service-loaded` / `service-saved`, state `serviceRevision` and `dirty`; tests `NeutralApp.service.test.tsx` and a copied golden fixture; the review panel's gating in Phase 8.
What changed (minor, no contract moved): (1) the actions are `service-sync` (replace audited, log and seed record from a load or a restored draft) and `service-revision` (a save succeeded); `dirty` is not stored, it is "the audited file, log or seed record is no longer the object the server last had" (the reducer keeps them untouched when nothing changed). (2) Extra files: `service/permissions.ts` (wording and which `whoami.can` answer each action waits for), `service/ServiceGate.tsx`, `styles/ServiceGate.module.scss`, `testing/serviceFakes.ts`. (3) The end-to-end editor tests live in `service/ServiceGate.test.tsx` (the gate is the entry point) plus `serviceState.test.tsx` for the hooks; there is no `NeutralApp.service.test.tsx`. (4) The client's tests read the server's `src/fixtures/working-copy.golden.json` directly instead of a copy, so the two cannot drift (E15). (5) Pulled forward from Phase 8: the review panel and the layout panels are switched off as one with a `<fieldset disabled>` and the reason is said once above them (audited view needs `edit`, candidates view needs `accept`); Phase 8 adds the flag and create controls on top. (6) The provider's guard depends on `who` and the bridge keeps its baseline in state mirrored to refs, because the project's lint (`react-hooks/refs`) refuses reading or writing a ref during render.
Why: smaller seams, and the gate is where every behaviour can be driven. Wider impact: none outside the Mapper; the server is unchanged.
UI check: the dev server's shared map is empty until the owner loads the first one (a host step), so the Playwright page is handed the server's golden copy for `GET /api/map` only; `whoami`, the static files and the edge are real. Nothing was written to the dev server's data.

### A7 — 2026-12-25 — Phase 8: files, the empty map, and how the UI check was done
Original plan: `FlagPanel`, `FlagQueue`, `CreatePanel`; tests `FlagPanel.test.tsx`, `FlagQueue.test.tsx`, `CreatePanel.test.tsx` (hidden below builder, E16 client-side caps), `create.test.ts` with the entries "classified added by the server's classifier using a shared fixture"; UI shots with the real accounts.
What changed (minor, no contract moved): (1) extra files: `neutral/service/flagTargets.ts` (+ test), `testing/renderEditor.tsx` (the Mapper in service mode with a scripted server and a chosen starting place), the `create-entry` reducer action and its row in `permissions.ts` (needs `create`), `styles/{FlagPanel,FlagQueue,CreatePanel}.module.scss`. (2) `CreatePanel` is also rendered on an EMPTY shared map: the side column is not drawn there, so without it a builder could never create the first continent. (3) The "added by the server's classifier" check is made on the client by comparing ids: every created id is new, and nothing existing changes except the starting room's `exits` for an exit; the server's own classifier tests (Phase 3) prove that a new id is `added` and a changed room is `modified`. The client does not import the server's classifier (different package, ESM `.js` specifiers). (4) The review panel and layout panels were already switched off as one in Phase 7 (A6); Phase 8 adds the flag and create panels beside them. (5) The UI shots were taken on the dev stack with the server's answers for `/api/whoami`, `/api/map` and `/api/flags` scripted in the page (Playwright `route`), because the service key and the role rows are the owner's host step (5.8): they show how the editor looks and acts for a trusted account and a builder, not the server's behaviour. The real signed-in shots are the new box 8.5a. A headless browser cannot photograph an open select popup or an overlay scrollbar, so E32 is proven by assertions: the select, the queue list and the fields have `color-scheme: dark`, a focused field has an outline, and a long queue is scrollable (scrollHeight above clientHeight).
Why: smaller seams, no first-continent dead end, honest labelling of what the shots prove. Wider impact: none outside the Mapper.

### A8 — 2026-12-25 — Phase 9: what the front-proxy change also needed
Original plan: one `map-editor` server block in `shattered_archive.site`, the `ssl-cert.md` member list, certbot command, pre-flight loop and a dated paragraph, and the "Real host" steps.
What changed (minor, no contract moved; every file is one the owner named or the same lineage's own documentation): (1) the block carries `client_max_body_size 48m` and `proxy_read_timeout 120s`: the front proxy sets no body limit anywhere, so nginx's built-in 1m default would have stopped a save of the whole shared map with an HTML 413 before the docker edge's 48m allowance (E6) was reached. It is the only directive the block has that the auth block does not. (2) `ssl-cert.md` has a second place that lists the same hosts, the "ONE command" alternative (`shatteredarchive-all`): the name is added to both its pre-flight loop and its `-d` list, so that section stays consistent with itself. That section was already out of date before this change (it lacks `soulsteel` and `simulacrum`, and says 20 names where it lists 17); it is left as it was apart from the one name. (3) `C:\Projects\DSL\nginx\TRAFFIC-FLOW.md` repeats the lineage's member list and its certbot command: the member sentence now names `map-editor`, and the command gained `simulacrum` (it was already missing from this copy, and re-issuing from it would have dropped that name) and `map-editor`. (4) The HTTP (port 80) block needs nothing: it already redirects `*.shatteredarchive.dev`. (5) The deploy guard test is `scripts/check-map-editor-deploy.test.mjs` (the plan said `deploy/scripts/`).
Why: a save larger than 1 MB failing at the first hop; a documented command that would silently drop a live name. Wider impact: none on the production host until the owner runs the real-host steps.

### A9 — 2026-12-25 — Phase 10: showcase shots, two small corrections
Original plan: four showcase shots named `showcase_01_anonymous-view`, `showcase_02_trusted-arrange-save`, `showcase_03_flag-and-queue`, `showcase_04_builder-create`, deferred with 5.8 if signed-in shots could not be taken.
What changed (minor, no contract moved): (1) The signed-in shots could not be taken for real (no service key or role rows on the dev stack, step 5.8), so all four were taken with the server's answers for `/api/whoami`, `/api/map` and `/api/flags` scripted in the page (`map-editor-showcase.mjs`), exactly as the Phase 7 and 8 shots were. They show the real, rebuilt editor page for each account kind; they do not show the server's behaviour. New box 10.4a keeps the real shots as owner-dependent work. (2) Shot 2 is named `showcase_02_trusted-edit-save`: it shows a trusted account changing a room and the unsaved-changes state before Save to server, not dragging an area on the map (a pointer drag does not photograph as a clear state). Arrange itself is proven by the `NeutralApp` and `ServiceGate` tests. (3) Coverage review found one unreachable branch of mine in `NeutralApp.tsx`: the reason line showed `reviewReason ?? editReason`, but `reviewReason` is the edit reason in the audited view and the accept reason in the candidates view, and accept needs builder, which also has edit, so `editReason` can never be the only one set. It now shows `reviewReason`. (4) A new `ReviewPanel.test.tsx` pins which rooms the link editor may point at (the open subzone's rooms, none at the world picture).
Why: honest labelling of what the shots prove, and no dead branches. Wider impact: none.

## Progress log
- 2026-12-25: Phase 10 done except 10.4a (real signed-in showcase shots, wait on 5.8): server 280 tests / 17 suites, Mapper 605 tests / 34 suites, typecheck, lint (0 warnings), both builds, `check:manifests`, `test:guards` 358/358, both compose files valid; doc-impact 0 unresolved; four showcase shots; After diagrams in `map-editor-server.md`. Deviations in A9. Plan complete except the owner-dependent boxes (5.8, 7.6, 8.5a, 10.4a) and the owner's sign-off.
- 2026-12-25: Phase 9 done: the `map-editor.shatteredarchive.dev` block in the DSL repo's `nginx/shattered_archive.site` (same shape as the auth block, same shared certificate, plus a 48m body limit), `ssl-cert.md` and `TRAFFIC-FLOW.md` updated (seven-name `-d` list, dated paragraph, pre-flight), the production steps written in `docs/shattered-maps/map-editor-server.md`; the `-d` names equal the blocks that use the lineage; deploy guard 15/15; both composes `config -q` clean; no local nginx, so the block was compared directive by directive with the auth block. Deviations in A8.
- 2026-12-25: Phase 8 done except 8.5a (real signed-in shots, wait on 5.8): `neutral/create.ts` (five pure builders), flag calls and the flag list in the bridge, `FlagPanel`, `FlagQueue`, `CreatePanel`; Mapper 603 tests / 33 suites, lint 0 warnings, typecheck and build OK, 100% coverage (statements, branches, functions, lines) of every new file. Deviations in A7.
- 2026-12-25: Phase 7 done except 7.6's signed-in shots (wait on 5.8): the Mapper probes the origin, loads the shared map, shows the account and revision, enables only what `whoami.can` says, saves with the base revision, keeps unsaved work as a draft; the plain `maps.` host is unchanged (checked in the browser: no account bar, no sign-in); Mapper 484 tests / 28 suites, lint 0 warnings, typecheck and build OK, 100% coverage of the new files. Deviations in A6.
- 2026-12-25: Phase 6 done: the classic editor is gone (43 unreached files removed, 7 classic test suites with them), every address opens the neutral app, `LegacyNotice` offers a download of `dslmapper.autosave` and never deletes it; Mapper 372 tests / 23 suites, lint 0 warnings, one JS chunk in the build; dev-stack shot checked. Deviations in A5.
- 2026-12-25: Phase 5 done except 5.8: image, both composes, both nginx trees, hosts scripts, deploy guard (15 tests, whole `test:guards` 358/358). Server built and running on the dev stack (healthy), edge recreated, anonymous API checks passed over loopback and over the edge (HTTP and HTTPS). 5.8 (service key, role rows, signed-in checks) waits on the owner. Deviations in A4.
- 2026-12-25: Phase 4 done: flags (`GET/POST /api/flags`, `POST /api/flags/:id/resolve`), bounded store; 280 tests / 17 suites, 100% coverage of the new files. Deviations in A3. A test that created a second fixture without stopping the first left the run hanging; fixed in the test, not a server fault.
- 2026-12-25: Phase 3 done: working copy (`GET`/`PUT /api/map`), strict readers, id-based change classifier, atomic store with `.prev`, audit log, `import-map` host command; 243 tests / 15 suites, 100% coverage of the new files. Deviations in A2. Two defects found in my own tests (a link must sit in its room's exit slot; the validator's reason count) were test mistakes, not server bugs.
- 2026-12-25: Phase 2 done: sign-in (/api/sso/start, callback, logout), cookie, introspect-only account resolver with four answers, same-origin guard, whoami, grant-role host command; 108 tests, 100% statement and branch coverage of the new files. Test support lives in `src/testing/` (excluded from the build; not in the Edit map).

- 2026-12-25: plan written against `522b0ef2`; item still in `proposed/`.
- 2026-12-25: activated (moved to `active/`, `state: active`). Baseline: Mapper 417/417 green.
- 2026-12-25: Phase 1 done: `apps/shattered-maps-server` (config, permissions, role store, errors, app with /health), 50 tests, full branch coverage except the bootstrap `index.ts`; workspace wiring (test project lists, root scripts, ports doc, lockfile importer, the manifest COPY line in all 16 Dockerfiles, `check-workspace-manifests` OK); docs and indexes. Deviation: A1.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/shattered-maps/...) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
