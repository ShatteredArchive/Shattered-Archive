# Tech plan: Room images for the DSL map

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ b061fee4 · Date: 2026-12-27
Standards: docs/standards/typescript.md, scss.md, csharp.md ("Calling another service" added with this plan)  ·  Data classification: personal
Edge-case catalog: api-response-caching, service-permission-gates, pointer-interaction, overlay-layout, theming-dark-mode,
local-only-features, shared-workspace-packages, optional-services, source-imports, world-map-identity, react-component-tests  ·
Classifiers added (user-approved): MAPID-23, APICACHE-03

## Goal

Every room of the DSL map can have an approved still image or 360 view, made by a local one-room pipeline that a batch runner
repeats over the map, cities first; the web game client shows it (or says there is none), the map editor shows, changes and
approves it, and approved images reach production without redeploying the C# site.

## Out of scope

Mobile viewer (later item). Images of creatures, items or characters, video, sound. Changing room text or layout. The Simulacrum
world. Hosted image generation.

## How the pieces fit

| Piece | Where | Job |
|---|---|---|
| `room-images-core` | `services/room-images-core` (new) | Contract types and validators, prompt building, source hash, room order. No I/O |
| `room-image-server` | `apps/room-image-server` (new, port 23000) | Stores image files (named by content hash) and records; staged, approved, released |
| `room-image-pipeline` | `apps/room-image-pipeline` (new CLI) | `room <id>` does one room; `batch` repeats it over the map |
| `room-view` | `services/room-view` (new React package) | The viewer used by the game client and the map editor |
| C# image API | `DSL` repo | The only route a player's client uses; fetches from the image server and caches |
| Editor routes | `apps/shattered-maps-server` | Browser to image server, gated by the editor's roles |

Contract (version 1, owned by `room-images-core`, mirrored in C# and checked by shared fixture files):
`GET /v1/rooms/{roomId}` → `{contract:1, roomId, images:[{kind:"still"|"pano"|"views", files:[{dir?, hash, type, width, height}], status, stale}]}`;
`GET /v1/files/{hash}` → bytes. A file never changes under its name, so it is cached for ever; the room answer is short-lived with an ETag.

**Choices made by this plan, for the owner to overrule:**
- The production image server has no public hostname. The push from the dev PC goes through an SSH tunnel to its loopback port,
  and every write is also signed.
- The map editor's **Publish** button marks the approved images as the released set; a separate `push` command sends that set
  to production. Publishing images is its own route, so an image-only change does not need a map change.
- One image per room, even where rooms share a description.

## Workflows (before and after)

### W1 — Making room images        changed by: Phases 2-6
Before  (no workflow exists; the map data is only served: `WorldMapController.cs:31-39`)
```mermaid
flowchart TD
  A["Published map files"] --> B["C# site serves text and exits"]
```
After
```mermaid
flowchart TD
  M["Published map files"] --> Q["NEW batch: order rooms, cities first"]
  E["NEW editor regenerate request"] --> Q
  Q --> P["NEW one-room pipeline: prompt from text, exits and neighbour images"]
  P --> C["NEW upgraded ComfyUI"]
  C --> S["NEW image server: stored as staged"]
  S -->|"failure"| Q
```

### W2 — A player looks at their room        changed by: Phases 7, 8
Before  (`useWorldMap.ts:310` gives the position, `MainContainer.tsx:557` opens the map)
```mermaid
flowchart TD
  P["Position service places the room"] --> W["Map window"] --> D["Description popup"]
```
After
```mermaid
sequenceDiagram
  participant V as NEW room viewer
  participant C as NEW C# image API
  participant I as NEW image server
  V->>C: images of the room, If-None-Match
  C->>I: signed request on a cache miss
  I-->>C: released images or none
  C-->>V: 200, 304 or 503
  V->>C: image file by hash
```

### W3 — An editor works on a room        changed by: Phase 9
Before  (`NeutralApp.tsx:252-260`)
```mermaid
flowchart TD
  S["Select a room"] --> R["Room panel: exits and links"]
```
After
```mermaid
flowchart TD
  S["Select a room"] --> R["Room panel: exits and links"]
  S --> V["NEW viewport panel with the shared viewer"]
  V --> U["NEW upload, drop or ask to regenerate"]
  V --> A["NEW approve a version"]
```

### W4 — Publishing        changed by: Phase 10
Before  (`world-routes.ts:276-340`)
```mermaid
flowchart TD
  P["Publish button"] --> W["Map slices written"] --> G["Owner commits and deploys the DSL repo"]
```
After
```mermaid
flowchart TD
  P["CHANGED Publish button"] --> W["Map slices written when the map changed"]
  P --> R["NEW approved images become the released set"]
  W --> G["Owner commits and deploys the DSL repo"]
  R --> X["NEW push command through an SSH tunnel"]
  X --> I["NEW production image server"]
```

## Standards applied

- TypeScript: kebab-case server modules, camelCase/PascalCase in the Mapper; hand-written validators, body caps, strict ids;
  `AbortSignal` on every fetch; retry with backoff clamped at 10 minutes; signed service assertions; co-located tests.
- SCSS: one module per component, `color-scheme: dark`, palette variables, `var(--sa-ui-*, fallback)` in the game client.
- C#: thin controller, logic in `Server.Dsl/AgentApi`, xunit, fake HTTP handler, "Calling another service".

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `Shattered-AI/docker-compose.yml` | 76 | `ghcr.io/jemeyer/comfyui:latest@sha256` | Newer pinned ComfyUI | 1 |
| `Shattered-AI/docker-compose.cuda.yml` | comfyui service | `comfyui:` | Same change (the two must agree) | 1 |
| `docs/shattered-maps/room-images-trials.md` | new | - | Trial results and the chosen methods, with the alternatives and how to use them | 2 |
| `services/room-images-core/**` | new | - | Contract, validators, prompts, source hash, order | 3 |
| `apps/room-image-server/**` | new | - | Store, reads, writes, auth, release, requests queue | 4 |
| `apps/room-image-pipeline/**` | new | - | `room` and `batch` commands | 5, 6 |
| `deploy/*.Dockerfile` | manifest COPY blocks | `COPY apps/web-server/package.json` | New projects' manifests | 3, 4, 5, 8 |
| `deploy/room-image-server.Dockerfile` | new | - | Pinned Node image | 4 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | 914 | `shattered-maps-server:` | Add the image server beside it (staged visible) | 4 |
| `docs/ports.md` | 27-30, 95 | `Next free: 23000/23080` | Record port 23000 | 4 |
| `DSL/Server/Server.Dsl/AgentApi/RoomImages.cs` | new | - | Fetch, cache, conditional answers | 7 |
| `DSL/Server/Server.Web.Public/Views/Admin/RoomImageCache.cshtml`, `Controllers/AdminController.cs` | 22, 213 | `[AuthorizeAdmin]` | Cache status and purge page | 7 |
| `DSL/Server/Server.Dsl/AgentApi/RoomImageCache.cs` | new | - | Cache limits, eviction, cleanup, status | 7 |
| `DSL/Server/Server.Web.Public/Controllers/WorldMapController.cs` | 18-41 | `[Route("api/world-map")]` | New controller beside it: `room/{id}/images`, `images/{hash}` | 7 |
| `DSL/Server/Server.Web.Public/Program.cs` | 157 | `AddHttpClient("auth-hub"` | Add the image HTTP client | 7 |
| `DSL/Server/docker-compose.yml`, `docker-compose-prod.yml` | environment | `AuthHub__BaseUrl` | `ROOM_IMAGES_URL` and the network | 7, 10 |
| `services/room-view/**` | new | - | Viewer for still and 360 | 8 |
| `apps/game-client/src/features/roomImages/**` | new | - | API client, current-room hook | 8 |
| `apps/game-client/src/components/RoomImageWindow.tsx` | new | pattern `MapRoomModal.tsx:59-126` | Viewer modal | 8 |
| `apps/game-client/src/pages/MainContainer.tsx` | 273, 429, 557 | `useRememberedOpen('map')` | Open state, menu hook, lazy mount | 8 |
| `apps/game-client/src/components/MainMenuBar.tsx` | 28, 57, 227 | `onOpenMap && (` | Menu entry | 8 |
| `apps/shattered-maps-server/src/image-routes.ts` | new | pattern `world-routes.ts:140` (`whoMay`) | Proxy reads and writes to the image server | 9 |
| `apps/shattered-maps-server/src/app.ts` | 77-79 | `registerWorldRoutes(app` | Register the image routes | 9 |
| `apps/shattered-maps-server/src/permissions.ts` | 10, 24 | `export type Action` | `image-edit` (trusted), `image-approve` (builder) | 9 |
| `apps/shattered-maps-server/src/config.ts` | 91 | `dslWorldMapDir` | `ROOM_IMAGES_URL`, key path | 9 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.tsx` | 252-260 | `<RoomPanel` | Add the viewport panel | 9 |
| `apps/shattered-maps-client/src/neutral/components/RoomImagePanel.tsx` | new | - | Viewport and image controls | 9 |
| `deploy/nginx/edge-subdomains.conf` | 733-741 | `location ~ ^/api/worlds/(dsl\|sandbox)/map$` | A second exact location for image upload size | 9 |
| `apps/shattered-maps-server/src/world-routes.ts` | 276 | `/api/worlds/:world/publish` | New `publish-images` route beside it | 10 |
| `deploy/docker-compose.yml` | 506 | `shattered-maps-server:` | Production image server, loopback port, `sa-shared` alias | 10 |
| `docs/shattered-maps/room-images.md` | new | - | Developer and user doc | 3-10 |
| `docs/shattered-maps/{map-editor-server,app,surfaces}.md`, `docs/game-client.md`, `docs/ports.md`, folder `.ai-context` / `.annotated` | - | - | Updated with the behaviour | 8-11 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | APICACHE-01 | C# caches image answers; the site keys by path | Origin and `If-None-Match` are honoured on repeats; nothing query-dependent is cached by path | 7: two requests, two origins |
| E2 | GATE-01 | Editor image writes | Server decides by role; anonymous and low tiers change nothing | 9 |
| E3 | GATE-02 | Two editors change one room's images | Each write carries the room record's revision; stale is 409 | 4, 9 |
| E4 | GATE-03 | Cookie-authenticated uploads | Same-origin check and custom header apply to the new routes | 9 |
| E5 | GATE-04 | Room id or hash from a URL builds a path | Strict pattern before any path; hash is 64 hex | 4: hostile id table |
| E6 | POINTER-01, 02, 06, 08 | Drag to look around | Capture after slop, exact deltas, no text selection, keys only when focused | 8 |
| E7 | POINTER-03 | Wheel zoom in the viewer | Non-passive listener, page does not scroll | 8 |
| E8 | OVERLAY-01, 02 | Viewer modal and editor panel | Controls reachable at the smallest size; portal sets its own styles | 8, 9 |
| E9 | TH-01, 02, 03 | New modal and panel | Themed scrollbars, inputs and all states | 8, 9 |
| E10 | LOCAL-02, 04 | "Staged visible" is dev only | Flag set only in dev compose; a guard test fails if production sets it | 4, 10 |
| E11 | LOCAL-03 | Four new workspace projects | Every Dockerfile copies the manifests; lockfile refreshed | 3, 4, 5, 8 |
| E12 | WSPKG-01 | Core used by Node and Vite | Format and build order fit both | 3, 8 |
| E13 | OPTSVC-01, 02 | No image server configured | C# routes answer 404, viewer says none, editor panel says it is off; builds need nothing new | 7, 9 |
| E14 | SRCIMP-01 | Upload and push store what another side sends | Type by magic bytes, size and count caps, hash checked, all-or-nothing | 4, 10 |
| E15 | MAPID-02 | The location is ambiguous or not exact | The viewer says it is unsure and lets the player pick; never shows one as certain | 8 |
| E16 | MAPID-16 | Batch or regenerate after approval | An approved or released image is never replaced; new output is a new staged version | 4, 6 |
| E17 | MAPID-17 | The viewer asks the server about a room | Only the room shown is asked for, never a history or neighbour list of the player; logs hold the route pattern | 7, 8 |
| E18 | MAPID-23 | Room merged (`aliasOf`) or text/exits changed | Images follow the survivor; a changed source hash marks them stale, still shown | 3, 10 |
| E19 | - | Room with no description | Prompt from title, sector and neighbours; with only a title it is skipped and listed | 3, 5 |
| E20 | - | Batch stopped, crashed or ComfyUI down | Resumes from the journal, no duplicate work, backoff and give-up as the standard says | 6 |
| E21 | - | Image server down | C# serves cache else 503; viewer says "unavailable", not "none" | 7, 8 |
| E22 | APICACHE-03 | Release replaced while a player has the old answer | Old files are kept until the next release after, so a cached answer still resolves | 4 |
| E23 | - | Nonce replay or altered upload | A used nonce is refused; content must match its hash | 4 |
| E24 | - | ComfyUI upgrade breaks other users | Baseline recorded before, re-run after, old digest restores | 1 |
| E25 | - | The C# image cache fills the disk, keeps withdrawn images or holds a half-written file | Size cap with oldest-used eviction; files no release names are removed; written beside and renamed; hash checked on write; an unwritable cache still serves from the image server | 7 |

Classifiers not applicable: APICACHE-02 (no cached fragments). POINTER-04, 05, 07, 09 (no redraw from new item sets, no placing
drag, no transformed stage: the 360 view redraws a canvas). OVERLAY-03 (nothing opens by itself), OVERLAY-04 (no text field in
the viewer). TH-04 to TH-12 (no new theme, token layer or theme switch). LOCAL-01 (no build-time feature flag), LOCAL-05 and 06
(no machine addresses or names in paths; enforced by review). GATE and SRCIMP beyond the listed: none. MAPID-01, 03-15, 18-22
(no mapping, routing or discovery logic). RTEST-01, 02 apply as test-writing rules in Phases 8 and 9 (assert roles and text).

## Verification toolbox

- TS: `pnpm --filter <pkg> build`, `typecheck` (game-client has none: `pnpm -w exec tsc -p apps/game-client/tsconfig.json --noEmit`),
  `test` (`--runInBand`), coverage with `test -- --coverage`; `pnpm lint`.
- C#: `dotnet build -c Release Server/Server.Web.Public`, `dotnet test Server/Server.Dsl.Tests`.
- Workspace: `pnpm install --frozen-lockfile`, `node scripts/check-workspace-manifests.mjs`.
- Docs: `node scripts/check-doc-impact.mjs .ai-plans/active/<slug>`.
- UI: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against the running stack.
- C# live check: `Server/deploy-local.ps1`, then request the routes.

## Phases

### [x] Phase 1 — A ComfyUI that runs the newer models
Goal:        the existing ComfyUI service is new enough for Z-Image Turbo and FLUX.2 klein and its current users still work
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 (amended: see A2) Baseline with the current container: save the node list (`/object_info`), custom node list, one Shattered Story SDXL and
      one Flux workflow run, one MCP `generate_image` run. Kept under the item folder as counts and results only
- [x] 1.2 (amended: see A1) Pick the image: the newest `ghcr.io/jemeyer/comfyui` digest if its ComfyUI runs both models; if it does not, stop and ask
      (own pinned Dockerfile or another image)
- [x] 1.3 (amended: see A1) `Shattered-AI/docker-compose.yml:76` and the cuda twin: new digest with the version in a comment; old digest noted for rollback
- [x] 1.4 Model files (Z-Image Turbo, its text encoder and VAE; FLUX.2 klein 4B and its parts) into `assets/comfyui/models`,
      after the owner approves the download list, sizes and licences
- [x] 1.5 Tests: None - configuration; the baseline re-run is the check (E24)
- [x] 1.6 Docs: `Shattered-AI/doc/stack-management.md` and its index files; rollback steps

Sign-off
- [x] 1.S (2026-12-27) Baseline re-run matches, one image from each new model, recorded in test-results.md

State on exit: both new models generate by hand; nothing in ShatteredArchive has changed

### [ ] Phase 2 — Trials: style, continuity, 360
Goal:        the model, style text, continuity method and 360 method are chosen from real images and written down
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 (amended: see A3) `apps/room-image-pipeline/trials/` scripts that call ComfyUI for a fixed set: 6 connected rooms in each of Althainia,
      Arkane and Verminasia (public map text), fixed seeds
- [x] 2.2 Model and style: both models over the set with one shared style paragraph
- [ ] 2.3 Continuity: (a) neighbour descriptions in the prompt, (b) a neighbour image as reference or edit input, (c) both; each
      judged on whether the exit's destination is recognisable
- [ ] 2.4 360: (a) equirectangular panorama with seam repair, (b) four or six facing views, (c) stitched overlapping views; each
      judged in a viewer test page for seams, distortion and time per room
- [ ] 2.5 Tests: None - trial scripts, not product code
- [ ] 2.6 Docs: `docs/shattered-maps/room-images-trials.md`: every method, its result, how to run it again, why the pick (the
      owner asked for this so the choice can be revisited)

Sign-off
- [ ] 2.S The owner has picked model, style, continuity and 360 method; picks recorded; any change to later phases added as an amendment

State on exit: decisions made; no product code

### [ ] Phase 3 — The shared contract, prompts and order
Goal:        one tested package says what an image record is, what prompt a room gets and in which order rooms are done
Depends on:  Phase 2
Workflow:    W1

Work
- [ ] 3.1 `services/room-images-core` (module format as `shattered-maps-core`): contract types, hand-written validators, JSON
      fixtures that C# will also read
- [ ] 3.2 `prompt.ts`: style paragraph + title, description, sector, exits with what lies beyond (the chosen method); strips game
      colour codes
- [ ] 3.3 `source-hash.ts` over title, description and exit targets; `alias.ts` to the surviving room
- [ ] 3.4 `order.ts`: cities (the three named, then kingdom-flagged areas, then clan halls, then the rest); inside a zone,
      breadth first from one anchor room so most rooms have a finished neighbour; loops and unreachable rooms handled
- [ ] 3.5 Tests: validators (bad id, hash, kind, extra field), prompt (no description, colour codes, unknown exit), hash
      changes, alias chain and cycle, order is stable and visits every room once (E18, E19)
- [ ] 3.6 Workspace: manifests in every Dockerfile, lockfile (E11, E12)
- [ ] 3.7 Docs and indexes: package `.ai-context`; contract section of `docs/shattered-maps/room-images.md`

Sign-off
- [ ] 3.S Exit gate recorded: build · typecheck · lint · tests · coverage · manifests check · doc-impact

State on exit: library only; nothing uses it

### [ ] Phase 4 — The image server
Goal:        images can be stored, listed, approved and released over an authenticated API, locally in docker
Depends on:  Phase 3
Workflow:    W1

Work
- [ ] 4.1 `apps/room-image-server`: express app in the shape of `shattered-maps-server/src/app.ts:39-97`; files on a mounted
      volume named by SHA-256; one JSON record per room with a revision; atomic writes
- [ ] 4.2 Reads `GET /v1/rooms/{id}`, `GET /v1/files/{hash}` with ETag; released only, or staged too when `SERVE_STAGED=true`
- [ ] 4.3 Writes: add version (staged), approve, reject, delete staged, release, record and list regenerate requests
- [ ] 4.4 Auth: verify Ed25519 assertions (`verifyAssertion` moved to `services-server` from
      `auth-server/src/crypto-primitives.ts:158`); a table of which service may call which route; used nonces refused on writes
- [ ] 4.5 `deploy/room-image-server.Dockerfile`, dev compose entry (`SERVE_STAGED=true`, data folder mounted, loopback port), `docs/ports.md`
- [ ] 4.6 Tests: every route with good and bad auth, hostile ids, wrong magic bytes, oversize, stale revision, approved never
      overwritten, release keeps the previous files (E3, E5, E14, E16, E22, E23); guard test that no production file sets
      `SERVE_STAGED` (E10)
- [ ] 4.7 API check: add, approve, release and read one image against the dev container; repeat read with `If-None-Match` gives 304
- [ ] 4.8 Docs and indexes

Sign-off
- [ ] 4.S Exit gate recorded

State on exit: the server runs locally and is empty; nothing calls it

### [ ] Phase 5 — One room, end to end
Goal:        `room-image-pipeline room <id>` puts a staged image set for that room into the server
Depends on:  Phase 4
Workflow:    W1

Work
- [ ] 5.1 Read the room and its neighbours from the published slice folder (the reader used by
      `shattered-maps-server/src/sources/dsl-folder.ts`)
- [ ] 5.2 ComfyUI client and the graphs chosen in Phase 2 (still and 360), shaped after
      `Shattered-Story/packages/story-engine/src/images.ts:83`; queue, poll, fetch, timeout, `AbortSignal`
- [ ] 5.3 Pass finished neighbour images in (the continuity method); convert to the delivery format (WebP; declare the converter
      dependency and check whether it needs a build approval)
- [ ] 5.4 Sign and upload as staged with seed, model, prompt and source hash
- [ ] 5.5 Tests with a fake ComfyUI and fake server: graph per kind, neighbour missing, ComfyUI error, timeout, abort, nothing
      stored on failure (E19)
- [ ] 5.6 Live run on three connected rooms (owner's go: uses the GPU); images looked at
- [ ] 5.7 Docs and indexes

Sign-off
- [ ] 5.S Exit gate recorded

State on exit: single rooms work from the command line

### [ ] Phase 6 — The batch over all rooms
Goal:        `room-image-pipeline batch` works through the map in order and can be stopped and resumed at any time
Depends on:  Phase 5
Workflow:    W1

Work
- [ ] 6.1 `batch.ts` wraps the one-room function: order from Phase 3, options `--zone`, `--limit`, `--kind`, `--dry-run`
- [ ] 6.2 Journal file (JSON lines): done, failed, skipped with reason; regenerate requests from the server go first
- [ ] 6.3 Backoff and give-up per the TypeScript standard; `status` command with counts by zone; Ctrl-C finishes cleanly
- [ ] 6.4 A check before starting that the Ollama and Story containers are not holding the GPU; say so, never stop them
- [ ] 6.5 Tests: resume, retry, failure does not stop the run, approved rooms skipped, requests first, fake clock (E16, E20)
- [ ] 6.6 Live: `--limit 10` in one city, interrupted once and resumed (owner's go)
- [ ] 6.7 Docs and indexes

Sign-off
- [ ] 6.S Exit gate recorded

State on exit: the owner can generate city by city; images are staged only

### [ ] Phase 7 — The C# image API
Goal:        the DSL site answers a room's images and files from the image server, cached, without exposing it
Depends on:  Phase 4
Workflow:    W2

Work
- [ ] 7.1 `Server.Dsl/AgentApi/RoomImages.cs`: validate ids, call with a signed assertion (`Services/AuthHub/ServiceAssertion.cs`),
      3 s timeout, `CancellationToken`, injected handler; cache room answers (short, revalidated with the server's ETag) and
      files through the cache of 7.8; validate against the contract fixtures
- [ ] 7.2 Controller: `GET api/world-map/room/{id}/images` (ETag, `max-age=300`, `Vary: Origin`, 304) and
      `GET api/world-map/images/{hash}` (immutable); follow merged rooms; 404 when unconfigured or none, 503 when unreachable and uncached
- [ ] 7.3 `Program.cs:157` HTTP client; `ROOM_IMAGES_URL`, the cache volume and network in the local compose; request log holds the route pattern only
- [ ] 7.4 Image server trusts the site's public key from the service-key folder
- [ ] 7.5 Tests (`RoomImagesTests.cs`): hit, miss, 304, upstream down with and without cache, bad upstream body, bad ids,
      unconfigured (E1, E13, E17, E21)
- [ ] 7.6 API check after `deploy-local.ps1`: both routes, two origins, repeat requests, server stopped
- [ ] 7.7 Docs: routes and the cache in `room-images.md`; the DSL indexes
- [ ] 7.8 `RoomImageCache.cs`: its own folder on a mounted volume (survives a redeploy, never in `wwwroot`); settings for the size cap
      (`ROOM_IMAGES_CACHE_DIR`, `ROOM_IMAGES_CACHE_MAX_MB`); least recently used files evicted first; write beside then rename, hash
      checked; rebuilt from the folder at start, temp files removed; files dropped from the released set removed after the grace of E22
- [ ] 7.9 Cache status (files, bytes, cap, hits, misses, evictions) and purge (all, or one room), behind `[AuthorizeAdmin]`,
      the answers `no-store`
- [ ] 7.10 Tests (`RoomImageCacheTests.cs`): cap and eviction order, restart, partial write, bad hash, unwritable folder, withdrawn
      image, purge, non-admin refused, purge without the anti-forgery token refused (E25)
- [ ] 7.11 Admin page: a view under `Views/Admin/` served by an `[AuthorizeAdmin]` action (pattern `AdminController.cs:22,213`), showing the
      7.9 status with purge-all and purge-room buttons, `[ValidateAntiForgeryToken]`, a confirm before purge, not in the sitemap; UI check
      `phase-07_image-cache.png` (E9, E25)

Sign-off
- [ ] 7.S Exit gate recorded (dotnet build and test, live check)

State on exit: the local site serves images; no client asks yet

### [ ] Phase 8 — Shared viewer and the game client modal
Goal:        a player opens a window that shows their room's image, or says there is none or that it is unsure or unavailable
Depends on:  Phase 7
Workflow:    W2

Work
- [ ] 8.1 `services/room-view`: still view with zoom; 360 view for the method picked in Phase 2 (panorama: own WebGL canvas, no
      new library; facing views: drag turns between them); keyboard turning; states loading, none, unavailable
- [ ] 8.2 `features/roomImages/api.ts` (pattern `features/worldmap/api.ts:526`): abortable, `If-None-Match` by the browser cache,
      files fetched and shown as `blob:` URLs so the content security policy does not change; URLs revoked
- [ ] 8.3 `RoomImageWindow.tsx` (pattern `MapRoomModal.tsx:59-126`, window stack and resize): follows `useWorldMap()`
      (`useWorldMap.ts:319`); ambiguous or inexact shows a chooser
- [ ] 8.4 `MainContainer.tsx:273,429,557` and `MainMenuBar.tsx:227`: menu entry, remembered open, lazy mount
- [ ] 8.5 Tests: each state, room change aborts and revokes, ambiguity, drag maths and capture, wheel, keys (E6, E7, E15, E17, E21)
- [ ] 8.6 UI check: still, 360, none, smallest size, scroll; shot `phase-08_viewer.png` (E8, E9)
- [ ] 8.7 Workspace manifests (E11, E12); docs: user section in `room-images.md`, `surfaces.md`, `game-client.md`, indexes

Sign-off
- [ ] 8.S Exit gate recorded

State on exit: viewer works locally with staged images; editor cannot manage them yet

### [ ] Phase 9 — Map editor viewport and image management
Goal:        an editor sees a room's images, adds or replaces them quickly, and a builder approves them
Depends on:  Phase 8
Workflow:    W3

Work
- [ ] 9.1 `image-routes.ts` in the maps server: whoami capabilities, read (including staged), upload, approve, reject, delete
      staged, regenerate request; same-origin rules; audit line per write; `permissions.ts`, `config.ts`, `app.ts:77`
- [ ] 9.2 Edge location with an upload size limit for these routes
- [ ] 9.3 `RoomImagePanel.tsx` under `RoomPanel` (`NeutralApp.tsx:252`): shared viewer, version strip with status and stale mark,
      drag-and-drop or paste, 360 set upload (one panorama, or files named by direction), "next room without an image"
- [ ] 9.4 Bulk drop of files named by room id, with a summary of what was accepted and refused
- [ ] 9.5 Tests: server authorisation table, stale revision, hostile input; panel controls by capability, refusal messages, off
      state (E2, E3, E4, E9, E13)
- [ ] 9.6 API check: upload and approve as builder; anonymous refused
- [ ] 9.7 UI check: panel with images, without, as a viewer only; `phase-09_editor-images.png` (E8, E9)
- [ ] 9.8 Docs: `map-editor-server.md`, `app.md`, `room-images.md`, indexes

Sign-off
- [ ] 9.S Exit gate recorded

State on exit: the whole local workflow works; production has nothing

### [ ] Phase 10 — Publishing and production
Goal:        approved images are released by Publish and pushed to the production image server without redeploying the C# site
Depends on:  Phase 9
Workflow:    W4

Work
- [ ] 10.1 `publish-images` route beside `world-routes.ts:276` (builder, publish switch, audit); it sends the map's merged-room
      list so images move to surviving rooms; the Publish dialog calls it and shows counts
- [ ] 10.2 `room-image-pipeline push`: compare released sets, upload missing files by hash, then the release record last;
      signed with a push key kept in a git-ignored secrets folder (owner creates it)
- [ ] 10.3 Production compose entry (volume, loopback port, `sa-shared` alias, no edge vhost, no `SERVE_STAGED`) and
      `ROOM_IMAGES_URL` and the cache volume in the C# production compose
- [ ] 10.4 Owner runbook: keys, first deploy (needs one C# deploy for the new API), tunnel, push, backup, rollback
- [ ] 10.5 Tests: release with nothing new, partial push resumes, altered file refused, production guard, merged room (E10, E14, E18)
- [ ] 10.6 Check: push from the dev server to a second local instance started like production; staged absent there
- [ ] 10.7 Docs and indexes

Sign-off
- [ ] 10.S Exit gate recorded; production steps are the owner's and are listed, not run

State on exit: ready for the owner to deploy and push

### [ ] Phase 11 — Full checks and showcase
Goal:        everything is green together and shown
Depends on:  Phase 10
Workflow:    none

Work
- [ ] 11.1 Build, typecheck, lint, tests with coverage for every touched package and `Server.Dsl.Tests`
- [ ] 11.2 Showcase shots: viewer still, viewer 360, "no image", editor panel, publish dialog, image cache admin page
- [ ] 11.3 After diagrams into `room-images.md`; player help wording shown to the owner before it goes on a public page
- [ ] 11.4 Doc-impact check at 0 unresolved

Sign-off
- [ ] 11.S Exit gate recorded

State on exit: feature complete; generating the whole map is the owner's run of `batch`

## Risks and rollback

- **The trials may disappoint** (continuity, seamless 360). Phase 2 stops for the owner's decision before product code.
- **ComfyUI upgrade** touches Shattered Story and the MCP tools. Rollback: restore the noted digest.
- **One GPU.** A batch and the local models cannot share it well.
- **Disk.** File sizes are measured in Phase 2; the count follows 24,358 rooms. The production host's free space is unknown.
- **Public text from a third-party game** becomes pictures published by the site, as the map text already is.
- **Rollback in production:** unset `ROOM_IMAGES_URL`; the routes answer 404 and the viewer says there is no image.

## Plan amendments

- **A1 (2026-12-27, Phase 1, approved by user):** the plan said to pin a newer `ghcr.io/jemeyer/comfyui` digest. None exists (newest is
  2025-04-12), so ComfyUI is built from `Shattered-AI/comfyui/Dockerfile`: "update to the latest and greatest". PuLID packages are built
  into the image and `assets/comfyui/input/startup.sh` is no longer used. `TORCH_DISABLE_NATIVE_JIT=1` (no C compiler in the image).
  `--fp16-vae` removed from both compose files (black SDXL pictures).
- **A3 (2026-12-27, Phases 2, 5, 6):** ComfyUI publishes no port and the gateway needs TLS and an API key, so the trials run in a
  throwaway container on the `shattered-ai_private` network. Phases 5 and 6 need the same for the pipeline; how it is run there is to be
  agreed with the owner before Phase 5.
- **A2 (2026-12-27, Phase 1, minor):** the Shattered Story FLUX and PuLID workflows cannot run before or after (no FLUX.1 model files).
  The baseline is a direct API run; the MCP image tool is checked after the container is replaced.
- **A4 (2026-12-27, Phases 3-5, 8, 9, approved by user):** "let's go with klein, as part of the pipeline there should be a full size
  and scaled-for-distribution version. Ideally, webp and sized for the web game client and mobile viewer".
  - Model: FLUX.2 klein. Style: a short shared style plus a theme per kingdom or environment. A theme holds only materials, colours
    and how people look; buildings and weather come from the room, weather only outdoors (round 3 finding).
  - Each image keeps its full-size original and gets WebP copies: `web` (640 px wide, the width of the mapper window the viewer is modelled on, `MapRoomModal.module.scss:19`) and
    `mobile` (480 px wide). First written as 1280 and 720; the owner found both far larger than the viewer. The contract's
    files carry `variant: full|web|mobile` (3.1). The image server makes the copies when a version is added (4.3), so pipeline and
    editor uploads are treated alike; 5.3 no longer converts. Viewers ask for their own variant (8), and `full` is not sent to players.
  - Making the copies needs an image library in `room-image-server` (`sharp` proposed): a new dependency, to be confirmed by the
    owner before Phase 4 installs it.
  - 360 picture sizes are set with the 360 method (2.4).
- **A5 (2026-12-27, Phases 3-6, 10, approved by user):** "when the room title and description hash to the same value, serve the
  file. still group it by area, and we would need to hash against exits as well, because I wanted to render the exit 'peek'".
  - Picture key (`source-hash.ts`, 3.3): area, title, description, and for each exit its direction and the title of the room beyond
    (merged rooms resolved). Rooms with the same key share one picture; sharing never crosses areas, and records and files are
    grouped by area. The room id beyond is left out on purpose: with it only 9 of 23,430 rooms would share.
  - Counted on the published map: 19,714 distinct keys for 23,430 described rooms (with the text beyond as well: 20,423).
  - The batch (6) draws once per key; the server (4) points every room with that key at the same files; an edit to one room moves
    only that room to a new key.
  - Master: WebP quality 92, kept on the dev PC. Publishing (10) sends the `web` and `mobile` copies only (about 1.2 GB for one
    still per key).
- **A6 (2026-12-27, Phases 2-6, 8, approved by user, replaces A5's picture key):** "if the neighboring room also hashes to the
  same title/description that could be shared as well": two rooms with the same own hash share their own picture and every exit
  peek whose direction and neighbour hash match, even when another exit differs.
  - Two keys: the room's own picture = area + hash(title, description); an exit peek = that + direction + hash(title,
    description) of the room beyond. A room's images are a list of references to these, so one differing exit redraws one peek.
  - This needs each peek to be its own picture (a facing view or a layer), not painted into one still. The 2.3 and 2.4 trials
    must find a method that works that way and still looks like one room.
  - Counted on the published map, 23,430 described rooms: 14,634 own pictures and 44,802 distinct peeks (74,935 unshared).
    If each peek is a full-size picture: about 16 GB of masters, 3.5 GB published, 66-99 hours of drawing.
- **A7 (2026-12-27, Phases 2, 3, 5, 6, approved by user):**
  - Drawing time is not a constraint, but the batch (6) must be a resumable job that runs in downtime: stopped at any moment, it
    continues where it left off, and it waits while something else is using the GPU.
  - `web` and `mobile` widths and quality are configuration (defaults 640 and 480 px, quality 80), and the copies can be re-made
    from the masters after a change.
  - Masters are to be split across several GitHub repositories so no repository passes GitHub's limits. How they are split is to
    be agreed with the owner before Phase 5.
  - A long-term aim is 2D, 2.5D and 3D views. The 2.4 trial looks at all three; the contract's `kind` must be able to grow.

- **A8 (2026-12-27, Phases 2, 3, 5, 6, approved by user, replaces the model in A4):** the model is FLUX.3 klein (distilled, int8,
  16 steps), prompt rewriter off. Graph: `trials/flux3.mjs`; files `unet/flux3-image-klein-int8-convrot`,
  `clip/qwen3vl_4b_int8_convrot`, `vae/flux2-vae`; references through `ReferenceMultiLatent`, named `<ref_image_N>` in the prompt.
  - Licence: FLUX Kommunity License v1.0 (gated). Commercial use of outputs under US$5M revenue; it asks for content filtering or
    review of outputs (the approval before publishing is that review) and AI disclosure where law requires it.
  - About 8 s a room and 16 s a peek with one reference: A6's estimate becomes roughly 230 hours of drawing.
  - `prompt.ts` (3.2) says whether a room is indoors, and keeps buildings and weather out of themes.

## Progress log

- 2026-12-27: plan written.
- 2026-12-27: implementation started (moved to active).
- 2026-12-27: Phase 1 done: ComfyUI 0.50.0 live, both new models generate. Deviations: A1, A2.
- 2026-12-27: owner added C# image cache management (7.8-7.11, E25) with an admin page. Classifiers MAPID-23 and APICACHE-03 approved and added.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc (`docs/shattered-maps/room-images.md`) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
