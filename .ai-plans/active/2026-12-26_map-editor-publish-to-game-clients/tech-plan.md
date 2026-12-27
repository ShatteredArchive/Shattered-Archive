# Tech plan: Map editor: publish the saved map so the web game client and mobile client show it

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-26
Standards: docs/standards/typescript.md (Shattered-Maps section, Types, Errors, Async and state, Security-sensitive code, Testing) · docs/standards/scss.md
Data classification: internal (the DSL map is private to the DSL repository and never committed here; the audit file holds Personal data as before)
Edge-case catalog: service-permission-gates.md (GATE), source-imports.md (SRCIMP), local-only-features.md (LOCAL), test-environments.md (TESTENV) · Classifiers added (user-approved): none proposed

## Goal

A builder-or-higher account presses **Publish** in the map editor on the DSL world and the server writes the published slices (one gzip file per
area and `manifest.json`) into the DSL site's world-map folder, the folder the production build ships, so the web game client and the mobile
client show the saved map after the owner's next deploy. The server only does it when the host switched it on, only from the saved copy, with
the revision the visitor saw, and with an audit line. Owner decisions recorded in scope.md bind this plan: the target is the folder the
production build ships; builder and higher may publish; the DSL world first.

## Out of scope

Deploying to production (the owner's), committing the DSL repository, saving to the Builder, the Simulacrum's map (no production route exists for
it: `docs/shattered-maps/world-map-api.md:351-355`), changing the published format, an undo of a publish.

## Workflows (before and after)

### W1 — From a saved edit to the game clients        changed by: Phases 3, 4
Before (a save publishes nothing: `docs/shattered-maps/map-editor-server.md` "a save publishes nothing"; the script is `services/shattered-maps-core/scripts/publish-audited.mjs:1`)
```mermaid
sequenceDiagram
  participant E as Editor page
  participant S as Maps server
  participant O as Owner by hand
  participant F as DSL world-map folder
  E->>S: PUT map with base revision
  S-->>E: saved, revision N
  O->>O: export the audited file, run publish-audited.mjs
  O->>F: slices and manifest written
  O->>O: commit the DSL repository and deploy
```
After
```mermaid
sequenceDiagram
  participant E as Editor page
  participant S as Maps server
  participant F as DSL world-map folder
  participant O as Owner
  E->>S: PUT map with base revision
  S-->>E: saved, revision N
  E->>S: NEW POST publish with revision N
  S->>S: NEW check flag, tier, revision, build slices under the lock
  S->>F: NEW write slices then manifest, remove stale slices
  S-->>E: NEW published, versionId, counts
  O->>O: commit the DSL repository and deploy (unchanged)
```

## Standards applied

- TypeScript, server: kebab-case modules co-located with tests; hand-written validators (body cap, unknown fields refused); every write route decides from the server's own role store (GATE-01); no names in stdout (`docs/standards/typescript.md` Security-sensitive code).
- TypeScript, client: camelCase helpers beside `serviceClient.ts`, PascalCase components with one SCSS module each (Shattered-Maps section).
- Tests assert concrete behaviour and cover every added branch; injected clock and folder so a test needs no real site folder.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/shattered-maps-server/src/publisher.ts` (new) + `publisher.test.ts` | - | - | builds the slices with core `publishAudited`, gzips, computes the version id the way the script does, writes slices then manifest, removes stale slice names; refuses a `candidates` folder and a non-audited manifest | 1 |
| `services/shattered-maps-core/scripts/publish-audited.mjs` | 40-47, 112-128 | `versionIdOf`, the write loop | unchanged; read as the reference the server's output is compared with | 1 |
| `apps/shattered-maps-server/src/config.ts` | 25-26, 97 | `dslWorldMapDir`, `DSL_WORLD_MAP_DIR` | `DSL_WORLD_MAP_PUBLISH` (host flag, off by default) read into `dslPublishEnabled` | 2 |
| `apps/shattered-maps-server/src/permissions.ts` | 12, 20-30, 46-65 | `Action`, `REQUIRED`, `Capabilities` | action `publish: 'builder'`, capability `publish` | 2 |
| `apps/shattered-maps-server/src/audit-log.ts` | 17 | `action:` union | add `publish` | 2 |
| `apps/shattered-maps-server/src/publish-state.ts` (new) | - | - | per-world `published-<world>.json` in the data folder: revision, version id, time (no names) | 2 |
| `apps/shattered-maps-server/src/world-routes.ts` | 99-130, 176-215 | `NEEDS`, `authorise`, `/replace` | `POST /api/worlds/:world/publish` under the world's lock; the worlds list gains `publish` per world | 3 |
| `apps/shattered-maps-server/src/app.ts` | 68, 73 | `capabilities(...)` | nothing new beyond the capability key (whoami carries it) | 2 |
| `apps/shattered-maps-client/src/neutral/service/serviceClient.ts` | 33, 174, 197, 227, 493-501 | `replace`, `keys`, `replaceFromSource` | `publish` key, the call and its outcome reader | 4 |
| `apps/shattered-maps-client/src/neutral/service/serviceState.tsx` | 124-135, 190-205 | `flushDraft`, reload | `publishNow`, the published marker, refusal while there are unsaved changes | 4 |
| `apps/shattered-maps-client/src/neutral/components/PublishDialog.tsx` (new, + scss + test) and `AccountBar.tsx` | - | - | the button, the confirm that says what it writes, the outcome | 4 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | 854 | `/world-map:ro` | mount mode and the publish flag from the shell, defaults stay read-only and off | 5 |
| `scripts/check-map-editor-deploy.test.mjs` | - | - | asserts the production compose has no maps server mount and the dev default stays `ro` | 5 |
| `docs/shattered-maps/map-editor-server.md`, `app.md`, `user-guide.md`, `world-map-api.md`, `continent-layout.md` | - | - | document Publish, the flag, the audit entry; "a save publishes nothing" stays true and says what Publish adds | 5 |
| `apps/shattered-maps-server/src/.annotated`, `apps/shattered-maps-client/src/neutral/.annotated`, `.../components/.annotated` | - | - | new files and the constraints the code cannot tell | 5 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | GATE-01 | anonymous, garbage cookie, trusted tier, and a claimed higher tier in header or body post to publish | 401 or 403, folder byte-identical, no audit line | P3 `world-routes.publish.test.ts` |
| E2 | GATE-02 | (amended: see A1) missing base, stale base, two publishes at once | 400 missing, 409 stale with the current revision, one success and one 409 for two awaited publishes; folder unchanged on refusal | P3 same file |
| E3 | GATE-03 | foreign `Origin`, no custom header | refused, nothing written, no CORS headers | P3 same file |
| E4 | GATE-04 | hostile world ids on the publish and state routes; `sandbox` | 404 for unknown ids, `not-publishable` for `sandbox`; no folder touched | P3 table test |
| E5 | SRCIMP-01 | the build or any write fails (bad map, unwritable folder, full disk) | the answer names a short reason, the manifest is written last so a failure leaves the old manifest, no stray temp files | P1 `publisher.test.ts`, P3 |
| E6 | SRCIMP-01 | names written | only `<slug>.json.gz`, the slug pattern is `PUBLISH_SLUG`; stale removal touches only names the previous manifest listed and that match the pattern | P1 test |
| E7 | LOCAL-01, LOCAL-02 | the production compose or image | (dev default superseded: see A3, now on) no maps-server mount of the DSL folder in production, no switch, no release folder; dev default mount `ro` and the flag off | P5 `check-map-editor-deploy.test.mjs` |
| E8 | LOCAL-05 | docs and compose | (amended: see A3) no private address or personal host committed; the dev compose names the two DSL folders by their repository path like its other mounts, and the shell variables override them | P5 scan |
| E9 | TESTENV-01 | browser check | dev origins only, scripted server answers, nothing real is written | P4 `map-editor-view-check.mjs` section |
| E10 | - | the flag is off or the folder is not configured | publish answers 503 `publish-off` and the page shows no Publish button; nothing read | P2, P3 tests |
| E11 | - | the folder is a `candidates` folder, or its manifest is not audited | refused with a fixed reason, nothing written (as the script) | P1 test |
| E12 | - | the page has unsaved changes | Publish is disabled with the reason "Save to server first" (the server publishes its saved copy, not the page's) | P4 test |
| E13 | - | (amended: see A2) an older server with a newer page, or the reverse | the page only enables Publish when `whoami.can.publish` is true; a server without the key is still read as a server (the key list is extended in the same release as the server) | P4 `serviceClient.test.ts` |
| E14 | - | revision 0 (empty world) | refused 409 `empty`, nothing written | P3 test |
| E15 | - | the map fails `publishAudited` (errors list) | 422 with the first problems (ids, no free text), nothing written | P1, P3 tests |
| E16 | - | `published-<world>.json` missing, unreadable or damaged | read as "never published", never an error; written only after a successful publish | P2 test |
| E17 | - | the audit line | holds account id, name, revision, version id, counts; nothing goes to stdout | P3 test |
| E19 | - | the staging folder's version is not the one the editor's copy was last aligned with (a scripted publish happened since) | publish is 409 `folder-changed` (`state: newer`), nothing written; the page closes Publish and says the published map is newer | P6 route test, P7 state and bar tests |
| E20 | - | no alignment is recorded (a copy loaded before this check) | 409 `folder-changed` (`state: unknown`), nothing written; the way out is Replace from source | P6 route test, P7 tests |
| E21 | - | when the alignment is recorded | on seed, Load and Replace of the DSL world (from the manifest read with the map) and after a successful publish (the new version); never for the Simulacrum | P6 tests per event |
| E22 | - | two folders: a bad second folder, a write failing after the first | every folder is checked before any write (nothing written when one is refused); a failure after the staging write is 503 `publish-partial`, the alignment is updated, the marker is not, a retry of the same revision works | P6 publisher and route tests |
| E23 | - | the release folder is dated after the staging folder | 409 `release-newer`, nothing written | P6 route test |
| E24 | - | the release folder is the same as the source folder, or the switch is off | start refuses the first; with the switch off the release folder is ignored | P6 config test |
| E25 | - | the page's view of the folder goes stale (a script publishes while it is open) | the server answer is the rule: a 409 `folder-changed` marks the page's state newer and closes Publish; Replace success marks it current | P7 state tests |
| E26 | - | a Save or Publish pressed by mistake | the button only opens a confirm; Cancel, Escape and a click outside save and publish nothing; the confirm says what changes | P7 dialog tests, browser check |
| E27 | - | the dev defaults are now ON | production names no switch, no release folder, no writable mount; dev names only the two DSL folders; `false`/`ro` turn it off | P8 guard test |
| E28 | - | the manifest is garbage or huge, or read on every list request | `unreadable`, never a crash; a cached read until the file changes | P6 folder-state tests |
| E29 | - | a manifest without a string `versionId` | state `unknown` (publish refused with the same way out) | P6 tests |
| E18 | - | the private audited map of the DSL (not touched here) is older than the editor's copy | documented as the owner's decision when the next scripted publish runs; the page's confirm says the editor's copy becomes the published one | P5 docs |

Classifiers not applicable: LOCAL-03 (no new workspace project), LOCAL-04 (no second local-only feature), TESTENV-02 to TESTENV-05 (no certificate fixtures, game connection, device or interception).

## Verification toolbox

- Server: `pnpm --filter @shatteredarchive/shattered-maps-server test` (add `--coverage --collectCoverageFrom=src/publisher.ts` etc., flags without `--`); typecheck `pnpm --filter @shatteredarchive/shattered-maps-server exec tsc --noEmit -p .`; lint `pnpm exec eslint <files>`.
- Client: `pnpm --filter @shatteredarchive/shattered-maps-client test`, `tsc --noEmit -p .` and eslint in `apps/shattered-maps-client`.
- Script parity runs inside the server test (it runs the script on the golden map); the deploy guard is a root script: `pnpm test:guards` (includes `scripts/check-map-editor-deploy.test.mjs`).
- API check: against the dev maps server with a temporary folder (never the real DSL folder): a POST with the editor's own cookie is not available to a script, so the API check runs through the browser script with scripted answers plus the server's own route tests; a real-folder publish is the owner's step.
- Browser: `node map-editor-view-check.mjs` from `C:/Projects/Shattered-AI/tools/browser-test` (dev origins, scripted answers).
- Docs: `node scripts/check-doc-impact.mjs <item folder>` must report 0 unresolved.

## Phases

### [x] Phase 1 — The publisher writes the same files the script does
Goal:        a server module turns a map into slices and a manifest in a folder, byte-identical to `publish-audited.mjs` for the same map and date
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 `apps/shattered-maps-server/src/publisher.ts` (new): `publishToFolder(map, dir, { date })` using core `publishAudited`, gzip level 9, the script's `versionIdOf`, slices then manifest, stale removal by the previous manifest and the slug pattern; refuses a `candidates` segment and a non-audited existing manifest; writes through a temp name then rename.
- [x] 1.2 Tests `publisher.test.ts`: same output as the script on the golden fixture (build core, run the script into one temp folder and the module into another, compare file bytes); stale file removed only when listed before and slug-shaped; `candidates` folder and non-audited manifest refused (E11); `publishAudited` errors give an `ok: false` with nothing written (E15); a write failure leaves the old manifest (E5); only slug names are written (E6).
- [x] 1.3 Docs and indexes: server `.annotated` entry for `publisher.ts` (constraint: output must match the script, which stays the reference). Documentation of the feature lands in Phase 5; none else here.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all server tests · coverage of `publisher.ts` · doc-impact 0 unresolved

State on exit: the module exists and is tested; nothing calls it.

### [x] Phase 2 — Switch, permission and published state
Goal:        the host flag, the `publish` permission, the audit action and the per-world published marker exist and are tested
Depends on:  Phase 1
Workflow:    none

Work
- [x] 2.1 `config.ts`: `DSL_WORLD_MAP_PUBLISH` into `dslPublishEnabled` (true only for the exact value `true`, and only with `dslWorldMapDir`).
- [x] 2.2 `permissions.ts`: `publish: 'builder'` and the capability; `audit-log.ts`: action `publish`.
- [x] 2.3 `publish-state.ts` (new): read and write `published-<world>.json` (revision, version id, time), damaged or missing reads as never published (E16).
- [x] 2.4 Tests: `config.test.ts` (flag values), `permissions.test.ts` (trusted no, builder and higher yes, anonymous and unknown tier no), `publish-state.test.ts` (round trip, missing, damaged, unwritable); E10, E16.
- [x] 2.5 Docs and indexes: server `.annotated` entries.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all server tests · coverage · doc-impact 0 unresolved

State on exit: `whoami.can.publish` is true for builder and higher; the client ignores the extra key until Phase 4.

### [x] Phase 3 — The publish route
Goal:        `POST /api/worlds/dsl/publish` publishes the saved copy under the lock and says what it wrote; the worlds list says whether publishing is on and what was last published
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 amended: see A1. `world-routes.ts`: `POST /api/worlds/:world/publish` `{baseRevision}` through the same checks as `authorise` (world, account, roles file, tier, flag), under `world.store.withLock`: refuse revision 0, a stale base, then `publishToFolder`, write the published state, append the audit line; the worlds list gains `publish: { enabled, publishedRevision, versionId, publishedAt }` for the DSL only.
- [x] 3.2 Tests `world-routes.publish.test.ts`: E1 to E5, E10, E14, E15, E17 with a temp folder; the response carries counts and version id, no folder path.
- [x] 3.3 API check: the route tests run against the real express app with the real publisher and a temp folder; the response shape is recorded in test-results.md.
- [x] 3.4 Docs and indexes: `.annotated` for the route; the developer doc lands in Phase 5.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all server tests · coverage · API check · doc-impact 0 unresolved · the After diagram of W1 matches (server half)

State on exit: the server can publish; no page offers it.

### [x] Phase 4 — The Publish button, confirm and marker
Goal:        a builder sees Publish on the DSL world, reads what it does, confirms, and sees "Published r<N>"
Depends on:  Phase 3
Workflow:    W1

Work
- [x] 4.1 (amended: see A2) `serviceClient.ts`: `publish` in the capability keys (and the fake in `src/testing/serviceFakes.ts`), `publishWorld(world, baseRevision)` and its outcome reader (E13).
- [x] 4.2 `serviceState.tsx`: `publishNow`, refusal while there are unsaved changes (E12), the marker from the worlds list.
- [x] 4.3 `PublishDialog.tsx` (+ scss module + test) and `AccountBar.tsx`: the button (DSL only, `can.publish`, flag on), the confirm text ("This writes the files the web game client and the mobile client read. Production shows it after the owner's next deploy."), refusals as notices, the dark theme and focus rules the Replace dialog follows.
- [x] 4.4 Tests: `serviceClient.test.ts` (key list, outcome reader, 409, 403, 503), `serviceState.test.tsx`, `PublishDialog.test.tsx`, `ServiceGate.test.tsx` (visitor kinds), `AccountBar.test.tsx`; E9, E12, E13.
- [x] 4.5 UI check: `map-editor-view-check.mjs` section with scripted answers: Publish visible for a builder, disabled while unsaved, the confirm, the marker; shot `phase-04_publish.png` (dev origin, nothing written).
- [x] 4.6 Docs and indexes: client `.annotated` entries.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all client and server tests · coverage · UI check · doc-impact 0 unresolved · the After diagram of W1 matches

State on exit: the feature works end to end when the host turns it on.

### [x] Phase 5 — Deploy switch, guards, documentation and showcase
Goal:        the dev stack can turn Publish on without changing the safe default, and the docs say what it does
Depends on:  Phase 4
Workflow:    W1

Work
- [x] 5.1 (superseded for the dev stack: see A3) `docker-compose.shattered-archive-experimental.yml:854`: the mount mode and `DSL_WORLD_MAP_PUBLISH` come from the shell, defaults `ro` and off; comments say a publish writes into the DSL working tree and the owner commits.
- [x] 5.2 `scripts/check-map-editor-deploy.test.mjs`: the guards of E7 and E8.
- [x] 5.3 Docs: `map-editor-server.md` (route, flag, audit, state file, the W1 After diagram), `app.md`, `user-guide.md` (end users: what Publish does and that production follows the owner's deploy), `world-map-api.md` and `continent-layout.md` (the editor is a second way to publish), E18 wording.
- [x] 5.4 Final checks for every touched package with coverage, rebuild of the dev server and client, `check-doc-impact` 0 unresolved, showcase shots `showcase_01_publish.png` and `showcase_02_published.png`.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all tests of server, client and `pnpm test:guards` · coverage · UI check · doc-impact 0 unresolved · W1 After diagram copied into the developer doc

State on exit: complete; the owner's steps are turning the flag on, committing the DSL folder and deploying.

### [x] Phase 6 — Server: the proper folder, the release copy, and never replacing newer data (A3)
Goal:        a publish writes the folder the local site serves AND the DSL repository's release folder, and is refused (nothing written) when either folder holds data the editor's copy does not know
Depends on:  Phase 5
Workflow:    W1

Work
- [x] 6.1 `sources/source.ts` + `sources/dsl-folder.ts`: `SourceMap.versionId?`, read from the manifest the map was built from (none when the manifest has no string `versionId`: E29).
- [x] 6.2 `publish-state.ts`: `readBase(world)` / `writeBase(world, versionId)` over `source-<world>.json` `{versionId, at}` (damaged or missing reads as null; the same quiet failure as the marker).
- [x] 6.3 `folder-state.ts` (new): `readFolderManifest(dir)` (`empty` when there is no manifest, `unreadable` when it is not JSON or over the 1 MiB cap, else `versionId` and `publishedAt`; cached by mtime and size) and `folderStatus(base, folder)` giving `current`, `newer`, `unknown`, `empty` or `unreadable` (E19, E20, E28, E29).
- [x] 6.4 `config.ts`: `DSL_WORLD_MAP_RELEASE_DIR` -> `dslReleaseDir`, only with the publish switch on; refused at start when it is the same folder as `DSL_WORLD_MAP_DIR` (E24).
- [x] 6.5 `publisher.ts`: `publishToFolders(map, dirs, options)`: every folder is checked first (candidates folder, unreadable or non-audited manifest) and nothing is written when any fails; the slices are built once and written to each in order, staging first; `publishToFolder` keeps its answer and tests (E22).
- [x] 6.6 `seed.ts`, `world-routes.ts` Load and Replace: after a successful read of the DSL source the base is recorded (E21).
- [x] 6.7 `world-routes.ts`: the worlds list's DSL `publish` gains `folder: {state, versionId, publishedAt}` and `release: boolean`; the publish route adds, after the empty/stale/already checks and before any write: 409 `folder-changed` (`state` newer or unknown, E19, E20), 409 `release-newer` (E23); after the write: the base is set to the new version (E21); a release-folder failure after the staging write is 503 `publish-partial` with the base written and the marker not (E22); the success answer gains `released: boolean`; the audit line gains `released`.
- [x] 6.8 Tests: `dsl-folder.test.ts` (version id read, absent), `publish-state.test.ts` (base), `folder-state.test.ts` (new: all five states, cache, oversize and garbage manifests), `config.test.ts`, `publisher.test.ts` (two folders equal byte for byte, pre-check refuses with nothing written, a failing second folder), `seed.test.ts`, `world-routes.test.ts` (Load and Replace record the base, the list carries the folder block), `world-routes.publish.test.ts` (E19 to E23 over temp folders, the retry after a partial publish succeeds); coverage of every changed file.
- [x] 6.9 Docs and indexes: server `.annotated` entries; `map-editor-server.md` in Phase 8.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-26): server tests, `tsc`, eslint, coverage · doc-impact 0 unresolved

State on exit: the server enforces the rules; no host sets the release folder yet and the page does not show the state.

### [x] Phase 7 — The page: folder state in the bar, and a confirm before Save and Publish (A3)
Goal:        a builder sees that the published map is newer than the editor's copy (and why Publish is closed), and no save or publish happens without a confirm
Depends on:  Phase 6
Workflow:    W1

Work
- [x] 7.1 `serviceClient.ts`: `WorldPublish.folder` and `release` read (optional: an older server has neither), `PublishResult.released`.
- [x] 7.2 `serviceState.tsx`: `publishBlocked` gains the folder reasons (newer, unknown) before the unsaved-changes reason; a publish success sets the folder `current`; a 409 `folder-changed` marks it newer; a successful Replace marks it current; `ServiceCtx` gains `saveSummary` (counts of changed rooms, areas, subzones, links and whether the review log or layout changed, from `diffMap`).
- [x] 7.3 `AccountBar.tsx`: a `role="status"` warning "The published map is newer than this copy" (or "not checked yet" for unknown) with the way out (`Replace from source…` for a manager, "ask a manager" otherwise).
- [x] 7.4 `SaveDialog.tsx` (new, same look and focus rules as `PublishDialog`) and `FileBar.tsx`: `Save to server` opens the confirm ("Save these changes as revision N+1 of The DSL? Everyone sees it. This does not publish.", the counts), the confirm button saves, Cancel and Escape save nothing (E26).
- [x] 7.5 `PublishDialog.tsx`: the text names both places when `release` is true ("your local site and clients" and "the DSL repository's release folder; review and commit it, then deploy") and keeps the sentence about the private audited file.
- [x] 7.6 Tests: `serviceClient.test.ts`, `serviceState.test.tsx` (E25), `SaveDialog.test.tsx` (new), `PublishDialog.test.tsx`, `AccountBar.test.tsx`, `FileBar` tests and every existing test that pressed Save now confirms (`ServiceGate*.test.tsx`, `CreatePanel.test.tsx`, `ReplaceDialog.test.tsx`); coverage 100% of the new code.
- [x] 7.7 UI check: `map-editor-view-check.mjs` sections (Save asks first and Cancel saves nothing, Publish closed with the newer-folder reason and the warning, open after the scripted Replace); shots `phase-07_save-confirm.png` and `phase-07_folder-newer.png`.
- [x] 7.8 Docs and indexes: client `.annotated` entries; the user guide in Phase 8.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-26): client tests, typecheck, lint, coverage · UI check · doc-impact 0 unresolved

State on exit: the page matches the server; the dev stack still has the old defaults.

### [x] Phase 8 — Local default on, guards, documentation, live check and showcase (A3)
Goal:        on the owner's machine a publish works with no shell variables, from and to the right folders, and the docs and guards say so
Depends on:  Phase 7
Workflow:    W1

Work
- [x] 8.1 `docker-compose.shattered-archive-experimental.yml`: `DSL_WORLD_MAP_DIR` mount defaults to the folder the local DSL site serves (the staging `.../copilot-server/world-map/audited`), `rw`; a second mount `/world-map-release` defaults to the DSL repository's `wwwroot/data/world-map`, `rw`; `DSL_WORLD_MAP_RELEASE_DIR` and `DSL_WORLD_MAP_PUBLISH` default on. `SHATTERED_MAPS_DSL_PUBLISH=false` and `SHATTERED_MAPS_DSL_WORLD_MAP_MODE=ro` turn it off.
- [x] 8.2 `scripts/check-map-editor-deploy.test.mjs`: the dev defaults are on and name only the two DSL folders; production still names no switch, no release folder and no writable mount (E27); the machine-path guard keeps production clean.
- [x] 8.3 Docs: `map-editor-server.md` (the two folders, the base file, `folder` in the worlds list, `folder-changed`, `release-newer`, `publish-partial`, the new variable, the one-time Replace, the W1 diagram), `app.md`, `user-guide.md` (Save and Publish confirms, the newer-folder warning), `world-map-api.md`, `.annotated` of `deploy/` and `scripts/`.
- [x] 8.4 Live check: rebuild the dev server and client; `GET /api/worlds` shows `publish.enabled` true, `release` true and the folder state; a real-size publish of the real map into scratch copies of both folders (never the real ones) writes equal files and the same version id; the browser check passes.
- [x] 8.5 Final checks of server, client and `pnpm test:guards`; showcase `showcase_03_save-confirm.png` and `showcase_04_folder-newer.png`; whole-tree `check-doc-impact` 0 unresolved; Final state block.

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all tests of server, client and `pnpm test:guards` · coverage · UI check · doc-impact 0 unresolved · W1 After diagram updated in the developer doc

State on exit: complete; the owner's steps are one Replace from source on the DSL world (the copy there was loaded from the older committed folder), a real publish, reviewing and committing the DSL repository, and deploying.

## Risks and rollback

- The editor's DSL copy comes from the published slices, so a Publish makes the editor's copy the published one; the private audited map the owner's scripts start from does not learn the edit (E18). Rollback: the DSL repository's own history for the folder.
- Builders can change what players see after the next deploy (owner's decision); the confirm text and the audit line are the controls.
- The server and the page must ship together (E13); rollback of the page alone leaves the key unused, harmless.
- Rollback of the feature: switch the flag off and set the mount back to `ro`.

## Plan amendments

- **A1 (2026-12-26, Phase 3, minor)** Original: E2 wants "two publishes at once: one success and one 409"; 3.1 puts the checks of `authorise` before the publish. Found: (a) the world's lock already makes two presses run one after the other, but both carry the same base revision, so nothing would make the second fail; the rule that does is "a revision that is already the published one is a 409 `already-published`" (answer carries the current revision and version id), which is also right for a double click and matches the page's Phase 4 rule (Publish is off while the marker equals the saved revision); a lost `published-dsl.json` simply allows one more publish of the same revision, and any new save allows it too; (b) `authorise` demands a source (load, replace), which publish has not, so its first four checks moved into `whoMay` and `authorise` calls it, with no change of order or of any answer of the old routes; (c) the worlds list entry of the DSL gains `publish: { enabled, publishedRevision, versionId, publishedAt }` and the Simulacrum's entry has no such key (a test in `world-routes.test.ts` that listed the DSL entry exactly was updated); (d) the strict-reader failure that is reachable through the route is the slice-file-name rule (an area id with a dot is a valid id but not a slug), because the stored copy is itself read strictly: the 422 test uses that. Wider impact: `docs/shattered-maps/map-editor-server.md` (route, errors) in Phase 5 names `already-published`; the page (Phase 4) reads `already-published` as "already published", not as a failure.
- **A2 (2026-12-26, Phase 4, minor)** Original: 4.1 adds `publish` to the capability key list and E13 says "a server without the key is still read as a server (the key list is extended in the same release as the server)". Found: `readCapabilities` returns `null` for any missing key, and a `null` whoami means "not the map server": a newer page against an older server would have turned into the browser-only Mapper. `publish` is therefore read as OPTIONAL (`raw.publish === true`, else false) and the eight old keys stay required, so the pairing order of server and page no longer matters (E13 holds without the same-release rule). Also: (a) the marker lives in the bridge (`serviceState.tsx`, initial value from the worlds list entry of the world, updated by a publish and by an "already published" answer), not in a refreshed worlds list, so no gate change is needed; (b) `ServiceCtx` gains `publishInfo`, `publishBlocked`, `publishNow`; Publish is closed for: no publish block, the host off, the account's capability, a running save or load, unsaved changes (E12), revision 0, and a revision that is already the published one (A1); (c) the confirm shows the revision and the area and room counts of the page's map (equal to the saved copy because unsaved changes close the button); (d) `serviceFakes.ts` also gained `PUBLISH_ON`, `publishWorld` and `WHO.builder/manager` with `publish: true`; the sibling repository's `map-editor-view-check.mjs` gained the publish sections. Wider impact: none beyond the files named.
- **A3 (2026-12-26, after Phase 5, owner request, significant, approved by user)** Original: Publish is off and the mount read-only unless two shell variables are set (E7, 5.1); it writes one folder; the DSL world is seeded from whatever `DSL_WORLD_MAP_DIR` names (the older committed `wwwroot` folder in the documented command); Save to server saves at once. The owner asked: (1) enable it by default in the local environment; (2) read from the proper location (the folder the local DSL site serves, `.../copilot-server/world-map/audited`, 395 areas dated 2026-12-26, not the committed `wwwroot` folder of 391 areas dated 2026-11-14); (3) the editor must not replace newer data, and the page must show it; (4) a confirm before anything is saved or published, with the buttons as the only way to persist or publish. Decision (AskUserQuestion, "Staging and wwwroot"): one Publish writes BOTH the staging folder and the DSL repository's `wwwroot/data/world-map`, so a commit and a deploy of the DSL repository ships it. Changes: Phases 6 to 8; 5.1 and E7 are superseded for the dev stack ("amended: see A3": the dev default is now ON and the mount `rw`; production is unchanged and still guarded). New edge cases E19 to E29 below. Wider impact: `SourceMap` gains an optional field (the Builder source is untouched); the worlds list and the publish answer gain optional fields (an older page ignores them: E13 holds); every existing page test that pressed Save now confirms. Not decided here and stated to the owner: the committed `wwwroot` folder gets whatever the staging map holds, including areas the committed one lacks; the editor's DSL copy has to be replaced from the staging folder once (it was loaded from the older folder), by a manager.

## Progress log

- 2026-12-26 Phase 8: 2026-12-26 Phase 8 done: dev compose publishes by default into the two DSL folders, guards revised, docs and indexes updated, live check and showcase done
- 2026-12-26 Phase 7: 2026-12-26 Phase 7 done: Save confirm, folder warning and release wording in the editor; tests and browser check green; a dead unknown branch was removed (see test-results)
- 2026-12-26 Phase 6: server: alignment base, folder state, release folder, publishToFolders, folder-changed / release-newer / publish-partial, worlds list folder block; server 33 suites / 608 tests, 100% coverage
- 2026-12-26 Phase 5: deploy switch (dev default off and read-only), guards for dev and production, docs and indexes, showcase shots; server 567, client 1168, guards 366
- 2026-12-26 Phase 4: client reads can.publish (optional, A2), PublishDialog, AccountBar button and marker, bridge state; client 55 suites / 1168 tests, 100% coverage, browser check ALL OK
- 2026-12-26 Phase 3: `POST /api/worlds/:world/publish` (builder or higher; switch, base revision, empty, stale, already published under the world's lock; slices then manifest; audit line; marker); worlds list gains `publish` for the DSL (A1); server 32 suites / 567 tests, 100% coverage.
- 2026-12-26 Phase 2: `DSL_WORLD_MAP_PUBLISH` -> `config.dslPublishEnabled`; action `publish` (builder) and the whoami capability; audit action `publish`; `publish-state.ts`; server 31 suites / 547 tests.
- 2026-12-26 Phase 1: `publisher.ts` writes the slices and manifest byte-identical to `publish-audited.mjs` (the test runs both); refuses a candidates folder and a non-audited manifest; manifest last, stale removal by the previous manifest and slug shape; server 30 suites / 541 tests.
- 2026-12-26 Activated by /implement-plan (moved from proposed to active); baseline green (test-results.md).
- 2026-12-26 Plan written from scope.md decisions.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes) (2026-12-26)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (2026-12-26)
- [x] The After diagrams are in the developer doc(s) (docs/{service}/...) and match the built behaviour (2026-12-26)
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
