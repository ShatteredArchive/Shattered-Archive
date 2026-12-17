# Test results: Remediate the open Dependabot findings

## Baseline (2026-12-13, commit 31d5545d, before any dependency change)

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | OK |
| `pnpm -r run build` | OK |
| `pnpm typecheck` | OK |
| `pnpm lint` | OK: 0 errors, 297 warnings |
| `pnpm test:guards` | **RED**: 299 passed, 2 failed (`scripts/publish-map-renderer.test.mjs`, "the real build") |
| `pnpm test` (root, one process) | Not usable: heap out of memory at 8 GB (amendment A1) |
| every package's `test` script, one process each | OK: 10,555 passed, 0 failed, 28 packages |
| `pnpm audit --json` | 111 advisories: 1 critical, 57 high, 45 moderate, 8 low |

Script-test failure: the built `render.js` imports `maybe.js`, which is not in the publish script's module list. `maybe.ts`
is in this branch's own commits and not on `release/dev`. CI does not run `test:guards`.

Audit beyond the Dependabot list: advisories for `zod` 4.4.3 (high), `ws` 8.21.0 (high) and `css-what` 6.2.2 (three,
moderate), all in development tooling.

## Documentation check: findings from a change that is not part of this work

`ShatteredArchive.code-workspace` was already modified before this work started (unrelated change: the owner's own edit).
The check flags every document that names it. Unrelated change for each of: `.ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md`,
`.ai-code-review/20261017-1350-pr160-crafting-helper/review.md`, `.ai-rules.md`, `.claude/skills/copilot-teach/SKILL.md`,
`.claude/skills/copilot-train/SKILL.md`, `.claude/skills/implement-plan/SKILL.md`, `.claude/skills/pr-package/SKILL.md`,
`.claude/skills/pr-review/SKILL.md`, `.claude/skills/propose-work/SKILL.md`, `.claude/skills/qdigest/SKILL.md`,
`.claude/skills/qplan/SKILL.md`, `.claude/skills/qwen/SKILL.md`, `.claude/skills/report-bug/SKILL.md`,
`.claude/skills/scope-work/SKILL.md`, `.claude/skills/shattered-plugin/SKILL.md`, `.claude/skills/tech-debt/SKILL.md`,
`.github/copilot-instructions.md`, `ai-template/plugin-authoring.md`, `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`,
`deploy/docker notes.md`, `deploy/well-known/shattered-archive-hub.md`, `DISCLAIMER.md`, `docs/agent/auth-service.md`,
`docs/agent/README.md`, `docs/agent/services-map.md`, `docs/architecture/Emitted Events.md`, `docs/claude/docker-pinning.md`,
`docs/claude/working-posture.md`, `docs/context.md`, `docs/copilot/log-pipeline.md`, `docs/copilot/server-api.md`,
`docs/deploy.md`, `docs/deploy/repo-setup.md`, `docs/docker.md`, `docs/game-client.md`, `docs/game/gmcp-parity.md`,
`docs/game/simulacrum-admin.md`, `docs/shattered-maps/import-azah.md`, `docs/standards/javascript.md`,
`docs/standards/scss.md`, `docs/standards/typescript.md`, `LICENSING.md`, `PRIVACY.md`, `SECURITY.md`, `SUPPORT.md`.

## Phase 0 — Green baseline (2026-12-13)

Commands: `pnpm test:guards`; `node scripts/check-doc-impact.mjs <item folder>`
Results: 302 passed, 0 failed.
Tests added/updated: `scripts/publish-map-renderer.test.mjs` (fake build gains `maybe.js`; order assertion; a real-build
case for the maybe mark)
Docs: `docs/shattered-maps/surfaces.md` (module list). `docs/shattered-maps/continent-layout.md` and
`docs/shattered-maps/world-map-api.md`: checked, still accurate: they name the script, not its module list.
Folder index of the repo root checked, still accurate: the repo root needs no entry for this work.
Edge cases covered: none in this phase. API: none. Screenshots: none.

## Phase 1 — Baseline, checker and the critical fix (2026-12-13)

Commands: `pnpm install --frozen-lockfile`; `pnpm -r run build`; `pnpm typecheck`; `pnpm lint`; each package's `test` script in its
own process (A1); `pnpm test:guards`; `node --test --experimental-test-coverage scripts/check-dependency-alerts.test.mjs`;
`node scripts/check-dependency-alerts.mjs --alerts <item>/alerts-snapshot.json --must-clear cross-spawn`; `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint OK (0 errors, 297 warnings, the baseline count) · tests 10555/10555 in 28 packages ·
guard tests 320/320 · coverage of `check-dependency-alerts.mjs`: lines 100 %, branches 97.2 %, functions 100 % ·
checker: cross-spawn clear, 107 of 110 alerts open, 4 stale override lines · doc-impact 0 unresolved
Lockfile: `cross-spawn` 7.0.6 -> 7.1.2 and nothing else.
Tests added/updated: `scripts/check-dependency-alerts.test.mjs` (18 cases: range operators, prerelease bound, two resolved
versions, stale override, `--must-clear`, byte-order mark, command-line exit codes)
Edge cases covered: the checker cases for R1, R2 and DEPS-01, DEPS-02 are in that test file.
Classifiers proposed / approved and added / declined: DEPS-01, DEPS-02, DEPS-03 approved at planning time.
API: none in this phase. Screenshots: none.
Docs: `docs/claude/dependencies-and-pnpm.md` ("Fixing advisories"), `scripts/.annotated`. No end-user effect.
Skipped verification: none.

## Phase 2 — Speech library to 4.x (2026-12-13)
**Superseded on 2026-12-14 (amendment A10): the library and the engine were removed. What follows is the record of what
was run, not a description of the branch.** Results for the removal: `../2026-12-13_speech-engine-blocked-by-content-security-policy/test-results.md`.

Commands: `pnpm install --frozen-lockfile`; `pnpm -r run build`; `pnpm typecheck`; `pnpm lint`; each package's `test` script;
`pnpm test:guards`; the checker with `--must-clear cross-spawn,tar,sharp,protobufjs`;
`node speech-engine-upgrade-check.mjs baseline` and `... upgraded` (in `Shattered-AI/tools/browser-test`); the doc-impact check
Results: build OK · typecheck OK · lint OK (0 errors, 297 warnings) · tests 10555/10555 · guard tests 320/320 · checker: the four
clear, 82 of 110 open, 2 stale override lines (the `js-yaml` pair, Phase 3) · doc-impact 0 unresolved
Lockfile: `@huggingface/transformers` 3.8.1 -> 4.3.2 with its own tree (`onnxruntime-*`, `sharp` 0.35.6, `tar` gone),
`protobufjs` 7.6.5 -> 7.6.6. No new build script asked for approval.
Build output: the engine's WASM asset grows from 21.6 MB to 26.9 MB; its JS chunk shrinks from 847 kB to 544 kB.

Browser check (headless Chromium, fake microphone saying "go north and then look around"):

| Run | Engine ready | Transcript | Policy violations |
|---|---|---|---|
| 3.8.1, no policy | yes | "go north and then lok round" | none |
| 3.8.1, with policy | no | none | `connect-src` on `huggingface.co` |
| 4.3.2, no policy | yes | "go north and then lok round" | none |
| 4.3.2, with policy | no | none | `connect-src` on `huggingface.co` |

Both versions contact only `huggingface.co`, its download host and `cdn.jsdelivr.net`, and nothing before the download click.
The model files are the same, so `MODEL_VERSIONS` is unchanged. The runtime files moved from the
`@huggingface/transformers` path to the `onnxruntime-web` path on the same CDN.
Tests added/updated: none (no source change); proven by the suite and the browser check.
Edge cases covered: DEPS-01 / R1 (`tar`, `sharp` overrides removed), DEPS-02 / R2 (checker), DEPS-03 / R3 (run under the real
header), R4 and R11 (request list), R5, R6 (install with the minimum age unchanged), R7 and R9 (the check cuts other
requests and never connects), R10, E1 (same model files, no version bump), E4 (lockfile diff reviewed), E6 (build scripts),
E8 (same transcript).
API: none. Screenshots: the check's own, not kept with the item.
Filed: `.ai-plans/proposed/2026-12-13_speech-engine-blocked-by-content-security-policy/` (the policy block, not fixed here).
Docs: `docs/scripting/plugins.md` (hosts, policy note, W1 After diagram); `Shattered-AI/tools/browser-test/README.md`.
`.annotated` for the engine: unchanged, no source change.
Skipped verification: none.

## Phase 3 — High alerts fixed within declared ranges (2026-12-13)

Commands: `pnpm install --no-frozen-lockfile`; `pnpm update undici fast-uri markdown-it body-parser source-map-js
@azure/identity -r --depth 100`; `pnpm update zod ws -r --depth 100`; `pnpm update -r vite@8.1.6`;
`pnpm --filter dsl-color-preview run package`; `pnpm --filter dsl-log-preview run package`; then the gate:
`pnpm install --frozen-lockfile`, `pnpm -r run build`, `pnpm typecheck`, `pnpm lint`, `pnpm test:guards`, each package's
`test` script, the checker with `--must-clear` for the eight packages, the doc-impact check
Results: build OK · typecheck OK · lint OK (0 errors, 297 warnings) · tests 10555/10555 · guard tests 320/320 · checker: the
eight clear, 40 of 110 open, 0 stale override lines · both extensions packaged · doc-impact 0 unresolved
Resolved: `vite` 8.1.6, `undici` 7.30.5, `fast-uri` 3.1.9, `markdown-it` 14.3.3, `js-yaml` 3.15.3 and 4.3.3, `body-parser`
2.4.0, `source-map-js` 1.3.0, `@azure/msal-node` 7.2.4 (through `@azure/identity` 4.14.1, used only by `@vscode/vsce`),
`zod` 4.6.7, `ws` 8.23.2.
Manifests: eight declare `vite` `^8.1.6`; `apps/game-server` and `apps/scrum-poker-server` declare `ws` `^8.23.2` (A6).
`ws` check: a loopback exchange (text, 200000 byte binary, ping/pong, close 1000) with the version each server resolves: OK.
Tests added/updated: none (manifests, lockfile and two override lines only); proven by the suites and builds.
Edge cases covered: R1 / DEPS-01 (both `js-yaml` overrides raised), R2 / DEPS-02 (checker), R6 (installed with the minimum
age unchanged), E4 (every changed version in the lockfile diff is a fix or its dependency).
API: none. Screenshots: none.
Docs: none needed, no behaviour or interface changes. No document quotes an old version number.
Skipped verification: none.

## Phase 4 — `nodemailer` 10 (2026-12-13)

Commands: `pnpm --filter @shatteredarchive/auth-server test --coverage --collectCoverageFrom=src/mailer.ts` (on 9, then on 10);
`pnpm install --no-frozen-lockfile`; `docker build -f deploy/auth-server.Dockerfile -t dep-check/auth-server .` and the import in
it; then the gate: frozen install, `pnpm -r run build`, `pnpm typecheck`, `pnpm lint`, `pnpm test:guards`, each package's
`test` script, the checker `--must-clear nodemailer`, the doc-impact check
Results: build OK · typecheck OK · lint OK (0 errors, 297 warnings) · tests 10561/10561 · guard tests 320/320 · coverage of
`mailer.ts`: 100 % lines, branches, functions on 9.0.3 and on 10.6.6 · checker: clear, 16 of 110 open · doc-impact 0 unresolved
Lockfile: `nodemailer` 9.0.3 -> 10.6.6, `@types/nodemailer` removed, nothing else.
Image: in `dep-check/auth-server`, `typeof m.default.createTransport` prints `function` and the built `mailer.js` imports.
Tests added/updated: `apps/auth-server/src/mailer.test.ts` (6 cases against an in-process SMTP server: console transport opens
no connection; sign-in, envelope, from address, subject and both bodies; no `AUTH` without a user; from-host fallback;
refused recipient rejects; default port 587). `mailer.ts` unchanged.
Edge cases covered: R5 (real SMTP exchange), R6 (10.6.7 is younger than the minimum age, 10.6.6 installed), R8 (reserved test
domain only), E2 (import inside the production image), E4 (lockfile diff).
API: none. Screenshots: none.
Docs: `docs/claude/tool-lookup.md` (version named). `apps/auth-server/README.md` settings: checked, still accurate.
No end-user effect.
Skipped verification: no mail was sent to a real mail server; production SMTP settings are the owner's.

## Phase 5 — `ag-psd` 31 (2026-12-13)

Commands: `pnpm --filter @shatteredarchive/psd-viewer-server test` (on 30.2, then on 31); `pnpm install --no-frozen-lockfile`;
then the gate: frozen install, `pnpm -r run build`, `pnpm typecheck`, `pnpm lint`, `pnpm test:guards`, each package's `test`
script, the checker `--must-clear ag-psd`, the doc-impact check
Results: build OK · typecheck OK · lint OK (0 errors, 297 warnings) · tests 10564/10564 · guard tests 320/320 · checker:
clear, 12 of 110 open (all medium) · doc-impact 0 unresolved
Lockfile: `ag-psd` 30.2.0 -> 31.0.3 and nothing else.
Tests added/updated: `apps/psd-viewer-server/src/psd-png.test.ts` (runs the real service with its home folder in a
temporary directory: a 2x2 composite returns a PNG with the same pixels; a header declaring 30000 x 30000 returns 500 naming
the memory limit and `/health` still answers; a file that is not a PSD returns 500). `tsconfig.json` gains the `jest` types.
Edge cases covered: E3 (oversized file), R5 (the real decoder, unmocked), R8 (generated files only), E4 (lockfile diff).
API: `GET /api/psd/png` and `GET /health` against the service started by the test, as above.
Screenshots: none.
Docs: `apps/psd-viewer-server/README.md` (size limit, W2 After diagram, the test). The diagram matches the behaviour seen.
Skipped verification: none. No large real PSD was opened; one under the 2 GB decoded limit is handled as before.

## Phase 6 — Medium alerts (2026-12-13)

Commands: `pnpm install --no-frozen-lockfile`; `pnpm update qs brace-expansion moment protobufjs -r --depth 100`;
`pnpm update glob -r --depth 100`; then the gate: frozen install, `pnpm -r run build`, `pnpm typecheck`, `pnpm lint`,
`pnpm test:guards`, each package's `test --coverage`, the checker with `--allow-open 175,178,186,188,204`, the doc-impact check
Results: build OK · typecheck OK · lint OK (0 errors, 297 warnings) · tests 10564/10564 with coverage · guard tests 320/320 ·
checker: only the five allowed are open (105 of 110 fixed) · doc-impact 0 unresolved
Resolved: `jest` and `jest-environment-jsdom` 30.5.2, `glob` 13.0.7, `brace-expansion` 1.1.22 / 2.1.8 / 5.1.4, `moment`
2.31.0, `qs` 6.17.2 only.
Left open: 175, 188 (`minimatch`), 178, 204 (`glob`), 186 (`glob` 10 under `test-exclude` 7, A8). `css-what` stays 6.2.2:
`css-select` 5 declares `^6.1.0` (6.1a; not a Dependabot alert).
Edge cases covered: R2 / DEPS-02 (checker), E4 (lockfile diff: the four packages, the Jest tree and what it dropped).
Skipped verification: none.

## Deploy to the local non-production stack (2026-12-13, asked for by the owner; A9)

Commands: `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml --profile copilot build`, then
`... up -d --wait`, `... up -d --no-deps --force-recreate auth-client web-client`, `... restart nginx`.
Results: 16 images built with no errors; all 16 services run the new image; every service with a healthcheck is healthy.
`up --wait` exits 1 only because `nginx` declares a healthcheck with no test (present before this work).
Versions: listed inside each running server container and each web client's build stage and matched against every alert
range: the eight server containers hold no flagged version; the seven web client build stages hold only the five open alerts
(development tooling). The game client serves the 4.x speech bundle.
`express` imports in all eight server containers. Every host answers through the local edge (`copilot` `/health` 200;
`simulacrum-admin` `/` 404 by configuration). No error lines in any service log after start.
Removed: the orphan `simulacrum-docker-proxy` container and its image (asked for by the owner).
Rollback: the images that were running are tagged `dep-rollback/<service>:pre`.
Not covered by Docker: `psd-viewer` and the two VS Code extensions have no service in this stack.

## Phase 7 — Final verification (2026-12-13)

Commands: `gh api --paginate .../dependabot/alerts?state=open`; the checker on that list with
`--allow-open 175,178,186,188,204`; `pnpm audit --json`; `pnpm check:manifests`; `pnpm check:jest-workers`;
`pnpm config get minimumReleaseAge`; `pnpm lint`; `pnpm test:guards`; the doc-impact check. Images: the deploy above (A9).
Frozen install, build, type-check and every package's tests with coverage ran in the Phase 6 gate on the same lockfile.
Results: fresh list 112 alerts, 5 open (the allowed ones). The two raised after the snapshot, 209 and 210 (`tar` < 8.0.0),
are already fixed: no copy of `tar` is left. So 107 of 112 are fixed. `audit`: 8 advisories, none that the baseline lacked
(`minimatch`, `glob`, and three for `css-what`). `minimumReleaseAge` 1440. Manifests and worker checks OK. Lint 0 errors,
297 warnings. Guard tests 321/321. doc-impact 0 unresolved.
Found and fixed: the checker returned success without checking anything when `--snapshot` was combined with a gate. No
earlier gate combined them. Fixed, with a test (19 cases, 100 % lines, 97.2 % branches).

## Final state

Build OK · type-check OK · lint OK · tests 10564/10564 in 28 packages (baseline 10555 plus 6 mailer and 3 PSD cases) ·
guard tests 321/321. Coverage of new code: `mailer.ts` 100 %, checker 100 % lines / 97.2 % branches. The PSD service runs
in its own process under test, so it has no coverage figure.
Files changed: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`; the manifests of `auth-client`, `auth-server`,
`game-client`, `game-server`, `mud-builder-client`, `psd-viewer-client`, `psd-viewer-server`, `scrum-poker-client`,
`scrum-poker-server`, `shattered-maps-client`, `soulsteel-client`, `web-client`; `apps/auth-server/src/mailer.test.ts`,
`apps/psd-viewer-server/src/psd-png.test.ts`, `apps/psd-viewer-server/tsconfig.json`; `scripts/check-dependency-alerts.mjs`
and its test, `scripts/publish-map-renderer.mjs` and its test, `scripts/.annotated`; `apps/psd-viewer-server/README.md`,
`docs/claude/dependencies-and-pnpm.md`, `docs/claude/tool-lookup.md`, `docs/scripting/plugins.md`,
`docs/shattered-maps/surfaces.md`, `docs/standards/edge-cases/README.md` and `dependency-remediation.md`. In
`Shattered-AI`: `tools/browser-test/speech-engine-upgrade-check.mjs` and its README. Not part of this work:
`ShatteredArchive.code-workspace`.
Added by `2026-12-13_speech-engine-blocked-by-content-security-policy` (A10), in the same PR: `voice-dictation.plugin.ts` and its new test, `voiceDictationSettings.ts`,
`voiceDictationVocabulary.ts`, `advancedSttEngine.ts` (deleted), `retiredSpeechEngineCleanup.ts` and its two tests,
`hooks/usePlugins.ts`, `ScriptingHelpModal.tsx` and its test; `PRIVACY.md`, `deploy/privacy.html`; the two
`security-headers-scripting*.conf` includes and `deploy/nginx/edge-copilot-csp.conf`; `scripts/check-scripting-csp.test.mjs`;
`docs/game/voice-dictation.md` (new), `docs/dictation.md` (deleted) and the folder indexes. In `Shattered-AI`:
`tools/browser-test/voice-dictation-check.mjs` replaces `speech-engine-upgrade-check.mjs`.
Screenshots: none from this item; the dictation screens are in `2026-12-13_speech-engine-blocked-by-content-security-policy/screenshots/showcase/`.

## PR notes

- Five alerts stay open, all medium: 175, 188 (`minimatch`), 178, 204 (`glob`), and 186 (`glob` 10 under `test-exclude` 7;
  no release of the chain uses a fixed `glob`, and the flaw needs a cancel signal that nothing here passes).
- Voice Dictation's optional in-page speech engine is removed, with its library, rather than upgraded
  (`2026-12-13_speech-engine-blocked-by-content-security-policy`). It could not load under the site's content security policy and was not accurate enough for MUD
  commands. A saved choice of it switches to the browser's recognizer without a message, its cached files are deleted on
  the next start, and `blob:` workers are no longer allowed. Dictation is not available in Firefox.
- Superseded Dependabot PRs, for the owner to close: #171, #172, #174, #175, #176, #178, #179, #180, #181, #196, #198,
  #204, #205, #206. #207 is a general update group and only overlaps in part.
- The branch also carries four commits that are not dependency work (`61757c44`, `8c25b32a`, `e7d08128`, `31d5545d`).
- Alerts close on GitHub only after this reaches `release/dev`. Production changes only when the owner deploys.

## Documentation check: findings from 2026-12-13_speech-engine-blocked-by-content-security-policy (A10)

Unrelated change: that item, where each is resolved, for:

- `.ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md`
- `.ai-code-review/20261017-1350-pr160-crafting-helper/findings.md`
- `docs/copilot/characters.md`
- `docs/copilot/README.md`
- `docs/game/library-sync.md`
- `docs/game/organizations.md`
- `docs/game/plugin-config.md`
- `docs/game/user-account.md`
- `docs/standards/data-classification.md`
- `docs/standards/edge-cases/privacy-compliance.md`
- `docs/standards/README.md`
- `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`
- `apps/game-client/src/components` index
