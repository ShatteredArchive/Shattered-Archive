# Tech plan: Untested menu items and handlers in MainMenuBar and MainContainer

Item: item.md · Scope: scope.md · Planned against: release/dev @ 36a603ea · Date: 2026-12-04
Standards: docs/standards/typescript.md (Formatting and lint, Naming and layout, Types, Async and state, Testing)  ·  Data classification: internal
Edge-case catalog: react-component-tests.md (RTEST), shared-event-bus.md (EVENTBUS), connection-lifecycle.md (CONNLIFE), persisted-settings-and-defaults.md (SETTINGS)  ·  Classifiers added (user-approved): RTEST-01, RTEST-02 (written to the catalog on 2026-12-04)

## Goal

Every menu item and open-modal handler in `MainMenuBar.tsx` and `MainContainer.tsx` has a test that clicks it and asserts what it opens, what closes, and what is emitted, and the effects the baseline coverage run listed as unreached are either tested or recorded as unreachable. No production file changes. The owner's decisions bind this plan: the three Settings items are tested with their real modals, and the dead-code candidates (`useMenuState`, five unused `useMainMenuBar` members, the `connectionId` guard) are **kept and tested** after finding who uses them, with attention to events other services can listen to.

## Baseline (measured 2026-12-04, `release/dev @ 36a603ea`, 11 suites, 38 tests, all passing)

Command: `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns "components/MainMenuBar|pages/MainContainer" --coverage --coverageReporters=text --collectCoverageFrom=<the four files>`.

| File | Stmts | Branch | Funcs | Lines | Uncovered lines |
|---|---|---|---|---|---|
| `components/MainMenuBar.tsx` | 42.66 | 70 | 27.58 | 42.25 | 90-175, 235-341 |
| `hooks/useMainMenuBar.ts` | 48.07 | 0 | 12.5 | 55.55 | 23-25, 35-37, 41-42, 46-48, 54-56, 62-64, 70-72 |
| `pages/MainContainer.tsx` | 82.84 | 66.66 | 64.61 | 88.88 | 137, 142, 250, 315-318, 367-389, 416, 439-448 (plus never-called handler functions that share a line with their definition) |
| `hooks/useMainContainer.ts` | 0 | 0 | 0 | 0 | 12-556 (the harness replaces the whole hook in every suite) |

What this corrects in the item and scope: the resize effect and the window-click effect are executed (lines 70-84 of `MainMenuBar.tsx`, 76-80 of `MainContainer.tsx`), but no test asserts on their result; `MainContainer.test.tsx:93-98` ("still opens the Autopilot wizard entry") only asserts the item's text exists and opens nothing; and `useMainContainer.ts`, the real hook, is 0% covered (out of scope beyond `useMenuState`; see Risks).

## Out of scope

- Any production edit (owner's decision: keep and test the dead-code candidates). Removal stays a later owner decision, recorded in `test-results.md`.
- The real `useMainContainer.ts` hook beyond `useMenuState` (0% covered; the harness mocks it).
- Fixing the `accessibility-updated` payload mismatch found below (reported, not changed).
- Redesigning the menu, the shells or the modals; the modals' own behaviour tests.

## Workflows (before and after)

No workflow changes: test-only work. No production file is edited, so no user flow, call sequence or state machine changes.

## Standards applied

`docs/standards/typescript.md`:
- Formatting and lint: `eslint.config.mjs` and prettier decide; run `pnpm exec prettier --check` on the files this plan adds (never the package-wide `format`, which writes).
- Naming and layout: tests are co-located next to the code (`MainMenuBar.items.test.tsx` beside `MainMenuBar.tsx`); the shared harness stays in `src/testing/`.
- Types: test files may use `any` for mocks and fixtures (the lint rule is off for them); no new `any` in the harness's exported handle types.
- Async and state: every subscription a test makes is removed in cleanup; a test proves that after unmount the app's own listeners (window click, resize, theme and plugin-config events) are gone.
- Testing: assert concrete observable behaviour and cover every added branch and error path; no test that only checks text exists.

## Edit map

All paths under `apps/game-client/src/` unless stated. "new" = file does not exist yet. Production files are listed only as the code under test (no edit).

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `components/MainMenuBar.items.test.tsx` | new | | Tests for the 11 items with modals mocked (Connect, Account, Script Sandbox, Custom Styles, Library, Equipment, Autopilot, Manage Plugins, Identify Object, Creature Lore, Scripting), root toggles, window-click close, links | 1 |
| `components/MainMenuBar.settings.test.tsx` | new | | Settings submenu with the real Graphics, Audio and Accessibility modals; the emitted `accessibility-updated` event | 2 |
| `hooks/useMainMenuBar.test.ts` | new | | Every member of `useMainMenuBar` (`useMainMenuBar.ts:11-105`), including the five `MainMenuBar` never uses | 3 |
| `hooks/useMainContainer.menuState.test.ts` | new | | `useMenuState` (`useMainContainer.ts:374`), imported for real with its two feature imports mocked | 3 |
| `features/connection/connectionId.test.ts` | 26-40 | `describe('connectionIdForHost'` | Add the case that proves the id is never empty (the premise of the unreachable guard at `MainContainer.tsx:249-251`) | 3 |
| `testing/mainContainerHarness.tsx` | 25-26 | `export const mockConn` | Export handles `mockMain`, `mockStyle`, `mockPlugins` and `resetMainContainerHarness()` | 4 |
| `testing/mainContainerHarness.tsx` | 40-59 | `usePlugins: (connectionId?` | Return the stable `mockPlugins.getInstallRecord` and `updatePluginConfig` spies | 4 |
| `testing/mainContainerHarness.tsx` | 86-117 | `jest.mock('../hooks/useMainContainer'` | Return `mockMain` and `mockStyle` values and spies instead of per-render `jest.fn()` | 4 |
| `testing/mainContainerHarness.tsx` | 5-18 | `jest.mock('../components/hud/DefaultThemeShell'` | The three shell stubs render a slot element wired to `terminalSlotRef`, keeping their text | 5 |
| `pages/MainContainer.menu.test.tsx` | new | | Each menu handler reaches its opener or opens its window; the Custom Styles modal callbacks | 4 |
| `pages/MainContainer.effects.test.tsx` | new | | `connection-changed` emission, plugin-config persist listener, terminal slot hand-off, listeners removed on unmount | 5 |
| `docs/game-client.md` | 487-497 and 526-536 | `### \`shatteredarchive:connection-changed\`` | The event docs name the payload the code sends | 2, 5 |
| `components/.annotated`, `pages/.annotated`, `testing/.annotated` (new) | MainMenuBar entry (45-46), MainContainer entries (3-6) | | Index entries (see Phase 6) | 6 |
| `.ai-plans/proposed/<slug>/test-results.md` | new | | Per-phase results, the consumer search, the doc-impact dispositions | all |

Documentation impact (`node scripts/check-doc-impact.mjs --files <the production files under test and the harness>`): 13 docs name those files and 4 folder indexes are untouched. Dispositions, owned by Phase 6 unless stated: `docs/game-client.md` is updated (Phases 2 and 5, the check lists it because the event docs name behaviour owned by these files); `docs/game/user-account.md` (lines 131-134 say `useMainMenuBar.ts` owns only dropdown state; still true, no code changes), `docs/copilot/client.md`, `docs/game/simulacrum-admin.md`, `docs/shattered-maps/surfaces.md`, `docs/game/contribute.md`, `docs/game/plugin-config.md`, `docs/themes/creating-a-theme.md`, `docs/themes/gotchas.md`, `docs/themes/README.md`, `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`, `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md` are recorded as `checked, still accurate: test-only change, the behaviour they describe is unchanged`; the two `.ai-code-review/...` files as `unrelated change`. Developer doc for the menu: none exists and no feature is created, so none is added (reason recorded). End-user doc: no user-visible effect.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| T1 | RTEST-01 | Open and closed menus differ only by a CSS-module class, and jest maps every class to `undefined` (`jest.style-mock.js` is `{}`) | Menu tests use a file-level identity style mock and prove it: the mutation "drop the open class" fails them | Phase 1 (1.1, 1.2), Phase 6 mutation M2 |
| T2 | RTEST-02 | The harness builds `jest.fn()` inside the `useMainContainer` and `usePlugins` factories, so no test holds a spy | `mockMain`, `mockStyle`, `mockPlugins` are exported, stable and reset in `beforeEach`; handler tests assert on them | Phase 4 (4.1, 4.2), Phase 6 mutation M3 |
| T3 | EVENTBUS-01 | A test that listens to `shatteredarchive:accessibility-updated` or `shatteredarchive:connection-changed` with `ListenEvent` and the default key would replace an app listener | Tests observe with plain `window.addEventListener` (outside the dispatcher registry) and remove it in cleanup; none uses `ListenEvent` | Phase 2 (2.3), Phase 5 (5.2) |
| T4 | CONNLIFE-03 | `connection-changed` is emitted from an effect, and per-connection stores are keyed by the same id | The payload's `connectionId` equals the id the per-connection hooks received in the same render, for the DSL game, no connection and a custom host:port | Phase 5 (5.2) |
| T5 | SETTINGS-04 | Plugin config can be written by a route other than the editor: a plugin sends a patch, `MainContainer` merges it onto the saved record (`MainContainer.tsx:313-320`) | Patch keys override, unrelated saved keys survive, a record without `userConfig` works, a missing `pluginId`, `patch` or record writes nothing | Phase 5 (5.3) |
| E1 | - | A click outside the menu bar (on the body, or an event whose target is not a Node) | Closes every open menu; a click inside the bar does not close it | Phase 1 (1.3) |
| E2 | - | Root toggles | Opening a root closes the previous one; clicking the open root closes it; switching root resets the Settings submenu | Phase 1 (1.2) |
| E3 | - | Each item does `stopPropagation`, `closeAllMenus`, then its handler | The handler runs exactly once, the menu is closed afterwards, and the click does not bubble into the root toggle (which would reopen it) | Phase 1 (1.1) |
| E4 | - | Clicking Settings (`MainMenuBar.tsx:121`) | Opens the level-2 submenu without closing the Game menu; a second click closes the submenu only | Phase 2 (2.1) |
| E5 | - | A Settings item opens a real modal | The menu closes, the modal shows its title, and its own close hides it again; with the handler called without an event argument (`openGraphicsModal()`) nothing throws | Phase 2 (2.2), Phase 3 (3.1) |
| E6 | - | Saving the Accessibility modal emits `shatteredarchive:accessibility-updated` with `{ next }` (`AccessibilitySettingsModal.tsx:100`); `RuntimeSingleton` reads `payload.commandSplitChar` (`runtimeSingleton.ts:304`) | The emitted payload shape is pinned by a test, exactly one event per save; the mismatch with the listener is recorded for the owner, not fixed | Phase 2 (2.3) |
| E7 | - | Members of `useMainMenuBar` that `MainMenuBar` never destructures, and `useMenuState` | Each behaves as named; a consumer search (code, docs, emitted events, plugin and script surfaces, sibling repos) is recorded before the owner decides on removal | Phase 3 (3.1-3.3) |
| E8 | - | The guard `if (!connectionId) return;` (`MainContainer.tsx:249-251`) | Proven unreachable by a test over empty, null, zero, NaN, whitespace and DSL host inputs; the line stays uncovered and is recorded, not removed | Phase 3 (3.4) |
| E9 | - | The Custom Styles modal's callbacks (`MainContainer.tsx:366-378`) | Save & Apply and Preview both call `saveUserCss(css)` then `closeStyleModal` (Preview also persists today: pinned as built, raised to the owner); Discard calls `discardDraft` then `closeStyleModal`; Cancel closes without saving | Phase 4 (4.3) |
| E10 | - | Windows opened from the menu keep independent state (Script Sandbox, Plugins, Identify, Creature Lore, Scripting Help, Autopilot) | Each opens its own window from its own item, closes from the window's own close, and opening one does not close another | Phase 4 (4.2) |
| E11 | - | Terminal hoist (`MainContainer.tsx:136-144`): the detached terminal host is moved into whichever shell's slot is attached | The host moves into the slot once the shell gives it a ref and keeps the same node when a second slot appears (the live xterm survives) | Phase 5 (5.4) |
| E12 | - | `connection-changed` emission (`MainContainer.tsx:248-257`) | Emitted once on mount and once per host or port change, not on an unrelated re-render; payload `{ connectionId, host, port }` | Phase 5 (5.2) |
| E13 | - | Subscriptions the app makes (window click in `MainMenuBar`, resize, theme-changed and plugin-config listeners in `MainContainer`) | After unmount none of them reacts (typescript.md, Async and state) | Phase 1 (1.3), Phase 5 (5.5) |
| E14 | - | The harness is shared by 8 existing suites | They all stay green with unchanged behaviour after the harness change | Phase 4 and 5 exit gates, Phase 6 |
| E15 | - | The window is resized AFTER the page mounted (the existing tests resize before it, when no listener exists) (amended: see A3) | The shell follows the width: narrow slate-amber shell at 600, the wide one again at 1440 | Phase 5 file, added in Phase 6 (A3) |
| E16 | - | A theme-changed event that names no theme (`MainContainer.tsx:88`) (amended: see A3) | Ignored; the shell stays, and an event that names a theme still switches it | Phase 5 file, added in Phase 6 (A3) |

Classifiers not applicable:
- EVENTBUS-02: no tracker is fed by more than one consumer in this work.
- CONNLIFE-01, -02, -04: no socket, no flag learned from the server, no command sent; the connection is a stub.
- OVERLAY-01, -02: no layout or portal change; jsdom cannot judge clipping and the modals are not edited.
- LOCAL-01..05: the jest config pins `__COPILOT_LOCAL__`, `__SIMULACRUM_ADMIN_LOCAL__` and `__MAP_HISTORY_LOCAL__` to false for client tests, and no flag, Dockerfile or compose file changes; the flagged items keep their own tests.
- SETTINGS-01..03, -05..09: no stored settings shape, default merge or migration changes (T5 covers the one write route this work reaches).
- TESTENV-01..04: jest in jsdom, no browser, emulator or device, no sign-in or cloud write.
- TH, ANSI, CMDTPL, RUNLOOP and the remaining files: the work builds no themed form, parses no game text and sends no command.

## Verification toolbox

All run from `C:/Projects/ShatteredArchive` (no bare `cd`; use `bash -c 'cd <dir> && <cmd>'` or absolute paths).

- Focused tests: `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns "<regex>" 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`.
- Package tests (the exit gate): `pnpm --filter @shatteredarchive/game-client test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"` (jest `--runInBand` is in the script; after an interrupted run check for leftover `jest-worker` processes).
- Coverage: the baseline command above, with `--collectCoverageFrom` for the four files (and `--coverageReporters=json` when the never-called functions must be listed).
- Typecheck: `pnpm typecheck`. Lint: `pnpm exec eslint <changed files> --max-warnings=0`. Format: `pnpm exec prettier --check <changed files>`.
- Build: `pnpm --filter @shatteredarchive/game-client build` (Phases 1 and 6; Phases 2-5 change only test files and the test harness, which the build does not include).
- Doc impact: `node scripts/check-doc-impact.mjs .ai-plans/proposed/2026-11-07_mainmenubar-maincontainer-untested-handlers`.
- No API check and no UI screenshot: nothing served changes and no JSX changes; the completion gate's `ui` kind does not apply (reason recorded in `test-results.md`).

## Phases

### [x] Phase 1 — MainMenuBar items, toggles and close behaviour (modals mocked)
Goal:        every non-Settings item of the menu bar, the root toggles and the outside-click close have a test that asserts their result.
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 `components/MainMenuBar.items.test.tsx` (new), items: for each of Connect (`MainMenuBar.tsx:95-99`), Account (106-110), Script Sandbox (140-144), Custom Styles (151-155), Library (162-166), Equipment (172-176), Autopilot (196-200), Manage Plugins (240-244), Identify Object (257-261), Creature Lore (268-272) and Help > Scripting (310-314): click the item in an open menu; assert the matching prop spy is called once and no other spy is, that the menu is closed afterwards and that clicking did not reopen it (E3). Use a file-level identity style mock (`jest.mock('../styles/MainMenuBar.module.scss', () => new Proxy({}, { get: (_t, key) => key }))`) and the three settings modals mocked to `() => null`, as `MainMenuBar.map.test.tsx` does (T1). First step: prove the identity mock applies by asserting a closed submenu lacks the `subMenuOpen` class and an open one has it.
- [x] 1.2 Same file, root toggles (90, 118, 235, 252, 280, 305): opening each shows only that submenu, clicking the open root closes it, clicking another root switches, switching resets the Settings submenu (E2, T1).
- [x] 1.3 Same file, outside click and cleanup: a click on `document.body` closes the open menu; a click on the window itself (target not a Node) closes it; a click on the bar's own text does not close it; after `unmount()` a body click calls no handler and `window.removeEventListener('click', fn)` was called with the function that was added (E1, E13).
- [x] 1.4 Same file, links: the five external links keep `target="_blank"`, `rel="noopener noreferrer"` and their `href`; clicking one leaves the menu open (their `stopPropagation`, 288-341).
- [x] 1.5 Tests: the cases above, each asserting a concrete outcome; edge ids T1, E1, E2, E3, E13 (menu half). Record baseline-vs-after coverage for `MainMenuBar.tsx`.
- [x] 1.6 Docs and indexes: none in this phase (owned by Phase 6); no user-visible effect.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-04): build · typecheck · lint · prettier check · all game-client tests (a failing test is fixed now, even if not written here) · coverage of `MainMenuBar.tsx` lines 90-175 and 235-341 executed · doc-impact lists nothing new beyond Phase 6's rows · the work changed no workflow

State on exit: `MainMenuBar.tsx` is covered except the Settings items (Phase 2); no production file changed.

### [x] Phase 2 — Settings items with the real modals, and the emitted event
Goal:        the Settings submenu and its Graphics, Audio and Accessibility items are tested through the real modals, including the event the Accessibility modal emits.
Depends on:  Phase 1 (same identity style mock approach; independent code)
Workflow:    none

Work
- [x] 2.1 `components/MainMenuBar.settings.test.tsx` (new), toggle: clicking Settings (`MainMenuBar.tsx:121`) opens the level-2 submenu and keeps the Game menu open; a second click closes the submenu only (E4). No modal is mocked in this file: first step proves the three real modals import and render under jest (Graphics and Accessibility already have their own tests; Audio has none and imports `audio-beep` and `audio-asset-store`, whose browser calls sit inside functions, not at import: `audio-asset-store.ts:16`). If a real modal cannot load, stop and record an amendment before stubbing that one modal.
- [x] 2.2 Same file, items: clicking Graphics (124), Audio (128) and Accessibility (132) closes the menus and shows the modal (`Graphics`, `Audio Settings`, and the `Accessibility Settings` dialog); each modal's own close (the Accessibility `Close` button, Escape through its layer hook) hides it; `localStorage` is cleared in `beforeEach` (E5).
- [x] 2.3 Same file, event: open Accessibility, change the command-split character, Save; assert exactly one `shatteredarchive:accessibility-updated` event (a plain `window.addEventListener` observer, removed in cleanup: T3) whose detail has the saved settings under `next`, and that the modal then closes. Record in the test a comment naming the listener that reads a different shape (`runtimeSingleton.ts:304`) so the pinned shape is not changed by accident (E6).
- [x] 2.4 Tests: edge ids E4, E5, E6, T3.
- [x] 2.5 Docs and indexes: `docs/game-client.md:526-536` states a flat payload (`{ commandSplitChar?... }`) that the modal does not send; correct the "Emitted by" and payload text to `{ next: <saved settings> }` and add one line that the `RuntimeSingleton` listener currently reads `commandSplitChar` from the top level of the payload (the mismatch is raised to the owner, not fixed here).

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-04): typecheck · lint · prettier check · all game-client tests · `MainMenuBar.tsx` 100% of lines executed with the Phase 1 file · the doc-impact check lists `docs/game-client.md` as updated · the work changed no workflow

State on exit: `MainMenuBar.tsx` is fully exercised; the accessibility event shape is pinned; no production file changed.

### [x] Phase 3 — The hooks, the dead-code candidates and who uses them
Goal:        `useMainMenuBar` and `useMenuState` are fully tested, and a recorded search shows who, if anyone, uses the unused members, with emitted events and non-hard-coded surfaces searched first.
Depends on:  nothing (independent of Phases 1-2)
Workflow:    none

Work
- [x] 3.1 `hooks/useMainMenuBar.test.ts` (new), using `renderHook` as `usePlugins.test.ts` does: `toggleRootMenu` opens, closes on the same id, resets Settings state; `closeAllMenus`; `toggleGameSettings` (with `stopPropagation` spy) and `toggleGameSettingsSection('Controls')` toggling `openGameSettingsSection`; `openGraphicsModal`, `openAudioModal`, `openAccessibilityModal` and `openCreatureLoreModal` each close the menus, set their flag, and work with no event argument (`e?.stopPropagation()`); each `close*` clears its flag (E5, E7).
- [x] 3.2 `hooks/useMainContainer.menuState.test.ts` (new): import the real `useMenuState` (`useMainContainer.ts:374-411`) with `jest.mock` for `../features/userScripts/luaRuntime` and `../features/audio/audio-runtime` (the module's two top-level feature imports) and the accessibility store; cover `toggleRootMenu`, `closeAllMenus`, `toggleGameSettings`, `toggleGameSettingsSection('Graphics' | 'Audio')` (E7). If the module cannot load under jest even so, record the reason and the smallest seam, and ask before changing anything (completion-gate rule).
- [x] 3.3 Consumer search, recorded in `test-results.md` with each command and its result: (a) names `useMenuState`, `useMainMenuBar`, `openCreatureLoreModal`, `closeCreatureLoreModal`, `isCreatureLoreModalOpen`, `toggleGameSettingsSection`, `openGameSettingsSection` across `C:/Projects/ShatteredArchive` source and docs and every sibling repo (the 2026-12-04 search found no consumer outside `MainMenuBar.tsx`, the two hook files and `docs/game/user-account.md`); (b) emitted events: every `DispatchEvent`/`window.dispatchEvent`/`ListenEvent` name containing menu, modal, settings, open or lore, and the plugin and user-script API surfaces in `types/types-client` and `features/plugins` that could open a window or toggle a menu (the 2026-12-04 search found none: the only events near these files are `connection-changed`, `accessibility-updated` and `graphics-config-changed`, which are emitted by the modals and `MainContainer`, never consumed to open a menu); (c) a result that finds a consumer stops the phase and asks the owner.
- [x] 3.4 `features/connection/connectionId.test.ts` (extend): `connectionIdForHost` and `canonicalConnectionId` return a non-empty string for host/port of `undefined`, `null`, `''`, whitespace, `0`, `NaN`, a DSL host and a custom host, which proves the guard at `MainContainer.tsx:249-251` unreachable (E8). The line is not edited.
- [x] 3.5 Tests: edge ids E5 (hook half), E7, E8. Coverage target: `useMainMenuBar.ts` and `useMenuState` fully executed.
- [x] 3.6 Docs and indexes: none changes; `docs/game/user-account.md:131-134` recorded as checked.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-04): typecheck · lint · prettier check · all game-client tests · coverage of both hooks · consumer search recorded · the work changed no workflow

State on exit: the dead-code candidates are tested and kept; the search results wait in `test-results.md` for the owner's removal decision.

### [x] Phase 4 — Harness handles and the MainContainer menu handlers
Goal:        every open-modal handler in `MainContainer.tsx` is proven wired to the right item and window, through harness handles a test can reach.
Depends on:  nothing in code; run after Phases 1-3 so a harness mistake cannot hide an earlier failure
Workflow:    none

Work
- [x] 4.1 `testing/mainContainerHarness.tsx:25-26` (`export const mockConn`): add exported handles `mockMain` (the flags and `open*`/`close*` spies for the Connect, Library, Equipment and Account modals), `mockStyle` (`isStyleModalOpen`, `userCssDraft`, `openStyleModal`, `closeStyleModal`, `saveUserCss`, `discardDraft`, `setUserCssDraft`) and `mockPlugins` (`getInstallRecord`, `updatePluginConfig`), plus `resetMainContainerHarness()` that clears the spies and restores the defaults (T2). Lines 40-59 and 86-117: the factories return those handles' stable spies and current flags (an object spread per render, spies shared).
- [x] 4.2 `pages/MainContainer.menu.test.tsx` (new), handlers: each of Connect, Account, Library and Equipment calls its `mockMain.open*` spy once; Custom Styles calls `mockStyle.openStyleModal`; Autopilot, Script Sandbox, Manage Plugins, Identify Object, Creature Lore and Scripting Help open their window. For the five windows that hold local state, the file stubs the heavy components (`AutoLevelingWizard`, `UserScriptSandboxModal`, `PluginsModal`, `ContributeIdentifyModal`, `ContributeCreatureLoreModal`, `ScriptingHelpModal`) with `isOpen`-aware dialog stubs, as the Copilot and map tests do, because only `MainContainer`'s wiring is under test; each stub has a close button that proves the `onClose` lines (`MainContainer.tsx:383, 389, 416, 439-448`). Also: opening one window and then another leaves both open, and closing one leaves the other (E10). Each test resets the harness in `beforeEach` and replaces `MainContainer.test.tsx:93-98`'s weaker claim (that test stays; it is not edited).
- [x] 4.3 Same file, Custom Styles callbacks: with `mockStyle.isStyleModalOpen = true`, `userCssDraft` differing from the applied css, the real `UserStyleOverrideModal` is shown. `Save & Apply` calls `saveUserCss` with the draft and then `closeStyleModal`; `Preview` does the same today (pinned as built: a comment names that Preview persists); `Discard Draft` calls `discardDraft` then `closeStyleModal`; `Cancel` calls only `closeStyleModal`; typing calls `setUserCssDraft` (`MainContainer.tsx:361-378`, E9).
- [x] 4.4 Tests: edge ids T2, E9, E10, E14. The eight existing `MainContainer.*.test.tsx` files are run and unchanged.
- [x] 4.5 Docs and indexes: none here; Phase 6 writes the `testing/.annotated` entry for the harness handles. amended: see A2 (written in Phase 4)

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-04): typecheck · lint · prettier check · all game-client tests including the eight existing MainContainer suites · coverage of `MainContainer.tsx` lines 367-389, 416, 439-448 and every handler function · doc-impact lists nothing new beyond Phase 6's rows · the work changed no workflow

State on exit: every menu handler in `MainContainer.tsx` has a test; the harness exposes stable handles; no production file changed.

### [x] Phase 5 — MainContainer effects and emitted events
Goal:        the connection event, the plugin-config persist route, the terminal slot hand-off and the unsubscribe-on-unmount behaviour are tested.
Depends on:  Phase 4 (harness handles)
Workflow:    none

Work
- [x] 5.1 `testing/mainContainerHarness.tsx:5-18` (the three shell stubs): render `<div ref={terminalSlotRef}>classic-shell</div>` (and the compact texts) so a shell can hand its slot to the page; the texts the other suites find stay the same.
- [x] 5.2 `pages/MainContainer.effects.test.tsx` (new), `connection-changed` (`MainContainer.tsx:248-257`): with a plain `window.addEventListener('shatteredarchive:connection-changed', ...)` observer (T3), mounting emits once with `{ connectionId: 'dsl-mud', host: '', port: 0 }`; setting `mockConn` to a custom host and port and re-rendering emits once more with `connectionId` `host:port`; a re-render with no change emits nothing; the `connectionId` emitted equals the last id `mockPluginConnectionIds` received in the same render (T4, E12).
- [x] 5.3 Same file, plugin-config persist (`MainContainer.tsx:313-320`): `DispatchEvent(PLUGIN_CONFIG_PERSIST_EVENT, { pluginId, patch })` with `mockPlugins.getInstallRecord` returning a record whose `userConfig` is `{ a: 1, b: 2 }` and patch `{ b: 3 }` calls `updatePluginConfig(pluginId, { a: 1, b: 3 })`; a record with no `userConfig` receives just the patch; no record, no `pluginId` and no `patch` each write nothing (T5).
- [x] 5.4 Same file, terminal hoist (`MainContainer.tsx:136-144`): the terminal stub's text is found inside the shell's slot element; switching to the compact shell with `setHudThemeId('slate-amber')` finds the same `terminal-stub` node inside the new slot, not a remount (E11). Record the result against `MainContainer.themeDurability.test.tsx`, which already covers the engine side.
- [x] 5.5 Same file, cleanup: after `unmount()`, a `resize` event, a `HUD_THEME_CHANGED_EVENT` dispatch and a persist event cause no render update and no `updatePluginConfig` call (E13).
- [x] 5.6 Tests: edge ids T3, T4, T5, E11, E12, E13, E14; coverage target lines 137, 142, 315-318 now executed; line 250 stays unreachable (recorded with the `OVERRIDE coverage` reason for the final message).
- [x] 5.7 Docs and indexes: `docs/game-client.md:487-497`: the `connection-changed` payload is `{ connectionId, host, port }` and the emitter is `MainContainer` (the doc names only `connectionId` and "UI").

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-04): typecheck · lint · prettier check · all game-client tests (the eight existing MainContainer suites included, run against the changed shell stubs) · coverage as above · the doc-impact check lists `docs/game-client.md` as updated · the work changed no workflow

State on exit: every effect and handler is tested, or recorded as unreachable; no production file changed.

### [x] Phase 6 — Full checks, mutation spot-checks, indexes and documentation
Goal:        the work is proven by a final coverage run, six deliberate breakages that the new tests catch, and the documentation and index checks.
Depends on:  Phases 1-5
Workflow:    none

Work
- [x] 6.1 Coverage: rerun the baseline command; record the table beside the baseline. Every line of `MainMenuBar.tsx`, `useMainMenuBar.ts` and `MainContainer.tsx` is executed except line 250 (unreachable, E8); never-called functions are listed with `--coverageReporters=json` and any remaining one is named in `test-results.md`.
- [x] 6.2 Mutation spot-checks (each a temporary edit to one production line, the focused test run, a revert; `git diff --stat -- apps/game-client/src/components/MainMenuBar.tsx apps/game-client/src/pages/MainContainer.tsx apps/game-client/src/components/AccessibilitySettingsModal.tsx` must be empty afterwards): M1 remove `closeAllMenus()` from the Connect item (E3 fails); M2 drop the `subMenuOpen` class from the File submenu (T1, E2 fail); M3 pass `handleOpenIdentifyObject` as `onOpenCreatureLore` (Phase 4 test fails); M4 drop the `...(record.userConfig ?? {})` spread in the persist listener (T5 fails); M5 rename a key of the `connection-changed` payload (E12 fails); M6 remove the `DispatchEvent` in `AccessibilitySettingsModal.tsx:100` (E6 fails). Record each outcome.
- [x] 6.3 Indexes (rule in `CLAUDE.md`: record only what the code cannot tell; format in `C:/Shattered-AI/doc/ai-context-conventions.md`): `components/.annotated` MainMenuBar entry (45-46): the tests' existence, that jest maps CSS-module classes to `undefined` so menu open state is asserted through an identity style mock (RTEST-01), and that `MainMenuBar.settings.test.tsx` runs the real modals; `pages/.annotated` MainContainer entries: the harness handles (`mockMain`, `mockStyle`, `mockPlugins`) and why (RTEST-02); `testing/.annotated` (new): `mainContainerHarness.tsx` entry on the same two points and the import-first rule. `hooks/.ai-context` is recorded as `checked, still accurate: test-only files added`.
- [x] 6.4 Documentation: `docs/game-client.md` (done in Phases 2 and 5, re-verified here); the doc-impact dispositions from the Edit map are written into `test-results.md`; no developer doc or end-user doc is added (no feature created or changed, no user-visible effect); `docs/standards/edge-cases/react-component-tests.md` and its index row exist (written 2026-12-04, Origin = this item's slug).
- [x] 6.5 Owner notes for the final message: (a) the `accessibility-updated` payload mismatch (E6) and the offer to capture it with `/report-bug`; (b) Preview persists the CSS today (E9); (c) the dead-code consumer-search result and the open removal decision; (d) `useMainContainer.ts` 0% covered, offered as a `/tech-debt` item; (e) `OVERRIDE coverage` for line 250 if the gate asks.
- [x] 6.6 Build and full suites: `pnpm --filter @shatteredarchive/game-client build`, `pnpm typecheck`, `pnpm lint`, `pnpm --filter @shatteredarchive/game-client test`.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-04): build · typecheck · lint · all game-client tests · final coverage recorded · mutation checks recorded · `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved · the work changed no workflow

State on exit: the item is ready for the user's own testing and sign-off.

## Risks and rollback

- **Real modals under jest (Phase 2):** the Audio modal has no test today; if it cannot render for real, an amendment stubs only that modal and the owner is told, because the owner chose real modals.
- **`useMenuState` import (Phase 3):** `useMainContainer.ts` imports Lua and audio runtimes at the top; if mocking them is not enough, the completion-gate rule applies (describe the smallest seam and ask), no production refactor.
- **Shared harness (Phases 4-5):** eight suites import it; a handle that is not reset leaks between tests. `resetMainContainerHarness()` runs in `beforeEach` of the new files, and the full package run in each exit gate shows the old suites unchanged.
- **Pinned behaviour that may be a bug:** `Preview` persists CSS (E9) and the accessibility payload mismatch (E6) are pinned as built and reported; changing either is a separate work item.
- **0% hook:** `useMainContainer.ts` (556 lines) is mocked everywhere; this plan covers `useMenuState` only.
- **Rollback:** every change is a new test file, a test-harness edit or documentation, so reverting the files restores the previous state; no data, route or deploy artifact is touched.

## Plan amendments

### A1 — 2026-12-04, Phase 4: a new test helper `testing/windowStub.tsx` (minor, amended and continued)
Original plan: `MainContainer.menu.test.tsx` stubs the heavy windows "as the Copilot and map tests do" with `isOpen`-aware dialog stubs.
What changed: a `jest.mock` factory runs while the test file's imports are still loading, so it cannot use a const declared in the file. The six stubs share one helper, `testing/windowStub.tsx` (`windowStubModule(label)`), loaded with `require` inside each factory. One extra file in `src/testing/` (test helper, not production). Wider impact: none; the helper is only imported from the new test file. Edit map row added: `testing/windowStub.tsx` (new), Phase 4.

### A3 — 2026-12-04, Phase 6: two tests added to Phase 5's file after the final coverage run (minor, amended and continued)
Original plan: the Baseline section says the resize effect is "executed" and Phase 5 does not list a resize test; 6.1 asks for any never-called function to be named.
What changed: the never-called-function list of the final run named the resize handler (`MainContainer.tsx:77`): the existing page tests dispatch `resize` before the page mounts, so the listener never exists when it fires. Added to `MainContainer.effects.test.tsx` (Phase 5's file): a test that resizes after mounting (the narrow and wide shell follow the window) and a test for a theme-changed event that carries no id (`MainContainer.tsx:88`, the one reachable unexecuted branch). The Baseline and item.md/scope.md statements about the resize effect are corrected (item.md and scope.md in place; this plan's Baseline text is kept as written). Wider impact: none. Edge-case table: E15 (resize after mount) and E16 (a theme event without an id is ignored) added; both covered in `MainContainer.effects.test.tsx`.

### A2 — 2026-12-04, Phase 4: the `testing/.annotated` entry written in Phase 4, not Phase 6 (minor, amended and continued)
Original plan: Phase 6 (6.3) writes the `testing/.annotated` entry.
What changed: the harness change in Phase 4 is what the entry describes, and the doc-impact check lists the folder as soon as the harness changes, so the entry is written now (documentation ships with the behaviour). The folder already had an `.annotated` (the plan called it "new"). The index hook rejected every insertion while the file held two separate entries for `worldIndexFixture.ts`; the two were merged into one with all their text kept, then the two new entries were added. Phase 6.3 keeps the `components/.annotated` and `pages/.annotated` entries.

## Progress log

- 2026-12-04: plan written against release/dev @ 36a603ea; baseline coverage run recorded above; RTEST-01 and RTEST-02 added to the catalog on the owner's approval; decisions recorded: real Settings modals, keep and test the dead-code candidates.
- 2026-12-04: item moved to .ai-plans/active/ (state: active). Baseline green (4679 tests, typecheck, build, lint 0 errors).
- 2026-12-04: Phase 1 done. `MainMenuBar.items.test.tsx` (29 tests); `MainMenuBar.tsx` now 100% on all four measures. No deviation from the plan (one extra test: a stale window listener called after unmount is harmless, added to execute the `if (!root) return;` guard at `MainMenuBar.tsx:77`). Full package run 4708/4708.
- 2026-12-04: Phase 2 done. `MainMenuBar.settings.test.tsx` (8 tests, real Graphics, Audio and Accessibility modals, no stubs needed); `docs/game-client.md` accessibility-updated block corrected. Found while writing the docs: `useUserCssOverrides` (not only `RuntimeSingleton`) also listens to that event. Full package run 4716/4716. No deviation from the plan.
- 2026-12-04: Phase 3 done. `useMainMenuBar.test.ts` (16), `useMainContainer.menuState.test.ts` (5, no seam needed), `connectionId.test.ts` +1. `useMainMenuBar.ts` 100%. Consumer search recorded in test-results.md: no consumer of any dead-code candidate in any repo, no event or plugin/script API that opens a window or menu; the five events that reach the files under test are listed there. Correction to the plan's wording: the plan said the 2026-12-04 event search "found none"; that first search was invalid (single-line regex), and the search was redone with a script over all 70 event names, same conclusion. Full package run 4736/4736.
- 2026-12-04: Phase 4 done. Harness handles (`mockMain`, `mockStyle`, `mockPlugins`, `resetMainContainerHarness`), `windowStub.tsx` (A1), `MainContainer.menu.test.tsx` (18 tests). The first run failed one test: Discard Draft closes the modal twice (discard callback and close callback both close); pinned as built and reported. `testing/.annotated` written now (A2). `MainContainer.tsx` 95.9% lines; remaining uncovered: 137, 142, 250, 315-318. Full package run 4754/4754; the 8 existing MainContainer suites unchanged and green.
- 2026-12-04: Phase 5 done. Shell stubs carry `terminalSlotRef`; `MainContainer.effects.test.tsx` (12 tests). `MainContainer.tsx` 99.41% lines, only line 250 (the unreachable guard) left. `docs/game-client.md` connection-changed payload corrected. Full package run 4766/4766. No deviation from the plan.
- 2026-12-04: Phase 6 done. Final coverage run found the resize handler never called (the existing tests resize before mount): two tests added to Phase 5's file (A3, E15, E16) and the item.md and scope.md statements corrected. Six mutation checks all failed the intended tests and were reverted (production diff empty). `components/.annotated` and `pages/.annotated` updated. Final: build, typecheck, lint (0 errors), 4768/4768 tests in 295 suites, doc impact 0 unresolved. Waiting for the owner's own testing and sign-off.
- 2026-12-04: Signed off by the user on 2026-12-04. Item set to `state: completed` and moved to `.ai-plans-completed/`.

## Plan sign-off

- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/{service}/...) and match the built behaviour (none: no workflow changes)
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-04
