---
type: tech-debt
title: Untested menu items and handlers in MainMenuBar and MainContainer
slug: 2026-11-07_mainmenubar-maincontainer-untested-handlers
created: 2026-11-07
state: completed
data-classification: internal
---

# Untested menu items and handlers in MainMenuBar and MainContainer

## Where
Anchors re-verified on 2026-12-04 (both files have grown since capture: `MainMenuBar.tsx` is 355 lines, `MainContainer.tsx` 480).

- `apps/game-client/src/components/MainMenuBar.tsx`, items no test clicks:
  - the window-click close effect and its `handleWindowClick` (lines 70-84);
  - the File menu toggle (line 90) with Connect (95-99) and Account (106-110);
  - the Game menu toggle (line 118), the Settings submenu toggle (121) and its Graphics, Audio and Accessibility items (124-132);
  - Script Sandbox (140-144), Custom Styles (151-155), Library (162-166) and Equipment (172-176);
  - the Plugins menu with Manage Plugins (235-244);
  - the Contribute menu with Identify Object (257-261) and Creature Lore (268-272);
  - the Help menu's Scripting item (310-314); the External and Help links only stop propagation (288-341).
- `apps/game-client/src/pages/MainContainer.tsx`:
  - the open-modal handlers `handleOpenCustomStyles` through `handleOpenAutoLeveling` (196-203), `handleOpenIdentifyObject` and `handleOpenCreatureLore` (234-235) and `handleOpenScriptingHelp` (238); the Copilot (206), Map and Simulacrum Admin (233) handlers are covered;
  - the app-lifetime and connection effects (140-175 and 248-320): terminal-host reparenting, theme styles, the trackers and recorders, the connection-changed event, plugin lifetime and the plugin config persist listener. Which of these the theme and durability tests already reach is not established (see To investigate).
- Existing tests:
  - `MainMenuBar.copilot.test.tsx`, `MainMenuBar.map.test.tsx` and `MainMenuBar.simulacrumAdmin.test.tsx` cover only their own item (Autopilot is clicked as a side check in the Copilot and Simulacrum Admin ones);
  - `MainContainer.test.tsx` (shell selection, the Copilot flag off, one Autopilot check), `MainContainer.themeDurability.test.tsx`, and the Copilot, map, chunk-failure, layout-failure and Simulacrum Admin files, each for its own feature;
  - no test names the `useMainMenuBar` hook.
- Shared stubs: `apps/game-client/src/testing/mainContainerHarness.tsx`. It already replaces `useMainContainer` with `jest.fn` spies for the Connect, Account, Library, Equipment and Custom Styles openers.

## Why it is debt
These menu items and handlers have no test that clicks the item and checks what it opens or does. Their coverage comes only from tests written for other features. The lines are older than the Copilot work; the git history of both files has the exact origin (most of it predates 2026-09).

## Cost today
- Every change to either file triggers the completion gate's coverage check, which reports these untaken branches and never-called functions. It has now come up in more than one feature: Copilot Phase 12 answered it with an `OVERRIDE coverage` marker, and the Simulacrum Admin panel recorded the same older code as still uncovered (`.ai-plans/active/2026-11-07_simulacrum-admin-panel/test-results.md`, line 46). The Map item and its tests were added after that, in the same two files.
- A regression in one menu item (wrong modal opened, handler no longer wired) would not be caught by any test.

## Risk if left
- Each later feature that adds a menu item or modal to these two files meets the same gate block and needs another override or a note like the one above.
- Wiring changes (for example the HUD theme shells or a menu reshuffle) can silently break an item.

## To investigate
- A coverage run on the two files, to replace this item's reading of the code with the real list of unreached handlers and branches (the gate's cited lines are stale; the files have changed since).
- Whether the harness stubs can stay as they are for per-item tests (click the item, assert the harness's `jest.fn` opener was called or the modal's stub renders), or whether a few items (for example the three Settings modals, which `MainMenuBar` renders itself) need the real modal.
- Whether the window-click close can be tested with a plain click on `document.body` and no fake timers. The resize listener's handler (`MainContainer.tsx:77`) was never called by any test (corrected 2026-12-04 during implementation): the existing page tests dispatch `resize` before the page mounts (`MainContainer.test.tsx:21`, `MainContainer.themeDurability.test.tsx:218`), so the listener does not exist yet. A test that resizes after mounting runs it.
- Whether any handler is dead code, to be removed rather than tested.

## Revisit when
The next feature adds a menu item or modal to `MainMenuBar.tsx` or `MainContainer.tsx`, or the HUD shell or menu structure is reworked. This trigger has already fired three times (Copilot, Simulacrum Admin, Map); the next one would be the fourth.

## Where it was found
While implementing Copilot Phase 12 (`.ai-plans/active/2026-11-05_copilot-ai-training-sibling-to-autopilot`). The Copilot lines in both files are covered; the gate also cited the older code around them.

Re-reviewed 2026-12-04: still valid. Line anchors refreshed, the items now covered by the Map, Copilot and Simulacrum Admin tests removed from the debt list, and a resize-effect claim added then corrected during implementation (the handler was in fact never called; see To investigate).
