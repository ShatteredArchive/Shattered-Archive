# Map editor server (`apps/shattered-maps-server`)

The server behind the Mapper's editor host, `map-editor.shatteredarchive.dev`. It holds the shared working copy of the map, and decides who may change it. The plan that builds it is `.ai-plans/active/2026-12-25_map-editor-host-with-server-and-permission-gated-writes/`; this page is filled in by the phase that delivers each part (Phase 1: the package, the permission table and the roles file; Phase 2: sign-in and whoami). The second plan, `.ai-plans/active/2026-12-25_map-editor-open-dsl-and-simulacrum-worlds/`, made the server hold one shared copy per world (the DSL and the Simulacrum) and added filling a world from its source and replacing it later.

`maps.shatteredarchive.dev` is a different thing: the read-only display, the static Mapper with no server (`app.md`).

## What each tier may do

Reading needs no account. Tiers are the hub's service ladder, highest first: `owner`, `admin`, `manager`, `builder`, `trusted`, `user`. "Builder or higher" is a rank comparison, so manager, admin and owner may do everything a builder may.

| Action | Needs | Meaning in the editor |
|---|---|---|
| read | nothing (anonymous) | open and look at the shared map |
| `arrange`, `edit`, `flag` | `trusted` | move things, change an existing room or link, flag something for review |
| `review-flags`, `accept`, `create` | `builder` | see all flags and resolve them, accept candidate rooms and links, create entries |
| `load` | `builder` | fill a world's EMPTY shared copy from its source (works only while the copy is empty) |
| `replace` | `manager` | preview and commit replacing a FILLED copy with a fresh read of its source |
| `publish` | `builder` | write the saved map into the DSL site's published folder (and the repository's release folder, where the host names one), for the DSL world only and only where the host turned it on (`DSL_WORLD_MAP_PUBLISH`, see POST /api/worlds/:world/publish) |
| `delete` | builder | and only for entries the account added itself (below) |

The table is `src/permissions.ts`. It takes a scope argument (a world) that it ignores today: permissions apply over the whole service, and a later per-world rule is a change to that file only. The editor never carries a copy of the table; it asks `GET /api/whoami` what it may do.

A write is judged by what it changes, not by which button was pressed: a change that only modifies entries that already exist needs `trusted`, a change that adds an entry needs `builder`, and a change that removes one is refused. (Phase 3.)

## Roles

Each account's tier here is a row in `roles.json` in the server's data folder (`DATA_DIR`), the same row shape as the Builder's and the Simulacrum's file but a separate file: the shared one is not touched. An account with no row is a signed-in `user` and may only read.

- A missing file means nobody has a role yet.
- A file that cannot be read locks the store: every account reads as `user`, `GET /health` reports `degraded` / `roles: locked`, and writes answer 503. It unlocks by itself when the file is fixed or removed; no restart is needed.
- A row naming a tier this build does not know (a newer ladder) is skipped with a warning, never promoted. The warning names the row's position, not the account.
- Changes to the file are picked up on the next request.
- Rows are written by the host command `grant-role` and by the role routes (see Granting roles). The hub's own tier (`globalRole`) never grants a map permission by itself; it only starts the bootstrap and lets a hub owner or admin hand out roles here.

## Signing in

Sign-in is the hub's single sign-on, the same flow the Simulacrum uses, and every path is under `/api/` so the edge routes one prefix to this server.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Maps server
  participant H as Auth hub
  B->>S: GET /api/sso/start
  S-->>B: 302 to the hub consent screen with this service and its redirect URI
  B->>H: sign in
  H-->>B: 302 to /api/sso/callback with a one-time code
  B->>S: GET /api/sso/callback
  S->>H: exchange the code with the service private key
  H-->>S: access token for this service
  S-->>B: HttpOnly SameSite Lax cookie, then 302 to the editor
```

- The cookie (`shattered_maps_token`) is HttpOnly, `SameSite=Lax`, `Path=/api`, and `Secure` whenever `PUBLIC_URL` is https. A bearer token in the `Authorization` header is accepted too, for scripts.
- Every request that carries a token asks the hub (introspect) and checks the token was minted for this service. A token that is expired, revoked or for another service is simply anonymous; a hub that does not answer is a different answer (503 `hub-unavailable`) so a write is never judged as anonymous by mistake.
- `POST /api/sso/logout` clears the cookie.
- Sign-in needs `PUBLIC_URL`, `AUTH_SERVER_PUBLIC_URL`, `AUTH_SERVER_URL` and `SERVICE_PRIVATE_KEY_PATH`. Without them `/api/sso/*` answers 503 `sign-in-off` naming what is missing; reading is unaffected. The hub must also list this service in its `SERVICE_REGISTRY` with the redirect URI `<PUBLIC_URL>/api/sso/callback` (Phase 5).

## Removing entries

The server records who added each entry (`kind:id` to account id, `authors` in the working copy, never sent out). A save may remove only entries the
signed-in account added. Entries from before this was recorded, and entries that came from a load, a replace or the host import, have no author and
cannot be removed here. Removing entries closes the open flags on them. A replace or an import keeps the author of every entry it keeps.

`GET /api/worlds/:world/map/mine` (signed in, `Cache-Control: no-store`) answers `{entries: ["room:<id>", ...]}` for the caller. The editor has no
remove button yet.

### GET /api/whoami

Open to anyone. Answers `{signedIn, username, tier, can, signInAvailable, ...}`: `can` is `{arrange, edit, flag, reviewFlags, accept, create, load, replace, publish}` from the permission table, all false for an anonymous caller, an account with no role row, or while the roles file is unreadable (`rolesLocked: true`). `canManageRoles` is true when the account could hand out at least one tier (see Granting roles). `freePlacement` is true when the host set `FREE_PLACEMENT=true` (see the variables table): the editor reads it, it never decides it. `hubUnavailable: true` means a token was sent but could not be checked. The answer never contains the account id.

### Writes must come from the editor page

Every non-GET request needs the header `X-Requested-With: shattered-maps`, and an `Origin` that is present must be this service's own origin (taken from `PUBLIC_URL`, or the Host header when that is not set); otherwise the answer is 403 `cross-site`. The server sends no CORS headers and answers no preflight, so a page on another site cannot make a signed-in browser write. (Edge case GATE-03.)

## Worlds and their sources

The server holds one shared working copy per world. The list is closed (`src/worlds.ts`): an id from a URL is compared with it for exact equality before anything is built from it, so a hostile id never reaches a path or a source; any other id is 404 `no-such-world`.

| World id | Name | Source of its first copy | Read by |
|---|---|---|---|
| `dsl` | The DSL | the DSL site's PUBLISHED slice folder (`manifest.json` and one gzipped slice per area), mounted read-only at `DSL_WORLD_MAP_DIR` | `src/sources/dsl-folder.ts`, which reassembles the map with the core's `publishedMap()` |
| `sandbox` | The Simulacrum | the MUD Builder's open read routes `GET /api/areas` and `GET /api/areas/:file` at `BUILDER_URL` | `src/sources/builder-areas.ts`, which runs each area through the core's `mapFromMerc` |

Permissions are the same for both (they apply over the whole service). Nothing is copied into this repository: the data of both worlds lives in the data folder and in the two sources.

**The server fills an empty world by itself** (`src/seed.ts`, started from `src/index.ts` once the server listens). A world that has a source and no map (revision 0) is read from that source and stored as its first copy, saved by the account id `system` (audit action `load`, username `deployment`), so a visitor opens the page and finds both maps with no sign-in and no button. The source may not be ready when the server starts (the Builder comes up after it, say): a read that fails leaves the world empty, logs one line with a reason code only (`source-unreadable`, `source-invalid`, `source-timeout`, `store-unreadable`, never a path or a URL) and is tried again after 5 s, then 10 s, 20 s and so on up to 10 minutes, until the world has a map. Only revision 0 is ever filled: a world that has a map is never read, never replaced and never touched, a Load or a save that got there first wins (the pass re-checks the revision under the world's lock), and a stored copy the server cannot read is reported and left as it is. The DSL map is about 29 MiB unpacked against the 64 MiB `MAX_MAP_BYTES` default (the edge allows a 96 MiB body above it): a published map over the cap is refused (`source-invalid`) and retried until the cap is raised. Plan amendment A4 of `.ai-plans/active/2026-12-25_map-editor-open-dsl-and-simulacrum-worlds`.

```mermaid
flowchart LR
  P["DSL published folder (read-only mount)"] --> RD["dsl-folder reader"]
  B["MUD Builder GET /api/areas"] --> RB["builder-areas reader"]
  RB -->|"withhold list, then mapFromMerc"| V
  RD -->|"publishedMap"| V["strict map reader and size cap"]
  V --> SD["server start: fills an EMPTY world (system account)"]
  V --> L["POST load (builder, empty copy only)"]
  V --> R["POST replace (manager, filled copy)"]
  SD --> S["worlds/dsl or worlds/sandbox: working-copy.json"]
  L --> S
  R --> S
```

A source is read under a deadline (`SOURCE_TIMEOUT_MS`), every file is size-capped (a gzip slice is also capped after unpacking), and the map that comes out must pass the same strict reader a save goes through and have at least one room. A source that is not configured on this server is `503 source-not-configured`; one that cannot be read is `502 source-unreadable`; one that reads but is not a usable map is `502 source-invalid`; a deadline is `504 source-timeout`. Every refusal says "Nothing was stored." and names no path or host.

The Simulacrum source can hold files that must not be mirrored (the Arkane areas). `SANDBOX_WITHHOLD` lists them: an entry is an exact area file name or a prefix ending in one `*` (`arkane_*`). Every entry has to match at least one file the Builder lists, or the whole load is refused (a typo must not ship the data it was meant to hold back); the answer says how many files were held back.

### GET /api/worlds

Open to anyone. `{worlds: [{id, name, sourceKind, configured, revision, empty, unreadable, savedAt, counts: {areas, rooms}}]}`. `configured` says only whether this server has a source for the world (no path, URL or withhold list is ever sent); `empty` is revision 0; `unreadable` is a damaged stored copy (revision `null`). The DSL's entry also carries `publish: {enabled, publishedRevision, versionId, publishedAt}` (the Simulacrum's has no such key): `enabled` is whether this host lets the editor publish, and the other three say which revision was published last and when (`null` until the first publish, or when the marker file is missing or damaged). Where the host publishes, it also carries `publish.folder: {state, versionId, publishedAt}` and `publish.release` (true when a publish also writes the release folder). `folder.state` is read from the folder's manifest at the moment of the request (only the worlds list keeps a cache, keyed by the file's own time and size) and compared with the version id the editor's copy was last aligned with: `current` (it is that set: publishing is safe), `newer` (a script or another publish put a different set there since), `unknown` (the copy has no recorded alignment, or the manifest carries no version id), `empty` (no manifest yet: a publish creates it) or `unreadable`. `versionId` and `publishedAt` (a day) are the folder's own, `null` when it has none. No folder path is ever in it.

### POST /api/worlds/:world/load

Builder or higher; the same same-origin and sign-in rules as a save, and the order is the contract: world, account, roles file, tier, source configured, then (inside the world's lock) the copy must still be empty (`409 not-empty`, which two builders pressing the button together both rely on), and only then is the source read. Answers `{world, revision, savedAt, counts: {areas, rooms}, withheld}` with revision 1, saved as the account, and one `load` audit line. 403 `needs-builder`, 401, 503 `roles-locked` as for a save.

### POST /api/worlds/:world/replace/preview and POST /api/worlds/:world/replace

Manager or higher; body `{baseRevision}` for the commit (the preview takes none). The preview reads the source and compares it with the stored copy without writing anything: `{world, baseRevision, source, current, withheld, added, modified, removed, arrangedLost, logKept, flags}`, where `added`, `modified` and `removed` are `{total, byKind, examples}` (the first 20 entities by kind and id), `arrangedLost` counts the hand-placed positions the reset drops, and `flags` is `{open, kept, closing, closingList}`. The commit reads the source AGAIN and works the same plan out (the preview is never trusted), inside the world's lock:

| Step | Answer |
|---|---|
| `baseRevision` missing or not a number | 400 `missing-base`, `bad-base`; no body at all 400 `empty-body`; over 1 KiB 413 |
| the copy is empty (that is Load's job; the preview says the same) | 409 `empty` |
| `baseRevision` is not the stored revision | 409 `stale-revision` with the current `revision`; nothing changes |
| otherwise | the stored copy becomes the source's map; the old one stays as `working-copy.prev.json`; 200 `{world, revision, savedAt, counts, withheld, added, modified, removed, arrangedLost, logKept, flags}` and one `replace` audit line |

What Replace keeps: the review log stays untouched (decisions stay a record), the arranged layout is reset (the source's own positions are the seed, and a layout kept over a different map would put rooms where the source no longer has them), and an open flag whose room or link is still in the new map stays open. The others are closed as dismissed with the note "replaced from source". The preview lists them by name, and the numbers on it are the numbers that happen.

**Alignment.** Load, Replace and a successful publish each record, in `source-<world>.json` (`{versionId, at}`), the version id of the folder as it was read or written. That record, not a date, is what a publish is checked against (`src/folder-state.ts`, `src/publish-state.ts`).

### POST /api/worlds/:world/publish

Builder or higher, DSL world only, and only on a host with `DSL_WORLD_MAP_PUBLISH=true` (which needs `DSL_WORLD_MAP_DIR` and a writable mount). It writes the SAVED copy of the world into the DSL site's published folder (the staging folder, `DSL_WORLD_MAP_DIR`) and, where the host names one, into the release folder (`DSL_WORLD_MAP_RELEASE_DIR`, the DSL repository's `wwwroot/data/world-map`) in the format `publish-audited.mjs` writes (the same slices and manifest, byte for byte: `src/publisher.ts` has a test that runs both and compares), so the site, the game client and the phone read it. It is not a save: the page closes the button while there are unsaved changes. Body `{baseRevision}`; the order of the checks is the contract:

| Step | Answer |
|---|---|
| unknown world 404 `no-such-world`; no account 401; roles file unreadable 503 `roles-locked`; tier below builder 403 `needs-builder` (same rules and order as Load) | nothing happens |
| the world is not the DSL | 400 `not-publishable` |
| the host has the switch off, or no folder | 503 `publish-off` |
| `baseRevision` missing or not a number | 400 `missing-base`, `bad-base` |
| (inside the world's lock) the copy is empty | 409 `empty` |
| `baseRevision` is not the stored revision | 409 `stale-revision` with the current `revision` |
| that revision is already the published one (a second press, or the second of two at once) | 409 `already-published` with `revision` and `versionId` |
| the staging folder's manifest cannot be read right now | 503 `publish-failed`; nothing written |
| the staging folder is not the set this copy was last aligned with | 409 `folder-changed` with `state` (`newer` or `unknown`); nothing written. A manager uses Replace from source, then publishes |
| the release folder's manifest is dated after the staging one (both `YYYY-MM-DD`) | 409 `release-newer`; nothing written |
| the map does not pass the publisher's own checks (the strict slice-file-name rule, for one) | 422 `invalid-map` with `problems` (ids, no free text); nothing written |
| the folder is a `candidates` folder, its manifest is not an audited one or is unreadable, or a write failed | 503 `publish-failed` with a fixed sentence; nothing is announced as done |
| the staging folder was written and the release folder could not be | 503 `publish-partial`: the copy is now aligned with the staging folder, no marker is written, so Publish may be pressed again |
| otherwise | every folder is checked before any is written, then slices first, manifest LAST (a reader never sees a manifest that names a slice not yet written), stale slices removed only if the previous manifest listed them and they are slice-shaped; 200 `{world, revision, versionId, publishedAt, counts, files, bytes, removed, released, leftOut}` (`released` is true when the release folder was written too), the alignment, the marker `published-<world>.json` and one `publish` audit line (with `released`) |

The answer never names a path. Publishing the full DSL map takes about a second and a half here, so it runs inside the default 60 s of the edge's plain `/api/` block and needs no special nginx location. **Production never runs it**: its compose neither sets the flag nor mounts the published folder writable (guards in `scripts/check-map-editor-deploy.test.mjs`); production changes only with the owner's own commit and deploy of the DSL folder, and the page says so in its confirm ("... Production shows it after you commit that repository and deploy it" where the release folder is on, "... after the owner's next deploy" otherwise).

**The two folders, and why a publish refuses.** On the owner's machine the staging folder is what the local DSL site serves (the web game client there shows a publish at once) and the release folder is the repository's committed one (a commit and deploy of the DSL repository ships it). A publish never replaces a set it has not seen: it is allowed only into a `current` or `empty` folder, and anything the server cannot read counts as `unknown` or `unreadable`, never as `current`. The first publish after this was introduced is refused as `unknown` until a manager uses Replace from source once, because the copy was loaded from the older committed folder; after a script publishes a newer set the page says `newer` and a manager Replaces again. The page shows the reason beside the closed button.

What a publish means for the owner's private audited file: the editor's copy of the DSL world began as the published slices, so Publish makes the editor's saved copy the published one. The audited file the owner's scripts start from does not learn the edit; an edit the editor published has to be folded back (or re-made) before the next scripted publish, or that publish will overwrite it. The confirm tells the builder the same in one sentence.

## Player submissions

Only where `MAPS_SUBMISSIONS_DIR` names a folder (the dev stack; never production, `config.test.ts` reads both compose files). The DSL sync
job (`--map-submissions <site>`) writes one `inbox/<id>.json` per submission waiting on the site; this server mounts `inbox/` read only,
writes answers to `outbox/<id>.json`, and remembers them per world in `submissions.json` in its data folder. Both routes need `builder`.

| Route | Answer |
|---|---|
| `GET /api/worlds/:world/submissions` | `{revision, routes, submissions, unreadable}`: this world's undecided ones, oldest first; `routes` are the published named routes |
| `POST /api/worlds/:world/submissions/:id/decide` | body `{baseRevision, accept, edits, reason}`; 200 `{status, revision, added}` |

- `accept` names items `room:<id>`, `portal:<index>`, `route:<id>`. They go in together or not at all (422 `cannot-apply` says why);
  the rest are dropped. Nothing accepted means rejected, and then `reason` is required (422 `reason-needed`).
- `edits` changes text before accepting: a room `title`, `description`, `sector`; a portal `command`, `to`; a route `name`.
- The rules are `applySubmission` in core (`submissionApply.ts`), which builds with the same `create.ts` functions as the editor. A
  published room is not rewritten: a submission only fills its empty or unknown exits. The reviewer is recorded as the author.
- 404 `no-submissions` (no folder), 404 `no-such-submission`, 409 `stale-revision`, 409 `already-decided`, 503 `inbox-unreadable` or
  `decisions-unreadable`. A file in the inbox that is not a submission is listed in `unreadable` and left alone.
- Accepting changes the working copy only. Named routes are kept in it (`routes`), and **Publish** writes them to `routes.json` beside the
  slices (only routes whose rooms the map still has); the site serves that file at `GET /api/world-map/routes`.

## The working copy

One document per world holds its shared map: `{revision, savedAt, savedBy, map, log, arranged}` (the map file of `shattered-maps-core`, the review log, and the seed record of moved areas and rooms). A save writes the data folder and nothing else: it publishes nothing. The shared map reaches the game clients only through a publish, which is either the owner's scripts (`publish-audited.mjs`) or, on a host that turned it on, the DSL world's Publish button (below). There is no overlay route: the editor's export panel makes the overlay from the loaded copy.

### GET /api/worlds/:world/map

Open to anyone. Answers the document; `ETag` is the revision in quotes, `Cache-Control: no-cache`, and a matching `If-None-Match` gets 304. Before anything was saved it answers revision 0 with an empty map. An unknown world is 404 `no-such-world`.

### PUT /api/worlds/:world/map

Body `{baseRevision, map, log, arranged}`. The server decides from the stored copy and the submitted one, never from the editor. The order, and what each step answers:

| Step | Answer |
|---|---|
| a world id that is not in the list | 404 `no-such-world`, before anything else is looked at |
| declared `Content-Length` over `MAX_MAP_BYTES` (checked before sign-in, the connection is closed) | 413 `too-large` |
| no account | 401; sign-in off or hub not answering: 503 |
| roles file unreadable | 503 `roles-locked` |
| below `trusted` | 403 `needs-trusted` |
| body read (the cap applies while reading too); envelope wrong, `baseRevision` missing | 400 |
| map, log or seed record not valid (the readers refuse malformed entries, where the Mapper's own readers drop them) | 422 `invalid-map`, `invalid-log`, `invalid-arranged` |
| a position with a decimal while `FREE_PLACEMENT` is off (a box or room anywhere in the map, or in the seed record) | 422 `free-placement-off` naming the first one (the seed record answers `invalid-arranged`); with the flag on, up to two decimals pass, `z` stays whole |
| `baseRevision` is not the stored revision | 409 `stale-revision` with the current revision; nothing is merged, the editor reloads |
| an entry is missing from the submitted map and the account is below builder | 403 `needs-builder` |
| a missing entry was added by another account, or nobody is recorded for it | 403 `not-yours`, naming up to 20 |
| a removed room that a staying link or typed link leads from or to | 422 `in-use`, naming the blockers |
| the log is not the stored log plus appended lines | 422 |
| a new entity (needs `builder`), an `accepted` or `rejected` line (`builder`), an `edited` line or a changed entity (`trusted`), a moved seed record (`trusted`) | 403 `needs-<tier>` naming the action |
| nothing changed | 200 `saved: false`, no new revision |
| otherwise | 200 `{revision, saved: true, change: {added, modified, removed}}` |

Entities are compared by id, so renaming or moving an entry is a change to an existing one, and reordering is no change. The checks run inside the store's lock, so two saves with the same base cannot both win: the second gets 409.

### Files in the data folder

| File | Holds |
|---|---|
| `worlds/<id>/working-copy.json` | that world's current document; written to a temporary file and renamed, never edited in place |
| `worlds/<id>/working-copy.prev.json` | the world's copy before the last save or replace; to roll back one step, stop the container and rename it over `working-copy.json` |
| `worlds/<id>/flags.json` | that world's flags (see Flags for review) |
| `roles.json` | the roles, for the whole service |
| `published-<id>.json` | the last publish of that world: `{revision, versionId, publishedAt}` and nothing else (no account, no path). Written after a successful publish only; missing or damaged reads as "never published", never as an error. It is what makes a second press of the same revision a 409 |
| `source-<id>.json` | the version id of the published set the editor's copy of that world was last aligned with: `{versionId, at}`, written by Load, Replace and a successful publish (and by the first fill). Missing, damaged or not a version id reads as "no alignment", which closes Publish (`unknown`); it names no path |
| `audit.jsonl` | one line per stored save, import, flag, flag closing, load, replace or publish (a publish line also carries the version id, the areas, rooms, files and removed counts): time, action, world, account id, username, new revision, counts. Rotates to `audit.1.jsonl` at 5 MiB. A failed audit write is logged without names and never stops the save |

A leftover temporary file from a crash is removed at the next start. A damaged `working-copy.json` makes reads and writes of that world answer 503 `store-unreadable` rather than serving or replacing it (the other world is unaffected). A `working-copy.json` or `flags.json` directly in the data folder is from the one-world server: it belongs to no world, is never read, moved or deleted, and one warning at start says so; to use it, import it with `--world` (below).

### Loading a map on the host

Normally the server has already filled each world from its source at start (see Worlds and their sources); a builder's Load from source on the page is for a world whose source was down. The host command is for a map that has no source (an old one-world copy, a file from elsewhere):

```
docker exec <container> node dist/cli/import-map-bin.js --world <dsl|sandbox> <map.json> [--log <log.json>] [--arranged <arranged.json>] [--replace]
```

Loads that world's first copy (revision 1, saved by `host-cli`, audit action `import` with the world). `--world` is required. It refuses to overwrite an existing copy unless `--replace` is given, and checks the map with the strict reader a save uses.

## Flags for review

A trusted account can mark a room or a link as looking wrong; a builder or higher reads the queue and closes each flag. Each world has its own queue: flags live in `flags.json` in the world's folder (written to a temporary file and renamed), separate from the map, so a flag never changes the map. A flag in one world never targets or closes anything in the other.

| Route | Who | Answers |
|---|---|---|
| `GET /api/worlds/:world/flags?status=open\|resolved\|dismissed\|all` (default `open`) | trusted: its own flags; builder or higher: all | `{flags, canReview}`; 401 anonymous, 403 below trusted, 400 `bad-status` |
| `POST /api/worlds/:world/flags` `{target: {kind: "room"\|"link", id}, note}` | trusted or higher | 201 `{flag}`; 422 `invalid-flag`, `note-too-long` (over 500 characters), `unknown-target` (not in the working copy; a typed link counts as a link), `too-many-flags` (100 open for this account), `queue-full` (2000 open overall) |
| `POST /api/worlds/:world/flags/:id/resolve` `{status: "resolved"\|"dismissed", note?}` | builder or higher | 200 `{flag}`; 403 `needs-builder`, 404 `no-such-flag`, 409 `already-closed`, 422 `invalid-resolution` |

A flag as sent: `{id, target, note, by, at, status, mine, resolution?}`. `by` is a username; **no account id is ever sent**, and `mine` tells the editor which flags are the caller's own. Bodies are capped at 4 KiB. The same sign-in, roles-file and same-origin rules as the map save apply (401 / 503 `roles-locked` / 403 `cross-site`); an unknown world is 404 `no-such-world`. Past 1000 closed flags the oldest closed ones are dropped; open flags are never dropped. A damaged `flags.json` answers 503 `flags-unreadable` and is left as it is. Each new flag and each closing is also a line in `audit.jsonl`. A Replace closes the flags whose target it removes in one step with the map commit (dismissed, note "replaced from source", by the account that replaced).

## The editor page (client side)

The Mapper (`apps/shattered-maps-client`) is one image for both hosts; on the editor host it probes `/api/whoami` and switches itself on (`neutral/service/`, described in `app.md`). What it sends: `GET /api/whoami`, `GET /api/worlds`, `GET /api/worlds/:world/map`, `PUT /api/worlds/:world/map` with `{baseRevision, map, log, arranged}` and the header `X-Requested-With: shattered-maps`, and `POST /api/sso/logout`; sign-in is a plain link to `/api/sso/start`. It enables controls from `whoami.can` and never from a tier name, and takes a server for this one only if `whoami.can` lists every key including `load` and `replace` (an older server is "no server", so the page falls back to the standalone Mapper). It opens the last world used if it still has a map, else the first that has one, else shows the Open a map screen with a card per world: Load from source (builder or higher, only while that world's copy is empty), or Start with an empty map. The header carries a world switcher and, for a manager, Replace from source (a dialog with the server's preview and a confirm that sends the preview's revision back). Unsaved work is kept in the browser per world (key `shatteredmaps.service.draft.<world>` with a `world` field that must match), holding only what changed against the shared map (`neutral/service/mapPatch.ts`; the browser's storage is a few megabytes and the DSL map about 30 MB); the one-world editor's key `shatteredmaps.service.draft` is only offered for download and never restored or deleted. Flags: `GET /api/worlds/:world/flags?status=` (a trusted account asks for `all`, a builder for `open`), `POST .../flags` `{target, note}` and `POST .../flags/:id/resolve` `{status, note}`. Load and Replace: `POST .../load`, `POST .../replace/preview`, `POST .../replace` `{baseRevision}`, each waiting up to 120 s because the server reads its source first. Creating entries is not a call of its own: the editor builds the entries (`neutral/create.ts`) and saves the whole map, and the server classifies the new ids as added (builder or higher). The client reads the server's `working-copy.golden.json` in its tests, so a change to the stored shape fails there too.

## Granting roles

This follows the web game client (`ServiceRolesController`, `HubAuthMiddleware`) and the Builder (`routes/roles.ts`): the service keeps its own tiers and the hub supplies only `globalRole`.

- **Bootstrap.** The first time a hub `owner` or `admin` is signed in while `roles.json` holds no row, that account becomes this service's `owner` (granter `hub-bootstrap`, an `audit.jsonl` line with action `bootstrap`). It happens on whichever request first sees that account, and never while the file is unreadable. Every later grant goes through the routes below.
- **`GET /api/roles/me`** (signed in): `{username, tier, globalRole, assignableTiers, rolesLocked}`.
- **`GET /api/roles`** (needs standing to manage at least the `user` tier: a hub owner or admin, or any local tier above `user`): `{grants, assignableTiers}`.
- **`POST /api/roles`** `{username, tier}`: sets the tier of the hub account with that username (the hub resolves the name to the account id, `POST /api/service/resolve-username`, so nobody pastes ids). A tier of `user` removes the row. The ladder rule is the web client's: a local granter may give only a tier strictly below their own and may change only an account strictly below them; a hub owner or admin may give anything up to `admin`. `owner` is never granted, and an existing owner row is never changed, over HTTP (host only). Answers: 400 `bad-tier` / `owner-is-host-only` / `username-required`, 401, 403 `cannot-grant` / `cannot-manage` / `owner-is-host-only`, 404 `no-such-account`, 501 `lookup-off` (no hub settings), 502 `hub-unavailable`, 503 `roles-locked` (checked first). Each change is an `audit.jsonl` line with action `grant` (who, whom, from, to). Same same-origin rule as every write. There is no role screen in the editor yet.

The host command is still the way to set an `owner` or to repair a file. On the host, where the data folder is:

```
docker exec <container> node dist/cli/grant-role-bin.js grant <accountId> <username> <tier>
docker exec <container> node dist/cli/grant-role-bin.js revoke <accountId>
docker exec <container> node dist/cli/grant-role-bin.js list
```

(`pnpm --filter @shatteredarchive/shattered-maps-server grant-role ...` does the same from a source checkout.) A tier is one of the six names; an unknown one is refused. The command refuses to write over an unreadable `roles.json`. It records `host-cli` as the granter. The account id is the hub's account id, which the owner reads from the auth hub's account list.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `22000` | listen port (`docs/ports.md`) |
| `DATA_DIR` | `./data` | the worlds' folders (`worlds/dsl`, `worlds/sandbox`: working copy, previous copy, flags), `roles.json` and `audit.jsonl` (a host-mounted folder when deployed) |
| `AUTH_SERVER_URL` | unset | hub URL for server-to-server calls (never the browser-facing one) |
| `AUTH_SERVER_PUBLIC_URL` | unset | hub URL the browser is sent to for sign-in |
| `SERVICE_PRIVATE_KEY_PATH` | unset | this service's registered key |
| `PUBLIC_URL` | unset | the origin the browser uses; the SSO redirect URI is built from it |
| `COOKIE_SECURE` | follows `PUBLIC_URL` being https | force the `Secure` flag on or off |
| `MAX_MAP_BYTES` | 64 MiB (the DSL map is about 29 MiB unpacked) | the cap on a saved map, and on a map built from a source (1 KiB to 256 MiB) |
| `DSL_WORLD_MAP_DIR` | unset | the DSL's published slice folder; read-only unless publishing is on; unset means the DSL world has no source (Load answers 503 `source-not-configured`) |
| `DSL_WORLD_MAP_PUBLISH` | unset (off) | exactly `true`, and only together with `DSL_WORLD_MAP_DIR`, lets a builder publish the DSL world into that folder (the mount must be writable, or a publish answers `publish-failed`). Dev only: the dev compose defaults it to `true` and takes `SHATTERED_MAPS_DSL_PUBLISH` from the shell to change it; production never sets it |
| `DSL_WORLD_MAP_RELEASE_DIR` | unset | a second folder every publish also writes (the DSL repository's `wwwroot/data/world-map`); only effective with publishing on, and the server refuses to start when it is the same folder as `DSL_WORLD_MAP_DIR`. Dev only; production never sets it |
| `BUILDER_URL` | unset | the MUD Builder's base URL for server-to-server reads; unset means the Simulacrum has no source |
| `SANDBOX_WITHHOLD` | unset | comma list of Builder area file names or `prefix*` entries not to mirror; every entry must match a listed file |
| `SOURCE_TIMEOUT_MS` | `60000` | the deadline for reading a source (1000 to 100000) |
| `FREE_PLACEMENT` | unset (off) | exactly `true` lets a save carry positions with up to two decimals. Off, a save holds whole cells only, as before. A stored copy with decimals is always read, so turning it off never locks the file; a save that still carries decimals is refused until they are whole again. Roll out readers (game client, mobile, site) first and this flag last (the production compose never sets it: a guard test in `scripts/check-map-editor-deploy.test.mjs` says so) |
| `TRUST_PROXY` | `1` | proxy hops to trust (`false` turns it off) |

A bad number or URL stops the start with a message naming the variable. With no hub settings the server still starts and serves reads; sign-in is what answers 503.

### Positions between cells (`FREE_PLACEMENT`)

A position (`x`, `y` of a room, an area or a continent, and a box's `w`, `h`) is a number with at most two decimals (core `positions.ts`); `z` is always whole. The flag decides only whether a **save** may carry a decimal; every reader accepts one regardless, and the stored copy is always read with decimals allowed, so switching the flag off never locks the file (the next save is refused until its decimals are whole again). `GET /api/whoami` carries `freePlacement` so the editor shows or hides its **Snap to cells / Free** switch.

**Rollout order: readers first, flag last.** A map saved with a decimal is refused whole by an older build of any reader. The renderer bundle `worldmap2.js` (site and phone) is regenerated by `scripts/publish-map-renderer.mjs` and committed in the DSL repository by the owner; the game client, the Copilot server, the site pages and the phone read only a room's `z`, so they pass decimals through. Only then does the owner set `FREE_PLACEMENT=true` on a host. Rollback is the reverse: unset it; positions already saved stay readable and drawn.

```mermaid
flowchart LR
  S["Editor save"] --> V["Server validator: two decimals only when the host flag is on"]
  V --> W["Working copy"]
  W --> P["Publish slices"]
  P --> C["Every viewer draws and routes with two-decimal positions"]
```

## Deploying

The server runs as `shattered-maps-server` in both compose files (`deploy/docker-compose.shattered-archive-experimental.yml` and `deploy/docker-compose.yml`), built from `deploy/shattered-maps-server.Dockerfile` (the core is built after `merc-area` because its barrel re-exports the Merc exporter). The editor page is the `shattered-maps-client` image, which is also what `maps.shatteredarchive.dev` serves; on the editor host it asks `/api/whoami` and switches itself on. `maps.shatteredarchive.dev` (the read-only display, `deploy/nginx/edge-maps.conf`) stays dev-only and is not touched.

| Piece | Where |
|---|---|
| nginx host | `map-editor.shatteredarchive.dev`: the HTTP block in `deploy/nginx/edge-subdomains.conf` and the HTTPS block in `deploy/nginx/includes/tls-dev.conf`, which must stay route-for-route identical (`scripts/check-map-editor-deploy.test.mjs` compares them) |
| edge limits | zones `maps_read` (every request) and `maps_write` (anything but GET and HEAD); `/api/worlds/(dsl\|sandbox)/map` allows a body of 96 MiB (above the server's 64 MiB default) and waits 120 s; `load`, `replace` and `replace/preview` take 64k and wait 120 s because the server reads its source first (longer than the server's own largest deadline); the rest of `/api/` 64k |
| DSL map folder | mount at `/world-map`, `DSL_WORLD_MAP_DIR=/world-map`. Production: `SHATTERED_MAPS_DSL_PUBLISHED`, the PUBLISHED folder only, read-only, never the audited file, with no publish switch and no release folder. Dev machine (the dev compose only; no shell variable needed): `/world-map` is the folder the local DSL site serves (`copilot-server/world-map/audited` in the DSL working tree) and `/world-map-release` is the DSL repository's `Server.Web.Public/wwwroot/data/world-map`, both writable, publishing on. In the shell, `SHATTERED_MAPS_DSL_WORLD_MAP` and `SHATTERED_MAPS_DSL_WORLD_MAP_RELEASE` name other folders, and `SHATTERED_MAPS_DSL_PUBLISH=false` with `SHATTERED_MAPS_DSL_WORLD_MAP_MODE=ro` turns publishing off (never in `deploy/.env`) |
| Builder | `BUILDER_URL=http://mud-builder-server.shatteredarchive.dev:61000` (the Builder's network alias), plus `SANDBOX_WITHHOLD` (dev: `arkane_*,lesserimpact.are`) |
| data | named volume `shattered-maps-data` at `/data` (the container runs as user `node`) |
| service key | `apps/shattered-maps-server/secrets/shattered-service.key`, git-ignored, mounted read-only at `/secrets` |
| hub | `SERVICE_REGISTRY` entry `shattered-maps-server`, redirect URI `https://map-editor.shatteredarchive.dev/api/sso/callback` |
| local name | `deploy/scripts/add-hosts.ps1` / `.sh` add `127.0.0.1 map-editor.shatteredarchive.dev` |

Steps that are the owner's:

1. Mint the service key: `pnpm --filter @shatteredarchive/auth-server register-service shattered-maps-server` against the hub's data folder, and put the private half at the path above. Without it the server starts and serves reads, and sign-in answers 503 naming what is missing.
2. Add the hosts entry (the scripts above), and in production the DNS name, the certificate name and the front-proxy block (`shattered_archive.site` and `ssl-cert.md` in the DSL repository).
3. Set `SHATTERED_MAPS_DSL_WORLD_MAP` in the shell (not in the tracked `deploy/.env`) to the folder the local DSL site serves, recreate `shattered-maps-server` (`docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build --no-deps shattered-maps-server`), reload the edge nginx (`nginx -t` first: it has not been run for the new `/api/worlds/...` locations), grant roles as above, and then open the page as a builder and press Load from source on each world. The first Simulacrum load reads every area file the Builder lists (the dev Builder lists 144, of which the withhold list holds back the Arkane set).

Port 22000 is published on loopback only in the dev compose (`127.0.0.1:22000`); production reaches it only through the edge.

### Real host (production): the owner's steps

Nothing on the production host changes until these are run, in this order. The files are already in place: the `shattered-maps-server` and `shattered-maps-client` services and the `shattered-maps-data` volume in `deploy/docker-compose.yml`, the `map-editor` block of the docker edge (both nginx trees), and the front-proxy block in the DSL repository (`nginx/shattered_archive.site`, next to the scrum-poker block).

1. **DNS.** An A record for `map-editor.shatteredarchive.dev` pointing at the front proxy, like the other `.dev` app names. It must resolve before step 2, or the whole certificate request fails (the pre-flight loop in `ssl-cert.md` checks it).
2. **Certificate.** The front-proxy block reuses the `shatteredarchive-dev-apps` lineage, which does not have the new name yet, so a browser sees a valid certificate for the wrong name until it is re-issued. Re-issue with the FULL seven-name `-d` list (omitted names are dropped, not kept); the command is in `ssl-cert.md`, section "shatteredarchive-dev-apps":

   ```
   sudo certbot certonly --nginx --key-type ecdsa \
     --cert-name shatteredarchive-dev-apps \
     -d scrum-poker.shatteredarchive.dev -d auth.shatteredarchive.dev -d build.shatteredarchive.dev \
     -d game-client.shatteredarchive.dev -d soulsteel.shatteredarchive.dev \
     -d simulacrum.shatteredarchive.dev -d map-editor.shatteredarchive.dev
   sudo nginx -t && sudo systemctl reload nginx
   ```
3. **Service key.** Register the service with the production hub and put the private half at `apps/shattered-maps-server/secrets/shattered-service.key` on the production host (mode readable by the container's `node` user, never committed): `pnpm --filter @shatteredarchive/auth-server register-service shattered-maps-server`. The hub's `SERVICE_REGISTRY` entry for `shattered-maps-server` (redirect URI `https://map-editor.shatteredarchive.dev/api/sso/callback`) is already in the production compose; restart the production `auth-server` so it reads it.
4. **Build and start the two services:** `docker compose -f deploy/docker-compose.yml up -d --build shattered-maps-server shattered-maps-client`, then reload the production edge so it picks up the new host (`docker compose -f deploy/docker-compose.yml up -d --no-deps nginx`). Check `GET https://map-editor.shatteredarchive.dev/api/whoami` answers `{"signedIn":false,...}` JSON and the page loads.
5. **First maps.** Set `SHATTERED_MAPS_DSL_PUBLISHED` on the production host to the DSL's published slice folder (the folder the live DSL site serves, nothing private) before step 4, and leave `SANDBOX_WITHHOLD` unset there (an entry that matches no listed file refuses the load, and production has no Arkane mirror). Once the services are up, a builder opens the page and presses Load from source on each world; until then both show the Open a map screen. A map with no source can still be imported with `import-map --world <dsl|sandbox>` (see Loading a map on the host).
6. **First accounts.** The first hub owner or admin to sign in becomes the owner on its own (the bootstrap). To grant other accounts use `POST /api/roles` as that owner, or from the hub's account list: `docker exec shatteredarchive-prod-shattered-maps-server node dist/cli/grant-role-bin.js grant <accountId> <username> <tier>`. An account with no row is a viewer and may read only.
7. **Check as a signed-in account.** Sign in from the page, change something, Save, reload; then check a viewer cannot save (the controls are off and a direct `PUT /api/map` answers 401 or 403).

To roll back, remove the `map-editor` block from `shattered_archive.site` and the docker edge and stop the two services; the working copy stays on the `shattered-maps-data` volume.

## Workflows (as built)

### Editing the shared map

```mermaid
flowchart TD
  A["Open the map-editor host"] --> P["Probe GET /api/whoami"]
  P -->|"not JSON or 404"| S["Standalone, as on maps. (browser only)"]
  P -->|"JSON"| L["GET /api/worlds, then GET /api/worlds/:world/map (anonymous is fine, ETag)"]
  L --> V["Anonymous: view only"]
  L --> T["Signed in: whoami.can says what is enabled"]
  T --> C["Arrange or edit (trusted), create entries (builder)"]
  C --> Dr["Draft kept in the browser, per world, while there are unsaved changes"]
  C --> Sv["PUT /api/worlds/:world/map with baseRevision and X-Requested-With"]
  Sv --> G{"Server compares with the stored copy by id"}
  G -->|"no cookie"| U["401 nothing stored"]
  G -->|"only modified entries, trusted or higher"| W["Write the working copy, revision + 1, one audit line"]
  G -->|"an added entry, builder or higher"| W
  G -->|"tier too low"| X["403 nothing stored"]
  G -->|"an entry removed that the account did not add"| R["403 nothing stored"]
  G -->|"stale base revision"| K["409 with the current revision, the editor reloads, the draft is kept"]
  W --> F["A save publishes nothing: the owner publishes with the scripts, or a builder presses Publish (next diagram)"]
```

### Publishing the DSL map to the game clients

Two steps, each asked first: Save to server (a confirm that names the revision it would make and says saving does not publish) and Publish (a confirm that names both folders). The page also shows why Publish is closed when the published folder is newer than the editor's copy.

```mermaid
sequenceDiagram
  participant E as Editor page
  participant S as Maps server
  participant G as Staging folder (the local DSL site)
  participant R as Release folder (DSL repository wwwroot)
  participant O as Owner
  E->>E: Save to server asks first, Cancel stores nothing
  E->>S: PUT map with base revision, once confirmed
  S-->>E: saved, revision N
  E->>S: GET worlds, publish folder state is current, newer, unknown, empty or unreadable
  E->>E: Publish closed with the reason unless current or empty
  E->>S: POST publish with revision N, once confirmed
  S->>S: check switch, tier, revision N saved and not yet published
  S->>G: read the manifest, refuse 409 folder-changed unless it is the set this copy was aligned with
  S->>R: read the manifest, refuse 409 release-newer if it is dated after the staging one
  S->>G: write the slices, then the manifest, then remove stale slices
  S->>R: the same files again
  S->>S: record the alignment, the marker published-dsl.json and one audit line
  S-->>E: published, versionId, counts, released
  O->>O: review and commit the DSL repository, then deploy (production shows it after that)
```

### Signing in

```mermaid
sequenceDiagram
  participant B as Browser
  participant E as Edge
  participant S as Maps server
  participant H as Auth hub
  B->>E: GET /api/sso/start
  E->>S: forward
  S-->>B: 302 to the hub authorize page with the redirect URI of the map-editor host
  B->>H: sign in
  H-->>B: 302 to /api/sso/callback with a code
  B->>E: GET /api/sso/callback
  E->>S: forward
  S->>H: exchange the code with the service private key
  H-->>S: access token
  S-->>B: set the cookie (HttpOnly, SameSite Lax, Path /api, Secure on https) and redirect to the editor
  B->>S: PUT /api/worlds/:world/map with the cookie and X-Requested-With
  S->>H: introspect the token
  H-->>S: account id and username
  S->>S: tier from roles.json, then decide
```

### Flagging a room or link, and the review queue

```mermaid
flowchart TD
  A["Trusted selects a room or link"] --> B["Flag for review with a note (500 characters at most)"]
  B --> C["POST /api/worlds/:world/flags, an open flag stored with the account"]
  C --> D["Builder: the Review queue lists open flags"]
  D --> E["Builder goes to the target, edits or creates, saves"]
  E --> F["POST /api/worlds/:world/flags/:id/resolve with resolved or dismissed and a note"]
```

### Opening a world on the page

```mermaid
flowchart TD
  A["Page loads"] --> B["ServiceGate probes GET /api/whoami"]
  B -->|"no server"| S["Standalone Mapper"]
  B -->|"server answers"| W["GET /api/worlds lists dsl and sandbox with revision, empty flag and source status"]
  W --> P["Pick the last used world if it still has a map, else the first with one, else none"]
  P -->|"a world is picked"| C["GET /api/worlds/:world/map"]
  P -->|"every world is empty"| H["Open a map screen with a card per world"]
  C --> E["Editor for that world, with the world switcher beside the account bar"]
  C -->|"the picked world is empty"| H
  H -->|"Load from source (builder or higher)"| L["Load a world from its source"]
  H -->|"Start with an empty map (builder or higher)"| E
  E -->|"switch world"| F["Keep this world's unsaved work as its draft, then load the other"]
  F --> C
```

A switch is refused while a save or load is running, and asks first if the browser could not keep the draft.

### Filling an empty world at start

```mermaid
flowchart TD
  A["Server starts and listens"] --> B["A pass over the worlds"]
  B --> C{"World has a source?"}
  C -->|"no"| N["Skipped: stays empty"]
  C -->|"yes"| D["Under the world's lock: still revision 0?"]
  D -->|"no, a Load or save got there first"| K["Left alone, source never read"]
  D -->|"yes"| R["Read the source under the deadline"]
  R -->|"fails"| F["Log a reason code, world stays empty"]
  R -->|"a usable map"| W["Commit revision 1 as system, audit line load"]
  F --> T["Wait 5 s, doubling to 10 min, then run a pass again"]
  T --> B
```

### Loading a world from its source

```mermaid
sequenceDiagram
  participant U as Builder in browser
  participant S as Maps server
  participant R as Source reader
  participant F as DSL folder or Builder
  U->>S: POST /api/worlds/dsl/load (same origin, X-Requested-With)
  S->>S: check origin, session, tier builder, world id known, source configured
  S->>S: under the world lock the revision must be 0, else 409 not-empty
  S->>R: read(signal, deadline)
  R->>F: dsl reads manifest and slices, sandbox lists areas then fetches each file
  F-->>R: slices or areas
  R->>R: publishedMap or withhold then mapFromMerc, then strict readMap and size cap
  R-->>S: map or a named failure
  S->>S: commit revision 1 as the account, audit action load with world and counts
  S-->>U: 200 with the new revision, or 409, 502, 503, 504 with a short reason
```

### Replacing a filled copy from its source

```mermaid
flowchart TD
  A["Manager opens Replace from source in the header"] --> B["POST replace/preview reads the source and compares it with the shared copy"]
  B --> C["The dialog lists added, set back and lost entities, the positions that reset, the flags kept and the flags to close"]
  C -->|"Cancel"| X["Nothing changed"]
  C -->|"Replace"| D["POST replace with baseRevision, the source is read AGAIN, the preview is not trusted"]
  D -->|"baseRevision is stale"| E["409 stale-revision, the dialog asks to review again"]
  D -->|"ok"| F["Commit: previous copy kept as working-copy.prev.json, log kept, arranged reset, flags whose target survives stay open, the rest closed as dismissed with the note replaced from source"]
  F --> G["The page loads the new copy, unsaved work stays as a draft that can only be downloaded"]
```

### Reaching the host

```mermaid
flowchart TD
  U["Public browser"] --> FP["Front proxy block in the DSL repository (nginx/shattered_archive.site)"]
  FP --> EDGE["Docker edge (HTTP tree)"]
  L["Browser on the dev machine"] --> EH["Docker edge (HTTPS tree, wildcard dev certificate)"]
  EDGE --> V{"map-editor vhost"}
  EH --> V
  V -->|"/api/ and = /health"| SRV["shattered-maps-server 22000"]
  V -->|"/"| CLI["shattered-maps-client (static)"]
  SRV --> D["Data folder on the shattered-maps-data volume"]
```

## Personal data

Account ids and usernames (in `roles.json`, `flags.json`, `audit.jsonl` and the saved copy's `savedBy`) are Personal data. They live only in the data folder. No stdout log line carries them.

## Tests

`apps/shattered-maps-server/src/*.test.ts` (the map routes in `map-routes.test.ts`, the world list, load and replace in `world-routes.test.ts`, the plan in `replace.test.ts`, the readers in `sources/*.test.ts` against a temp folder and a local fake Builder, the stored shape pinned by `src/fixtures/working-copy.golden.json`), run with `pnpm --filter @shatteredarchive/shattered-maps-server test`. The Builder's area JSON in `src/testing/builder-areas.fixture.json` is invented. The editor page's side is `apps/shattered-maps-client/src/neutral/service/*.test.ts(x)` and the world components' tests; `scripts/check-map-editor-deploy.test.mjs` guards the compose files and both nginx trees (publishing off and read-only by default on dev, absent from production). The publish side is `publisher.test.ts` (byte parity with `publish-audited.mjs`), `publish-state.test.ts` and `world-routes.publish.test.ts` on the server, and `PublishDialog.test.tsx`, `AccountBar.test.tsx` and the publishing tests of `serviceState.test.tsx` and `serviceClient.test.ts` on the page.
