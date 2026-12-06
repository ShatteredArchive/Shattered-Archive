# Scope: useMainContainer.ts is mostly untested outside the menu-state hook

Item: item.md · Type: tech-debt · Scoped against: release/dev @ 36a603ea · Date: 2026-12-04
Data classification of this work: internal (rules: docs/standards/data-classification.md)

## What the work is
`apps/game-client/src/hooks/useMainContainer.ts` (573 lines) holds five hooks and a block of CSS helpers. Only `useMenuState` runs under a test. Every page test replaces the file with spies, so the CSS builders, the user-CSS save and revert, the layout sizing and the modal-flag hook never execute under test. The work is to find out what is unreached, with a coverage run, and to decide how it is reached.

## What the code shows (read this session)
Structure of the file (`grep -n "^export\|^function"`):
| Lines | Item | Role |
|---|---|---|
| 36 | `clamp` | helper |
| 47 | `buildAccessibilityCss` (47-198) | builds font-scale and high-contrast CSS from the accessibility settings |
| 200, 227, 238 | `ensureStyleTag`, `applyUserCss`, `applyCombinedCss` | write the two `<style>` tags |
| 263 | `useLayoutSizing` (263-372) | pane sizes and drag handlers, persisted in `localStorage` |
| 374 | `useMenuState` (374-411) | menu open state; fully executed by `hooks/useMainContainer.menuState.test.ts` |
| 420 | `useUserCssOverrides` (420-523) | applied and draft user CSS, save, revert on close, accessibility-updated re-apply (454-461), `previewDraft` (495) |
| 525 | `useMainContainer` (525-573) | initialises the Lua runner and audio runtime, holds four modal flags |

Who runs the real code:
- `MainContainer.tsx` uses `useMainContainer`, `useUserCssOverrides` (`MainContainer.tsx:13, 68, 186`); the page tests replace the module in two places: `testing/mainContainerHarness.tsx:140-146` and `pages/MainContainer.themeDurability.test.tsx:108-114`.
- `components/hud/DefaultThemeShell.tsx:4, 16` imports the real `useLayoutSizing`. Whether any test renders that shell with the real hook was not established (the page tests stub the shells).
- The Phase 3 coverage run of the linked completed item reported that `useMenuState` is fully executed and that the rest of the file is unexecuted (about 80% of its lines).
- Test seam already shown to work: `useMainContainer.menuState.test.ts` imports the real module with only `luaRuntime` and `audio-runtime` mocked, so no production change was needed for that hook.

## Affected areas
| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/hooks/useMainContainer.ts` | The file under test | none (tests only, per the item) | lines above |
| `apps/game-client/src/hooks/` tests | New test files for the real hooks | new | existing sibling: `useMainContainer.menuState.test.ts` |
| `apps/game-client/src/testing/mainContainerHarness.tsx` | Replaces the hooks for page tests; unchanged unless a test needs it | none | `mainContainerHarness.tsx:140-146` |
| `apps/game-client/src/hooks/.annotated` | Index entries for the folder | change | `hooks/.annotated` (has an entry for the compact-layout copy of `useLayoutSizing`, line 27) |
| `apps/game-client/src/components/hud/DefaultThemeShell.tsx` | The only non-test consumer of the real `useLayoutSizing` | none | `DefaultThemeShell.tsx:4, 16` |

## Stakeholders
- Developers and the completion gate: every change to the file meets a coverage block today.
- Owner: decides whether the file is split by concern (not part of this debt).
- The Custom Styles bug item (`2026-12-04_custom-styles-preview-saves-the-draft`): its fix lands in `useUserCssOverrides`/`MainContainer.tsx` and wants these tests.
- No player-visible change, no consuming service, no ops or deploy involvement.

## Data touched
| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| `localStorage` keys the hooks read and write (user CSS, layout sizes) | internal | Read, Store | none; tests would write and read them in jsdom |
| Accessibility settings read by `buildAccessibilityCss` | internal | Read | none |

No Personal or Restricted data.

## Inputs for sizing
Counted facts. Not sized: that is for a human.
- Packages: 1; repos: 1. Source file: 573 lines, 4 exported hooks, 5 internal functions.
- Hooks with a real-code test today: 1 of 4 exported (`useMenuState`).
- Test files that import the real module: 1 (`useMainContainer.menuState.test.ts`); files that replace it: 2 (harness and `themeDurability`).
- Real consumers outside the page: 1 (`DefaultThemeShell.tsx`).
- No endpoint, storage-key, schema, migration or deploy artifact changes.
- Unknowns: 4 (below).

## Dependencies and order
- A coverage run on this one file comes first: the `To investigate` of the item. The unexecuted list there bounds everything else.
- Independent of the other three 2026-12-04 items; the Custom Styles bug benefits from it landing first or together.

## Risks and unknowns
- The exact list of unexecuted functions and branches in this file is not established; the 80% figure comes from the linked item's run, which targeted the other files.
- Whether the layout hook's drag handlers can be driven under jsdom (mouse events, `window` size) without a seam is unknown; the project rule is to describe the smallest seam and ask rather than refactor.
- Whether `DefaultThemeShell` already exercises the real `useLayoutSizing` in some test is unknown.
- Splitting the file would move code other imports depend on (`MainContainer.tsx`, `DefaultThemeShell.tsx`, the harness mocks); that is a different item.
- A test of `buildAccessibilityCss` pins CSS output; whether to assert full strings or selected rules is a plan question.

## Out of scope
- Changing production code, splitting the file, or fixing the Custom Styles bug.
- The other 2026-12-04 items.
- The compact-layout copy of the sizing hook (`hooks/.annotated:27` names it; its own coverage was not checked).

## Decisions for the human
1. Which parts count as in scope for tests.
   - All four hooks and the CSS helpers: removes the whole gap; the most test code.
   - Only `useUserCssOverrides` and the CSS helpers (the part with persistence and a known bug): leaves the layout and modal-flag hooks for later.
   - Only what a coverage run shows reachable without a seam: no production change, may leave drag handlers uncovered with a recorded reason.
2. Whether a seam may be proposed if the drag handlers cannot be reached under jsdom (the plan would stop and ask, as the repository rule requires), or the handlers stay uncovered by design.

## Decisions recorded (2026-12-04, owner)
- Decision 1: the user CSS hook (`useUserCssOverrides`) and the CSS helpers come first; the layout and modal-flag hooks stay for later.
- Decision 2 (a seam for drag handlers) is not reached by this scope; it stays a question for the plan if a later round covers the layout hook.
