# Test results: Quest tool, Shadow route, gem stop (2026-12-23_quest-tool-window-and-shadow-route-fixes)

## Baseline (2026-12-23, branch enhancement/routing-questing @ 522b0ef2, before Phase 1)

Commands: `pnpm typecheck` · `pnpm --filter game-client test` (the package script, jest `--runInBand`)
Results: typecheck OK · game-client tests 7370/7370 passed in 438/438 suites. Lint: not run on the whole repo for the baseline (the repo gate is `eslint . --max-warnings=300`); each phase lints its changed files with `--max-warnings=0`.
Working tree at start: only the two edge-case catalog files (SETTINGS-10, MAPID-21, owner-approved) and the two new item folders differed from HEAD.

## Phase 1 — Move the quest data and helpers out of the plugin (2026-12-23)
Commands: pnpm typecheck · pnpm exec eslint --max-warnings=0 apps/game-client/src/features/questing · pnpm --filter game-client test --coverage --collectCoverageFrom=apps/game-client/src/features/questing/*.ts (jest --runInBand via the package script)
Results: build n/a (game-client has no separate build step in this phase; typecheck covers it) · typecheck OK · lint OK on features/questing (0 warnings); questbot.plugin.ts keeps its earlier no-explicit-any warnings, none added (four unused imports the move left behind were removed) · tests 7420/7420 in 441/441 suites (baseline 7370 in 438) · coverage questAreas.ts, questHomes.ts, questText.ts 100% statements, branches, functions, lines
Tests added: questHomes.test.ts (five homes and labels; all 11 path keys; every step one command; quest_master is moves plus open <direction>; to_quest_master ends in pq request find; only Shadow has a gem_merchant ending in buy blue; Shadow moat walk start), questAreas.test.ts (built-in area shape; parseCustomAreas non-string, bad JSON, non-array, lower-casing, skipped entries, empty rooms, non-list paths, duplicate names), questText.test.ts (lastWord, quoteArg, stripAnsi, item tables, buildStatsLines session / no quests / all-time / 15-area cap with ellipsis and padding / zero-quest area / sub-second session, fmtTime and fmtDate)
Edge cases covered: none owned by this phase (a byte-for-byte move; the 8 existing plugin test files ran unchanged and green)
Classifiers proposed / approved and added / declined: SETTINGS-10 and MAPID-21 were approved and added at planning time; none new in this phase
API: none in this phase · Incremental screenshots: none
Docs: docs/game/questbot.md updated (where the moved data lives) · features/questing/.ai-context created · core-plugins/.annotated entry added · no end-user effect: code move only
Doc impact (node scripts/check-doc-impact.mjs): docs/game/questbot.md updated; .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md: unrelated change: it is a finished review of an earlier PR and is not kept in step with the plugin
Skipped verification: none

## Phase 2 — Extract the engine behind a host interface (2026-12-23)
Commands: pnpm typecheck · pnpm exec eslint features/questing and questbot.plugin.ts · pnpm --filter game-client test --coverage --collectCoverageFrom=apps/game-client/src/features/questing/*.ts (jest --runInBand via the package script) · targeted: pnpm exec jest --config ./jest.config.cjs --runInBand --testPathPatterns "features/questing/|core-plugins/questbot|questMaster|questWalk"
Results: typecheck OK · lint 0 errors; 8 `no-explicit-any` warnings, all in lines moved byte for byte from the plugin (the same 8 the plugin had; none added) · tests 7524 in 444 suites; 7521 passed. The 3 failures were in `features/terminal/terminalWordWrap.test.ts`, which belongs to the other active work item (terminal-words-break-mid-word; its files were written at 12:09-12:11 while the run was going); run alone afterwards it passes 51/51. Every quest and plugin test passed in that run. The eight questbot.plugin.*.test.ts files passed without any edit. · coverage questEngine.ts 97.3% statements, 87.79% branches, 97.67% functions, 98.46% lines; questbot.plugin.ts 100% on all four
Not covered (moved byte for byte, no test reaches them, and by reading the code no event sequence does for all but 250): questEngine.ts 1030-1031 (a new fight while a resume timer is pending: the timer is set to null before the bot runs again), 1047-1049 (the flee-then-resume branch: a typed flee cancels the timer that would reach it), 1065-1068 (the re-navigate resume: state 'navigating' is left within the same call that enters it), 725 (a retry timer firing after a stop: stopping clears the timer), 250 (the sort comparator, which runs only when two route ids both prefix the typed one, and no test types such a pair). Left as they are: the phase moves code, it does not refactor it.
Tests added/updated: questEngine.test.ts (45 cases through a fake host: start and request, Elite refused without the guide, a second start, unknown home, capture then navigate and comb, unknown area, pickup then hand-in, the reward line, quest-again with auto-restart on and off, lines ignored while stopped, pq stop, emergency stop, PK interrupt, closed connection, combat break and the 30 s resume, flee, gold from the char data and the Shadow gem stop taken and skipped, pq debug, pq route set and reset through the host, pq areas, pq stats, pq stats reset, two engines keeping their own state, unknown room retry in 45 s, three bad quests then rest, three failed attempts then stop, egg buy at the threshold and in both retry places, bees fetched and returned, the start alias through the alias pipeline or as a command, a hold waited on, cancelled, timed out and with the home gone, Knockdown triggers off and back on, a PK interrupt or a fight during a retry wait, a fight on the way back to the task master); senderClasses.test.ts (reads questEngine.ts as part of questbot: A3)
Edge cases covered: E3 (stop, fight and close each end the cycle, shown above), E10 (a fight during any wait drops the timer, shown above); RUNLOOP-06 (the sender-class guard still proves the quest sender is connected to the emergency stop). Others in the plan are owned by later phases.
Classifiers proposed / approved and added / declined: none
API: none in this phase · Incremental screenshots: none
Docs: docs/game/questbot.md (the state machine's location and the host); features/questing/.ai-context (the host rule, the unreachable branches); core-plugins/.annotated (the plugin is now an adapter) · no end-user effect: the behaviour is unchanged
Doc impact (node scripts/check-doc-impact.mjs): 0 unresolved
Skipped verification: none
Doc impact note: apps/game-client/src/features/terminal/: unrelated change: 2026-12-23_terminal-words-break-mid-word (another active item, not touched here)

## Phase 3 — Bind the engine like Autopilot: settings, status, controller, hook, stopper (2026-12-23)
Commands: pnpm typecheck · pnpm exec eslint --max-warnings=0 on features/questing, hooks/useQuesting.*, worldmap/route/questLine.*, userScripts/runtimeSingleton.ts, plugins/registry.ts, senderClasses.test.ts, PluginConfigModal.test.tsx · pnpm --filter game-client test (the package script, jest --runInBand) · jest --runInBand --coverage on the questing files, useQuesting.ts and questLine.ts (the package script's coverage filters do not resolve from the package folder)
Results: typecheck OK · lint 0 errors, 0 warnings on every Phase 3 file except the warnings already in MainContainer.tsx (two react-hooks/exhaustive-deps on activeTheme, not touched here); the 8 no-explicit-any warnings carried in the moved engine code were fixed (A6) · prettier clean on the new and changed files · game-client tests 7652 passed in 449 suites, 0 failed
Coverage (statements/branches/lines): questEngine.ts 97.45/88.12/98.79 (uncovered: 329, 1138-1139, 1155-1157, 1173-1176, the defensive branches already listed in Phase 2 plus nothing new) · questConfig.ts 98.37/95.23/99.03 (line 86, the throwing-storage catch, exercised by a defineProperty test but not reported by v8) · questLine.ts 100/98.11/100 (line 241, an empty parse that the regexp cannot produce) · questController, questCommands, questHost, questStatus, questSettingsSchema, questHomes, questAreas, questText, questEngineTestKit, useQuesting 100/100/100
Tests added/updated: questConfig.test.ts (28: layers, overrides-only, strict equality, normalising, clearing, migration that never writes the plugin record, throwing storage, E45 pruning of an unregistered record) · questStatus.test.ts · questHost.test.ts · questController.test.ts (start refusals E22, E39, E44, Elite without the guide, typed words, a game pq word not taken, the emergency binding text passed through E7, tryQuestCommand with and without a controller) · useQuesting.test.tsx (11: nothing sent on open E1, own listener keys E24, stopper, unmount, close and reconnect E4, E20, switch E21) · questEngine.test.ts (the A1 start: pq info first, ready, settle, cooldown, auto-restart off, active Normal resumed, unreadable active, silent answer, quest-again ignored while asking or requesting, refused request, cooldown mid-walk; stops while asking: E3, E5) · questLine.test.ts (the pq info readers, 63 tests) · senderClasses.test.ts (engine sender class, E2) · the seven moved questEngine.<topic>.test.ts files (imports and the cases that fired the quest-again line right after a start now reach idle first) · PluginConfigModal.test.tsx (registry fixture)
Edge cases covered: E1, E2, E3, E4, E5 (Stop ends every wait; no Pause, A4), E7, E13 to E17, E20, E21, E22, E24, E38, E39, E44, E45, E51, E52, E53, E54, E55; classifiers RUNLOOP-02/05/06/07/14, SETTINGS-01 to 10 as listed in the plan, EVENTBUS-01/02, GAMETEXT-01, CONNLIFE-02: each by the test named above
Classifiers proposed / approved and added / declined: none new in this phase
API: none in this phase · Incremental screenshots: none (no window yet; Phase 5)
Docs: docs/game/quest-tool.md (new) · docs/game/questbot.md (marked as the retired plugin's history) · docs/game/emergency-stop.md (the quest tool's stopper) · docs/shattered-maps/route-guide.md (the quest tool and the pq info readers) · docs/game/.ai-context · features/questing/.ai-context and .annotated (the entries that described the plugin moved here from core-plugins/.annotated) · hooks/.annotated · features/userScripts/.annotated · no end-user documentation in this phase: there is no window and no new menu entry yet; the typed pq commands are unchanged for the player and the end-user page is written with the window (Phase 5)
Skipped verification: none
Doc impact (node scripts/check-doc-impact.mjs): 0 unresolved after the entries below. Updated: docs/game/emergency-stop.md, docs/shattered-maps/route-guide.md.
INDEX: apps/game-client/src/features/plugins/: checked, still accurate: the registry entry (registers and provides the core plugins) is true without questbot, and the plugin's own entries moved to features/questing/.annotated.
INDEX: apps/game-client/src/features/worldmap/: checked, still accurate: the changed file is route/questLine.ts, described in docs/shattered-maps/route-guide.md (updated); the folder index says nothing the new readers change.
INDEX: apps/game-client/src/pages/: checked, still accurate: MainContainer.tsx gained one hook call (useQuesting beside useAutoLeveling), recorded in hooks/.annotated and docs/game/quest-tool.md.
DOC: .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: .ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-base.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-before-fix.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: .ai-code-review/20261017-1350-pr160-crafting-helper/review.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: .claude/skills/shattered-plugin/SKILL.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: ai-template/plugin-authoring.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: apps/auth-server/README.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: CLAUDE.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/agent/auth-service.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/agent/README.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/agent/services-map.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/claude/dependencies-and-pnpm.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/claude/docker-pinning.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/claude/emulator-testing.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/context.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/copilot/characters.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/copilot/client.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/copilot/log-pipeline.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/copilot/models.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/copilot/README.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/copilot/server-api.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/copilot/teacher-loop.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/game/chat-panes.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/game/contribute.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/game/custom-panels.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/game/plugin-config.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/game/simulacrum-admin.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/game/theme-creator.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/game/user-account.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/mud-builder/README.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/ports.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/shattered-maps/surfaces.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/shattered-maps/worlds.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/standards/edge-cases/shared-event-bus.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/standards/javascript.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/superpowers/plans/2026-09-14-custom-hud-layout.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/superpowers/plans/2026-09-17-crafting-orders.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/themes/creating-a-theme.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/themes/gotchas.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/themes/README.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).
DOC: docs/themes/tokens-and-palettes.md: checked, still accurate: it names registry.ts, MainContainer.tsx, runtimeSingleton.ts, normalizePluginModule.ts or questLine.ts in passing; nothing it states about them changed (a plugin removed from the registry, one hook call added, an alias fallback and a parser file extended).

## Phase 4 — The home comes from the character's kingdom or clan (2026-12-23)
Commands: pnpm typecheck · pnpm exec eslint --max-warnings=0 features/questing/*.ts hooks/useQuesting.* · pnpm --filter game-client test · jest --runInBand --coverage on features/questing and hooks/useQuesting.ts
Results: typecheck OK · lint 0 warnings on the Phase 4 files · game-client tests 7730 passed in 453 suites, 0 failed · coverage (statements/branches/lines): questHome 100/100/100, questHost 100/100/100, recallKingdomBinding 100/100/100, recallKingdom 100/100/100, affiliation 100/100/100 across its tests, useQuesting 100/100/100, questStatus 100/100/100; questEngine.ts unchanged uncovered lines (the defensive branches of Phase 2)
Tests added/updated: questHome.test.ts (the table over names, aliases and not-in-table names; every step of the order; E48 to E50) · affiliation.test.ts (a clan, a kingdom, a false flag versus a missing field, a second login, no name, the quit line, a drop, start twice; E46, E47) · recallKingdom.test.ts and recallKingdomBinding.test.ts (one look per room, a failed look retried after a minute, a stale answer dropped, 404 versus offline) · questHost.test.ts (resolveHomeFor: none, affiliation, choice over affiliation, default only after both, automatic does not fall back, a renegade's guess and an affiliation winning over it) · questEngine.test.ts (the host's home decides the paths, asked again at every start so a changed character gets its own, no home refused with one line, pq route list group, an unknown setting still reported) · questController.test.ts (no-home reason) · useQuesting.test.tsx (the status names the source, a renegade's guess, a second character on the connection ends the run and gets its own home, a change that changes nothing prints nothing, a start with no home refused) · questConfig.test.ts, questHomes.test.ts and questEngine.routes.test.ts (the default 'auto' and the label 'Shadow') · the kit's homeLocation default for the moved tests
Edge cases covered: E46, E47, E48, E49, E50 (each by the tests above), E38 (the setting key and the migrated plugin value are unchanged); MAPID-21 and CONNLIFE-04 through the same tests
Classifiers proposed / approved and added / declined: none
API: none (the recall lookup is exercised through a fake map api; a live check of the real map answer waits for the window phase's screenshots) · Incremental screenshots: none
Docs: docs/game/quest-tool.md (how the home is chosen) · docs/game/questbot.md (the setting and its new default) · features/questing/.ai-context and .annotated · no end-user documentation yet: the home choice is shown and edited in the window (Phases 5 and 6)
Skipped verification: none

## Phase 4C — Elite quests from the week's logs (2026-12-25)
Commands: pnpm typecheck · pnpm exec eslint --max-warnings=0 apps/game-client/src/features/questing apps/game-client/src/features/worldmap/route features/questWalk*.ts hooks/useQuesting.test.tsx components/PluginConfigModal.test.tsx · pnpm exec prettier --check (new and changed files) · pnpm --filter game-client test · pnpm exec jest --config ./jest.config.cjs --runInBand --coverage on features/questing and questGuide · node scripts/check-doc-impact.mjs <item folder>
Results: build OK (typecheck) · lint 0 warnings · prettier clean on every file of this item · game-client tests 7888 passed in 463 suites before the last default change (Elite is now the shipped difficulty); the affected suites (questing, useQuesting, PluginConfigModal) re-run green after it, a final full run is recorded in the progress log · coverage (statements/branches/lines): questEngine 96.8/88.0/99.2 (uncovered: the route override sort at one line and the flee/re-navigate defensive branches the .annotated index already names), clearLedger 100/100/100, travelBuffs 100/100/100, afterPickup 100/100/100, questHost 100/100/100, questHomes 100/100/100, questWalk 100/100/100, questGuide 100/99/100
Tests added/updated: clearLedger.test.ts (9) · travelBuffs.test.ts · afterPickup.test.ts (8) · questEngine.movement.test.ts (13) · questEngine.buffs.test.ts · questEngine.afterPickup.test.ts (24: walk, one burst, no second recall, every refusal, stop on the way, sale before buying) · questEngine.shortcut.test.ts (16: gate success, recast, no mana, no answer, map without the room, walk refused, walk short, stop, from the hall, no gate for the home, no route) · questEngine.test.ts (the clear backoff, E62 to E64) · questEngine.elite.test.ts (hint in both forms E61, movement on the legs, avoided areas E65) · questHomes.test.ts (east-gate walk, Ethan's store, HOME_SHORTCUTS) · questHost.test.ts (clears, sendBatch) · questLine.test.ts (hint, parseStepArea) · questWalk.test.ts (goToPlace) · questGuide.test.ts (routeToPlace, 8) · questConfig.test.ts (the shipped Elite defaults) · useQuesting.test.tsx, questController.test.ts, PluginConfigModal.test.tsx (new defaults)
Edge cases covered: E61 to E65 (tests above), E66 (shortcut file), E67 (buffs file), E68 (one-tick batch, afterPickup file), E69 (no rule by default: questConfig test; a stored rule runs), E70 (questHomes and shadowPaths tests; Phase 8 proves the links on the map), E71 (sale before buying, no merchant path, once only); GAMETEXT-01 through the log-derived lines in the tests
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: none (no UI in this phase: the settings have no form until Phase 6, and the window until Phase 5)
Docs: docs/game/quest-tool.md (what the engine keeps itself, after the item is picked up, shortcuts, the new keys) · docs/game/questbot.md (the 45 s wait) · features/questing/.ai-context and .annotated · features/worldmap/.ai-context and docs/shattered-maps/route-guide.md (the two-span hint) · no end-user documentation yet: the settings have no screen until Phase 6
Doc impact: `check-doc-impact` exits 1 with 128 DOC and 6 INDEX findings, none naming a file of this item: every one is a basename shared with other uncommitted work in the tree (client.ts, session.ts, config.ts, layout.scss, the Dockerfiles, render.ts, persist.ts, identity.ts, validate.ts, schema.ts, continent.ts ...) from other work items. unrelated change: the map editor, mud-builder, deploy and shattered-maps items. Re-run at the final phase on a clean branch for the 0-unresolved gate.
Skipped verification: 4C.10 deferred (the owner's replay of a day of pq start on Elite against the real game)

## Phase 4A — Know who the character is: class, race and level (2026-12-25)
Commands: pnpm typecheck · pnpm exec eslint --max-warnings=0 (changed files) · pnpm --filter game-client test · jest --runInBand --coverage on features/character, hooks/useQuesting.ts, features/questing/questWindowModel.ts, components/QuestWindow.tsx
Results: typecheck OK · lint 0 warnings on the Phase 4A files · tests green (full run at the end of Phase 12: 478 suites, 8176 tests, 0 failed) · coverage: characterProfile 100/100/100
Tests added/updated: characterProfile.test.ts (40+ cases: login level, score sheet, identity update, class kept only if in the served catalog, classSeenAt versus last known, resolveClass order chosen/seen/last known/default) · useQuesting.test.tsx (a login level learned while mounted, not after unmount) · questWindowModel.test.ts (profileLine) · QuestWindow tests (the "Seen: level N Race Class" line, "not seen yet", hidden with no character)
Edge cases covered: the plan rows of Phase 4A by the tests above (class not in the catalog, a second character, an unmount)
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: none (the line shows in phase-05_run-tab.png)
Docs: docs/game/quest-tool.md (character profile) · features/character/.annotated · hooks/.annotated
Skipped verification: none

## Phase 4B — Autopilot defaults on the connection and user, the character on top (2026-12-25)
Commands: pnpm typecheck · pnpm exec eslint --max-warnings=0 (changed files) · pnpm --filter game-client test · jest --runInBand --coverage on features/autoleveling/autolevelingClass.ts and autoleveling-user-data.ts · node playwright/autopilot-class-source.mjs
Results: typecheck OK · lint: 0 errors; AutoLevelingWizard.tsx shows 2 warnings (react-refresh/only-export-components for the exported fmtInt, react-hooks/set-state-in-effect for the "Centre on open" effect) that exist at HEAD in code this item did not write · tests green (full run: 478 suites, 8176 tests) · coverage of autolevelingClass.ts 100% after autolevelingClass.characterKey.test.ts
Tests added/updated: autoleveling-user-data.test.ts (7: the overlay holds only values that differ from the default, strict equality, read and write by layer) · autolevelingClass.test.ts (chosen/seen/last known/default, a differing seen class changes nothing) · autolevelingClass.characterKey.test.ts (3: this connection, another connection, no character) · CombatStep.classSource.test.tsx · AutoLevelingWizard.classSource.test.tsx (6) · CombatStep.gates/options/prefill tests updated for the layer argument
Edge cases covered: E60 (the seen class differing from the chosen one is shown, nothing changes), CONNLIFE-03 (a character of another connection never supplies a class)
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: phase-4B_class-source.png, phase-4B_class-differs.png (viewed; 6/6 Playwright checks)
Docs: docs/game/autopilot.md (class from) · features/autoleveling/.annotated · components/wizard/.annotated · CombatHelp text
Skipped verification: none

## Phase 5 — The menu item, the window shell and the Run tab (2026-12-25)
Commands: as the final run below
Results: build OK · typecheck OK · lint 0 warnings on the Phase 5 files · tests green · scss tokens OK (68 files)
Tests added/updated: QuestWindow, RunTab, questWindowModel, MainMenuBar (Game > Quest...) tests
Edge cases covered: window with no character, small window, reopen state; shots below
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: phase-05_no-character.png, phase-05_run-tab.png, phase-05_small-window.png (viewed)
Docs: docs/game/quest-tool.md · styles/.annotated (QuestWindow.module.scss)
Skipped verification: none

## Phase 6 — The settings tabs (2026-12-25)
Commands: as the final run below
Results: build OK · typecheck OK · lint 0 warnings · tests green · scss tokens OK
Tests added/updated: QuestSettingsPanel (schema driven, saved at once, scope switch between my defaults and this character), questSettingsSchema, questConfig layering tests
Edge cases covered: scope switch shows the effective value and where it comes from
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: phase-06_quests.png, phase-06_shopping.png, phase-06_routes.png, phase-06_safety.png, phase-06_scope-switch.png
Docs: docs/game/quest-tool.md · docs/game/questbot.md (settings rows)
Skipped verification: none

## Phase 7 — The gem stop for every home (2026-12-25)
Commands: as the final run below
Results: build OK · typecheck OK · lint 0 warnings · tests green · coverage gemStop.ts 100%
Tests added/updated: gemStop.test.ts, questEngine gem stop cases (counted `buy N blue`, price and max per visit as settings, no stop without a route)
Edge cases covered: no gem route for a home (the Shopping tab says so); 7.2 and 7.8 deferred, see A11
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: phase-06_shopping.png
Docs: docs/game/quest-tool.md (gem stop)
Skipped verification: 7.8 deferred (the gem store paths of four homes are the owner's to supply)

## Phase 8 — Check the route on the map (2026-12-25)
Commands: as the final run below
Results: build OK · typecheck OK · lint 0 warnings · tests green
Tests added/updated: pathCheck.test.ts, RouteCheck tests, openRouteGraph in useWorldMap tests
Edge cases covered: a path through a room missing from the map is reported as unknown, not as wrong
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: showcase_04_routes-tab.png (Routes tab with the check)
Docs: docs/game/quest-tool.md (route check) · docs/shattered-maps/route-guide.md
Skipped verification: 8.4, 8.5, 8.6 deferred (they need the owner's map and wrong-way walks; see A11)

## Phase 9 — Pick the item up only when it is seen (2026-12-25)
Commands: as the final run below
Results: build OK · typecheck OK · lint 0 warnings · tests green
Tests added/updated: questEngine pickup tests ("I see no <item> here." moves on)
Edge cases covered: the item not in the room
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: none (no UI)
Docs: docs/game/quest-tool.md
Skipped verification: 9.1 not built (the glow wording is not in the logs; see A11)

## Phase 10 — Route a Normal quest by the map, nearest room first (2026-12-25)
Commands: as the final run below
Results: build OK · typecheck OK · lint 0 warnings · tests green
Tests added/updated: the map comb tests in questEngine (nearest first, normalByMap setting)
Edge cases covered: no map data falls back to the old walk
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: none
Docs: docs/game/quest-tool.md (map comb) · docs/game/questbot.md
Skipped verification: none

## Phase 12 — The flatware: vault when the shop price falls, and a room for every step (2026-12-25)
Commands: pnpm typecheck · pnpm --filter game-client test · pnpm --filter game-client build · node scripts/verify-scss-tokens.mjs · jest --runInBand --coverage on the changed set · pnpm exec eslint --max-warnings=0 on the changed folders · docker compose build and up of game-client only · node playwright/quest-window.mjs --showcase
Results: build OK · typecheck OK · lint 0 errors, 2 warnings both in AutoLevelingWizard.tsx code that exists at HEAD · tests 478 suites, 8176 tests, 0 failed · changed-set run 787 passed; coverage 96.33 statements / 91.3 branches over the set (the uncovered lines are older code: questEngine.ts 559, 1541-1542, 2045-2046, 2062-2075 and files this phase did not write)
Tests added/updated: stepRooms.test.ts · saleDecision.test.ts · questEngine.vault.test.ts (20: wait for the room, skip with one line after 8 s, no room named runs at once, stale wait cancelled by a new run, shop count read from the list Qty column, sell when the offer holds, vault when the shop holds N or the offer is below the limit, no vault route sells instead, room for the vault not reached keeps the item in the pack) · afterPickup.test.ts (vault rule parse) · questHost.test.ts (roomTitle) · questHomes.test.ts (vault paths) · QuestSettingsPanel (stepRooms field)
Edge cases covered: a step in the wrong room does nothing in the game, so every step is guarded by the room title; the shop offer is an estimate (150 x 0.75 per set held, floor) because the logs hold no value answer; game wording from the logs (sale line, "You put <item> in the mystic vault.", "You do not have that item.")
Classifiers proposed / approved and added / declined: none
API: none · Incremental screenshots: none new · Playwright 25/25 on the deployed build
Docs: docs/game/quest-tool.md (sell or vault, a room for each step, After diagrams as built) · docs/game/questbot.md · docs/shattered-maps/route-guide.md · ScriptingHelpModal (Quest Bot help) · features/questing/.annotated · styles/.annotated
Skipped verification: 12.10 deferred (the vault route of each home and a real run, the owner's)
Deploys: game-client container only, three times (Phases 4A to 10; Phase 4B; Phase 12), each build and up exit 0; game-server untouched

## Phase 11 — Final checks, documentation, showcase (2026-12-25)
Commands: pnpm typecheck · pnpm lint (changed folders) · pnpm --filter game-client test · pnpm --filter game-client build · node scripts/verify-scss-tokens.mjs · node scripts/check-doc-impact.mjs <item folder> · privacy grep over the item folder and the changed docs and code
Results: build OK · typecheck OK · lint 0 errors · tests 479 suites, 8179 tests, 0 failed (after the characterKey test) · scss tokens OK (68 files)
Doc impact: check-doc-impact lists 128+ DOC findings, every one a basename shared with other uncommitted work in the tree (client.ts, session.ts, config.ts, render.ts ...): unrelated change. INDEX findings: apps/game-client/src/styles/ fixed (QuestWindow.module.scss entry); the rest (the tree root, mud-builder, deploy and scripts folders) belong to other work. Documents of this work checked against the code: docs/game/quest-tool.md, docs/game/questbot.md, docs/game/autopilot.md, docs/shattered-maps/route-guide.md.
Privacy grep: no emails, IP addresses, tokens or real character names in the item folder, tests, docs or screenshots (invented names only).
Showcase note: the plan named showcase_03_route-check and 04_scope-switch; built as 03_scope-switch and 04_routes-tab (the route check lives in the Routes tab).

### Incremental screenshots (progress, git-ignored)
phase-05_no-character.png · phase-05_run-tab.png · phase-05_small-window.png · phase-06_quests.png · phase-06_routes.png · phase-06_safety.png · phase-06_scope-switch.png · phase-06_shopping.png · phase-4B_class-differs.png · phase-4B_class-source.png

### Final showcase screenshots (shipped with the PR)
showcase_01_run-tab.png · showcase_02_shopping-tab.png · showcase_03_scope-switch.png · showcase_04_routes-tab.png

### Final state
Whole game-client suite: 478 suites, 8176 tests, 0 failed; build, typecheck and scss tokens OK; deployed game-client image carries Phase 12. Deferred to the owner: 4C.10, 7.2, 7.8, 8.4 to 8.6, 9.1, 11.6 to 11.8, 12.10 (each with its reason in tech-plan.md).

## Phase 13 — Owner feedback after the first test (2026-12-25)
Commands: `pnpm typecheck` · `pnpm exec eslint --max-warnings=0` over the changed quest, route, autoleveling and window files · `pnpm --filter game-client test` · `pnpm --filter game-client build` · `node scripts/verify-scss-tokens.mjs` · `node scripts/check-doc-impact.mjs <item folder>` · `docker compose ... build game-client` and `up -d --no-deps game-client` (game-server untouched) · `node playwright/quest-window.mjs --showcase`
Results: build OK · typecheck OK · lint OK for every file this phase changed (two react-hooks warnings in `MainContainer.tsx` and the older `hooks/` files are not from this phase) · tests: see the Final state of Phase 13 below · scss tokens OK · Playwright 35/35 against the deployed game-client
Tests added/updated: `useRememberedOpen.test.tsx`, `routeWindow.test.ts`, `QuestWindow.test.tsx` (no backdrop, the saved place), `AreaChecklist.test.tsx`, `AbilityChecklist.test.tsx`, `PickerDropdown.test.tsx` (closed until opened, toggles, closes on a press outside), `QuestSettingsPanel.test.tsx`, `listText.test.ts`, `abilityOptions.test.ts`, `travelBuffs.test.ts`, `questEngine.buffs.test.ts`, `questEngine.mapComb.test.ts` (areas to avoid for a Normal quest, a type that cannot be placed, the walk to the next room waits for its route), `questEngine.elite.test.ts` (a type that cannot be placed is cleared; the narrowed step walk waits for its route), `questEngine.test.ts` (a resumed quest gets the start alias first), `questEngine.buffWait.test.ts` (an alias that matches nothing is reported), `questEngine.shortcut.test.ts` (travel spells before the gate), `questWalk.test.ts` (settled waits for the route of this destination, holds the route service, hands the hold to the walk, lets it go on stop or after two minutes, gives up after twenty seconds), `routeWalker.test.ts`, `shortcuts.test.ts`, `routeSettings.test.ts`; the real route service is exercised by `worldmap/useRoute.test.tsx` (settled resolves with the position unknown)
Edge cases covered: a stale route of an earlier destination is not taken for this one (questWalk.test.ts); a quest resumed from `pq info` is never cleared for its place or type (questEngine.test.ts, elite); the old quest's remaining lines after a clear do not clear twice (mapComb test); storage that refuses writes leaves the open state working (useRememberedOpen.test.tsx)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: phase-13_quests-tab.png · phase-13_safety-tab.png · phase-13_areas-pulled-down.png · phase-13_abilities-pulled-down.png
Docs: `docs/game/quest-tool.md`, `docs/game/questbot.md`, `docs/game/autopilot.md`, `docs/shattered-maps/route-guide.md`; indexes of components, hooks, autoleveling, questing · end-user: the in-app Quest window help ((i) buttons) and the Quest Bot text of `ScriptingHelpModal.tsx`
Doc impact: check-doc-impact lists DOC findings that are basenames shared with other uncommitted work (shortcuts.ts, client.ts, config.ts ...): unrelated change; every doc that names a file this phase changed was read and updated or is still accurate
Skipped verification: portal and nexus with a stone, and the real run of a quest by the bot, are the owner's (13.13). The reported "no route to walk" and the buff and alias order were found from the owner's description and the log of that run (`stand`, the gate, the travel spells, no alias command): the fix is proven by unit tests and the real route service test, not by a live quest

### Phase 13 incremental screenshots (progress, git-ignored)
phase-13_quests-tab.png · phase-13_safety-tab.png · phase-13_areas-pulled-down.png · phase-13_abilities-pulled-down.png

### Phase 13 showcase screenshots (shipped with the PR)
showcase_05_quests-tab.png · showcase_06_safety-tab.png · showcase_07_areas-pulled-down.png · showcase_08_abilities-pulled-down.png

### Phase 13 final state
Whole game-client suite: 487 suites, 8282 tests, 0 failed; build, typecheck, scss tokens OK; lint clean for the files this phase changed; the deployed game-client image carries Phase 13 (game-server untouched); Playwright 35/35. Deferred to the owner: 13.13 (and the earlier 4C.10, 7.2, 7.8, 8.4 to 8.6, 9.1, 11.6 to 11.8, 12.10).

## Phase 14 — Fixes from the owner's game log of 2026-12-25 (2026-12-25)
Commands: `pnpm typecheck` · `pnpm --filter game-client test` · eslint --max-warnings=0 on the changed files · docker compose build and up -d --no-deps game-client
Results: typecheck OK · lint OK · tests 487 suites / 8320 tests passed · deployed game-client (the served bundle holds the new lines)
Tests added/updated: routeWalker.test.ts (an exit the map has and the game does not: 8), routeGraph.test.ts (a blocked exit: 2), routeService.test.ts (blockExit: 3), questEngine.shortcut.test.ts (gate waits behind a cast's lag: 2, travel spells by the affects list: 3), questEngine.buffWait.test.ts (the start alias waited for through sent lines and prompts, announced, dropped on stop and fight: 10)
API: none in this phase
Docs: docs/game/quest-tool.md, docs/shattered-maps/route-guide.md; indexes questing/.annotated, worldmap/.ai-context
Doc impact: check-doc-impact lists DOC findings that are basenames shared with other uncommitted work: unrelated change; the docs naming the files this phase changed were read and updated
Skipped verification: no live quest was run by the bot (the owner's); no UI changed, so no screenshot

### Comparison with the owner's hand-run quest (log of 2026-12-25, UTC; only counts and room titles are recorded here)
The server log holds the owner's keystrokes, not the bot's lines, so the comparison is the router's shortest way against the moves typed by hand, over the same rooms. Breadth-first over the map's exits (no door or typed-exit costs), so it is the shortest in moves, not the router's cost.
| Leg | Hand moves | Shortest by the map | Difference |
|---|---|---|---|
| Gate landing (Side Street) to the Task master in the Verminasia city | 19 | 14 | 5 (a north, north, south, south detour at the start) |
| Icewall port to the entrance of Jovar | 15 | 15 | 0 |
| Jovar entrance to the Kitchen | 15 | 9 | 6 (a detour through the Throne Room and up the Stairway and back, and two more moves in the Western Wing that the log does not explain) |
Reading: where the owner did not backtrack the hand way equals the map's shortest way, so the map's graph is sound for these legs; the extra moves are the owner's own detours. The recall home path (13 moves and `open west`) is the stored path the bot uses too. The one failure of the day (a forest room with two same-titled rooms, the map holding an east exit the game does not have) is not a leg of this table; it is covered by the walker's re-plan tests. Limit: portal legs (the mirror and the ice portal) are typed exits the breadth-first search does not follow, so those two jumps are not compared.

## Phase 15 — A replay harness over the week's logs (2026-12-25)
Commands: `pnpm typecheck` · `pnpm --filter game-client test` · `pnpm --filter @shatteredarchive/shattered-maps-core test` · eslint --max-warnings=0 on the changed files · `node scripts/check-private-names.mjs` · `node scripts/check-locator-parity.mjs` · `node services/shattered-maps-core/scripts/replay-walks.mjs --logs <logs> --from 2026-12-18 --to 2026-12-25 --write-baseline/--check-baseline`
Results: typecheck OK · lint OK · game-client 488 suites / 8337 tests · shattered-maps-core 60 suites / 1198 tests · private names OK · locator parity OK · baseline written and re-checked ("nothing got worse") · deployed game-client
Tests added/updated: core walkReplay.test.ts (24), replay.test.ts (moves and failures), client walkScenarios.test.ts (14 scenarios), routeService.test.ts (the way round given up while the map is not held), routeWalker.test.ts (rewritten for refusal-only re-planning)
Mutation checks (the test fails without the fix): MAX_REPLANS 0 -> 2 scenario tests fail; the exit-list pre-check put back -> 4 phantom and 2 shut scenarios fail
Docs: docs/shattered-maps/walk-replay.md (new), locating.md, route-guide.md · indexes: docs/shattered-maps/.ai-context, worldmap/.ai-context, core scripts/.ai-context, core locate/.annotated
Doc impact: check-doc-impact names route-guide.md and walk-replay.md (both updated) and two folder indexes (worldmap/.ai-context updated; core src/ has no index of its own: checked, the route and locate folders carry the notes)
Skipped verification: no live quest; the replay is of logs and a simulated game

### What the replay of 2026-12-18 to 2026-12-25 found (counts only)
12 log files, 12,037 arrivals (8,281 with a room the locator was sure of), 972 walks, 7,796 moves.
- The map's exit led where the player arrived for 93.3% of 6,977 moves from and into a sure room; the other 468 are map errors or locator mistakes among look-alike rooms (not separable here).
- The next move: the route sent the move made first 80.6% of the time and the move was on a cheapest way 85.4% of the time (trips of 8 moves or more: 79.5% and 84.6%). The rest are the player's own detours; 20 were a step straight back.
- 224 refused moves: 213 "no such exit" (the map offered the exit in 31, a way round in 2, none in 1, the walk never reached an end past it in 28) and 10 "is closed", all on exits the map has with no door.
- Found and fixed by the scenarios: the shut gates the exit-list check would have misjudged, and the "no route" after the forest phantom (a way round of 45 moves over ten areas, outside the usual margin of two). A margin of 12 area hops was tried and reverted after it was measured against the real map (182 pages for that way round, a 342-area corridor, a cap of 60); Phase 16 replaces it.
Limits: the log has the owner's keystrokes, not the bot's lines; "sure" is the locator's claim; the map is the folder the site publishes from (24,358 rooms), a few hundred rooms fewer than the running API (24,441).

## Phase 16 — The route skeleton: the whole map's exits kept for good (2026-12-25)
Commands: `pnpm typecheck` · `pnpm --filter game-client test` · eslint --max-warnings=0 on the changed files · jest --coverage on routeSkeleton, routeNodes, routeGraph · `node scripts/check-private-names.mjs` · `node scripts/check-doc-impact.mjs` · game-client rebuilt and redeployed (game-server untouched)
Results: typecheck OK · lint OK · game-client 490 suites / 8369 tests · coverage routeSkeleton 100/100/100, routeNodes 100/100/100, routeGraph 99.25 stmts / 100 branches / 100 lines · private names OK · the served bundle holds the skeleton store name and no longer the 12-area margin
Tests added/updated: routeSkeleton.test.ts (20), routeGraph.skeleton.test.ts (5), routeService.test.ts (the old "looks beyond the usual margin" test replaced by three: the way round given up while the map is not held, found once held with no search page loaded, no warm-up when not asked or not listening), walkScenarios.test.ts (every phantom played with the map held, which must arrive, and without it, which arrives or ends on a "Walk stopped:" line), api.test.ts (keep: false)
Mutation check: with the scenarios played without the skeleton the forest phantom does not arrive and the held-map test fails
Measured on the map of 2026-12 (24,441 rooms, 76,865 exits, 395 areas): all area pages 29.8 MB of JSON; the kept nodes about 6.6 MB as stored JSON (the in-memory objects are a few times that, not measured as the process heap); the packed graph alone 0.5 MB; a flat-array search over the whole map: the 45-move way round expands about 7,300 rooms in 0.3 ms, a goal with no way about 21,000 in 0.6 ms (the client runs the same findRoute with an async expansion, so slower than that figure; not yet timed in the client)
Docs: route-guide.md (The route skeleton), walk-replay.md (gotchas), worldmap/.ai-context · no end-user effect: the route is found where it was not, and the panel is unchanged
Doc impact: check-doc-impact on the item names unrelated docs by common file names (client.ts, continent.ts, layout.scss and the like) and unrelated folders; none describes the route search or the skeleton: checked, still accurate; the worldmap/.ai-context and the two shattered-maps docs that do were updated
Skipped verification: the shattered-maps-core suite was not rerun (no core file changed in this phase); no live quest; the skeleton has not been run against the whole real map inside the client (16.7)
