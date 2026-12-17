# Scope: Untested menu items and handlers in MainMenuBar and MainContainer

Item: item.md · Type: tech-debt · Scoped against: release/dev @ 36a603ea · Date: 2026-12-04
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT — owner to confirm)

## What the work is

`apps/game-client/src/components/MainMenuBar.tsx` and `apps/game-client/src/pages/MainContainer.tsx` hold a set of menu items and
open-modal handlers that no test clicks and checks. Their coverage comes only from tests written for other features, so every change
to either file meets the completion gate's coverage check and needs an override. The item asks that the debt be investigated: which
handlers are really unreached, how to test them with the existing harness, and which code is dead.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/components/MainMenuBar.tsx` | The menu bar: window-click close effect, root-menu toggles, 14 items with no dedicated click test | tests (new) | `MainMenuBar.tsx:70-84` (close effect), `:90-344` (items) |
| `apps/game-client/src/hooks/useMainMenuBar.ts` | State behind the menu bar. No test names it. Exports members `MainMenuBar` never destructures: `openGameSettingsSection`, `toggleGameSettingsSection`, `isCreatureLoreModalOpen`, `openCreatureLoreModal`, `closeCreatureLoreModal` | tests (new); possible remove | `useMainMenuBar.ts:14,20,40,69-75,80-100` vs `MainMenuBar.tsx:48-66` |
| `apps/game-client/src/pages/MainContainer.tsx` | The page: open-modal handlers, inline Custom Styles save/preview/discard callbacks, connection and plugin effects | tests (new) | `MainContainer.tsx:196-203,234-238` (handlers), `:366-378` (inline callbacks), `:140-175,248-320` (effects) |
| `apps/game-client/src/hooks/useMainContainer.ts` | `useMenuState` (a second copy of the menu state, `:374-411`) has no consumer anywhere in `apps/game-client/src` (Grep for `useMenuState`: only its definition). Candidate dead code. `useUserCssOverrides` (`:420`) is stubbed by both test harnesses | possible remove; tests | `useMainContainer.ts:374`, `mainContainerHarness.tsx:92`, `MainContainer.themeDurability.test.tsx:114` |
| `apps/game-client/src/testing/mainContainerHarness.tsx` | Shared stubs; already holds `jest.fn` openers for Connect, Account, Library, Equipment, Custom Styles | possible change (if the stubs need to expose more) | `mainContainerHarness.tsx:86-115` |
| The modal components the items open (Graphics, Audio, Accessibility, Connect, Account, Library, Equipment, Plugins, Script Sandbox, Custom Styles, Identify, Creature Lore, Scripting Help) | Targets of the clicks; the Graphics, Audio and Accessibility modals are rendered by `MainMenuBar` itself, the rest by `MainContainer` | none expected (read only) | `MainMenuBar.tsx:350-352`, `MainContainer.tsx:361-448` |
| Completion gate (`.claude/hooks/completion-gate.js`) | The consumer that reports the debt; its coverage check is the cost described in the item | none | `CLAUDE.md` (completion gate section) |
| Folder indexes | `components/.ai-context`, `components/.annotated`, `components/.flows` (a MainMenuBar flow that lists only the File and Game items, `.flows:133-156`), `pages/.ai-context`, `pages/.annotated`, `hooks/.ai-context` | index refresh if source files change | the files named |

## Stakeholders

- **The owner and developers of `game-client`:** each feature that adds a menu item currently pays an override or a note; they decide
  whether dead code is removed or kept.
- **Players:** no user-visible change is asked for; they benefit only if a test catches a broken menu item. Every item named here is
  in the menu they use daily (the connect, account, library, equipment, plugins and contribute entries).
- **Authors of in-flight work that edits these files:** the active items for the Copilot, Simulacrum Admin and world-map work already
  touched both files, and `.ai-plans/active/2026-11-07_simulacrum-admin-panel/test-results.md:46` points back to this item.
- **Docs:** no developer doc for the menu exists under `docs/game/` (`docs/game-client.md` is the per-app overview; Grep for the menu
  bar there found nothing). End-user documentation of the menu was not looked for and is listed under Unknowns.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Custom CSS the player saves (`USER_CSS_KEY` in the browser's local storage) | Internal | Read/Write/Store (by the code under test) | None. A test of Custom Styles would use stubs or fake CSS |
| Host and port entered in the Connect window | Internal | Read/Send (by the code under test) | None. Tests use the harness stub (`mockConn`) with placeholder hosts |
| Account and library modals (sign-in state, library notes) | Personal when real | Read/Send (by the code under test) | None. Tests must use fake accounts and stubs; the harness already stubs `siteApi` (`mainContainerHarness.tsx:180`) |

No change moves data up a class, stores Personal data anywhere new, or logs it. The work is tests (and possibly removal of dead
code); nothing Restricted is involved.

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- `MainMenuBar.tsx`: 355 lines; 6 root menus, 18 interactive items plus 5 external links. 14 items have no dedicated click test (Connect, Account, Settings,
  Graphics, Audio, Accessibility, Script Sandbox, Custom Styles, Library, Equipment, Manage Plugins, Identify Object, Creature Lore,
  Scripting); Autopilot is clicked in two tests as a side check; Map, Copilot and Simulacrum Admin have their own tests. Whether the root-menu toggles
  are exercised was not established.
- `MainContainer.tsx`: 480 lines; 13 named open-modal handlers (`:196-203,206,233-235,238`) plus the inline Map opener (`:336`). 10 of the 13 have no test of
  their own (Custom Styles, Script Sandbox, Connect, Account, Plugins, Library, Equipment, Identify, Creature Lore, Scripting Help); Copilot and
  Simulacrum Admin have their own tests, and Autopilot has one check (`MainContainer.test.tsx:93-97`). 3 inline callbacks in the Custom Styles modal block (`:366-378`).
- Existing tests: 3 `MainMenuBar.*.test.tsx` files (14 tests) and 8 `MainContainer.*.test.tsx` files (24 tests), 1 shared harness file plus
  2 flag helpers in `src/testing/`. Counted with `Grep` for `it(` in each glob. Tests for the modals themselves exist for 7 of the 13 modal components
  (Accessibility, Account, Graphics, Library, Scripting Help, Script Sandbox, Style Override; `ls` of `components/`).
- Dead-code candidates found: `useMenuState` (0 consumers) and 5 unused exports of `useMainMenuBar`. Command: Grep for the names across `apps/game-client/src`.
- Repos touched: 1 (`ShatteredArchive`). Packages: 1 (`apps/game-client`). Deploy artifacts affected: 0. Migrations: 0.
- Unknowns: 5 (below).

## Dependencies and order

- A coverage run of the two files is the input that settles which handlers and branches are really unreached; the gate's cited lines are
  stale. Tests run through `pnpm --filter <pkg> test` (`--runInBand`); a bare jest run is denied by a hook (`CLAUDE.md`).
- Removing dead code (`useMenuState`, unused `useMainMenuBar` members) before writing tests avoids testing code that goes away. The
  completion gate warns against refactoring production code to make it testable; removing unreferenced code is a different act, but the
  owner decides (see Decisions).
- No dependency outside this repo. In-flight items that edit the same two files (Copilot, Simulacrum Admin, world-map round 2) may
  conflict textually if the harness changes.

## Risks and unknowns

- **Coverage list not established.** This scope was written from reading, not from a coverage run; the real list of unreached
  branches (including which of the effects at `MainContainer.tsx:140-175,248-320` the theme and durability tests reach) is unknown.
- **Real modals or stubs.** Whether Graphics, Audio and Accessibility (rendered by `MainMenuBar`, not stubbed by the harness) need the
  real modal in a per-item test, and whether the modals' own imports (`import.meta.env`, `siteApi`) cause the same compile hazards the harness comments describe
  (`mainContainerHarness.tsx:163-200`), is unknown.
- **Window-click close** has no known blocker in jsdom (a click on `document.body`), but it was not tried.
- **End-user docs** for the menu: not searched; a test-only change would likely not need one.
- **Index refresh:** the `.flows` diagram for the menu bar is out of date relative to the items (it lists File and Game items only); whether a test-only change touches it is a call for the folder-index rule.
- A wrong assumption about dead code (`useMenuState` might be used outside `apps/game-client/src`, for example by another app importing it) would break that app. The Grep covered `apps/game-client/src` only.

## Out of scope

- Redesigning the menu, the HUD shells or the modals.
- Refactoring production code to make it testable (the gate forbids it; an injectable seam is asked for instead).
- Tests for the Copilot, Map and Simulacrum Admin items, which have their own.
- Behaviour tests of the modals' contents (the modals have, or will have, their own tests).
- The mobile app's menu (a separate repo with its own structure).

## Decisions for the human

**Answered 2026-12-04:** (1) dead code: keep every candidate and actively test all of it (`useMenuState`, the five unused `useMainMenuBar` members, the `connectionId` guard), find out what, if anything, uses them, and be especially aware of emitted events, because those let services that are not hard-coded use a feature (the owner's words, summarised); (2) option (b), open the real modal for the three Settings items.
Consequences: no production file is removed or edited by this work; the plan carries a consumer search (code, docs, emitted events, plugin and script surfaces, sibling repos) and tests the emitted `connection-changed` and `accessibility-updated` events; the plan must settle how the real Graphics, Audio and Accessibility modals load under jest (see the compile-hazard unknown above).

**Corrections after the baseline coverage run (2026-12-04, recorded in tech-plan.md):** the window-click close lines are executed by other tests (no assertion on their result); the `MainContainer` resize effect's line runs but its handler was never called (corrected during implementation: the existing tests dispatch `resize` before the page mounts); `MainContainer.test.tsx:93-98` only asserts that the Autopilot item's text exists, so the Autopilot handler has no click test at page level; `useMainContainer.ts` is 0% covered because the harness replaces it everywhere.

1. **Dead code.** `useMenuState` and the unused `useMainMenuBar` members: (a) remove them in this work, which shrinks what needs coverage but
   changes production files; (b) leave them and only test what is used, so the gate's coverage check keeps flagging them in the hook files; (c) decide per
   member after the coverage run.
2. **Depth per item.** (a) One test per item that checks the opener (jest.fn spy or modal stub) was called and the menu closed; (b) also open the real modal for the
   three Settings items. (a) leaves the Settings modals' own behaviour to their own tests; (b) tests more wiring and pulls in the compile hazards above.
