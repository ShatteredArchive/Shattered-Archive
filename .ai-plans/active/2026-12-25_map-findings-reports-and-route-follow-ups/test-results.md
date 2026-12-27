# Test results: Map findings the client reports, and the route follow-ups

Item: item.md · Plan: tech-plan.md · Date: 2026-12-25 · Branch: enhancement/routing-questing

All commands run through the package scripts (`pnpm --filter <pkg> test`, `--runInBand`); C# through `dotnet test` with a filter or the whole project.

## Baseline

Before Phase 1: the game-client suite, typecheck and lint of the touched folders were green on this branch (the previous item left them green). The C# projects `Server.Dsl.Tests` and `Server.Jobs.Tests` were green.

## Phase 1 — The warm-up setting, metered connections detected (2026-12-25)
Commands: `pnpm exec jest --config ./jest.config.cjs --runInBand --testPathPatterns "route/(connection|routeSettings|routeService)|MapRouteSettings"`, then the full suite (Final state).
Results: typecheck OK · lint OK · tests pass (see Final state) · coverage: `connection.ts` and the new `routeSettings`/`routeService` branches executed.
Tests added/updated: `route/connection.test.ts` (saveData, cellular, none, throwing getter), `route/routeSettings.test.ts` (`warmMap` default true, `warmMapMetered` default false, normalisation), `route/routeService.test.ts` (warm runs or not by the rule, metered allowed), `components/MapRouteSettings.test.tsx` (both toggles render and write the store).
Docs: docs/shattered-maps/route-guide.md · worldmap `.ai-context`.
Skipped verification: none.

## Phase 2 — `route-areas` takes the refused exits (2026-12-25)
Commands: `bash -c 'cd /c/Projects/DSL/Server && timeout 580 dotnet test Server.Dsl.Tests --filter "FullyQualifiedName~WorldMapRouteAreas"'`, client `api.test.ts` and `routeService.test.ts`.
Results: tests pass. Tests added: `WorldMapRouteAreasTests.cs` (a blocked exit changes the areas, a malformed entry and more than 64 entries answer 400, the digest differs), `api.test.ts` (the `blocked` query is sent when not empty), `routeService.test.ts` (newest 64 first, `roomId:DIR`).
API: the deployed local stack answered the discovery checks of `deploy-local.ps1` with 0 failing.
Docs: docs/shattered-maps/world-map-api.md (the `blocked` parameter, both routes) · route-guide.md.
Skipped verification: none.

## Phase 3 — Refresh the route skeleton by changed area (2026-12-25)
Commands: `Server.Dsl.Tests --filter "FullyQualifiedName~WorldMapApi"`, `routeSkeleton.test.ts`, `api.test.ts`.
Results: tests pass. Tests added: index areas carry `rev` (16 hex), `adopt(versionId, revs)` keeps a record whose `rev` is unchanged and drops the others, a site without revs behaves as before.
Docs: world-map-api.md (index `rev`) · route-guide.md.
Skipped verification: none.

## Phase 4 — Map findings: the C# intake, the job and the production pull (2026-12-25)
Commands: `bash -c 'cd /c/Projects/DSL/Server && timeout 580 dotnet test Server.Dsl.Tests'`, `... dotnet test Server.Jobs.Tests`, `powershell C:/Projects/DSL/Server/deploy-local.ps1`.
Results: build OK · `Server.Dsl.Tests` 1884 passed, 0 failed · `Server.Jobs.Tests` 167 passed, 0 failed.
Tests added: `Server.Dsl.Tests/MapExitFindingTests.cs` (validator limits, hash is stable and differs by room, direction and kind, duplicate 409, store failure 503, over 1000 pending 429, export key required and compared in constant time, export reads and deletes only hex keys), `Server.Jobs.Tests/ContributeJobsTests.cs` (the exit job approves and rejects into `exits/`, the production pull skips hashes held locally in any state, a dry run writes nothing, rows are deleted on production only after they are held).
API (local stack, http://localhost:5000, after `deploy-local.ps1`; discovery checks 0 failing):
- `POST /contribute/mapexit` first time -> 200; the same body again -> 409; a bad kind -> 400; another world -> 400.
- `GET /contribute/export/mapexit` with no key configured -> 404; `POST /contribute/export/mapexit/delete` -> 404.
- `POST /contribute/mapdiscovery` with `source: "player"` -> 200, then 409.
The test rows were deleted from the local database afterwards (1 exit finding, 1 discovery).
The export key is a server secret: it was not set in this check, never printed, never put in the repo.
Docs: docs/game/contribute.md (map exit findings, the export routes, `--map-exits`, `--pull-production`, the key) · docs/shattered-maps/discovery.md.
Deviations: A1 in the plan.
Skipped verification: the production pull against a real production URL (production is not deployed; the owner provisions the key). Exercised against a fake store in `ContributeJobsTests`.

## Phase 5 — Map findings: the reporter in the local client (2026-12-25)
Commands: `pnpm exec jest ... --testPathPatterns "worldmap/(report|route|position)|MapRouteSettings|routeWalker"` with `--coverage --collectCoverageFrom=apps/game-client/src/features/worldmap/report/*.ts,...route/learnedExits.ts`; `pnpm --filter @shatteredarchive/shattered-maps-core test`; `node --test scripts/check-local-only.test.mjs`; `node scripts/check-local-only.mjs`.
Results: typecheck OK · lint OK · core 60 suites / 1199 tests pass · `check-local-only.test.mjs` 34 pass · coverage of `report/*.ts` and `learnedExits.ts`: 100% statements and branches.
Tests added: `report/mapFindings.test.ts`, `report/unknownRooms.test.ts`, `report/index.test.ts`, `report/shared.test.ts`, `route/learnedExits.test.ts`, `routeService.test.ts` ("the exits the game refused, kept and reported"), `routeWalker.test.ts` ("a shut way the map shows no door on"), `positionService.test.ts` (the observed room), `routeSettings.test.ts`, `MapRouteSettings.test.tsx`, core `integrate.test.ts` (player source), `scripts/check-local-only.test.mjs` (the fourth feature).
Production proof: a production-mode build (`COPILOT_LOCAL=false MAP_HISTORY_LOCAL=false SIMULACRUM_ADMIN_LOCAL=false`) holds none of `contribute/mapexit`, "Share rooms the map does not know", "Help correct the map", `sa-map-findings`, `shatteredarchive-findings`; `check-local-only.mjs --dist` OK. The local game-client container (rebuilt and redeployed) serves a bundle that holds `sa-map-findings-local-v1` and the toggle labels.
UI: Route options in the local client, warm-up on, metered off, both share switches off.
Incremental screenshots: `phase-05_route-options.png`
Docs: route-guide.md, contribute.md, discovery.md, locating.md, surfaces.md · worldmap `.ai-context`, `position/.ai-context`, `components/.annotated`, core `src/.ai-context`.
Deviations: A2 in the plan.
Skipped verification: none.

## Phase 6 — The quest walks instead of recalling when the map way is shorter (2026-12-25)
Commands: `pnpm exec jest ... --testPathPatterns "features/questing|questWalk"`.
Results: `features/questing` 34 suites / 688 tests pass · typecheck OK · lint OK · the new lines are covered (the uncovered lines left in `questEngine.ts` were uncovered before).
Tests added: `questWalk.test.ts` (`routeLength`), `questEngine.afterPickup.test.ts` ("walking instead of recalling when the map way is shorter": shorter walks; equal or longer recalls; no route; other destination; none; already in the master's room; setting off; no `routeLength`; guide failure; the rule already recalled; a home path that is not plain movement).
Docs: docs/game/quest-tool.md (`walkWhenShorter`) · `questing/.ai-context`.
Deviations: A3. **deferred:** the comparison at the request (`pq start` away from the hall). No live quest run was done on the new build.
Skipped verification: a live quest run (needs the owner's character in the game).

## Final state (2026-12-25)
- `pnpm --filter game-client test`: 496 suites passed, 496 total; 8446 tests passed, 8446 total.
- `pnpm typecheck`: OK. `pnpm exec eslint --max-warnings=0` on worldmap, questing, `MapRouteSettings.tsx` and its test: clean.
- `node scripts/check-private-names.mjs`: OK (1157 names, 3769 files).
- Core: 60 suites / 1199 tests. C#: `Server.Dsl.Tests` 1884, `Server.Jobs.Tests` 167, all passed.
- Deployed: C# to the LOCAL stack only (`deploy-local.ps1`); `game-client` container rebuilt and redeployed. The game-server container and production were not touched.

### Incremental screenshots (progress, git-ignored)
- `screenshots/incremental/phase-05_route-options.png`

### Final showcase screenshots (shipped with the PR)
- `screenshots/showcase/showcase_01_route-options.png`

### Documentation sweep
Updated: docs/shattered-maps/route-guide.md, docs/shattered-maps/world-map-api.md, docs/shattered-maps/discovery.md, docs/shattered-maps/locating.md, docs/shattered-maps/surfaces.md, docs/game/contribute.md, docs/game/quest-tool.md; indexes `apps/game-client/src/features/worldmap/.ai-context`, `apps/game-client/src/features/worldmap/position/.ai-context`, `apps/game-client/src/features/questing/.ai-context`, `apps/game-client/src/components/.annotated`, `services/shattered-maps-core/src/.ai-context`.
End-user documentation: the new settings are in the route options with their own one-line explanations; the two share switches exist in local builds only, so there is no end-user guide to change.

Checked, still accurate:
- docs/game/questbot.md: the retired plugin's account of the older cycle; its header points to quest-tool.md, where the walk-or-recall choice is described.
- scripts/.annotated (and scripts/): the new "Map Findings" entry is a line in the FEATURES list of `check-local-only.mjs`, which the existing entry already says is where a feature is declared.

### Doc-impact findings recorded as checked

The check reads the whole working tree and matches a doc by the bare file name of any changed file, so common names (`client.ts`, `session.ts`, `config.ts`, `shared.ts`, `create.ts`, `connection.ts`, `registry.ts`, `identity.ts`, `schema.ts`, `marker.ts`) and the Dockerfiles of other items match unrelated docs. Each path below was checked, still accurate: the doc is about a different subject than the changes of this item (the route skeleton, map findings, quest hand-in), or the match is another item's change in the same tree. The docs that DO describe this item's behaviour are listed under "Documentation sweep" above and were updated.

Docs:
- .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-after-fix.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-before-fix.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-base.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-before-fix.md
- .ai-code-review/20261017-1350-pr160-crafting-helper/review.md
- .ai-rules.md
- .claude/skills/copilot-teach/SKILL.md
- .claude/skills/copilot-train/SKILL.md
- .claude/skills/implement-plan/SKILL.md
- .claude/skills/pr-package/SKILL.md
- .claude/skills/pr-review/SKILL.md
- .claude/skills/propose-work/SKILL.md
- .claude/skills/qdigest/SKILL.md
- .claude/skills/qplan/SKILL.md
- .claude/skills/qwen/SKILL.md
- .claude/skills/report-bug/SKILL.md
- .claude/skills/scope-work/SKILL.md
- .claude/skills/shattered-plugin/SKILL.md
- .claude/skills/tech-debt/SKILL.md
- .claude/skills/tech-plan/SKILL.md
- .github/copilot-instructions.md
- ai-template/plugin-authoring.md
- apps/auth-server/README.md
- apps/dsl-color-preview/README.md
- apps/dsl-log-preview/README.md
- apps/dsl-log-viewer/README.md
- apps/psd-viewer-client/README.md
- apps/psd-viewer-server/README.md
- CLAUDE.md
- CODE_OF_CONDUCT.md
- CONTRIBUTING.md
- deploy/docker notes.md
- deploy/well-known/shattered-archive-hub.md
- docs/agent/dsl-log-viewer-log-formats.md
- docs/agent/README.md
- docs/architecture/Emitted Events.md
- docs/auth-client.md
- docs/auth-server.md
- docs/claude/ai-indexes-and-completion-gate.md
- docs/claude/dependencies-and-pnpm.md
- docs/claude/docker-pinning.md
- docs/claude/emulator-testing.md
- docs/claude/qwen-delegation.md
- docs/claude/tool-lookup.md
- docs/claude/work-item-workflow.md
- docs/claude/working-posture.md
- docs/command-shortcuts.md
- docs/context.md
- docs/copilot/auditing.md
- docs/copilot/characters.md
- docs/copilot/claude-training.md
- docs/copilot/client.md
- docs/copilot/connection-labels.md
- docs/copilot/exploration.md
- docs/copilot/fight-safety.md
- docs/copilot/hints.md
- docs/copilot/log-pipeline.md
- docs/copilot/models.md
- docs/copilot/needs.md
- docs/copilot/persona-feedback.md
- docs/copilot/README.md
- docs/copilot/server-api.md
- docs/copilot/teacher-loop.md
- docs/copilot/training-scenarios.md
- docs/copilot/trust-and-approval.md
- docs/copilot/world-memory.md
- docs/definitions.md
- docs/deploy/docker-setup.md
- docs/deploy/repo-setup.md
- docs/deploy/ubuntu-setup.md
- docs/docker.md
- docs/dsl-log-viewer/app.md
- docs/dsl-log-viewer/user-guide.md
- docs/game-server.md
- docs/game/chat-panes.md
- docs/game/custom-panels.md
- docs/game/gmcp-parity.md
- docs/game/hidden-input.md
- docs/game/library-sync.md
- docs/game/organizations.md
- docs/game/plugin-config.md
- docs/game/scripting-and-sharing.md
- docs/game/session-logs.md
- docs/game/simulacrum-admin.md
- docs/game/stored-files.md
- docs/game/theme-creator.md
- docs/game/themes.md
- docs/game/user-account.md
- docs/game/user-equipment.md
- docs/game/user-library.md
- docs/game/voice-dictation.md
- docs/github/dependabot-alerts-token.md
- docs/github/github-actions.md
- docs/github/github-signed-commits.md
- docs/mud-builder/commands.md
- docs/scripting/javascript.md
- docs/scripting/lua.md
- docs/scripting/plugins.md
- docs/scripting/python.md
- docs/scripting/script-samples/brewing.md
- docs/scripting/script-samples/crafting.md
- docs/scripting/script-samples/cross-language-globals.md
- docs/scripting/script-samples/damage.md
- docs/scripting/script-samples/legacy-tell-sound.md
- docs/scripting/scripting-summary.md
- docs/scrum-poker-user-guide.md
- docs/scrum-poker.md
- docs/shattered-maps/builder-export.md
- docs/shattered-maps/continent-layout.md
- docs/shattered-maps/import-azah.md
- docs/shattered-maps/legend.md
- docs/shattered-maps/map-backup.md
- docs/shattered-maps/placement-tool-how-to.md
- docs/shattered-maps/placement-tool.md
- docs/shattered-maps/room-popup.md
- docs/shattered-maps/terrain.md
- docs/standards/c.md
- docs/standards/csharp.md
- docs/standards/css.md
- docs/standards/data-classification.md
- docs/standards/edge-cases/admin-tooling.md
- docs/standards/edge-cases/api-response-caching.md
- docs/standards/edge-cases/automation-run-loops.md
- docs/standards/edge-cases/client-session-recording.md
- docs/standards/edge-cases/cloud-synced-user-content.md
- docs/standards/edge-cases/command-templates.md
- docs/standards/edge-cases/connection-lifecycle.md
- docs/standards/edge-cases/expo-native-upgrade.md
- docs/standards/edge-cases/game-data-privacy.md
- docs/standards/edge-cases/game-text-state.md
- docs/standards/edge-cases/hidden-input-fields.md
- docs/standards/edge-cases/live-stream-views.md
- docs/standards/edge-cases/local-only-features.md
- docs/standards/edge-cases/log-extraction-pipelines.md
- docs/standards/edge-cases/log-tailing.md
- docs/standards/edge-cases/map-legend.md
- docs/standards/edge-cases/mobile-screen-insets.md
- docs/standards/edge-cases/moved-projects.md
- docs/standards/edge-cases/optional-services.md
- docs/standards/edge-cases/overlay-layout.md
- docs/standards/edge-cases/privacy-compliance.md
- docs/standards/edge-cases/public-page-seo.md
- docs/standards/edge-cases/push-notifications.md
- docs/standards/edge-cases/react-component-tests.md
- docs/standards/edge-cases/repo-governance.md
- docs/standards/edge-cases/second-window.md
- docs/standards/edge-cases/served-fallback-data.md
- docs/standards/edge-cases/shared-event-bus.md
- docs/standards/edge-cases/shared-workspace-packages.md
- docs/standards/edge-cases/test-environments.md
- docs/standards/edge-cases/theming-dark-mode.md
- docs/standards/edge-cases/unread-indicators.md
- docs/standards/edge-cases/web-archive-crawl.md
- docs/standards/edge-cases/web-to-app-port.md
- docs/standards/edge-cases/work-item-folders.md
- docs/standards/javascript.md
- docs/standards/kotlin.md
- docs/standards/README.md
- docs/standards/scss.md
- docs/standards/swift.md
- docs/styles/style-snippets/right-pane_gourd-left.md
- docs/superpowers/plans/2026-09-14-custom-hud-layout.md
- docs/superpowers/plans/2026-09-17-crafting-orders.md
- docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md
- docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md
- docs/superpowers/specs/2026-09-17-crafting-orders-design.md
- docs/themes/creating-a-theme.md
- docs/themes/gotchas.md
- docs/themes/README.md
- docs/themes/tokens-and-palettes.md
- docs/toolbox/move-vitals.md
- docs/web-client.md
- docs/web-server.md
- LICENSING.md
- PRIVACY.md
- README.md
- SECURITY.md

Indexes (folders whose changed files belong to other items in the tree, or hold nothing this item changed that code cannot tell):
- ./
- apps/game-client/src/features/plugins/
- apps/game-client/src/features/worldmap/fog/
- apps/mud-builder-client/src/api/
- apps/mud-builder-server/src/routes/
- deploy/scripts/
- repo root: unrelated change (`.gitignore`, `jest.config.cjs`, `package.json`, `pnpm-lock.yaml` belong to other items and earlier work in this tree, not to this item; the export-key file ignore of this item is in the DSL repo, not here).

## Change after the first hand-over (2026-12-25)
The owner pointed out that the "Return by recall" wording named Elite only. A Normal quest already recalls and walks the home path after a pickup, so the wording of both settings now says what each decides (Elite return only). No default and no engine behaviour changed (the `walkWhenShorter` default stays on); a first attempt that flipped the default was reverted on the owner's correction.
