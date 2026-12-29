# Test results

## Baseline (2026-12-28, bd045d33 plus the owner's uncommitted quest changes)
- shattered-maps-core: build OK, tests 1279/1279
- game-client: tests 8843/8843, `tsc --noEmit` OK
- shattered-maps-server: tests 610/610, typecheck OK
- shattered-maps-client: tests 1205/1205, typecheck OK
- DSL repo: Server.Dsl.Tests 1884/1884, Server.Jobs.Tests 174/174

## Documentation impact, Phase 1
None of the documents below mentions `mine/shared.ts` or its exports (searched each); they name another `shared.ts`, or a file the owner's quest work changed.
- .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md: unrelated change: matches another file named shared.ts
- .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md: unrelated change: matches another file named shared.ts
- .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md: unrelated change: matches another file named shared.ts
- .ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md: unrelated change: matches another file named shared.ts
- .ai-code-review/20261017-1350-pr160-crafting-helper/review.md: unrelated change: matches another file named shared.ts
- .claude/skills/qplan/SKILL.md: unrelated change: matches another file named shared.ts
- .claude/skills/shattered-plugin/SKILL.md: unrelated change: matches another file named shared.ts
- .github/copilot-instructions.md: unrelated change: matches another file named shared.ts
- ai-template/plugin-authoring.md: unrelated change: matches another file named shared.ts
- CLAUDE.md: unrelated change: matches another file named shared.ts
- deploy/well-known/shattered-archive-hub.md: unrelated change: matches another file named shared.ts
- docs/agent/auth-service.md: unrelated change: matches another file named shared.ts
- docs/agent/README.md: unrelated change: matches another file named shared.ts
- docs/agent/services-map.md: unrelated change: matches another file named shared.ts
- docs/auth-server.md: unrelated change: matches another file named shared.ts
- docs/copilot/client.md: unrelated change: matches another file named shared.ts
- docs/copilot/fight-safety.md: unrelated change: matches another file named shared.ts
- docs/copilot/models.md: unrelated change: matches another file named shared.ts
- docs/copilot/README.md: unrelated change: matches another file named shared.ts
- docs/copilot/server-api.md: unrelated change: matches another file named shared.ts
- docs/copilot/teacher-loop.md: unrelated change: matches another file named shared.ts
- docs/copilot/world-memory.md: unrelated change: matches another file named shared.ts
- docs/deploy.md: unrelated change: matches another file named shared.ts
- docs/dsl-log-viewer/app.md: unrelated change: matches another file named shared.ts
- docs/game-client.md: unrelated change: owner quest work (shared.ts, useWorldMap.ts) plus another shared.ts
- docs/game/autopilot.md: unrelated change: matches another file named shared.ts
- docs/game/contribute.md: unrelated change: matches another file named shared.ts
- docs/game/emergency-stop.md: unrelated change: owner quest work (questEngine.ts) plus another shared.ts
- docs/game/hidden-input.md: unrelated change: matches another file named shared.ts
- docs/game/opponent-card.md: unrelated change: matches another file named shared.ts
- docs/game/organizations.md: unrelated change: matches another file named shared.ts
- docs/game/plugin-config.md: unrelated change: matches another file named shared.ts
- docs/game/questbot.md: unrelated change: owner quest work (questWalk.ts, questEngine.ts, questHomes.ts, questMaster.ts) plus another shared.ts
- docs/game/scripting-and-sharing.md: unrelated change: matches another file named shared.ts
- docs/game/session-logs.md: unrelated change: matches another file named shared.ts
- docs/game/simulacrum-admin.md: unrelated change: matches another file named shared.ts
- docs/game/stored-files.md: unrelated change: matches another file named shared.ts
- docs/game/terminal-wrapping.md: unrelated change: matches another file named shared.ts
- docs/game/theme-creator.md: unrelated change: matches another file named shared.ts
- docs/game/user-library.md: unrelated change: matches another file named shared.ts
- docs/game/voice-dictation.md: unrelated change: matches another file named shared.ts
- docs/mud-builder/README.md: unrelated change: matches another file named shared.ts
- docs/ports.md: unrelated change: matches another file named shared.ts
- docs/scripting/javascript.md: unrelated change: matches another file named shared.ts
- docs/scripting/script-samples/cross-language-globals.md: unrelated change: matches another file named shared.ts
- docs/scripting/script-samples/legacy-tell-sound.md: unrelated change: matches another file named shared.ts
- docs/scripting/scripting-summary.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/app.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/builder-export.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/builder-layout.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/continent-layout.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/legend.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/locating.md: unrelated change: owner quest work (questWalk.ts, shared.ts) plus another shared.ts
- docs/shattered-maps/map-editor-server.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/room-images-trials.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/room-popup.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/room-video-trials.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/route-guide.md: unrelated change: owner quest work (questWalk.ts, questEngine.ts, shared.ts, questMaster.ts, useWorldMap.ts) plus another shared.ts
- docs/shattered-maps/schema.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/surfaces.md: unrelated change: owner quest work (shared.ts, useWorldMap.ts) plus another shared.ts
- docs/shattered-maps/user-guide.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/verification.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/world-map-api.md: unrelated change: matches another file named shared.ts
- docs/shattered-maps/worlds.md: unrelated change: owner quest work (shared.ts, useWorldMap.ts) plus another shared.ts
- docs/standards/csharp.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/client-session-recording.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/cloud-synced-user-content.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/command-templates.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/game-text-state.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/local-only-features.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/map-legend.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/overlay-layout.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/persisted-settings-and-defaults.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/public-page-seo.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/react-component-tests.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/README.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/shared-event-bus.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/shared-workspace-packages.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/theming-dark-mode.md: unrelated change: matches another file named shared.ts
- docs/standards/edge-cases/web-to-app-port.md: unrelated change: matches another file named shared.ts
- docs/standards/javascript.md: unrelated change: matches another file named shared.ts
- docs/superpowers/plans/2026-09-14-custom-hud-layout.md: unrelated change: matches another file named shared.ts
- docs/superpowers/plans/2026-09-17-crafting-orders.md: unrelated change: matches another file named shared.ts
- docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md: unrelated change: matches another file named shared.ts
- docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md: unrelated change: matches another file named shared.ts
- docs/themes/creating-a-theme.md: unrelated change: matches another file named shared.ts
- docs/themes/gotchas.md: unrelated change: matches another file named shared.ts
- docs/themes/tokens-and-palettes.md: unrelated change: matches another file named shared.ts
- PRIVACY.md: unrelated change: matches another file named shared.ts
- README.md: unrelated change: matches another file named shared.ts
- apps/game-client/src/: unrelated change: owner quest work
- apps/game-client/src/features/worldmap/: unrelated change: owner quest work (useWorldMap.ts, route/questMaster.ts)

## Phase 1 — Own-portal store (2026-12-28)
Commands: pnpm --filter @shatteredarchive/game-client test --coverage --collectCoverageFrom=<portalStore.ts, shared.ts> · pnpm exec eslint <4 changed files> · pnpm exec tsc -p apps/game-client/tsconfig.json --noEmit
Results: build: no separate build step run (type-check covers it) · typecheck OK · lint OK · tests 8875/8875 · coverage portalStore.ts 100/100/100, shared.ts 100/100/100
Tests added/updated: mine/portalStore.test.ts (new), mine/shared.test.ts (one case)
Edge cases covered: E1 (portalCommand cases and refused stored command), E2 (duplicate), E3 (own room, empty), E4 (damaged record kept and warned once), E5 (two worlds); plus storage failures and an add that fails outright
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: mine/.ai-context updated · no user-visible effect yet (nothing reads the store)
Skipped verification: none
Note: two quest test suites (questEngine.approach, questWalk) failed during earlier runs while the owner was editing those files; both pass in the final run.

## Phase 2 — The router uses own portals (2026-12-28)
Commands: pnpm --filter @shatteredarchive/game-client test · focused jest (--runInBand --testPathPatterns) with coverage · pnpm exec eslint <changed files> · pnpm exec tsc -p apps/game-client/tsconfig.json --noEmit
Results: build: type-check covers it · typecheck OK · lint OK · tests 8892/8892 (one overlay case added afterwards, its suite 6/6) · coverage portalOverlay.ts, layeredApi.ts 100%; routeService.ts, routeSkeleton.ts, routeGraph.ts 99%+ lines
Tests added/updated: portalOverlay.test.ts (new), routeService.test.ts, routeSkeleton.test.ts, layeredApi.test.ts, useWorldMap.test.tsx
Edge cases covered: E6 (destination gone), E7 (added/removed while held; own-room areas read again), E9 (long-way areas only; nothing of a portal sent), E10, E11 (overlay replaces a switched-off exit), E13 (refused exit stays refused); MAPID-24/26
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: docs/shattered-maps/route-guide.md (own portals, W1 After), worldmap/.ai-context, mine/.ai-context · no screen yet, so no end-user doc
Skipped verification: none
- docs/shattered-maps/finding-and-browsing.md: checked, still accurate: own rooms are still added to the first search page only
- docs/shattered-maps/walk-replay.md: checked, still accurate: it describes routeGraphOfMap in core, not this file

## Phase 3 — A portal that does not work is left out (2026-12-28)
Commands: pnpm --filter @shatteredarchive/game-client test · focused jest (--runInBand --testPathPatterns) with coverage · pnpm exec eslint <changed files> · pnpm exec tsc -p apps/game-client/tsconfig.json --noEmit
Results: typecheck OK · lint OK · tests 8906/8906 · coverage portalOverlay.ts 100%, routeService.ts and routeWalker.ts 99%+ lines
Tests added/updated: routeService.test.ts, routeWalker.test.ts, portalOverlay.test.ts
Edge cases covered: E8 (nothing moves, refused, lands elsewhere; sent once), E15 (repeated room print ignored), E16 (stop and disconnect); MAPID-25
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: route-guide.md (failed portals, W1 After), locating.md, mine/.ai-context
Skipped verification: a live walk through a real portal (none is published yet; waits on Phase 4 screen or published portals)

## Phase 4 — "My portals" in the map window (2026-12-28, not signed off)
Commands: pnpm --filter @shatteredarchive/game-client test · focused jest (--runInBand) with coverage · pnpm exec eslint <changed files> · pnpm exec tsc -p apps/game-client/tsconfig.json --noEmit
Results: typecheck OK · lint OK · tests 8920/8920 · coverage MapPortalsPanel.tsx and AddRoomPanel.tsx 100%
Tests added/updated: MapPortalsPanel.test.tsx (new), WorldMapWindow.test.tsx, AddRoomPanel.test.tsx
Edge cases covered: E12 (panel text), E18 (adding sends nothing), E30 (Escape order, focus back to the command input), E32. E29 and E31 wait on the screenshots
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none yet (deferred, see 4.6)
Docs: user-guide.md, surfaces.md (W2), route-guide.md, MapHelp.tsx, components/.annotated
Skipped verification: none skipped; screenshots outstanding

## Phase 5 — Shared map server: who added what, and deleting it (2026-12-28, not signed off)
Commands: pnpm --filter @shatteredarchive/shattered-maps-server test / typecheck · pnpm exec eslint apps/shattered-maps-server/src
Results: typecheck OK · lint OK · tests 623/623 · coverage authors.ts, map-routes.ts, map-store.ts, permissions.ts 100%
Edge cases covered: E14, E19, E20, E21, E22, E24, E25 (server half); E23 by authors.test.ts
API: not run (5.7 deferred until the dev-stack server is rebuilt)
Docs: map-editor-server.md, src/.annotated
None of the documents below mentions the changed server files; they name other files of the same name:
- CONTRIBUTING.md: unrelated change: matches another file name
- DISCLAIMER.md: unrelated change: matches another file name
- docs/github/dependabot-alerts-token.md: unrelated change: matches another file name
- docs/scrum-poker.md: unrelated change: matches another file name
- docs/standards/edge-cases/expo-native-upgrade.md: unrelated change: matches another file name
- docs/standards/edge-cases/privacy-compliance.md: unrelated change: matches another file name
- docs/standards/typescript.md: unrelated change: matches another file name

## Phase 4 amendment A1 — "Add fixture…" popup (2026-12-28)
Commands: game-client full suite through its package script, tsc --noEmit, eslint on changed files, focused jest with coverage, verify-scss-tokens.mjs, theme node tests, check-doc-impact.mjs
Results: tests 8932/8932 (518 suites); two popup tests added afterwards, focused run 13/13 · typecheck OK · lint OK · coverage MapFixtureModal.tsx 100% lines and branches · scss tokens OK (69 files) · theme tests 21/21
Tests added/updated: MapFixtureModal.test.tsx (new), MapPortalsPanel.test.tsx (list only), WorldMapWindow.test.tsx (fixtures block), portalStore.test.ts (update)
Edge cases covered: no new catalog classifiers
API: none
Incremental screenshots: none. deferred: the running game-client container predates the popup; waits on the owner rebuilding it (with 4.6, includes the light-theme check of the popup)
Docs: docs/shattered-maps/{user-guide,surfaces,route-guide}.md, MapHelp.tsx, components/.annotated, styles/.annotated

## Phase 6 — Portals and delete in the map editor (2026-12-28, not signed off)
Commands: shattered-maps-client test --coverage, typecheck, eslint apps/shattered-maps-client/src, verify-scss-tokens.mjs, check-doc-impact.mjs
Results: tests 1233/1233 (59 suites) · typecheck OK · lint OK · coverage create.ts, mapPatch.ts, draft.ts, permissions.ts, serviceClient.ts, serviceState.tsx, store.ts, CreatePanel.tsx 100%; remove.ts 100% lines, one defensive branch (a link with no room title); EntryButtons.tsx one unreachable branch (the switch is only offered in the state it can change)
Tests added/updated: remove.test.ts, create.test.ts, store.test.ts, EntryButtons.test.tsx, RoomPanel.test.tsx, mapPatch.test.ts, draft.test.ts, serviceClient.test.ts, serviceState.test.tsx, testing/serviceFakes.ts
Edge cases covered: E11 (switch off keeps the entry), E12 (hint text in CreatePanel), E25 (flags closed by the server, Phase 5), E26 (draft versions 2 and 3)
API: none new (GET map/mine is Phase 5, live check still open as 5.7)
Incremental screenshots: none. deferred: 6.8 waits on the owner rebuilding the map editor and game client containers
Docs: docs/shattered-maps/user-guide.md (Portals, Deleting what you added), schema.md; .ai-context / .annotated in shattered-maps-client

## Documentation impact, Phase 6
The 68 hits below come from the file names create.ts and remove.ts. A search of each for create.ts, remove.ts or their paths found no reference to these modules.
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-after-fix.md : unrelated change: this item, name match only
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-before-fix.md : unrelated change: this item, name match only
- .ai-rules.md : unrelated change: this item, name match only
- .claude/skills/copilot-teach/SKILL.md : unrelated change: this item, name match only
- .claude/skills/copilot-train/SKILL.md : unrelated change: this item, name match only
- .claude/skills/implement-plan/SKILL.md : unrelated change: this item, name match only
- .claude/skills/pr-package/SKILL.md : unrelated change: this item, name match only
- .claude/skills/pr-review/SKILL.md : unrelated change: this item, name match only
- .claude/skills/propose-work/SKILL.md : unrelated change: this item, name match only
- .claude/skills/report-bug/SKILL.md : unrelated change: this item, name match only
- .claude/skills/scope-work/SKILL.md : unrelated change: this item, name match only
- .claude/skills/tech-debt/SKILL.md : unrelated change: this item, name match only
- .claude/skills/tech-plan/SKILL.md : unrelated change: this item, name match only
- apps/auth-server/README.md : unrelated change: this item, name match only
- apps/dsl-color-preview/README.md : unrelated change: this item, name match only
- CODE_OF_CONDUCT.md : unrelated change: this item, name match only
- deploy/docker notes.md : unrelated change: this item, name match only
- docs/agent/dsl-log-viewer-log-formats.md : unrelated change: this item, name match only
- docs/architecture/Emitted Events.md : unrelated change: this item, name match only
- docs/auth-client.md : unrelated change: this item, name match only
- docs/claude/dependencies-and-pnpm.md : unrelated change: this item, name match only
- docs/claude/docker-pinning.md : unrelated change: this item, name match only
- docs/claude/emulator-testing.md : unrelated change: this item, name match only
- docs/claude/work-item-workflow.md : unrelated change: this item, name match only
- docs/context.md : unrelated change: this item, name match only
- docs/copilot/auditing.md : unrelated change: this item, name match only
- docs/copilot/characters.md : unrelated change: this item, name match only
- docs/copilot/claude-training.md : unrelated change: this item, name match only
- docs/copilot/hints.md : unrelated change: this item, name match only
- docs/copilot/log-pipeline.md : unrelated change: this item, name match only
- docs/copilot/training-scenarios.md : unrelated change: this item, name match only
- docs/copilot/trust-and-approval.md : unrelated change: this item, name match only
- docs/deploy/repo-setup.md : unrelated change: this item, name match only
- docs/docker.md : unrelated change: this item, name match only
- docs/game/chat-panes.md : unrelated change: this item, name match only
- docs/game/custom-panels.md : unrelated change: this item, name match only
- docs/game/gmcp-parity.md : unrelated change: this item, name match only
- docs/game/library-sync.md : unrelated change: this item, name match only
- docs/game/user-account.md : unrelated change: this item, name match only
- docs/game/user-equipment.md : unrelated change: this item, name match only
- docs/github/github-signed-commits.md : unrelated change: this item, name match only
- docs/mud-builder/commands.md : unrelated change: this item, name match only
- docs/scripting/plugins.md : unrelated change: this item, name match only
- docs/scripting/script-samples/damage.md : unrelated change: this item, name match only
- docs/scrum-poker-user-guide.md : unrelated change: this item, name match only
- docs/shattered-maps/import-azah.md : unrelated change: this item, name match only
- docs/shattered-maps/log-audit.md : unrelated change: this item, name match only
- docs/shattered-maps/map-backup.md : unrelated change: this item, name match only
- docs/shattered-maps/map-layout.md : unrelated change: this item, name match only
- docs/standards/data-classification.md : unrelated change: this item, name match only
- docs/standards/edge-cases/ansi-color-handling.md : unrelated change: this item, name match only
- docs/standards/edge-cases/automation-run-loops.md : unrelated change: this item, name match only
- docs/standards/edge-cases/dependency-remediation.md : unrelated change: this item, name match only
- docs/standards/edge-cases/live-stream-views.md : unrelated change: this item, name match only
- docs/standards/edge-cases/log-tailing.md : unrelated change: this item, name match only
- docs/standards/edge-cases/pointer-interaction.md : unrelated change: this item, name match only
- docs/standards/edge-cases/repo-governance.md : unrelated change: this item, name match only
- docs/standards/edge-cases/retiring-features.md : unrelated change: this item, name match only
- docs/standards/edge-cases/search-filters.md : unrelated change: this item, name match only
- docs/standards/edge-cases/second-window.md : unrelated change: this item, name match only
- docs/standards/edge-cases/service-permission-gates.md : unrelated change: this item, name match only
- docs/standards/edge-cases/terminal-write-path.md : unrelated change: this item, name match only
- docs/standards/edge-cases/web-archive-crawl.md : unrelated change: this item, name match only
- docs/standards/README.md : unrelated change: this item, name match only
- docs/styles/style-snippets/left-pane_gourd-right.md : unrelated change: this item, name match only
- docs/styles/style-snippets/remove-chat-pill-bar.md : unrelated change: this item, name match only
- docs/styles/style-snippets/right-pane_gourd-left.md : unrelated change: this item, name match only
- docs/superpowers/specs/2026-09-17-crafting-orders-design.md : unrelated change: this item, name match only

## Phase 7 — Named routes on the device (2026-12-28, not signed off)
Results: core 1303/1303 · game client focused (routeService, NamedRoutesPanel) 151/151 and WorldMapWindow 140/140 · typecheck OK · lint 0 errors.
Deferred: none beyond the showcase shots of Phase 14.

## Phase 8 — Production intake, DSL repo (2026-12-28, not signed off)
Results: DSL Server.Dsl.Tests 1906/1906. Live check: see "Live checks" below.

## Phase 9 — The sync job (2026-12-28, not signed off)
Results: Server.Jobs.Tests 187/187. Live check: see "Live checks" below.

## Phase 10 — Review and publish on the map editor server (2026-12-28, not signed off)
Results: core 1316/1316 and build OK · maps server 648/648 and typecheck OK. Accepting and publishing on the dev stack is not run: the dev server publishes into the
owner's DSL map folders, so test content would land in real map data. Covered by submission-routes, publisher and map-store tests.

## Phase 11 — Review screen (2026-12-28, not signed off)
Results: maps client 1247/1247 before the last added case, SubmissionQueue 15/15 · typecheck OK.

## Phase 12 — Send for review and published routes, game client (2026-12-28, not signed off)
Results: api, layeredApi, cloudSync, NamedRoutesPanel, WorldMapWindow, SubmitPanel, submit suites pass · typecheck OK · lint 0 errors.
Docs: user-guide.md, surfaces.md, MapHelp.tsx, PRIVACY.md.

## Phase 13 — Quest ports by the map (2026-12-28, not signed off)
Results: questing and questbot suites 910/910, then questEngine.ports 9/9 · typecheck OK · lint OK. The arrival table is empty, so behaviour in the running client is unchanged (A2).
Docs: docs/game/questbot.md.

## Documentation impact, Phases 7-13
These only share a generic file name (config.ts, submissions.ts, submission.ts) with a changed file:
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-base.md : unrelated change: this item, name match only
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-before-fix.md : unrelated change: this item, name match only
- .claude/skills/qwen/SKILL.md : unrelated change: this item, name match only
- apps/dsl-log-viewer/README.md : unrelated change: this item, name match only
- docs/claude/ai-indexes-and-completion-gate.md : unrelated change: this item, name match only
- docs/claude/qwen-delegation.md : unrelated change: this item, name match only
- docs/claude/tool-lookup.md : unrelated change: this item, name match only
- docs/claude/working-posture.md : unrelated change: this item, name match only
- docs/command-shortcuts.md : unrelated change: this item, name match only
- docs/copilot/exploration.md : unrelated change: this item, name match only
- docs/deploy/docker-setup.md : unrelated change: this item, name match only
- docs/game-server.md : unrelated change: this item, name match only
- docs/scripting/script-samples/brewing.md : unrelated change: this item, name match only
- docs/shattered-maps/discovery.md : unrelated change: this item, name match only
- docs/standards/edge-cases/moved-projects.md : unrelated change: this item, name match only
- docs/standards/edge-cases/optional-services.md : unrelated change: this item, name match only
- docs/standards/edge-cases/test-environments.md : unrelated change: this item, name match only
- docs/standards/kotlin.md : unrelated change: this item, name match only
- docs/standards/scss.md : unrelated change: this item, name match only
- docs/standards/swift.md : unrelated change: this item, name match only
- docs/web-server.md : unrelated change: this item, name match only

## Live checks (2026-12-28, local dev stack)
Rebuilt: game client, maps server, maps client; C# site via deploy-local.ps1.
API: anonymous list and post 401; export 404 unconfigured, 401 without or with a wrong key, 200 with a temporary key (removed afterwards); routes 200; maps queue and map/mine anonymous 401.
End to end: signed in with the registered local test account, sent one portal (POST 200, shown Waiting); job wrote 1 to the inbox; the maps server's reader accepted the file; a rejection written with the server's outcome writer; job sent 1; the client shows Not accepted with the reason.
Not run: accept and publish (would write test content into the owner's map folders), anything needing a maps-server role.

Incremental screenshots (git-ignored): phase-02_route-through-portal, phase-04_fixture-popup, phase-04_fixture-added, phase-04_my-portals, phase-06_editor-portal, phase-06_delete, phase-07_named-routes, phase-11_queue, phase-11_diff, phase-12_send, phase-12_send-signed-out, phase-12_status, phase-12_status-answered
Final showcase screenshots: showcase_01_my-portals, showcase_02_route-through-portal, showcase_03_editor-portal (scripted answers), showcase_04_send-and-status, showcase_05_review-queue (scripted answers)

## Full run (2026-12-28)
Suites: maps core 1316/1316; maps server 648/648; maps client 1248/1248; game client 525 suites, 8999/8999. Typecheck: game client and the three maps packages clean (tsc --noEmit). Lint of changed files: 0 errors, 3 warnings.
After the run: SubmitPanel tests extended to 17/17 (lines 100%, branches 98%).
DSL, run earlier: Server.Dsl.Tests 1906/1906; Server.Jobs.Tests 187/187.
Not run: one coverage pass across all packages; the DSL test projects other than those two.
