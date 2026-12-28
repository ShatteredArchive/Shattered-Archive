# Test results: custom, detachable game panels

## Baseline (2026-12-19, before Phase 1; b37f9e59 plus uncommitted edits of other items)
Commands: `pnpm --filter @shatteredarchive/game-client build` · `pnpm typecheck` · `pnpm lint` · `pnpm --filter @shatteredarchive/game-client test --shard=i/3` (three side by side)
Results: build OK · typecheck OK · lint 0 errors / 297 warnings · tests 7006/7006 (408 suites)

## Phase 1 — Characters and per-character equipment (2026-12-19)
Commands: `pnpm --filter @shatteredarchive/game-client build` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client test --shard=i/4` (four side by side) · focused `pnpm exec jest --config jest.config.cjs --runInBand <paths> --coverage --collectCoverageFrom=<changed files>`
Results: build OK · typecheck OK · lint 0 errors (2 warnings in MainContainer.tsx that predate this work) · tests 7075/7075 (415 suites) · coverage: characterStore.ts 100/100/100, lineAssembler.ts 100/100/100, equipment-store.ts 97 stmts / 79 branches (uncovered lines 41, 398-399 are older code), MainContainer.tsx 97/95/98 (uncovered lines are older code)
Tests added/updated: `lineAssembler.test.ts`, `characterStore.test.ts`, `equipment-store.adopt.test.ts`, `eq-parse.test.ts`, `eq-delta-parse.test.ts`, `useEquipmentDeltas.test.tsx`, `MainContainer.equipment.test.tsx`; harness records the equipment keys; `fakeIndexedDb.ts` accepts `createIndex`
Edge cases covered: C4/SETTINGS-05 (adopt: twice, concurrent, blocked storage, full storage, source unchanged), C9/EVENTBUS-01 (default-key listener per event), C12/CONNLIFE-02 (close/open clear the current character), C14/CONNLIFE-04 (quit line split across chunks; quoted chat line ignored), E14 (wield, wear, remove, disarm events), E15 (no character: server record)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none (no UI change)
Docs: `docs/game/user-equipment.md` (per character, adoption; removed the stale "capture is commented out" notes) · `docs/context.md` (same stale note removed) · end-user text for panels comes with Phase 2
Skipped verification: none

Documentation impact, files this phase touched:
- `docs/context.md`: updated.
- `docs/copilot/client.md`, `docs/game/contribute.md`, `docs/game/plugin-config.md`, `docs/game/simulacrum-admin.md`, `docs/game/theme-creator.md`, `docs/game/user-account.md`, `docs/themes/creating-a-theme.md`, `docs/themes/gotchas.md`, `docs/themes/README.md`, `docs/themes/tokens-and-palettes.md`: checked, still accurate: they name MainContainer.tsx for its modals, theme or plugin wiring, none of which changed (only the equipment keys did).
- `docs/game/stored-files.md`: checked, still accurate: it names fakeIndexedDb.ts for what it cannot hold (a Blob), which is unchanged.
- `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`, `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/findings.md`: checked, still accurate: dated records of earlier work.
- `apps/game-client/src/testing/`: checked, still accurate: the harness comment and the fake's own comment already say what changed.
- Other findings of the script come from uncommitted changes of other work items (map, user scripts, TLS): unrelated change.

## Phase 2 — Panels in the page (2026-12-19)
Commands: as Phase 1, plus `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build --no-deps game-client` (approved by the owner for the whole plan) and `node C:/Projects/Shattered-AI/tools/browser-test/game-panels-check.mjs <item>/screenshots/incremental phase-02_ panels`
Results: build OK · typecheck OK · lint 0 errors (2 warnings in MainContainer.tsx predate this work) · tests 7134/7134 (419 suites) · coverage: panelStore.ts, panelTypes.ts, PanelManager.tsx, panelFocus.ts 100; PanelFrame.tsx 96 stmts / 100 lines; PanelHost.tsx 95 (line 50, saving a body's settings, has no body to call it until Phase 4); useWindowLayer.ts 100 · browser check 17/17, 0 page problems
Tests added/updated: `panelStore.test.ts`, `PanelManager.test.tsx`, `PanelHost.test.tsx`, `MainContainer.panels.test.tsx`, `useWindowLayer.test.tsx` (+4), `MainMenuBar.items.test.tsx` (Panels item, open-menu z-order)
Edge cases covered: C1-C3, C5-C7, C9/C10-style store contracts via `panelStore.test`; C8/SETTINGS-09; C11/POINTER-01, C15/OVERLAY-01, E16 (browser); C21 (roles and text); C22; C26/TESTENV-01,03 (.dev origin, placeholder host read back, production blocked); E9, E10, E12, E13, E15; C17 partly (dim-text contrast 7.9 default, 6.4 lightest; full audit in Phase 10); E21, E22 (found here)
Classifiers proposed / approved and added / declined: OVERLAY-03 / added / none
API: none
Incremental screenshots: phase-02_panels-in-page.png, phase-02_manager.png, phase-02_manager-light.png, phase-02_narrow.png, phase-02_manager-scrolled.png
Docs: `docs/game/custom-panels.md` (created: player and developer guide) · `docs/game/.ai-context` · `.annotated` in gamePanels (features and components), hooks, components
Skipped verification: none

Documentation impact, files this phase touched:
- `docs/game-client.md`: to be settled in Phase 10 (the plan's row for it); nothing it says about the menu bar changed.
- `docs/game/session-logs.md`: checked, still accurate: the Session Logs window still uses useWindowLayer as described.
- `docs/shattered-maps/surfaces.md`: checked, still accurate: the Map and Route menu entries are unchanged.

## Phase 3 — Detached windows (2026-12-20)
Recorded late: the command that should have written this block was blocked, so the figures below are from the phase's own gate run; its tests and browser section ran again in the Phase 10 gate.
Commands: `pnpm build` · `pnpm typecheck` · `pnpm exec eslint <changed>` · `pnpm --filter @shatteredarchive/game-client test --shard=1..4/4` · coverage run of the panel folders with `pnpm exec jest --config jest.config.cjs --maxWorkers=4` · `docker compose … up -d --build --no-deps game-client` · `node game-panels-check.mjs <incremental> phase-03_ detach`
Results: build OK · typecheck OK · lint OK · tests 7148/7148 (420 suites) · coverage usePopoutWindow 100/100/100, DetachedPanel and PanelChrome 100/100/100, PanelHost 96.96 lines (line 44, `onSettings`, is first reached by the Phase 4 body) · browser 18/18, no page problems
Tests added/updated: `hooks/usePopoutWindow.test.tsx` (new), `features/gamePanels/panelStore.test.ts` (removing a panel removes its window place)
Edge cases covered: C16 and C18 (browser: font, colours and theme of the window equal the page's, before and after a theme switch; unit: `mirrorDocument`), C32 (clicks handled inside the portal; header not draggable there; typing and Escape in the window reach nothing), C33 (blocked, closed, game tab closed, game reloaded), E17 (unit: a style added later is copied), E20 (unit and browser: removed, disabled, character switch), E23 and E24 (browser)
Not run: C28 (a second monitor cannot be produced here; the owner checks it at sign-off)
Classifiers proposed / approved and added / declined: POPOUT-03, TESTENV-05 approved and added
API: none in this phase
Incremental screenshots: phase-03_detached.png, phase-03_detached-light.png, phase-03_page-while-detached.png, phase-03_blocked.png
Docs: `docs/game/custom-panels.md` (player: own window; developer: detached windows) · `hooks/.annotated`, `components/gamePanels/.annotated`
Skipped verification: none

## Phase 4 — Affects store and the critical buffs panel (2026-12-20)
Commands: the Phase 3 gate commands, `docker compose … up -d --build --no-deps game-client`, `node game-panels-check.mjs <incremental> phase-04_ critical`
Results: build OK · typecheck OK · lint 0 errors (warnings are the moved `any`s and two older ones in MainContainer) · tests 7167/7167 (422 suites) · coverage CriticalAffectsPanel, affectTime, useAffectsBlock 100/100/100, affectsStore 98.24 lines (line 30, the old sort's last tie-break, cannot be reached) · browser 15/15, no page problems
Tests added/updated: `features/affects/affectsStore.test.ts` (new), `components/gamePanels/CriticalAffectsPanel.test.tsx` (new), `components/gamePanels/PanelHost.test.tsx` (settings kept), `pages/MainContainer.panels.test.tsx` (counted from the start); `hooks/useAffectsBlock.test.ts` unchanged and green
Edge cases covered: C5 (cleared list stays empty), C9 and C10 (unit: keyed listeners, an unkeyed one still fires, one event applied once with two views), C12 (close clears), E25 (unit and browser)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: phase-04_critical.png, phase-04_critical-light.png, phase-04_critical-detached.png
Docs: `docs/game/custom-panels.md` (player: critical buffs; developer: the store) · `docs/themes/creating-a-theme.md` (the store now owns the events) · `features/affects/.annotated` (new), `hooks/.annotated` (the duration rules moved with the code)
Doc impact: `docs/themes/creating-a-theme.md` updated; `docs/superpowers/plans/2026-09-14-custom-hud-layout.md` checked, still accurate: a dated record.
Skipped verification: none

## Phase 5 — Negative effects panel (2026-12-20)
Commands: the Phase 3 gate commands, a tally of `lc` values and effect names over the local game-server jsonl logs, `node game-panels-check.mjs <incremental> phase-05_ negative`
Results: build OK · typecheck OK · lint 0 errors · tests 7205/7205 (424 suites) · coverage harmfulAffects and NegativeAffectsPanel 100/100/100 · browser 9/9, no page problems
Tests added/updated: `features/affects/harmfulAffects.test.ts`, `components/gamePanels/NegativeAffectsPanel.test.tsx` (new)
Edge cases covered: E11 (unit: each named effect, each location and sign, sex and none ignored, the four buffs; browser: poison, blindness, frenzy absent, armor class penalty)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: phase-05_negative.png, phase-05_negative-light.png
Docs: `docs/game/custom-panels.md` (player: the rules) · `features/affects/.annotated`
Skipped verification: none

## Phase 6 — Tracking carried items (2026-12-20)
Commands: the Phase 3 gate commands, coverage with the JSON reporter for the new folder, scripts measuring listing and message formats over the local game-server jsonl logs
Results: build OK · typecheck OK · lint 0 errors · all game-client tests passed (7309 plus one added after the gate run, 430 suites) · coverage features/inventory and characterRecords: every line and branch · no UI in this phase
Tests added/updated: `features/character/characterRecords.test.ts`, `features/inventory/{itemLine,inventoryListing,itemMessages,inventoryStore,inventoryCapture}.test.ts` (new), `pages/MainContainer.panels.test.tsx` (collected from the start)
Edge cases covered: C9, C12, C13, C23 (text fed one character at a time with colour codes and a bell), C24 and C27 (invented names only), C25 (the line assembler's cap; keyed listeners), C30, C31, E2-E9
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none (no UI)
Docs: `docs/game/custom-panels.md` (developer: carried items, formats) · `features/inventory/.annotated` (new), `features/character/.annotated`
Not read by design: drawing a card, emptying a bag, depositing, sacrificing; the next `inventory` corrects the list.
Skipped verification: none

## Phase 7 — Inventory panel (2026-12-20)
Commands: the Phase 3 gate commands, `docker compose … up -d --build --no-deps game-client`, `node game-panels-check.mjs <incremental> phase-07_ inventory`
Results: build OK · typecheck OK · lint 0 errors · tests 7330/7330 (433 suites) · coverage worn.ts and InventoryPanel: every branch · browser 13/13, no page problems
Tests added/updated: `features/equipment/{worn,equipment-store.worn}.test.ts`, `components/gamePanels/InventoryPanel.test.tsx` (new), `features/equipment/{eq-parse,eq-delta-parse}.test.ts`, `hooks/useEquipmentDeltas.test.tsx`
Edge cases covered: E1 (two rings listed: unit and browser), E14 (old snapshot read from slots), E26 (the named ring leaves), C21 (marks and states read through text and role), hidden items survive a new listing, long list scrolls inside the panel
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: phase-07_inventory.png, phase-07_inventory-light.png
Docs: `docs/game/custom-panels.md` (player: inventory) · `docs/game/user-equipment.md` (worn list) · `features/equipment/.annotated`
Note: the first browser run failed because the mock prompt did not end with a newline or contain `tnl>`; the logs show the game's does (2 of about 56,000 item lines shared a line with a prompt). The mock was corrected.
Skipped verification: none

## Phase 8 — Tracking abilities (2026-12-20)
Commands: the Phase 3 gate commands, scripts studying ability listings in the local game-server jsonl logs
Results: build OK · typecheck OK · lint 0 errors · tests 7352/7352 (436 suites) · coverage features/abilities, blockReader, listingCapture, inventory: every branch · no UI in this phase
Tests added/updated: `features/abilities/{abilityListing,abilityStore,abilityCapture}.test.ts` (new), `pages/MainContainer.panels.test.tsx`; the inventory tests pass unchanged over the shared reader
Edge cases covered: C9, C12, C13, C23-C25, C31, E9, E18, E19
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none (no UI)
Docs: `docs/game/custom-panels.md` (developer: abilities, new listings) · `features/abilities/.annotated` (new), `features/terminal/.annotated`, `features/character/.annotated`
Skipped verification: none

## Phase 9 — Ability panel and class resource stubs (2026-12-20)
Commands: the Phase 3 gate commands (tests in four shards); `pnpm exec jest --config jest.config.cjs --runInBand` with coverage on the two new test files; `game-panels-check.mjs ... phase-09_ abilities`
Results: build OK · typecheck OK · lint 0 errors · tests 7365/7365 (438 suites) · coverage `AbilityPanel.tsx`, `abilityGroups.ts`, `classResources.ts`: 100% statements/branches/functions/lines · browser 9/9, 0 page problems
Tests added/updated: `features/abilities/abilityGroups.test.ts`, `components/gamePanels/AbilityPanel.test.tsx` (both new)
Edge cases covered: C7, C21, E27; catalog unavailable (unit tests); layout and dim text readable in the default and light themes (browser, contrast 16.4/7.9 and 11.9/6.4)
Classifiers proposed / approved and added / declined: none
API: `GET /api/web/maps/autoleveling/classes` on the dev stack -> 200, `{ classes: [50] }`, each ability `{ name, type, level, groups[] }`
Incremental screenshots: phase-09_abilities.png, phase-09_abilities-groups.png, phase-09_abilities-layout.png, phase-09_abilities-light.png
Docs: `docs/game/custom-panels.md` (player: abilities; developer: files, ability groups) · `features/abilities/.annotated`
Notes: the first browser run failed the class-group check because it read the panel before the class list had arrived; the check now waits for it, and the rerun passed. That run also led to A11.
Skipped verification: none

## Documentation impact: findings that need no change (2026-12-20)
- `.ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md`: unrelated change: this item did not edit userScriptRuntime.ts
- `.ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md`: checked, still accurate: a dated review record; the change only adds a help section
- `.ai-code-review/20261017-1350-pr160-crafting-helper/review.md`: checked, still accurate: a dated review record; the change only adds a help section
- `.claude/skills/copilot-train/SKILL.md`: unrelated change: this item did not edit memory.ts
- `.claude/skills/implement-plan/SKILL.md`: unrelated change: this item did not edit memory.ts, search.ts
- `.claude/skills/pr-package/SKILL.md`: unrelated change: this item did not edit memory.ts
- `.claude/skills/pr-review/SKILL.md`: unrelated change: this item did not edit memory.ts
- `.claude/skills/propose-work/SKILL.md`: unrelated change: this item did not edit search.ts
- `.claude/skills/report-bug/SKILL.md`: unrelated change: this item did not edit search.ts
- `.claude/skills/scope-work/SKILL.md`: unrelated change: this item did not edit search.ts
- `.claude/skills/shattered-plugin/SKILL.md`: unrelated change: this item did not edit memory.ts
- `.claude/skills/tech-debt/SKILL.md`: unrelated change: this item did not edit memory.ts, search.ts
- `.claude/skills/tech-plan/SKILL.md`: unrelated change: this item did not edit memory.ts, search.ts
- `.github/copilot-instructions.md`: unrelated change: this item did not edit memory.ts
- `ai-template/plugin-authoring.md`: unrelated change: this item did not edit memory.ts
- `apps/auth-server/README.md`: unrelated change: this item did not edit memory.ts
- `apps/dsl-log-preview/README.md`: unrelated change: this item did not edit search.ts
- `apps/psd-viewer-server/README.md`: unrelated change: this item did not edit memory.ts
- `CLAUDE.md`: unrelated change: this item did not edit memory.ts, search.ts
- `CONTRIBUTING.md`: unrelated change: this item did not edit search.ts
- `DISCLAIMER.md`: unrelated change: this item did not edit search.ts
- `docs/agent/auth-service.md`: unrelated change: this item did not edit memory.ts
- `docs/agent/services-map.md`: unrelated change: this item did not edit audited.ts
- `docs/architecture/Emitted Events.md`: checked, still accurate: the hook emits the same events; it now also reads the arms wear message and keeps the stored worn list
- `docs/auth-client.md`: unrelated change: this item did not edit search.ts
- `docs/auth-server.md`: unrelated change: this item did not edit memory.ts, destination.ts, search.ts
- `docs/claude/emulator-testing.md`: unrelated change: this item did not edit memory.ts, destination.ts
- `docs/claude/tool-lookup.md`: unrelated change: this item did not edit search.ts
- `docs/claude/work-item-workflow.md`: unrelated change: this item did not edit memory.ts
- `docs/claude/working-posture.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/characters.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/claude-training.md`: unrelated change: this item did not edit memory.ts, audited.ts
- `docs/copilot/connection-labels.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/hints.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/log-pipeline.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/models.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/persona-feedback.md`: unrelated change: this item did not edit search.ts
- `docs/copilot/README.md`: unrelated change: this item did not edit memory.ts, audited.ts
- `docs/copilot/server-api.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/teacher-loop.md`: unrelated change: this item did not edit memory.ts
- `docs/copilot/training-scenarios.md`: unrelated change: this item did not edit destination.ts, audited.ts, findRoute.ts
- `docs/docker.md`: unrelated change: this item did not edit memory.ts
- `docs/game/autopilot.md`: unrelated change: this item did not edit memory.ts
- `docs/game/chat-panes.md`: unrelated change: this item did not edit memory.ts, runtimeSingleton.ts, userScriptRuntime.ts
- `docs/game/emergency-stop.md`: unrelated change: this item did not edit memory.ts
- `docs/game/questbot.md`: unrelated change: this item did not edit destination.ts, search.ts
- `docs/mud-builder/README.md`: unrelated change: this item did not edit memory.ts, destination.ts, search.ts, audited.ts
- `docs/scripting/plugins.md`: unrelated change: this item did not edit destination.ts, search.ts
- `docs/scripting/script-samples/legacy-tell-sound.md`: unrelated change: this item did not edit destination.ts
- `docs/scrum-poker.md`: unrelated change: this item did not edit memory.ts, tls-dev.conf
- `docs/shattered-maps/app.md`: unrelated change: this item did not edit audited.ts
- `docs/shattered-maps/builder-export.md`: unrelated change: this item did not edit audited.ts
- `docs/shattered-maps/continent-layout.md`: unrelated change: this item did not edit search.ts, audited.ts
- `docs/shattered-maps/discovery.md`: unrelated change: this item did not edit audited.ts
- `docs/shattered-maps/import-azah.md`: unrelated change: this item did not edit destination.ts
- `docs/shattered-maps/legend.md`: unrelated change: this item did not edit WorldMapWindow.tsx, destination.ts
- `docs/shattered-maps/locating.md`: unrelated change: this item did not edit WorldMapWindow.tsx, destination.ts, search.ts, findRoute.ts
- `docs/shattered-maps/log-audit.md`: unrelated change: this item did not edit audited.ts
- `docs/shattered-maps/placement-tool-how-to.md`: unrelated change: this item did not edit audited.ts
- `docs/shattered-maps/placement-tool.md`: unrelated change: this item did not edit audited.ts
- `docs/shattered-maps/room-popup.md`: unrelated change: this item did not edit WorldMapWindow.tsx
- `docs/shattered-maps/schema.md`: unrelated change: this item did not edit memory.ts
- `docs/shattered-maps/terrain.md`: unrelated change: this item did not edit parseRoom.ts, audited.ts
- `docs/shattered-maps/verification.md`: unrelated change: this item did not edit memory.ts
- `docs/shattered-maps/worlds.md`: unrelated change: this item did not edit memory.ts, WorldMapWindow.tsx, search.ts, audited.ts
- `docs/standards/csharp.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/admin-tooling.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/dependency-remediation.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/expo-native-upgrade.md`: unrelated change: this item did not edit destination.ts
- `docs/standards/edge-cases/game-data-privacy.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/live-stream-views.md`: unrelated change: this item did not edit memory.ts
- `docs/standards/edge-cases/local-stored-assets.md`: unrelated change: this item did not edit memory.ts
- `docs/standards/edge-cases/mobile-screen-insets.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/moved-projects.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/public-page-content.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/public-page-seo.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/search-filters.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/theming-dark-mode.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/web-archive-crawl.md`: unrelated change: this item did not edit search.ts
- `docs/standards/edge-cases/work-item-folders.md`: unrelated change: this item did not edit search.ts
- `docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md`: unrelated change: this item did not edit memory.ts, userScriptRuntime.ts, search.ts
- `docs/superpowers/specs/2026-09-17-crafting-orders-design.md`: unrelated change: this item did not edit destination.ts
- `docs/web-server.md`: unrelated change: this item did not edit memory.ts

## Phase 10 — Help, privacy, themes and final checks (2026-12-20)
Commands: the gate with four test shards, each with coverage of the new folders, merged · `game-panels-check.mjs ... phase-10_ <all sections> --showcase` · `theme-check.mjs` for powder-punch, high-contrast and level-9 with `APP_URL` on the dev stack · `check-doc-impact.mjs`
Results: build OK · typecheck OK · lint 0 errors (5 warnings) · tests 7370/7370 (438 suites) · coverage of 34 new or moved files: statements 99.48%, branches 98.95%, functions 99.69% · browser 85/85, 0 page problems · doc-impact 0 unresolved
Not covered, because it cannot be reached: `PanelFrame.tsx` `ignoreEscape` (the window layer requires a handler and never calls it with `escape: false`), `PanelHost.tsx` `character.name ?? ''` (a type guard: a key implies a name), `affectsStore.ts` the last two sort tie-breaks (entries equal that far are merged before sorting; logic moved unchanged from `useAffectsBlock`)
Tests added/updated: `components/ScriptingHelpModal.test.tsx` (help section), `components/gamePanels/PanelHost.test.tsx` (keyboard back after a typed name), `features/affects/affectsStore.test.ts` (bare list, missing modifier)
Edge cases covered: C17, C19, C20 (theme audit: all 30 reachable surfaces, the panel manager and the four panels among them, have no text a theme makes harder to read than the default theme), C29 (`PRIVACY.md`), E28 (unit and browser)
Theme audit, checks that failed for reasons outside this item: the palette comparisons expect `#000000`-style colours and the built stylesheet writes `#000` (all three themes); the dev nginx content-security policy blocks the map's request to `web-server.shatteredarchive.dev` (a console error on the map surface; `deploy/nginx/includes/tls-dev.conf` is changed by other work). `simulacrum-admin` is not reachable without its role.
Fixed on the way: a name added in the critical buffs panel left the keyboard in the panel (A12); an unused fallback in `PanelHost.tsx` removed.
Classifiers proposed / approved and added / declined: OVERLAY-04 approved and added
API: none in this phase
Incremental screenshots: phase-10_showcase-panels.png, phase-10_showcase-manager.png, phase-10_showcase-detached.png, phase-10_showcase-light.png, and the phase-10_ shots of every section
Docs: `docs/game/custom-panels.md` (flows, keyboard) · in-app help "Game Panels" (`ScriptingHelpModal.tsx`) · `PRIVACY.md` · `components/gamePanels/.annotated`
Skipped verification: C28 only (second monitor)

## Screenshots
**Incremental screenshots (progress, git-ignored):** `screenshots/incremental/phase-02_*` to `phase-10_*`
**Final showcase screenshots (shipped with the PR):**
- `screenshots/showcase/showcase_01_panels.png`
- `screenshots/showcase/showcase_02_detached.png`
- `screenshots/showcase/showcase_03_manager.png`
- `screenshots/showcase/showcase_04_light-theme.png`

## Final state (2026-12-20)
Game client: build OK · typecheck OK · lint 0 errors · tests 7370/7370 (438 suites) · coverage as in Phase 10 · browser 85/85 · doc impact: 0 unresolved.

Files, under `apps/game-client/src/`:
- new folders: `components/gamePanels/`, `features/abilities/`, `features/character/`, `features/gamePanels/`, `features/inventory/`
- new: `features/terminal/{blockReader,lineAssembler}.ts`, `features/affects/harmfulAffects.ts`, `features/equipment/worn.ts`, `hooks/usePopoutWindow.ts`, `styles/GamePanels.module.scss`, `pages/MainContainer.{equipment,panels}.test.tsx`
- changed: `features/affects/affectsStore.ts`, `features/equipment/{eq-delta-parse,eq-parse,equipment-store,equipment-types}.ts`, `hooks/{useAffectsBlock,useEquipmentDeltas,useWindowLayer}.ts`, `components/{MainMenuBar,ScriptingHelpModal}.tsx`, `pages/MainContainer.tsx`, `testing/{fakeIndexedDb,mainContainerHarness}`, and the tests beside them

Outside it: `PRIVACY.md`, `docs/game/{custom-panels,user-equipment}.md`, `docs/context.md`, `docs/themes/creating-a-theme.md`, `docs/standards/edge-cases/{game-text-state,second-window,overlay-layout,test-environments}.md`. In `Shattered-AI`: `tools/browser-test/game-panels-check.mjs` (new), `tools/browser-test/lib/theme-surfaces.mjs` (two surfaces).
