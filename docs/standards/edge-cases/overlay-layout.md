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
