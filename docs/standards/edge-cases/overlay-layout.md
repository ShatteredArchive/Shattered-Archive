---
topic: "Overlays inside a bounded container: menus, popovers, dropdowns and panels that can grow past it"
prefix: OVERLAY
applies-when: menu, popover, dropdown, overlay, floating panel, settings menu, tooltip, window with overflow hidden, resizable window, small screen
---

### OVERLAY-01 A menu or panel grows past a container that clips it and its end cannot be reached
- Applies when: a menu, popover, dropdown or panel is drawn inside a window, card or viewport that hides overflow, or a control is added to one.
- Edge case: at a small window size the lower controls are cut off with no way to scroll to them.
- Required behaviour: the overlay has a height limit within its container and scrolls itself.
- Verify: at the smallest window size the container allows, a screenshot at the top and one scrolled to the end, with the last control visible; assert
  `scrollHeight > clientHeight` when it should scroll.
- Origin: 2026-11-18_world-map-extensions-round-2 (the map's settings menu hid the cloud backup buttons).

### OVERLAY-02 An overlay portaled outside the app root loses what that root sets
- Applies when: a popup, modal, tooltip or menu is portaled to the page body or any node outside the app's styled root.
- Edge case: it no longer inherits the root's font, text colour or theme variables, and shows in browser defaults (a serif font on a dark app).
- Required behaviour: the overlay sets what it relied on inheriting.
- Verify: a screenshot of the overlay as opened from the app, compared with the app's own text; theme variables resolve inside it.
- Origin: 2026-11-18_world-map-extensions-round-2 (the room description popup).

### OVERLAY-03 Something that appears on its own is drawn over what the player has open
- Applies when: a floating element mounts without a click on it (restored at login, switched on from a settings window, added from a
  manager, arriving from another tab) into a shared stacking order, or is always on screen above the page.
- Edge case: "newest on top" puts it over an open modal, which can then not be closed by its own button, and an always-present window
  covers the menu dropdowns that open below it.
- Required behaviour: what mounts by itself goes above its own kind only, never over an open window; an open menu is drawn above
  floating windows.
- Verify: open a modal and then make the element appear, and assert the modal's close button still receives the click; in a real
  browser, open each menu at a small window size with the elements covering it.
- Origin: 2026-12-19_detachable-custom-game-panels

### OVERLAY-04 A field in a floating or side window keeps the keyboard after it is used
- Applies when: a panel, floating window or sidebar beside a main input has its own text field.
- Edge case: the field is submitted (Enter or its button) and keeps focus, so what the player types next, often a command, goes into the panel.
- Required behaviour: once the field is submitted, focus returns to where the player was typing; a window of its own is left alone.
- Verify: a test that submits the field and checks which element has focus; the same in the browser run.
- Origin: 2026-12-19_detachable-custom-game-panels
