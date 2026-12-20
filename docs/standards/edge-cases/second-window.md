---
topic: "A second browser window drawn by the same page: detached panels and pop-outs"
prefix: POPOUT
applies-when: "window.open, pop-out, detach, floating on another monitor, createPortal into another document, picture-in-picture, second window"
---

### POPOUT-01 UI drawn in a second window uses the first window's document
- Applies when: a component is rendered into another window's document (a portal into a pop-out).
- Edge case: listeners added to the global `document` or `window` (drag, keys, outside click, resize) never fire there; styles, theme attributes, user CSS and fonts are missing; focus helpers move focus to the wrong window.
- Required behaviour: listeners, measurements and focus are taken from the element's own `ownerDocument` and its `defaultView`; styles and the theme attributes are copied to the new document and kept in step.
- Verify: a test that renders into a second document and drives keys, drag and resize there; a browser screenshot of the pop-out in two themes, compared with the same panel in the page.
- Origin: 2026-12-19_detachable-custom-game-panels

### POPOUT-02 A second window is blocked, closed or orphaned
- Applies when: the page opens another window and draws into it.
- Edge case: the pop-up blocker returns no window (always, when opened without a click, such as on reload); the player closes it with the window's own button; the game tab is closed or reloaded and leaves an empty window behind.
- Required behaviour: a blocked open leaves the content in the page and says why, with a button that tries again; closing the window returns the content to the page; leaving the game page closes its windows.
- Verify: tests with `window.open` returning null, the window's close firing, and `pagehide`; a browser run that closes the pop-out and the tab.
- Origin: 2026-12-19_detachable-custom-game-panels

### POPOUT-03 A window the page opens is not a page like its opener
- Applies when: a window made by `window.open('')` is filled by the opener.
- Edge case: it starts in quirks mode, so copied styles apply differently (tables, font and colour inheritance). Writing a document into it gives standards mode but also the opener's address, so reloading that window starts a second copy of the application.
- Required behaviour: write a doctype page into the new window, and close it on its own `pagehide` so a reload cannot boot the application there.
- Verify: a browser check of `document.compatMode` and computed styles against the opener, and a reload of the second window.
- Origin: 2026-12-19_detachable-custom-game-panels
