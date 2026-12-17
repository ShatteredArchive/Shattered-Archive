# Tech plan: Move the DSL log viewer into the main ShatteredArchive repository

Item: item.md · Scope: scope.md · Planned against: feature/Autopilot-and-more @ 31d5545d · Date: 2026-12-16
Standards: docs/standards/typescript.md, docs/standards/javascript.md (both sufficient for what moves: the code is relocated, not rewritten; see "Standards applied") · Data classification: personal (the source of the move holds real game logs; the result must hold none)
Edge-case catalog: docs/standards/edge-cases/ local-only-features.md, game-data-privacy.md, moved-projects.md, repo-governance.md, test-environments.md, dependency-remediation.md · Classifiers added (user-approved, 2026-12-16): PRIVNAME-02, MOVE-01, MOVE-02 (already written to the catalog)

## Goal

The viewer (`C:\Projects\DslLogViewer`) exists in this repository as the workspace project `apps/dsl-log-viewer`, imported as one commit of tracked source with no history and no real player names or real log text anywhere in it. It builds, type-checks and passes its tests through its package scripts, and a Docker image built from this repository with the viewer's current container name, port and network is proven to serve the same app. The owner's switch of the live container to that image is a written, reversible runbook, not something this plan performs.

## Out of scope

- Any change to what the viewer shows or parses; the parsing code, UI and exports are moved as they are (comments and names scrubbed only).
- The production switch, the old container's removal and the old GitHub repository: the owner does these (decision 4 in scope.md; memory: production deploys are the owner's).
- Upgrading the viewer's dependency majors (vite 6, react 19.0, TypeScript 5.7) unless the shared lockfile or the build forces it (E9 names the one decision this could trigger).
- Merging with `apps/dsl-log-preview` or `apps/dsl-color-preview`; sign-in for the viewer (separate proposed item); the C# rebuild.
- The dead-looking published host port 5900 on the edge container and the browser-side rewrite to `shatteredarchive-csharp:5000` in `LogPlayback.tsx:458` are existing behaviour. They are recorded in the developer doc and left alone.

## Workflows (before and after)

### W1 — Building and running the live viewer        changed by: Phases 1, 4, 6

Before (entry: `DslLogViewer/docker-compose.production.yml`, `DslLogViewer/Dockerfile:1-20`, edge `deploy/nginx/edge-subdomains.conf:414-420`)

```mermaid
flowchart TD
  A["Owner edits code in C:\Projects\DslLogViewer (own repo, own GitHub remote)"] --> B["Owner copies compose, Dockerfile and nginx.conf to the host and runs docker compose up --build"]
  B --> C["Image built from dsl-log-viewer/ with its own pnpm lockfile, nginx serves on 5900"]
  C --> D["Container dsl-log-viewer on network sa-shared"]
  D --> E["Edge nginx proxies dsl-log-viewer.shatteredarchive.com to dsl-log-viewer:5900"]
```

After (every new or changed step marked)

```mermaid
flowchart TD
  A["Code lives in apps/dsl-log-viewer in the main repo (NEW)"] --> B["Image built from the repo root with the shared lockfile via deploy/dsl-log-viewer.Dockerfile (NEW)"]
  B --> C["Compose service dsl-log-viewer in the main compose files, behind a profile until the switch (NEW)"]
  C --> D["Owner stops the old standalone project and starts the profile service (NEW, owner step)"]
  D --> E["Container dsl-log-viewer on sa-shared, port 5900, unchanged name"]
  E --> F["Edge route unchanged: proxies to dsl-log-viewer:5900"]
```

### W2 — Changing a defence wording that the viewer and the plugins share        changed by: Phases 3, 5

Before (entry: `combat-compression.plugin.ts:129` comment "change them together"; mobile `combat-compression.plugin.ts:139`)

```mermaid
flowchart TD
  A["Change wording in the web plugin"] --> B["Remember to change the mobile plugin in the sibling repo"]
  B --> C["Remember to change damageParser.ts in the separate DslLogViewer repo and commit it there"]
```

After

```mermaid
flowchart TD
  A["Change wording in the web plugin"] --> B["Change apps/dsl-log-viewer/src/damageParser.ts in the same change set (CHANGED: same repo)"]
  A --> C["Mobile plugin still changes in the sibling repo (unchanged)"]
  B --> D["Notes in both plugins and the viewer docs point at apps/dsl-log-viewer (CHANGED)"]
```

## Standards applied

- **TypeScript / TSX** (`docs/standards/typescript.md`): formatting and lint are enforced by the root `eslint.config.mjs` (`pnpm lint`, 300-warning budget, baseline 296) and prettier. The viewer's own `eslint.config.js` is not carried over; the root config lints it (like `apps/shattered-maps-client`, `package.json` `lint: eslint src --max-warnings=5`). Tests: the file already says tests are co-located; the viewer's existing layout (`test/*.test.mjs` run by `node --test`) is kept because that is how the code is proven today and the plan relocates it, it does not redesign it. The tests keep asserting concrete behaviour from independent counts. A "types" decision needs no entry: no new type code is written.
- **JavaScript / MJS** (`docs/standards/javascript.md`): the `.mjs` tests and scripts follow the existing node:test pattern (`Shattered-AI/tools/archive-mcp`, `DSL Tools/forum-archive` entries there: ES modules, `node --test`, `node:assert/strict`, run through the package script). Analysis scripts that read a private corpus take the path as an argument (E10), as `forum-archive` does for its inputs. The file does not hold a decision for a TSX-app's `.mjs` tests in this repo: they follow the `node:test` + `node:assert/strict` pattern above, which matches what the app already does. If the owner wants this written into `javascript.md` it is added in Phase 6 as an approved line; nothing is invented here.
- Dockerfile, nginx, compose, YAML, JSON and Markdown follow `CLAUDE.md` (pnpm via Corepack with `--frozen-lockfile`, digest-pinned images, `COREPACK_ENABLE_STRICT=1`, `apk --no-cache upgrade` first, Node floor 24.22.1 / 26.12.1) and the sibling pattern `deploy/shattered-maps-client.Dockerfile`.

## Edit map

All paths are in `C:/Projects/ShatteredArchive` unless a sibling repo is named. Line numbers and anchors are as of 31d5545d; sources outside the main repo were read this session.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/dsl-log-viewer/` (new folder) | n/a | n/a | Import the tracked source plus the working-tree edits of the old repo (6 files in `src/`, `index.html`, `public/vite.svg`, 3 tsconfig files, `vite.config.ts`, 3 scripts, 3 name-free tests) with the scrub map applied; not imported: `package-lock.json`, `pnpm-lock.yaml`, its own `pnpm-workspace.yaml`, `eslint.config.js`, `.gitignore`, `dist`, `node_modules`, history | 1 |
| `apps/dsl-log-viewer/package.json` | n/a | from `DslLogViewer/dsl-log-viewer/package.json:2` (`"name": "dsl-log-viewer"`) | Name `@shatteredarchive/dsl-log-viewer`; scripts `dev`, `build` (`tsc -b && vite build`), `typecheck` (`tsc -b`), `lint` (`eslint src --max-warnings=<measured>`), `test` (`node --test test/`), `test:coverage`, `clean-jsonl`; drop the five eslint devDependencies and the `packageManager` line (the root owns both) | 1 |
| `apps/dsl-log-viewer/scripts/corpus-hp-rounds.mjs` | 10 | `const ROOT = 'C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/game-server';` | The corpus folder becomes a required argument, no machine path in the repo (E10) | 1 |
| `pnpm-lock.yaml` | importers list (new entry after `apps/dsl-log-preview`, line 325 today) | `apps/dsl-log-preview:` | Refreshed by `pnpm install --lockfile-only`; gains the `apps/dsl-log-viewer` importer | 1 |
| `deploy/auth-client.Dockerfile` and 14 more Dockerfiles | auth-client 17; auth-server 18, 75; copilot-server 23, 75; game-client 21; game-server 21, 76; mud-builder-client 22; mud-builder-server 22, 79; scrum-poker-client 22; scrum-poker-server 22, 78; shattered-maps-client 22; simulacrum-server 22, 77; soulsteel-client 22; soulsteel-server 22, 77; web-client 21; web-server 21, 73 | `COPY apps/dsl-log-preview/package.json ./apps/dsl-log-preview/package.json` | Add `COPY apps/dsl-log-viewer/package.json ./apps/dsl-log-viewer/package.json` after each (23 lines in 15 files; `deploy/nginx.Dockerfile` has no manifest list) | 1 |
| `eslint.config.mjs` | 11 (`clientGlobs`) and 13-35 (`serverGlobs`) | `const clientGlobs = [` | Only if Phase 1's lint run reports errors on the viewer's `.mjs` tests: add `apps/dsl-log-viewer/test/**/*.mjs` to `serverGlobs` (Node globals). Otherwise unchanged | 1 |
| `apps/dsl-log-viewer/test/fixtures/*.txt` (5 files, new, invented) | n/a | replaces the 5 real-log fixtures of the old repo | Placeholder duel and arena logs with codenames, authored from the line shapes, not copied | 2 |
| `apps/dsl-log-viewer/test/{duel-a,duel-b,duel-c,pov-vs-arena-view}.test.mjs` | n/a | from the old three duel tests and the arena-view test (their names are player characters) | Four fixture-based tests rewritten onto the placeholder fixtures; names and per-file numbers in titles and comments recomputed | 2 |
| `apps/dsl-log-viewer/README.md` | n/a | merges `DslLogViewer/README.md` and `DslLogViewer/dsl-log-viewer/README.md` | One README at the app root, names scrubbed, run steps changed to the workspace commands (`pnpm --filter @shatteredarchive/dsl-log-viewer dev`), links the docs below | 3 |
| `docs/dsl-log-viewer/app.md` (new), `docs/dsl-log-viewer/user-guide.md` (new), `docs/dsl-log-viewer/.ai-context` (new) | n/a | n/a | Developer doc (wiring, files, formats, exports, defence tracking, the plugin "change together" rule, the URL-load behaviour, the dev port, deploy) with W1 and W2 After diagrams, end-user guide for players (decision recorded 2026-12-16), folder index | 3 |
| `docs/agent/dsl-log-viewer-log-formats.md` (new, from `DslLogViewer/docs/agent/log-formats.md`), `docs/agent/README.md` | table at line 4 onward | `| Page | Kind | Covers |` | Moved agent page keeps `id: log-viewer-formats`, front matter `repo: ShatteredArchive`, `paths:` under `apps/dsl-log-viewer/`, fresh `verified_date` and `verified_commit`; row added to the table | 3 |
| `deploy/dsl-log-viewer.Dockerfile` (new) | n/a | copy of the shape of `deploy/shattered-maps-client.Dockerfile:1-45` | Build stage with the manifest list and `pnpm --filter @shatteredarchive/dsl-log-viewer... build`; runtime stage nginx with the viewer's server block; same digests as the maps Dockerfile (node 26.12.1, nginx 1.31.9); `EXPOSE 5900` | 4 |
| `deploy/nginx/dsl-log-viewer.conf` (new) | n/a | from `DslLogViewer/nginx.conf` (`listen 5900;` and `try_files $uri $uri/ /index.html;`) | The viewer's static server block, unchanged behaviour | 4 |
| `deploy/docker-compose.yml` | after the `simulacrum-server` service (starts line 637) and before `volumes:` (line 690 area) | `  simulacrum-server:` | New service `dsl-log-viewer`: `build` from `deploy/dsl-log-viewer.Dockerfile`, `image: shatteredarchive-dsl-log-viewer`, `container_name: dsl-log-viewer`, `expose: 5900`, network `sa-shared`, `profiles: ["dsl-log-viewer"]` (E8) | 4 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | after the `shattered-maps-client` service (803-822) | `  shattered-maps-client:` | Same service block as above | 4 |
| `deploy/nginx/edge-subdomains.conf` | 414-420 | `set $dsl_log_viewer dsl-log-viewer:5900;` | Checked, no change (route kept by design); comment line above it updated only if it names the old repo | 4 |
| `docs/ports.md` | 49-50 (no-port list), 54 | `shatteredarchive-nginx (edge, published; proxies to dsl-log-viewer:5900): 5900` | Add `apps/dsl-log-viewer: 5900 (the Vite dev server and the container's internal port)`; keep line 54 | 4 |
| `deploy/docker notes.md` | 30-37 | `# ── DslLogViewer ──` | Replace "Run from C:\Projects\DslLogViewer" with the main-repo commands and the profile switch | 4 |
| `deploy/sitemap.xml` | 33 | `dsl-log-viewer.…com                  tool, not content` | Checked, no change | 4 |
| `deploy/.annotated` | new entries for the Dockerfile and `nginx/` | `/shattered-maps-client.Dockerfile` (line 72) | Entries only for context the code cannot tell (profile-gated until the switch; same name, port and network as the live container) | 4 |
| `docs/agent/services-map.md` | 26 | `One edge nginx publishes 80 and 443, and 5900 (proxies to dsl-log-viewer)` | Checked, still accurate; add that the container is now built from `apps/dsl-log-viewer` | 4 |
| `docs/claude/docker-pinning.md` | 53 | `DslLogViewer/Dockerfile` in the IDE linter note | Checked: dated history note; add the new Dockerfile path beside it | 4 |
| `.claude/hooks/plan-context.js` | 18 | `'C:/Projects/DslLogViewer',` | Remove the old folder from the known-paths list (MOVE-01) | 5 |
| `.claude/hooks/read-pack-guard.js` | 24 | `['c:/projects/dsllogviewer', '/workspace/dsl-log-viewer'],` | Remove the pair; the main repo's own mapping already covers `apps/dsl-log-viewer` | 5 |
| `.claude/skills/qdigest/SKILL.md`, `qplan/SKILL.md`, `qwen/SKILL.md` | 71, 63, 56 | `| C:/Projects/DslLogViewer | /workspace/dsl-log-viewer |` | Remove the row | 5 |
| `apps/dsl-log-preview/README.md` and `.ai-context` | README 6; `.ai-context` line 1 | `[DslLogViewer](../../../DslLogViewer)` | Link becomes the relative path `../dsl-log-viewer` | 5 |
| `apps/game-client/src/features/autoleveling/autoleveling-engine.ts` and its `.annotated` | 210 | `DslLogViewer's proven ROUND_GAP_MS gap-since-last-damage heuristic` | Comment text only: names `apps/dsl-log-viewer` | 5 |
| `apps/game-client/src/features/plugins/core-plugins/combat-compression.plugin.ts` and `.annotated` | 129; Purpose line | `also tallied by DslLogViewer's damageParser` | Comment and index text only: names `apps/dsl-log-viewer/src/damageParser.ts` | 5 |
| `shatteredarchive-mobile/dsl-client/features/autoleveling/autoleveling-engine.ts` and `.../scripts/plugins/combat-compression.plugin.ts` | 226; 139 | `DslLogViewer's proven ROUND_GAP_MS` / `tallied by DslLogViewer's damageParser` | Comment text only | 5 |
| `Shattered-AI/docker-compose.yml`, `docker-compose.cuda.yml` | 195 and 229; 236 and 276 | `- /c/Projects/DslLogViewer:/workspace/dsl-log-viewer:rw` and `WORKSPACE_DIRS=` | Remove the mount and the `/workspace/dsl-log-viewer` entry; the qwen stack restart is the owner's | 5 |
| `Shattered-AI/.vscode/mcp.json` | 8 | `c:\\Projects\\DslLogViewer` in `WORKSPACE_DIRS` | Remove the entry | 5 |
| `Shattered-AI/tools/docs-hub/docs-hub.config.json` | 9 | `{ "name": "DslLogViewer", "root": "C:/Projects/DslLogViewer" }` | Remove, so the moved agent page is not indexed twice under the same id | 5 |
| `Shattered-AI/doc/stack-management.md`, `doc/config.yaml.example.user`, `continue/config.yaml.example`, `.memory/02-landscape.md` | 111; 29, 166, 189, 334; 29, 129, 152, 353; 14 | folder-mapping rows | Remove the rows or reword to `apps/dsl-log-viewer` in the ShatteredArchive mount | 5 |
| `C:/Projects/Shattered-AI/tools/browser-test/dsl-log-viewer-check.mjs` (new, sibling repo) | n/a | pattern: `stored-files-check.mjs` | Playwright check of the built page (paste a placeholder log, see the defence summary, open playback), under the edge's strict CSP headers; saves the shots | 4, 6 |
| Memory note `dsl-log-viewer-defence-tracking.md` | n/a | "separate repo" | Updated by me at the end of the work to say the viewer lives in `apps/dsl-log-viewer` | 6 |

Documentation impact (`node scripts/check-doc-impact.mjs --files <Edit-map files>`, run this session): 28 docs and 6 folder indexes matched by file name. Real owners are the rows above (`docs/ports.md`, `docs/agent/services-map.md`, `docs/claude/docker-pinning.md`, the autopilot and plugin indexes, `deploy/.annotated`). The rest (`docs/deploy.md`, `docs/docker.md`, `docs/context.md`, `docs/definitions.md`, `docs/web-client.md`, `docs/game-client.md`, `docs/game/autopilot.md`, `docs/game/emergency-stop.md`, `README.md`, `.github/copilot-instructions.md`, `docs/standards/*`, `docs/auth-server.md`, `docs/scrum-poker.md`, `docs/copilot/server-api.md`, `docs/game/simulacrum-admin.md`, `docs/shattered-maps/app.md`, `docs/agent/auth-service.md`, `deploy/well-known/shattered-archive-hub.md`, `docs/superpowers/*`) matched a shared file name only; a search of `docs/docker.md`, `docs/deploy.md`, `README.md`, `docs/context.md`, `docs/definitions.md` and `docs/web-client.md` found no list of services or Dockerfiles that would need the viewer added. Each is recorded "checked, still accurate" in `test-results.md` when the check reruns in its phase. Folder indexes to touch: `deploy/`, `deploy/nginx/`, `.claude/hooks/`, the autoleveling and core-plugins folders, the new `apps/dsl-log-viewer/` and `docs/dsl-log-viewer/`, and `docs/agent/`.

## Edge cases

Selection: `local-only-features.md`, `game-data-privacy.md`, `moved-projects.md`, `repo-governance.md`, `test-environments.md`, `dependency-remediation.md`.

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | LOCAL-03 | A new workspace project appears under `apps/*` | `pnpm-lock.yaml` has the importer and all 15 manifest-copying Dockerfiles carry the COPY line | Phase 1: `pnpm check:manifests` fails before the Dockerfile edits (shown) and passes after; `pnpm install --frozen-lockfile` passes |
| E2 | PRIVNAME-01 | Game text is committed as a fixture | Fixtures are invented text with codenames; no bystander, channel or tell lines from a real log | Phase 2: name scan of the fixture folder with the names file reports 0; a read of each fixture by me, line shapes only |
| E3 | PRIVNAME-02 | Code, tests and docs of another repo enter a public repo | Every file type scanned with the real names (untracked names file) plus the registered matrix; names in comments, test titles, file names, README, agent page replaced by codenames; no history imported | Phases 1, 2, 3: `node scripts/check-private-names.mjs --names <names file>` reports 0 files after each phase and again at the end; `git log` of the import shows one commit by the owner (checked at hand-over) |
| E4 | PRIVNAME-02 | The scrub changes strings the tests depend on (name length, sort order, quoted lines) | Tests still prove the same behaviour | Phase 1 and 2: the three name-free tests and the four rewritten tests pass; each asserts on counts computed from the fixture by an independent regex |
| E5 | MOVE-01 | The old folder and name are mounted or listed elsewhere | Every hit found by search is updated or listed as intentional | Phase 5: the same `grep -rIl -E "dsl-log-viewer\|DslLogViewer"` over the 4 repos before and after; the after list is written into `test-results.md` with a reason per remaining hit; `docker compose -f <each Shattered-AI compose> config` is valid |
| E6 | MOVE-02 | The live service is rebuilt from a new source | Container name, port 5900, network `sa-shared` and the edge route stay; proof under a temporary name; old project kept for rollback | Phase 4: image built, run under a temporary name on loopback, the app and the SPA fallback answer; Phase 6: runbook with rollback written against the live compose project (`docker inspect` of the running container's labels, read only); the edge-level request is recorded after the owner's switch (deferred box 6.8) |
| E7 | GOV-03 | A separate repository's code is published into the public one | Import only tracked files plus the named uncommitted work; ignored local files (`dist`, `node_modules`) are not copied; a secret scan of the import is clean | Phase 1: the import file list equals `git ls-files` of the old repo plus the 3 untracked files minus the agreed exclusions (printed); `grep -rIn -E "token\|secret\|key=\|password"` over the import has no value hits |
| E8 | - | Both compose files get a service named `dsl-log-viewer` while a standalone container with the same name runs | A full `up` of either compose never creates a second `dsl-log-viewer` container | Phase 4: `docker compose config` without the profile has no `dsl-log-viewer` service; with `--profile dsl-log-viewer` it has exactly one; no container is created in this plan |
| E9 | DEPS-01, DEPS-02 | The root `esbuild: '0.28.1'` override and `postcss`, `nanoid` overrides apply to the viewer, which is on vite 6 and wants an older esbuild; a new importer may add a flagged copy of a package | The build succeeds with the overrides, or the version decision is taken and recorded; no flagged version is added | Phase 1: `pnpm --filter @shatteredarchive/dsl-log-viewer build` after the install; if it fails because of the override, stop and ask (options: raise the viewer to the workspace vite and React plugin, or scope the override); `node scripts/check-dependency-alerts.mjs` over a fresh `gh api` alert list when `gh` is signed in, otherwise recorded as skipped with the reason |
| E10 | LOCAL-05 | A script holds a path on the developer's machine | Committed files carry no machine path, drive letter or private IP address | Phase 1: search of the imported folder for `[A-Za-z]:[\\/]`, `/Users/` and private IPv4 literals returns none; `corpus-hp-rounds.mjs` throws a usage message when the argument is missing (run once to prove it) |
| E11 | - | A nested `pnpm-workspace.yaml` or its own lockfile comes along | The folder is not treated as a second workspace root | Phase 1: `ls apps/dsl-log-viewer` shows neither file; `pnpm -r list --depth -1` names the project once |
| E12 | TESTENV-02 | A fixture copied from a real capture | Fixtures are synthetic; none holds a machine name, account name or address | Phase 2: the scan of E10 over `test/fixtures/` plus E3's name scan |
| E13 | - | The placeholder fixtures exercise less of the parser than the real ones did | Line and branch coverage of `damageParser.ts` is not lower than the old suite's | Phase 2: coverage of the old suite measured first (read-only run in the old folder), coverage of the new suite measured with `node --test --experimental-test-coverage`, both recorded; any gap closes with an added fixture line or inline case |
| E14 | - | The page is served behind the edge's strict content-security policy | The built page loads and works under `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ...` | Phase 4 and 6: Playwright adds the policy header from `deploy/nginx/includes/security-headers.conf:43` to the page response and asserts there are no console policy errors while pasting a log; the URL-load behaviour under that policy is observed and written into the developer doc as it is |
| E15 | - | The dev server port 5900 is also published by the host edge container | `pnpm dev` still starts, or the doc says why not | Phase 1/4: start `pnpm --filter ... dev` is NOT run (a dev server is the owner's to start); `vite.config.ts` kept; the port line in `docs/ports.md` records the clash and the container-only use |
| E16 | - | The production compose file gains a service | The production stack's other services are unaffected | Phase 4: `docker compose -f deploy/docker-compose.yml config -q` and the same for the experimental file succeed; `pnpm check:local-only` passes |

Classifiers not applicable (one line each):
- LOCAL-01: the viewer reads no build flag and ships no `.env` file; the Dockerfile passes no build argument.
- LOCAL-02, LOCAL-04: the viewer is a production service, not a local-only feature; nothing local-only is added to a shared file. The compose gating in E8 is about a name clash, not about local-only content.
- WSPKG-01: nothing imports the new project and it imports no workspace package.
- LOGPIPE-01, ANSI-01, ANSI-02, FILTER, LIVESTRM, theming and component-test classifiers: the parsing, rendering and styling code is moved without change; the existing tests keep covering it.
- OPTSVC-01/02: no optional third-party service is added; the viewer's one outward call is a user-typed URL (existing).
- GOV-01, GOV-02, GOV-04: no rulesets, checks or promotion branches change.
- DEPS-03, DEPS-04: no library upgrade, no library or feature is removed.
- TESTENV-01, 03, 04: no sign-in, no game address and no device are involved.
- WORKITEM-*: the folder moves happen in `/implement-plan` and `/pr-package`, not in this plan's code.

## Verification toolbox

Install and guards (from the repo root; never a bare jest, never `--coverage` over the whole game-client suite):
- Refresh the lockfile: `pnpm install --lockfile-only`, then `pnpm install --frozen-lockfile`.
- `pnpm check:manifests` · `pnpm check:local-only` · `pnpm test:guards` · `pnpm check:theme-skins` · `pnpm check:theme-parity`
- Names: `node scripts/check-private-names.mjs --names C:/Users/TournyMasterBot/AppData/Local/Temp/claude/s/784641049815/scratchpad/viewer-names.txt` (untracked file; it also reads the matrix when present)

Viewer package (`@shatteredarchive/dsl-log-viewer`):
- Build: `pnpm --filter @shatteredarchive/dsl-log-viewer build`
- Typecheck: `pnpm --filter @shatteredarchive/dsl-log-viewer typecheck`
- Lint: `pnpm --filter @shatteredarchive/dsl-log-viewer lint`, then the root `pnpm lint` (must stay at or under 300 warnings, 0 errors; baseline 296)
- Tests: `pnpm --filter @shatteredarchive/dsl-log-viewer test` (node:test) · coverage: `pnpm --filter @shatteredarchive/dsl-log-viewer test:coverage` (`node --test --experimental-test-coverage test/`)
- Other touched packages: `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns "combat-compression|autoleveling-engine"` (comment-only edits; they must stay green) and `pnpm typecheck`. Mobile (comment-only): `pnpm test --runInBand` in `dsl-client`, run once at the end of Phase 5.
- Image and compose: `docker compose -f deploy/docker-compose.yml config -q` and the same for the experimental file; `docker compose -f deploy/docker-compose.yml --profile dsl-log-viewer build dsl-log-viewer`; a temporary container `docker run -d --name dsl-log-viewer-proof -p 127.0.0.1:<free port>:5900 shatteredarchive-dsl-log-viewer` that I start and remove myself; then `docker rm -f dsl-log-viewer-proof`.
- UI: `node C:/Projects/Shattered-AI/tools/browser-test/dsl-log-viewer-check.mjs` (new), against the temporary container's loopback address.
- Doc impact: `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-16_move-dsl-log-viewer-into-main-repo --files <changed files>` must report 0 unresolved.

## Phases

### [x] Phase 1 — Import the viewer as a workspace project (name-scrubbed, fixture-free), lockfile and image manifests
Goal: `apps/dsl-log-viewer` exists, installs through the shared lockfile, builds, type-checks and passes the three tests that need no fixture, with no real name in any file.
Depends on: nothing
Workflow: W1 (the code now lives in the main repo)

Work
- [x] 1.1 Create the names file in the scratchpad (untracked): the five real names found in the old repo plus a codename map (invented codenames only, such as "Aria"), and the list of files to import. The names file is never printed into a document, test-results, a screenshot or chat.
- [x] 1.2 Check the old repo state read-only: `git status --short` shows the 2 modified and 3 untracked files; print the exclusion list (E7). Import by a scripted copy from the working tree (not from HEAD, so the 2 uncommitted edits come along), applying the scrub map case-insensitively with word boundaries including possessives, to `apps/dsl-log-viewer/`: the files in the Edit map row. The real fixtures and the four fixture-based tests are NOT copied (Phase 2 writes them anew).
- [x] 1.3 amended: see A1. `apps/dsl-log-viewer/package.json` as in the Edit map; `corpus-hp-rounds.mjs:10` takes the corpus folder as its first argument and prints a usage line when it is missing.
- [x] 1.4 `pnpm install --lockfile-only`, then `pnpm install --frozen-lockfile`; confirm the `apps/dsl-log-viewer` importer in `pnpm-lock.yaml` and that `ls apps/dsl-log-viewer` has no nested workspace file or lockfile (E11).
- [x] 1.5 Add the COPY line to the 15 Dockerfiles (23 lines, Edit map); show `pnpm check:manifests` failing first (before this step) and passing after (E1).
- [x] 1.6 amended: see A2. Lint: run `pnpm --filter @shatteredarchive/dsl-log-viewer lint` and the root `pnpm lint`; set the package's `--max-warnings` to the measured count; add the `serverGlobs` entry in `eslint.config.mjs` only if the `.mjs` tests error. If the root total would exceed 300 warnings, stop and ask the owner (raise the budget, or fix the viewer's warnings in this phase).
- [x] 1.7 amended: see A3. Tests: the three imported tests (`damage-ranges`, `defences`, `non-combat-lines`: 25 cases) pass through `pnpm --filter @shatteredarchive/dsl-log-viewer test`; a deliberate wrong expectation shows one fail then is removed (proves the runner executes them). Edge cases E1, E3 (names scan), E4, E7, E9, E10, E11 proven as in their rows.
- [x] 1.8 Docs and indexes: `apps/dsl-log-viewer/.ai-context` (new; why the tests are node:test, why no own eslint config, the "change together" pair with the plugins); `apps/.ai-context` or `.annotated` if the folder has one; no developer or end-user doc yet (Phase 3 delivers both together with the README, because the viewer's behaviour does not change: "no user-visible effect in this phase").

Sign-off
- [x] 1.S (2026-12-16) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint (package and root, root at most 300 warnings) · viewer tests 25/25 · `check:manifests` · `test:guards` · `check:local-only` · names scan 0 · doc-impact reports 0 unresolved · the After diagram of W1 is not yet complete (Phase 4 and 6 finish it), recorded as such

State on exit: the app is in the repo and builds from source; it is not deployed, not documented and has no compose service. The four fixture-based tests do not exist yet.

### [x] Phase 2 — Placeholder fixtures and the four fixture-based tests
Goal: the duel and arena-view tests run against invented logs and cover at least what they covered before.
Depends on: Phase 1
Workflow: none

Work
- [x] 2.1 Baseline: in the old folder run `node --test --experimental-test-coverage test/` (read-only; writes nothing) and record line and branch percent for `src/damageParser.ts` and the count of passing tests (E13).
- [x] 2.2 amended: see A6. Author five placeholder fixtures in `apps/dsl-log-viewer/test/fixtures/` (three plain duels, one arena view and one point-of-view pair) with codenames and invented realm text. Source of the shapes: the parser's own patterns and the wordings of `defences.test.mjs`; I read the old fixtures only to learn which line shapes occur and write new lines, never copy or line-map them (E2). Include the shapes the old tests relied on: each defence kind, a bystander line, healing line, speech lines, UI prompt lines, the arena prefix, the trailing one-letter marker, ANSI-coloured and plain variants, blank lines and CRLF.
- [x] 2.3 amended: see A6. Rewrite the four tests onto them (`duel-a`, `duel-b`, `duel-c`, `pov-vs-arena-view`; 21 cases: 5 + 6 + 6 + 4 as in the old files), keeping each assertion's design (counts from independent regexes) and recomputing every number written in a comment.
- [x] 2.4 Tests: all 46 cases pass; coverage of `damageParser.ts` is at least the baseline (E13); one case per fixture is run against a modified fixture line (a defence line removed) to prove the assertion fails (E4).
- [x] 2.5 Names and machine scan over the whole `apps/dsl-log-viewer/` folder (E2, E3, E10, E12); results recorded as counts, no names.
- [x] 2.6 Docs and indexes: `apps/dsl-log-viewer/.ai-context` gains the fixtures note (invented, how to add one, how the counts are derived); no behaviour or user-visible change.

Sign-off
- [x] 2.S (2026-12-16) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all viewer tests (46) · coverage at least the baseline · `check:manifests` · names scan 0 · doc-impact 0 unresolved

State on exit: the app and its full test set are in the repo with no real log text. Not yet deployable.

### [x] Phase 3 — README, developer doc, end-user guide, agent page
Goal: a developer and a player can each find how the viewer works and is used, from this repository only.
Depends on: Phase 2
Workflow: W1 and W2 (After diagrams copied into the developer doc, with the deploy step marked as the owner's)

Work
- [x] 3.1 `apps/dsl-log-viewer/README.md`: merge of the two old READMEs with names scrubbed and workspace commands (`pnpm --filter @shatteredarchive/dsl-log-viewer dev|build|test|lint|clean-jsonl`); every command named exists in `package.json` (checked by running `--help`-free: `pnpm --filter ... run` lists them).
- [x] 3.2 `docs/dsl-log-viewer/app.md`: what it is, files and flows (`App.tsx`, `LogPasteViewer.tsx`, `LogPlayback.tsx`, `damageParser.ts`), log formats pointer, defence tracking and the plugin pair, the URL-load behaviour including the rewrite at `LogPlayback.tsx:458`, ports and the dev-port note, tests and how fixtures are made, deploy (compose profile, switch, rollback) and the known limits; W1 and W2 After diagrams.
- [x] 3.3 `docs/dsl-log-viewer/user-guide.md`: paste, load a file or a URL, playback controls, the defence summary, exports; in player terms; codenames in every example. `docs/dsl-log-viewer/.ai-context` lists both files.
- [x] 3.4 `docs/agent/dsl-log-viewer-log-formats.md` from the old agent page: names scrubbed, front matter updated (E3); row added to `docs/agent/README.md`. The page's `paths:` all exist (checked by listing them).
- [x] 3.5 Tests: none, documentation only; verified by the name scan (E3) and by checking each backticked path, command and identifier against the code.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-16): build · typecheck · lint · viewer tests · names scan 0 · every path and command named in the new docs exists · doc-impact 0 unresolved

State on exit: the viewer is documented. Not yet deployable.

### [x] Phase 4 — Image, compose service (profile-gated) and deploy notes
Goal: an image built from this repository serves the viewer exactly as the live one does, and nothing in the running stack changes.
Depends on: Phase 3
Workflow: W1

Work
- [x] 4.1 `deploy/dsl-log-viewer.Dockerfile` and `deploy/nginx/dsl-log-viewer.conf` as in the Edit map; the pins and `corepack`, `apk` and `COREPACK_ENABLE_STRICT` lines copied from `deploy/shattered-maps-client.Dockerfile`; the comment above each `FROM` states the version.
- [x] 4.2 The compose service in both compose files with `profiles: ["dsl-log-viewer"]`; `docker compose config -q` for both; `config` without and with the profile shows zero and one `dsl-log-viewer` service (E8, E16).
- [x] 4.3 Build the image (`docker compose ... --profile dsl-log-viewer build dsl-log-viewer`), run it as the temporary container `dsl-log-viewer-proof` on a free loopback port, fetch `/` and an unknown path (SPA fallback) and compare the served asset names with `apps/dsl-log-viewer/dist` (E6); remove the temporary container. No other container is started, stopped or recreated; the running `dsl-log-viewer` and the game-server are not touched.
- [x] 4.4 API check: none (static site). UI check: the new Playwright script against the temporary container: paste a placeholder log, the defence summary appears, the playback tab opens, the console has no policy errors under the edge's CSP header (E14); shot `phase-04_viewer-from-image.png` saved in `screenshots/incremental/`, opened and looked at.
- [x] 4.5 `docs/ports.md`, `deploy/docker notes.md`, `docs/agent/services-map.md`, `docs/claude/docker-pinning.md` per the Edit map; `deploy/sitemap.xml` and `edge-subdomains.conf:414-420` recorded as checked, no change; `deploy/.annotated` and `deploy/nginx/.annotated` or `.ai-context` entries (context the code cannot tell only).
- [x] 4.6 Tests: `pnpm check:local-only`, `pnpm check:manifests`, `pnpm test:guards`; the image proof of 4.3 is the test of this phase; a deploy-only change otherwise has no unit test ("None - Dockerfile and compose text; proven by build and run").

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-16): build of the app and of the image · typecheck · lint · viewer tests · guards · compose config for both files · temporary container removed and `docker ps` shows the same containers as before · doc-impact 0 unresolved · After diagram of W1 matches (switch step still the owner's)

State on exit: the image can be built and run from the repo; the live container and edge are unchanged.

### [x] Phase 5 — Old-location references in all repositories
Goal: nothing in the workspace names the old folder as a live location.
Depends on: Phase 4
Workflow: W2

Work
- [x] 5.1 Record the "before" search (`grep -rIl -E "dsl-log-viewer|DslLogViewer"` over ShatteredArchive, Shattered-AI, shatteredarchive-mobile, DSL; build output and `node_modules` excluded) in `test-results.md`.
- [x] 5.2 This repo: hooks, skills, `apps/dsl-log-preview` README and index, the two comment sites with their indexes (Edit map). Tests: `combat-compression` and `autoleveling-engine` suites and `pnpm typecheck` stay green (comment-only edits; the suites still run).
- [x] 5.3 Mobile repo: the two comment lines; `pnpm test --runInBand` in `dsl-client` filtered to those two files' suites.
- [x] 5.4 Shattered-AI: compose files, `.vscode/mcp.json`, docs-hub config, docs and examples (Edit map); `docker compose -f <file> config -q` for both compose files; `node` JSON parse of the two JSON files. The qwen stack restart that makes the mount change live is the owner's: written in `test-results.md` as an owner step, not run (MOVE-01).
- [x] 5.5 "After" search repeated; every remaining hit has a reason in `test-results.md` (plans and completed plans that mention it are history, kept; the item folder itself; the old repo's own folder).
- [x] 5.6 Indexes: `.annotated` / `.ai-context` of the touched folders (autoleveling, core-plugins, `.claude/hooks`, `apps/dsl-log-preview`) only where the new text carries context.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-17): typecheck · lint · game-client suites touched · mobile suites touched · both Shattered-AI compose files valid · after-search list reasoned · names scan 0 · doc-impact 0 unresolved · After diagram of W2 matches

State on exit: a search for the old name finds only intentional history. The old folder still exists on disk and is untouched.

### [ ] Phase 6 — Final checks, showcase, runbook and the owner's switch
Goal: everything is verified together, the runbook exists, and the owner's steps are explicit.
Depends on: Phase 5
Workflow: W1, W2

Work
- [x] 6.1 Full checks for every touched package, one at a time: viewer build, typecheck, lint, tests with coverage (`test:coverage`); game-client full suite through `pnpm --filter @shatteredarchive/game-client test`; root `pnpm lint` (at most 300 warnings, 0 errors), `pnpm typecheck`, `pnpm test:guards`, `pnpm check:manifests`, `pnpm check:local-only`, `pnpm check:private-names` with the names file, `pnpm check:theme-skins`, `pnpm check:theme-parity`; `pnpm install --frozen-lockfile` once more; dependency-alert check (E9).
- [x] 6.2 Showcase: `saveShowcase(page, "move-dsl-log-viewer-into-main-repo", "NN-<name>", { description })` for the paste view with a placeholder log and its defence summary and for the playback view, from the temporary container (rebuilt and removed again); copied to `screenshots/showcase/showcase_NN_<name>.png`; each opened and looked at; no `phase-*` file in `showcase/`.
- [x] 6.3 Runbook in `docs/dsl-log-viewer/app.md` ("Switching the live container"), written against the running container's real labels (read only: `docker inspect dsl-log-viewer --format` for its compose project, working directory and network): stop and remove the old project, start the profile service, check through the edge (the E6 request with the production host name), roll back by `docker compose up -d` of the old project from its folder, then remove the `profiles` line in both compose files and delete the profile in a follow-up change.
- [x] 6.4 Doc sweep: `node scripts/check-doc-impact.mjs .ai-plans/active/<slug> --files <all changed files>` shows 0 unresolved; the backticked names of every doc I changed are verified against the code; the W1 and W2 diagrams in `docs/dsl-log-viewer/app.md` equal the built behaviour.
- [x] 6.5 Memory: update `dsl-log-viewer-defence-tracking.md` (the viewer is in `apps/dsl-log-viewer`) and add the new MEMORY.md line text if needed.
- [x] 6.6 Tell the owner exactly what is left for them (deferred, below), including the restart of the qwen stack and archiving of the old GitHub repository after their tidy-up.
- [ ] 6.7 deferred: owner step, the switch: stop the old standalone `dsl-log-viewer` project, then `docker compose -f deploy/docker-compose.yml --profile dsl-log-viewer up -d dsl-log-viewer` (production host) and the same on the dev stack if wanted. Waits on the owner; production deploys are theirs.
- [ ] 6.8 deferred: owner step, edge proof: after the switch, a request to `dsl-log-viewer.shatteredarchive.com` returns the app page with the asset names recorded in 4.3 (E6); recorded in `test-results.md` by the owner or by me on their word.
- [ ] 6.9 deferred: owner step, tidy-up: remove the `profiles` line (E8) and the old standalone project folder's compose files from use; archive the old GitHub repository (decision 4).

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-17): every check of 6.1 green · showcase shots looked at · doc-impact 0 · After diagrams in the developer doc match what is built; boxes 6.7 to 6.9 stay unticked with their `deferred:` notes until the owner does them

State on exit: the move is complete in the repository. The live site still runs the old container until the owner does 6.7.

### [x] Phase 7 — Restyle the JSONL Playback toolbar to match the Paste tab (added by A8)
Goal: the JSONL Playback toolbar and controls look like the Paste / Text Log tab's (same size, shape and colour: compact dark buttons, one wrapping row, grouped options) in light and in dark browser mode, with no change to what any control does.
Depends on: Phase 4 (the image and the UI check tooling)
Workflow: none (styling only; the load, playback and export flows are unchanged)

Work
- [x] 7.1 `apps/dsl-log-viewer/src/components/toolbarStyles.ts` (new): the Paste tab's button style (`btnStyle`: background `#2e2e2e`, colour `#ddd`, 1px `#444` border, padding `2px 8px`, font size 12, pointer cursor) and the option-label style, exported once. `LogPasteViewer.tsx` imports `btnStyle` from it instead of declaring its own (`btnStyle` at the end of the file, anchor `const btnStyle: CSSProperties`); its look does not change.
- [x] 7.2 `apps/dsl-log-viewer/src/components/LogPlayback.tsx` (the toolbar block after `return (`, anchor `<input type="file" accept=".log,.txt,.jsonl" onChange={onFile} />`): the bar becomes one flex row that wraps (`display: flex`, `gap: 6`, `alignItems: center`, `flexWrap: wrap`, the existing `padding: 8`, `#222`); every button gets `btnStyle`; the three Skip options sit in one group with a left divider and the Paste tab's label style, so "Skip inline summaries" no longer breaks across lines; the file input gets the Paste tab's colour; the URL box and error keep their look but lose the manual margins. No handler, state or label text changes.
- [x] 7.3 Tests: no unit seam (inline styles in a React component; the viewer's tests are `node:test` on `damageParser.ts`); proven by the UI check of 7.4 (state: "None - styling only; proven by the UI check"). The viewer's 64 tests, build, typecheck and lint stay green.
- [x] 7.4 UI check: `tools/browser-test/dsl-log-viewer-style-check.mjs` (new) against a temporary container of the rebuilt image, in light and in dark colour scheme: the Playback buttons' computed background, border, border radius, padding, font size, colour and rendered height equal the Paste tab's toolbar buttons (the owner: "it's not just the colour, it's the size, shape"); no toolbar label wraps inside itself (each label's height is one line); the controls still work (Start Playback shows Pause, seek and Exit; Exit returns to the whole log); shot `phase-07_playback-toolbar-light.png` and `phase-07_playback-toolbar-dark.png` in `screenshots/incremental/`, opened and looked at.
- [x] 7.5 Showcase: `showcase_02_playback.png` is replaced by the restyled playback screen (`saveShowcase`, then copied); `showcase_01` stays. The temporary container is removed again and `docker ps` shows the same containers as before.
- [x] 7.6 Docs and indexes: `docs/dsl-log-viewer/app.md` (Files table: `toolbarStyles.ts`; Known limits: nothing left to say about the toolbar) and `apps/dsl-log-viewer/.ai-context` (the shared style module, so a new toolbar button uses it); `docs/dsl-log-viewer/user-guide.md` is checked against the new layout (button names and order are unchanged: "no user-visible change in wording"). The doc-impact check reports 0 unresolved.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-17): viewer build · typecheck · lint · tests · root lint (at most 300 warnings, 0 errors) · root typecheck · UI check in both colour schemes passed and the shots looked at · temporary container removed · doc-impact 0 unresolved

State on exit: the playback toolbar matches the Paste tab; behaviour is unchanged; the owner's switch steps (6.7 to 6.9) are still theirs.

## Risks and rollback

- **Real logs entering the public repo.** The imports are scripted with the scrub map and scanned (E3, E7, E10, E12); no old fixture or the old history is ever copied. Rollback: the work is uncommitted files in this working tree, deletable by the owner before they commit; nothing is pushed by me.
- **The `esbuild` override against vite 6** (E9): if the build fails the plan stops and asks. Fallback options: raise the viewer to the workspace vite and `@vitejs/plugin-react-swc` (as `apps/shattered-maps-client` does), or scope the override.
- **Lint budget**: the root budget has 4 spare warnings. A viewer with more than that stops Phase 1 for a decision.
- **Two containers named `dsl-log-viewer`**: prevented by the profile (E8); the owner's switch removes the old one first.
- **Edge**: unchanged by design; if the switch fails the rollback is `docker compose up -d` of the old project from its folder, which stays on disk and is not touched by this plan.
- **Shattered-AI mount removal** takes effect only when the owner restarts the qwen stack; until then the old mount keeps working.
- **Order dependence on the owner's commits**: this plan does not commit. Edits to sibling repos (Shattered-AI, mobile) need their own commits by the owner.

## Plan amendments

**A1 — 2026-12-16 — Phase 1 (steps 1.3, 1.4) — significant, approved by user 2026-12-16.** Original plan: keep the viewer's vite 6, react 19.0 and `@vitejs/plugin-react` (E9 fallback options listed). Found: `pnpm --filter @shatteredarchive/dsl-log-viewer build` fails with "Transforming destructuring to the configured target ... is not supported yet" (51 errors in xterm's code) because the root override `esbuild: '0.28.1'` cannot lower syntax for vite 6's default target. Decision (owner chose "Raise to the workspace vite 8"): the package uses `vite ^8.1.6`, `@vitejs/plugin-react-swc ^4.3.1`, `react`/`react-dom ^19.2.7`, `@types/react ^19.2.17`, `@types/react-dom ^19.2.3` (the versions `apps/shattered-maps-client` uses); `vite.config.ts` imports the swc plugin. Wider impact: the lockfile loses the vite 6 and plugin-react resolutions for the viewer; the browser check in Phase 4 and 6 is the proof that the UI is unchanged; the Dockerfile in Phase 4 uses the shared build as planned.

**A2 — 2026-12-16 — Phase 1 (step 1.6) — significant, approved by user 2026-12-16.** Original plan: measure lint and ask if the root total would pass 300 warnings. Found: the moved code has 7 errors and 9 warnings under the root rules (total would be 305). The owner chose "Fix all 9". Done: errors fixed with no behaviour change (3 empty catch blocks now hold a comment, 2 conditional-expression statements became if/else, 1 needless regex escape removed). Warnings: 7 `any` removed (4 `as any` casts on `new Terminal`, the popup `ResizeObserver` lookup typed as `Window & typeof globalThis`, `parseLog`'s raw record typed by a small interface with casts at the use sites). The 2 `react-hooks/set-state-in-effect` warnings are suppressed with a one-line `eslint-disable-next-line` and a stated reason, NOT restructured: restructuring the "stop at end" effect and the "reset on new log" effect would change playback behaviour that the plan moves unchanged, and no component tests cover it. Result: viewer lint 0 errors, 0 warnings; root stays at 296. If the owner wants the effects restructured it is a separate item.

**A3 — 2026-12-16 — Phase 1 (step 1.7) — minor.** The three name-free test files report 42 results, not 25: node:test counts subtests generated in loops. Phase 2's expected totals (46 cases) are read the same way: the old suite's own count is measured in 2.1 and used as the reference.

**A4 — 2026-12-16 — Phase 1 (step 1.6) — minor (superseded by A5 for the config row).** `eslint.config.mjs` needed no change: the `.mjs` tests lint clean under the root config. The Edit-map row for it is therefore not used.

**A5 — 2026-12-16 — Phase 2 (steps 2.3, 2.5) — minor.** The Edit-map row for `eslint.config.mjs` (conditional) is used after all: the rewritten tests use the global `URL`, which the root config does not know for `.mjs` files outside a server glob, so `'apps/dsl-log-viewer/test/**/*.mjs'` was added to `serverGlobs` (one entry with a comment). Two `no-regex-spaces` errors in the new duel B test were fixed (`{2}`). Root lint stays 296 warnings, 0 errors.

**A6 — 2026-12-16 — Phase 2 (steps 2.2, 2.3) — minor.** (a) The fixtures hold no CRLF variant (the plan listed one): git line-ending conversion could silently change such a file, and the tests already split on `\r?\n`; the CRLF branch stays covered by the unchanged parser tests. (b) The arena pair is named `arena-fight-pov.txt` / `arena-fight-arena-view.txt` (not tied to a character pair). (c) Duel A gained 5 lines and one test (a death line, "hits the ground", a word containing "hit", two condition lines) because the first fixtures left 3 parser branches uncovered (E13): the new suite has 64 tests against the old 63. (d) The READMEs and the agent page still need their names scrubbed: Phase 3 writes them from scratch.

**A7 — 2026-12-17 — Phase 5 (steps 5.2, 5.3, 5.4) — minor, plus one decision by the owner.** The before-search (143 files) found more live-location references than the Edit map listed. Same kind as the planned ones, so amended in without a new phase: ShatteredArchive `shatteredarchive-ai.code-workspace` and `ShatteredArchive.code-workspace` (the old folder as a VS Code workspace folder), `apps/game-client/src/features/autoleveling/.annotated` and `core-plugins/.annotated` (already in 5.6); Shattered-AI `shattered.code-workspace`, `workspace.config.json` (git-ignored, local) and `workspace.config.example.json`, `.continue/prompts/annotate-tree.prompt` (an example mapping), `doc/qwen-cli.md` (a path to the old agent page, now `docs/agent/dsl-log-viewer-log-formats.md`), `doc/qwen-cli.md` and `docs/agent/recipes/derive-file-from-reference.md` (prose name). Outside the Edit map and decided by the owner (2026-12-17, "Update those four"): four comment and doc lines in the DSL repository that name the old path of `damageParser.ts` (`docs/fights/agl-and-bb-books.md`, `Server/Server.Dsl/Fights/FightDefences.cs`, `Fights/.ai-context`, `Fights/.annotated`), updated to `apps/dsl-log-viewer/src/damageParser.ts` in the ShatteredArchive repository; no code changed. Wider impact: none on behaviour; the qwen stack must be restarted by the owner for the changed mounts to take effect (owner step, not run). Original plan text above is unchanged.

**A8 — 2026-12-17 — new Phase 7 — decided by the owner (2026-12-17, "Add it to this move as Phase 7").** The owner looked at `showcase_02_playback.png` and found the JSONL Playback buttons wrong, "not like the original site". Compared against the original image (`dsl-log-viewer-dsl-log-viewer`, the one behind the live site) on loopback in light and dark colour scheme: the computed button styles are identical to the new build (8px radius, 9.6px by 19.2px padding, 16px font, the template defaults of `src/index.css`), `index.css`, `index.html` and `App.tsx` are byte-identical to the old repository and the component diffs are name scrubbing and lint fixes only. The Paste tab styles its buttons inline and looks right; the Playback tab sets no button style, so it shows the template defaults (light buttons in a light browser, a "Skip inline summaries" label that wraps). So this is not a regression of the move but a pre-existing inconsistency; the owner chose to fix it inside this item. Effect: a visible, behaviour-neutral change is added to a move that was meant to change none; Phase 6 and its owner steps are unchanged; the final showcase shot `showcase_02` is retaken in Phase 7. Original plan text above is unchanged.

## Progress log

- 2026-12-16: Phase 2 done: five invented fixtures from a seeded generator, four tests rewritten (22 cases) next to the 25 name-free ones, 64/64, `damageParser.ts` coverage equal to the old suite (91.15 / 88.77 / 86.67), mutation proof per fixture, `eslint.config.mjs` glob (A5, A6).

- 2026-12-16: item activated (moved to `.ai-plans/active/`). Baseline recorded (typecheck, check:manifests, guards 332/332, check:local-only, lint 296/0).
- 2026-12-16: Phase 1 done: scripted scrubbed import of 20 files to `apps/dsl-log-viewer`, lockfile importer, 23 Dockerfile COPY lines, vite 8 (A1), lint fixes (A2), machine paths removed, `.ai-context`. Gate green; see test-results.md.
- 2026-12-16: scoped (scope.md) and planned. Decisions recorded in scope.md (landing `apps/dsl-log-viewer`, fresh start, placeholder fixtures, old repo left for the owner). Plan decisions recorded 2026-12-16: compose service in the main compose files behind a profile; end-user guide at `docs/dsl-log-viewer/user-guide.md`; classifiers PRIVNAME-02, MOVE-01, MOVE-02 approved and written to `docs/standards/edge-cases/` (README index row added).
- 2026-12-16 Phase 3 done: README, `docs/dsl-log-viewer/app.md` (files and flows, defence tracking, change-together list with the W2 After diagram, damage bands, URL-load behaviour, ports, tests, clean-jsonl, known limits), `user-guide.md`, `.ai-context`, moved agent page `docs/agent/dsl-log-viewer-log-formats.md` (id `log-viewer-formats` kept) and its row in `docs/agent/README.md`. Deviations: the old notes said mana drain is 0 HP but `WEAPON_FLAG_DAMAGE.manaDrain` is 1; the doc states the code value. The Deploy section, the W1 diagram and the runbook of `app.md` come with Phases 4 and 6; `app.md` names `deploy/dsl-log-viewer.Dockerfile` and `deploy/nginx/dsl-log-viewer.conf` before Phase 4 creates them.
- 2026-12-16 Phase 4 done: `deploy/dsl-log-viewer.Dockerfile` and `deploy/nginx/dsl-log-viewer.conf`; service `dsl-log-viewer` (profile `dsl-log-viewer`) in both compose files, resolved config without the profile identical to HEAD for both; image built, run as the temporary container `dsl-log-viewer-proof` on a loopback port and removed (`docker ps` identical before and after); Playwright check passed under the edge CSP; docs and indexes updated. Deviations: (a) both compose files publish host 5900 on the edge (the plan's note said the experimental one did not), the docs say so; (b) `vite.config.ts` has no `strictPort`, so the README and developer doc say dev serves on the next free port, not that it fails; (c) the Deploy section and W1 After diagram went into `app.md` now, the runbook with rollback stays in Phase 6; (d) `docs/agent/services-map.md` front matter dates were not bumped: the page was edited for one line, not re-verified as a whole, so it stays flagged for re-verification.
- 2026-12-17 Phase 5 done: old-location references updated in ShatteredArchive, Shattered-AI, shatteredarchive-mobile (comment-only) and, with the owner's yes, four comment and doc lines in DSL (A7); before-search 143 files, after-search 124 files, every remaining hit reasoned in test-results.md. Owner steps recorded: restart the qwen stack so the changed mounts take effect; the old DslLogViewer folder still exists and is untouched.
- 2026-12-17 Phase 6 done except the owner's steps: every check green, two showcase shots looked at, runbook ("Switching the live container") written from the live container's labels, doc sweep resolved, memory note updated. Boxes 6.7 to 6.9 stay unticked with their deferred notes (the switch, the edge proof, the tidy-up); the heading box of Phase 6 and the plan sign-off stay open until the owner does them. Dependency alerts: one new advisory (semver 5.7.2) not from this item.
- 2026-12-17 Owner reported the playback buttons look wrong; checked against the original image (identical) and added Phase 7 to restyle the playback toolbar to match the Paste tab (A8).
- 2026-12-17 Phase 7 done: the playback toolbar takes the Paste tab's button look through `toolbarStyles.ts`; UI check 24/24 in light and dark scheme, shots looked at, `showcase_02` replaced, temporary container removed, docs and index updated. Deviation: the Skip options now sit after the export buttons (they were before them), to read like the Paste tab. Phase 6 heading and the plan sign-off stay open for the owner's steps 6.7 to 6.9 and the owner's sign-off.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/dsl-log-viewer/app.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
