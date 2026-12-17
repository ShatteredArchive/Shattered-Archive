# Scope: Menu hook members and a duplicate useMenuState with no consumer

Item: item.md · Type: tech-debt · Scoped against: release/dev @ 36a603ea · Date: 2026-12-04
Data classification of this work: internal (rules: docs/standards/data-classification.md)

## What the work is
Some members of `useMainMenuBar`, the whole `useMenuState` hook (a near copy of the first half of `useMainMenuBar`), the `previewDraft` function and one guard in `MainContainer.tsx` have no caller in the application. They are tested today because the owner chose to keep them. The work is to confirm they are unused and to decide, per member, whether to remove them, wire them in or keep them.

## What the code shows (read this session)
- `useMainMenuBar` returns 19 members (`hooks/useMainMenuBar.ts:76-101`). `MainMenuBar.tsx:48-66` destructures 14 of them. The 5 it does not use: `openGameSettingsSection` (state, line 14), `toggleGameSettingsSection` (40), `isCreatureLoreModalOpen` (20), `openCreatureLoreModal` (69) and `closeCreatureLoreModal` (75).
- The Creature Lore window state does live elsewhere: `pages/MainContainer.tsx:194` (`isLoreModalOpen`), opened by `handleOpenCreatureLore` (235) through the `onOpenCreatureLore` prop (`MainMenuBar.tsx:19, 271`), closed at line 444. The hook's copy of that flag is unused.
- `useMenuState` (`hooks/useMainContainer.ts:374-411`) declares the same state and functions as the first half of `useMainMenuBar` (root menu, Settings flag, section, toggles). `grep -rn "useMenuState"` in non-test source finds only its own definition and its annotation comment; no component calls it.
- `previewDraft` (`useMainContainer.ts:495`) is returned from `useUserCssOverrides` (line 513) and used by no component; it is the no-save preview path the Custom Styles bug item points at.
- The guard `if (!connectionId) return;` (`pages/MainContainer.tsx:249-251`) cannot be true: `connectionIdForHost` never returns an empty id (proved by a test in `features/connection/connectionId.test.ts`).
- Consumer search of the completed item (`.ai-plans-completed/2026-11-07_mainmenubar-maincontainer-untested-handlers/test-results.md`, "Consumer search"): none of the names appear in the other 8 repos under `C:/Projects`; the 70 distinct `shatteredarchive:` / `game:` event names in game-client source include none that opens a menu or window; no plugin or user-script API opens a window or toggles a menu. This scoping did not repeat the search; it relies on that record and the greps above.

## Affected areas
| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/hooks/useMainMenuBar.ts` | Five unused returned members | remove or keep | lines 14, 20, 40, 69, 75, 76-101 |
| `apps/game-client/src/hooks/useMainContainer.ts` | `useMenuState` (duplicate), `previewDraft` | remove or keep | lines 374-411, 495, 513 |
| `apps/game-client/src/pages/MainContainer.tsx` | Unreachable guard | remove or keep | lines 249-251 |
| Tests that pin them | `hooks/useMainMenuBar.test.ts` (16), `hooks/useMainContainer.menuState.test.ts` (5), `features/connection/connectionId.test.ts` (1 added) | change with any removal | the files named |
| Test harness | Mocks `previewDraft` | change with a removal | `testing/mainContainerHarness.tsx:60`, `pages/MainContainer.themeDurability.test.tsx:122` |
| Docs and indexes | Describe `useMainMenuBar` as owning dropdown and submenu state | check | `docs/game/user-account.md:134`, `components/.flows:133-141`, `hooks/.annotated` |

## Stakeholders
- Owner: the removal decision is theirs (recorded 2026-12-04: keep and test first, removal later).
- Developers adding menu work: two copies of the same menu state invite wiring into the wrong one.
- External listeners of events or plugins: none found; callers in players' own browser plugins or scripts cannot be searched.
- No end-user impact if the members really have no caller; docs stakeholders listed above.

## Data touched
| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| None (UI state held in React only; `previewDraft` writes only to the page's `<style>` tag, not to storage) | internal | n/a | none |

## Inputs for sizing
Counted facts. Not sized: that is for a human.
- Packages: 1 (`apps/game-client`); repos searched by the completed item: 9.
- Candidates: 5 hook members + 1 hook (`useMenuState`, 7 returned members) + 1 function (`previewDraft`) + 1 guard = 4 groups.
- Tests that fail or change when each is removed: 3 test files plus the 2 harness lines for `previewDraft`.
- Non-test callers found by grep: 0 for each candidate (`grep -rn "<name>"` over `apps/game-client/src`, excluding tests).
- No endpoint, storage key, schema, migration or deploy artifact.
- Unknowns: 4 (below).

## Dependencies and order
- `previewDraft` belongs with the decision on `2026-12-04_custom-styles-preview-saves-the-draft`: if the bug fix wires Preview to it, it stops being unused. Decide that first.
- `useMenuState` and the `useMainMenuBar` section state are the same state in two places; they should be decided together.
- The coverage item (`2026-12-04_use-main-container-hook-mostly-untested`) lists `useMenuState` as the only covered hook in its file; removal changes that picture.

## Risks and unknowns
- Callers inside players' plugins or user scripts cannot be found by search; a script bundle outside the repository would break on a removal that nothing in the repository shows. Whether the plugin API exposes any of these hooks is unchecked (only that no plugin API opens a window).
- Whether `openGameSettingsSection` and `toggleGameSettingsSection` are a planned feature (a Settings sub-section, such as an expandable list) rather than old code is unknown; git history of `useMainMenuBar.ts` was not read.
- Removing members changes the hook's returned shape; the harness stubs and annotations listed above mention it.
- The unreachable guard may be intended as a defence if `connectionIdForHost` changes; the owner chose to keep it.

## Out of scope
- Removing anything: this item decides, a later plan executes.
- The Custom Styles bug, the accessibility bug and the coverage item.
- Reworking the menu bar structure.

## Decisions for the human
1. For each group, the outcome.
   - Remove the unused members and their tests: a smaller hook surface; the 21 tests of those members go with them; other tests (the 14 used members) stay.
   - Keep them as they are: nothing changes; the tests keep pinning code with no caller.
   - Wire them in where a real use exists (for example the Creature Lore flag could move from `MainContainer` into the hook): consolidates state, changes `MainContainer` and `MainMenuBar`.
2. Whether `useMenuState` is deleted outright or merged into `useMainMenuBar` as the single source.
3. Whether the unreachable guard stays (kept by the owner so far) or is removed with its recorded proof test.

## Decisions recorded (2026-12-04, owner)
- Decision 1: decide after the Custom Styles Preview bug (`2026-12-04_custom-styles-preview-saves-the-draft`), because `previewDraft` may become used by that fix, and `useMenuState` and the section state are decided together.
- Decisions 2 and 3 wait for that outcome.
