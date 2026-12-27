# Test results: Map editor host with server and permission-gated writes

## Baseline (2026-12-25, before Phase 1)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-client test`
Results: Mapper tests 417/417 (27 suites) green. The server package did not exist yet. Core is not touched by this plan.

## Phase 1 — The server package and the permission table (2026-12-25)
Commands: `pnpm install --lockfile-only`, `pnpm install --frozen-lockfile`, `pnpm --filter @shatteredarchive/shattered-maps-server build|typecheck|test`, `pnpm exec eslint apps/shattered-maps-server/src`, `node scripts/check-workspace-manifests.mjs`, coverage run with `--collectCoverageFrom="src/**/*.ts" --collectCoverageFrom="!src/index.ts"`
Results: build OK · typecheck OK · lint OK (0 problems) · tests 50/50 (5 suites) · coverage app.ts, config.ts, errors.ts, permissions.ts 100/100/100, role-store.ts 98.6 stmts / 100 branches / 100 lines · `check-workspace-manifests`: OK (34 workspace projects).
Tests added: `permissions.test.ts` (each action by each of the six tiers, delete for nobody, anonymous and unknown tiers fail closed, scope argument ignored, the whoami map), `role-store.test.ts` (missing, valid, unknown tier skipped with a row-position warning and no account name, four malformed shapes lock, change picked up while running, a fixed file unlocks, atomic grant/replace/remove, refusal to write over an unreadable file), `config.test.ts` (no env, every setting, Secure cookie rules, proxy trust, six refusals, two URL refusals, process env), `errors.test.ts`, `app.test.ts` (health ok / degraded, hardening headers, no CORS headers even for a foreign Origin, JSON 404, plain 500 for an Error and a non-Error).
Edge cases covered: E9 (missing, corrupt locks and reports degraded, unknown tier skipped; the 503 on a write is exercised in Phase 3 where the write routes exist), E10 (role changed while running, removed row loses access), E19 (all six tier names), E20 (scope accepted and ignored), E29 (`check-workspace-manifests` OK), part of E7/GATE-03 (no CORS headers). 
Classifiers proposed / approved and added / declined: none new this phase.
API: none in this phase (the process was not started; `index.ts` is the bootstrap and is exercised in Phase 5 on the real stack).
Incremental screenshots: none (no UI in this phase).
Docs: `docs/shattered-maps/map-editor-server.md` created (tier table, roles, configuration); `docs/shattered-maps/.ai-context`; `apps/shattered-maps-server/src/.ai-context` and `.annotated`; `docs/ports.md` (22000). End-user: no user-visible effect yet (no route is exposed, nothing is deployed).
Skipped verification: `src/index.ts` is excluded from coverage (process bootstrap: data-folder check, listen, signals); it is started for real in Phase 5.
Doc impact (Phase 1): `check-doc-impact --files <the server files, the root test config, package.json, docs/ports.md, two Dockerfiles, pnpm-lock.yaml>` lists 105 docs, all by file-name collision on generic names (`config.ts`, `errors.ts`, `permissions.ts`, the root test config, `package.json`, the Dockerfile names): `checked, still accurate: none of them describes this new package`. No doc named the new server before this phase. INDEX: `apps/shattered-maps-server/src/` has its `.ai-context` and `.annotated` (new); `apps/shattered-maps-client/src/`, `apps/game-client/...` and `./` come from the owner's other uncommitted work (unrelated change: other items) and are not touched in this phase.

## Phase 2 — Sign-in: hub SSO, session and whoami (2026-12-25)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-server build|typecheck|test`, `pnpm exec eslint apps/shattered-maps-server/src`, coverage run (excluding the process entry files `index.ts`, `cli/grant-role-bin.ts` and `src/testing/`)
Results: build OK · typecheck OK · lint OK · tests 108/108 (9 suites) · coverage of every new file 100/100/100/100 (app, config, cookies, errors, permissions, role-store, same-origin, session-account, sso, cli/grant-role).
Tests added: `cookies.test.ts`, `session-account.test.ts` (not-configured, anonymous without asking the hub, account, username fallback, three anonymous causes, unavailable for a hub error / unreadable key / timeout, the 401/503 mapping, default key reader), `sso.test.ts` (redirect target, 503 naming the missing settings, code exchange arguments, cookie attributes, plain-http, 400, 502 with no hub detail, key unreadable, logout), `app.test.ts` (whoami for anonymous, garbage cookie, no role, trusted, builder, bearer, locked roles, hub down, no hub settings, no account id in the answer; the same-origin guard: missing header, foreign / null / wrong-scheme origin, own origin, Host fallback, an HTTP/1.0 request with no Host, reads unguarded; CORS: no headers on any answer, no preflight answer), `cli/grant-role.test.ts`.
Edge cases covered: E1 (anonymous and garbage token: whoami signed out; the 401 on write routes arrives with the routes in Phase 3, `requireAccount` is proven here), E7/GATE-03 (header, origin, no CORS), E8 (hub error, timeout, unreadable key: unavailable, 503 `hub-unavailable`), E18 (account with no role), E25 (cookie Secure follows https `PUBLIC_URL`; the `trust proxy` setting is configured, proven against the real proxy chain in Phase 5), E35/OPTSVC-01 (no hub settings: server and reads work, sign-in 503 naming the missing variables).
Classifiers proposed / approved and added / declined: none new this phase.
API: none against the running stack (not deployed yet; the HTTP surface is exercised over real sockets in the tests; the stack check is Phase 5).
Incremental screenshots: none (no UI).
Docs: `docs/shattered-maps/map-editor-server.md` (sign-in diagram and rules, whoami, the same-origin rule, granting roles); `apps/shattered-maps-server/src/.annotated`. End-user: no user-visible effect yet (nothing deployed, the editor does not call it until Phase 7).
Doc impact (Phase 2): same file-name collisions as Phase 1 (`checked, still accurate`); no doc other than the one above names this server.
Skipped verification: `index.ts` and `cli/grant-role-bin.ts` are process entry points (start-up wiring, three lines of argv forwarding); `grant-role-bin` is run for real in Phase 5.

## Phase 3 — The working copy: anonymous read, gated write (2026-12-25)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-server build | typecheck | test`; `pnpm exec eslint apps/shattered-maps-server/src`; `pnpm --filter @shatteredarchive/shattered-maps-server test --coverage --collectCoverageFrom=src/**/*.ts` (excluding `index.ts`, `testing/`, `cli/*-bin.ts`, tests)
Results: build OK · typecheck OK · lint OK (0 problems) · tests 243/243 (15 suites) · coverage all files 100% statements / branches / functions / lines
Tests added: `validators.test.ts` (strict readers, the golden stored copy E15, the reason-count message), `change-classifier.test.ts` (modify, add each kind, remove each kind, rename keeping id, reorder, no change; log growth), `map-store.test.ts`, `audit-log.test.ts`, `map-routes.test.ts`, `cli/import-map.test.ts`
Edge cases covered: E1 (every write with no, garbage and expired token: 401, hub down 503 while GET stays 200) · E2 (trusted adds each of six entity kinds: 403 needs-builder, stored file byte-identical; an addition hidden among edits) · E3 (removal refused 422 for trusted, builder and owner, nothing stored) · E4 (stale base: 409 with the current revision) · E5 (missing base: 400) · E6 (declared and streamed oversize 413 with the connection closed) · E7 / GATE-03 (foreign Origin and missing header: 403) · E8 (hub down) · E11 (leftover temp file removed) · E12 (two saves with one base: one wins, one 409) · E13 (empty first read; builder replaces an empty copy, trusted cannot) · E14 (log must only grow) · E15 (golden stored copy) · E24 (ETag and 304) · E26 (no username in stdout, audit file only) · E27 (unwritable folder). Classifiers: GATE-01 (the tier comes from the change, tested per tier), GATE-02 (stale whole-document save), GATE-03.
Classifiers proposed / approved and added / declined: none new in this phase.
API: none against the running stack (not deployed until Phase 5); the HTTP surface is exercised over real sockets in the tests.
Incremental screenshots: none (no UI).
Docs: `docs/shattered-maps/map-editor-server.md` (the working copy, GET and PUT with the order of checks and every status, the three data files, recovery from `.prev`, the audit file as Personal data, `import-map`); `apps/shattered-maps-server/src/.annotated` (validators, change-classifier, map-store, audit-log, body, map-routes, cli/import-map, golden fixture, map-fixture). End-user: no user-visible effect (the editor does not use the server until Phase 7).
Doc impact (Phase 3): `check-doc-impact` again lists the generic-name collisions of Phase 1 (`client.ts`, `config.ts`, `errors.ts`, `registry.ts`, `session.ts`, `validate.ts`, `persist.ts`, root jest config and the Dockerfiles) against docs that describe other products: checked, still accurate (no doc other than `map-editor-server.md` describes this server). INDEX findings for `./`, `game-client/src/features/plugins/`, `game-client/src/pages/`, `mud-builder-client/src/api/`, `mud-builder-server/src/routes/`: unrelated change: the owner's uncommitted work, not this item.
Skipped verification: `index.ts` and `cli/*-bin.ts` are process entry points (run for real in Phase 5).

## Phase 4 — Flags for review (2026-12-25)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-server build | typecheck | test`; `pnpm exec eslint apps/shattered-maps-server/src`; the package test script with `--coverage --collectCoverageFrom=src/**/*.ts` (excluding `index.ts`, `testing/`, `cli/*-bin.ts`, tests)
Results: build OK · typecheck OK · lint OK (0 problems) · tests 280/280 (17 suites) · coverage all files 100% statements / branches / functions / lines
Tests added: `flag-store.test.ts` (13: create and reload, counts, close, prune of closed, temp-file cleanup, re-read on host edit, six damaged-file shapes answer 503 untouched, lock ordering), `flag-routes.test.ts` (23), a `notFound` row in `errors.test.ts`
Edge cases covered: E16 (note of 501 characters, empty and non-text notes, unknown target of each kind and a wrong-kind id, oversize id, the 101st open flag, closed flags freeing the cap, the full queue: 422 each, nothing stored) · E17 (anonymous 401, user 403, trusted sees only its own, builder sees all, trusted resolve 403 even for its own flag, builder and owner resolve) · E7 / GATE-03 (missing header, foreign Origin, oversize declared body) · E26 (accounts only in flags.json and audit.jsonl, none in stdout/stderr, no account id in any answer) · GATE-01 (tier decided by the server for every route; hub down and roles locked answer 503).
Classifiers proposed / approved and added / declined: none new.
API: none against the running stack (Phase 5 deploys it; the flag create/list/resolve check is step 5.8).
Incremental screenshots: none (no UI).
Docs: `docs/shattered-maps/map-editor-server.md` (flags section, routes and statuses, Personal data line); `apps/shattered-maps-server/src/.annotated` (flag-store, flag-routes). End-user: no user-visible effect yet (the editor's flag screen is Phase 8).
Doc impact (Phase 4): the same generic-name collisions as Phases 1 to 3: checked, still accurate; INDEX findings for other folders: unrelated change: the owner's uncommitted work.
Skipped verification: none.

## Phase 5 — Deploy: image, composes, hub registration, edge, hosts (2026-12-25)
Commands: `node --test scripts/check-map-editor-deploy.test.mjs`; `pnpm test:guards`; `node scripts/check-workspace-manifests.mjs`; `docker compose -f deploy/docker-compose.yml config -q` and the experimental file; `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml run --rm --no-deps --entrypoint /docker-entrypoint.sh nginx nginx -t` (renders the templates and tests them in a throwaway container before the edge was touched); `up -d --build --no-deps shattered-maps-server`; `up -d --no-deps nginx` (owner-authorised dev rebuild); `pnpm exec eslint scripts/check-map-editor-deploy.test.mjs`
Results: both composes valid · nginx -t OK on both trees · image built, container healthy · deploy guard 15/15 · test:guards 358/358 · lint OK · server tests unchanged (280/280, 100%)
Tests added: `scripts/check-map-editor-deploy.test.mjs` (15): registry entry and byte-equal redirect URI in both composes (E28); service, volume, key mount, PUBLIC_URL, port; edge alias; client service; no `edge-maps.conf` mount in production (E28); HTTP and HTTPS `map-editor` blocks equal apart from port, certificates and scheme, brotli guard first (E29); body caps (48 MiB above the server's 32 MiB default, 64k elsewhere) (E6); zones declared once above the TLS include; hosts scripts; image digest pins, build order merc-area then core then server, non-root, data dir (E30); manifest lists (E29).
Edge cases covered: E6, E28, E29, E30 by the guard; E24 · E1 · E6 · E7 by the API checks below.
Classifiers proposed / approved and added / declined: none new.
API (dev stack, scrubbed; `127.0.0.1:22000` direct, then through the edge on `https://map-editor.shatteredarchive.dev` and `http://` with `--resolve` to loopback, so the owner's hosts entry is not needed for the check):
- GET /health -> 200 `{status: ok, roles: ok}`
- GET /api/whoami (no cookie) -> 200 `{signedIn: false, can: all false, signInAvailable: true}`
- GET /api/map -> 200, ETag "0", Cache-Control no-cache; again with If-None-Match "0" -> 304 (E24)
- PUT /api/map no cookie -> 401 unauthorized (E1); without the editor header -> 403 cross-site; foreign Origin -> 403 cross-site (E7)
- PUT /api/map body of 34 MB -> 413 too-large JSON from the app (E6); POST /api/flags 70 KB -> 413 at the edge (64k cap)
- GET /api/flags (no cookie) -> 401; GET /api/sso/start -> 302
- GET / on the editor host -> 200 text/html with the strict CSP; GET https://maps.shatteredarchive.dev/ -> 200 (unchanged); POST / on the editor host -> 403
Incremental screenshots: none (the page itself does not change until Phase 7).
Docs: `docs/shattered-maps/map-editor-server.md` (Deploying: files, nginx, volume, key, owner steps); `docs/deploy.md`, `docs/agent/services-map.md`, `docs/agent/auth-service.md`; `docs/ports.md`; `.ai-context` of `deploy/nginx/` and `deploy/nginx/includes/`. End-user: no user-visible effect yet.
Doc impact (Phase 5): generic-name collisions (`client.ts`, `config.ts`, Dockerfile names, `schema.ts`, `audited.ts` ...) against docs of other products, incl. `deploy/docker notes.md`, `docs/deploy/docker-setup.md`, `docs/deploy/repo-setup.md`, `deploy/well-known/shattered-archive-hub.md`, the other `docs/shattered-maps/*.md`: checked, still accurate (none lists per-service Dockerfiles or hosts). INDEX `deploy/nginx/` and `deploy/nginx/includes/`: updated. INDEX `deploy/scripts/`: checked, nothing the code cannot tell (one host line in each hosts script). Other INDEX findings: unrelated change: the owner's uncommitted work.
Skipped verification: step 5.8 (deferred, not skipped): minting the service key on the dev hub and the two role rows are host steps that need the owner's go; until then the signed-in checks (trusted modify 200, trusted add-room 403, builder add-room 200, stale base 409, flags create/list/resolve: E2, E4, E17) are proven only by the server tests over real sockets, and the editor's sign-in is proven in Phase 7/10 with the test accounts. The server starts and serves reads without the key, as designed.

## Phase 6 — Retire the classic editor (2026-12-25)
Commands: `node C:/.../scratchpad/import-graph.mjs` (reachability from `main.tsx`, `App.tsx`, `neutral/**` and `testing/**` with the `ClassicApp` edge cut); `pnpm --filter @shatteredarchive/shattered-maps-client typecheck | lint | build | test`; the package test script with `--coverage --collectCoverageFrom=` for `App.tsx`, `legacyNotice.ts`, `LegacyNotice.tsx`, `FileBar.tsx`; `node maps-legacy-notice-check.mjs` (Playwright, throwaway profile, dev stack)
Results: typecheck OK · lint OK (`--max-warnings=0`, none reported) · build OK: ONE JS chunk and ONE CSS file in `dist/assets` (no classic chunk) · tests 372/372 in 23 suites (baseline was 417 in 27: 7 classic suites with their 70 tests removed together with the code they tested, 3 suites and 25 tests added) · coverage: `App.tsx` 100%, `legacyNotice.ts` 100%, `LegacyNotice.tsx` 100%, `FileBar.tsx` 97.9% statements / 95.5% branches (line 35, untouched by this phase)
6.1 import graph, reached from outside `neutral/`: `App.tsx`, `main.tsx`, `types.ts`, `vite-env.d.ts`, `testing/fixtures.ts`, `testing/neutralFixtures.ts`, `testing/pointerEvent.ts`, `styles/{ArrangeBar,ExportPanel,FileBar,NeutralApp,ReviewPanel,RoomPanel,SliceView,ZoomControl}.module.scss`, `styles/neutral-base.scss`; plus the SCSS partial `styles/_neutral-controls.scss` (`@use`d, invisible to the script). Unreached and deleted: `ClassicApp.tsx`, `App.css`, `index.css`, `assets/react.svg`, `components/` (10 files), `pages/` (5), `render/` (14), `state/` (4), `styles/{_variables,layout,renderer}.scss`.
Tests added: `neutral/legacyNotice.test.ts` (12: none, damaged text returned exactly, blank, storage blocked, default storage, offer/dismiss, flag only and key kept, full storage, file name), `neutral/components/LegacyNotice.test.tsx` (6), `App.test.tsx` (7: six addresses incl. `#/legacy` show the Mapper, no "Loading the classic editor", no classic link; the notice appears at `#/legacy`); `NeutralApp.test.tsx` now asserts there is no "Classic editor" link.
Edge cases covered: E23 / RETIRE-01 (a document is offered, the download is the stored text byte for byte, even invalid JSON; the key is still there after the download and after the dismissal and a reload; in the browser as well as in jsdom) · E34 (the existing standalone cases: the whole existing neutral suite passes unchanged) · E21-adjacent: `maps.` is unchanged, only the retired routes differ.
Classifiers proposed / approved and added / declined: none new.
API: none (no endpoint changes).
Incremental screenshots: `phase-06_legacy-notice.png` (looked at: dark notice under the header, the sentence beside **Download my old classic document** and **×**, the Mapper's empty state below; no classic link in the header).
Docs: `docs/shattered-maps/app.md`, `schema.md`, `user-guide.md`; `apps/shattered-maps-client/src/.ai-context`; `neutral/.annotated`. End-user: the notice is described in `user-guide.md`.
Doc impact (Phase 6): the listed `docs/shattered-maps/*.md` files matched on `layout.scss`, `renderer.scss`, `terrainPalette.ts`, `coords.ts` and the generic names: checked, still accurate: none of them names a deleted Mapper file (`terrainPalette.ts` and `render.ts` named there are the CORE's); `placement-tool*.md` and `continent-layout.md` describe the script-made placement pages, not the classic editor, so nothing is retired there. Other INDEX findings: unrelated change: the owner's uncommitted work.
Skipped verification: none.

## Phase 7 — The editor learns the service (2026-12-25)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-client typecheck | lint | build | test`; the package test script with `--coverage --collectCoverageFrom=` for `neutral/service/*`, `AccountBar.tsx`, `DraftBanner.tsx`, `state.tsx`, `store.ts`; `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build --no-deps shattered-maps-client`; `node map-editor-phase7-check.mjs` (Playwright, throwaway profile, `https://map-editor.shatteredarchive.dev` and `https://maps.shatteredarchive.dev`)
Results: typecheck OK · lint OK (`--max-warnings=0`) · build OK (one JS and one CSS chunk) · tests 484/484 in 28 suites (372 before: +112) · coverage 100% statements, branches, functions and lines for every new file (`ServiceGate`, `serviceClient`, `serviceState`, `draft`, `permissions`, `AccountBar`, `DraftBanner`) and for `state.tsx` and `store.ts`
Tests added/updated: `service/serviceClient.test.ts` (28: JSON probe, SPA HTML, 404, 500, lookalike JSON, malformed JSON, no content type, network error, no fetch, timeout with a fetch that ignores the abort; the server's golden copy read; every status mapped; 200 that is not a save; save timeout far longer than a probe; sign-out), `draft.test.ts` (round trip, 7 damaged forms ignored, full or blocked storage, default storage, fresh/stale offer, download), `permissions.test.ts` (reason wording with no tier names, every action's need, the guard), `serviceState.test.tsx` (the provider's guard turns a refused action into a notice and leaves the map the same object; the injected storage; a viewer cannot save; busy states; stale restore refused; sign-out keeps a draft first; the gate closing before the server answers; the page's own fetch; no fetch), `ServiceGate.test.tsx` (34: standalone paths, loading and retry, each kind of visitor, arrange then save sends the base revision, nothing stored, draft after the pause and on pagehide, storage full, 409, 401, network and 403 refusals, no double save, reload with and without unsaved work, stale draft download or discard, restore, sign-out, no way to replace the shared map from a file), `store.test.ts` (+3: `service-sync`, focus kept or reset, `service-revision`), `NeutralApp.test.tsx` unchanged and green. Assertions are on roles, names and disabled state, never on colours or positions (E33).
Edge cases covered: E1/E18 (an anonymous or role-less account has every write control disabled with the reason, and the provider refuses the action even if it is dispatched) · E4 (a 409 keeps the work on screen and in a draft; a stale draft is download or discard only) · E15 (the client reads the server's golden working copy; a damaged draft or map is ignored or refused) · E21 and E31 (no server behind the origin, in any of its seven forms: the browser-only Mapper, no account bar, no sign-in, proven in jsdom and in the browser on `maps.`) · E22 (unsaved work survives a reload and a sign-in that ran out) · E5 (Save is closed until a load succeeded and a change exists, with the reason) · E33 (attribute-based assertions) · GATE-01 courtesy (no tier name or permission table in the editor: the wording test).
Classifiers proposed / approved and added / declined: none new.
API: no endpoint changed. The browser check calls the real `GET /api/whoami` through the edge (anonymous: `signedIn: false`, every `can` false) and is handed the golden copy for `GET /api/map` only (the dev server's shared map is empty until the owner loads one; nothing was written to it).
Incremental screenshots: `phase-07_anonymous.png` (looked at: the editor host, "Shared map r3", "View only" and the Sign in link top right, Arrange and Save to server disabled, "Sign in to arrange the map." beside Arrange and "Sign in to edit rooms and links." above the side panels, the Audited-file note field switched off, no Open audited or Empty audited buttons), `phase-07_maps-standalone.png` (looked at: the plain Mapper, the empty state, Open audited and Empty audited present, no account bar and no sign-in). The first anonymous shot showed "kept in this browser" on the Audited file panel in service mode and an editable note field for a viewer: both fixed (sentence by mode, the panel switched off) and the shot retaken.
Docs: `docs/shattered-maps/user-guide.md` (the shared map editor section), `app.md` (the service layer, known limits), `map-editor-server.md` (the editor page's calls); `neutral/.annotated` (7 entries). End-user: the user guide section.
Doc impact (Phase 7): `docs/shattered-maps/*.md` hits other than the three updated (`builder-export.md`, `continent-layout.md`, `import-azah.md`, `legend.md`, `map-backup.md`, `placement-tool*.md`, `room-popup.md`, `terrain.md`, `worlds.md`) and the ~150 other docs matched on generic names (`client.ts`, `config.ts`, `permissions.ts`, `registry.ts`, `session.ts`, `layout.scss`, Dockerfile names): checked, still accurate: none describes the Mapper's startup, save or sign-in, and none names a file this phase changed in the Mapper (`ExportPanel.tsx` and `SliceView.tsx` were not touched in this phase). INDEX findings for `./`, `apps/game-client/src/*`, `apps/mud-builder-*`: unrelated change: the owner's uncommitted work; `neutral/.annotated`: updated.
Skipped verification: the signed-in browser shots (`phase-07_trusted-arranged-saved.png`, `phase-07_stale-save.png`) wait on step 5.8 (the service key and role rows are the owner's host step); the same flows are proven by 34 gate tests against a scripted server and by the server's own tests over real sockets. Deferred, not skipped.

## Phase 8 — Flag for review, the builder queue, and creating entries (2026-12-25)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-client typecheck | lint | build | test`; the package test script with `--coverage --collectCoverageFrom=` for `neutral/create.ts`, `store.ts`, `state.tsx`, `neutral/service/*`, `AccountBar`, `DraftBanner`, `CreatePanel`, `FlagPanel`, `FlagQueue`; `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build --no-deps shattered-maps-client`; `node map-editor-phase8-check.mjs` (Playwright, throwaway profile, `https://map-editor.shatteredarchive.dev`)
Results: typecheck OK · lint OK (`--max-warnings=0`) · build OK · tests 603/603 in 33 suites (484 before: +119) · coverage 100% statements, branches, functions and lines for every file named above
Tests added/updated: `create.test.ts` (43: ids; each kind valid under the strict reader and leaving the input alone; every refusal in words; names unique among siblings only; room number unique among live rooms only; ids never collide with a room, link or typed link; the whole new place built step by step stays valid), `service/flagTargets.test.ts` (3), `service/serviceClient.test.ts` (+9: list, damaged flags refused, refusals, raise, resolve with the id escaped, non-JSON refusals), `service/serviceState.test.tsx` (+3: no flag reads for a viewer, the right list asked for by tier, a late read dropped), `components/FlagPanel.test.tsx` (13: hidden below trusted, target and its words, the 500 cap, a blank note, send, refusal kept, 401), `components/FlagQueue.test.tsx` (14: who sees what, states, go to it, resolve with a note, dismiss, refusal, 401, a target that is gone), `components/CreatePanel.test.tsx` (29: hidden below builder and in the candidates view; each kind; defaults from where you look; the 200-character caps; refusals; no repeat of a used direction; the 400-room cap; an empty shared map; a parent that is gone after a reload; save sends the created entries with the base revision), `store.test.ts` (+2: `create-entry`), `testing/renderEditor.tsx` and the flag store in `testing/serviceFakes.ts` (support).
Edge cases covered: E2/GATE-01 courtesy (the panels follow `whoami.can`: hidden below the tier, nothing sent from a closed button) · E16 (client caps: note 500, names 200, room number to 2,147,483,647, 400 listed targets; the server's refusals shown in its words) · E17 (a flag whose target has gone is shown as such and cannot be gone to) · E18 (no role: no panels) · E4 (save of created entries carries the base revision) · E32/TH-01..04 (assertions: `color-scheme: dark` on select, list and fields; a focus ring; a scrollable queue) · E33 (attribute-based assertions).
Classifiers proposed / approved and added / declined: none new.
API: no endpoint changed. In the browser the server's answers for `/api/whoami`, `/api/map` and `/api/flags` were scripted (see A7), so no API call is claimed here; the endpoints themselves are proven by the server's tests (Phase 4: 280 tests over real sockets).
Incremental screenshots: `phase-08_flag.png` (looked at: trusted account, The Gate selected, "Flagging: The Gate", the note focused with a dark field and a visible ring, counter 29/500, "Your flags" below), `phase-08_builder-queue.png` (looked at: the Review queue panel, open flags with place, note, who and when, Go to it, a note field, Resolved and Dismiss; dark; the list is scrollable), `phase-08_create-room.png` (looked at: the Create panel for a room, the parent select, title focused with a ring, optional fields, Create). Run order of the check: trusted flags and the note clears; builder queue of 12; builder creates a room, sees "unsaved changes" and saves it as revision 4 (scripted answer).
Docs: `docs/shattered-maps/user-guide.md` (flagging, the review queue, creating), `app.md` (flags and creating), `map-editor-server.md` (the editor's flag calls); `neutral/.annotated` (5 entries). End-user: the user guide.
Doc impact (Phase 8): the same ~150 generic-name matches as Phase 7 and the `docs/shattered-maps/*.md` files that name `ExportPanel.tsx`, `SliceView.tsx`, `client.ts`: checked, still accurate: none describes flags, creating entries or the review panel's gating. INDEX findings for `./`, `apps/game-client/*`, `apps/mud-builder-*`: unrelated change: the owner's uncommitted work.
Skipped verification: 8.5a, the real signed-in shots, waits on step 5.8 (the owner's service key and role rows). Deferred, not skipped.

## Phase 9 — Front proxy (the DSL repo) and the owner's real-host steps (2026-12-25)
Commands: `node --test scripts/check-map-editor-deploy.test.mjs` · `docker compose -f deploy/docker-compose.yml config -q` · `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml config -q` · `node scripts/check-doc-impact.mjs <item folder>` · a script that compares the new block with the auth block directive by directive (scratch, not kept) · `git -C C:/Projects/DSL diff --stat -- nginx`
Results: deploy guard 15/15 (E28 redirect-URI test and the HTTP/HTTPS mirror test still green) · both compose files valid · no build, typecheck or lint in this phase (no source changed in this repository; documentation only here, configuration in the DSL repository).
Tests added/updated: none (documentation and a front-proxy configuration in another repository). Skipped verification: `nginx -t` on the front-proxy file, because nginx is not installed on this machine and the file needs the production certificate paths; instead the block was compared with the neighbouring auth block (braces balanced 129/129; the only directive it has that auth does not is `client_max_body_size`; the same certificate path).
Edge cases covered: E28 (the redirect URI the server sends equals the registered one) by the deploy guard, still green · E6 (a save above nginx's 1m default must reach the server) by the new `client_max_body_size 48m`, read against the docker edge's 48m `/api/map` limit; no live request was made because nothing is deployed on the front proxy. Classifiers proposed / approved: none.
9.3 name check (read, no network): the `-d` names of the `shatteredarchive-dev-apps` section of `ssl-cert.md`, the `.dev` blocks of `shattered_archive.site` that load `live/shatteredarchive-dev-apps`, and the lineage command in `TRAFFIC-FLOW.md` are the same seven names: auth, build, game-client, map-editor, scrum-poker, simulacrum, soulsteel.
DSL repo diff (only these three files; the repository's other uncommitted work was not touched): `nginx/shattered_archive.site` (+63: the block and its comment), `nginx/ssl-cert.md` (+19/-3: member list and count, a dated 2026-12-25 paragraph, the certbot command, the pre-flight loop and the "ONE command" list), `nginx/TRAFFIC-FLOW.md` (+4/-2: member sentence and certbot command). Line endings kept as found (the site file CRLF, the two documents LF).
API: none in this phase. Incremental screenshots: none (no UI).
Docs: `docs/shattered-maps/map-editor-server.md` ("Real host (production): the owner's steps", seven numbered steps and the rollback); `C:\Projects\DSL\nginx\ssl-cert.md` (the owner's explicit request) and `TRAFFIC-FLOW.md`. No end-user effect: the steps are the owner's.
Doc impact (Phase 9): the same generic-name matches as before: checked, still accurate; INDEX findings for `./`, `apps/game-client/*`, `apps/mud-builder-*`: unrelated change: the owner's uncommitted work.
What the owner still does on the real host: the DNS record, the certificate re-issue with the full seven-name list, the key registration, the two services, the first map and the first role rows (listed in the doc above). Nothing on the production host changes until then.

## Documentation impact: every finding of `check-doc-impact` recorded (2026-12-25)
The checker matches by file BASENAME. The changed set of this working tree includes generic names that exist in many packages (`client.ts`, `session.ts`, `config.ts`, `registry.ts`, `create.ts`, `layout.scss`, `schema.ts`, `identity.ts`, `validate.ts`, `errors.ts`, `cookies.ts`, `permissions.ts`, the Dockerfile names) and files changed by the owner's other uncommitted work (game-client plugins and HUD, mud-builder, the map-layout item). Each document below was matched on such a name. To make that a check and not an assumption, every one of them was searched for the terms of this feature (`map-editor`, `shattered-maps-server`, `whoami`, `ServiceBridge`, `ServiceGate`, "Flag for review", "Review queue", `CreatePanel`, "Save to server", `22000`, the cookie name): none contains any of them, so none describes behaviour this item changed.

checked, still accurate (none describes the map editor server, the service layer, flags or creating entries; matched only on a shared file name or on other work in the tree):
- .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md (matched on normalizePluginModule.ts, registry.ts, session.ts, client.ts, persist.ts ...)
- .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md (matched on normalizePluginModule.ts, session.ts, MainContainer.tsx, client.ts, persist.ts ...)
- .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md (matched on questbot.plugin.ts, normalizePluginModule.ts, session.ts, MainContainer.tsx, client.ts ...)
- .ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md (matched on normalizePluginModule.ts, registry.ts, session.ts, client.ts, persist.ts ...)
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-after-fix.md (matched on persist.ts, identity.ts, config.ts)
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-before-fix.md (matched on persist.ts, identity.ts, config.ts)
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-base.md (matched on registry.ts, identity.ts, config.ts)
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-before-fix.md (matched on normalizePluginModule.ts, config.ts)
- .ai-code-review/20261017-1350-pr160-crafting-helper/review.md (matched on normalizePluginModule.ts, session.ts, client.ts, persist.ts, layout.scss ...)
- .ai-rules.md (matched on session.ts, config.ts)
- .claude/skills/copilot-teach/SKILL.md (matched on session.ts, copilot-server.Dockerfile, validate.ts, create.ts)
- .claude/skills/copilot-train/SKILL.md (matched on session.ts, client.ts, copilot-server.Dockerfile, game-server.Dockerfile, create.ts)
- .claude/skills/implement-plan/SKILL.md (matched on session.ts, client.ts, game-client.Dockerfile, schema.ts, arrange.ts ...)
- .claude/skills/pr-package/SKILL.md (matched on client.ts, game-client.Dockerfile, schema.ts, create.ts, config.ts)
- .claude/skills/pr-review/SKILL.md (matched on client.ts, layout.scss, game-client.Dockerfile, schema.ts, create.ts ...)
- .claude/skills/propose-work/SKILL.md (matched on session.ts, create.ts)
- .claude/skills/qplan/SKILL.md (matched on create.ts)
- .claude/skills/qwen/SKILL.md (matched on client.ts, validate.ts, config.ts)
- .claude/skills/report-bug/SKILL.md (matched on session.ts, create.ts)
- .claude/skills/scope-work/SKILL.md (matched on session.ts, schema.ts, config.ts)
- .claude/skills/shattered-plugin/SKILL.md (matched on registry.ts, session.ts, client.ts, game-client.Dockerfile, game-server.Dockerfile ...)
- .claude/skills/tech-debt/SKILL.md (matched on session.ts, create.ts)
- .claude/skills/tech-plan/SKILL.md (matched on session.ts, layout.scss, render.ts, schema.ts, create.ts ...)
- .github/copilot-instructions.md (matched on client.ts, layout.scss, game-client.Dockerfile, game-server.Dockerfile, web-client.Dockerfile ...)
- ai-template/plugin-authoring.md (matched on registry.ts, session.ts, client.ts, game-client.Dockerfile, game-server.Dockerfile ...)
- apps/auth-server/README.md (matched on registry.ts, session.ts, client.ts, persist.ts, auth-client.Dockerfile ...)
- apps/dsl-color-preview/README.md (matched on client.ts, game-client.Dockerfile, render.ts)
- apps/dsl-log-preview/README.md (matched on session.ts, client.ts, dsl-log-viewer.Dockerfile, game-client.Dockerfile, game-server.Dockerfile ...)
- apps/dsl-log-viewer/README.md (matched on vite.config.ts, dsl-log-viewer.Dockerfile, game-server.Dockerfile, config.ts)
- apps/psd-viewer-client/README.md (matched on client.ts)
- apps/psd-viewer-server/README.md (matched on client.ts)
- CLAUDE.md (matched on registry.ts, session.ts, client.ts, game-client.Dockerfile, config.ts)
- CODE_OF_CONDUCT.md (matched on identity.ts)
- CONTRIBUTING.md (matched on permissions.ts, errors.ts)
- docs/agent/dsl-log-viewer-log-formats.md (matched on client.ts, dsl-log-viewer.Dockerfile, game-server.Dockerfile, replay.ts)
- docs/agent/README.md (matched on registry.ts, dsl-log-viewer.Dockerfile, game-server.Dockerfile)
- docs/architecture/Emitted Events.md (matched on client.ts, game-client.Dockerfile, game-server.Dockerfile, identity.ts)
- docs/auth-client.md (matched on session.ts, client.ts, auth-client.Dockerfile, auth-server.Dockerfile, mud-builder-client.Dockerfile ...)
- docs/auth-server.md (matched on session.ts, client.ts, persist.ts, auth-client.Dockerfile, auth-server.Dockerfile ...)
- docs/claude/ai-indexes-and-completion-gate.md (matched on session.ts, client.ts, game-client.Dockerfile, config.ts)
- docs/claude/dependencies-and-pnpm.md (matched on registry.ts, config.ts)
- docs/claude/docker-pinning.md (matched on registry.ts, dsl-log-viewer.Dockerfile, create.ts, config.ts)
- docs/claude/emulator-testing.md (matched on registry.ts, session.ts, client.ts, create.ts, errors.ts)
- docs/claude/qwen-delegation.md (matched on validate.ts, config.ts)
- docs/claude/tool-lookup.md (matched on session.ts, config.ts)
- docs/claude/work-item-workflow.md (matched on client.ts, game-client.Dockerfile, web-server.Dockerfile, create.ts)
- docs/claude/working-posture.md (matched on session.ts, client.ts, jest.config.cjs, persist.ts, config.ts)
- docs/command-shortcuts.md (matched on client.ts, config.ts)
- docs/context.md (matched on registry.ts, client.ts, game-client.Dockerfile, game-server.Dockerfile, web-client.Dockerfile ...)
- docs/copilot/auditing.md (matched on copilot-server.Dockerfile, game-server.Dockerfile, replay.ts, render.ts)
- docs/copilot/characters.md (matched on registry.ts, session.ts, client.ts, persist.ts, layout.scss ...)
- docs/copilot/claude-training.md (matched on continent.ts, session.ts, client.ts, copilot-server.Dockerfile, audited.ts ...)
- docs/copilot/client.md (matched on MainMenuBar.tsx, session.ts, MainContainer.tsx, client.ts, jest.config.cjs ...)
- docs/copilot/connection-labels.md (matched on session.ts, client.ts, copilot-server.Dockerfile, game-client.Dockerfile)
- docs/copilot/exploration.md (matched on replay.ts)
- docs/copilot/fight-safety.md (matched on copilot-server.Dockerfile, game-server.Dockerfile)
- docs/copilot/hints.md (matched on session.ts, client.ts, copilot-server.Dockerfile, create.ts, config.ts)
- docs/copilot/log-pipeline.md (matched on registry.ts, session.ts, client.ts, copilot-server.Dockerfile, game-server.Dockerfile ...)
- docs/copilot/models.md (matched on registry.ts, session.ts, client.ts, copilot-server.Dockerfile, classify.ts ...)
- docs/copilot/needs.md (matched on copilot-server.Dockerfile)
- docs/copilot/persona-feedback.md (matched on session.ts, copilot-server.Dockerfile, identity.ts, validate.ts)
- docs/copilot/README.md (matched on registry.ts, session.ts, client.ts, layout.scss, renderer.scss ...)
- docs/copilot/server-api.md (matched on registry.ts, session.ts, client.ts, persist.ts, copilot-server.Dockerfile ...)
- docs/copilot/teacher-loop.md (matched on registry.ts, session.ts, client.ts, copilot-server.Dockerfile, validate.ts ...)
- docs/copilot/training-scenarios.md (matched on continent.ts, session.ts, client.ts, copilot-server.Dockerfile, game-server.Dockerfile ...)
- docs/copilot/trust-and-approval.md (matched on client.ts, copilot-server.Dockerfile, game-client.Dockerfile, classify.ts, schema.ts ...)
- docs/copilot/world-memory.md (matched on continent.ts, session.ts, client.ts, copilot-server.Dockerfile, game-server.Dockerfile ...)
- docs/definitions.md (matched on client.ts, game-client.Dockerfile, game-server.Dockerfile, web-client.Dockerfile, web-server.Dockerfile)
- docs/docker.md (matched on client.ts, game-client.Dockerfile, game-server.Dockerfile, web-client.Dockerfile, web-server.Dockerfile)
- docs/dsl-log-viewer/app.md (matched on client.ts, vite.config.ts, dsl-log-viewer.Dockerfile, game-client.Dockerfile, game-server.Dockerfile ...)
- docs/dsl-log-viewer/user-guide.md (matched on session.ts, client.ts, dsl-log-viewer.Dockerfile)
- docs/game-server.md (matched on session.ts, client.ts, game-server.Dockerfile, web-server.Dockerfile, validate.ts ...)
- docs/game/autopilot.md (matched on client.ts, persist.ts, game-client.Dockerfile, game-server.Dockerfile, web-server.Dockerfile ...)
- docs/game/chat-panes.md (matched on runtimeSingleton.ts, client.ts, layout.scss, game-client.Dockerfile, classify.ts ...)
- docs/game/contribute.md (matched on continent.ts, session.ts, MainContainer.tsx, client.ts, game-client.Dockerfile ...)
- docs/game/custom-panels.md (matched on MainContainer.tsx, client.ts, game-client.Dockerfile, game-server.Dockerfile, create.ts)
- docs/game/gmcp-parity.md (matched on session.ts, client.ts, game-client.Dockerfile, game-server.Dockerfile, schema.ts)
- docs/game/hidden-input.md (matched on session.ts, client.ts, layout.scss, game-client.Dockerfile, game-server.Dockerfile ...)
- docs/game/library-sync.md (matched on client.ts, create.ts)
- docs/game/organizations.md (matched on client.ts, create.ts)
- docs/game/plugin-config.md (matched on MainContainer.tsx, client.ts, persist.ts, game-client.Dockerfile, schema.ts ...)
- docs/game/scripting-and-sharing.md (matched on client.ts, persist.ts, schema.ts, create.ts, config.ts ...)
- docs/game/session-logs.md (matched on MainMenuBar.tsx, session.ts, client.ts, game-client.Dockerfile, game-server.Dockerfile ...)
- docs/game/simulacrum-admin.md (matched on MainMenuBar.tsx, session.ts, MainContainer.tsx, client.ts, jest.config.cjs ...)
- docs/game/stored-files.md (matched on session.ts, render.ts)
- docs/game/theme-creator.md (matched on MainContainer.tsx, client.ts, game-client.Dockerfile, validate.ts, create.ts)
- docs/game/themes.md (matched on client.ts, layout.scss, identity.ts, arrange.ts)
- docs/game/user-account.md (matched on MainMenuBar.tsx, session.ts, MainContainer.tsx, client.ts, game-client.Dockerfile ...)
- docs/game/user-equipment.md (matched on client.ts, game-client.Dockerfile, identity.ts, validate.ts)
- docs/game/user-library.md (matched on client.ts, layout.scss, renderer.scss, render.ts, create.ts)
- docs/game/voice-dictation.md (matched on client.ts)
- docs/github/dependabot-alerts-token.md (matched on session.ts, persist.ts, create.ts, permissions.ts)
- docs/github/github-actions.md (matched on validate.ts)
- docs/github/github-signed-commits.md (matched on create.ts, config.ts)
- docs/mud-builder/commands.md (matched on client.ts, mud-builder-client.Dockerfile, mud-builder-server.Dockerfile, create.ts, config.ts ...)
- docs/scripting/javascript.md (matched on persist.ts)
- docs/scripting/plugins.md (matched on session.ts, client.ts, persist.ts, layout.scss, identity.ts ...)
- docs/scripting/script-samples/brewing.md (matched on config.ts)
- docs/scripting/script-samples/cross-language-globals.md (matched on client.ts)
- docs/scripting/script-samples/legacy-tell-sound.md (matched on create.ts)
- docs/scripting/scripting-summary.md (matched on client.ts, persist.ts, create.ts, config.ts, errors.ts)
- docs/scrum-poker-user-guide.md (matched on session.ts, persist.ts, create.ts, config.ts)
- docs/scrum-poker.md (matched on session.ts, client.ts, persist.ts, auth-server.Dockerfile, edge-subdomains.conf ...)
- docs/shattered-maps/builder-export.md (matched on client.ts, ExportPanel.tsx, shattered-maps-client.Dockerfile, audited.ts, schema.ts ...)
- docs/shattered-maps/continent-layout.md (matched on continent.ts, client.ts, layout.scss, renderer.scss, game-client.Dockerfile ...)
- docs/shattered-maps/import-azah.md (matched on continent.ts, coords.ts, copilot-server.Dockerfile, identity.ts, schema.ts ...)
- docs/shattered-maps/legend.md (matched on continent.ts, client.ts, SliceView.tsx, layout.scss, renderer.scss ...)
- docs/shattered-maps/map-backup.md (matched on client.ts, game-client.Dockerfile, schema.ts)
- docs/shattered-maps/placement-tool-how-to.md (matched on continent.ts, layout.scss, audited.ts)
- docs/shattered-maps/placement-tool.md (matched on continent.ts, layout.scss, audited.ts)
- docs/shattered-maps/room-popup.md (matched on continent.ts, client.ts, renderer.scss, render.ts)
- docs/shattered-maps/terrain.md (matched on terrainPalette.ts, renderer.scss, game-server.Dockerfile, audited.ts, render.ts ...)
- docs/shattered-maps/worlds.md (matched on registry.ts, continent.ts, session.ts, useWorldMap.ts, client.ts ...)
- docs/standards/c.md (matched on layout.scss)
- docs/standards/csharp.md (matched on layout.scss, create.ts, config.ts, errors.ts)
- docs/standards/css.md (matched on client.ts, layout.scss)
- docs/standards/data-classification.md (matched on session.ts, classify.ts, cookies.ts)
- docs/standards/edge-cases/api-response-caching.md (matched on client.ts, layout.scss, render.ts)
- docs/standards/edge-cases/automation-run-loops.md (matched on client.ts, game-server.Dockerfile, validate.ts)
- docs/standards/edge-cases/client-session-recording.md (matched on session.ts, client.ts)
- docs/standards/edge-cases/cloud-synced-user-content.md (matched on client.ts, validate.ts)
- docs/standards/edge-cases/connection-lifecycle.md (matched on session.ts, client.ts)
- docs/standards/edge-cases/expo-native-upgrade.md (matched on layout.scss, render.ts, create.ts, permissions.ts, config.ts)
- docs/standards/edge-cases/game-data-privacy.md (matched on dsl-log-viewer.Dockerfile, classify.ts)
- docs/standards/edge-cases/hidden-input-fields.md (matched on client.ts)
- docs/standards/edge-cases/live-stream-views.md (matched on render.ts)
- docs/standards/edge-cases/local-only-features.md (matched on client.ts, game-client.Dockerfile, validate.ts, config.ts)
- docs/standards/edge-cases/log-tailing.md (matched on game-server.Dockerfile, create.ts)
- docs/standards/edge-cases/map-legend.md (matched on SliceView.tsx, renderer.scss, render.ts)
- docs/standards/edge-cases/mobile-screen-insets.md (matched on render.ts)
- docs/standards/edge-cases/moved-projects.md (matched on dsl-log-viewer.Dockerfile, validate.ts, config.ts)
- docs/standards/edge-cases/optional-services.md (matched on client.ts, config.ts)
- docs/standards/edge-cases/overlay-layout.md (matched on client.ts)
- docs/standards/edge-cases/privacy-compliance.md (matched on permissions.ts, config.ts)
- docs/standards/edge-cases/public-page-seo.md (matched on continent.ts, layout.scss, render.ts)
- docs/standards/edge-cases/push-notifications.md (matched on replay.ts)
- docs/standards/edge-cases/react-component-tests.md (matched on identity.ts, render.ts, create.ts, config.ts)
- docs/standards/edge-cases/repo-governance.md (matched on create.ts, config.ts)
- docs/standards/edge-cases/second-window.md (matched on render.ts, create.ts)
- docs/standards/edge-cases/served-fallback-data.md (matched on web-server.Dockerfile)
- docs/standards/edge-cases/shared-event-bus.md (matched on registry.ts)
- docs/standards/edge-cases/shared-workspace-packages.md (matched on session.ts, client.ts)
- docs/standards/edge-cases/test-environments.md (matched on session.ts, client.ts, config.ts)
- docs/standards/edge-cases/theming-dark-mode.md (matched on client.ts, render.ts)
- docs/standards/edge-cases/unread-indicators.md (matched on layout.scss, render.ts)
- docs/standards/edge-cases/web-archive-crawl.md (matched on session.ts, identity.ts, render.ts, cookies.ts)
- docs/standards/edge-cases/web-to-app-port.md (matched on session.ts, client.ts, renderer.scss, web-client.Dockerfile, identity.ts ...)
- docs/standards/edge-cases/work-item-folders.md (matched on session.ts)
- docs/standards/javascript.md (matched on registry.ts, session.ts, client.ts, jest.config.cjs, layout.scss ...)
- docs/standards/kotlin.md (matched on client.ts, layout.scss, config.ts, errors.ts)
- docs/standards/README.md (matched on layout.scss, create.ts, config.ts)
- docs/standards/scss.md (matched on client.ts, layout.scss, game-client.Dockerfile, config.ts)
- docs/standards/swift.md (matched on client.ts, layout.scss, config.ts, errors.ts)
- docs/styles/style-snippets/right-pane_gourd-left.md (matched on create.ts)
- docs/superpowers/plans/2026-09-14-custom-hud-layout.md (matched on GraphicsSettingsModal.tsx, registry.ts, session.ts, MainContainer.tsx, client.ts ...)
- docs/superpowers/plans/2026-09-17-crafting-orders.md (matched on registry.ts, session.ts, client.ts, jest.config.cjs, persist.ts ...)
- docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md (matched on normalizePluginModule.ts, session.ts, client.ts, persist.ts, game-client.Dockerfile ...)
- docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md (matched on GraphicsSettingsModal.tsx, registry.ts, session.ts, MainContainer.tsx, client.ts ...)
- docs/superpowers/specs/2026-09-17-crafting-orders-design.md (matched on session.ts, client.ts, persist.ts, game-client.Dockerfile, schema.ts ...)
- docs/themes/creating-a-theme.md (matched on GraphicsSettingsModal.tsx, registry.ts, MainContainer.tsx, client.ts, layout.scss ...)
- docs/themes/gotchas.md (matched on registry.ts, MainContainer.tsx, client.ts, layout.scss, identity.ts ...)
- docs/themes/README.md (matched on registry.ts, MainContainer.tsx, client.ts, layout.scss, game-client.Dockerfile ...)
- docs/themes/tokens-and-palettes.md (matched on registry.ts, MainContainer.tsx, client.ts, game-client.Dockerfile, identity.ts ...)
- docs/toolbox/move-vitals.md (matched on layout.scss)
- docs/web-client.md (matched on client.ts, web-client.Dockerfile, web-server.Dockerfile)
- docs/web-server.md (matched on continent.ts, client.ts, game-client.Dockerfile, web-server.Dockerfile, config.ts)
- PRIVACY.md (matched on session.ts, client.ts, create.ts, config.ts, cookies.ts)
- README.md (matched on client.ts, auth-client.Dockerfile, auth-server.Dockerfile, game-client.Dockerfile, game-server.Dockerfile ...)
- SECURITY.md (matched on validate.ts)

unrelated change: the owner's uncommitted work in the same tree, not this item (no index entry of this item belongs there):
- ./
- apps/game-client/src/features/character/
- apps/game-client/src/features/plugins/
- apps/game-client/src/styles/
- apps/mud-builder-client/src/api/
- apps/mud-builder-server/src/routes/

repo root index: the root `.gitignore` changed in Phase 5 (this item: it ignores the server data folder). The root `.ai-context` / `.annotated` need no entry for a three-line ignore rule (the file says it all). The root also holds the owner's other uncommitted files, which are not this item.

## Phase 10 — Final: full checks, docs, indexes, showcase (2026-12-25)
Commands (each through its package script, one package at a time): `pnpm --filter @shatteredarchive/shattered-maps-server build | typecheck | test --coverage` · `pnpm exec eslint apps/shattered-maps-server/src --max-warnings=0` · `pnpm --filter @shatteredarchive/shattered-maps-client typecheck | lint | build | test --coverage` · `pnpm check:manifests` · `pnpm test:guards` · `docker compose -f <each compose file> config -q` · `node scripts/check-doc-impact.mjs <item folder>` · `node map-editor-showcase.mjs` (Shattered-AI/tools/browser-test)
Results: build OK · typecheck OK · lint OK (0 warnings) · tests: server 280/280 (17 suites), Mapper 605/605 (34 suites), root guards 358/358 (includes the 15 deploy-guard cases), `check-workspace-manifests` OK (34 projects), both compose files valid.
Coverage: server: every file 100% statements/branches/functions/lines except the `index.ts` bootstrap (0%: it only wires the config, the stores and `listen`; the pieces it calls are each tested; the whole-server behaviour was checked live over loopback and the edge in Phase 5). Mapper `src/neutral`: 99.9% lines overall; every file added by this item is at 100%, and the branches below 100% in files this item changed (`ReviewPanel.tsx`, `NeutralApp.tsx` line 104, `FileBar.tsx` line 37, `SliceView.tsx`, `RoomPanel.tsx`, `ExportPanel.tsx`, `adapter.ts`, `review.ts`, `fileio.ts`) were each read: none is in the lines this item added (checked against `git diff` of the three files it touched: `FileBar` and `ReviewPanel` have only the service-mode branches, all covered).
Tests added/updated in this phase: `neutral/components/ReviewPanel.test.tsx` (2 cases: the link editor offers the open subzone's rooms and, at the world picture, only "no target" and the current target as "another page"). `NeutralApp.tsx`: the unreachable `?? editReason` arm removed (A9), the existing gating tests still pass.
Edge cases: the remaining owed rows were proven in earlier phases (E28 again green in this phase's deploy guard run); E32 in the shots below by the assertions of the Phase 8 script.
Showcase screenshots (shipped with the PR) in `screenshots/showcase/`: `showcase_01_anonymous-view.png` (a visitor: View only, Sign in, Save disabled, the reason said once), `showcase_02_trusted-edit-save.png` (a trusted account after changing a room: unsaved changes, Save to server ready), `showcase_03_flag-and-queue.png` (a builder: Flag for review and the Review queue with its entries), `showcase_04_builder-create.png` (a builder filling in the Create panel for a room). All four looked at after a retake (the first take had the header scrolled off and the Create button cut off). They were taken with the server's answers scripted in the page (A9): real editor page, scripted server, test account names only. Manifest: `Shattered-AI/tools/browser-test/output/showcase/map-editor-host-with-server-and-permission-gated-writes/manifest.json`.
Incremental screenshots (progress, git-ignored) in `screenshots/incremental/`: `phase-06_legacy-notice.png`, `phase-07_anonymous.png`, `phase-07_maps-standalone.png`, `phase-08_flag.png`, `phase-08_builder-queue.png`, `phase-08_create-room.png`. (A stale `phase-07_anonymous-FAILED.png` from a first attempt was deleted.) No `phase-*` file is in `showcase/` and no `showcase_*` file is in `incremental/` (counted).
Docs: the After diagrams of W1-W4 (corrected to the built behaviour: the cookie is `Path=/api`, a save publishes nothing, an anonymous write is a 401) are in `docs/shattered-maps/map-editor-server.md` under "Workflows (as built)"; indexes: `deploy/.annotated` (server image entry added, the Mapper image entry corrected: production now builds it too), `scripts/.annotated` (the deploy guard), and the entries of earlier phases.
Doc impact: `check-doc-impact` reports 0 unresolved (see the list recorded above).
Skipped verification: 10.4a, the real signed-in showcase shots, waits on step 5.8. Deferred, not skipped.

### Final state
Packages touched: `apps/shattered-maps-server` (new, 49 files), `apps/shattered-maps-client` (Mapper: 79 files added or changed, 41 classic-editor files removed), `deploy/` (the server Dockerfile, the manifest COPY line in every Dockerfile, both compose files, `edge-subdomains.conf`, `includes/tls-dev.conf`, `add-hosts.ps1`/`.sh`, two indexes), `scripts/check-map-editor-deploy.test.mjs`, root `package.json`, `pnpm-lock.yaml`, `.gitignore`, `docs/ports.md`, `docs/shattered-maps/` (`map-editor-server.md` new, `app.md`, `user-guide.md`, `.ai-context`); the DSL repository: `nginx/shattered_archive.site`, `nginx/ssl-cert.md`, `nginx/TRAFFIC-FLOW.md`; Shattered-AI: `tools/browser-test/map-editor-phase7-check.mjs`, `map-editor-phase8-check.mjs`, `map-editor-showcase.mjs`. The working tree also holds other uncommitted work (the map-layout item, the MUD Builder add-room item, the game-client): those files are not this item's.
Not done, owner's: step 5.8 (mint the service key with `register-service shattered-maps-server`, put the role rows with `grant-role`, signed-in API checks, the first map load with `import-map`), 7.6, 8.5a and 10.4a (the real signed-in shots), and every step of "Real host (production)" in `docs/shattered-maps/map-editor-server.md`.
Disclosures for the sign-off message: no `nginx -t` was run on the front-proxy file (no nginx here); the signed-in paths of the server were proven by tests over real sockets and by the editor's scripted-answer browser checks, not against the live hub; nothing was written to the dev stack's shared-map volume; the DSL repository was edited in three nginx files only.
