---
type: tech-debt
title: useMainContainer.ts is mostly untested outside the menu-state hook
slug: 2026-12-04_use-main-container-hook-mostly-untested
created: 2026-12-04
state: proposed
data-classification: internal
---

# useMainContainer.ts is mostly untested outside the menu-state hook

## Where
- `apps/game-client/src/hooks/useMainContainer.ts`, verified 2026-12-04:
  - `useMenuState` (line 374) is fully covered by `hooks/useMainContainer.menuState.test.ts`.
  - The rest has no test of its own: the CSS helpers (`applyUserCss`, line 227, and the combined-CSS apply around 253), the accessibility-updated re-apply effect (454-461), `openStyleModal`, `closeStyleModal` (465), `saveUserCss` (472), `previewDraft` (495) and `discardDraft` (500), and the layout and sizing hooks in the same file.
- Existing coverage of these comes only from page tests that replace the hook with `jest.fn` spies (`apps/game-client/src/testing/mainContainerHarness.tsx`), so the real code does not run there.

## Why it is debt
`useMainContainer.ts` bundles several unrelated hooks (menu state, user CSS overrides, layout) in one file. The page tests stub it out, so the real bodies, including the localStorage persistence of user CSS and the revert-on-close, never run under test. The coverage run for the linked item reported roughly 80% of the file's lines unexecuted.

## Cost today
- The Custom Styles bug (`2026-12-04_custom-styles-preview-saves-the-draft`) lives at the seam between a stubbed hook and the page, and no test could show it before the linked item pinned the page side.
- Each change in this file meets the completion gate's coverage check and needs an override or a note.

## Risk if left
A regression in user CSS save, restore or revert (a player's saved CSS lost or not applied on load) is caught by no test. A fix for the Custom Styles Preview bug needs the real hook tested to prove it.

## To investigate
- A coverage run on this file alone to list the real unexecuted functions and branches.
- Whether the real hook can be mounted with `renderHook` and a jsdom `document` and `localStorage` (the menu-state tests already import the real hook with only `luaRuntime` and `audio-runtime` mocked), or whether a seam is needed. Do not refactor production code to answer this.
- Whether the file should be split by concern; that is the owner's decision, not part of the debt.

## Revisit when
The Custom Styles bug is picked up, the user CSS or theme code changes, or the next feature adds to this file.

## Where it was found
While implementing `.ai-plans-completed/2026-11-07_mainmenubar-maincontainer-untested-handlers` (`test-results.md`, Phase 3 and the Risks section).
