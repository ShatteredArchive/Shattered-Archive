# Scope: Map editor on its own host with its own server and permission-gated writes

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-25
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT, owner to confirm; it is followed here and says so)

## What the work is
The map editor (the Mapper) becomes reachable at `map-editor.shatteredarchive.dev` and gains a server of its own behind that host, so
that the shared map can be read by anyone and written only by people the auth hub identifies and the service's roles allow (trusted: change
what exists; builder or higher: create new). `maps.shatteredarchive.dev` stays the read-only display. The new host is also published through
the front proxy and the production compose. Owner decisions are in `item.md` (2026-12-25).

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/shattered-maps-client` (the Mapper) | Gets a sign-in, a "save to the service" and "load from the service" path beside its browser-only work; today everything is `localStorage` | change | `docs/shattered-maps/app.md` ("There is no server and no data volume"); `src/neutral/persist.ts:11-14` (keys `shatteredmaps.audited`, `.review`, `.arrange`); the store's edit actions `src/neutral/store.ts:80-103` |
| new `apps/shattered-maps-server` | Anonymous reads of the shared map and layout, role-checked writes, an audit trail, host-mounted data | new | port 22000 is reserved for it (`docs/ports.md:27`, `:91`) |
| `services/services-server` | Supplies the tier ladder and the hub introspection helpers a consumer uses (`SERVICE_TIERS` owner, admin, manager, builder, trusted, user; `introspect`, `matchesAudience`, `exchangeAuthorizationCode`) | none expected (used as is) | `src/auth-tiers.ts:17`, `src/auth.ts:9-10` |
| `apps/auth-server` (the hub) | The new service must be declared in `SERVICE_REGISTRY` (with its redirect URI if sign-in redirects the browser) and have a key registered, or its key is pruned at the next hub restart | config | `deploy/docker-compose.shattered-archive-experimental.yml:604-625`, `deploy/docker-compose.yml:332` |
| `apps/mud-builder-server`, `apps/simulacrum-server` | The two existing consumers with a role store keyed by hub account id; the Simulacrum shares the Builder's `roles.json` through a single-file bind mount. They are the precedent for "where do trusted and builder come from" | read only (precedent) | `mud-builder-server/src/role-store.ts:1-40`, `simulacrum-server/src/role-store.ts:1-40`, compose `:425-446` |
| `apps/mud-builder-server` map layout store | Already stores per-area room positions server-side (`map-layout-store.ts`, `routes/map-layout.ts`) from the Builder item; overlaps with what the editor would save | read only (overlap to decide) | `mud-builder-server/src/map-layout-store.ts:20-32` |
| `deploy/nginx/*` (the edge) | A `map-editor` vhost on HTTP and on HTTPS (two hand-mirrored trees), splitting `/api/` to the new server and `/` to the client; `edge-maps.conf` today is its own template, GET/HEAD only, private networks only | change | `deploy/nginx/edge-maps.conf`, `edge-subdomains.conf` (14 `server_name` blocks), `includes/tls-dev.conf` (13), `docker-compose.shattered-archive-experimental.yml:78-90` |
| `deploy/docker-compose.yml` (production) and the experimental compose | A `shattered-maps-server` service, a data volume or bind mount, the client in production (it is not in the production compose today) | change | `deploy/docker-compose.shattered-archive-experimental.yml:795-818` (comment: "Nothing of it is in deploy/docker-compose.yml") |
| `deploy/*.Dockerfile` | A new workspace project means every Dockerfile's `package.json` COPY list and `pnpm-lock.yaml` importers change; a Dockerfile for the new server | change | 16 of 17 `deploy/*.Dockerfile` carry `COPY apps/scrum-poker-server/package.json` (`grep -l`) |
| repo root config | `jest.config.cjs` project lists (two lists name each app), `package.json` dev/start scripts, `docs/ports.md` | change | `jest.config.cjs:24,44`; root `package.json:52-56` for the scrum-poker pattern |
| hosts and certs | `deploy/scripts/add-hosts.ps1` and `.sh` list the hosts (maps is in the list; map-editor is not). The local mkcert certificate is `*.shatteredarchive.dev`, so it already covers the name | change (script); none (local cert) | `add-hosts.ps1:5-22`; `openssl x509 ... subjectAltName` shows `DNS:*.shatteredarchive.dev` |
| DSL repo `nginx/shattered_archive.site` (the front proxy) | A server block for the new host, with the multi-SAN Let's Encrypt certificate re-issued to include it; the file's own notes say omitted names are dropped on re-issue | change (separate repo, the owner's host) | `DSL/nginx/shattered_archive.site` (scrum-poker block at ~`:783`), `DSL/nginx/ssl-cert.md` |
| `docs/shattered-maps/`, `docs/ports.md`, `docs/deploy.md`, `docs/auth-server.md`, `docs/agent/services-map.md` | Developer documentation for the new host, server, roles and endpoints | change | `node scripts/check-doc-impact.mjs --files <the deploy and persist files>`: 38 docs name them (most are generic mentions of `persist.ts`), 4 folder indexes |
| `shattered-maps-core` | The shared file formats the server stores and validates (`shattered-map-layout`, the audited map file); read-only for this work | none expected | `services/shattered-maps-core/src/mapLayout.ts` |

## Stakeholders
- **Owner:** decides publishing, the front-proxy and certificate steps, the Windows hosts entry, who gets trusted and builder, where production data lives.
- **Trusted users and builders:** the people who edit and create; they need sign-in and a clear refusal when a write is not theirs.
- **Anonymous viewers:** read the shared map; must not be blocked by the new sign-in.
- **Auth hub operators:** a new consumer, a registered key, a `SERVICE_REGISTRY` entry in both composes (and on the real host's registry).
- **Ops/deploy:** two nginx trees, two composes, a data folder with backups, the DSL repo's front proxy and certificate.
- **Other repos:** DSL (front proxy file, possibly how the published map is consumed), the phone and game client are readers of the published map only.
- **Documentation:** developers (service docs) and editors (an end-user guide for sign-in and saving).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The shared map and layout (rooms, areas, ids, titles) | internal (game map content; the credits name contributors' handles, see below) | read by anyone, written by roles, stored on the server | new server-side copy; today the map is only in each browser and in the owner's private folder |
| Hub account id and username of an editor | personal | send (introspection), store (the role grant row and the audit trail), log | new for this service; follows the existing role-store shape (`accountId`, `username`, `tier`, `grantedBy`, `grantedAt`) |
| Auth tokens and the service key | restricted | send, store (the key file, git-ignored, mounted read-only) | new key for `shattered-maps-server`; never logged, never in the client bundle |
| Audit trail (who changed what, when) | personal | store, read by roles | new |
| Credits (contributor handles on map entries) | personal (handles) | read, store | unchanged content; now served by a public endpoint, which `locating`/`credits` rules for the published map already apply to |
| Client IP in nginx logs | personal | log | the front proxy sends the real address only if the edge's `set_real_ip_from` list is right (`edge-subdomains.conf:9-32`) |

## Inputs for sizing
Counted facts; not sized: that is for a human.
- Repos touched: 2 (this one, DSL for the front proxy). Packages: the Mapper, one new app, the root config; the hub is configuration only.
- New endpoints, screens and storage: one new server with at least read and write routes for the map and layout, a role-check on each, an audit log; one sign-in control and one save/load control in the Mapper; one new data folder.
- Edge files with a mirrored HTTP and HTTPS pair: 2 trees (`edge-subdomains.conf` and `includes/tls-dev.conf`), plus the standalone `edge-maps.conf` whose pattern is the map host today.
- Compose files: 2 (production and experimental); Dockerfiles needing their COPY lists edited: 16, plus a new one for the server.
- Hub registry lists to edit: 2 in this repo (`docker-compose.yml:332`, experimental `:604`), plus the real host's, which is not in this repo.
- Existing tests in the areas: Mapper 27 test files, 42 non-test source files outside `neutral/`; `mud-builder-server` 20 test files, `simulacrum-server` 2, `scrum-poker-server` 3 (the closest standalone-server precedent). The new server has none yet.
- Existing developer docs: `docs/shattered-maps/*.md` (22 files incl. `app.md`, `map-layout.md`, `worlds.md`), `docs/ports.md`, `docs/deploy.md`, `docs/auth-server.md`, `docs/agent/services-map.md`. End-user: `docs/shattered-maps/user-guide.md`.
- Unknowns listed below: 8.

## Dependencies and order
- The owner adds the Windows hosts entry for `map-editor.shatteredarchive.dev` (the owner said they will).
- The service must exist in the hub's registry with a registered key before any sign-in or role check can work; the key is shown once and is the owner's host step (`register-service`, see the auth-server docs).
- The front-proxy block needs the public certificate re-issued with the new name (a real-host step, the DSL repo's `ssl-cert.md` "Expand / change an existing cert"), and DNS for the name.
- The Builder item's map-layout storage (`2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button`) and the layout item (`2026-12-24_user-refinable-map-layouts-for-areas-and-subzones`) define the file formats this server stores; their owner sign-offs are still pending.
- The roles: either a new role store, or the existing shared `roles.json` (see Decisions).

## Risks and unknowns
1. **What "existing" and "new" mean in the editor's data model.** The neutral viewer has edit actions on existing audited items (`edit-room`, `edit-link`, `arrange-move`, `reject`, `reopen`) and actions that add to the audited map (`accept-room`, `accept-link`, `accept-many`, `apply-layout`, `apply-map-layout`) (`store.ts:80-103`). The classic editor (`#/legacy`) has its own document model with full create, rename and delete. Where the trusted/builder line falls on each is not decided.
2. **The shared map's home and how it reaches the published map.** The audited map lives in the owner's private folder and reaches the DSL site only through `publish-audited.mjs` and the owner's publish step (`docs/shattered-maps/worlds.md`). Whether the server holds a working copy that the owner later publishes, or becomes the source, is open. A wrong assumption either duplicates the map (two truths) or lets a role-gated write change what players see.
3. **Concurrent editors.** Two people saving over each other (last write wins, versioning, or per-entry merge) is undecided; the layout file is an overlay by id, which merges naturally, the audited map is one file.
4. **Sign-in flow.** Redirect SSO (the Simulacrum's `sso.ts`, a redirect URI registered in `SERVICE_REGISTRY`) or device credentials (the Builder). A public single-page app cannot hold a service key, so its own server performs the code exchange (the Phase A consumer pattern in the auth-rollout memory). The browser-facing and server-to-server hub base URLs differ (a recorded live bug).
5. **Role source.** A new `roles.json` for this service (the owner said permissions apply over the service) versus the Builder/Simulacrum shared one; and who grants the roles (the Builder has a Roles tab; the editor would need one or a host script).
6. **Public exposure.** Today the map host is private-network-only and GET/HEAD-only on purpose (`edge-maps.conf` header). Public write endpoints need rate limits, body-size limits, security headers and CSP for the new host, and the front proxy's `set_real_ip_from` handling (`edge-subdomains.conf:9-32`) so limits see real addresses. Unknown which of those the existing `includes/security-headers*.conf` already give.
7. **Clean-session constraints.** `merc-mud` and the DSL third-party area files are not to be opened by this session; the Builder's roles file lives in merc-mud (compose `:432`), so sharing it means a bind mount path this session does not read. Where the shared map is stored relative to the DSL repo's split rules (the sandbox's folder is "never under `wwwroot` and never in the DSL repo", `worlds.md:149-150`) has to be respected.
8. **Per-world gating later.** Not now, but the role check and the stored data should be keyed so a world field can be added without a migration; the map layout file already carries `world` (`dsl` or `sandbox`).

Data-classification flags: the service stores hub account ids and usernames (personal) where this editor stored none; it widens who can read the map (anonymous, public) while keeping writes narrower than today's "anyone with a browser" in effect only for the shared copy; no Restricted data except the service key, which stays in a mounted, git-ignored file.

## Out of scope
- Per-world permissions (the owner says not now).
- Any change to `maps.shatteredarchive.dev` behaviour beyond staying the read-only display.
- Changing the published map pipeline in the DSL repo beyond the front-proxy block.
- The phone app and game client (they read the published map, unchanged).
- Map themes (`2026-12-24_map-themes-with-2d-2-5d-and-3d-renderers`).
- Creating accounts, or changing the hub's tiers.
- Carrying any classic-editor ability over beyond what the neutral viewer already does or the decisions above add (flag for review, create entries directly).

## Decisions recorded (owner, 2026-12-25)
1. **Roles:** this service keeps its own role file (same shape as the Builder's: account id, username, tier, grantedBy, grantedAt), granted by a host script now; the Builder's and Simulacrum's shared `roles.json` is not touched.
2. **What the server holds:** a working copy and the layout overlay; the owner publishes to the site later with the existing scripts. The site's map never changes without the owner's step.
3. **Existing and new, and the classic editor:** the classic editor (`#/legacy`) is **retired** so the editor is one cohesive whole. Anonymous = view only. **Trusted** = arrange, edit, and **flag for review**. **Builder (or higher)** = review the flags, accept candidate rooms and links, and **create entries directly**. (Two things here are new in the neutral viewer: a "flag for review" state with a queue, and creating an entry without a candidate. The classic editor's other abilities are dropped, not carried over.)
4. **Sign-in:** the hub's SSO redirect, like the Simulacrum: the editor's own server exchanges the code with its own key; a redirect URI for the new host goes into `SERVICE_REGISTRY`.

Effects on the rest of this scope: the classic editor's code and tests go away (`ClassicApp.tsx`, `components/`, `state/`, `render/`, `pages/`, `types.ts` outside `neutral/`: 39 non-test files outside `neutral/` and `testing/`, found by `find src -name "*.ts*"`, with their tests, the `dslmapper.autosave` browser key, `seed_data/mapdoc.json`, the "Classic editor" link, and the docs that describe it, among them `docs/shattered-maps/app.md`, `placement-tool*.md`, `continent-layout.md`); the Unknowns about "existing versus new" (risk 1) and "role source" (risk 5) and "sign-in" (risk 4) are settled; per-person work in the browser that is not saved stays possible for anonymous viewers (arranging for themselves is not a write).

New unknowns from decision 3: whether the hex and octagon renderer pages (`render/`, `pages/`: `RenderAreaPage.tsx`, `HexRenderer.tsx`, `OctRenderer.tsx`, the SVG export) leave with the classic editor or stay as part of the viewer (nothing outside the classic editor was checked for using them);  what exactly "flag for review" records (who, a reason, which item) and who may clear a flag; what "create entries directly" covers (a room, an area, a subzone, a continent, a link) and where a new entry's id and credit come from; what happens to anything an owner still keeps in the classic editor's browser autosave when it is removed.

## Decisions for the human (all four answered above; kept for the record)
1. **Where roles come from.** (a) A new role file for this service, granted through a host script or a Roles screen; (b) share the Builder's `roles.json` the way the Simulacrum does, so a trusted/builder person there is one here (consequence: one list for three services, a bind-mount path inside merc-mud's folder, which is not read in this session).
2. **What the server holds.** (a) A working copy of the layout overlay and edits that the owner publishes later with the existing scripts (a narrower blast radius); (b) the audited map itself as the shared source, and the owner's publish step reads from it (the editor becomes the editing home).
3. **Which editor actions are "existing" and which are "new".** (a) Only the neutral viewer's actions as listed under risk 1 (arrange, edit, reject for trusted; accept, add, apply for builder); (b) include the classic editor's create/rename/delete in the same split; (c) the classic editor stays browser-only on the new host and only the neutral viewer saves to the service.
4. **How people sign in.** (a) Redirect SSO through the hub with a registered redirect URI, like the Simulacrum; (b) device credentials like the Builder.
