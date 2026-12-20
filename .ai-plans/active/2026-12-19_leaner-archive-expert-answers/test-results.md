# Test results: leaner Archive expert answers

Repository under test: `C:/Projects/Shattered-AI` (`feature/Autopilot-and-more` @ 24ca2b3 with uncommitted changes).

## Baseline (2026-12-19)

| Package | Command | Result |
|---|---|---|
| `qwen-cli` | `pnpm --dir qwen-cli test` | 580 tests: 574 passed, 6 skipped, 0 failed |
| `tools/model-bench` | `pnpm --dir tools/model-bench test` | 180 of 180 passed |
| `tools/archive-mcp` | `pnpm --dir tools/archive-mcp test` | 648 of 648 passed |

Before this item, `qwen-cli` and `tools/model-bench` had no uncommitted changes.

## Phase 1 — Format `qwen-cli` and `model-bench` (2026-12-19)

Commands: `pnpm add -D prettier@^3.8.4` in both (resolved 3.10.3, `minimumReleaseAge` unchanged), `format`, `format:check`, `qwen-cli build`, both test suites, `node qwen-cli/build/main.js --help`
Results: build OK (`tsc`) · format check OK in both · tests qwen-cli 574 passed, 6 skipped, 0 failed (same as baseline) · model-bench 180/180 (same) · the built CLI starts
Tests added/updated: none (formatting only)      Edge cases covered: none in this phase
API: none
Incremental screenshots: none
Docs: none (formatting only)
Skipped verification: coverage (no new code)

## Phase 2 — The benchmark sees what a session sees, and a baseline exists (2026-12-19)

Commands: `pnpm --dir tools/model-bench test` · `format:check` · `pnpm --dir tools/archive-mcp test` · `node scripts/throwaway.mjs up` ·
`node src/run.mjs --tier dsl3v3 --route real --toolsets routed --modes tools --models gemma4:12b --repeat 3 --out runs/lean-baseline`
Results: tests model-bench 183/183 · archive-mcp 649/649 · format check OK
Coverage (`node --test --experimental-test-coverage`): the new lines of `run.mjs` (`loadToolCap`, `sourceOf`, `toolSizes`) are executed; the lines of
`main()` are not unit tested and are proven by the run (`run.json` records `toolResultChars: 12288`)
Tests added/updated: `model-bench/test/tool-cap.test.mjs` (the cap is 12,288 with the CLI's marker; source of an answer in both shapes; a new session per
question, the cut and the recorded sizes) · `archive-mcp/test/server.test.mjs` (honesty once per session, again after a cleared memory)
Edge cases covered: E5 (tests), E7 (test against the CLI build), E8 (`run.json`), E9 (see below)
API: none
Docs: `tools/model-bench/.ai-context` · `doc/model-benchmark.md`
Skipped verification: none

### Baseline (answers as before this item)

E9 happened: the local site container was restarted by something outside this work seven minutes into the run, and 8 of the 270 jobs got answers from
the production site. Those 8 were set aside (`results.jsonl.with-production-jobs` keeps the original) and run again against the local site, with
`server.mjs` temporarily put back to its form before Phase 3 and restored afterwards. The figures below are from data of the local site only.

| Measure | Baseline |
|---|---|
| Jobs, failed requests | 270, 0 |
| Accuracy, all | 0.930 (repeats 0.919, 0.933, 0.939) |
| Accuracy, keyed F and P questions (93 jobs) | 0.946 (repeats 0.935, 0.952, 0.952) |
| Accuracy, W questions | 0.922 |
| Answers flagged as invented / over-refused | 12 / 4 |
| Prompt tokens per job | 5,555 |
| Seconds per job / tool calls per job | 9.2 / 1.05 |
| Tool calls, cut by the cap | 283, 17 |
| Characters per call, largest | 4,634, 17,545 |

## Phase 3 — One lean shape that always fits (2026-12-19)

Commands: `pnpm --dir tools/archive-mcp test` · `pnpm --dir tools/model-bench test` · `format:check` · `node tools/archive-mcp/scripts/live-check.mjs --local-only` ·
a size measurement over the 90 questions of tier `dsl3` · `node tools/gates/run.mjs --repo . --all`
Results: tests archive-mcp 660/660 · model-bench 183/183 plus one new route-audit case (6/6 in its file) · live check all passed · gates 0 errors (11
warnings in browser and mobile test scripts not touched here)
Coverage: `runtime.mjs` 100% of lines; in `server.mjs` the uncovered lines belong to tools this item does not change
Sizes (`archive_ask`, one new session per question): median 4,240, 90th percentile 10,479, largest 11,843, none over 12,000; 11 answers shortened, 1 with
facts left out (and says which). Summary shape: largest 5,988
Tests added/updated: `archive-mcp/test/answer-size.test.mjs` (11 cases: fits, too many facts, plan and clarify questions kept, long warnings and errors,
escaped characters, nothing fits, no shape given, lean and summary through the server, common question shapes) · `server.test.mjs` (new shape) ·
`model-bench/test/route-audit.test.mjs` (lean answers)
Edge cases covered: E1, E2, E3, E6 (`answer-size.test.mjs`), E4 (`server.test.mjs`), E5 (Phase 2), E13 (invented names in fixtures), E14 (suites pass)
API: none
Docs: `doc/archive-mcp.md` ("What a tool sends", with the After diagram)
Skipped verification: none

## Phase 4 — Compare one answer with summary-then-detail, and keep one (2026-12-19)

All runs: `gemma4:12b` on the throwaway server, tier `dsl3v3`, `--route real --toolsets routed --modes tools`, data of the local site only.

| Measure (3 seeds, 270 jobs) | Before | Lean | Summary |
|---|---|---|---|
| Accuracy, all | 0.930 | 0.926 | 0.913 |
| Accuracy, keyed F and P (93 jobs) | 0.946 | 0.925 | 0.919 |
| Accuracy, W questions | 0.922 | 0.926 | 0.910 |
| Answers flagged as invented / over-refused | 12 / 4 | 10 / 4 | 14 / 1 |
| Failed requests | 0 | 0 | 1 |
| Tool results cut / calls | 17 / 283 | 0 / 291 | 0 / 283 |
| Characters per call | 4,634 | 3,525 | 3,368 |
| Prompt tokens per job / seconds per job | 5,555 / 9.2 | 5,381 / 8.7 | 5,243 / 8.9 |

Summary is lower than lean on accuracy and has more invented answers, so it was removed.

The keyed gap between lean and before came from one question (F03): two replies left out the number although the model made the same calls and the
stored tool results were the same. The one input difference found is the shortened description of `archive_ask`. To settle it, the 31 keyed questions
were run with three more seeds (186 jobs per shape, seeds 1 to 6):

| Measure (6 seeds, 186 jobs) | Before | Lean |
|---|---|---|
| Accuracy, keyed | 0.933 | 0.935 |
| Answers flagged as invented / over-refused | 10 / 1 | 6 / 2 |
| Tool results cut | 8 | 0 |
| Prompt tokens per job | 6,001 | 5,820 |

A first lean run, with the honesty rules before the facts and the old unrouted hint, was replaced (A5): it scored 0.930 on the keyed questions and made
more tool calls (1.19 per question against 1.05).

Reading of the goal: keyed accuracy is level and no answer is cut. Prompt tokens per question fell by about 3%, much less than the 25% drop in
characters per call, because the fixed part of a request (the prompt and the tool schemas) is most of it.

Commands after removing the summary option: all three test suites, both format checks, live check, gates
Results: archive-mcp 659/659 · model-bench 184/184 · qwen-cli 574 passed, 6 skipped, 0 failed (build OK) · format checks OK · live check all passed ·
gates 0 errors
Edge cases covered: E9 (source recorded per call, all local), E10 (throwaway server on 41435, site on localhost), E11 (runs resumed by key; one folder
per variant), E12 (one model loaded)
Docs: `doc/model-benchmark.md` (comparison table)


## Phase 5 — End to end, documentation and deploy (2026-12-19)

Commands: `pnpm --dir qwen-cli build` · `node scripts/cli-e2e.mjs --models gemma4:12b --ids <the 17 questions over the cap before> --out runs/e2e-lean` ·
`scripts/tooling-page.mjs --write` · `scripts/ai-experts.mjs --write` · `scripts/lint-experts.mjs` · `docker compose -f docker-compose.cuda.yml build archive_data` ·
all three test suites · format checks · `live-check.mjs --local-only` · `tools/gates/run.mjs --repo . --all`
Results: end to end 17/17 answered through the real CLI, mean accuracy 0.961, no invented answers, 21 archive calls, largest 11,858, none over 12,288 ·
tests archive-mcp 664/664 · model-bench 184/184 · qwen-cli 574 passed, 6 skipped, 0 failed · format checks OK · expert lint passed · live check all passed ·
gates 0 errors (11 warnings in browser and mobile test scripts not touched here) · `archive_data` image built, its server loads, not started
Coverage: `fitJson` fully executed; `runtime.mjs` 100% of lines; the uncovered lines of `server.mjs` belong to tools this item does not change

A7: the lookup tools that run no expert were over the limit (`archive_abilities` 20,051, `archive_expert` 18,956, `archive_search_items` 14,440) and
now measure at most 11,640. The seven benchmark questions that call them were run again (`runs/lookup-compact`, 21 jobs): accuracy 1.000 (1.000 with the
lean shape before this change, 0.952 before the item), none invented, none cut. The end-to-end run was made before A7; its one lookup call was small.

Tests added/updated: `answer-size.test.mjs` (fitting a lookup answer: unchanged, long texts shortened, rows left out and counted, no list, the tools
through the server)
Docs: `doc/archive-mcp.md` · `doc/model-benchmark.md` · `.memory/README.md` · `.claude/skills/create-expert/SKILL.md` · `doc/qwen-cli.md` checked, still
accurate: it does not describe the answer shape · no end-user document: no user-visible effect in the ShatteredArchive web apps
Skipped verification: none

## Final state

Changed in `C:/Projects/Shattered-AI` for this item, uncommitted: `tools/archive-mcp` (`src/server.mjs`, `src/runtime.mjs`, `test/server.test.mjs`, new
`test/answer-size.test.mjs`) · `tools/model-bench` (`src/run.mjs`, `src/archive.mjs`, `src/route-audit.mjs`, new `test/tool-cap.test.mjs`,
`test/route-audit.test.mjs`, `.ai-context`, prettier config and formatting) · `qwen-cli` (prettier config and formatting only) · `doc/archive-mcp.md`,
`doc/model-benchmark.md`, `.memory/README.md`, `.claude/skills/create-expert/SKILL.md`. No UI, no screenshots.

## Documentation impact in ShatteredArchive

This item changes no file of this repository outside its own folder. The findings below come from other work items' uncommitted changes.

- .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md — unrelated change: another work item (this item changes no file of this repository)
- .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md — unrelated change: another work item (this item changes no file of this repository)
- .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/copilot-train/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/implement-plan/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/pr-package/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/pr-review/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/propose-work/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/report-bug/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/scope-work/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/shattered-plugin/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/tech-debt/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .claude/skills/tech-plan/SKILL.md — unrelated change: another work item (this item changes no file of this repository)
- .github/copilot-instructions.md — unrelated change: another work item (this item changes no file of this repository)
- ai-template/plugin-authoring.md — unrelated change: another work item (this item changes no file of this repository)
- apps/auth-server/README.md — unrelated change: another work item (this item changes no file of this repository)
- apps/dsl-log-preview/README.md — unrelated change: another work item (this item changes no file of this repository)
- apps/psd-viewer-server/README.md — unrelated change: another work item (this item changes no file of this repository)
- CLAUDE.md — unrelated change: another work item (this item changes no file of this repository)
- CONTRIBUTING.md — unrelated change: another work item (this item changes no file of this repository)
- DISCLAIMER.md — unrelated change: another work item (this item changes no file of this repository)
- docs/agent/auth-service.md — unrelated change: another work item (this item changes no file of this repository)
- docs/agent/services-map.md — unrelated change: another work item (this item changes no file of this repository)
- docs/auth-client.md — unrelated change: another work item (this item changes no file of this repository)
- docs/auth-server.md — unrelated change: another work item (this item changes no file of this repository)
- docs/claude/emulator-testing.md — unrelated change: another work item (this item changes no file of this repository)
- docs/claude/tool-lookup.md — unrelated change: another work item (this item changes no file of this repository)
- docs/claude/work-item-workflow.md — unrelated change: another work item (this item changes no file of this repository)
- docs/claude/working-posture.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/characters.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/claude-training.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/client.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/connection-labels.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/hints.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/log-pipeline.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/models.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/persona-feedback.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/README.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/server-api.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/teacher-loop.md — unrelated change: another work item (this item changes no file of this repository)
- docs/copilot/training-scenarios.md — unrelated change: another work item (this item changes no file of this repository)
- docs/docker.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game-client.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game/autopilot.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game/chat-panes.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game/emergency-stop.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game/plugin-config.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game/questbot.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game/session-logs.md — unrelated change: another work item (this item changes no file of this repository)
- docs/game/simulacrum-admin.md — unrelated change: another work item (this item changes no file of this repository)
- docs/mud-builder/README.md — unrelated change: another work item (this item changes no file of this repository)
- docs/scripting/plugins.md — unrelated change: another work item (this item changes no file of this repository)
- docs/scripting/script-samples/legacy-tell-sound.md — unrelated change: another work item (this item changes no file of this repository)
- docs/scrum-poker.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/app.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/builder-export.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/continent-layout.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/discovery.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/import-azah.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/legend.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/locating.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/log-audit.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/placement-tool-how-to.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/placement-tool.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/room-popup.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/schema.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/surfaces.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/terrain.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/verification.md — unrelated change: another work item (this item changes no file of this repository)
- docs/shattered-maps/worlds.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/csharp.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/admin-tooling.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/automation-run-loops.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/dependency-remediation.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/expo-native-upgrade.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/game-data-privacy.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/live-stream-views.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/local-stored-assets.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/mobile-screen-insets.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/moved-projects.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/public-page-content.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/public-page-seo.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/search-filters.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/theming-dark-mode.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/web-archive-crawl.md — unrelated change: another work item (this item changes no file of this repository)
- docs/standards/edge-cases/work-item-folders.md — unrelated change: another work item (this item changes no file of this repository)
- docs/superpowers/plans/2026-09-14-custom-hud-layout.md — unrelated change: another work item (this item changes no file of this repository)
- docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md — unrelated change: another work item (this item changes no file of this repository)
- docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md — unrelated change: another work item (this item changes no file of this repository)
- docs/superpowers/specs/2026-09-17-crafting-orders-design.md — unrelated change: another work item (this item changes no file of this repository)
- docs/web-server.md — unrelated change: another work item (this item changes no file of this repository)
- PRIVACY.md — unrelated change: another work item (this item changes no file of this repository)
- README.md — unrelated change: another work item (this item changes no file of this repository)
