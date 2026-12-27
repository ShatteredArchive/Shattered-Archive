# Test results: Quest bot sequences its steps by what the game has answered

Item: item.md · Plan: tech-plan.md · Branch: enhancement/routing-questing @ 522b0ef2 (working tree holds other items' uncommitted changes)

## Baseline (2026-12-25)

Baseline taken after Phase 1 was in (it adds only new files nothing imports): the full game-client suite `pnpm --filter game-client test` ran green, 497 suites, 8,491 tests, and typecheck was clean. Before this item the questing suites were 34 suites, 688 tests.

## Phase 1 — The command log and the drain barrier, with a simulated game (2026-12-25)

Commands: `pnpm exec jest --config ./jest.config.cjs --runInBand --testPathPatterns "autoleveling-queue" --coverage --collectCoverageFrom=".../autoleveling-queue.ts"` · `pnpm typecheck` · `pnpm exec eslint --max-warnings=0 apps/game-client/src/features/autoleveling/autoleveling-queue*.ts`
Results: build (typecheck) OK · lint OK · tests 8,491/8,491 (full game-client suite, 497 suites; 42 of them the new suite) · coverage `autoleveling-queue.ts` 100% statements, 100% branches, 100% functions, 100% lines
Tests added: `autoleveling-queue.test.ts` (new; 42 cases), `autoleveling-queue.testkit.ts` (new; the simulated game)
Edge cases covered:
- E1 / RUNLOOP-16: the barrier behind a burst of casts with unrelated prompts and a channel line, at 1x, 2x, 3x (17 casts) and 4x (8 casts: 17 casts at 4x would outlast the 180 s ceiling): not closed until the sentinel is reached, which is after the last cast.
- E10 / RUNLOOP-14: a worth block with no barrier open sends nothing and does not mark the queue empty.
- E11 / EVENTBUS-01: the shared log has its own key; listeners of the same event, registered before and after it, still receive every event; reset stops its listener.
- E12 / EVENTBUS-02: one event is one entry; one shared instance.
- E13 / GAMETEXT-01: the allowance is capped at 20 s, drops after the horizon, resets on a drained answer, and counts only commands that carry lag.
- E17: another sender's worth answer closes the barrier early (pinned, the casts are still queued).
- E18: the classification table (CR LF, empty, spaces, a lone `c`, moves, `worth`, null).
- Also: single flight (a second drain joins), a drain asked from inside an answer, the ceiling (no marking as drained, a late answer closes nothing), a ceiling and timers it was given, cancel (no callback, no timer, late answer does nothing: E8 base).
Classifiers proposed / approved and added / declined: none in this phase
API: none in this phase
Incremental screenshots: none (no UI)
Docs: `docs/game/autopilot.md` (one pointer paragraph, no behaviour change) · indexes `features/autoleveling/.annotated` (new entry) and `.ai-context` · no end-user effect: the module is not wired into the product yet
Skipped verification: none

## Phases 2 and 3 — The start alias is finished when the game has answered; the gate goes into an empty queue and is judged by the room (2026-12-25)

Built together (plan amendment A1); one exit gate for both.
Commands: `pnpm exec jest --config ./jest.config.cjs --runInBand --testPathPatterns "features/questing" --coverage --collectCoverageFrom=".../questEngine.ts" --collectCoverageFrom=".../questHost.ts"` · `pnpm --filter game-client test` · `pnpm typecheck` · `pnpm exec eslint --max-warnings=0 <changed files>`
Results: build (typecheck) OK · lint OK · tests 8,519/8,519 (full game-client suite, 498 suites; questing 35 suites, 716 tests) · coverage `questEngine.ts` 96.2% statements, 88.7% branches (every line of this work covered; the uncovered lines are older code: Elite/combat paths and the dead `aliasWork === null` guard), `questHost.ts` 93.8% (the uncovered `onCommandSent` body is older and covered in the plugin tests of the app)
Tests added/updated:
- `questEngine.alias.queue.test.ts` (new, 7 cases) over the simulated game at 1x, 2x, 3x (17 casts) and 4x (8 casts): nothing but the sentinel is sent before the game reaches it, the walk and the request follow, in the game's own order; a failing queued cast; stop; a dropped connection.
- `questEngine.buffWait.test.ts`: the alias describe rewritten (13 cases): the sentinel and not prompts decide, ticks and channel lines do not, a line sent behind the sentinel asks again, the bot's own sentinel is not the alias's, no line sent means no sentinel, the 120 s alias cap, the 3 minute sentinel ceiling, stop and emergency stop with the sentinel out, a dropped connection resets the log, a fight.
- `questEngine.buffs.test.ts`: a cast behind another cast is given the 2.5 s plus the lag still queued; two timelines updated.
- `questEngine.shortcut.test.ts`: five tests updated (the drain before the gate, the sentinel before giving up) and 14 new in "the gate and the game's queue": a failure line of an earlier queued cast is nobody's gate, the pre-gate ceiling, the ok line and the room data in both orders, no prompt (3 s), ok with the room unchanged, no room reader, silent gate with the room changed or unchanged, a late gate line during the drain, the ceiling after a silent gate, the retry's lag, stop with the sentinel out and while the room is read.
- `questHost.test.ts`: the room key (order of exits, null without a room).
Edge cases covered: E1 (alias.queue, buffWait), E2 (shortcut: failure line before the sentinel's answer), E3 (buffs lag test, buffWait ceiling, shortcut ceilings), E4 and E8 (stop with the sentinel out, late answers send nothing), E5 (retry lag), E6 and E14 (connection close cancels, resets the log, a new bot starts empty), E7 (emergency stop counts the sentinel), E9 (both orders), E16 (no line, no sentinel), E19 (ok, room unchanged), E20 (no room reader). Classifiers RUNLOOP-16 and RUNLOOP-17 are the origin of E1 and E2.
Unknown 2 of scope.md (the level-progress plugin and `worth`): checked in `level-progress.plugin.ts` (it listens for the `worth` reply only while its own fetch is in flight, and a reply read then is true data), so the sentinel's block does no harm.
Classifiers proposed / approved and added / declined: none new in this phase
API: none in this phase
Incremental screenshots: none (no UI: the new lines go to the terminal)
Docs: `docs/game/quest-tool.md` (the alias paragraph and the gate shortcut rewritten to the built behaviour) · `docs/game/emergency-stop.md` (quest tool row: a pending sentinel is cancelled) · `docs/game/questbot.md` checked, still accurate: the account of the retired plugin, which this work does not touch · `docs/shattered-maps/route-guide.md` checked: names `questEngine.ts` only for the quest walk bridge, its walker timers are updated in Phase 4 · `apps/game-client/src/features/questing/.annotated` and `.ai-context` updated · no end-user documentation: the only visible change is new `[QuestBot]` lines in the terminal, described in quest-tool.md
Skipped verification: none

## Phase 4 — The route walker waits out queued lag (2026-12-25)

Commands: `pnpm exec jest --config ./jest.config.cjs --runInBand --testPathPatterns "features/worldmap|components/WorldMap|components/Map" --coverage --collectCoverageFrom=".../routeWalker.ts"` · `pnpm typecheck` · `pnpm exec eslint --max-warnings=0 <changed files>`; the full game-client suite runs again in Phase 5 over the finished work
Results: build (typecheck) OK · lint OK · tests 1,510/1,510 (76 worldmap and map-component suites; the full package run of Phases 2 and 3 stood at 8,519 and Phase 5 repeats it) · coverage `routeWalker.ts` 99.6% statements, 98.7% branches, 100% functions and lines (the two uncovered branches, in `replan` and the retry loop, are older `pending !== null` guards)
Tests added: `routeWalker.test.ts` "while the game is busy with casts sent before the move" (9 cases: a late arrival inside the lag, the end at base plus lag and not later, the lag read when the move is sent, a refusal ends at once, "no exit" replans at once, the retry after opening a shut way, the shortcut, no lag / NaN / negative keeps the plain times); `useRoute.test.tsx` (the shared walker binds the command log from its creation)
Edge cases covered: E21 (refusal and replan are not delayed), E22 (a walk that gets no reply ends at 8 s plus the lag, never later), E12 (one owner of the listener: the walker only reads), E13 (a lag that is not a number or is negative counts 0).
Coverage note: the one line `lagMs: () => sharedCommandLog().allowanceMs()` in `useWorldMap.sharedRouteWalker` runs only when a walk's timer is set, which needs a placed player on a loaded map; the walker's use of the dependency is proven in `routeWalker.test.ts` and the shared walker's binding of the log in `useRoute.test.tsx`.
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: none (no UI)
Docs: `docs/shattered-maps/route-guide.md` (the walker's timers) · `apps/game-client/src/features/worldmap/.ai-context` updated · `docs/game-client.md`, `docs/shattered-maps/surfaces.md`, `docs/shattered-maps/worlds.md` checked, still accurate: they name `useWorldMap.ts` as the page's map hook and say nothing of the walker's timers · `apps/game-client/src/features/worldmap/` index touched (the .ai-context above) · no end-user effect beyond fewer "the move was not confirmed" stops
Skipped verification: none

## Phase 5 — The logged run replayed, the documentation, the final checks (2026-12-25)

Commands: `pnpm --filter game-client test` · `pnpm typecheck` · `pnpm exec eslint --max-warnings=0 <every changed file>` · `node scripts/check-private-names.mjs` · `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-25_quest-bot-sequencing-under-game-input-lag` · `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml build game-client`, then `up -d --no-deps game-client` (the game-client container only)
Results: build (typecheck) OK · lint OK · tests 8,536/8,536 (full game-client suite, 499 suites) · coverage: `autoleveling-queue.ts` 100/100/100/100 (statements, branches, functions, lines), `routeWalker.ts` 99.6/98.7/100/100, `questEngine.ts` 96.2/88.7/98.0/99.0 (all lines of this work), `questHost.ts` 93.8 · check-private-names OK (1157 names, 3805 files) · the fixture holds no @, address, token or character name
Tests added: `questEngine.lagRun.test.ts` (6 cases) replays the scrubbed fixture `__fixtures__/aliasGateRun.json` (17 casts, one failing, two lines nobody asked for) through the simulated game at 1x, 2x, 3x (17 casts) and 4x (the first 8 casts: 17 casts at 4x outlast the 3 minute ceiling): the sentinel is sent alone first, stand follows only after the game has reached it, the order is the sentinel, stand, the fly cast, a second sentinel, then the gate cast once, no recall burst, the map walk starts, and the request is sent at the quest master; plus the game's own order of commands and the fixture's shape.
Edge cases covered: E23 (scales 1 to 4), E15 / PRIVNAME-01, PRIVNAME-02 (the fixture and the test titles carry command text, offsets and kinds only: scanned for @, addresses, tokens and the names in the log; `check-private-names` clean), E1 and E2 again end to end.
Classifiers proposed / approved and added / declined: none new in this phase (RUNLOOP-16 and RUNLOOP-17 were approved and written at planning time)
API: none · Incremental screenshots: none (no UI) · Final showcase screenshots: none (no UI: the new `[QuestBot]` lines go to the terminal)
Deploy: game-client container rebuilt and recreated on the local stack; the served bundle `/usr/share/nginx/html/assets/main-B9Nh0xi8.js` contains the new line "did not answer in time, so the gate was not cast" and the sentinel's reply pattern. `game-server` untouched.
Docs: `docs/game/quest-tool.md` (W1 After diagram as built, the alias and gate paragraphs) · `docs/shattered-maps/route-guide.md` (the walker's timers and the W2 After diagram) · `docs/game/emergency-stop.md` · `docs/game/autopilot.md` (pointer) · indexes of `features/autoleveling/`, `features/questing/`, `features/worldmap/` · no end-user documentation: the visible effect is new `[QuestBot]` lines, described in quest-tool.md
Skipped verification: none. NOT yet verified, and left as a deferred step in the plan: 5.6, the owner's live run (that the game answers `worth` in order behind queued casts, that the gate is cast once, that the room key changes at the gate).

### Documentation impact over the whole working tree (final run)
The script reads the whole working tree, which holds other items' uncommitted work. `docs/game/quest-tool.md`, `docs/game/emergency-stop.md`, `docs/game/autopilot.md`, `docs/shattered-maps/route-guide.md` and the three folder indexes of this item were updated and are not flagged. `docs/game/questbot.md` (the retired plugin's account), `docs/game-client.md`, `docs/shattered-maps/surfaces.md` and `docs/shattered-maps/worlds.md`: checked, still accurate (they name `questEngine.ts` or `useWorldMap.ts` generally and say nothing of the alias wait, the gate or the walker's timers). The rest are unrelated change: other items in the same working tree (files this item did not touch); each path below is recorded as such.

Unrelated change, DOC hits:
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
- deploy/docker
- deploy/well-known/shattered-archive-hub.md
- docs/agent/dsl-log-viewer-log-formats.md
- docs/agent/README.md
- docs/architecture/Emitted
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

Unrelated change, INDEX gaps:
- ./
- apps/game-client/src/features/plugins/
- apps/game-client/src/features/worldmap/fog/
- apps/mud-builder-client/src/api/
- apps/mud-builder-server/src/routes/
- deploy/scripts/

Unrelated change (paths with spaces and the repo root): other items in the same working tree
- deploy/docker notes.md
- docs/architecture/Emitted Events.md
- ./ (the repo root: .gitignore and other items files)
