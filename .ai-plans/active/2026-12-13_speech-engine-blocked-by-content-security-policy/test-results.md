# Test results: remove the advanced speech engine

## Baseline (2026-12-14)

Taken on feature/Autopilot-and-more @ 31d5545d with the uncommitted dependency work, before any change of this item.
Commands: `pnpm --filter @shatteredarchive/game-client build`; `pnpm typecheck`; `pnpm lint`; `pnpm test:guards`;
`pnpm check:local-only`; `pnpm check:manifests`; `pnpm check:private-names`;
`pnpm --filter @shatteredarchive/game-client test`.
Results: build OK · typecheck OK · lint 0 errors, 296 warnings · guard tests 321/321 · checks OK ·
game-client tests 6101/6101 in 372 suites.

## Phase 1 — Dictation uses the browser recognizer only (2026-12-14)
Commands: `pnpm --filter @shatteredarchive/game-client build`; `pnpm typecheck`; `pnpm lint`;
`pnpm --filter @shatteredarchive/game-client test`; `pnpm test:guards`;
`pnpm test:services:game:client --testPathPatterns "voice-dictation|ScriptingHelpModal" --coverage`;
`node Shattered-AI/tools/browser-test/voice-dictation-check.mjs`.
Results: build OK · typecheck OK · lint 0 errors, 296 warnings (as at baseline) · game-client tests 6120/6120 in 373
suites · guard tests 321/321 · coverage `voice-dictation.plugin.ts` 98.69 statements / 83.56 branches / 99.3 lines (the
one uncovered line, 81, is older code).
Tests added/updated: `voice-dictation.plugin.test.ts` (new), `ScriptingHelpModal.test.tsx` (Voice Dictation section).
Edge cases covered: E1 (a saved "advanced" choice starts the browser recognizer, no message), E5 (no recognizer class),
E7 (vocabulary, punctuation, page items), by the tests above; the help, the settings and the dictated command by the
browser check, 7/7 passed.
Classifiers proposed / approved and added / declined: none in this phase.
API: none in this phase.
Incremental screenshots: phase-01_config.png, phase-01_help.png, phase-01_dictated.png (opened and checked).
Docs: `docs/game/voice-dictation.md` (new), `docs/dictation.md` (deleted, described a file that does not exist) ·
`docs/scripting/plugins.md`, in-app help, `PRIVACY.md`, `deploy/privacy.html`.
Skipped verification: none. Real speech through the browser's recognizer is not automated (owner check at sign-off).

Documentation impact, this phase's files:

- `.ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md`: checked, still accurate: record of a past review.
- `.ai-code-review/20261017-1350-pr160-crafting-helper/findings.md`: checked, still accurate: record of a past review.
- `.ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md`: checked, still accurate: record of a past review.
- `.ai-code-review/20261017-1350-pr160-crafting-helper/review.md`: checked, still accurate: record of a past review.
- `.ai-rules.md`, `.github/copilot-instructions.md`, `CODE_OF_CONDUCT.md`: checked, still accurate: they speak of
  privacy rules, not of the notice's wording.
- `.github/copilot-instructions.md`: checked, still accurate.
- `CODE_OF_CONDUCT.md`: checked, still accurate.
- `deploy/well-known/shattered-archive-hub.md`: checked, still accurate: it links the notice, which keeps its address.
- `docs/copilot/characters.md`, `docs/copilot/README.md`, `docs/game/library-sync.md`, `docs/game/organizations.md`,
  `docs/standards/data-classification.md`, `docs/standards/README.md`: checked, still accurate: "privacy" there is
  about other subjects.
- `docs/copilot/README.md`: checked, still accurate.
- `docs/game/library-sync.md`: checked, still accurate.
- `docs/game/organizations.md`: checked, still accurate.
- `docs/standards/data-classification.md`: checked, still accurate.
- `docs/standards/README.md`: checked, still accurate.
- `docs/standards/edge-cases/privacy-compliance.md`, `docs/standards/edge-cases/README.md`: checked, still accurate:
  classifiers, applied by this plan.
- `docs/standards/edge-cases/README.md`: checked, still accurate.
- `apps/game-client/src/components/` index: checked, still accurate: a help-text change, nothing the code cannot tell.

## Phase 2 — Old engine data is removed from browsers (2026-12-14)
Commands: `pnpm --filter @shatteredarchive/game-client build`; `pnpm typecheck`; `pnpm lint`;
`pnpm --filter @shatteredarchive/game-client test`;
`pnpm test:services:game:client --testPathPatterns "retiredSpeechEngineCleanup" --coverage …`;
`node Shattered-AI/tools/browser-test/voice-dictation-check.mjs`.
Results: build OK · typecheck OK · lint 0 errors, 296 warnings · game-client tests 6127/6127 in 375 suites · coverage
`retiredSpeechEngineCleanup.ts` 100 / 100 / 100 / 100.
Tests added/updated: `retiredSpeechEngineCleanup.test.ts` and `retiredSpeechEngineCleanup.node.test.ts` (new).
Edge cases covered: E2 (no Cache API), E3 (cache delete rejected), E4 (storage throws), E6 (another key survives), R5
(second run), by those tests; removal from a real browser cache by the browser check, 8/8 passed. The same check against
a build with the cache name altered fails its removal line, so it can fail.
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: phase-02_config.png, phase-02_help.png, phase-02_dictated.png.
Docs: `docs/game/voice-dictation.md` (cleanup section, W2 After) · no end-user effect: nothing visible changes.
Skipped verification: none.

Documentation impact, this phase's files:

- `docs/game/plugin-config.md`: checked, still accurate: it describes the plugin settings migrations, which did not change.
- `docs/game/user-account.md`: checked, still accurate: it speaks of the hook's state, not of load-time work.
- `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`: checked, still accurate: a past plan.

## Phase 3 — The library leaves the dependency tree (2026-12-14)
Commands: `pnpm --filter @shatteredarchive/game-client remove @huggingface/transformers`;
`pnpm install --frozen-lockfile`; `node scripts/check-dependency-alerts.mjs … --must-clear tar,sharp,protobufjs`;
`pnpm check:manifests`; build; typecheck; lint; `pnpm test:guards`; game-client tests; browser check.
Results: frozen install OK · lockfile 55 package snapshots removed, none added or changed (no added line in the diff) ·
alert check exit 0, 5 of 110 still open (`glob`, `minimatch`, the dependency item's), 0 stale overrides · manifests OK
(32 projects) · build OK with no `ort-*`, `transformers*`, `onnx` or `.wasm` asset · typecheck OK · lint 0 errors,
296 warnings · guards 321/321 · game-client tests 6127/6127 in 375 suites · browser check 8/8.
Tests added/updated: none (manifest and lockfile only).
Edge cases covered: R1, R2 (alert check), by the commands above.
Remaining mentions of the library or engine, all meant: the cache name in the cleanup module, its tests and doc
section; two tests asserting the old wording is gone; a saved-settings test; the `core-plugins/.annotated` and doc
notes saying why there is no in-page engine; the `.onnx` binary extension in `scripts/check-private-names.mjs`; the
`blob:` comments in the nginx headers (Phase 4).
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: phase-03_config.png, phase-03_help.png, phase-03_dictated.png.
Docs: none · no end-user effect. Documentation impact: nothing to resolve.
Skipped verification: none.

## Phase 4 — The policy stops allowing `blob:` workers (2026-12-14)
Commands: build; typecheck; lint; game-client tests; `pnpm test:guards`; `pnpm check:local-only`; browser check, run
once under the new header and once under the old one.
Results: build OK · typecheck OK · lint 0 errors, 296 warnings · game-client tests 6127/6127 in 375 suites · guards
325/325 · local-only OK · browser check 9/9.
Tests added/updated: `scripts/check-scripting-csp.test.mjs` (new, in `test:guards`). Run against the old policies, 3 of
its 4 cases fail.
Edge cases covered: E8 (a `blob:` worker is refused: `worker-src blocked blob`; under the old header the same line reads
"ran"), by the browser check.
Classifiers proposed / approved and added / declined: none.
API: none (the served header is proven in Phase 5).
Incremental screenshots: phase-04_config.png, phase-04_help.png, phase-04_dictated.png.
Docs: nginx includes index, scripts index · end user: a user script that starts a `blob:` worker stops working; no
document said it could work.
Skipped verification: none.

Documentation impact, this phase's files:

- `docs/copilot/server-api.md`: checked, still accurate: it says the override adds origins to the dev policy, which holds.
- `docs/game/simulacrum-admin.md`: checked, still accurate: it speaks of the origins the override lists.
- `deploy/nginx/` index: checked, still accurate: the override's entry says it must equal the dev file, which holds.

## Phase 5 — Record, deploy locally, verify the whole (2026-12-14)
Commands: `pnpm -r run build`; `pnpm typecheck`; `pnpm lint`; `pnpm test:guards`; `pnpm check:local-only`,
`check:manifests`, `check:private-names`; game-client tests; coverage run; browser check;
`node scripts/check-doc-impact.mjs <this folder>`.
Results: every package builds · typecheck OK · lint 0 errors, 296 warnings (as at baseline) · guards 325/325 · the three
checks OK · game-client tests 6127/6127 in 375 suites (the Phase 4 run: no source file changed after it) · browser check
9/9.
Coverage: with coverage on, the whole suite runs out of its 8 GB heap, so coverage was measured over the 5 suites (53
tests) that exercise the changed files: `retiredSpeechEngineCleanup.ts` 100 / 100 / 100 / 100;
`voice-dictation.plugin.ts` 98.69 / 83.56 / 100 / 99.3. The uncovered lines in the other changed files (the help modal's
other sections, older parts of `usePlugins.ts`, the settings and vocabulary helpers) are not lines this item added.
Screenshots, final showcase (shipped with the PR): showcase_01_config.png, showcase_02_help.png,
showcase_03_dictated.png. Incremental (progress, git-ignored): phase-01 to phase-05.
Docs: the dependency item's plan (amendment A10) and results.

Documentation impact of the whole tree. None of these comes from this item's files:

Unrelated change: the owner's edit of `ShatteredArchive.code-workspace`, which every document below names:

- `.claude/skills/copilot-teach/SKILL.md`
- `.claude/skills/copilot-train/SKILL.md`
- `.claude/skills/implement-plan/SKILL.md`
- `.claude/skills/pr-package/SKILL.md`
- `.claude/skills/pr-review/SKILL.md`
- `.claude/skills/propose-work/SKILL.md`
- `.claude/skills/qdigest/SKILL.md`
- `.claude/skills/qplan/SKILL.md`
- `.claude/skills/qwen/SKILL.md`
- `.claude/skills/report-bug/SKILL.md`
- `.claude/skills/scope-work/SKILL.md`
- `.claude/skills/shattered-plugin/SKILL.md`
- `.claude/skills/tech-debt/SKILL.md`
- `ai-template/plugin-authoring.md`
- `CONTRIBUTING.md`
- `deploy/docker notes.md`
- `DISCLAIMER.md`
- `docs/agent/auth-service.md`
- `docs/agent/README.md`
- `docs/agent/services-map.md`
- `docs/architecture/Emitted Events.md`
- `docs/claude/docker-pinning.md`
- `docs/claude/working-posture.md`
- `docs/context.md`
- `docs/copilot/log-pipeline.md`
- `docs/deploy.md`
- `docs/deploy/repo-setup.md`
- `docs/docker.md`
- `docs/game-client.md`
- `docs/game/gmcp-parity.md`
- `docs/shattered-maps/import-azah.md`
- `docs/standards/javascript.md`
- `docs/standards/scss.md`
- `docs/standards/typescript.md`
- `LICENSING.md`
- `SECURITY.md`
- `SUPPORT.md`

Unrelated change: `2026-12-13_remediate-dependabot-findings` (the map renderer publish recipe), checked there:

- `docs/shattered-maps/continent-layout.md`
- `docs/shattered-maps/world-map-api.md`

- repo root index: unrelated change: the same workspace file.

## Final state (before the local deploy)
Files changed by this item: `voice-dictation.plugin.ts` and `voice-dictation.plugin.test.ts` (new),
`voiceDictationSettings.ts`, `voiceDictationVocabulary.ts`, `advancedSttEngine.ts` (deleted),
`retiredSpeechEngineCleanup.ts` and two tests (new), `hooks/usePlugins.ts`, `ScriptingHelpModal.tsx` and its test;
`apps/game-client/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`; `PRIVACY.md`,
`deploy/privacy.html`; `security-headers-scripting.conf`, `security-headers-scripting-dev.conf`,
`edge-copilot-csp.conf`; `scripts/check-scripting-csp.test.mjs` (new); `docs/game/voice-dictation.md` (new),
`docs/dictation.md` (deleted), `docs/scripting/plugins.md`, `docs/standards/edge-cases/` (DEPS-04) and folder indexes.
In `Shattered-AI`: `tools/browser-test/voice-dictation-check.mjs` (new), its README, and
`speech-engine-upgrade-check.mjs` (deleted).

## Local deploy (2026-12-14, box 5.3, approved by the owner)
Commands: tag both images `pre-speech-removal`; `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml
--profile copilot build game-client nginx`; `up -d --no-deps game-client nginx`; nginx then needed `--force-recreate`
(the first `up` left it on the old image); `nginx -t`.
Proven: `https://game-client.shatteredarchive.dev/` sends a policy with no `worker-src`; a browser on it boots with no
violation and no page error, shows the new help paragraph, and is refused a `blob:` worker; `/privacy` shows the new
Voice Dictation item and "Last updated 14 December 2026". No non-local host was requested; Connect was not clicked and
nothing was signed in. Shot: phase-05_deployed_help.png.
Rollback: re-tag the two `pre-speech-removal` images as `latest` and recreate. The policy files are mounted from the
repo, so rolling the policy back also means reverting them and recreating nginx.
