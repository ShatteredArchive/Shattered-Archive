# Scope: Move the DSL log viewer into the main ShatteredArchive repository

Item: item.md · Type: proposal · Scoped against: feature/Autopilot-and-more @ 31d5545d · Date: 2026-12-16
Data classification of this work: personal (rules: docs/standards/data-classification.md, still marked DRAFT). The viewer's test fixtures are real game logs.

## What the work is

`C:\Projects\DslLogViewer` (its own git repository with its own GitHub remote) moves into the main ShatteredArchive repository and becomes owned by the main service. The owner describes it as a smaller step in the larger C# move and consolidation work. Nothing about what the viewer does is asked to change.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `C:/Projects/DslLogViewer` (source repo) | What moves: 41 tracked files, 22 commits on `main`, plus uncommitted work | remove (as a separate repo) | `git ls-files` in that repo; `git log` |
| `dsl-log-viewer/` inside it (vite + React 19 app) | The application: 6 source files (about 2,830 lines), 7 test files, 3 scripts, own `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` and a stale `package-lock.json` | new in the main repo | `DslLogViewer/dsl-log-viewer/package.json`, `src/`, `test/`, `scripts/` |
| Viewer root files: `Dockerfile`, `docker-compose.yml`, `docker-compose.production.yml`, `nginx.conf`, `.dockerignore` | The image that serves the built app on port 5900 from container `dsl-log-viewer` on network `sa-shared` | change (the main repo's `deploy/*.Dockerfile` and compose conventions) | `DslLogViewer/Dockerfile:1-20`, `docker-compose.yml:1-14` |
| `apps/` and `pnpm-workspace.yaml` in the main repo | The landing place: `apps/*` is already a workspace glob, so a folder under `apps/` becomes a workspace project | new / config | `pnpm-workspace.yaml` (packages list), `ls apps` |
| `pnpm-lock.yaml` and the 16 `deploy/*.Dockerfile` files | A new workspace project must appear in every `deploy/*.Dockerfile` `package.json` COPY list, or the next image build fails (CLAUDE.md rule) | change | `ls deploy/*.Dockerfile` (16); CLAUDE.md "Packages and dependencies" |
| `deploy/nginx/edge-subdomains.conf` | Edge block `dsl-log-viewer.shatteredarchive.com` proxies to `dsl-log-viewer:5900` | change if the container name, port or network changes | `deploy/nginx/edge-subdomains.conf:414-420` |
| `deploy/docker-compose.yml` and `deploy/docker-compose.shattered-archive-experimental.yml` | Both publish `5900:5900` on the nginx service (the edge forwards that port to the viewer) | change if the port or compose ownership changes | `deploy/docker-compose.yml:35`, `deploy/docker-compose.shattered-archive-experimental.yml:45` |
| `docs/ports.md`, `deploy/docker notes.md`, `deploy/sitemap.xml`, `docs/claude/docker-pinning.md` | Text that names the viewer, its port, its run directory `C:\Projects\DslLogViewer`, or its Dockerfile | change | `docs/ports.md:54`; `deploy/docker notes.md:30-37`; `deploy/sitemap.xml:33`; `docs/claude/docker-pinning.md:53` |
| `apps/game-client/src/features/plugins/core-plugins/combat-compression.plugin.ts` and its `.annotated` entry | Carries the defence wordings that the viewer's `damageParser.ts` also parses; the index says "change them together" | change (the note's pointer, not the code) | `combat-compression.plugin.ts:129`; `core-plugins/.annotated` Purpose line |
| `shatteredarchive-mobile/dsl-client/features/scripts/plugins/combat-compression.plugin.ts` | Mobile copy of the same wordings | change (pointer only) | found by grep in the mobile repo |
| `Shattered-AI` repo | `tools/docs-hub/docs-hub.config.json:9` registers `C:/Projects/DslLogViewer` as a docs root (its `docs/agent/` pages); `doc/stack-management.md:111` and `doc/config.yaml.example.user` map the folder into the qwen container | change | the two files named |
| `DslLogViewer/docs/agent/` (2 files: `README.md`, `log-formats.md`) | Agent-oriented documentation indexed by docs-hub; the main repo has its own `docs/agent/` with a different set of pages | move or merge | `ls docs/agent` in both repos |
| `apps/dsl-log-preview` | A separate, lighter VS Code extension that previews `.jsonl` game-server logs; shares a purpose area with the viewer but not code | none expected (confirm) | `apps/dsl-log-preview/package.json:2-4` |
| GitHub: the old repository `ShatteredArchive/dsl-log-viewer` | Fate of the old remote once the code lives elsewhere | remove / archive (a decision) | `git remote -v` in `DslLogViewer` |

## Stakeholders

- **Owner** (the person who runs production deploys and handles all commits): the viewer is deployed by hand from the old folder today (`deploy/docker notes.md:30-37`), so the move changes how it is built and shipped.
- **Players and other users of the public viewer site** at the `dsl-log-viewer` subdomain: the page they paste logs into must keep working across the move. The sitemap calls it a tool, not content (`deploy/sitemap.xml:33`).
- **Developers of the web and mobile combat-compression plugins**: the viewer's parser and the plugin wordings are meant to change together; once in one repo, a single change set can cover both, but the mobile plugin stays in a sibling repo.
- **Shattered-AI tooling**: docs-hub, the qwen container mounts and the stack docs all name the old folder.
- **The larger C# move and consolidation work**: which part of it this belongs to is not stated (see Unknowns).
- **Documentation**: the viewer has a README, `dsl-log-viewer/README.md` and two agent pages; none sits in the main `docs/{service}/` layout. End-user audience: players who paste or load their own logs.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Source code of the viewer | Public (the main repo is source-available and public) | Store | Now lives in the public main repo instead of its own repository whose visibility was not checked |
| Test fixtures: 5 text files (4,205 lines in all) of real duel and arena game logs, named after player-character pairs, 2 of them still untracked | Personal (character names and in-game activity of real players) | Store | **Raises the class of what the main repo holds** if copied as they are. The main repo is public and the owner's rule is that logs live in `DSL-Logs` / `DSL-Data`, never a public repo (memory: `dsl-repo-split-visibility`). Needs a decision |
| Pasted or loaded logs a user opens in the viewer | Personal | Read (in the browser) | No change expected: the app reads them client side; not verified that nothing is sent anywhere (see Unknowns) |
| `docs/agent/log-formats.md` and the viewer README (log-record shapes, examples) | Internal to Personal, depending on whether examples contain real names | Store | Needs a read for real names before it is copied |
| Git history of the viewer repo (22 commits, 2025-05 to 2026-12) | Personal if a past commit holds real fixtures or paths | Store | Carrying history into the public repo carries every old fixture with it. The memory note records an earlier choice to bring DSL website code over without history |
| Production deploy settings (container name, port 5900, network name) | Internal | Config | Moves with the compose files; no secrets found in the files read |

## Inputs for sizing

Not sized: that is for a human. Countable facts:

- Repos touched: 3 definitely (ShatteredArchive, DslLogViewer as the source, Shattered-AI for docs-hub and mount docs) and 1 for a pointer only (shatteredarchive-mobile).
- Viewer: 41 tracked files (`git ls-files | wc -l`): 32 under `dsl-log-viewer/`, 2 docs, 7 at the root. 6 source files, 7 test files (6 tracked, 1 untracked), 5 fixtures (3 tracked, 2 untracked), 3 scripts.
- Uncommitted work in the viewer today: 2 modified files (`src/damageParser.ts`, `test/non-combat-lines.test.mjs`) and 3 untracked files. These must be committed or consciously carried over before a move.
- Package manager: both repos use `pnpm@12.9.1` with the same sha512 (`DslLogViewer/dsl-log-viewer/package.json`, main `package.json:110`). The viewer has its own `pnpm-workspace.yaml` (minimumReleaseAge 1440, esbuild allowed) and also a `package-lock.json` that the Dockerfile does not use.
- Dependency versions differ from the main repo: the viewer is on vite `^6.3.1`, the game client on `^8.1.6`; react `^19.0.0` against `^19.2.7`. The move would resolve the viewer into the shared lockfile.
- Viewer tests run with `node --test test/` (7 files), not jest. The main repo's tests run through package scripts (CLAUDE.md).
- Files that name the viewer, from `grep -rIlis -E "dsl-log-viewer|DslLogViewer"` over each repo (build output, `node_modules` and `.git` excluded): main repo 32 paths (of which 8 are live files outside `.ai-plans*`: the edge conf, 2 compose files, `docs/ports.md`, `deploy/docker notes.md`, `deploy/sitemap.xml`, `docs/claude/docker-pinning.md`, `.claude/hooks/plan-context.js`, 2 plugin or engine sources with indexes, `apps/dsl-log-preview` README and index); Shattered-AI: the list was capped at 30 lines, the live ones are 2 compose files, `.vscode/mcp.json`, 4 docs and the tools config; mobile: 2 source files (the combat-compression plugin and the autoleveling engine).
- Dockerfile conventions to check against: the viewer image already pins node and nginx by digest (`DslLogViewer/Dockerfile:2,15`), uses `COREPACK_ENABLE_STRICT=1`, `apk upgrade` first, `corepack@0.36.0`, and runs `pnpm install --frozen-lockfile`. It builds from `dsl-log-viewer/` as its own root, so a main-repo version must COPY from the workspace root instead.
- Unknowns listed below: 10.

## Dependencies and order

- Commit or set aside the viewer's uncommitted changes first, so the thing being moved is a known state.
- The fixtures decision comes before any copy: it decides whether history can be carried at all.
- The landing place (a folder under `apps/`, or elsewhere) comes before the lockfile, the `deploy/*.Dockerfile` COPY lines and the compose and edge changes.
- Nothing outside this repo blocks it, but the production deploy is the owner's (memory: production deploys are the user's), so the switch of what serves the subdomain is theirs to run.
- The Shattered-AI docs-hub root and the container mount docs must follow the move, or docs lookup for the viewer's pages goes stale.

## Risks and unknowns

1. **Real logs in a public repository.** The fixtures are real game logs with player-character names. Copying them as they are would publish them. Options are in Decisions below.
2. **Repository visibility of the old repo is unknown.** Not checked; matters if history is carried over.
3. **Whether the viewer's pages in `docs/agent/` and the README contain real names**: not read for that yet.
4. **Where it lands and what it is called** (`apps/dsl-log-viewer`, a new folder, or under the future C# service): not stated by the owner. It also decides the `deploy/` Dockerfile name and the lockfile `importers:` entry.
5. **Which part of the larger C# move this is**: the only C# item found in `.ai-plans` is `2026-11-18_csharp-items-simulator-and-comparison`, whose title does not mention the viewer. The relation is unconfirmed; the owner's wording is the only source.
6. **Deployment today**: the notes say it is run by hand from the old folder. How the live edge currently reaches `dsl-log-viewer:5900` (which compose project owns the container) was not verified, so a wrong assumption could drop the live subdomain during the switch.
7. **Incidental references found by a whole-tree search** (`grep -rIlis -E "dsl-log-viewer|DslLogViewer"`, build output and `node_modules` excluded) and not looked at line by line: past plans under `.ai-plans-completed/` and the logger item (mentions only), `.claude/hooks/plan-context.js:18` (lists `C:/Projects/DslLogViewer` as a known path), `.claude/skills/{qdigest,qplan,qwen}/SKILL.md`, `apps/dsl-log-preview/README.md:6` (links the viewer by relative path `../../../DslLogViewer`) and its `.ai-context`, and `apps/game-client/src/features/autoleveling/autoleveling-engine.ts:210` (a comment citing the viewer's `ROUND_GAP_MS` heuristic, with its `.annotated`). In Shattered-AI: `docker-compose.yml:195,229` and `docker-compose.cuda.yml:236,276` (volume mount to `/workspace/dsl-log-viewer` and `WORKSPACE_DIRS`), `.vscode/mcp.json:8`, `.memory/02-landscape.md:14`, `doc/stack-management.md`, `doc/config.yaml.example.user`, `continue/config.yaml.example`. A mount of a folder that no longer exists is a likely start-up problem for the qwen stack, so the move must be followed by those files.
8. **Does the app send anything out?** The viewer was read only at file level (package, Dockerfile, README); its source was not read for network calls, storage or analytics, so the claim that pasted logs stay in the browser is unverified. Also unverified: the "Add url support" commit (2026-05-03) suggests it can load a log from a URL, which would be a network read.
9. A wrong assumption about the parser mirror (item says defence parsing is mirrored by web and mobile plugins) would break the "change together" practice: the plugin files confirm the wording exists (`combat-compression.plugin.ts:129`), but whether any test compares the viewer and the plugin was not looked at.
10. Auth: `.ai-plans/proposed/2026-07-28_auth-rollout-phaseH-mapper-logviewer-dashboard` plans SSO for the viewer. It is separate work, but moving the app changes where that item's edits would land.

## Out of scope

- Any change to what the viewer shows or parses (damage, defence tracking, playback).
- The C# website rebuild itself and the wider consolidation work.
- Merging the viewer with `apps/dsl-log-preview` (the VS Code extension) or `apps/dsl-color-preview`.
- Adding sign-in to the viewer (a separate proposed item).
- Moving or renaming the live subdomain, and the production deploy itself.
- Upgrading the viewer's dependencies beyond what the shared lockfile forces.

## Decisions for the human

1. **Where it lands.** Options: a new `apps/dsl-log-viewer` workspace project (fits the existing `apps/*` glob and the other tools there) / inside the future C# service area (nothing exists yet to receive it) / keep it a standalone folder outside the workspace. Consequence: only the first needs lockfile and Dockerfile COPY updates now.
2. **History.** Options: import as is with the 22 commits / start fresh with a single import commit (as the owner chose for the website code) / import history after a rewrite that removes the fixtures. Consequence: only the last two keep real logs out of the public history; the last also keeps the record of past changes, the middle one does not.
3. **Test fixtures.** Options: replace with invented placeholder logs of the same shape / keep them in a private place (`DSL-Logs`) and let the tests read them from a configured path / drop the tests that need them. Consequence: replacing keeps the tests in the public repo but the five tests tied to real fixtures need rewriting; the private path keeps the real data but the tests cannot run on a fresh clone.
4. **The old GitHub repository.** Options: archive it with a pointer to the new location / delete it / leave it as is. Consequence: leaving it risks two diverging copies, which is the problem the item names.

## Decisions recorded (2026-12-16, answered by the owner)

1. **Landing:** a new `apps/dsl-log-viewer` workspace project. The lockfile `importers:` entry and the `package.json` COPY lines in the `deploy/*.Dockerfile` files are part of the work.
2. **History:** fresh start, one import commit. The 22 old commits are not carried over, so the real fixtures do not enter public history.
3. **Fixtures:** replace the 5 real-log fixtures with invented placeholder logs of the same shape (fake characters). The 4 test files tied to the real fixtures (21 cases) are rewritten against them. The real files stay out of the main repo.
4. **Old GitHub repository:** left as is for now. The owner will archive it themselves once the tidy-up is confirmed. This is therefore not a step of the work, but the old repository stays a second live copy until then, so nothing new should be committed to it after the import.

### Added while planning (2026-12-16)

Real character names are not only in the fixtures: they also appear in source comments (`src/damageParser.ts`), 2 of the name-free tests, the root README and the agent page. The plan therefore scrubs every imported file, not just the fixtures, and scans the whole folder (catalog classifier PRIVNAME-02, approved by the owner). Also found: `scripts/corpus-hp-rounds.mjs:10` holds a path on the developer's machine, which becomes a command-line argument. The viewer's source was read for outward calls: one user-typed URL fetch (`LogPlayback.tsx:458-461`, with a rewrite to a container host name that a browser cannot resolve), clipboard writes, and no analytics or storage; this answers unknown 8 above.
