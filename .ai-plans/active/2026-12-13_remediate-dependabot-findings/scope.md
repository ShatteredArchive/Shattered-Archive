# Scope: Remediate the open Dependabot findings, highest severity first, in one PR

Item: item.md · Type: proposal · Scoped against: feature/Autopilot-and-more @ 31d5545d · Date: 2026-12-13
Data classification of this work: restricted (rules: docs/standards/data-classification.md, DRAFT). The class comes from
one library in scope, `nodemailer`, which carries password-reset and verification links. No handling change is asked for,
and this document holds no values.

## What the work is

Clear the open Dependabot alerts on this repository, taking the highest severities first, through the phased work-item
flow and in one pull request. There were 110 open alerts (95 distinct advisories) in 19 npm packages on 2026-12-13. The
per-package list by severity is in `item.md`.

## Affected areas

### How each fix reaches the lockfile

"Declared range" is what the installed parent asks for in its own `package.json`, read from the npm registry.

| Route | Packages (alerts) | Alerts |
|---|---|---|
| Fixed version is inside every installed parent's declared range | `cross-spawn` (3), `undici` (18), `fast-uri` (10), `markdown-it` (4), `js-yaml` (2), `body-parser` (1), `source-map-js` (1), `qs` (3), `protobufjs` (2), `brace-expansion` (3), `moment` (1) | 48 |
| Direct devDependency, patch or minor | `vite` (5), in 8 client packages | 5 |
| A newer parent, itself inside the grandparent's range, asks for the fixed major | `@azure/msal-node` (1): `@azure/identity` 4.14.1 asks for `^7.1.0` and `@vscode/vsce` accepts `^4.1.0` | 1 |
| Direct dependency, major bump | `nodemailer` (24), `ag-psd` (4) | 28 |
| Fixed version is outside an installed parent's declared range | `tar` (21), `sharp` (2), `glob` (3), `minimatch` (2) | 28 |

The last group in detail:

| Package | What asks for it | State |
|---|---|---|
| `tar` | `onnxruntime-node` 1.21.0 asks `^7.0.1` | The only `require('tar')` found in that package is in its `script/install.js`, a postinstall that `pnpm-workspace.yaml:24` declines. `@huggingface/transformers` 4.3.2 brings `onnxruntime-node` 1.30.0, which does not depend on `tar` |
| `sharp` | `@huggingface/transformers` 3.8.1 asks `^0.34.1` | Already forced out of range by the override at `pnpm-workspace.yaml:59`. `@huggingface/transformers` 4.3.2 asks `^0.35.4` |
| `glob` | jest packages (`^10.5.0`), `test-exclude` (`^7.1.4`), `@vscode/vsce` 3.9.2 (`^13.0.6`) | No release checked asks for the fixed version: jest 30.5.2 and `test-exclude` 8.0.0 ask `^13.0.6`. `@vscode/vsce` 4.1.1 drops `glob` |
| `minimatch` | `typescript-estree` (`^10.2.2`), `@vscode/vsce` (`^10.2.2`), `glob` 10.5.0 (`^9.0.4`) | `typescript-estree` 8.75.0 asks `^11.0.1`. `@vscode/vsce` 4.1.1 still asks `^10.2.6`. `glob` 14.0.6 asks `^11.0.5` |

### Where the flagged packages end up

| Reach | Packages | Alerts |
|---|---|---|
| Deployed server images | `nodemailer` (auth-server); `qs`, `body-parser` (all 8 server images); `moment` (6 images, through `services/services-server`) | 29 |
| A server run only on a developer machine (no Dockerfile) | `ag-psd` (psd-viewer-server) | 4 |
| Production dependencies of game-client, whose image is static files on nginx | `tar`, `sharp`, `protobufjs` | 25 |
| Build, lint, test, dev-server and extension-packaging tooling | the other 11 packages | 52 |

### Areas

| Area | Role in the work | Kind (new / change / remove / config) | Evidence (path:line) |
|---|---|---|---|
| `pnpm-workspace.yaml` overrides | `js-yaml` (two lines), `tar` and `sharp` are pinned to versions that are now flagged | config | `pnpm-workspace.yaml:40`, `:41`, `:52`, `:59` |
| `pnpm-lock.yaml` | Resolved versions for all 19 packages | change | `pnpm-lock.yaml` |
| `apps/auth-server` | Direct `nodemailer` 9 to 10, and `@types/nodemailer` (10.x ships its own types) | change | `apps/auth-server/package.json:25`, `:29`; `src/mailer.ts:1`, `:26`, `:41` |
| `apps/psd-viewer-server` | Direct `ag-psd` 30 to 31 | change | `apps/psd-viewer-server/package.json:15`; `src/index.ts:31`, `:139` |
| `apps/game-client` | Parent of `tar`, `sharp`, `protobufjs` through `@huggingface/transformers`, which moves to 4.x (decision 1) | change | `apps/game-client/package.json:15`; `src/features/plugins/shared/advancedSttEngine.ts:88` |
| 8 client apps | `vite` | change | importers of `vite` 8.0.16 and 8.1.5 in `pnpm-lock.yaml` |
| `apps/dsl-color-preview`, `apps/dsl-log-preview` | `@vscode/vsce` brings `undici`, `markdown-it`, `fast-uri`, `msal-node`, part of `glob` and `minimatch` | change | `pnpm-lock.yaml` importers |
| Root dev tooling (jest, eslint, cross-env) | `cross-spawn`, `js-yaml`, `glob`, `minimatch`, `brace-expansion` | change | `pnpm-lock.yaml` importers (`.`) |
| `deploy/` images | 15 of 16 Dockerfiles install from the lockfile, so their contents change on rebuild | change | `deploy/*.Dockerfile` |

## Stakeholders

- **Owner:** runs the deploys and the sign-off testing, commits and pushes, and decides any alert dismissal on GitHub.
- **Site users of the auth service:** account email verification and password reset go through `mailer.ts`.
- **Players using the advanced speech-to-text engine:** `@huggingface/transformers` moves to 4.x (decision 1), so the engine needs verification.
- **Users of the two VS Code extensions:** their packaged contents are built by these tools' parent packages.
- **Developers:** eslint, jest, vite and cross-env move; the critical findings apply to Windows.
- **Ops/deploy:** server images need rebuilding for the fixes to reach the running stack.
- **Sibling repos:** none found to be needed. Their own Dependabot alerts are separate.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Account email address, passed to `nodemailer` | Personal | Send | none intended |
| Verification and reset links, passed to `nodemailer` | Restricted | Send | none intended |
| HTTP request bodies and query strings parsed by `express`, `body-parser`, `qs` | Personal and Restricted, depending on the route | Read | none intended |
| Local `.psd` files parsed by `ag-psd` | Internal | Read | none intended |
| Publisher credentials, if `@vscode/vsce` sign-in were used | Restricted | none (the repo only packages, `pnpm-workspace.yaml:16-18`) | none |

## Inputs for sizing

Not sized: that is for a human.

- 110 alerts: 1 critical, 50 high, 51 medium, 8 low. 95 distinct advisories, 19 packages, 26 installed package versions.
- 2 direct dependencies need a major bump; 2 source files import them (searched for imports of both names).
- 4 transitive packages have a fixed version outside an installed parent's declared range.
- 4 existing override lines pin a flagged version.
- Tests: auth-server has 23 test files and none for `mailer.ts`; psd-viewer-server has none; game-client has
  `speech-text.test.ts` for the plugin and none for `advancedSttEngine.ts`.
- CI (`.github/workflows/ci-test-coverage.yml`) does a frozen install, build, typecheck and tests. It does not package
  the VS Code extensions or build the Docker images.
- Docs: `docs/auth-server.md` and `docs/claude/dependencies-and-pnpm.md` exist. No developer doc for psd-viewer was
  found under `docs/`. No end-user documentation change is expected if behaviour does not change.
- No schema, storage key, endpoint, port or migration change was identified.
- Open Dependabot PRs that overlap: 13 single-package ones, listed in `item.md`, and 2 grouped ones not inspected.

## Dependencies and order

- All fixed versions are published and older than the 1-day `minimumReleaseAge` (newest: 2026-11-28).
- Engine floors of the new versions are within the repo's Node floor (highest seen: `>=22`).
- The four stale override lines move with their packages, or the lockfile keeps the flagged versions.
- Alerts close only after the lockfile change reaches `release/dev`, the default branch.
- Running services pick up the fixes only when their images are rebuilt and deployed by the owner.
- The branch has 4 commits that are not in `origin/release/dev` (as of the last fetch). `pnpm-lock.yaml` and
  `pnpm-workspace.yaml` are the same in both.

## Risks and unknowns

Unknowns:

1. Breaking changes in `nodemailer` 10 and `ag-psd` 31 were not read.
2. Whether `test-exclude` 6 and the jest packages work with `glob` 14 was not tried. A wrong assumption breaks test runs
   or coverage collection.
3. Whether dev tools work with `minimatch` 11 where their parent asks for 9 or 10 was not tried.
4. Whether `@huggingface/transformers` 4.x changes the `pipeline` call used by the speech-to-text engine, or its model
   cache, was not checked.
5. Whether `protobufjs` is included in game-client's browser bundle was not checked.
6. Whether the deployed auth-server sends mail at all. Neither compose file in `deploy/` sets `SMTP_HOST`
   (`apps/auth-server/src/config.ts:119`), and without it `nodemailer` creates no transport
   (`apps/auth-server/src/mailer.ts:18-26`). A setting made outside the repository was not checked.
7. Exploitability of the individual advisories against this code was not analyzed.

Risks:

- `mailer.ts` has no test, so a behaviour change in `nodemailer` 10 would not show in the test run.
- psd-viewer-server has no tests.
- Extension packaging is not exercised by CI, so a break from the `@vscode/vsce` chain would show only on packaging.
- No change moves data to a higher class or adds logging or storage.

## Out of scope

- Dependabot version-update PRs that fix no alert (for example TypeScript, eslint 10, GitHub Actions majors).
- Docker base-image CVEs.
- Alerts in sibling repositories.
- Changes to what the mail, PSD or speech-to-text features do.

## Decisions for the human

Answered by the owner on 2026-12-13.

1. **`tar` and `sharp` (23 alerts): move `@huggingface/transformers` to 4.x.** A major bump of a game-client runtime
   library, so the speech-to-text feature needs verification. 4.3.2 asks for `sharp` `^0.35.4` and an
   `onnxruntime-node` without `tar`, so the `tar` and `sharp` overrides are no longer needed to clear these alerts.
   The publish date of 4.3.2 against `minimumReleaseAge` was not checked.
2. **`glob` and `minimatch` (5 medium alerts): take what newer releases allow and leave the rest open.** No alert is
   dismissed and no override forces these two. The PR therefore does not clear every alert. On the releases checked,
   both `minimatch` alerts stay open (`@vscode/vsce` 4.1.1 still asks `^10.2.6`), and at least two of the three
   `glob` alerts stay open (no checked release of its parents asks for 14.0.6 or later).
3. **Branch: the current feature branch.** The PR also carries the 4 commits it has over `release/dev`.
