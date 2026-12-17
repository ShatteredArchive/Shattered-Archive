# Tech plan: Remediate the open Dependabot findings, highest severity first, in one PR

Item: item.md · Scope: scope.md · Planned against: feature/Autopilot-and-more @ 31d5545d · Date: 2026-12-13
Standards: `docs/standards/typescript.md`, `docs/standards/javascript.md` (`scripts/` section)  ·  Data classification: restricted
Edge-case catalog: `dependency-remediation.md`, `optional-services.md`, `expo-native-upgrade.md`, `local-only-features.md`,
`test-environments.md`, `privacy-compliance.md`, `persisted-settings-and-defaults.md`  ·  Classifiers added
(user-approved): DEPS-01, DEPS-02, DEPS-03

## Goal

Every open alert that a release can fix is fixed in `pnpm-lock.yaml`, with build, typecheck, lint, tests and images green.
Against the 2026-12-13 alert list, exactly 4 alerts stay open (175, 178, 188, 204: `glob` and `minimatch`, owner's
decision 2) and no override pins a flagged version.

## Out of scope

- Changing the content security policy (owner's decision: the speech engine's block is captured as a separate bug).
- Forcing `glob` or `minimatch` across a declared range, or dismissing alerts.
- Dependabot PRs that fix no alert, Docker base images, sibling repositories' alerts.
- Changes to what the mail, PSD or speech features do, beyond what a new library version does on its own.

## Workflows (before and after)

### W1 — Loading the advanced speech engine        changed by: Phase 2
Superseded (A10): the engine and the library were removed, so neither diagram describes the branch. The workflow as it
is now is W1 of `../2026-12-13_speech-engine-blocked-by-content-security-policy/tech-plan.md` and `docs/game/voice-dictation.md`.
Before (entry `apps/game-client/src/features/plugins/shared/advancedSttEngine.ts:88`, read from the library source, not run)
```mermaid
sequenceDiagram
    participant P as Voice dictation plugin
    participant E as advancedSttEngine
    participant L as transformers 3.8.1
    participant H as huggingface.co
    participant C as cdn.jsdelivr.net
    P->>E: downloadModel
    E->>L: import and create the pipeline
    L->>H: fetch model files
    L->>C: fetch WASM from the transformers package path
    E->>E: write the manifest to localStorage
```
After
```mermaid
sequenceDiagram
    participant P as Voice dictation plugin
    participant E as advancedSttEngine
    participant L as transformers 4.3.2 (CHANGED)
    participant H as huggingface.co
    participant C as cdn.jsdelivr.net
    P->>E: downloadModel
    E->>L: import and create the pipeline
    L->>H: fetch model files
    L->>C: CHANGED fetch WASM from the onnxruntime-web package path
    L->>L: NEW cache the WASM loader and import it from a blob URL
    E->>E: write the manifest to localStorage
```

### W2 — Decoding a PSD to PNG        changed by: Phase 5
Before (entry `apps/psd-viewer-server/src/index.ts:112`)
```mermaid
flowchart TD
    A["GET /api/psd/png"] --> B["path inside Downloads and .psd"]
    B --> C["read the file"]
    C --> D["readPsd, composite only (index.ts line 139)"]
    D --> E["PNG response, or 500 on a decode error"]
```
After
```mermaid
flowchart TD
    A["GET /api/psd/png"] --> B["path inside Downloads and .psd"]
    B --> C["read the file"]
    C --> D["readPsd, composite only"]
    D --> L["NEW declared size over the 2 GB default limit"]
    L --> X["NEW 500 with the decode error, server keeps serving"]
    D --> E["PNG response, or 500 on a decode error"]
```

No other workflow changes: every other package moves within the same calls.

## Standards applied

- TypeScript (`docs/standards/typescript.md`): tests co-located as `*.test.ts`, concrete behaviour, every added path;
  no new `any` outside tests; `eslint.config.mjs` is the lint rule.
- ES module scripts (`docs/standards/javascript.md`, `scripts/`): `scripts/<name>.mjs` exporting pure functions with a
  `main` that runs only when executed directly; `scripts/<name>.test.mjs` with `node:test`, registered in `test:guards`.
- `C:\Projects\Shattered-AI\tools\browser-test` has no standard of its own; the new check follows the neighbouring
  `*-check.mjs` files and is verified by running it.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `scripts/check-dependency-alerts.mjs`, `.test.mjs` | new | | checker for alerts and overrides against the lockfile | 1 |
| `package.json` | 23 | `"test:guards"` | register the new test | 1 |
| `docs/claude/dependencies-and-pnpm.md` | 58 | `### Mechanical rule checks` | how to use the checker | 1 |
| `pnpm-lock.yaml` | | | every phase | 1-6 |
| `C:\Projects\Shattered-AI\tools\browser-test\speech-engine-upgrade-check.mjs` | new | | browser check of the speech engine | 2 (amended: see A10) |
| `apps/game-client/package.json` | 15 | `"@huggingface/transformers": "^3.8.1"` | `^4.3.2` | 2 (amended: see A10) |
| `pnpm-workspace.yaml` | 48-52, 53-59 | `tar: '7.5.22'`, `sharp: '0.35.3'` | remove both overrides and their comments | 2 |
| `pnpm-workspace.yaml` | 22-26 | `Optional Node-side deps of @huggingface/transformers` | update for any new build script | 2 (amended: see A10) |
| `apps/game-client/src/features/plugins/shared/advancedSttEngine.ts` | 28-31 | `MODEL_VERSIONS` | only if the model files differ (box 2.8) | 2 (amended: see A10) |
| `docs/scripting/plugins.md` | 735-737 | `## Voice Dictation` | the hosts the advanced engine needs | 2 (amended: see A10) |
| `pnpm-workspace.yaml` | 40-41 | `js-yaml@^3.0.0`, `js-yaml@^4.0.0` | `3.15.3`, `4.3.3` | 3 |
| `apps/auth-client/package.json` | 23 | `"vite"` | `^8.1.6` | 3 |
| `apps/game-client/package.json` | 37 | `"vite"` | `^8.1.6` | 3 |
| `apps/mud-builder-client/package.json` | 25 | `"vite"` | `^8.1.6` | 3 |
| `apps/psd-viewer-client/package.json` | 20 | `"vite"` | `^8.1.6` | 3 |
| `apps/scrum-poker-client/package.json` | 24 | `"vite"` | `^8.1.6` | 3 |
| `apps/shattered-maps-client/package.json` | 29 | `"vite"` | `^8.1.6` | 3 |
| `apps/soulsteel-client/package.json` | 23 | `"vite"` | `^8.1.6` | 3 |
| `apps/web-client/package.json` | 20 | `"vite"` | `^8.1.6` | 3 |
| `apps/auth-server/src/mailer.test.ts` | new | | SMTP behaviour of `createMailer` | 4 |
| `apps/auth-server/package.json` | 25, 29 | `"nodemailer"`, `"@types/nodemailer"` | `^10.1.4`; remove the types package | 4 |
| `apps/psd-viewer-server/src/psd-png.test.ts` | new | | the endpoint over real HTTP | 5 |
| `apps/psd-viewer-server/tsconfig.json` | 11 | `"types": ["node"]` | add `"jest"`, as `apps/auth-server/tsconfig.json:11` does | 5 |
| `apps/psd-viewer-server/package.json` | 15 | `"ag-psd": "^30.1.0"` | `^31.0.1` | 5 |
| `apps/psd-viewer-server/README.md` | 28 | `/api/psd/png` | the decode size limit | 5 |
| `package.json` | 97, 99 | `"jest"`, `"jest-environment-jsdom"` | `^30.5.2` | 6 |

Documentation: `node scripts/check-doc-impact.mjs --files <the manifests and new tests>` reported 0 unresolved.
`apps/auth-server/README.md:202` documents the SMTP settings; they do not change. No end-user documentation changes: no
user-visible effect, except the PSD viewer's new size limit, a developer-machine tool documented in its README.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| R1 | DEPS-01 | four override lines pin flagged versions | each is raised or removed; none left inside a range | Phase 1 checker test; 2.4, 3.1; final gate |
| R2 | DEPS-02 | several packages resolve more than one version | fixed means no resolved copy is in any range | checker, every phase's sign-off |
| R3 | DEPS-03 | transformers 4 moves its WASM and uses a `blob:` loader | run under the real header; violations recorded in a bug | 2.2, 2.7 |
| R4 | OPTSVC-01 | the speech engine calls two third-party hosts | default engine is `browser`: no request to either host until the user acts | 2.2, 2.7 (request list before the download click) |
| R5 | EXPO-02 | three libraries cross a major | each call site runs for real, unmocked | 2.7, 4.3, 5.3 |
| R6 | EXPO-03 | `minimumReleaseAge` applies; newer releases exist than are allowed (`nodemailer` 10.6.7 on 2026-12-13) | install succeeds without changing the setting | each install; 7.5 |
| R7 | TESTENV-01 | the built game client has production default addresses | the check aborts every request except its own origin and the two model hosts | 2.1 |
| R8 | TESTENV-02 | fixtures for mail and PSD tests | synthetic only: reserved test domain, generated PSDs, no certificates | 4.1, 5.1 |
| R9 | TESTENV-03 | the client pre-fills the real game's address | the check never clicks Connect | 2.1 |
| R10 | TESTENV-04 | headless Chromium has no microphone | fake audio capture from a generated WAV, proved on the current build first | 2.2 |
| R11 | PRIVACY-01 | a third-party SDK changes | hosts contacted are compared before and after; a new host stops the phase | 2.7 |
| E1 | - | a model cached by 3.8.1 may not satisfy 4.x | if 4.x requests different model files, the version string is bumped so "installed" stays true | 2.8 |
| E2 | - | `nodemailer` 10 has separate ES module and CommonJS builds | the production auth image imports it | 4.4 |
| E3 | - | a PSD declaring more than 2 GB of pixels | 500 with the decode error; `/health` still answers | 5.3 |
| E4 | - | `pnpm update` can move more than intended | every changed version in the lockfile diff is a flagged fix or a dependency of a planned upgrade | every phase's diff box |
| E5 | - | new packages can carry new advisories | `pnpm audit` shows no advisory that was not in the baseline | 7.2 |
| E6 | - | a new dependency may ship a build script | declared in `pnpm-workspace.yaml`; never `--ignore-scripts` | 2.5 |
| E7 | - | installs rewrite `node_modules` under running dev servers | the owner is told before the first install | 1.1 |
| E8 | - | transcription can change with the library | the same WAV gives the same text as 3.8.1, ignoring case | 2.7 |
| E9 | - | alerts raised after the snapshot | the final gate reads a fresh list | 7.1 |

Classifiers not applicable:

- OPTSVC-02: no address comes from a build environment variable that this work changes.
- EXPO-01, EXPO-04, EXPO-05, EXPO-06: no Expo, React Native or device work in this repo.
- LOCAL-01, LOCAL-04, LOCAL-05: no build flag, local-only feature or machine address is added.
- LOCAL-02: no shared nginx, compose or project file changes (the policy is out of scope).
- LOCAL-03: no workspace project is added or removed, so no Dockerfile COPY line changes.
- PRIVACY-02, PRIVACY-03: no native app dependency, permission or consent flow.
- SETTINGS-01, -02, -03, -04, -05, -06, -07, -08, -09: no settings merge, migration or editor changes (the speech
  manifest is one record, covered by E1).

## Verification toolbox

Run from the repo root in PowerShell unless noted. Jest only through package scripts.

| Purpose | Command |
|---|---|
| Frozen install | `pnpm install --frozen-lockfile` |
| Build all / typecheck / lint | `pnpm -r run build` · `pnpm typecheck` · `pnpm lint` |
| All tests / coverage / script tests | `pnpm test` · `pnpm test:coverage` · `pnpm test:guards` |
| One package | `pnpm --filter @shatteredarchive/auth-server test` · `pnpm --filter @shatteredarchive/psd-viewer-server test` |
| Alerts (from box 1.4 on) | `node scripts/check-dependency-alerts.mjs --alerts <item>/alerts-snapshot.json --must-clear <names>` |
| Fresh alert list | `gh api --paginate "repos/ShatteredArchive/Shattered-Archive/dependabot/alerts?state=open&per_page=100"` |
| Advisories on the whole tree | `pnpm audit --json` |
| Transitive update | `pnpm update <names> -r --depth Infinity` |
| Extension packaging | `pnpm --filter dsl-color-preview run package` (and `dsl-log-preview`); delete the `.vsix` after |
| Image | `docker build -f deploy/<app>.Dockerfile -t dep-check/<app> .` (throwaway tag; never the compose tags) |
| Speech check | `node C:/Projects/Shattered-AI/tools/browser-test/speech-engine-upgrade-check.mjs` (box 2.1) |

If a flagged copy survives `pnpm update`: add an override for it, install, remove the override, install again. If it comes
back, keep the override with a comment naming the alert.

## Phases

Order: the critical alerts, then the groups by their number of high alerts, with `nodemailer` ahead of `ag-psd` because
it ships in a deployed image; medium last. Expected open alerts after each phase: 107, 82, 40, 16, 12, 4, 4. A lower
number before Phase 6 is fine (side effects of an update).

### [x] Phase 0 — Green baseline (added by A2)
Goal:        `pnpm test:guards` passes on the branch.
Depends on:  nothing
Workflow:    none

Work
- [x] 0.1 `scripts/publish-map-renderer.mjs:28`: add `'maybe.js'` to `MODULES` ahead of `'render.js'`
- [x] 0.2 `scripts/publish-map-renderer.test.mjs:21`: the fake build gains `maybe.js`, so the existing refusal cases still
      name the module they mean
- [x] 0.3 Tests: a case that the real bundle draws a room found only by Copilot with its "maybe" note
- [x] 0.4 Docs and indexes: docs or index entries the doc-impact check names for the script

Sign-off
- [x] 0.S Exit gate verified and recorded in test-results.md (<date>): `pnpm test:guards` · doc-impact 0 unresolved

State on exit: the baseline is green.

### [x] Phase 1 — Baseline, checker and the critical fix
Goal:        the starting state is recorded, a check says which alerts are open, and the 3 `cross-spawn` alerts are fixed.
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 Tell the owner that installs rewrite `node_modules`, and get their word that dev servers may be disturbed (E7)
- [x] 1.2 Baseline before any change: frozen install, build all, typecheck, lint, `pnpm test`, `pnpm test:guards`,
      `pnpm audit --json`; record results and the advisory ids in `test-results.md`. A failure that exists already is fixed
      or raised with the owner before going on
- [x] 1.3 `scripts/check-dependency-alerts.mjs`: reads an alert list (raw API output or compact), the resolved versions in
      the lockfile's `packages` section and the `overrides` block; prints open alerts and overrides inside a flagged range;
      `--must-clear <names>` and `--allow-open <numbers>` set the exit code; `--snapshot <out>` writes the compact form
      (number, severity, package, range, fixed version, advisory id)
- [x] 1.4 Save the fresh list as `alerts-snapshot.json` in the item folder
- [x] 1.5 Oracle: on the unchanged lockfile the checker reports exactly the number of alerts in the snapshot (110 on
      2026-12-13) and 4 stale override lines
- [x] 1.6 `pnpm update cross-spawn -r --depth Infinity`; the lockfile diff shows only `cross-spawn` and its own dependencies
- [x] 1.7 Tests: `scripts/check-dependency-alerts.test.mjs`, registered at `package.json:23`: each range operator, a
      prerelease bound, a package with two versions of which one is flagged (R2), a stale override (R1), `--must-clear`
      and `--allow-open` exit codes, a malformed alert list fails loudly
- [x] 1.8 Docs and indexes: the checker in `docs/claude/dependencies-and-pnpm.md`; any `scripts/` index that exists

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests and guard tests ·
      coverage of new code · checker `--must-clear cross-spawn` · doc-impact check 0 unresolved

State on exit: critical alerts fixed; the checker exists; everything else unchanged.

### [x] Phase 2 — Speech library to 4.x (`tar`, `sharp`, `protobufjs`)
Goal:        `@huggingface/transformers` 4.x is in use, the advanced engine transcribes as before, and the `tar` and `sharp`
             overrides are gone.
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `speech-engine-upgrade-check.mjs`: serves `apps/game-client/dist` through request interception on a loopback
      origin (no server is started), with or without the `Content-Security-Policy` read from
      `deploy/nginx/includes/security-headers-scripting.conf` (`$host` filled in); aborts every other request except
      huggingface.co, its download hosts and cdn.jsdelivr.net (R7); never clicks Connect (R9); Chromium with fake audio
      capture from a WAV of the word "north" generated locally; drives Plugins, Manage Plugins, install and enable Voice
      Dictation, engine `advanced`, "Download advanced model", then one dictation; writes requested URLs, CSP violations,
      the transcript and the stored manifest
- [x] 2.2 Baseline on the current build (3.8.1), both ways. Without the policy it must reach "Advanced speech engine ready"
      and produce text (R10). With it, record the violations. If it *succeeds* with the policy, the reading in scope.md was
      wrong: stop and ask the owner, because 4.x must then succeed with it too
- [x] 2.3 (amended: see A10) `apps/game-client/package.json:15`: `^4.3.2`; install
- [x] 2.4 (amended: see A10) `pnpm-workspace.yaml:48-59`: remove the `tar` and `sharp` overrides and their comments
- [x] 2.5 (amended: see A10) Decide any new build script in `allowBuilds` with a reason (E6); update the comment at lines 22-23
- [x] 2.6 (amended: see A10) Checker `--must-clear tar,sharp,protobufjs`; if `protobufjs` is still flagged, `pnpm update protobufjs -r --depth
      Infinity`. Review the lockfile diff (E4)
- [x] 2.7 (amended: see A10) Build and run the check again. Without the policy: ready, and the transcript equals the baseline's (E8). With it:
      record violations (R3). No request to either host before the download click (R4); no host that the baseline did not
      contact, apart from download mirrors of the same two (R11). If the engine cannot be made to work without the policy,
      stop and ask: the fallback is the override route the owner did not choose
- [x] 2.8 Compare the model files requested by the two runs. Different: bump both entries at
      `advancedSttEngine.ts:28-31` to `'2'` and add `advancedSttEngine.test.ts` (manifest at `'1'` reports not installed and
      update available; at `'2'` installed; download writes `'2'`). Same: record "unchanged" (E1)
- [x] 2.9 Tests: box 2.8 only; otherwise "None - no source change", proven by the suite and the browser check
- [x] 2.10 Capture the policy block as its own item with `/report-bug`, with the violations from 2.7
- [x] 2.11 Docs and indexes: the hosts the advanced engine needs and W1's After diagram, under
      `docs/scripting/plugins.md:735`; the `.annotated` entry only if 2.8 changed the source

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (<date>): frozen install · build · typecheck · lint · all tests ·
      checker `--must-clear cross-spawn,tar,sharp,protobufjs` · both browser runs · doc-impact 0 unresolved · W1's After
      diagram matches the requests seen

State on exit: the engine works where no policy applies; the policy block is filed, not fixed.

### [x] Phase 3 — High alerts fixed within declared ranges
Goal:        `undici`, `fast-uri`, `markdown-it`, `js-yaml`, `body-parser`, `source-map-js`, `vite` and `msal-node` alerts
             are fixed (42).
Depends on:  Phase 1
Workflow:    none

Work
- [x] 3.1 `pnpm-workspace.yaml:40-41`: `3.15.3` and `4.3.3`
- [x] 3.2 `pnpm update undici fast-uri markdown-it body-parser source-map-js @azure/identity -r --depth Infinity`
      (`@azure/identity` 4.14.1 brings `msal-node` 7.1.0 or later)
- [x] 3.2a `pnpm update zod ws -r --depth Infinity`; no copy of either stays in its advisory range (added by A3)
- [x] 3.3 `pnpm update -r vite@8.1.6`; the eight manifests declare `^8.1.6`; record the resolved version
- [x] 3.4 Checker `--must-clear undici,fast-uri,markdown-it,js-yaml,body-parser,source-map-js,vite,@azure/msal-node`;
      review the lockfile diff (E4)
- [x] 3.5 Build and package both VS Code extensions (CI does not); delete the `.vsix` files
- [x] 3.6 Tests: "None - manifests and lockfile only", proven by the full suite and every client build
- [x] 3.7 Docs and indexes: "None - no behaviour or interface changes"

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (<date>): frozen install · build · typecheck · lint · all tests ·
      checker · packaging · doc-impact 0 unresolved

State on exit: 40 or fewer alerts open.

### [x] Phase 4 — `nodemailer` 10
Goal:        auth-server sends mail through `nodemailer` 10, proven by a real SMTP exchange in tests (24 alerts).
Depends on:  Phase 1
Workflow:    none

Work
- [x] 4.1 `apps/auth-server/src/mailer.test.ts`, written and green **on version 9 first**, against an in-process SMTP
      server on a loopback port: no host set resolves, logs, and opens no connection; with user and password the server
      receives those credentials, the envelope recipient, a from address at the public origin's host, the subject, and both
      text and HTML; no user means no `AUTH`; an invalid public origin gives `auth-server.local`; a refused recipient makes
      `sendMail` reject. Fake addresses on a reserved test domain (R8)
- [x] 4.2 `apps/auth-server/package.json:25` `^10.1.4`, remove line 29; install
- [x] 4.3 The same tests green on 10 (R5); change `mailer.ts` only if the compiler or a test requires it
- [x] 4.4 Build the auth image and import the library inside it:
      `docker run --rm -w /repo/apps/auth-server dep-check/auth-server node --input-type=module -e "const m = await import('nodemailer'); console.log(typeof m.default.createTransport)"`
      prints `function` (E2)
- [x] 4.5 Checker `--must-clear nodemailer`; lockfile diff (E4)
- [x] 4.6 Docs and indexes: README line 202 checked, settings unchanged

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (<date>): frozen install · build · typecheck · lint · all tests ·
      coverage of `mailer.ts` · checker · image import · doc-impact 0 unresolved

State on exit: the mailer is on 10 and has tests.

### [x] Phase 5 — `ag-psd` 31
Goal:        the PSD viewer decodes on `ag-psd` 31 and refuses oversized files without dying (4 alerts).
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 5.1 `apps/psd-viewer-server/src/psd-png.test.ts`, green **on 30.2 first**: starts the real `src/index.ts` with `tsx`
      on a free port with `HOME` and `USERPROFILE` set to a temporary folder (no production change; the test stops only the
      process it started); PSDs generated with `ag-psd` (R8): a 2x2 composite returns 200, `image/png`, matching size and
      pixel values; a corrupt file returns 500 "Failed to decode PSD"; add `"jest"` at `tsconfig.json:11`
- [x] 5.2 `package.json:15` `^31.0.1`; install
- [x] 5.3 Add: a PSD whose header declares 30000 x 30000 returns 500 and `/health` still returns 200 (E3); all cases green
- [x] 5.4 Checker `--must-clear ag-psd`; lockfile diff (E4)
- [x] 5.5 Docs and indexes: the size limit at `README.md:28`, with W2's After diagram

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (<date>): frozen install · build · typecheck · lint · all tests ·
      checker · doc-impact 0 unresolved · W2's After diagram matches

State on exit: all high alerts are fixed.

### [x] Phase 6 — Medium alerts
Goal:        `qs`, `brace-expansion`, `moment` and the one closable `glob` alert are fixed; only 175, 178, 188, 204 stay open.
Depends on:  Phases 2, 3, 4, 5
Workflow:    none

Work
- [x] 6.1 `pnpm update qs brace-expansion moment protobufjs -r --depth Infinity`
- [x] 6.1a `css-what`: update if its parent's range allows 8.1.0 or later, else record why it stays (added by A3)
- [x] 6.2 (amended: see A8) `package.json:97, 99`: `jest` and `jest-environment-jsdom` `^30.5.2` (drops `glob` 10)
- [x] 6.3 (amended: see A8) `pnpm update glob -r --depth Infinity` (13.0.7 or later where 13 is used; closes alert 186)
- [x] 6.4 (amended: see A8) Checker `--allow-open 175,178,188,204` exits 0; lockfile diff (E4)
- [x] 6.5 Tests: "None - no source change"; the suite and coverage run on the new jest, and the test count matches the
      baseline plus the tests added by this plan
- [x] 6.6 Docs and indexes: "None - tooling versions only"

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (<date>): frozen install · build · typecheck · lint ·
      `pnpm test:coverage` · guard tests · checker · doc-impact 0 unresolved

State on exit: every alert a release can fix is fixed.

### [x] Phase 7 — Final verification
Goal:        the whole change is proven against fresh data and real images, and ready for `/pr-review`.
Depends on:  Phases 1-6
Workflow:    none

Work
- [x] 7.1 Fetch the alert list again and run the checker on it with `--allow-open 175,178,188,204`; anything else open is
      raised with the owner (E9)
- [x] 7.2 `pnpm audit --json`: no advisory id that the baseline did not have (E5)
- [x] 7.3 Build all 15 images that install from the lockfile, with `dep-check/` tags; in each server image, import `express`
      from its app folder; remove the `dep-check/` images
- [x] 7.4 Tests: full `pnpm test:coverage`, `pnpm test:guards`, `pnpm check:manifests`, `pnpm check:jest-workers`
- [x] 7.5 `pnpm config get minimumReleaseAge` still prints 1440 (R6)
- [x] 7.6 Record for the PR: the 4 open alerts and why, the speech bug's slug, the Dependabot PRs this supersedes (the
      owner closes them), and that the branch carries 4 commits that are not dependency work
- [x] 7.7 Docs and indexes: final doc-impact run over the item folder

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (<date>): frozen install · build · typecheck · lint · all tests ·
      coverage · checker on fresh data · images · doc-impact 0 unresolved · W1 and W2 After diagrams match

State on exit: ready for review; deploying is the owner's step.

## Risks and rollback

- **Rollback** of a phase is restoring the files it lists plus `pnpm-lock.yaml`, then a frozen install.
- **Speech engine:** the least certain part; box 2.7 names the stop condition.
- **`mailer.ts` in production:** tests prove the SMTP exchange, not the owner's mail provider.
- **Dev servers** may need a restart after installs (box 1.1).
- **Vite dev server** behaviour is not exercised by any command here; the owner's sign-off testing covers it.
- **Alerts close** only when the lockfile reaches `release/dev`; running services change only when the owner deploys.

## Plan amendments

- **A1 (2026-12-13, baseline; minor).** Original: the toolbox and phases name the root `pnpm test` and
  `pnpm test:coverage`. Found: root `pnpm test` runs out of heap at 8 GB on the unchanged tree. Change: wherever the plan
  says either, run every package's own `test` script in its own process (CI's `scripts/run-jest-chained.cjs` approach,
  plus `types/*` and `utils/*`), with coverage per package. No phase, file or behaviour changes.
- **A2 (2026-12-13, baseline; approved by user 2026-12-13).** Original: seven phases, starting at Phase 1. Found:
  `pnpm test:guards` is red before any change (the publish recipe for the map renderer lacks `maybe.js`, added by this
  branch's own commits). Change: a Phase 0 fixes it in this PR. Edit map gains `scripts/publish-map-renderer.mjs:28`
  (`MODULES`) and `scripts/publish-map-renderer.test.mjs:21` (`fake`). Wider impact: the next run of the publish script
  writes a different `worldmap2.js` into the DSL site; this work does not run it.
- **A4 (2026-12-13, Phase 1; minor).** pnpm 12.9.1 rejects `--depth Infinity`. Every `--depth Infinity` in this plan is run
  as `--depth 100`.
- **A3 (2026-12-13, baseline; approved by user 2026-12-13).** Original: Dependabot alerts only. Found: `pnpm audit` also
  lists `zod` 4.4.3, `ws` 8.21.0 and `css-what` 6.2.2. Change: fix those a declared range allows. `zod` and `ws` join
  Phase 3 (box 3.2a); `css-what` is checked in Phase 6 (box 6.1a) and left, with a note, if it needs forcing.
- **A5 (2026-12-13, Phase 2; minor).** Original: the dictation is the word "north". Found: wav2vec2 returns an empty string
  for one isolated word on 3.8.1, with the audio arriving at full level, so it proves nothing. Change: the test audio says
  "go north and then look around"; the check (E8, R10) is otherwise unchanged.
- **A6 (2026-12-13, Phase 3; minor).** Original: A3 treats `ws` as reached through test tooling (`jsdom`). Found: the
  baseline audit also lists it as a direct dependency of `apps/game-server` and `apps/scrum-poker-server`, so the advisory
  applied to two running servers. Change: `pnpm update` raised both manifests to `^8.23.2`. `game-server` has no tests,
  so a loopback exchange (text, binary, ping/pong, close) was run with the version each server resolves.
- **A7 (2026-12-13, Phase 3; minor).** Original: box 3.5 deletes the `.vsix` files. Found: one of each extension already
  existed before this work (git-ignored). Change: they are left in place, rebuilt by the packaging run.
- **A8 (2026-12-13, Phase 6; approved by user 2026-12-13).** Original: `jest` 30.5.2 drops `glob` 10, closing alert 186;
  five phases end with 175, 178, 188, 204 open. Found: `babel-plugin-istanbul` 8.0.0 (latest) still asks for
  `test-exclude` 7, whose newest release asks for `glob` 10, and no `glob` 10 release is patched. Change: alert 186 stays
  open too; boxes 6.2 to 6.4 keep the Jest upgrade and run the checker with `--allow-open 175,178,186,188,204`, as do
  boxes 7.1 and 7.6 (five open). Not reachable here: the flaw needs a cancel signal, `test-exclude` passes none, and
  `babel-plugin-istanbul` never calls its `glob` search. Upstream: istanbuljs/babel-plugin-istanbul pull 338.
- **A9 (2026-12-13, between Phases 6 and 7; asked for by the user 2026-12-13).** Original: box 7.3 builds the images with
  `dep-check/` tags and deploys nothing. Change: the owner asked for every service of the non-production compose file to be
  built and deployed locally with the updates proven, and for orphan containers to be cleaned up. Done with the compose
  tags; the package versions inside each service were matched against the alert ranges (more than 7.3 asked).

- **A10 (2026-12-14, after Phase 7; decided by the user 2026-12-14).** Original: Phase 2 upgrades
  `@huggingface/transformers` to 4.x and keeps the advanced speech engine working. Found: the engine could not load under
  the site's content security policy before or after the upgrade, and was not accurate enough for MUD commands. Change:
  work item `2026-12-13_speech-engine-blocked-by-content-security-policy` removes the engine and the library in the same PR, so the upgrade is never merged. The
  `tar`, `sharp` and `protobufjs` alerts stay cleared (the checker passed `--must-clear tar,sharp,protobufjs` after the
  removal). The speech browser check was deleted, and Phase 2's evidence no longer describes the branch.

## Progress log

- 2026-12-13: plan written.
- 2026-12-13: implementation started; item moved to `.ai-plans/active/`.
- 2026-12-13: Phase 0 done (guard tests green).
- 2026-12-13: Phase 1 done: checker added, `cross-spawn` 7.1.2; 10,555 tests and 320 guard tests pass; 107 alerts open.
- 2026-12-13: Phase 2 done: transformers 4.3.2, `tar` and `sharp` overrides removed; 82 alerts open; the policy block filed.
- 2026-12-13: Phase 3 done: in-range fixes and `js-yaml` overrides; `ws` raised in two servers (A6); 40 alerts open.
- 2026-12-13: Phase 4 done: `nodemailer` 10.6.6 with new mailer tests, green on 9 first; 16 alerts open.
- 2026-12-13: Phase 5 done: `ag-psd` 31.0.3 with new service tests, green on 30.2 first; 12 alerts open, all medium.
- 2026-12-13: Phase 6 done: 105 of 110 alerts fixed, five left open (A8). Local non-production stack rebuilt, deployed
  and checked per service (A9).
- 2026-12-13: Phase 7 done: 107 of 112 alerts fixed on a fresh list; a checker gate bug fixed. Awaiting the owner's testing.
- 2026-12-14: A10. The speech library was removed by `2026-12-13_speech-engine-blocked-by-content-security-policy`; both go out in one PR.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (W2 in the psd-viewer-server README; W1 superseded, amended: see A10) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
