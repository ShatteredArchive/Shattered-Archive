# Test results: Untested menu items and handlers in MainMenuBar and MainContainer

## Baseline (2026-12-04, release/dev @ 36a603ea, before Phase 1)

Commands: `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client test` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm exec eslint <the four production files and the harness>`
Results: typecheck OK · tests 4679/4679 in 289 suites · build OK · lint 0 errors, 3 warnings (existing, in `useMainContainer.ts` and `MainContainer.tsx`; not touched by this work).
Targeted coverage baseline: see tech-plan.md "Baseline".
Note: the working tree held the owner's uncommitted autopilot changes under `apps/game-client/src/components/wizard/`, `features/autoleveling/` and `apps/web-server/`; they are not part of this work.

API checks and UI screenshots: none planned (test-only work; the completion gate's `ui` kind does not apply: no JSX changes).

## Phase 1 — MainMenuBar items, toggles and close behaviour (2026-12-04)
Commands: `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns "components/MainMenuBar" --coverage --coverageReporters=text --collectCoverageFrom=apps/game-client/src/components/MainMenuBar.tsx` · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client test` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm exec eslint <file> --max-warnings=0` · `pnpm exec prettier --check <file>`
Results: build OK · typecheck OK · lint OK (0 warnings) · prettier OK · tests 4708/4708 in 290 suites (baseline 4679 + 29 new) · coverage `MainMenuBar.tsx` 100 stmts / 100 branches / 100 funcs / 100 lines (baseline 42.66 / 70 / 27.58 / 42.25)
Tests added/updated: `components/MainMenuBar.items.test.tsx` (new, 29 tests): identity style mock proof; 11 items (handler called once, no other handler, menu closed and not reopened); 6 root toggles; switching roots; Settings sub menu reset; outside click on the body and on the window itself; click on the bar keeps the menu open; listener removed on unmount and a stale listener call is harmless; 5 external links (href, target, rel, menu stays open)
Edge cases covered: T1 (RTEST-01: the identity mock is proven by the closed/open class test; the Phase 6 mutation M2 re-proves it) · E1 (body click, window click, click on the bar) · E2 (toggle, switch, Settings reset) · E3 (each of 11 items) · E13 menu half (removeEventListener with the added function)
Classifiers proposed / approved and added / declined: none new in this phase
API: none in this phase (test-only work)
Incremental screenshots: none (no JSX change; the completion gate's `ui` kind does not apply)
Docs: none changed in this phase (owned by Phase 6) · no end-user effect: test-only
Doc impact: `docs/game/autopilot.md` is listed because of the owner's uncommitted autopilot edits (`CombatStep.tsx`, `ReviewStep.tsx`, `autoleveling-cast-outcome.ts`): unrelated change: owner's autopilot work, not this item.
Skipped verification: none

## Phase 2 — Settings items with the real modals, and the emitted event (2026-12-04)
Commands: focused jest on components/MainMenuBar (coverage of MainMenuBar.tsx and useMainMenuBar.ts) · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client test` · eslint `--max-warnings=0` and prettier `--check` on the new file · `node scripts/check-doc-impact.mjs <item folder>`
Results: typecheck OK · lint OK · prettier OK · tests 4716/4716 in 291 suites (Phase 1: 4708, plus 8 new) · coverage `MainMenuBar.tsx` 100/100/100/100 · `useMainMenuBar.ts` 86.53 stmts / 50 branches / 75 funcs / 88.88 lines (uncovered 41-42 and 70-72: Phase 3) · build not run (Phases 2-5 change no file the build includes; Phases 1 and 6 run it)
Tests added/updated: `components/MainMenuBar.settings.test.tsx` (new, 8 tests): Settings opens beside the Game menu and a second click closes only the sub menu; Graphics, Audio and Accessibility each close the menu, show the REAL modal and hide it again from the modal's own close button; Escape closes a modal opened from the menu; a modal reopens after closing; Accessibility Save emits exactly one `accessibility-updated` event whose detail is `{ next }` with the saved split character, and closes the dialog; closing without Save emits nothing and stores nothing
Edge cases covered: E4 (Settings toggle) · E5 menu half (real modals open and close; the "no event argument" half is Phase 3) · E6 (payload shape pinned, one event per save, none without save) · T3 / EVENTBUS-01 (the observer is a plain `window.addEventListener` removed in `finally`; no `ListenEvent`) · T1 (identity style mock again)
Real modals under jest: all three (Graphics, Audio, Accessibility) import and render with no stub; the Audio modal's browser calls (indexedDB, AudioContext) sit inside functions these tests do not trigger. No amendment needed.
Classifiers proposed / approved and added / declined: none new in this phase
API: none · Incremental screenshots: none (no JSX change)
Docs: `docs/game-client.md` updated: the `accessibility-updated` block now states the emitter (once per Save), the `{ next }` payload, both listeners and the known mismatch with the `RuntimeSingleton` listener (which reads a top-level `commandSplitChar`). No end-user effect: test-only.
Doc impact: 0 unresolved (1 already recorded: `docs/game/autopilot.md`, unrelated change: the owner's autopilot edits)
Skipped verification: none

## Phase 3 — The hooks, the dead-code candidates and who uses them (2026-12-04)
Commands: focused jest on `hooks/useMainMenuBar|hooks/useMainContainer.menuState|components/MainMenuBar` with coverage of the two hook files · `pnpm typecheck` · eslint `--max-warnings=0` and prettier `--check` on the three test files · the consumer search below
Results: typecheck OK · lint OK · prettier OK · focused run 70/70 (7 suites) · coverage `useMainMenuBar.ts` 100/100/100/100 (was 48.07 / 0 / 12.5 / 55.55) · `useMenuState` (`useMainContainer.ts:365-411`) fully executed (the file's other 80% is the real layout and CSS hooks: out of scope, listed in Risks)
Tests added/updated: `hooks/useMainMenuBar.test.ts` (new, 16 tests: every member including `toggleGameSettingsSection`, `openGameSettingsSection` and the Creature Lore trio; open without an event argument for all four modals; independence of the four flags) · `hooks/useMainContainer.menuState.test.ts` (new, 5 tests, the real hook imported with only `luaRuntime` and `audio-runtime` mocked; no seam or production change needed) · `features/connection/connectionId.test.ts` (extended by 1 test, 49 combinations of host and port; the existing tests are untouched)
Edge cases covered: E5 hook half (open without an event) · E7 (all members tested; consumer search below) · E8 (the id is never empty, so the guard at `MainContainer.tsx:249-251` cannot be true)

### Consumer search (E7), who uses the dead-code candidates
The candidates: `useMenuState`, `openGameSettingsSection`, `toggleGameSettingsSection`, `isCreatureLoreModalOpen`, `openCreatureLoreModal`, `closeCreatureLoreModal`, and the guard `if (!connectionId) return;` (`MainContainer.tsx:249-251`).
1. Names across every repo under `C:/Projects` (`grep -rIlE "<the seven names>"`, excluding `node_modules`, `dist`, `.git`, `coverage`, `bin`, `obj`, plan folders and `.qwen`): ShatteredArchive, shatteredarchive-mobile, DSL, DslScripts, DslMapper, DslLogViewer, Shattered-AI, merc-mud, Shattered-Story. Only ShatteredArchive has hits, all in: `MainMenuBar.tsx` (uses `useMainMenuBar`, but destructures none of the five unused members), the two hook files that define them, `components/.flows` and `docs/game/user-account.md` (both only describe `useMainMenuBar`), and the three new test files. An earlier unfiltered run also listed one qwen test-generator state file under Shattered-AI (a tool's bookkeeping about these files, not a consumer).
2. Emitted events: every `shatteredarchive:` / `game:` string literal in non-test game-client source (a small node script, 70 distinct names) was read. None asks for a menu or window to open. The events that reach the files under test are: `shatteredarchive:connection-changed` (emitted by `MainContainer.tsx` only; listened by `RuntimeSingleton`), `shatteredarchive:accessibility-updated` (emitted by the Accessibility modal; listened by `RuntimeSingleton` and `useUserCssOverrides`), `shatteredarchive:graphics-config-changed` (emitted by the Graphics modal), `shatteredarchive:hud-theme-changed` (emitted by `hudThemeStore`; listened by `MainContainer`) and `shatteredarchive:plugin-config-persist` (emitted by plugins through `pluginConfigPersist.ts`; listened by `MainContainer`). They are the surfaces other services use: the first two are tested in Phases 2 and 5, the last in Phase 5. The dead-code candidates are not reachable through any of them.
3. Plugin, user-script and service surfaces: `Grep` for `openModal|openWindow|openMenu|toggleMenu|showModal|openDialog|open<X>Modal` across `types/`, `utils/`, `sdks/`, `services/`, `apps/game-client/src/features` and `docs/userscripts`: no match. No plugin or script API can open a window or toggle a menu.
4. Result: no consumer found. The candidates are kept and tested (the owner's decision); whether to remove them is left to the owner. The guard stays uncovered by design (E8).

Full package run: 4736/4736 in 293 suites. Doc impact: 0 unresolved (1 already recorded: `docs/game/autopilot.md`, unrelated change).
API: none · Incremental screenshots: none (no JSX change)
Docs (Phase 3): none changed; `docs/game/user-account.md` (lines 131-134): checked, still accurate: it says `useMainMenuBar.ts` owns only dropdown and submenu state, which is still true and no production code changed.
Skipped verification: none

## Phase 4 — Harness handles and the MainContainer menu handlers (2026-12-04)
Commands: focused jest on `pages/MainContainer` (all 9 suites) with coverage of `MainContainer.tsx` · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client test` · eslint `--max-warnings=0` and prettier `--check` on the three files · `node scripts/check-doc-impact.mjs <item folder>`
Results: typecheck OK · lint OK · prettier OK · tests 4754/4754 in 294 suites (Phase 3: 4736, plus 18 new) · `MainContainer.tsx` coverage 94.11 stmts / 66.66 branches / 95.38 funcs / 95.9 lines (baseline 82.84 / 66.66 / 64.61 / 88.88); uncovered now: 137, 142 (terminal slot, Phase 5), 250 (the unreachable guard, E8), 315-318 (plugin config persist, Phase 5) · build not run (test files and the test harness only)
Tests added/updated: `pages/MainContainer.menu.test.tsx` (new, 18 tests): Connect, Account, Library, Equipment and Custom Styles each call their own opener once and no other; Autopilot, Script Sandbox, Manage Plugins, Identify Object, Creature Lore and Scripting each open only their own window and the window closes itself; two windows stay independent; a window reopens; Custom Styles modal (real): Save & Apply, Preview, Discard Draft, Cancel and the close cross call the right callbacks, keystrokes reach the page and Save & Apply uses the latest text
`testing/mainContainerHarness.tsx` (edited): exports `mockMain`, `mockStyle`, `mockPlugins` and `resetMainContainerHarness()`; the three factories return their stable spies. `testing/windowStub.tsx` (new helper, amendment A1).
Edge cases covered: T2 / RTEST-02 (spies reachable and asserted; the Phase 6 mutation M3 re-proves it) · E9 (callbacks proven; two findings pinned as built: Preview persists the draft exactly like Save & Apply, and Discard Draft closes the modal twice because both the discard and the close callbacks close it) · E10 (independence) · E14 (the eight existing MainContainer suites, run unchanged against the changed harness, pass: 9 suites / 42 tests)
Classifiers proposed / approved and added / declined: none new in this phase
API: none · Incremental screenshots: none (no JSX change)
Docs and indexes: `testing/.annotated` written in this phase instead of Phase 6 (amendment A2): entries for `mainContainerHarness.tsx` (import first, why the handles exist, reset in beforeEach) and `windowStub.tsx` (the `require` inside the factory), and the two existing `worldIndexFixture.ts` entries merged into one with every word kept (the index hook rejected any insertion while the file held a duplicate entry for one file). Doc impact: 0 unresolved (1 already recorded, unrelated).
Skipped verification: none

## Phase 5 — MainContainer effects and emitted events (2026-12-04)
Commands: focused jest on `pages/MainContainer` (10 suites) with coverage of `MainContainer.tsx` · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client test` · eslint `--max-warnings=0` and prettier `--check` on the two files · `node scripts/check-doc-impact.mjs <item folder>`
Results: typecheck OK · lint OK · prettier OK · tests 4766/4766 in 295 suites (Phase 4: 4754, plus 12 new) · `MainContainer.tsx` 98.52 stmts / 91.66 branches / 98.46 funcs / 99.41 lines (baseline 82.84 / 66.66 / 64.61 / 88.88); the only line left is 250, the guard `if (!connectionId) return;` that E8 proves unreachable · build not run (test files and the test harness only)
Tests added/updated: `pages/MainContainer.effects.test.tsx` (new, 12 tests): `connection-changed` payload `{ connectionId, host, port }` for no connection, a custom server and the DSL host; emitted once on mount, again on a host or port change, not on a plain re-render; its `connectionId` equals the id the per-connection stores got in the same render · plugin-config persist: patch keys win and other saved keys stay, a record with no saved config gets just the patch, an uninstalled plugin writes nothing, no plugin id / empty id / no patch are ignored before any lookup · terminal hand-off: the terminal sits inside the classic shell's slot and the very same node is inside the compact shell's slot after a theme switch (not remounted) · after unmount every `resize`, theme and plugin-config listener the page added was removed, and a later plugin save changes nothing
`testing/mainContainerHarness.tsx` (edited again): the three shell stubs put `terminalSlotRef` on their element (their text is unchanged; all 9 existing MainContainer suites still pass).
Edge cases covered: T3 / EVENTBUS-01 (a plain `window.addEventListener` observer, no `ListenEvent`) · T4 / CONNLIFE-03 (event id equals the stores' id, 3 hosts) · T5 / SETTINGS-04 (the patch route merges onto the saved record, 5 cases) · E11 (same terminal node moved between shells) · E12 (once per change) · E13 (all three app subscriptions removed) · E14 (existing suites unchanged and green)
Classifiers proposed / approved and added / declined: none new in this phase
API: none · Incremental screenshots: none (no JSX change)
Docs and indexes: `docs/game-client.md` updated: the `connection-changed` block now names `MainContainer` as the only emitter, when it fires, and the real payload `{ connectionId, host, port }` (it said `{ connectionId? }` and "UI"). `testing/.annotated`: the harness entry gained the shell-slot gotcha. Doc impact: 0 unresolved (1 already recorded, unrelated).
Skipped verification: none

## Phase 6 — Full checks, mutation spot-checks, indexes and documentation (2026-12-04)
Commands: coverage run (focused jest over `components/MainMenuBar|pages/MainContainer|hooks/useMainMenuBar|hooks/useMainContainer`, `--coverageReporters=text --coverageReporters=json --coverageDirectory=<scratchpad>`) plus a small script over the JSON to list never-called functions and unexecuted branches · six mutation runs (below) · `pnpm lint` · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm --filter @shatteredarchive/game-client test` · prettier `--check` on the nine test and harness files · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint 0 errors, 294 warnings (cap 300; the new files were also linted alone with `--max-warnings=0`: clean) · prettier OK · tests 4768/4768 in 295 suites (baseline 4679 in 289: +89 tests, +6 suites; the +2 over Phase 5 are the two tests added in this phase, A3)

### Coverage, final against baseline (the four files; lines / branches / functions)
| File | Baseline | Final | Left |
|---|---|---|---|
| `components/MainMenuBar.tsx` | 42.25 / 70 / 27.58 | 100 / 100 / 100 | none; no never-called function, no unexecuted branch |
| `hooks/useMainMenuBar.ts` | 55.55 / 0 / 12.5 | 100 / 100 / 100 | none |
| `pages/MainContainer.tsx` | 88.88 / 66.66 / 64.61 | 99.41 / 91.66 / 98.46 (run after A3: no never-called function) | 3 unexecuted branches, all accounted for: `:73` the `typeof window === 'undefined'` server-side arm (jsdom always has a window), `:216` the `!runtime \|\| cancelled` arm inside the Copilot-only block (the Copilot item's code, not this item's), `:249` the `if (!connectionId) return;` guard (E8: proven unreachable, kept on purpose) |
| `hooks/useMainContainer.ts` | 0 / 0 / 0 | 20.11 / 6.66 / 17.02 | only `useMenuState` (365-411) is in scope; the other 80% (layout sizing, CSS overrides, the main container modals) is mocked in every suite and is raised in the owner notes |
The never-called-function list found one thing the plan missed: the resize handler (`MainContainer.tsx:77`) was never called, because the existing page tests dispatch `resize` before the page mounts. Fixed by two tests (amendment A3): resize after mount (E15) and a theme event with no id (E16).

### Mutation spot-checks (6.2): each production line changed, the focused tests run, the change reverted
| Id | Change | Tests that failed | Proves |
|---|---|---|---|
| M1 | removed `closeAllMenus()` from the Connect item | 1 of 29 (`MainMenuBar.items`) | E3 |
| M2 | dropped the `subMenuOpen` class from the File sub menu | 6 of 29 (`MainMenuBar.items`) | T1 / RTEST-01, E2 |
| M3 | passed `handleOpenIdentifyObject` as `onOpenCreatureLore` | 2 of 18 (`MainContainer.menu`) | T2 / RTEST-02, E10 |
| M4 | dropped `...(record.userConfig ?? {})` from the persist listener | 1 of 14 (`MainContainer.effects`) | T5 / SETTINGS-04 |
| M5 | renamed `connectionId` in the `connection-changed` payload | 4 of 14 (`MainContainer.effects`) | T3, T4, E12 |
| M6 | removed the `DispatchEvent` of `accessibility-updated` | 1 of 8 (`MainMenuBar.settings`) | E6 |
After each run the change was reverted by hand; `git diff --stat` of `MainMenuBar.tsx`, `MainContainer.tsx`, `AccessibilitySettingsModal.tsx`, `useMainMenuBar.ts` and `useMainContainer.ts` is empty.

### Documentation and indexes
- Updated: `docs/game-client.md` (the `accessibility-updated` block, Phase 2; the `connection-changed` block, Phase 5); `testing/.annotated` (Phase 4, amendment A2, and the shell-slot gotcha in Phase 5); `components/.annotated` (MainMenuBar entry: CSS-module classes are `undefined` under jest, identity mock, real Settings modals) and `pages/.annotated` (MainContainer entry: harness handles, the two new test files, the resize-before-mount gotcha, the unreachable guard).
- `hooks/.ai-context`: checked, still accurate: only test files were added there; it describes the hooks, none changed.
- Doc impact dispositions (from the plan's Edit map): `docs/game/user-account.md`, `docs/copilot/client.md`, `docs/game/simulacrum-admin.md`, `docs/shattered-maps/surfaces.md`, `docs/game/contribute.md`, `docs/game/plugin-config.md`, `docs/themes/creating-a-theme.md`, `docs/themes/gotchas.md`, `docs/themes/README.md`, `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`, `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md`: checked, still accurate: test-only change, none of the production files they name was edited. The two `.ai-code-review/...` files: unrelated change: historical review notes. `docs/game/autopilot.md`: unrelated change: the owner's autopilot edits.
- Not added: a developer doc for the menu (no feature created or changed) and an end-user doc (no user-visible effect). `docs/standards/edge-cases/react-component-tests.md` and its index row exist (written 2026-12-04 with the owner's approval, Origin = this item).

## Final state (2026-12-04)
Build OK · typecheck OK · lint 0 errors · prettier OK · game-client tests 4768/4768 in 295 suites · coverage as in the table above · doc impact: 0 doc(s) naming a changed file and 0 folder index(es) unresolved (1 already recorded: unrelated).
Incremental screenshots (progress, git-ignored): none. Final showcase screenshots (shipped with the PR): none. Reason: no JSX or served page changed (test files, a test harness and documentation only), so the completion gate's `ui` kind does not apply; there is no API check either.
Files added (7): `components/MainMenuBar.items.test.tsx`, `components/MainMenuBar.settings.test.tsx`, `hooks/useMainMenuBar.test.ts`, `hooks/useMainContainer.menuState.test.ts`, `pages/MainContainer.menu.test.tsx`, `pages/MainContainer.effects.test.tsx`, `testing/windowStub.tsx`, plus `docs/standards/edge-cases/react-component-tests.md`.
Files changed: `testing/mainContainerHarness.tsx`, `features/connection/connectionId.test.ts` (one test added), `testing/.annotated`, `components/.annotated`, `pages/.annotated`, `docs/game-client.md`, `docs/standards/edge-cases/README.md` (index row). No production source file was edited (all under `apps/game-client/src/`).
Completion-gate marker for the final message: `OVERRIDE coverage: MainContainer.tsx:249-251 (the if (!connectionId) return; guard) can never be true, because connectionIdForHost always returns a non-empty string (proven by connectionId.test.ts); the owner decided to keep it, so no test can reach it. Lines 73 (server-side window check) and 216 (the Copilot-only block) are the same kind: unreachable under jsdom and owned by the Copilot item.`
